import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Platform, useWindowDimensions } from 'react-native'
import Svg, { Line, Polygon, Rect, Text as SvgText } from 'react-native-svg'
import { ScrollView, Spinner, Text, XStack, YStack, useTheme } from 'tamagui'

import { DataTable, type DataTableColumn } from '@/components/DataTable'
import { TablePager } from '@/components/TablePager'
import { SimpleAreaChart } from '@/components/charts/SimpleAreaChart'
import { useContainerWidth } from '@/components/useContainerWidth'
import { Checkbox } from '@/components/form/Checkbox'
import { AppInput } from '@/components/form/Input'
import { DateField } from '@/components/kit/DateField'
import { ChartCard } from '@/components/kit/ChartCard'
import { usePageRefresh } from '@/context/PageRefreshContext'
import { Descriptions } from '@/components/kit/Descriptions'
import { EmptyState } from '@/components/kit/EmptyState'
import { AppModal } from '@/components/kit/Modal'
import { Statistic } from '@/components/kit/Statistic'
import { TableTabs } from '@/components/kit/TableTabs'
import { CardBox, PageShell } from '@/components/kit/TableShell'
import { Tag, type TagVariant } from '@/components/kit/Tag'
import { ToolbarIcons } from '@/components/kit/ToolbarIcons'
import { Alert } from '@/components/ui/Alert'
import { AppButton } from '@/components/ui/Button'
import { useTemplateConfig } from '@/context/TemplateConfigContext'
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
 * 实时监测 —— 对照 aofeine-yz `views/oam/powerstation/monitor/index.vue`：
 *
 * 左侧「选择设备」树（省 → 市 → 电站 → 设备分组 → 设备，搜索 + 刷新）
 * → 右侧设备概要卡（名称 + 状态标签 + 设备SN/型号/额定输出功率/当日有效利用时长）
 * → 「实时数据 / 历史监控」页签：
 *   · 计量表：上月正向 / 上月反向 / 当前正向 / 当前反向 四组尖峰平谷电量 + 有功总电量；
 *   · 逆变器：转换效率 / 机身温度 / 设备状态 + 直流/交流电压电流表 + 7 项运行指标；
 *   · 历史监控：指标页签 + 日期区间 + 查询 + 导出/刷新/密度/列设置 + 表格 + 曲线。
 *
 * 数据调用沿用 `@/lib/api/monitor`；实时数据 5 分钟轮询（与参考页一致）。
 * 后端 404/500 时只展示 Alert + EmptyState，不伪造数据。
 */

const POLL_INTERVAL = 300_000
const DEFAULT_PAGE_SIZE = 10
const PAGE_SIZE_OPTIONS = [10, 20, 50, 100]
const TREE_BREAKPOINT = 1024
const WIDE_BREAKPOINT = 900

/** 与参考页一致的 10 色曲线色板（全部取自主题 token） */
const SERIES_COLORS = [
  brand[500],
  warning[500],
  gray[500],
  errorPalette[500],
  success[500],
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
type HistoryRow = { time: string } & Record<string, number | string>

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

/** 默认区间：昨天 → 今天（参考页 RangePicker 初始值） */
function defaultRange(): [string, string] {
  const end = new Date()
  const start = new Date(end)
  start.setDate(start.getDate() - 1)
  return [formatDate(start), formatDate(end)]
}

/**
 * SimpleAreaChart 没有 ECharts 的 hideOverlap：用零宽字符填充非刻度项，
 * 既保留完整数据点，又只渲染约 16 个不重叠的时间标签（并保证 key 唯一）。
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
  return state === 'Offline'
    ? { label: '离线', variant: 'error' }
    : { label: '正常', variant: 'success' }
}

/* -------------------------------------------------------------------------- */
/* 树节点                                                                     */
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
/* 计量表实时                                                                 */
/* -------------------------------------------------------------------------- */

function GaugeRealtimeView({ data }: { data: GaugeRealtime | null }) {
  const { width } = useWindowDimensions()
  const perRow = width >= 1400 ? 4 : width >= 768 ? 2 : 1
  const energy = (data?.energy ?? {}) as Record<string, number | string | undefined>
  const meterTime = display(energy.time ?? data?.time, '')

  const rowsOfGroups = useMemo(() => {
    const rows: (typeof GAUGE_GROUPS)[number][][] = []
    for (let index = 0; index < GAUGE_GROUPS.length; index += perRow) {
      rows.push(GAUGE_GROUPS.slice(index, index + perRow))
    }
    return rows
  }, [perRow])

  return (
    <YStack width="100%" gap={16}>
      <XStack width="100%" justify="flex-end">
        <Text fontSize={16} fontWeight="600" color="$color">
          抄表时间：{meterTime || '-'}
        </Text>
      </XStack>

      <YStack width="100%" gap={16} bg="$gray2" rounded={10} p={15}>
        {rowsOfGroups.map((row) => (
          <XStack key={row[0]?.title ?? 'row'} width="100%" items="stretch" gap={16}>
            {row.map((group) => (
              <CardBox key={group.title} flex={1} minW={0} overflow="hidden">
                <YStack
                  px={20}
                  py={14}
                  borderBottomWidth={1}
                  borderColor="$borderColor"
                >
                  <Text fontSize={16} fontWeight="500" color="$color">
                    {group.title}
                  </Text>
                </YStack>

                <YStack px={16} py={8} gap={0}>
                  {GAUGE_ROWS.map((item) => {
                    const value = energy[`${group.prefix}${item.field}${group.suffix}`]
                    return (
                      <XStack
                        key={item.field}
                        width="100%"
                        items="baseline"
                        justify="space-between"
                        gap={8}
                        py={10}
                      >
                        <Text fontSize={14} color="$color">
                          {item.label}
                        </Text>
                        <XStack items="baseline" gap={4}>
                          <Text fontSize={16} color="$color">
                            {display(value, '0')}
                          </Text>
                          <Text fontSize={12} color="$gray9">
                            kWh
                          </Text>
                        </XStack>
                      </XStack>
                    )
                  })}

                  <YStack width="100%" mt={4} height={104}>
                    <Statistic
                      title="有功总电量"
                      value={display(energy[`${group.prefix}ph${group.suffix}`], '0')}
                      suffix="kWh"
                    />
                  </YStack>
                </YStack>
              </CardBox>
            ))}
            {Array.from({ length: perRow - row.length }).map((_, index) => (
              <YStack key={`spacer-${index}`} flex={1} minW={0} />
            ))}
          </XStack>
        ))}
      </YStack>
    </YStack>
  )
}

/* -------------------------------------------------------------------------- */
/* 逆变器实时                                                                 */
/* -------------------------------------------------------------------------- */

function InverterDiagram({ sn }: { sn: string }) {
  const { brandColor } = useTemplateConfig()
  const theme = useTheme()
  const line = theme.gray8?.get?.() ?? gray[400]
  const label = theme.gray10?.get?.() ?? gray[600]

  return (
    <Svg width={220} height={150} viewBox="0 0 220 150">
      <Rect fill="none" height={90} rx={6} stroke={line} strokeWidth={2} width={90} x={65} y={30} />
      <SvgText fill={label} fontSize={16} textAnchor="middle" x={110} y={70}>
        直流 → 交流
      </SvgText>
      <Line stroke={line} strokeWidth={2} x1={20} x2={65} y1={55} y2={55} />
      <Line stroke={line} strokeWidth={2} x1={20} x2={65} y1={95} y2={95} />
      <Line stroke={line} strokeWidth={2} x1={155} x2={200} y1={55} y2={55} />
      <Line stroke={line} strokeWidth={2} x1={155} x2={200} y1={95} y2={95} />
      <Polygon fill={brandColor} points="200,50 200,60 210,55" />
      <Polygon fill={brandColor} points="200,90 200,100 210,95" />
      <SvgText fill={label} fontSize={11} textAnchor="middle" x={40} y={45}>
        光伏
      </SvgText>
      <SvgText fill={label} fontSize={11} textAnchor="middle" x={180} y={45}>
        电网
      </SvgText>
      <SvgText fill={label} fontSize={11} textAnchor="middle" x={110} y={140}>
        {sn}
      </SvgText>
    </Svg>
  )
}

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

function InverterRealtimeView({ data, sn }: { data: InverterRealtime | null; sn: string }) {
  const { width } = useWindowDimensions()
  const stacked = width < 1100
  const efficiency = num(data?.transFactor?.tf ?? data?.tf)
  const temperature = num(data?.temp?.tcin)
  const status = data?.status?.inverterStatus
  const { width: dcWidth, onLayout: onDcLayout } = useContainerWidth(0)
  const { width: acWidth, onLayout: onAcLayout } = useContainerWidth(0)
  const dcValueWidth = dcWidth > 0 ? Math.max(80, Math.floor((dcWidth - 90) / 2)) : 90
  const acValueWidth = acWidth > 0 ? Math.max(80, Math.floor((acWidth - 90) / 2)) : 90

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
      width: 90,
      render: (row) => (
        <XStack items="center" gap={4}>
          <Text fontSize={14} color="$blue10">
            {row.label}
          </Text>
        </XStack>
      ),
    },
    {
      align: 'center',
      key: 'voltage',
      title: '电压',
      width: dcValueWidth,
      render: (row) => (
        <Text fontSize={14} color="$color">
          {withUnit(row.voltage, 'V')}
        </Text>
      ),
    },
    {
      align: 'center',
      key: 'current',
      title: '电流',
      width: dcValueWidth,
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
      width: 90,
      render: (row) => (
        <Text fontSize={14} color="$blue10">
          {row.label}
        </Text>
      ),
    },
    {
      align: 'center',
      key: 'voltage',
      title: '电压',
      width: acValueWidth,
      render: (row) => (
        <Text fontSize={14} color="$color">
          {withUnit(row.voltage, 'V')}
        </Text>
      ),
    },
    {
      align: 'center',
      key: 'current',
      title: '电流',
      width: acValueWidth,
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

      <YStack width="100%" bg="$gray2" rounded={10} p={15}>
        <XStack
          width="100%"
          flexDirection={stacked ? 'column' : 'row'}
          items={stacked ? 'center' : 'flex-start'}
          gap={16}
        >
          <CardBox
            flatOnPhone
            flex={stacked ? undefined : 1}
            width={stacked ? '100%' : undefined}
            minW={200}
            onLayout={onDcLayout}
          >
            <DataTable columns={dcColumns} rows={dcRows} rowKey={(row) => row.key} size="small" />
          </CardBox>

          <CardBox width={stacked ? '100%' : 320} shrink={0} items="center" p={12} gap={10}>
            <InverterDiagram sn={sn} />
            <YStack width="100%" gap={8}>
              <XStack width="100%" gap={8} flexWrap="wrap">
                {stats.map((stat) => (
                  <YStack key={stat.title} flex={1} minW={100} height={108}>
                    <Statistic title={stat.title} value={stat.value} suffix={stat.suffix} />
                  </YStack>
                ))}
              </XStack>
            </YStack>
          </CardBox>

          <CardBox
            flex={stacked ? undefined : 1}
            width={stacked ? '100%' : undefined}
            minW={200}
            onLayout={onAcLayout}
          >
            <DataTable columns={acColumns} rows={acRows} rowKey={(row) => row.key} size="small" />
          </CardBox>
        </XStack>
      </YStack>
    </YStack>
  )
}

/* -------------------------------------------------------------------------- */
/* 历史监控                                                                   */
/* -------------------------------------------------------------------------- */

function HistoryPanel({ deviceType, sn }: { deviceType: DeviceType; sn: string }) {
  const { width } = useWindowDimensions()
  const wide = width >= WIDE_BREAKPOINT
  const metrics = deviceType === 'gauge' ? GAUGE_METRICS : INVERTER_METRICS
  const initialRange = useMemo(() => defaultRange(), [])

  const [metric, setMetric] = useState<string>(metrics[0]?.key ?? '')
  const [start, setStart] = useState(initialRange[0])
  const [end, setEnd] = useState(initialRange[1])
  const [series, setSeries] = useState<HistorySeries[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<null | string>(null)
  const [notice, setNotice] = useState<null | string>(null)
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE)
  const [density, setDensity] = useState<'middle' | 'small'>('middle')
  const [hidden, setHidden] = useState<string[]>([])
  const [columnOpen, setColumnOpen] = useState(false)
  const requestRef = useRef(0)
  const { width: tableWidth, onLayout: onTableLayout } = useContainerWidth(0)

  const metricTabs = useMemo(
    () => metrics.map((item) => ({ label: item.label, value: item.key })),
    [metrics]
  )

  const metricLabel = useMemo(
    () => metrics.find((item) => item.key === metric)?.label ?? '',
    [metric, metrics]
  )

  const categories = useMemo(
    () => series.map((item) => item.category).filter(Boolean),
    [series]
  )

  const visibleCategories = useMemo(
    () => categories.filter((category) => !hidden.includes(category)),
    [categories, hidden]
  )

  const showTime = !hidden.includes('time')

  const rows = useMemo<HistoryRow[]>(() => {
    const map = new Map<string, HistoryRow>()
    for (const item of series) {
      for (const point of item.echartVOList ?? []) {
        if (!point?.time) continue
        let row = map.get(point.time)
        if (!row) {
          row = { time: point.time }
          map.set(point.time, row)
        }
        row[item.category] = point.data
      }
    }
    return [...map.values()].sort((a, b) => (a.time < b.time ? -1 : a.time > b.time ? 1 : 0))
  }, [series])

  const columns = useMemo<DataTableColumn<HistoryRow>[]>(() => {
    const list: DataTableColumn<HistoryRow>[] = []
    const valueCount = visibleCategories.length
    const available = tableWidth > 0 ? Math.max(320, tableWidth - 24) : 0
    // 与参考页一致：曲线少时按比例铺满表格，曲线多时固定列宽后横向滚动
    const timeWidth =
      available > 0
        ? Math.max(180, Math.round(available * (valueCount <= 1 ? 0.45 : 0.32)))
        : 190
    const valueWidth =
      available > 0
        ? Math.max(130, Math.floor((available - (showTime ? timeWidth : 0)) / Math.max(valueCount, 1)))
        : wide
          ? 130
          : 150

    if (showTime) {
      list.push({
        key: 'time',
        title: '时间',
        width: timeWidth,
        render: (row) => (
          <Text fontSize={14} color="$color">
            {row.time}
          </Text>
        ),
      })
    }
    for (const category of visibleCategories) {
      list.push({
        key: category,
        title: category,
        width: valueWidth,
        render: (row) => (
          <Text fontSize={14} color="$color">
            {display(row[category])}
          </Text>
        ),
      })
    }
    return list
  }, [showTime, tableWidth, visibleCategories, wide])

  const pages = Math.max(1, Math.ceil(rows.length / pageSize))
  const pagedRows = useMemo(
    () => rows.slice((page - 1) * pageSize, page * pageSize),
    [page, pageSize, rows]
  )

  const chart = useMemo(() => {
    if (rows.length === 0 || visibleCategories.length === 0) return null
    return {
      categories: sparseLabels(rows.map((row) => row.time.slice(5, 16))),
      series: visibleCategories.map((category, index) => ({
        color: SERIES_COLORS[index % SERIES_COLORS.length] ?? brand[500],
        data: rows.map((row) => {
          const value = Number(row[category])
          return Number.isFinite(value) ? value : 0
        }),
        name: category,
      })),
    }
  }, [rows, visibleCategories])

  const requestRange = useCallback(() => {
    if (!start || !end) {
      // 与参考页一致：未选日期时取「昨天此刻 + 1 小时」开始的 24 小时
      const from = new Date()
      from.setDate(from.getDate() - 1)
      from.setHours(from.getHours() + 1, 0, 0, 0)
      const to = new Date(from)
      to.setDate(to.getDate() + 1)
      return { endTime: formatDateTime(to), startTime: formatDateTime(from) }
    }
    return { endTime: `${end} 23:59:59`, startTime: `${start} 00:00:00` }
  }, [end, start])

  const load = useCallback(async () => {
    if (!sn || !metric) return
    const requestId = requestRef.current + 1
    requestRef.current = requestId
    setLoading(true)
    setError(null)
    setNotice(null)
    try {
      const params = {
        deviceParameterEnum: metric,
        sn,
        ...requestRange(),
      }
      const data =
        deviceType === 'gauge'
          ? await getHistoryGaugeTable(params)
          : await getHistoryDev(params)
      if (requestRef.current !== requestId) return
      const safe = Array.isArray(data) ? data : []
      const nextCategories = safe.map((item) => item.category).filter(Boolean)
      setSeries(safe)
      setPage(1)
      setHidden((prev) =>
        prev.filter((item) => item === 'time' || nextCategories.includes(item))
      )
    } catch (err) {
      if (requestRef.current !== requestId) return
      setSeries([])
      setError(errorMessage(err, '历史数据加载失败'))
    } finally {
      if (requestRef.current === requestId) setLoading(false)
    }
  }, [deviceType, metric, requestRange, sn])

  // 指标切换时按当前日期区间重新查询；日期改动只在点「查询」后生效
  const loadRef = useRef(load)
  loadRef.current = load
  useEffect(() => {
    void loadRef.current()
  }, [metric])

  const toggleColumn = (key: string) => {
    setHidden((prev) =>
      prev.includes(key) ? prev.filter((item) => item !== key) : [...prev, key]
    )
    setPage(1)
  }

  const toggleDensity = () => {
    setDensity((prev) => (prev === 'middle' ? 'small' : 'middle'))
  }

  const handleExport = () => {
    setNotice(null)
    if (rows.length === 0) {
      setNotice('暂无可导出的数据')
      return
    }
    if (Platform.OS !== 'web' || typeof document === 'undefined') {
      setNotice('当前平台暂不支持导出')
      return
    }
    const headers = [
      ...(showTime ? ['时间'] : []),
      ...visibleCategories,
    ]
    const body = rows
      .map(
        (row) =>
          `<tr>${[
            ...(showTime ? [row.time] : []),
            ...visibleCategories.map((category) => display(row[category], '')),
          ]
            .map((cell) => `<td>${cell}</td>`)
            .join('')}</tr>`
      )
      .join('')
    const html = `<html xmlns:x="urn:schemas-microsoft-com:office:excel"><head><meta charset="utf-8" /></head><body><table border="1"><thead><tr>${headers
      .map((header) => `<th>${header}</th>`)
      .join('')}</tr></thead><tbody>${body}</tbody></table></body></html>`
    const blob = new Blob([`\ufeff${html}`], {
      type: 'application/vnd.ms-excel;charset=utf-8',
    })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `导出${formatDate(new Date())}.xls`
    link.click()
    URL.revokeObjectURL(url)
    setNotice('已导出当前指标的历史数据')
  }

  return (
    <YStack width="100%" gap={12}>
      <TableTabs
        tabs={metricTabs.map((tab) => ({ ...tab }))}
        value={metric}
        onChange={(value) => setMetric(value)}
      />

      <XStack
        width="100%"
        items="center"
        justify="space-between"
        gap={12}
        flexWrap="wrap"
      >
        <XStack items="center" gap={8} flexWrap="wrap">
          <YStack width={wide ? 170 : '100%'}>
            <DateField
              mode="date"
              onChange={setStart}
              placeholder="开始日期"
              value={start}
            />
          </YStack>
          <Text fontSize={14} color="$gray10">
            至
          </Text>
          <YStack width={wide ? 170 : '100%'}>
            <DateField
              mode="date"
              onChange={setEnd}
              placeholder="结束日期"
              value={end}
            />
          </YStack>
          {/* 按钮默认即 32px，与上方日期输入同高 */}
          <AppButton variant="default" onPress={() => void load()}>
            查询
          </AppButton>
        </XStack>

        <XStack items="center" ml="auto">
          <ToolbarIcons
            densityLabel={density === 'middle' ? '紧凑密度' : '标准密度'}
            onDensity={toggleDensity}
            onExport={handleExport}
            onRefresh={() => void load()}
            onSettings={() => setColumnOpen(true)}
          />
        </XStack>
      </XStack>

      {notice ? (
        <Text fontSize={12} color="$green10">
          {notice}
        </Text>
      ) : null}

      {error ? (
        <YStack width="100%" gap={8}>
          <Alert variant="error" title="历史数据加载失败" message={error} />
          <XStack>
            <AppButton size="sm" variant="outline" onPress={() => void load()}>
              重试
            </AppButton>
          </XStack>
        </YStack>
      ) : null}

      <YStack width="100%" bg="$gray2" rounded={10} p={15} gap={16}>
        <CardBox overflow="hidden">
          <YStack px={12} pt={4} onLayout={onTableLayout} width="100%">
            <DataTable
              columns={columns}
              emptyText="暂无数据"
              loading={loading}
              rowKey={(row) => row.time}
              rows={pagedRows}
              size={density}
            />
            <YStack px={8} pb={4}>
              <TablePager
                loading={loading}
                onPageChange={(next) => setPage(next)}
                onPageSizeChange={(size) => {
                  setPageSize(size)
                  setPage(1)
                }}
                page={page}
                pageSize={pageSize}
                pageSizeOptions={PAGE_SIZE_OPTIONS}
                pages={pages}
                total={rows.length}
              />
            </YStack>
          </YStack>
        </CardBox>

        <ChartCard
          title={metricLabel ? `${metricLabel}历史曲线` : '历史曲线'}
          extra={
            <Text fontSize={12} color="$gray9">
              {start || '-'} 至 {end || '-'}
            </Text>
          }
        >
          {loading ? (
            <XStack width="100%" items="center" justify="center" py={40}>
              <Spinner size="large" color="$gray9" />
            </XStack>
          ) : chart ? (
            <SimpleAreaChart
              categories={chart.categories}
              height={360}
              series={chart.series}
            />
          ) : (
            <EmptyState compact text="暂无数据" />
          )}
        </ChartCard>
      </YStack>

      <AppModal
        footer={
          <XStack width="100%" items="center" justify="space-between">
            <AppButton variant="link" onPress={() => setHidden([])}>
              重置
            </AppButton>
            <AppButton variant="primary" onPress={() => setColumnOpen(false)}>
              关闭
            </AppButton>
          </XStack>
        }
        onClose={() => setColumnOpen(false)}
        open={columnOpen}
        title="列设置"
        width={420}
      >
        <YStack gap={12}>
          <Text fontSize={14} color="$gray10">
            勾选需要在表格中展示的列。
          </Text>
          <Checkbox checked={showTime} label="时间" onChange={() => toggleColumn('time')} />
          {categories.map((category) => (
            <Checkbox
              key={category}
              checked={!hidden.includes(category)}
              label={category}
              onChange={() => toggleColumn(category)}
            />
          ))}
        </YStack>
      </AppModal>
    </YStack>
  )
}

/* -------------------------------------------------------------------------- */
/* 页面                                                                       */
/* -------------------------------------------------------------------------- */

export default function RealtimeMonitorPage() {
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
  const [info, setInfo] = useState<MonitorDevice | null>(null)
  const [gauge, setGauge] = useState<GaugeRealtime | null>(null)
  const [inverter, setInverter] = useState<InverterRealtime | null>(null)
  const [dataLoading, setDataLoading] = useState(false)
  const [dataError, setDataError] = useState<null | string>(null)
  const [tab, setTab] = useState<'history' | 'real'>('real')

  const groupCache = useRef(new Map<string, MonitorDeviceGroup[]>())
  const requestRef = useRef(0)
  const selectedRef = useRef<null | { leaf: MonitorDeviceLeaf; stationUuid: string }>(null)
  const selectedSnRef = useRef('')
  const bootstrappedRef = useRef(false)

  const deviceType: DeviceType = leaf?.typeName === '逆变器' ? 'inverter' : 'gauge'
  const supportsHistory = ['计量表', '逆变器'].includes(leaf?.typeName ?? '')
  const status = statusOf(info?.alarmstate ?? leaf?.alarmState)
  const deviceName = info?.name || leaf?.regionname || ''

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
      const changed = selectedSnRef.current !== target.sn
      selectedSnRef.current = target.sn
      selectedRef.current = { leaf: target, stationUuid: station }
      setLeaf(target)
      const historySupported = ['计量表', '逆变器'].includes(target.typeName ?? '')
      if (changed || !historySupported) setTab('real')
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

  /** 默认选中第一个省 / 市 / 电站下的第一台设备（参考页 bootstrap） */
  const bootstrap = useCallback(
    async (data: MonitorTreeNode[]) => {
      const province = data[0]
      const city = province?.children?.[0]
      const station = city?.children?.[0]
      if (!province || !city || !station) return
      setExpanded(
        new Set([`p:${province.uuid}`, `c:${city.uuid}`, `st:${station.uuid}`])
      )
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

      // 搜索：展开省市，并预加载前 20 座电站的设备分组，保证设备 SN 可被搜索到
      const keys: string[] = []
      const stationUuids: string[] = []
      for (const province of data) {
        keys.push(`p:${province.uuid}`)
        for (const city of province.children ?? []) {
          keys.push(`c:${city.uuid}`)
          for (const station of city.children ?? []) {
            stationUuids.push(station.uuid)
          }
        }
      }
      for (const uuid of stationUuids.slice(0, 20)) {
        keys.push(`st:${uuid}`)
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

  // 搜索框：300ms 防抖后重新拉树（参考页行为）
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

  usePageRefresh(handleRefresh)

  const descItems = leaf
    ? [
        { label: '设备SN', value: leaf.sn },
        { label: '设备型号', value: display(info?.model) },
        ...(deviceType === 'inverter'
          ? [
              {
                label: '额定输出功率',
                value:
                  info?.value === null || info?.value === undefined || info?.value === ''
                    ? '-'
                    : `${info.value}W`,
              },
              {
                label: '当日有效利用时长',
                value:
                  info?.effective === null || info?.effective === undefined
                    ? '-'
                    : String(info.effective),
              },
            ]
          : []),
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
        {/* 左侧：选择设备树 */}
        <CardBox width={wide ? 330 : '100%'} shrink={0} p={wide ? 20 : 16} gap={12}>
          <XStack width="100%" items="center" justify="space-between" gap={8}>
            <Text fontSize={18} fontWeight="600" color="$color">
              选择设备
            </Text>
            <ToolbarIcons onRefresh={handleRefresh} />
          </XStack>

          <AppInput
            allowClear
            onChangeText={setKeyword}
            placeholder="请输入电站名称或设备SN"
            value={keyword}
          />

          {treeError ? (
            <YStack width="100%" gap={8}>
              <Alert variant="error" title="电站树加载失败" message={treeError} />
              <XStack>
                <AppButton size="sm" variant="outline" onPress={handleRefresh}>
                  重新加载
                </AppButton>
              </XStack>
            </YStack>
          ) : null}

          <ScrollView
            maxH={wide ? Math.max(360, height - 320) : 320}
            showsVerticalScrollIndicator
            width="100%"
          >
            {treeLoading ? (
              <YStack width="100%" items="center" py={24}>
                <Spinner color="$gray9" size="small" />
              </YStack>
            ) : treeError ? null : tree.length === 0 ? (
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
                                                      ? (group.children ?? []).map(
                                                          (item) => (
                                                            <TreeRow
                                                              key={`d:${item.sn}`}
                                                              active={leaf?.sn === item.sn}
                                                              depth={4}
                                                              label={item.regionname}
                                                              onPress={() =>
                                                                selectLeaf(
                                                                  item,
                                                                  station.uuid
                                                                )
                                                              }
                                                            />
                                                          )
                                                        )
                                                      : null}
                                                  </YStack>
                                                )
                                              })
                                            ) : stationGroups ? (
                                              <Text
                                                fontSize={12}
                                                color="$gray10"
                                                pl={58}
                                                py={4}
                                              >
                                                该电站暂无设备
                                              </Text>
                                            ) : (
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

        {/* 右侧：设备概要 + 实时 / 历史 */}
        <YStack
          flex={wide ? 1 : undefined}
          width={wide ? undefined : '100%'}
          minW={0}
          gap={16}
        >
          <CardBox p={16} gap={14} minH={104}>
            {leaf ? (
              <>
                <XStack width="100%" items="center" gap={10} flexWrap="wrap">
                  <Text fontSize={18} fontWeight="600" color="$color" numberOfLines={1}>
                    {deviceName}
                  </Text>
                  <Tag variant={status.variant}>{status.label}</Tag>
                </XStack>
                <Descriptions columns={3} items={descItems} />
              </>
            ) : (
              <EmptyState text="请选择设备" />
            )}
          </CardBox>

          {leaf ? (
            <CardBox p={0} overflow="hidden">
              <YStack width="100%" px={16} pt={4}>
                <TableTabs
                  onChange={(value) => setTab(value === 'history' ? 'history' : 'real')}
                  tabs={
                    supportsHistory
                      ? [
                          { label: '实时数据', value: 'real' },
                          { label: '历史监控', value: 'history' },
                        ]
                      : [{ label: '实时数据', value: 'real' }]
                  }
                  value={tab}
                />
              </YStack>

              <YStack width="100%" p={16} gap={16}>
                {dataError ? (
                  <YStack width="100%" gap={8}>
                    <Alert variant="error" title="实时数据加载失败" message={dataError} />
                    <XStack>
                      <AppButton
                        size="sm"
                        variant="outline"
                        onPress={() => void loadDeviceData(leaf)}
                      >
                        重试
                      </AppButton>
                    </XStack>
                  </YStack>
                ) : null}

                {tab === 'history' && supportsHistory ? (
                  <HistoryPanel
                    key={`${leaf.sn}-${deviceType}`}
                    deviceType={deviceType}
                    sn={leaf.sn}
                  />
                ) : dataLoading && !gauge && !inverter ? (
                  <XStack width="100%" items="center" justify="center" py={40}>
                    <Spinner size="large" color="$gray9" />
                  </XStack>
                ) : dataError && !gauge && !inverter ? null : deviceType === 'inverter' ? (
                  inverter ? (
                    <InverterRealtimeView data={inverter} sn={leaf.sn} />
                  ) : (
                    <EmptyState compact text="暂无实时数据" />
                  )
                ) : gauge ? (
                  <GaugeRealtimeView data={gauge} />
                ) : (
                  <EmptyState compact text="暂无实时数据" />
                )}
              </YStack>
            </CardBox>
          ) : null}
        </YStack>
      </XStack>
    </PageShell>
  )
}
