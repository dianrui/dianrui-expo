import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Platform, useWindowDimensions } from 'react-native'
import Svg, { Circle, Line, Path, Polygon, Rect, Text as SvgText } from 'react-native-svg'
import { Button, ScrollView, Spinner, Text, XStack, YStack, useTheme } from 'tamagui'

import { DataTable, type DataTableColumn } from '@/components/DataTable'
import { TablePager } from '@/components/TablePager'
import { SimpleAreaChart } from '@/components/charts/SimpleAreaChart'
import { AppInput } from '@/components/form/Input'
import { useContainerWidth } from '@/components/useContainerWidth'
import { ChartCard } from '@/components/kit/ChartCard'
import { DateField } from '@/components/kit/DateField'
import { Descriptions, type DescriptionItem } from '@/components/kit/Descriptions'
import { EmptyState } from '@/components/kit/EmptyState'
import { TableTabs } from '@/components/kit/TableTabs'
import { CardBox, PageShell } from '@/components/kit/TableShell'
import { Tag, type TagVariant } from '@/components/kit/Tag'
import { Tooltip as KitTooltip } from '@/components/kit/Tooltip'
import { PlatformGate } from '@/components/PlatformGate'
import { Alert } from '@/components/ui/Alert'
import { AppButton } from '@/components/ui/Button'
import { useTemplateConfig } from '@/context/TemplateConfigContext'
import { gray, success, warning } from '@/theme/colors'
import {
  getGaugeRealtime,
  getHistoryDev,
  getHistoryGaugeTable,
  getInverterRealtime,
  getMonitorDeviceBySn,
  getMonitorDevicesByStation,
  getMonitorStations,
  type GaugeRealtime,
  type HistorySeries,
  type InverterRealtime,
  type MonitorDevice,
  type MonitorStationRow,
} from '@/lib/api/monitor'

/**
 * 营账 · 设备监测 —— 对照 aofeine-yz `views/power-station/device/monitor.vue`：
 *
 * 左栏设备面板（电站名 + 切换电站 → 设备类型页签（计量表 / 逆变器 / 摄像头 /
 * 市电监测 / 干刷机器人）→ 设备卡片；「切换电站」后变为 选择电站 + 搜索电站 +
 * 电站卡片 + 加载更多 / 没有更多了）
 * → 右侧设备概要（名称 + 状态标签 + 所属电站 + 设备SN / 设备型号 /
 *   逆变器：额定输出功率(W) · 当日有效利用时长(h) / 干刷机器人：实时状态）
 * → 「实时数据 / 历史监控」页签：
 *   · 计量表（monitor-meter-realtime.vue）抄表时间 + 上月正向 / 上月反向 /
 *     当前正向 / 当前反向 四张卡（尖峰平谷 + 有功总电量 kWh）；
 *   · 逆变器（monitor-inverter-realtime.vue）转换效率 / 机身温度 / 设备状态 +
 *     直流表 + DC→AC 示意 + 7 项运行指标 + 交流表；
 *   · 历史监控（monitor-history.vue）指标页签 + 日期区间 + 查询 / 重置 / 导出 +
 *     时间/指标表格 + 分页 + 历史曲线。
 *
 * 摄像头 / 市电监测 / 干刷机器人在参考页用的是演示数据，Expo 端没有对应接口：
 * 只显示「接口待接入」提示 + EmptyState，不造假数据。
 * 接口全部走 `@/lib/api/monitor`，404/500 时显示 Alert / EmptyState 并保留重试。
 */

const STATION_PAGE_SIZE = 15
const PANEL_BREAKPOINT = 1024
const STACK_BREAKPOINT = 1100
const PAGE_SIZE_OPTIONS = [10, 20, 50]

const DEVICE_TYPES = ['计量表', '逆变器', '摄像头', '市电监测', '干刷机器人'] as const
type DeviceType = (typeof DEVICE_TYPES)[number]

const GAUGE_GROUPS = [
  { prefix: 'lm', suffix: 'Plus', title: '上月正向' },
  { prefix: 'lm', suffix: 'Minus', title: '上月反向' },
  { prefix: '', suffix: 'Plus', title: '当前正向' },
  { prefix: '', suffix: 'Minus', title: '当前反向' },
] as const

const GAUGE_PERIODS = [
  { field: 'topPh', label: '尖' },
  { field: 'peakPh', label: '峰' },
  { field: 'flatPh', label: '平' },
  { field: 'valleyPh', label: '谷' },
] as const

type MetricDef = {
  value: string
  label: string
  unit: string
  digits: number
}

/** 逆变器历史指标（monitor-history.vue，顺序与接口 deviceParameterEnum 一致） */
const INVERTER_METRICS: MetricDef[] = [
  { value: 'GENERATION', label: '发电量', unit: 'kWh', digits: 1 },
  { value: 'VOLTAGE_DC', label: '直流电压', unit: 'V', digits: 1 },
  { value: 'CURRENT_DC', label: '直流电流', unit: 'A', digits: 1 },
  { value: 'POWER_DC', label: '直流总功率', unit: 'kW', digits: 2 },
  { value: 'VOLTAGE_AC', label: '交流电压', unit: 'V', digits: 1 },
  { value: 'CURRENT_AC', label: '交流电流', unit: 'A', digits: 1 },
  { value: 'POWER_ACTIVE', label: '输出有功功率', unit: 'kW', digits: 2 },
  { value: 'POWER_REACTIVE', label: '交流侧无功功率', unit: 'kvar', digits: 2 },
  { value: 'POWER_FACTOR', label: '功率因数', unit: '', digits: 3 },
  { value: 'FREQUENCY', label: '频率', unit: 'Hz', digits: 2 },
  { value: 'EFFICIENCY', label: '转换效率', unit: '%', digits: 2 },
  { value: 'TEMPERATURE', label: '温度', unit: '℃', digits: 1 },
  { value: 'STATUS', label: '设备状态', unit: '', digits: 0 },
]

/** 计量表历史指标（monitor-history.vue，顺序与接口 deviceParameterEnum 一致） */
const METER_METRICS: MetricDef[] = [
  { value: 'REVERSE_PEAK', label: '上月反向有功尖电量', unit: 'kWh', digits: 1 },
  { value: 'REVERSE_OFF_PEAK', label: '上月反向有功谷电量', unit: 'kWh', digits: 1 },
  { value: 'REVERSE_SHOULDER', label: '上月反向有功平电量', unit: 'kWh', digits: 1 },
  { value: 'REVERSE_VALLEY', label: '上月反向有功峰电量', unit: 'kWh', digits: 1 },
  { value: 'FORWARD_PEAK', label: '上月正向有功尖电量', unit: 'kWh', digits: 1 },
  { value: 'FORWARD_OFF_PEAK', label: '上月正向有功谷电量', unit: 'kWh', digits: 1 },
  { value: 'FORWARD_SHOULDER', label: '上月正向有功平电量', unit: 'kWh', digits: 1 },
  { value: 'FORWARD_VALLEY', label: '上月正向有功峰电量', unit: 'kWh', digits: 1 },
  { value: 'REVERSE_TOTAL', label: '反向总有功电能', unit: 'kWh', digits: 1 },
  { value: 'FORWARD_TOTAL', label: '正向总有功电能', unit: 'kWh', digits: 1 },
  { value: 'CURRENT_FORWARD_PEAK', label: '当前正向有功峰电量', unit: 'kWh', digits: 1 },
  { value: 'CURRENT_REVERSE_PEAK', label: '当前反向有功峰电量', unit: 'kWh', digits: 1 },
  { value: 'CURRENT_FORWARD_SHOULDER', label: '当前正向有功平电量', unit: 'kWh', digits: 1 },
  { value: 'CURRENT_REVERSE_SHOULDER', label: '当前反向有功平电量', unit: 'kWh', digits: 1 },
  { value: 'CURRENT_FORWARD_VALLEY', label: '当前正向有功谷电量', unit: 'kWh', digits: 1 },
  { value: 'CURRENT_REVERSE_VALLEY', label: '当前反向有功谷电量', unit: 'kWh', digits: 1 },
  { value: 'CURRENT_FORWARD_PEAK_SHOULDER', label: '当前正向有功尖峰电量', unit: 'kWh', digits: 1 },
  { value: 'CURRENT_REVERSE_PEAK_SHOULDER', label: '当前反向有功尖峰电量', unit: 'kWh', digits: 1 },
]

type DeviceStatus = '正常' | '告警' | '离线'
type StationItem = {
  address: string
  name: string
  status: DeviceStatus
  uuid: string
}
type DeviceItem = {
  id: string
  model: string
  name: string
  sn: string
  status: DeviceStatus
  type: DeviceType
}
type HistoryPoint = { time: string; value: number }

/* -------------------------------------------------------------------------- */
/* 工具                                                                       */
/* -------------------------------------------------------------------------- */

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

function round(value: number, digits = 1) {
  const factor = 10 ** digits
  return Math.round(value * factor) / factor
}

/** monitor-mock.ts `formatNumber`：千分位 + 固定小数位 */
function formatNumber(value: number, digits = 1) {
  const safe = Number.isFinite(value) ? value : 0
  return safe.toLocaleString('zh-CN', {
    maximumFractionDigits: digits,
    minimumFractionDigits: digits,
  })
}

function pad2(value: number) {
  return value < 10 ? `0${value}` : String(value)
}

function formatDate(date: Date) {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`
}

function parseDate(value: string) {
  const [year, month, day] = value.split('-').map((part) => Number(part))
  if (!year || !month || !day) return null
  return new Date(year, month - 1, day)
}

function addDays(value: string, days: number) {
  const date = parseDate(value)
  if (!date) return value
  date.setDate(date.getDate() + days)
  return formatDate(date)
}

function diffDays(start: string, end: string) {
  const from = parseDate(start)
  const to = parseDate(end)
  if (!from || !to) return 0
  return Math.round((to.getTime() - from.getTime()) / 86_400_000)
}

/** 参考页 `readTime`：`YYYY-MM-DD HH:00:00` */
function readTimeNow() {
  const now = new Date()
  return `${formatDate(now)} ${pad2(now.getHours())}:00:00`
}

function statusOf(raw?: string): DeviceStatus {
  const text = String(raw ?? '')
  if (/alarm|告警/i.test(text)) return '告警'
  if (/offline|离线/i.test(text)) return '离线'
  return '正常'
}

function statusVariant(status: DeviceStatus): TagVariant {
  if (status === '正常') return 'success'
  if (status === '告警') return 'warning'
  return 'error'
}

/** 参考页 `stationStatusClass`：正常绿 / 告警橙 / 其他次要色 */
function statusColor(status: DeviceStatus) {
  if (status === '正常') return success[600]
  if (status === '告警') return warning[500]
  return gray[500]
}

/** 参考页 `deviceTypeOf` + monitor.vue 的兜底：非逆变器/摄像头/市电/机器人按计量表 */
function typeOfDevice(title: string): DeviceType {
  if (title.includes('逆变')) return '逆变器'
  if (title.includes('摄像头')) return '摄像头'
  if (title.includes('市电')) return '市电监测'
  if (title.includes('机器人')) return '干刷机器人'
  return '计量表'
}

function toStation(row: MonitorStationRow): StationItem {
  return {
    address: display(row.address, ''),
    name: display(row.name, ''),
    status: statusOf(row.powerstationalarmstate),
    uuid: display(row.uuid, ''),
  }
}

function toDevice(row: MonitorDevice): DeviceItem {
  const title = display(row.title ?? row.deviceType, '')
  const model = row.model ?? (row.modelname as null | string | undefined)
  return {
    id: display(row.id ?? row.sn, ''),
    model: display(model, '-'),
    name: display(row.name, ''),
    sn: display(row.sn, ''),
    status: statusOf(row.alarmstate),
    type: typeOfDevice(title),
  }
}

/** SimpleAreaChart 没有 hideOverlap：用零宽字符把非刻度项留空 */
function sparseLabels(labels: string[]) {
  const every = Math.max(1, Math.ceil(labels.length / 16))
  return labels.map((label, index) =>
    index % every === 0 || index === labels.length - 1
      ? label
      : '\u200B'.repeat(index + 1)
  )
}

/** 历史接口返回 [{ category, echartVOList }]，参考页展平成单条曲线 */
function flattenPoints(series: HistorySeries[] | null | undefined): HistoryPoint[] {
  const map = new Map<string, number>()
  for (const item of series ?? []) {
    for (const point of item?.echartVOList ?? []) {
      if (!point?.time) continue
      const value = Number(point.data)
      if (Number.isFinite(value)) map.set(point.time, value)
    }
  }
  return [...map.entries()]
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([time, value]) => ({ time, value }))
}

/* -------------------------------------------------------------------------- */
/* 图标 / 面板按钮                                                            */
/* -------------------------------------------------------------------------- */

function SwapIcon({ color }: { color: string }) {
  return (
    <Svg width={16} height={16} viewBox="0 0 24 24" fill="none">
      <Path
        d="M4 8h13m0 0-3.5-3.5M17 8l-3.5 3.5M20 16H7m0 0 3.5-3.5M7 16l3.5 3.5"
        stroke={color}
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={1.75}
      />
    </Svg>
  )
}

function SearchIcon({ color }: { color: string }) {
  return (
    <Svg width={14} height={14} viewBox="0 0 24 24" fill="none">
      <Circle cx={11} cy={11} r={6.5} stroke={color} strokeWidth={1.75} />
      <Path d="m20 20-4.4-4.4" stroke={color} strokeLinecap="round" strokeWidth={1.75} />
    </Svg>
  )
}

/** Ant Design `Button type="text" size="small"` 纯图标按钮（参考页 ArrowRightLeft） */
function PanelIconButton({
  children,
  label,
  onPress,
}: {
  children: ReactNode
  label: string
  onPress: () => void
}) {
  return (
    <KitTooltip label={label}>
      <Button
        unstyled
        aria-label={label}
        cursor="pointer"
        height={28}
        items="center"
        justify="center"
        pressStyle={{ opacity: 0.6 }}
        rounded={6}
        width={28}
        hoverStyle={{ bg: '$backgroundHover' }}
        onPress={onPress}
      >
        {children}
      </Button>
    </KitTooltip>
  )
}

/* -------------------------------------------------------------------------- */
/* 响应式栅格                                                                 */
/* -------------------------------------------------------------------------- */

/** 1 列（<768）/ 2 列（≥768）/ 4 列（≥1280），对齐参考页 grid-cols-1 sm:2 xl:4 */
function ResponsiveGrid({ items }: { items: ReactNode[] }) {
  const { width } = useWindowDimensions()
  const count = width >= 1280 ? 4 : width >= 768 ? 2 : 1

  return (
    <XStack width="100%" flexWrap="wrap" mx={-8} my={-8}>
      {items.map((item, index) => (
        <YStack key={index} width={`${100 / count}%`} px={8} py={8}>
          {item}
        </YStack>
      ))}
    </XStack>
  )
}

/* -------------------------------------------------------------------------- */
/* 计量表实时数据（monitor-meter-realtime.vue）                                */
/* -------------------------------------------------------------------------- */

function GaugePanel({ data, readTime }: { data: GaugeRealtime | null; readTime: string }) {
  const energy = (data?.energy ?? {}) as Record<string, number | string | undefined>
  const meterTime = display(energy.time ?? data?.time, '') || readTime

  const cards = GAUGE_GROUPS.map((group) => {
    const values = GAUGE_PERIODS.map((period) => ({
      label: period.label,
      value: round(num(energy[`${group.prefix}${period.field}${group.suffix}`]), 4),
    }))
    const total = values.reduce((sum, item) => sum + item.value, 0)

    return (
      <CardBox key={group.title} overflow="hidden">
        <YStack px={12} py={10} borderBottomWidth={1} borderColor="$borderColor">
          <Text fontSize={14} fontWeight="500" color="$color">
            {group.title}
          </Text>
        </YStack>

        <YStack px={12} py={10} gap={2}>
          {values.map((item) => (
            <XStack
              key={item.label}
              width="100%"
              items="baseline"
              justify="space-between"
              gap={12}
              py={4}
            >
              <Text fontSize={14} color="$gray10">
                {item.label}
              </Text>
              <Text fontSize={14} color="$color">
                {formatNumber(item.value)}
              </Text>
            </XStack>
          ))}

          <XStack
            width="100%"
            items="baseline"
            justify="space-between"
            gap={12}
            mt={8}
            pt={8}
            borderTopWidth={1}
            borderColor="$borderColor"
          >
            <Text fontSize={14} fontWeight="500" color="$color">
              有功总电量
            </Text>
            <XStack items="baseline" gap={4}>
              <Text fontSize={18} fontWeight="600" color="$color">
                {formatNumber(total)}
              </Text>
              <Text fontSize={12} color="$gray10">
                kWh
              </Text>
            </XStack>
          </XStack>
        </YStack>
      </CardBox>
    )
  })

  return (
    <YStack width="100%" gap={12}>
      <XStack width="100%" justify="flex-end">
        <Text fontSize={14} color="$gray10">
          抄表时间：{meterTime || '-'}
        </Text>
      </XStack>
      <ResponsiveGrid items={cards} />
    </YStack>
  )
}

/* -------------------------------------------------------------------------- */
/* 逆变器实时数据（monitor-inverter-realtime.vue）                             */
/* -------------------------------------------------------------------------- */

/** 参考页 `customRender: text ? `${text} V` : ''`：0 值不显示单位 */
function withUnit(value: number, unit: string) {
  return value ? `${value} ${unit}` : ''
}

function DcAcDiagram() {
  const { brandColor } = useTemplateConfig()
  const theme = useTheme()
  const line = theme.gray8?.get?.() ?? gray[400]
  const label = theme.gray10?.get?.() ?? gray[600]

  return (
    <Svg width={240} height={64} viewBox="0 0 240 64">
      <Rect fill="none" height={44} rx={4} stroke={line} strokeWidth={1.5} width={150} x={45} y={10} />
      <SvgText fill={label} fontSize={13} textAnchor="middle" x={120} y={37}>
        DC → AC
      </SvgText>
      <Line stroke={line} strokeWidth={1.5} x1={12} x2={45} y1={24} y2={24} />
      <Line stroke={line} strokeWidth={1.5} x1={12} x2={45} y1={40} y2={40} />
      <Line stroke={line} strokeWidth={1.5} x1={195} x2={228} y1={24} y2={24} />
      <Line stroke={line} strokeWidth={1.5} x1={195} x2={228} y1={40} y2={40} />
      <Polygon fill={brandColor} points="228,19 228,29 238,24" />
      <Polygon fill={brandColor} points="228,35 228,45 238,40" />
    </Svg>
  )
}

/** 直流通道取值：优先 `u1…u30` / `i1…i30`，兼容 `pv1U` / `pv1I` 与纯数组顺序 */
function channelValue(
  map: Record<string, number> | undefined,
  channel: number,
  prefix: 'i' | 'u'
) {
  if (!map) return 0
  const keyed = map[`${prefix}${channel}`] ?? map[`pv${channel}${prefix.toUpperCase()}`]
  if (keyed !== undefined && keyed !== null) return num(keyed)
  const list = Object.values(map).filter((value) => typeof value === 'number')
  return num(list[channel - 1])
}

/** 三相取值：优先 ua/ub/uc（ia/ib/ic），否则退回对象值顺序 */
function phaseValues(map: Record<string, number> | undefined, keys: string[]) {
  const list = Object.values(map ?? {}).filter((value) => typeof value === 'number')
  return keys.map((key, index) => num(map?.[key] ?? list[index]))
}

function InverterPanel({ data }: { data: InverterRealtime | null }) {
  const { width } = useWindowDimensions()
  const stacked = width < STACK_BREAKPOINT
  const { width: dcWidth, onLayout: onDcLayout } = useContainerWidth(0)
  const { width: acWidth, onLayout: onAcLayout } = useContainerWidth(0)
  const dcValueWidth = dcWidth > 0 ? Math.max(74, Math.floor((dcWidth - 74) / 2)) : 96
  const acValueWidth = acWidth > 0 ? Math.max(74, Math.floor((acWidth - 74) / 2)) : 96

  const efficiency = num(data?.transFactor?.tf ?? data?.tf)
  const temperature = num(data?.temp?.tcin ?? data?.temp)
  const status = display(data?.status?.inverterStatus, '-')

  const dcRows = useMemo(
    () =>
      Array.from({ length: 20 }, (_, index) => {
        const channel = index + 1
        const voltage = round(channelValue(data?.dcVoltage, channel, 'u'), 1)
        const current = round(channelValue(data?.dcCurrent, channel, 'i'), 1)
        const active = voltage > 0 || current > 0
        return {
          current: active ? current : 0,
          key: `PV${channel}`,
          label: `PV${channel}`,
          voltage: active ? voltage : 0,
        }
      }),
    [data]
  )

  const acRows = useMemo(() => {
    const [ua, ub, uc] = phaseValues(data?.voltage, ['ua', 'ub', 'uc'])
    const [ia, ib, ic] = phaseValues(data?.current, ['ia', 'ib', 'ic'])
    const line = round(((ua + ub + uc) / 3) * 1.732, 1)
    return [
      { current: null as null | number, key: 'AB', label: 'AB', voltage: line },
      { current: null as null | number, key: 'BC', label: 'BC', voltage: line },
      { current: null as null | number, key: 'CA', label: 'CA', voltage: line },
      { current: round(ia, 1), key: 'A', label: 'A', voltage: round(ua, 1) },
      { current: round(ib, 1), key: 'B', label: 'B', voltage: round(ub, 1) },
      { current: round(ic, 1), key: 'C', label: 'C', voltage: round(uc, 1) },
    ]
  }, [data])

  const stats = useMemo(
    () => [
      { label: '直流总功率', unit: 'W', value: formatNumber(num(data?.dcPower?.pdc), 0) },
      { label: '总有功功率', unit: 'W', value: formatNumber(num(data?.power?.p), 0) },
      { label: '总无功功率', unit: 'kvar', value: formatNumber(num(data?.power?.q), 1) },
      {
        label: '输出功率因数',
        unit: '',
        value: formatNumber(num(data?.powerFactor?.pf), 3),
      },
      { label: '电网频率', unit: 'Hz', value: formatNumber(num(data?.frequency?.pgf), 2) },
      { label: '累计发电量', unit: 'kWh', value: formatNumber(num(data?.energy?.tph), 0) },
      { label: '当日发电量', unit: 'kWh', value: formatNumber(num(data?.energy?.dph), 1) },
    ],
    [data]
  )

  const dcColumns: DataTableColumn<(typeof dcRows)[number]>[] = [
    {
      align: 'center',
      key: 'label',
      title: '直流',
      width: 74,
      render: (row) => (
        <Text fontSize={14} color="$color">
          {row.label}
        </Text>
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
      align: 'center',
      key: 'label',
      title: '交流',
      width: 74,
      render: (row) => (
        <Text fontSize={14} color="$color">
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
            {''}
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
          { label: '转换效率', value: `${formatNumber(efficiency, 2)} %` },
          { label: '机身温度', value: `${formatNumber(temperature, 1)} ℃` },
          {
            label: '设备状态',
            value: (
              <Tag variant={status === '运行中' ? 'success' : 'default'}>{status}</Tag>
            ),
          },
        ]}
        size="sm"
      />

      <XStack
        width="100%"
        flexDirection={stacked ? 'column' : 'row'}
        items={stacked ? 'center' : 'flex-start'}
        gap={16}
      >
        <YStack width={stacked ? '100%' : 300} minW={0}>
          <ScrollView maxH={260} showsVerticalScrollIndicator width="100%" onLayout={onDcLayout}>
            <CardBox overflow="hidden" width="100%">
              <DataTable columns={dcColumns} emptyText="暂无数据" rowKey={(row) => row.key} rows={dcRows} size="small" />
            </CardBox>
          </ScrollView>
        </YStack>

        <YStack
          flex={stacked ? undefined : 1}
          width={stacked ? '100%' : undefined}
          minW={0}
          items="center"
          gap={8}
        >
          <DcAcDiagram />

          <YStack width="100%" maxW={320} gap={8}>
            {stats.map((stat) => (
              <XStack
                key={stat.label}
                width="100%"
                items="baseline"
                justify="space-between"
                gap={16}
              >
                <Text fontSize={14} color="$gray10">
                  {stat.label}：
                </Text>
                <XStack items="baseline" gap={4}>
                  <Text fontSize={14} color="$color">
                    {stat.value}
                  </Text>
                  <Text fontSize={12} color="$gray10">
                    {stat.unit}
                  </Text>
                </XStack>
              </XStack>
            ))}
          </YStack>
        </YStack>

        <YStack width={stacked ? '100%' : 300} minW={0}>
          <ScrollView showsVerticalScrollIndicator width="100%" onLayout={onAcLayout}>
            <CardBox overflow="hidden" width="100%">
              <DataTable columns={acColumns} emptyText="暂无数据" rowKey={(row) => row.key} rows={acRows} size="small" />
            </CardBox>
          </ScrollView>
        </YStack>
      </XStack>
    </YStack>
  )
}

/* -------------------------------------------------------------------------- */
/* 历史监控（monitor-history.vue）                                             */
/* -------------------------------------------------------------------------- */

/** 参考页默认区间：计量表近 30 天，逆变器近 1 天 */
function defaultRange(deviceType: 'gauge' | 'inverter'): [string, string] {
  const end = new Date()
  const start = new Date(end)
  start.setDate(start.getDate() - (deviceType === 'gauge' ? 29 : 1))
  return [formatDate(start), formatDate(end)]
}

function HistoryPanel({
  deviceName,
  deviceType,
  sn,
}: {
  deviceName: string
  deviceType: 'gauge' | 'inverter'
  sn: string
}) {
  const { width } = useWindowDimensions()
  const wide = width >= 900
  const { brandColor } = useTemplateConfig()
  const { width: tableWidth, onLayout: onTableLayout } = useContainerWidth(0)
  const metrics = deviceType === 'gauge' ? METER_METRICS : INVERTER_METRICS
  const initialRange = useMemo(() => defaultRange(deviceType), [deviceType])

  const [metric, setMetric] = useState(metrics[0]?.value ?? '')
  const [start, setStart] = useState(initialRange[0])
  const [end, setEnd] = useState(initialRange[1])
  const [range, setRange] = useState<[string, string]>(initialRange)
  const [points, setPoints] = useState<HistoryPoint[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<null | string>(null)
  const [notice, setNotice] = useState<null | string>(null)
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(PAGE_SIZE_OPTIONS[0] ?? 10)
  const requestRef = useRef(0)

  const activeMetric = useMemo(
    () => metrics.find((item) => item.value === metric) ?? metrics[0],
    [metric, metrics]
  )

  const metricLabel = activeMetric?.label ?? ''
  const metricUnit = activeMetric?.unit ?? ''
  const metricDigits = activeMetric?.digits ?? 1
  const metricDisplay = metricUnit ? `${metricLabel}（${metricUnit}）` : metricLabel

  const load = useCallback(async () => {
    if (!sn || !metric) return
    const requestId = requestRef.current + 1
    requestRef.current = requestId
    setLoading(true)
    setError(null)
    try {
      const params = {
        deviceParameterEnum: metric,
        endTime: `${addDays(range[1], 1)} 00:00:00`,
        sn,
        startTime: `${range[0]} 00:00:00`,
      }
      const data =
        deviceType === 'gauge'
          ? await getHistoryGaugeTable(params)
          : await getHistoryDev(params)
      if (requestRef.current !== requestId) return
      setPoints(flattenPoints(Array.isArray(data) ? data : []))
      setPage(1)
    } catch (err) {
      if (requestRef.current !== requestId) return
      setPoints([])
      setError(errorMessage(err, '历史数据加载失败'))
    } finally {
      if (requestRef.current === requestId) setLoading(false)
    }
  }, [deviceType, metric, range, sn])

  // 指标/查询区间变化时重新拉曲线（参考页 watch([activeMetricKey, appliedRange, sn])）
  const loadRef = useRef(load)
  loadRef.current = load
  useEffect(() => {
    void loadRef.current()
  }, [metric, range, sn])

  const pages = Math.max(1, Math.ceil(points.length / pageSize))
  const pagedRows = useMemo(
    () => points.slice((page - 1) * pageSize, page * pageSize),
    [page, pageSize, points]
  )

  const valueWidth = tableWidth > 0 ? Math.max(140, tableWidth - 180) : wide ? 160 : 150

  const columns = useMemo<DataTableColumn<HistoryPoint>[]>(
    () => [
      {
        key: 'time',
        title: '时间',
        width: 180,
        render: (row) => (
          <Text fontSize={14} color="$color">
            {row.time}
          </Text>
        ),
      },
      {
        align: 'right',
        key: 'value',
        title: metricLabel,
        width: valueWidth,
        render: (row) => (
          <Text fontSize={14} color="$color">
            {formatNumber(row.value, metricDigits)}
          </Text>
        ),
      },
    ],
    [metricDigits, metricLabel, valueWidth]
  )

  const chart = useMemo(() => {
    if (points.length === 0) return null
    return {
      categories: sparseLabels(points.map((point) => point.time.slice(5, 16))),
      series: [
        {
          color: brandColor,
          data: points.map((point) => point.value),
          name: metricLabel,
        },
      ],
    }
  }, [brandColor, metricLabel, points])

  const handleQuery = () => {
    if (!start || !end) {
      setNotice('请选择日期范围')
      return
    }
    const maxDays = deviceType === 'gauge' ? 100 : 7
    if (diffDays(start, end) > maxDays) {
      setNotice(`查询范围不能超过 ${maxDays} 天`)
      return
    }
    setNotice(null)
    setPage(1)
    setRange([start, end])
  }

  const handleReset = () => {
    const next = defaultRange(deviceType)
    setStart(next[0])
    setEnd(next[1])
    setRange(next)
    setMetric(metrics[0]?.value ?? '')
    setPage(1)
    setNotice(null)
  }

  const handleExport = () => {
    setNotice(null)
    if (points.length === 0) {
      setNotice('暂无可导出的数据')
      return
    }
    if (Platform.OS !== 'web' || typeof document === 'undefined') {
      setNotice('当前平台暂不支持导出')
      return
    }
    const header = ['时间', metricUnit ? `${metricLabel}（${metricUnit}）` : metricLabel]
    const body = points.map((point) => [point.time, formatNumber(point.value, metricDigits)])
    const csv = `\ufeff${[header, ...body]
      .map((cols) => cols.map((cell) => `"${cell}"`).join(','))
      .join('\n')}`
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `历史监控-${deviceName.replace(/[/\\:*?"<>|]/g, '-')}-${metricLabel}.csv`
    link.click()
    URL.revokeObjectURL(url)
    setNotice('导出成功')
  }

  return (
    <YStack width="100%" gap={12}>
      <TableTabs
        tabs={metrics.map((item) => ({ label: item.label, value: item.value }))}
        value={metric}
        onChange={(value) => setMetric(value)}
      />

      <XStack width="100%" items="center" gap={8} flexWrap="wrap">
        <Text fontSize={14} color="$gray10">
          日期：
        </Text>
        <YStack width={wide ? 170 : '100%'}>
          <DateField mode="date" onChange={setStart} placeholder="开始日期" size="sm" value={start} />
        </YStack>
        <Text fontSize={14} color="$gray10">
          至
        </Text>
        <YStack width={wide ? 170 : '100%'}>
          <DateField mode="date" onChange={setEnd} placeholder="结束日期" size="sm" value={end} />
        </YStack>
        <AppButton variant="primary" onPress={handleQuery}>
          查询
        </AppButton>
        <AppButton variant="default" onPress={handleReset}>
          重置
        </AppButton>
        <XStack ml="auto">
          <AppButton variant="default" onPress={handleExport}>
            导出
          </AppButton>
        </XStack>
      </XStack>

      {notice ? (
        <Text fontSize={12} color="$gray10">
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

      <CardBox overflow="hidden" width="100%">
        <YStack px={12} pt={8} onLayout={onTableLayout} width="100%">
          <DataTable
            columns={columns}
            emptyText="暂无数据"
            loading={loading}
            rowKey={(row) => row.time}
            rows={pagedRows}
            size="small"
          />
        </YStack>
        <YStack px={20} pb={4}>
          <TablePager
            loading={loading}
            onPageChange={setPage}
            onPageSizeChange={(size) => {
              setPageSize(size)
              setPage(1)
            }}
            page={page}
            pageSize={pageSize}
            pageSizeOptions={PAGE_SIZE_OPTIONS}
            pages={pages}
            total={points.length}
          />
        </YStack>
      </CardBox>

      <ChartCard
        extra={
          <Text fontSize={12} color="$gray9">
            共 {points.length} 条记录 · 当前展示 {metricDisplay || '-'}
          </Text>
        }
        title="历史曲线"
      >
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
    </YStack>
  )
}

/* -------------------------------------------------------------------------- */
/* 设备选择面板                                                               */
/* -------------------------------------------------------------------------- */

function DevicePanel({
  currentStationName,
  deviceType,
  devices,
  devicesError,
  devicesLoading,
  onChangeType,
  onOpenPicker,
  onRetryDevices,
  onRetryStations,
  onSelectDevice,
  selectedSn,
  stationError,
}: {
  currentStationName: string
  deviceType: DeviceType
  devices: DeviceItem[]
  devicesError: null | string
  devicesLoading: boolean
  onChangeType: (type: string) => void
  onOpenPicker: () => void
  onRetryDevices: () => void
  onRetryStations: () => void
  onSelectDevice: (device: DeviceItem) => void
  selectedSn: string
  stationError: null | string
}) {
  const { brandColor } = useTemplateConfig()
  const theme = useTheme()
  const iconColor = theme.gray9?.get?.() ?? gray[500]

  return (
    <YStack width="100%" gap={12}>
      <XStack
        width="100%"
        items="center"
        justify="space-between"
        gap={8}
        pb={12}
        borderBottomWidth={1}
        borderColor="$borderColor"
      >
        <Text flex={1} minW={0} fontSize={14} fontWeight="500" color="$color" numberOfLines={1}>
          {currentStationName || '请选择电站'}
        </Text>
        <PanelIconButton label="切换电站" onPress={onOpenPicker}>
          <SwapIcon color={iconColor} />
        </PanelIconButton>
      </XStack>

      <TableTabs
        tabs={DEVICE_TYPES.map((type) => ({ label: type, value: type }))}
        value={deviceType}
        onChange={onChangeType}
      />

      {stationError ? (
        <YStack width="100%" gap={8}>
          <Alert variant="error" title="电站加载失败" message={stationError} />
          <XStack>
            <AppButton size="sm" variant="outline" onPress={onRetryStations}>
              重新加载
            </AppButton>
          </XStack>
        </YStack>
      ) : null}

      {devicesError ? (
        <YStack width="100%" gap={8}>
          <Alert variant="error" title="设备加载失败" message={devicesError} />
          <XStack>
            <AppButton size="sm" variant="outline" onPress={onRetryDevices}>
              重新加载
            </AppButton>
          </XStack>
        </YStack>
      ) : null}

      <ScrollView maxH={480} showsVerticalScrollIndicator width="100%">
        {devicesLoading ? (
          <YStack width="100%" items="center" py={24}>
            <Spinner color="$gray9" size="small" />
          </YStack>
        ) : devices.length === 0 ? (
          <EmptyState compact text="暂无数据" />
        ) : (
          <YStack width="100%">
            {devices.map((device) => {
              const active = device.sn === selectedSn
              return (
                <XStack
                  key={`${device.id}-${device.sn}`}
                  width="100%"
                  flexDirection="column"
                  gap={6}
                  p={12}
                  mb={8}
                  rounded={8}
                  borderWidth={1}
                  borderColor={(active ? brandColor : '$borderColor') as never}
                  bg={(active ? `${brandColor}0f` : '$backgroundStrong') as never}
                  cursor="pointer"
                  hoverStyle={{ borderColor: brandColor as never }}
                  pressStyle={{ opacity: 0.85 }}
                  onPress={() => onSelectDevice(device)}
                >
                  <Text fontSize={13} color="$color" numberOfLines={1}>
                    {device.name}
                  </Text>
                  <XStack width="100%" items="center" gap={4}>
                    <Text fontSize={12} color={statusColor(device.status) as never}>
                      {device.status}
                    </Text>
                    <Text fontSize={12} color="$gray10">
                      |
                    </Text>
                    <Text flex={1} minW={0} fontSize={12} color="$gray10" numberOfLines={1}>
                      {device.sn}
                    </Text>
                  </XStack>
                </XStack>
              )
            })}
          </YStack>
        )}
      </ScrollView>
    </YStack>
  )
}

/* -------------------------------------------------------------------------- */
/* 电站选择面板                                                               */
/* -------------------------------------------------------------------------- */

function StationPicker({
  error,
  hasMore,
  keyword,
  loading,
  onChangeKeyword,
  onClose,
  onLoadMore,
  onRetry,
  onSelect,
  selectedUuid,
  stations,
}: {
  error: null | string
  hasMore: boolean
  keyword: string
  loading: boolean
  onChangeKeyword: (value: string) => void
  onClose: () => void
  onLoadMore: () => void
  onRetry: () => void
  onSelect: (station: StationItem) => void
  selectedUuid: string
  stations: StationItem[]
}) {
  const { brandColor } = useTemplateConfig()
  const theme = useTheme()
  const iconColor = theme.gray9?.get?.() ?? gray[500]

  return (
    <YStack width="100%" gap={12}>
      <XStack
        width="100%"
        items="center"
        justify="space-between"
        gap={8}
        pb={12}
        borderBottomWidth={1}
        borderColor="$borderColor"
      >
        <Text fontSize={14} fontWeight="500" color="$color">
          选择电站
        </Text>
        <PanelIconButton label="返回设备列表" onPress={onClose}>
          <SwapIcon color={iconColor} />
        </PanelIconButton>
      </XStack>

      <AppInput
        allowClear
        onChangeText={onChangeKeyword}
        placeholder="搜索电站"
        suffix={<SearchIcon color={iconColor} />}
        value={keyword}
      />

      {error ? (
        <YStack width="100%" gap={8}>
          <Alert variant="error" title="电站加载失败" message={error} />
          <XStack>
            <AppButton size="sm" variant="outline" onPress={onRetry}>
              重新加载
            </AppButton>
          </XStack>
        </YStack>
      ) : null}

      <ScrollView maxH={420} showsVerticalScrollIndicator width="100%">
        {loading ? (
          <YStack width="100%" items="center" py={24}>
            <Spinner color="$gray9" size="small" />
          </YStack>
        ) : stations.length === 0 ? (
          <EmptyState compact text="暂无数据" />
        ) : (
          <YStack width="100%">
            {stations.map((station) => {
              const active = station.uuid === selectedUuid
              return (
                <XStack
                  key={station.uuid}
                  width="100%"
                  flexDirection="column"
                  gap={6}
                  p={12}
                  mb={8}
                  rounded={8}
                  borderWidth={1}
                  borderColor={(active ? brandColor : '$borderColor') as never}
                  bg={(active ? `${brandColor}0f` : '$backgroundStrong') as never}
                  cursor="pointer"
                  hoverStyle={{ borderColor: brandColor as never }}
                  pressStyle={{ opacity: 0.85 }}
                  onPress={() => onSelect(station)}
                >
                  <Text fontSize={13} color="$color" numberOfLines={1}>
                    {station.name}
                  </Text>
                  <XStack width="100%" items="center" gap={4}>
                    <Text fontSize={12} color={statusColor(station.status) as never}>
                      {station.status}
                    </Text>
                    <Text fontSize={12} color="$gray10">
                      |
                    </Text>
                    <Text flex={1} minW={0} fontSize={12} color="$gray10" numberOfLines={1}>
                      {station.address || '-'}
                    </Text>
                  </XStack>
                </XStack>
              )
            })}
          </YStack>
        )}
      </ScrollView>

      <XStack width="100%" justify="center" pt={8}>
        {hasMore ? (
          <AppButton size="xs" variant="link" onPress={onLoadMore}>
            加载更多
          </AppButton>
        ) : (
          <Text fontSize={12} color="$gray10">
            没有更多了
          </Text>
        )}
      </XStack>
    </YStack>
  )
}

/* -------------------------------------------------------------------------- */
/* 页面                                                                       */
/* -------------------------------------------------------------------------- */

function DeviceMonitorView() {
  const { width } = useWindowDimensions()
  const wide = width >= PANEL_BREAKPOINT
  const readTime = useMemo(() => readTimeNow(), [])

  const [stations, setStations] = useState<StationItem[]>([])
  const [stationsLoading, setStationsLoading] = useState(true)
  const [stationError, setStationError] = useState<null | string>(null)
  const [stationUuid, setStationUuid] = useState('')
  const [stationKeyword, setStationKeyword] = useState('')
  const [stationLimit, setStationLimit] = useState(STATION_PAGE_SIZE)
  const [pickerOpen, setPickerOpen] = useState(false)

  const [devices, setDevices] = useState<DeviceItem[]>([])
  const [devicesLoading, setDevicesLoading] = useState(false)
  const [devicesError, setDevicesError] = useState<null | string>(null)
  const [deviceType, setDeviceType] = useState<DeviceType>('计量表')
  const [selectedSn, setSelectedSn] = useState('')

  const [info, setInfo] = useState<MonitorDevice | null>(null)
  const [gauge, setGauge] = useState<GaugeRealtime | null>(null)
  const [inverter, setInverter] = useState<InverterRealtime | null>(null)
  const [dataLoading, setDataLoading] = useState(false)
  const [dataError, setDataError] = useState<null | string>(null)
  const [tab, setTab] = useState<'history' | 'real'>('real')

  const requestRef = useRef(0)

  const currentStation = useMemo(
    () => stations.find((station) => station.uuid === stationUuid),
    [stationUuid, stations]
  )

  const currentDevices = useMemo(
    () => devices.filter((device) => device.type === deviceType),
    [deviceType, devices]
  )

  const currentDevice = useMemo(
    () => currentDevices.find((device) => device.sn === selectedSn) ?? null,
    [currentDevices, selectedSn]
  )

  const filteredStations = useMemo(() => {
    const keyword = stationKeyword.trim().toLowerCase()
    if (!keyword) return stations
    return stations.filter(
      (station) =>
        station.name.toLowerCase().includes(keyword) ||
        station.address.toLowerCase().includes(keyword)
    )
  }, [stationKeyword, stations])

  const visibleStations = useMemo(
    () => filteredStations.slice(0, stationLimit),
    [filteredStations, stationLimit]
  )

  const hasMoreStations = visibleStations.length < filteredStations.length
  const supportsHistory = deviceType === '计量表' || deviceType === '逆变器'
  const historyType: 'gauge' | 'inverter' = deviceType === '逆变器' ? 'inverter' : 'gauge'

  /* ------------------------------- 数据加载 ------------------------------- */

  const loadDeviceData = useCallback(async (target: DeviceItem, silent = false) => {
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
        // 概要接口失败不影响实时数据展示，字段回落为 '-'
        meta = null
      }
      if (requestRef.current !== requestId) return
      setInfo(meta ?? null)

      if (target.type === '逆变器') {
        const data = await getInverterRealtime(target.sn)
        if (requestRef.current !== requestId) return
        setInverter(data)
        setGauge(null)
      } else if (target.type === '计量表') {
        const data = await getGaugeRealtime(target.sn)
        if (requestRef.current !== requestId) return
        setGauge(data)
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

  const loadStations = useCallback(async () => {
    setStationsLoading(true)
    setStationError(null)
    try {
      const rows = (await getMonitorStations()) ?? []
      const list = rows.map(toStation).filter((station) => station.uuid)
      setStations(list)
      setStationUuid((prev) =>
        prev && list.some((station) => station.uuid === prev) ? prev : (list[0]?.uuid ?? '')
      )
    } catch (err) {
      setStations([])
      setStationError(errorMessage(err, '电站加载失败'))
    } finally {
      setStationsLoading(false)
    }
  }, [])

  const loadDevices = useCallback(async (uuid: string) => {
    if (!uuid) return
    requestRef.current += 1
    setDevicesLoading(true)
    setDevicesError(null)
    setDevices([])
    setSelectedSn('')
    setInfo(null)
    setGauge(null)
    setInverter(null)
    setDataError(null)
    setTab('real')
    try {
      const rows = (await getMonitorDevicesByStation(uuid)) ?? []
      const list = rows.map(toDevice).filter((device) => device.sn)
      setDevices(list)
      // 参考页：当前类型没有设备时切到该电站的第一台设备类型
      if (list.length > 0 && !list.some((device) => device.type === deviceType)) {
        setDeviceType(list[0].type)
      }
    } catch (err) {
      setDevicesError(errorMessage(err, '设备加载失败'))
    } finally {
      setDevicesLoading(false)
    }
  }, [deviceType])

  useEffect(() => {
    void loadStations()
  }, [loadStations])

  useEffect(() => {
    if (!stationUuid) return
    void loadDevices(stationUuid)
    // 只在电站切换时重载设备，deviceType 变化由下面的选中逻辑处理
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stationUuid])

  // 参考页 watch([selectedStationUuid, deviceType])：切换类型后选中该类型第一台设备
  useEffect(() => {
    if (currentDevices.length === 0) {
      setSelectedSn('')
      return
    }
    if (currentDevices.some((device) => device.sn === selectedSn)) return
    const first = currentDevices[0]
    setSelectedSn(first.sn)
    void loadDeviceData(first)
    // selectedSn 不参与依赖，避免自己触发自己
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentDevices, loadDeviceData])

  useEffect(() => {
    if (!supportsHistory) setTab('real')
  }, [supportsHistory])

  useEffect(() => {
    setStationLimit(STATION_PAGE_SIZE)
  }, [stationKeyword])

  /* -------------------------------- 交互 -------------------------------- */

  const selectStation = (station: StationItem) => {
    setStationUuid(station.uuid)
    setPickerOpen(false)
    setStationLimit(STATION_PAGE_SIZE)
  }

  const selectDevice = (device: DeviceItem) => {
    setSelectedSn(device.sn)
    setTab('real')
    void loadDeviceData(device)
  }

  const realtimeContent = () => {
    if (!currentDevice) return <EmptyState text="请选择设备" />
    if (currentDevice.type === '逆变器') {
      return inverter ? <InverterPanel data={inverter} /> : <EmptyState compact text="暂无实时数据" />
    }
    if (currentDevice.type === '计量表') {
      return gauge ? <GaugePanel data={gauge} readTime={readTime} /> : <EmptyState compact text="暂无实时数据" />
    }
    return (
      <YStack width="100%" gap={12}>
        <Alert
          variant="info"
          title={`${currentDevice.type}实时数据待接入`}
          message="参考页该类型使用演示数据；Expo 端尚未接入对应设备接口，接入后按参考页展示实时数据。"
        />
        <EmptyState compact text="暂无数据" />
      </YStack>
    )
  }

  const infoItems: DescriptionItem[] = currentDevice
    ? [
        { label: '设备SN', value: currentDevice.sn || '-' },
        { label: '设备型号', value: display(currentDevice.model) },
        ...(currentDevice.type === '逆变器'
          ? [
              { label: '额定输出功率', value: `${display(info?.value)} W` },
              { label: '当日有效利用时长', value: `${display(info?.effective)} h` },
            ]
          : []),
        ...(currentDevice.type === '干刷机器人'
          ? [{ label: '实时状态', value: '-' }]
          : []),
      ]
    : []

  return (
    <PageShell title="设备监测">
      <XStack
        width="100%"
        flexDirection={wide ? 'row' : 'column'}
        items="flex-start"
        gap={20}
      >
        <CardBox width={wide ? 336 : '100%'} shrink={0} p={16}>
          {pickerOpen ? (
            <StationPicker
              error={stationError}
              hasMore={hasMoreStations}
              keyword={stationKeyword}
              loading={stationsLoading}
              onChangeKeyword={setStationKeyword}
              onClose={() => setPickerOpen(false)}
              onLoadMore={() => setStationLimit((prev) => prev + STATION_PAGE_SIZE)}
              onRetry={() => void loadStations()}
              onSelect={selectStation}
              selectedUuid={stationUuid}
              stations={visibleStations}
            />
          ) : (
            <DevicePanel
              currentStationName={currentStation?.name ?? ''}
              deviceType={deviceType}
              devices={devicesLoading ? [] : currentDevices}
              devicesError={devicesError}
              devicesLoading={devicesLoading}
              onChangeType={(value) => setDeviceType(value as DeviceType)}
              onOpenPicker={() => {
                setPickerOpen(true)
                setStationLimit(STATION_PAGE_SIZE)
              }}
              onRetryDevices={() => void loadDevices(stationUuid)}
              onRetryStations={() => void loadStations()}
              onSelectDevice={selectDevice}
              selectedSn={selectedSn}
              stationError={stationError}
            />
          )}
        </CardBox>

        <YStack
          flex={wide ? 1 : undefined}
          width={wide ? undefined : '100%'}
          minW={0}
          gap={16}
        >
          <CardBox p={16} gap={14} minH={104}>
            {currentDevice ? (
              <YStack width="100%" gap={12}>
                <XStack width="100%" items="center" gap={8} flexWrap="wrap">
                  <Text fontSize={18} fontWeight="600" color="$color" numberOfLines={1}>
                    {currentDevice.name}
                  </Text>
                  <Tag variant={statusVariant(currentDevice.status)}>
                    {currentDevice.status}
                  </Tag>
                  <Text fontSize={14} color="$gray10" numberOfLines={1}>
                    {currentStation?.name ?? ''}
                  </Text>
                </XStack>

                <Descriptions columns={3} items={infoItems} size="sm" />
              </YStack>
            ) : (
              <EmptyState text="请选择设备" />
            )}
          </CardBox>

          {currentDevice ? (
            <CardBox p={16} gap={14}>
              <TableTabs
                tabs={
                  supportsHistory
                    ? [
                        { label: '实时数据', value: 'real' },
                        { label: '历史监控', value: 'history' },
                      ]
                    : [{ label: '实时数据', value: 'real' }]
                }
                value={tab}
                onChange={(value) => setTab(value === 'history' ? 'history' : 'real')}
              />

              {dataError ? (
                <YStack width="100%" gap={8}>
                  <Alert variant="error" title="实时数据加载失败" message={dataError} />
                  <XStack>
                    <AppButton
                      size="sm"
                      variant="outline"
                      onPress={() => void loadDeviceData(currentDevice)}
                    >
                      重试
                    </AppButton>
                  </XStack>
                </YStack>
              ) : null}

              {tab === 'history' && supportsHistory ? (
                <HistoryPanel
                  key={`${currentDevice.sn}-${historyType}`}
                  deviceName={currentDevice.name}
                  deviceType={historyType}
                  sn={currentDevice.sn}
                />
              ) : dataLoading && !gauge && !inverter ? (
                <XStack width="100%" items="center" justify="center" py={40}>
                  <Spinner size="large" color="$gray9" />
                </XStack>
              ) : (
                realtimeContent()
              )}
            </CardBox>
          ) : null}
        </YStack>
      </XStack>
    </PageShell>
  )
}

export default function ChargingDeviceMonitorPage() {
  return (
    <PlatformGate platform="charging" title="营账 · 设备监测">
      <DeviceMonitorView />
    </PlatformGate>
  )
}
