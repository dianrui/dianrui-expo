import {
  Children,
  Fragment,
  isValidElement,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { useWindowDimensions } from 'react-native'
import { ScrollView, Spinner, Text, XStack, YStack } from 'tamagui'

import { DataTable, type DataTableColumn } from '@/components/DataTable'
import { SimpleAreaChart } from '@/components/charts/SimpleAreaChart'
import { AppInput } from '@/components/form/Input'
import { ChartCard } from '@/components/kit/ChartCard'
import { DateField } from '@/components/kit/DateField'
import { Descriptions } from '@/components/kit/Descriptions'
import { EmptyState } from '@/components/kit/EmptyState'
import { Statistic } from '@/components/kit/Statistic'
import { CardBox, PageShell } from '@/components/kit/TableShell'
import { TableTabs } from '@/components/kit/TableTabs'
import { Tag, type TagVariant } from '@/components/kit/Tag'
import { ToolbarIcons } from '@/components/kit/ToolbarIcons'
import { PlatformGate } from '@/components/PlatformGate'
import { ErrorState } from '@/components/kit/ErrorState'
import { Alert } from '@/components/ui/Alert'
import { AppButton } from '@/components/ui/Button'
import { brand, error as errorPalette, gray, success, warning } from '@/theme/colors'
import {
  getGaugeRealtime,
  getHistoryDev,
  getHistoryGaugeTable,
  getInverterRealtime,
  getMonitorDeviceBySn,
  getSiteDeviceGroups,
  getStationDeviceTree,
  type GaugeRealtime,
  type HistorySeries,
  type InverterRealtime,
  type MonitorDevice,
  type MonitorDeviceGroup,
  type MonitorDeviceLeaf,
  type MonitorTreeNode,
} from '@/lib/api/monitor'

/**
 * 营账 · 实时监测 —— 结构对齐 aofeine-yz `power-station/device/realtime.vue`，
 * 实时指标分组取自同目录的监测组件 `monitor-meter-realtime.vue` /
 * `monitor-inverter-realtime.vue`，历史曲线取自 `monitor-history.vue`：
 *
 * 左侧「电站与设备」树（省 → 市 → 电站 → 设备分组 → 设备，搜索 + 刷新）
 * → 右侧设备概要（电站 + 状态标签 + 设备/SN + 最后更新 + 实时数据标签）
 * → 4 项实时指标（当前功率 / 今日发电量 / 等效利用小时 / 设备在线率）
 * → 「实时数据」分组（计量表：上月/当前 正向/反向 × 尖峰平谷 + 有功总电量；
 *    逆变器：转换效率 / 机身温度 / 设备状态 + 直流/交流表 + 7 项运行指标）
 * → 「设备信息」Descriptions → 历史曲线（指标页签 + 日期区间 + 查询）。
 *
 * 接口全部走 `@/lib/api/monitor`；后端 404/500 时只显示 Alert / EmptyState，
 * 并提供重试，不伪造数据。
 */

const POLL_INTERVAL = 300_000
const TREE_BREAKPOINT = 1024
const STACK_BREAKPOINT = 1100

/** 历史曲线色板（取自主题 token） */
const SERIES_COLORS = [
  brand[500],
  success[500],
  gray[500],
  warning[500],
  errorPalette[500],
  brand[300],
  brand[700],
  warning[600],
  success[600],
  gray[400],
]

/** 计量表四组电量：前缀 lm = 上月，后缀 Plus/Minus = 正向/反向 */
const GAUGE_GROUPS = [
  { prefix: 'lm', suffix: 'Plus', title: '上月正向' },
  { prefix: 'lm', suffix: 'Minus', title: '上月反向' },
  { prefix: '', suffix: 'Plus', title: '当前正向' },
  { prefix: '', suffix: 'Minus', title: '当前反向' },
] as const

/** 尖 / 峰 / 平 / 谷 */
const GAUGE_ROWS = [
  { field: 'topPh', label: '尖' },
  { field: 'peakPh', label: '峰' },
  { field: 'flatPh', label: '平' },
  { field: 'valleyPh', label: '谷' },
] as const

/** 逆变器历史指标（13 项，顺序与参考页一致） */
const INVERTER_METRICS = [
  { key: 'GENERATION', label: '发电量' },
  { key: 'VOLTAGE_DC', label: '直流电压' },
  { key: 'CURRENT_DC', label: '直流电流' },
  { key: 'POWER_DC', label: '直流总功率' },
  { key: 'VOLTAGE_AC', label: '交流电压' },
  { key: 'CURRENT_AC', label: '交流电流' },
  { key: 'POWER_ACTIVE', label: '输出有功功率' },
  { key: 'POWER_REACTIVE', label: '交流侧无功功率' },
  { key: 'POWER_FACTOR', label: '功率因数' },
  { key: 'FREQUENCY', label: '频率' },
  { key: 'EFFICIENCY', label: '转换效率' },
  { key: 'TEMPERATURE', label: '温度' },
  { key: 'STATUS', label: '设备状态' },
] as const

/** 计量表历史指标（18 项，顺序与参考页一致） */
const GAUGE_METRICS = [
  { key: 'REVERSE_PEAK', label: '上1月反向有功尖电量' },
  { key: 'REVERSE_OFF_PEAK', label: '上1月反向有功谷电量' },
  { key: 'REVERSE_SHOULDER', label: '上1月反向有功平电量' },
  { key: 'REVERSE_VALLEY', label: '上1月反向有功峰电量' },
  { key: 'FORWARD_PEAK', label: '上1月正向有功尖电量' },
  { key: 'FORWARD_OFF_PEAK', label: '上1月正向有功谷电量' },
  { key: 'FORWARD_SHOULDER', label: '上1月正向有功平电量' },
  { key: 'FORWARD_VALLEY', label: '上1月正向有功峰电量' },
  { key: 'REVERSE_TOTAL', label: '反向总有功电能' },
  { key: 'FORWARD_TOTAL', label: '正向总有功电能' },
  { key: 'CURRENT_FORWARD_PEAK', label: '当前正向有功峰电量' },
  { key: 'CURRENT_REVERSE_PEAK', label: '当前反向有功峰电量' },
  { key: 'CURRENT_FORWARD_SHOULDER', label: '当前正向有功平电量' },
  { key: 'CURRENT_REVERSE_SHOULDER', label: '当前反向有功平电量' },
  { key: 'CURRENT_FORWARD_VALLEY', label: '当前正向有功谷电量' },
  { key: 'CURRENT_REVERSE_VALLEY', label: '当前反向有功谷电量' },
  { key: 'CURRENT_FORWARD_PEAK_SHOULDER', label: '当前正向有功尖峰电量' },
  { key: 'CURRENT_REVERSE_PEAK_SHOULDER', label: '当前反向有功尖峰电量' },
] as const

type DeviceType = 'gauge' | 'inverter'

function errorMessage(error: unknown, fallback: string) {
  if (error instanceof Error && error.message.trim()) return error.message.trim()
  return fallback
}

function display(value: unknown, fallback = '-') {
  if (value === null || value === undefined || value === '') return fallback
  return String(value)
}

function num(value: unknown) {
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : 0
}

function pad2(value: number) {
  return String(value).padStart(2, '0')
}

function formatDate(date: Date) {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`
}

function formatDateTime(date: Date) {
  return `${formatDate(date)} ${pad2(date.getHours())}:${pad2(date.getMinutes())}:${pad2(
    date.getSeconds()
  )}`
}

/** 默认区间：昨天 → 今天（24 小时） */
function defaultRange(): [string, string] {
  const end = new Date()
  const start = new Date(end)
  start.setDate(start.getDate() - 1)
  return [formatDate(start), formatDate(end)]
}

/**
 * SimpleAreaChart 没有 ECharts 的 hideOverlap：用零宽字符填充非刻度项，
 * 只渲染约 16 个不重叠的时间标签。
 */
function sparseLabels(labels: string[]) {
  const every = Math.max(1, Math.ceil(labels.length / 16))
  return labels.map((label, index) =>
    index % every === 0 || index === labels.length - 1
      ? label
      : '\u200B'.repeat(index + 1)
  )
}

function statusOf(state?: string): { label: string; variant: TagVariant } {
  if (state === 'Offline') return { label: '离线', variant: 'error' }
  if (state === 'Alarm') return { label: '告警', variant: 'warning' }
  return { label: '正常', variant: 'success' }
}

/* -------------------------------------------------------------------------- */
/* 响应式栅格                                                                 */
/* -------------------------------------------------------------------------- */

function flattenChildren(children: ReactNode): ReactNode[] {
  const out: ReactNode[] = []
  Children.forEach(children, (child) => {
    if (child === null || child === undefined || typeof child === 'boolean') return
    if (isValidElement(child) && child.type === Fragment) {
      out.push(...flattenChildren((child.props as { children?: ReactNode }).children))
      return
    }
    out.push(child)
  })
  return out
}

/** 指标/卡片栅格：1 列（<768）、2 列（≥768）、4 列（≥1280） */
function ResponsiveRow({
  children,
  columns,
}: {
  children: ReactNode
  columns?: number
}) {
  const { width } = useWindowDimensions()
  const count = columns ?? (width >= 1280 ? 4 : width >= 768 ? 2 : 1)
  const items = flattenChildren(children)
  return (
    <XStack width="100%" flexWrap="wrap" mx={-8} my={-8}>
      {items.map((child, index) => (
        <YStack key={index} width={`${100 / count}%`} px={8} py={8}>
          {child}
        </YStack>
      ))}
    </XStack>
  )
}

/* -------------------------------------------------------------------------- */
/* 设备树节点                                                                 */
/* -------------------------------------------------------------------------- */

function TreeRow({
  active = false,
  depth,
  expandable = false,
  label,
  onPress,
  open = false,
}: {
  active?: boolean
  depth: number
  expandable?: boolean
  label: string
  onPress: () => void
  open?: boolean
}) {
  return (
    <XStack
      width="100%"
      items="center"
      gap={6}
      pl={8 + depth * 16}
      pr={8}
      py={6}
      rounded={6}
      bg={(active ? '$blue3' : 'transparent') as never}
      cursor="pointer"
      hoverStyle={{ bg: (active ? '$blue3' : '$backgroundHover') as never }}
      onPress={onPress}
    >
      <Text width={10} fontSize={10} lineHeight={14} color="$gray9">
        {expandable ? (open ? '▾' : '▸') : '·'}
      </Text>
      <Text
        flex={1}
        minW={0}
        fontSize={depth <= 1 ? 14 : 13}
        fontWeight={depth === 0 ? '600' : depth <= 2 ? '500' : '400'}
        color={(active ? '$blue10' : '$color') as never}
        numberOfLines={1}
      >
        {label}
      </Text>
    </XStack>
  )
}

/* -------------------------------------------------------------------------- */
/* 计量表实时数据（对应 monitor-meter-realtime.vue）                           */
/* -------------------------------------------------------------------------- */

function GaugeRealtimePanel({ data }: { data: GaugeRealtime | null }) {
  const energy = (data?.energy ?? {}) as Record<string, number | string | undefined>
  const meterTime = display(energy.time ?? data?.time, '')

  return (
    <YStack width="100%" gap={12}>
      <XStack width="100%" justify="flex-end">
        <Text fontSize={14} color="$gray10">
          抄表时间：{meterTime || '-'}
        </Text>
      </XStack>

      <ResponsiveRow>
        {GAUGE_GROUPS.map((group) => {
          const values = GAUGE_ROWS.map((item) => ({
            label: item.label,
            value: display(energy[`${group.prefix}${item.field}${group.suffix}`], '0'),
          }))
          const total = values.reduce((sum, item) => sum + Number(item.value || 0), 0)
          return (
            <CardBox key={group.title} overflow="hidden">
              <YStack px={12} py={10} borderBottomWidth={1} borderColor="$borderColor">
                <Text fontSize={14} fontWeight="500" color="$color">
                  {group.title}
                </Text>
              </YStack>
              <YStack px={12} py={6}>
                {values.map((item) => (
                  <XStack
                    key={item.label}
                    width="100%"
                    items="baseline"
                    justify="space-between"
                    gap={8}
                    py={4}
                  >
                    <Text fontSize={14} color="$gray10">
                      {item.label}
                    </Text>
                    <Text fontSize={14} color="$color">
                      {item.value}
                    </Text>
                  </XStack>
                ))}

                <XStack
                  width="100%"
                  items="baseline"
                  justify="space-between"
                  gap={8}
                  mt={6}
                  pt={8}
                  borderTopWidth={1}
                  borderColor="$borderColor"
                >
                  <Text fontSize={14} fontWeight="500" color="$color">
                    有功总电量
                  </Text>
                  <XStack items="baseline" gap={4}>
                    <Text fontSize={16} fontWeight="600" color="$color">
                      {Number.isFinite(total) ? total.toFixed(2) : '0.00'}
                    </Text>
                    <Text fontSize={12} color="$gray9">
                      kWh
                    </Text>
                  </XStack>
                </XStack>
              </YStack>
            </CardBox>
          )
        })}
      </ResponsiveRow>
    </YStack>
  )
}

/* -------------------------------------------------------------------------- */
/* 逆变器实时数据（对应 monitor-inverter-realtime.vue）                        */
/* -------------------------------------------------------------------------- */

/** 取直流通道值：优先 u1…u30 / i1…i30，兼容 pv1U / pv1I */
function channelValue(map: Record<string, number> | undefined, ...keys: string[]) {
  for (const key of keys) {
    const value = map?.[key]
    if (value !== undefined && value !== null) return Number(value)
  }
  return 0
}

/** 参考页：数值为 0 时不展示单位（显示 0 而不是 0V） */
function withUnit(value: number, unit: string) {
  return value ? `${value}${unit}` : '0'
}

function InverterRealtimePanel({
  data,
}: {
  data: InverterRealtime | null
}) {
  const { width } = useWindowDimensions()
  const stacked = width < STACK_BREAKPOINT
  const efficiency = num(data?.transFactor?.tf ?? data?.tf)
  const temperature = num(data?.temp?.tcin)
  const status = data?.status?.inverterStatus

  const dcRows = useMemo(
    () =>
      Array.from({ length: 20 }, (_, index) => {
        const channel = index + 1
        return {
          current: channelValue(data?.dcCurrent, `i${channel}`, `pv${channel}I`),
          key: `PV${channel}`,
          label: `PV${channel}`,
          voltage: channelValue(data?.dcVoltage, `u${channel}`, `pv${channel}U`),
        }
      }),
    [data]
  )

  const acRows = useMemo(() => {
    const voltage = data?.voltage ?? {}
    const current = data?.current ?? {}
    return [
      { current: null as null | number, key: 'AB', label: 'AB', voltage: num(voltage.uab) },
      { current: null as null | number, key: 'BC', label: 'BC', voltage: num(voltage.ubc) },
      { current: null as null | number, key: 'CA', label: 'CA', voltage: num(voltage.uca) },
      { current: num(current.ia), key: 'A', label: 'A', voltage: num(voltage.ua) },
      { current: num(current.ib), key: 'B', label: 'B', voltage: num(voltage.ub) },
      { current: num(current.ic), key: 'C', label: 'C', voltage: num(voltage.uc) },
    ]
  }, [data])

  const stats = useMemo(
    () => [
      { suffix: 'W', title: '直流总功率', value: num(data?.dcPower?.pdc) },
      { suffix: 'W', title: '总有功功率', value: num(data?.power?.p) },
      { suffix: 'kvar', title: '总无功功率', value: num(data?.power?.q) },
      { suffix: '', title: '输出功率因数', value: num(data?.powerFactor?.pf) },
      { suffix: 'Hz', title: '电网频率', value: num(data?.frequency?.pgf) },
      { suffix: 'kWh', title: '累计发电量', value: num(data?.energy?.tph) },
      { suffix: 'kWh', title: '当日发电量', value: num(data?.energy?.dph) },
    ],
    [data]
  )

  const dcColumns: DataTableColumn<(typeof dcRows)[number]>[] = [
    {
      key: 'label',
      title: '直流',
      width: 80,
      align: 'center',
      render: (row) => (
        <Text fontSize={14} color="$blue10">
          {row.label}
        </Text>
      ),
    },
    {
      key: 'voltage',
      title: '电压',
      width: 80,
      align: 'center',
      render: (row) => (
        <Text fontSize={14} color="$color">
          {withUnit(row.voltage, 'V')}
        </Text>
      ),
    },
    {
      key: 'current',
      title: '电流',
      width: 80,
      align: 'center',
      render: (row) => (
        <Text fontSize={14} color="$color">
          {withUnit(row.current, 'A')}
        </Text>
      ),
    },
  ]

  const acColumns: DataTableColumn<(typeof acRows)[number]>[] = [
    {
      key: 'label',
      title: '交流',
      width: 80,
      align: 'center',
      render: (row) => (
        <Text fontSize={14} color="$blue10">
          {row.label}
        </Text>
      ),
    },
    {
      key: 'voltage',
      title: '电压',
      width: 80,
      align: 'center',
      render: (row) => (
        <Text fontSize={14} color="$color">
          {withUnit(row.voltage, 'V')}
        </Text>
      ),
    },
    {
      key: 'current',
      title: '电流',
      width: 80,
      align: 'center',
      render: (row) =>
        row.current === null ? (
          <Text fontSize={14} color="$color">
            -
          </Text>
        ) : (
          <Text fontSize={14} color="$color">
            {withUnit(row.current, 'A')}
          </Text>
        ),
    },
  ]

  return (
    <YStack width="100%" gap={16}>
      <Descriptions
        columns={3}
        items={[
          { label: '转换效率', value: `${efficiency}%` },
          { label: '机身温度', value: `${temperature}°C` },
          { label: '设备状态', value: display(status) },
        ]}
      />

      <XStack
        width="100%"
        flexDirection={stacked ? 'column' : 'row'}
        items={stacked ? 'center' : 'stretch'}
        gap={16}
      >
        <CardBox flex={stacked ? undefined : 1} width={stacked ? '100%' : undefined} minW={0} flatOnPhone>
          <DataTable columns={dcColumns} rows={dcRows} rowKey={(row) => row.key} size="small" />
        </CardBox>

        <CardBox
          flex={stacked ? undefined : 1}
          width={stacked ? '100%' : undefined}
          minW={stacked ? undefined : 220}
          p={12}
          gap={4}
        >
          {stats.map((stat) => (
            <XStack
              key={stat.title}
              width="100%"
              items="baseline"
              justify="space-between"
              gap={12}
              py={5}
            >
              <Text fontSize={14} color="$gray10">
                {stat.title}
              </Text>
              <XStack items="baseline" gap={4}>
                <Text fontSize={14} color="$color">
                  {stat.value}
                </Text>
                {stat.suffix ? (
                  <Text fontSize={12} color="$gray9">
                    {stat.suffix}
                  </Text>
                ) : null}
              </XStack>
            </XStack>
          ))}
        </CardBox>

        <CardBox flex={stacked ? undefined : 1} width={stacked ? '100%' : undefined} minW={0}>
          <DataTable columns={acColumns} rows={acRows} rowKey={(row) => row.key} size="small" />
        </CardBox>
      </XStack>
    </YStack>
  )
}

/* -------------------------------------------------------------------------- */
/* 历史曲线（对应 monitor-history.vue）                                        */
/* -------------------------------------------------------------------------- */

function HistoryPanel({ deviceType, sn }: { deviceType: DeviceType; sn: string }) {
  const initialRange = useMemo(() => defaultRange(), [])
  const metrics = deviceType === 'gauge' ? GAUGE_METRICS : INVERTER_METRICS
  const defaultMetric =
    deviceType === 'inverter' ? 'POWER_ACTIVE' : (GAUGE_METRICS[0]?.key ?? '')

  const [metric, setMetric] = useState<string>(defaultMetric)
  const [start, setStart] = useState(initialRange[0])
  const [end, setEnd] = useState(initialRange[1])
  const [series, setSeries] = useState<HistorySeries[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<null | string>(null)
  const requestRef = useRef(0)

  const metricTabs = useMemo(
    () => metrics.map((item) => ({ label: item.label, value: item.key })),
    [metrics]
  )

  const metricLabel = useMemo(
    () => metrics.find((item) => item.key === metric)?.label ?? '',
    [metric, metrics]
  )

  const load = useCallback(async () => {
    if (!sn || !metric) return
    const requestId = requestRef.current + 1
    requestRef.current = requestId
    setLoading(true)
    setError(null)
    try {
      const params = {
        deviceParameterEnum: metric,
        sn,
        startTime: `${start} 00:00:00`,
        endTime: `${end} 23:59:59`,
      }
      const data =
        deviceType === 'gauge' ? await getHistoryGaugeTable(params) : await getHistoryDev(params)
      if (requestRef.current !== requestId) return
      setSeries(Array.isArray(data) ? data : [])
    } catch (err) {
      if (requestRef.current !== requestId) return
      setSeries([])
      setError(errorMessage(err, '历史数据加载失败'))
    } finally {
      if (requestRef.current === requestId) setLoading(false)
    }
  }, [deviceType, end, metric, sn, start])

  const loadRef = useRef(load)
  loadRef.current = load
  useEffect(() => {
    void loadRef.current()
  }, [metric, sn])

  const chart = useMemo(() => {
    const map = new Map<string, Record<string, number>>()
    const categories: string[] = []
    for (const item of series) {
      if (!item?.category) continue
      if (!categories.includes(item.category)) categories.push(item.category)
      for (const point of item.echartVOList ?? []) {
        if (!point?.time) continue
        const row = map.get(point.time) ?? {}
        row[item.category] = Number(point.data)
        map.set(point.time, row)
      }
    }
    const times = [...map.keys()].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))
    if (times.length === 0 || categories.length === 0) return null
    return {
      categories: sparseLabels(times.map((time) => time.slice(5, 16))),
      series: categories.map((category, index) => ({
        color: SERIES_COLORS[index % SERIES_COLORS.length] ?? brand[500],
        data: times.map((time) => {
          const value = Number(map.get(time)?.[category])
          return Number.isFinite(value) ? value : 0
        }),
        name: category,
      })),
    }
  }, [series])

  return (
    <ChartCard
      title={metricLabel ? `${metricLabel}历史曲线` : '历史曲线'}
      extra={
        <XStack items="center" gap={8} flexWrap="wrap">
          <YStack width={150}>
            <DateField
              mode="date"
              onChange={setStart}
              placeholder="开始日期"
              size="sm"
              value={start}
            />
          </YStack>
          <Text fontSize={14} color="$gray10">
            至
          </Text>
          <YStack width={150}>
            <DateField
              mode="date"
              onChange={setEnd}
              placeholder="结束日期"
              size="sm"
              value={end}
            />
          </YStack>
          <AppButton size="sm" variant="primary" onPress={() => void load()}>
            查询
          </AppButton>
        </XStack>
      }
    >
      <TableTabs tabs={metricTabs.map((tab) => ({ ...tab }))} value={metric} onChange={setMetric} />

      {error ? (
        <YStack width="100%" gap={8}>
          <ErrorState title="历史数据加载失败" message={error} />
          <XStack>
            <AppButton size="sm" variant="outline" onPress={() => void load()}>
              重试
            </AppButton>
          </XStack>
        </YStack>
      ) : null}

      {loading ? (
        <XStack width="100%" items="center" justify="center" py={40}>
          <Spinner size="large" color="$gray9" />
        </XStack>
      ) : chart ? (
        <SimpleAreaChart categories={chart.categories} height={320} series={chart.series} />
      ) : (
        <EmptyState compact text="暂无数据" />
      )}
    </ChartCard>
  )
}

/* -------------------------------------------------------------------------- */
/* 页面                                                                       */
/* -------------------------------------------------------------------------- */

function RealtimeView() {
  const { height, width } = useWindowDimensions()
  const wide = width >= TREE_BREAKPOINT

  const [tree, setTree] = useState<MonitorTreeNode[]>([])
  const [treeLoading, setTreeLoading] = useState(true)
  const [treeError, setTreeError] = useState<null | string>(null)
  const [keyword, setKeyword] = useState('')
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set())
  const [groups, setGroups] = useState<Record<string, MonitorDeviceGroup[]>>({})
  const [groupsLoading, setGroupsLoading] = useState<null | string>(null)

  const [leaf, setLeaf] = useState<MonitorDeviceLeaf | null>(null)
  const [stationUuid, setStationUuid] = useState('')
  const [info, setInfo] = useState<MonitorDevice | null>(null)
  const [gauge, setGauge] = useState<GaugeRealtime | null>(null)
  const [inverter, setInverter] = useState<InverterRealtime | null>(null)
  const [dataLoading, setDataLoading] = useState(false)
  const [dataError, setDataError] = useState<null | string>(null)
  const [updatedAt, setUpdatedAt] = useState('')

  const groupCache = useRef(new Map<string, MonitorDeviceGroup[]>())
  const requestRef = useRef(0)
  const selectedRef = useRef<null | { leaf: MonitorDeviceLeaf; stationUuid: string }>(null)
  const bootstrappedRef = useRef(false)

  const deviceType: DeviceType = leaf?.typeName === '逆变器' ? 'inverter' : 'gauge'
  const supportsHistory = ['计量表', '逆变器'].includes(leaf?.typeName ?? '')
  const status = statusOf(info?.alarmstate ?? leaf?.alarmState)
  const deviceName = info?.name || leaf?.regionname || ''

  /** 实时指标：接口没给的值显示「-」，不补假数据 */
  const powerValue = inverter?.power?.p
  const currentPowerKw = powerValue === undefined ? null : num(powerValue) / 1000
  const dailyValue = inverter?.energy?.dph
  const dailyKwh = dailyValue === undefined ? null : num(dailyValue)
  const effectiveHours =
    info?.effective === null || info?.effective === undefined ? null : Number(info.effective)

  const stationStats = useMemo(() => {
    const list = groups[stationUuid] ?? []
    if (list.length === 0) return null
    const total = list.reduce((sum, group) => sum + num(group.deviceCount), 0)
    const hasNormal = list.some((group) => typeof group.normalDeviceCount === 'number')
    const normal = list.reduce((sum, group) => sum + num(group.normalDeviceCount), 0)
    const offline = list.reduce((sum, group) => sum + num(group.offlineDeviceCount), 0)
    if (total === 0) return null
    return {
      normal,
      offline,
      rate: hasNormal ? ((normal / total) * 100).toFixed(0) : null,
      total,
    }
  }, [groups, stationUuid])

  /* ------------------------------ 设备数据 ------------------------------ */

  const loadDeviceData = useCallback(async (target: MonitorDeviceLeaf, silent = false) => {
    const requestId = requestRef.current + 1
    requestRef.current = requestId
    if (!silent) {
      setDataLoading(true)
      setDataError(null)
      setInfo(null)
      setGauge(null)
      setInverter(null)
    }
    try {
      let meta: MonitorDevice | null = null
      try {
        meta = await getMonitorDeviceBySn(target.sn)
      } catch {
        // 头部信息失败不影响实时数据展示，字段回落为 '-'
        meta = null
      }
      if (requestRef.current !== requestId) return
      setInfo(meta ?? null)

      const realtime =
        target.typeName === '逆变器'
          ? await getInverterRealtime(target.sn)
          : await getGaugeRealtime(target.sn)
      if (requestRef.current !== requestId) return
      if (target.typeName === '逆变器') {
        setInverter(realtime as InverterRealtime)
        setGauge(null)
      } else {
        setGauge(realtime as GaugeRealtime)
        setInverter(null)
      }
      setUpdatedAt(formatDateTime(new Date()))
      setDataError(null)
    } catch (err) {
      if (requestRef.current !== requestId) return
      setDataError(errorMessage(err, '实时数据加载失败'))
    } finally {
      if (requestRef.current === requestId) setDataLoading(false)
    }
  }, [])

  const selectLeaf = useCallback(
    (target: MonitorDeviceLeaf, station: string) => {
      selectedRef.current = { leaf: target, stationUuid: station }
      setLeaf(target)
      setStationUuid(station)
      void loadDeviceData(target)
    },
    [loadDeviceData]
  )

  const loadGroups = useCallback(async (uuid: string, force = false) => {
    if (!force) {
      const cached = groupCache.current.get(uuid)
      if (cached) return cached
    }
    setGroupsLoading(uuid)
    try {
      const list = (await getSiteDeviceGroups(uuid)) ?? []
      groupCache.current.set(uuid, list)
      setGroups((prev) => ({ ...prev, [uuid]: list }))
      return list
    } catch (err) {
      setDataError(errorMessage(err, '设备分组加载失败'))
      return [] as MonitorDeviceGroup[]
    } finally {
      setGroupsLoading((prev) => (prev === uuid ? null : prev))
    }
  }, [])

  /* -------------------------------- 电站树 -------------------------------- */

  const loadTree = useCallback(async (query: string) => {
    setTreeLoading(true)
    setTreeError(null)
    try {
      const data = (await getStationDeviceTree({ areaLevel: 2, query })) ?? []
      setTree(data)
      return data
    } catch (err) {
      setTree([])
      setTreeError(errorMessage(err, '电站树加载失败'))
      return [] as MonitorTreeNode[]
    } finally {
      setTreeLoading(false)
    }
  }, [])

  /** 默认选中第一个省 / 市 / 电站下的第一台设备 */
  const bootstrap = useCallback(
    async (data: MonitorTreeNode[]) => {
      const province = data[0]
      const city = province?.children?.[0]
      const station = city?.children?.[0]
      if (!province || !city || !station) return
      setExpanded(new Set([`p:${province.uuid}`, `c:${city.uuid}`, `st:${station.uuid}`]))
      const list = await loadGroups(station.uuid)
      const group = list[0]
      if (!group) return
      setExpanded((prev) => new Set(prev).add(`g:${group.uuid}`))
      const firstLeaf = group.children?.[0]
      if (firstLeaf) selectLeaf(firstLeaf, station.uuid)
    },
    [loadGroups, selectLeaf]
  )

  const loadTreeAndSelect = useCallback(
    async (query: string) => {
      const data = await loadTree(query)
      if (!data.length) return

      if (!query) {
        const current = selectedRef.current
        if (current) {
          // 刷新后恢复选中：展开所在省 / 市 / 电站并重新拉设备分组
          const keys: string[] = []
          for (const province of data) {
            for (const city of province.children ?? []) {
              for (const station of city.children ?? []) {
                if (station.uuid === current.stationUuid) {
                  keys.push(`p:${province.uuid}`, `c:${city.uuid}`, `st:${station.uuid}`)
                }
              }
            }
          }
          setExpanded((prev) => new Set([...prev, ...keys]))
          const list = await loadGroups(current.stationUuid, true)
          const groupKeys = list.map((group) => `g:${group.uuid}`)
          setExpanded((prev) => new Set([...prev, ...groupKeys]))
          const freshLeaf =
            list
              .flatMap((group) => group.children ?? [])
              .find((item) => item.sn === current.leaf.sn) ?? current.leaf
          selectLeaf(freshLeaf, current.stationUuid)
          return
        }
        await bootstrap(data)
        return
      }

      // 搜索：展开所有省市 / 电站，并预加载设备分组，保证设备 SN 可被搜索到
      const keys: string[] = []
      const stationUuids: string[] = []
      for (const province of data) {
        keys.push(`p:${province.uuid}`)
        for (const city of province.children ?? []) {
          keys.push(`c:${city.uuid}`)
          for (const station of city.children ?? []) {
            keys.push(`st:${station.uuid}`)
            stationUuids.push(station.uuid)
          }
        }
      }
      setExpanded(new Set(keys))
      for (const uuid of stationUuids.slice(0, 20)) {
        const list = await loadGroups(uuid)
        for (const group of list) keys.push(`g:${group.uuid}`)
      }
      setExpanded(new Set(keys))
    },
    [bootstrap, loadGroups, loadTree, selectLeaf]
  )

  useEffect(() => {
    if (bootstrappedRef.current) return
    bootstrappedRef.current = true
    void loadTreeAndSelect('')
  }, [loadTreeAndSelect])

  // 搜索框：300ms 防抖后重新拉树
  const firstSearchRef = useRef(true)
  useEffect(() => {
    if (firstSearchRef.current) {
      firstSearchRef.current = false
      return
    }
    const timer = setTimeout(() => {
      void loadTreeAndSelect(keyword.trim())
    }, 300)
    return () => clearTimeout(timer)
  }, [keyword, loadTreeAndSelect])

  // 实时数据 5 分钟轮询（与参考页一致）
  useEffect(() => {
    if (!leaf) return
    const timer = setInterval(() => {
      void loadDeviceData(leaf, true)
    }, POLL_INTERVAL)
    return () => clearInterval(timer)
  }, [leaf, loadDeviceData])

  /* -------------------------------- 交互 -------------------------------- */

  const toggleNode = (key: string, station?: string) => {
    setExpanded((prev) => {
      const next = new Set(prev)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })
    if (station) void loadGroups(station)
  }

  const handleRefresh = () => {
    groupCache.current.clear()
    setGroups({})
    void loadTreeAndSelect(keyword.trim())
  }

  const infoItems = leaf
    ? [
        { label: '设备名称', value: deviceName || '-' },
        { label: '设备 SN', value: leaf.sn },
        { label: '设备类型', value: display(info?.title ?? leaf.typeName) },
        { label: '设备型号', value: display(info?.model) },
        { label: '所属电站', value: display(stationNameOf(tree, stationUuid)) },
        { label: '通讯状态', value: <Tag variant={status.variant}>{status.label}</Tag> },
        {
          label: '直流电压',
          value: inverter
            ? withUnit(channelValue(inverter.dcVoltage, 'u1', 'pv1U'), 'V')
            : '-',
        },
        {
          label: '直流电流',
          value: inverter
            ? withUnit(channelValue(inverter.dcCurrent, 'i1', 'pv1I'), 'A')
            : '-',
        },
        {
          label: '交流电压',
          value: inverter ? withUnit(num(inverter.voltage?.ua), 'V') : '-',
        },
        {
          label: '交流电流',
          value: inverter ? withUnit(num(inverter.current?.ia), 'A') : '-',
        },
        {
          label: '功率因数',
          value: inverter ? display(inverter.powerFactor?.pf) : '-',
        },
        {
          label: '今日发电量',
          value: dailyKwh === null ? '-' : `${dailyKwh.toFixed(2)} kWh`,
        },
      ]
    : []

  return (
    <PageShell title="实时监测">
      <XStack
        width="100%"
        flexDirection={wide ? 'row' : 'column'}
        items="flex-start"
        gap={16}
      >
        {/* 左侧：电站与设备 */}
        <CardBox width={wide ? 330 : '100%'} shrink={0} p={wide ? 20 : 16} gap={12}>
          <XStack width="100%" items="center" justify="space-between" gap={8}>
            <Text fontSize={18} fontWeight="600" color="$color">
              电站与设备
            </Text>
            <ToolbarIcons onRefresh={handleRefresh} />
          </XStack>

          <AppInput
            allowClear
            onChangeText={setKeyword}
            placeholder="搜索电站或设备"
            value={keyword}
          />

          {treeError ? (
            <YStack width="100%" gap={8}>
              <ErrorState title="电站树加载失败" message={treeError} />
              <XStack>
                <AppButton size="sm" variant="outline" onPress={handleRefresh}>
                  重新加载
                </AppButton>
              </XStack>
            </YStack>
          ) : null}

          <ScrollView
            maxH={wide ? Math.max(360, height - 300) : 320}
            showsVerticalScrollIndicator
            width="100%"
          >
            {treeLoading ? (
              <YStack width="100%" items="center" py={24}>
                <Spinner color="$gray9" size="small" />
              </YStack>
            ) : tree.length === 0 ? (
              <EmptyState compact text="暂无电站" />
            ) : (
              <YStack width="100%" gap={2}>
                {tree.map((province) => {
                  const provinceKey = `p:${province.uuid}`
                  const provinceOpen = expanded.has(provinceKey)
                  return (
                    <YStack key={provinceKey} width="100%">
                      <TreeRow
                        depth={0}
                        expandable
                        label={province.regionname}
                        onPress={() => toggleNode(provinceKey)}
                        open={provinceOpen}
                      />
                      {provinceOpen
                        ? (province.children ?? []).map((city) => {
                            const cityKey = `c:${city.uuid}`
                            const cityOpen = expanded.has(cityKey)
                            return (
                              <YStack key={cityKey} width="100%">
                                <TreeRow
                                  depth={1}
                                  expandable
                                  label={city.regionname}
                                  onPress={() => toggleNode(cityKey)}
                                  open={cityOpen}
                                />
                                {cityOpen
                                  ? (city.children ?? []).map((station) => {
                                      const stationKey = `st:${station.uuid}`
                                      const stationOpen = expanded.has(stationKey)
                                      const stationGroups = groups[station.uuid]
                                      return (
                                        <YStack key={stationKey} width="100%">
                                          <TreeRow
                                            depth={2}
                                            expandable
                                            label={station.regionname}
                                            onPress={() =>
                                              toggleNode(stationKey, station.uuid)
                                            }
                                            open={stationOpen}
                                          />
                                          {stationOpen ? (
                                            groupsLoading === station.uuid &&
                                            !stationGroups ? (
                                              <XStack
                                                width="100%"
                                                items="center"
                                                gap={6}
                                                pl={58}
                                                py={4}
                                              >
                                                <Spinner color="$gray9" size="small" />
                                                <Text fontSize={12} color="$gray10">
                                                  加载中…
                                                </Text>
                                              </XStack>
                                            ) : stationGroups?.length ? (
                                              stationGroups.map((group) => {
                                                const groupKey = `g:${group.uuid}`
                                                const groupOpen = expanded.has(groupKey)
                                                return (
                                                  <YStack key={groupKey} width="100%">
                                                    <TreeRow
                                                      depth={3}
                                                      expandable
                                                      label={group.regionname}
                                                      onPress={() => toggleNode(groupKey)}
                                                      open={groupOpen}
                                                    />
                                                    {groupOpen
                                                      ? (group.children ?? []).map((item) => (
                                                          <TreeRow
                                                            key={`d:${item.sn}`}
                                                            active={leaf?.sn === item.sn}
                                                            depth={4}
                                                            label={item.regionname}
                                                            onPress={() =>
                                                              selectLeaf(item, station.uuid)
                                                            }
                                                          />
                                                        ))
                                                      : null}
                                                  </YStack>
                                                )
                                              })
                                            ) : (
                                              <Text fontSize={12} color="$gray10" pl={58} py={4}>
                                                该电站暂无设备
                                              </Text>
                                            )
                                          ) : null}
                                        </YStack>
                                      )
                                    })
                                  : null}
                              </YStack>
                            )
                          })
                        : null}
                    </YStack>
                  )
                })}
              </YStack>
            )}
          </ScrollView>
        </CardBox>

        {/* 右侧：概要 + 指标 + 实时数据 + 设备信息 + 历史曲线 */}
        <YStack flex={wide ? 1 : undefined} width={wide ? undefined : '100%'} minW={0} gap={16}>
          <CardBox p={16} gap={14} minH={104}>
            {leaf ? (
              <XStack
                width="100%"
                items="flex-start"
                justify="space-between"
                gap={12}
                flexWrap="wrap"
              >
                <YStack flex={1} minW={0} gap={4}>
                  <XStack items="center" gap={8} flexWrap="wrap">
                    <Text fontSize={18} fontWeight="600" color="$color" numberOfLines={1}>
                      {stationNameOf(tree, stationUuid) || '--'}
                    </Text>
                    <Tag variant={status.variant}>{status.label}</Tag>
                  </XStack>
                  <Text fontSize={14} color="$gray10" numberOfLines={1}>
                    {deviceName || '-'} · {leaf.sn}
                  </Text>
                </YStack>
                <YStack items="flex-end" gap={6} shrink={0}>
                  <Text fontSize={14} color="$gray10">
                    最后更新：{updatedAt || '-'}
                  </Text>
                  <Tag variant="processing">实时数据</Tag>
                </YStack>
              </XStack>
            ) : (
              <EmptyState text="请选择设备" />
            )}
          </CardBox>

          <ResponsiveRow>
            <Statistic
              title="当前功率"
              value={currentPowerKw === null ? '-' : currentPowerKw.toFixed(2)}
              suffix={currentPowerKw === null ? undefined : 'kW'}
            />
            <Statistic
              title="今日发电量"
              value={dailyKwh === null ? '-' : dailyKwh.toFixed(2)}
              suffix={dailyKwh === null ? undefined : 'kWh'}
            />
            <Statistic
              title="等效利用小时"
              value={effectiveHours === null ? '-' : String(effectiveHours)}
              suffix={effectiveHours === null ? undefined : 'h'}
            />
            <Statistic
              title="设备在线率"
              value={stationStats?.rate ?? '-'}
              suffix={stationStats?.rate ? '%' : undefined}
              description={
                stationStats
                  ? `${stationStats.normal} 台在线 · ${stationStats.offline} 台离线`
                  : undefined
              }
            />
          </ResponsiveRow>

          <CardBox p={16} gap={14}>
            <XStack width="100%" items="center" justify="space-between" gap={8} flexWrap="wrap">
              <Text fontSize={16} fontWeight="600" color="$color">
                实时数据
              </Text>
              {leaf ? (
                <Text fontSize={12} color="$gray10">
                  {deviceType === 'gauge' ? '计量表' : '逆变器'}
                </Text>
              ) : null}
            </XStack>

            {dataError ? (
              <YStack width="100%" gap={8}>
                <ErrorState title="实时数据加载失败" message={dataError} />
                <XStack>
                  <AppButton
                    size="sm"
                    variant="outline"
                    onPress={() => (leaf ? void loadDeviceData(leaf) : undefined)}
                  >
                    重试
                  </AppButton>
                </XStack>
              </YStack>
            ) : null}

            {!leaf ? (
              <EmptyState compact text="请选择设备" />
            ) : dataLoading && !gauge && !inverter ? (
              <XStack width="100%" items="center" justify="center" py={40}>
                <Spinner size="large" color="$gray9" />
              </XStack>
            ) : deviceType === 'inverter' ? (
              inverter ? (
                <InverterRealtimePanel data={inverter} />
              ) : (
                <EmptyState compact text="暂无实时数据" />
              )
            ) : gauge ? (
              <GaugeRealtimePanel data={gauge} />
            ) : (
              <EmptyState compact text="暂无实时数据" />
            )}
          </CardBox>

          <CardBox p={16} gap={14}>
            <Text fontSize={16} fontWeight="600" color="$color">
              设备信息
            </Text>
            {leaf ? (
              <Descriptions columns={3} items={infoItems} />
            ) : (
              <EmptyState compact text="请选择设备" />
            )}
          </CardBox>

          {leaf && supportsHistory ? (
            <HistoryPanel key={`${leaf.sn}-${deviceType}`} deviceType={deviceType} sn={leaf.sn} />
          ) : null}
        </YStack>
      </XStack>
    </PageShell>
  )
}

/** 从电站树里取当前电站名（选中设备时无需额外请求） */
function stationNameOf(tree: MonitorTreeNode[], stationUuid: string) {
  if (!stationUuid) return ''
  for (const province of tree) {
    for (const city of province.children ?? []) {
      for (const station of city.children ?? []) {
        if (station.uuid === stationUuid) return station.regionname
      }
    }
  }
  return ''
}

export default function ChargingRealtimePage() {
  return (
    <PlatformGate platform="charging" title="营账 · 实时监测">
      <RealtimeView />
    </PlatformGate>
  )
}
