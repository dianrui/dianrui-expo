import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Camera as CameraIcon, Maximize2, RefreshCw } from 'lucide-react-native'
import { Platform, useWindowDimensions } from 'react-native'
import Svg, { Line, Polygon, Rect, Text as SvgText } from 'react-native-svg'
import { Spinner, Text, XStack, YStack, useTheme } from 'tamagui'

import { DataTable, type DataTableColumn } from '@/components/DataTable'
import { SimpleAreaChart } from '@/components/charts/SimpleAreaChart'
import { useContainerWidth } from '@/components/useContainerWidth'
import { Checkbox } from '@/components/form/Checkbox'
import { AppSelect } from '@/components/form/Select'
import { ChartCard } from '@/components/kit/ChartCard'
import { DateField } from '@/components/kit/DateField'
import { Descriptions } from '@/components/kit/Descriptions'
import { EmptyState } from '@/components/kit/EmptyState'
import { KitProgress } from '@/components/kit/Progress'
import { Statistic } from '@/components/kit/Statistic'
import { TableTabs } from '@/components/kit/TableTabs'
import { CardBox, PageShell } from '@/components/kit/TableShell'
import { Tag, type TagVariant } from '@/components/kit/Tag'
import { ErrorState } from '@/components/kit/ErrorState'
import { Alert } from '@/components/ui/Alert'
import { AppButton } from '@/components/ui/Button'
import { useAlarmPolicy } from '@/context/AlarmPolicyContext'
import { useTemplateConfig } from '@/context/TemplateConfigContext'
import { gray } from '@/theme/colors'
import {
  getDeviceByIot,
  getGaugeRealtime,
  getHistoryDev,
  getHistoryGaugeTable,
  getInverterRealtime,
  getMonitorDeviceBySn,
  getMonitorDevicesByStation,
  type GaugeRealtime,
  type HistorySeries,
  type InverterRealtime,
  type MonitorDevice,
} from '@/lib/api/monitor'
import { getStationPage } from '@/lib/api/station'

/**
 * 设备监测 —— 对照 aofeine-yz `views/oam/powerstation/device-monitor/index.vue`：
 *
 * 顶部「电站 / 设备」两个下拉（260 / 320）→ 设备概要（名称 + 正常/离线标签 +
 * 设备SN / 型号 / 额定输出功率(W) / 并网后有效运行时长(h)）
 * → 「实时数据 / 历史监控」页签：
 *   · 计量表：上月正向 / 上月反向 / 当前正向 / 当前反向 × 尖峰平谷/有功总电量 表格 + 抄表时间；
 *   · 逆变器：DC→AC 示意图 + 7 项运行指标 + 直流/交流表 + 转换效率/环境温度/设备状态；
 *   · 历史监控：监控参数 + 时间区间 + 查询 + 曲线。
 *
 * 数据调用沿用 `@/lib/api/monitor` + `@/lib/api/station`，实时数据 5 分钟轮询。
 * 摄像头 / 市电监测 / 干刷机器人的实时数据接口尚未接入，只展示 EmptyState，不造假数据。
 */

const POLL_INTERVAL = 300_000
const WIDE_BREAKPOINT = 900
const STATION_PAGE_SIZE = 500

const DEVICE_TYPE_LABELS: Record<string, string> = {
  camera: '摄像头',
  gauge: '计量表',
  inverter: '逆变器',
  municipal: '市电监测',
  robot: '干刷机器人',
}

/** 参考页逆变器状态枚举（running / standby / fault） */
const INVERTER_STATUS_LABELS: Record<string, string> = {
  running: '运行',
  standby: '待机',
  fault: '故障',
}

/** 计量表表格：四行（上月/当前 × 正向/反向） × 五列（尖/峰/平/谷/有功总电量） */
const GAUGE_TABLE_GROUPS = [
  { key: 'lmPlus', label: '上月正向' },
  { key: 'lmMinus', label: '上月反向' },
  { key: 'Plus', label: '当前正向' },
  { key: 'Minus', label: '当前反向' },
] as const

const GAUGE_TABLE_FIELDS = [
  { field: 'topPh', label: '尖' },
  { field: 'peakPh', label: '峰' },
  { field: 'flatPh', label: '平' },
  { field: 'valleyPh', label: '谷' },
  { field: 'ph', label: '有功总电量' },
] as const

/** 逆变器历史指标（13 项，顺序与参考页一致） */
const INVERTER_PARAMS = [
  { label: '发电量(kWh)', value: 'GENERATION' },
  { label: '直流电压(V)', value: 'VOLTAGE_DC' },
  { label: '直流电流(A)', value: 'CURRENT_DC' },
  { label: '直流总功率(W)', value: 'POWER_DC' },
  { label: '交流电压(V)', value: 'VOLTAGE_AC' },
  { label: '交流电流(A)', value: 'CURRENT_AC' },
  { label: '输出有功功率(kW)', value: 'POWER_ACTIVE' },
  { label: '交流侧无功功率(kVar)', value: 'POWER_REACTIVE' },
  { label: '功率因数', value: 'POWER_FACTOR' },
  { label: '频率(Hz)', value: 'FREQUENCY' },
  { label: '转换效率(%)', value: 'EFFICIENCY' },
  { label: '温度(℃)', value: 'TEMPERATURE' },
  { label: '设备状态', value: 'STATUS' },
] as const

/** 计量表历史指标（12 项，顺序与参考页一致） */
const GAUGE_PARAMS = [
  { label: '上月反向有功尖电量(kWh)', value: 'REVERSE_PEAK' },
  { label: '上月反向有功谷电量(kWh)', value: 'REVERSE_OFF_PEAK' },
  { label: '上月反向有功平电量(kWh)', value: 'REVERSE_SHOULDER' },
  { label: '上月反向有功峰电量(kWh)', value: 'REVERSE_VALLEY' },
  { label: '上月正向有功尖电量(kWh)', value: 'FORWARD_PEAK' },
  { label: '上月正向有功谷电量(kWh)', value: 'FORWARD_OFF_PEAK' },
  { label: '上月正向有功平电量(kWh)', value: 'FORWARD_SHOULDER' },
  { label: '上月正向有功峰电量(kWh)', value: 'FORWARD_VALLEY' },
  { label: '反向总有功电能(kWh)', value: 'REVERSE_TOTAL' },
  { label: '正向总有功电能(kWh)', value: 'FORWARD_TOTAL' },
  { label: '当前正向有功峰电量(kWh)', value: 'CURRENT_FORWARD_PEAK' },
  { label: '当前反向有功峰电量(kWh)', value: 'CURRENT_REVERSE_PEAK' },
] as const

type GaugeRow = { group: string; key: string } & Record<string, string>
type HistoryPoint = { time: string; value: number }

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

/** 参考页默认区间：昨天 00:00:00 → 当前时刻 */
function defaultRange(): [string, string] {
  const end = new Date()
  const start = new Date(end)
  start.setDate(start.getDate() - 1)
  start.setHours(0, 0, 0, 0)
  return [formatDateTime(start), formatDateTime(end)]
}

/** 时间轴只显示约 16 个不重叠的标签 */
function sparseLabels(labels: string[]) {
  const every = Math.max(1, Math.ceil(labels.length / 16))
  return labels.map((label, index) =>
    index % every === 0 || index === labels.length - 1
      ? label
      : '\u200B'.repeat(index + 1)
  )
}

/** 把按 category 分组的历史曲线拍平成单条曲线（参考页 flattenHistorySeries） */
function flattenSeries(series: HistorySeries[] | null | undefined): HistoryPoint[] {
  const map = new Map<string, number>()
  for (const item of series ?? []) {
    for (const point of item.echartVOList ?? []) {
      if (!point?.time) continue
      const value = Number(point.data)
      if (Number.isFinite(value)) map.set(point.time, value)
    }
  }
  return [...map.entries()]
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([time, value]) => ({ time, value }))
}

function statusOf(state?: string): { label: string; variant: TagVariant } {
  return state === 'Offline'
    ? { label: '离线', variant: 'error' }
    : { label: '正常', variant: 'success' }
}

type DeviceKind = 'camera' | 'gauge' | 'inverter' | 'municipal' | 'robot'

/**
 * 设备类型归一化：OAM 的 `getDeviceByStation` 只返回中文 `title`
 * （计量表 / 逆变器 / 摄像头…），没有 `deviceType` 字段；营账接口则相反。
 * 与参考页 `deviceTypeOf` 一致，按标题关键字兜底，避免整页落到「待接入」。
 */
function deviceKindOf(device: MonitorDevice | null): DeviceKind {
  const raw = `${device?.deviceType ?? ''} ${device?.title ?? ''} ${device?.name ?? ''}`.toLowerCase()
  if (raw.includes('逆变器') || raw.includes('inverter')) return 'inverter'
  if (raw.includes('摄像头') || raw.includes('camera')) return 'camera'
  if (raw.includes('市电') || raw.includes('municipal')) return 'municipal'
  if (raw.includes('机器人') || raw.includes('robot')) return 'robot'
  if (
    raw.includes('计量表') ||
    raw.includes('总表') ||
    raw.includes('电表') ||
    raw.includes('gauge')
  ) {
    return 'gauge'
  }
  const declared = String(device?.deviceType ?? '')
  if (declared === 'camera' || declared === 'inverter' || declared === 'municipal' || declared === 'robot') {
    return declared
  }
  return 'gauge'
}

/* -------------------------------------------------------------------------- */
/* 设备概要                                                                   */
/* -------------------------------------------------------------------------- */

function DeviceHeader({
  device,
  info,
}: {
  device: MonitorDevice
  info: MonitorDevice | null
}) {
  const status = statusOf(info?.alarmstate ?? device.alarmstate)
  const kind = deviceKindOf(device)
  const isInverter = kind === 'inverter'
  const { isWhitelisted } = useAlarmPolicy()
  const whitelisted = isWhitelisted(device.sn)

  return (
    <YStack width="100%" gap={10}>
      <XStack width="100%" items="center" gap={10} flexWrap="wrap">
        <Text fontSize={16} fontWeight="500" color="$color" numberOfLines={1}>
          {info?.name ?? device.name}
        </Text>
        {whitelisted && status.label === '告警' ? null : (
          <Tag variant={status.variant}>{status.label}</Tag>
        )}
        {whitelisted ? <Tag variant="processing">免告警</Tag> : null}
      </XStack>

      {info ? (
        <XStack width="100%" flexWrap="wrap" gap={12}>
          {[
            { label: '设备SN', value: display(info.sn) },
            { label: '设备类型', value: DEVICE_TYPE_LABELS[kind] ?? display(kind) },
            { label: '设备型号', value: display(info.model) },
            ...(isInverter
              ? [
                  { label: '额定输出功率(W)', value: display(info.value) },
                  { label: '并网后有效运行时长(h)', value: display(info.effective) },
                ]
              : []),
          ].map((field) => (
            <YStack
              key={field.label}
              flex={1}
              minW={160}
              gap={2}
              p={10}
              rounded={6}
              bg="$gray2"
            >
              <Text fontSize={12} color="$gray10" numberOfLines={1}>
                {field.label}
              </Text>
              <Text fontSize={14} color="$color" numberOfLines={1}>
                {field.value}
              </Text>
            </YStack>
          ))}
        </XStack>
      ) : null}
    </YStack>
  )
}

/* -------------------------------------------------------------------------- */
/* 计量表实时                                                                 */
/* -------------------------------------------------------------------------- */

function GaugeTableView({ data }: { data: GaugeRealtime | null }) {
  const energy = data?.energy
  const hasEnergy = Boolean(energy && Object.keys(energy).length > 0)
  const { width: tableWidth, onLayout: onTableLayout } = useContainerWidth(0)
  const groupWidth = 160
  const fieldWidth =
    tableWidth > 0 ? Math.max(110, Math.floor((tableWidth - groupWidth) / 5)) : 140

  const rows = useMemo<GaugeRow[]>(() => {
    if (!energy) return []
    return GAUGE_TABLE_GROUPS.map((group) => {
      const prefix = group.key.startsWith('lm') ? 'lm' : ''
      const suffix = group.key.endsWith('Plus') ? 'Plus' : 'Minus'
      const row: GaugeRow = { group: group.label, key: group.key }
      for (const field of GAUGE_TABLE_FIELDS) {
        row[field.field] = display(energy[`${prefix}${field.field}${suffix}`])
      }
      return row
    })
  }, [energy])

  const columns = useMemo<DataTableColumn<GaugeRow>[]>(
    () => [
      {
        key: 'group',
        title: '',
        width: groupWidth,
        render: (row) => (
          <Text fontSize={14} color="$color">
            {row.group}
          </Text>
        ),
      },
      ...GAUGE_TABLE_FIELDS.map((field) => ({
        key: field.field,
        title: field.label,
        width: fieldWidth,
        render: (row: GaugeRow) => (
          <XStack items="baseline" gap={4}>
            <Text
              fontSize={14}
              fontWeight={field.field === 'ph' ? '600' : '400'}
              color="$color"
            >
              {row[field.field]}
            </Text>
            <Text fontSize={12} color="$gray9">
              kWh
            </Text>
          </XStack>
        ),
      })),
    ],
    [fieldWidth]
  )

  if (!hasEnergy) {
    return <EmptyState text="暂无数据" />
  }

  return (
    <YStack width="100%" gap={12} onLayout={onTableLayout}>
      <DataTable
        columns={columns}
        emptyText="暂无数据"
        rowKey={(row) => row.key}
        rows={rows}
        size="small"
      />
      <Text fontSize={14} color="$gray10">
        抄表时间：{display(data?.time)}
      </Text>
    </YStack>
  )
}

/* -------------------------------------------------------------------------- */
/* 摄像头实时                                                                 */
/* -------------------------------------------------------------------------- */

/**
 * 摄像头实时画面 —— 对照 `device-monitor/modules/camera-realtime.vue`：
 * 通过 `getDeviceByIot(device.id)` 取 `dynamicValueVOs[0].value` 作为流标识，
 * 拼出源站 FLV 地址。Expo 端不做 FLV 播放，按源站占位画面展示 LIVE + 流地址。
 */
function CameraView({
  device,
  error,
  loading,
  onRefresh,
  stream,
}: {
  device: MonitorDevice
  error: null | string
  loading: boolean
  onRefresh: () => void
  stream: string
}) {
  const streamUrl = stream
    ? `https://hemurtmp.lanqie.cn:8083/live.flv?rtmpport=1935&app=live&stream=${stream}`
    : ''

  return (
    <YStack width="100%" gap={12}>
      <YStack
        width="100%"
        height={380}
        rounded={8}
        overflow="hidden"
        bg="#18181b"
        items="center"
        justify="center"
        position="relative"
        px={16}
      >
        {loading ? (
          <Spinner size="large" color="#a1a1aa" />
        ) : streamUrl ? (
          <>
            <XStack position="absolute" t={12} l={12} items="center" gap={8} z={2}>
              <YStack width={8} height={8} rounded={4} bg="#ef4444" />
              <Tag variant="error">直播中</Tag>
            </XStack>
            <CameraIcon color="#a1a1aa" size={72} />
            <Text fontSize={14} color="#a1a1aa" mt={12}>
              实时画面
            </Text>
            <Text fontSize={12} color="#71717a" mt={4}>
              {device.name}（{device.sn}）
            </Text>
            <Text
              position="absolute"
              b={0}
              l={0}
              r={0}
              px={12}
              py={8}
              bg="rgba(0,0,0,0.4)"
              fontSize={12}
              color="#a1a1aa"
              numberOfLines={1}
            >
              流地址：{streamUrl}
            </Text>
          </>
        ) : (
          <>
            <CameraIcon color="#71717a" size={72} />
            <Text fontSize={14} color="#a1a1aa" mt={12}>
              摄像头离线
            </Text>
            <Text fontSize={12} color="#71717a" mt={4}>
              {device.name}（{device.sn}）
            </Text>
          </>
        )}
      </YStack>

      { error ? <ErrorState title="摄像头流加载失败" message={error} /> : null }

      <XStack items="center" justify="space-between" gap={12} flexWrap="wrap">
        <Text fontSize={12} color="$gray10" flex={1} minW={200}>
          源站使用视频流；本端暂以占位画面展示流信息，不播放视频。
        </Text>
        <AppButton size="sm" variant="default" onPress={onRefresh}>
          重新获取流
        </AppButton>
      </XStack>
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
      </SvgText>      <SvgText fill={label} fontSize={11} textAnchor="middle" x={110} y={140}>
        {sn}
      </SvgText>
    </Svg>
  )
}

function InverterView({ data, sn }: { data: InverterRealtime | null; sn: string }) {
  const { width } = useWindowDimensions()
  const stacked = width < 1024
  const { width: dcWidth, onLayout: onDcLayout } = useContainerWidth(0)
  const { width: acWidth, onLayout: onAcLayout } = useContainerWidth(0)
  const dcValueWidth = dcWidth > 0 ? Math.max(80, Math.floor((dcWidth - 80) / 2)) : 100
  const acValueWidth = acWidth > 0 ? Math.max(80, Math.floor((acWidth - 80) / 2)) : 100

  const stats = useMemo(
    () => [
      { suffix: 'W', title: '直流总功率', value: num(data?.dcPower?.pdc) },
      { suffix: 'kW', title: '总有功功率', value: num(data?.power?.p) },
      { suffix: 'kVar', title: '总无功功率', value: num(data?.power?.q) },
      { suffix: '', title: '输出功率因数', value: num(data?.powerFactor?.pf) },
      { suffix: 'Hz', title: '电网频率', value: num(data?.frequency?.pgf) },
      { suffix: 'kWh', title: '累计发电量', value: num(data?.energy?.tph) },
      { suffix: 'kWh', title: '当日发电量', value: num(data?.energy?.dph) },
    ],
    [data]
  )

  /** 转化率：优先用接口下发的转换效率；缺失时按「交流输出 / 直流输入」计算。 */
  const conversion = useMemo(() => {
    const dcPowerW = num(data?.dcPower?.pdc)
    const acPowerKw = num(data?.power?.p)
    const raw = num(data?.transFactor?.tf ?? data?.tf)
    const apiRate = raw > 0 && raw <= 1.5 ? raw * 100 : raw
    const computedRate =
      dcPowerW > 0 && acPowerKw > 0 ? (acPowerKw * 1000 * 100) / dcPowerW : 0
    const rate = Math.max(0, Math.min(100, apiRate > 0 ? apiRate : computedRate))
    return { acPowerKw, dcPowerW, rate }
  }, [data])

  const dcRows = useMemo(
    () =>
      Array.from({ length: 20 }, (_, index) => {
        const channel = String(index + 1)
        return {
          current: data?.dcCurrent?.[channel] ?? '-',
          key: channel,
          label: channel,
          voltage: data?.dcVoltage?.[channel] ?? '-',
        }
      }),
    [data]
  )

  const acRows = useMemo(() => {
    const voltage = data?.voltage ?? {}
    const current = data?.current ?? {}
    const pairs: Array<[string, string, string]> = [
      ['AB', 'ua', 'ia'],
      ['BC', 'ub', 'ib'],
      ['CA', 'uc', 'ic'],
    ]
    return pairs.map(([label, voltageKey, currentKey]) => ({
      current: current[currentKey] ?? '-',
      key: label,
      label,
      voltage: voltage[voltageKey] ?? '-',
    }))
  }, [data])

  const dcColumns: DataTableColumn<(typeof dcRows)[number]>[] = [
    {
      key: 'label',
      title: '直流',
      width: 80,
      render: (row) => (
        <Text fontSize={14} color="$color">
          {row.label}
        </Text>
      ),
    },
    {
      align: 'center',
      key: 'voltage',
      title: '电压(V)',
      width: dcValueWidth,
      render: (row) => (
        <Text fontSize={14} color="$color">
          {display(row.voltage)}
        </Text>
      ),
    },
    {
      align: 'center',
      key: 'current',
      title: '电流(A)',
      width: dcValueWidth,
      render: (row) => (
        <Text fontSize={14} color="$color">
          {display(row.current)}
        </Text>
      ),
    },
  ]

  const acColumns: DataTableColumn<(typeof acRows)[number]>[] = [
    {
      key: 'label',
      title: '交流',
      width: 80,
      render: (row) => (
        <Text fontSize={14} color="$color">
          {row.label}
        </Text>
      ),
    },
    {
      align: 'center',
      key: 'voltage',
      title: '电压(V)',
      width: acValueWidth,
      render: (row) => (
        <Text fontSize={14} color="$color">
          {display(row.voltage)}
        </Text>
      ),
    },
    {
      align: 'center',
      key: 'current',
      title: '电流(A)',
      width: acValueWidth,
      render: (row) => (
        <Text fontSize={14} color="$color">
          {display(row.current)}
        </Text>
      ),
    },
  ]

  const statusKey = String(data?.status?.inverterStatus ?? '')
  const statusLabel = INVERTER_STATUS_LABELS[statusKey] ?? display(data?.status?.inverterStatus)

  return (
    <YStack width="100%" gap={16}>
      {/* 逆变器转化率 */}
      <CardBox p={16} gap={14}>
        <XStack width="100%" items="center" justify="space-between" gap={12} flexWrap="wrap">
          <YStack gap={2}>
            <Text fontSize={13} color="$gray10">
              逆变器转化率
            </Text>
            <XStack items="flex-end" gap={6}>
              <Text fontSize={30} fontWeight="700" lineHeight={36} color="$color">
                {conversion.rate.toFixed(1)}
              </Text>
              <Text fontSize={14} color="$gray10" mb={5}>
                %
              </Text>
            </XStack>
          </YStack>

          <XStack gap={24} flexWrap="wrap">
            <YStack gap={2} minW={110}>
              <Text fontSize={12} color="$gray10">
                直流输入功率
              </Text>
              <Text fontSize={16} fontWeight="600" color="$color">
                {conversion.dcPowerW} W
              </Text>
            </YStack>
            <YStack gap={2} minW={110}>
              <Text fontSize={12} color="$gray10">
                交流输出功率
              </Text>
              <Text fontSize={16} fontWeight="600" color="$color">
                {conversion.acPowerKw} kW
              </Text>
            </YStack>
          </XStack>
        </XStack>

        <KitProgress value={conversion.rate} showLabel />
        <Text fontSize={12} color="$gray10">
          转化率 = 交流输出功率 / 直流输入功率，目标区间 95% - 99%。
        </Text>
      </CardBox>

      {/* 示意图 + 运行指标 */}
      <XStack width="100%" flexDirection={stacked ? 'column' : 'row'} gap={16}>
        <CardBox flex={1} bg="$gray2" items="center" justify="center" p={16} minW={0}>
          <InverterDiagram sn={sn} />
        </CardBox>

        <YStack flex={2} minW={0}>
          <XStack width="100%" gap={12} flexWrap="wrap">
            {stats.map((stat) => (
              <YStack key={stat.title} flex={1} minW={130} height={108}>
                <Statistic suffix={stat.suffix} title={stat.title} value={stat.value} />
              </YStack>
            ))}
          </XStack>
        </YStack>
      </XStack>

      {/* 直流 / 交流明细 */}
      <XStack
        width="100%"
        flexDirection={stacked ? 'column' : 'row'}
        items="flex-start"
        gap={16}
      >
        <YStack flex={1} minW={0} width={stacked ? '100%' : undefined} gap={8}>
          <Text fontSize={14} fontWeight="500" color="$color">
            直流
          </Text>
          <CardBox overflow="hidden" width="100%" onLayout={onDcLayout} flatOnPhone>
            <DataTable
              columns={dcColumns}
              emptyText="暂无数据"
              rowKey={(row) => row.key}
              rows={dcRows}
              size="small"
            />
          </CardBox>
        </YStack>

        <YStack flex={1} minW={0} width={stacked ? '100%' : undefined} gap={8}>
          <Text fontSize={14} fontWeight="500" color="$color">
            交流
          </Text>
          <CardBox overflow="hidden" width="100%" onLayout={onAcLayout} flatOnPhone>
            <DataTable
              columns={acColumns}
              emptyText="暂无数据"
              rowKey={(row) => row.key}
              rows={acRows}
              size="small"
            />
          </CardBox>
        </YStack>
      </XStack>

      <Descriptions
        bordered
        columns={3}
        items={[
          { label: '转换效率(%)', value: `${conversion.rate.toFixed(1)} %` },
          { label: '环境温度(℃)', value: `${num(data?.temp?.tcin)} ℃` },
          { label: '设备状态', value: statusLabel },
        ]}
        size="sm"
      />
    </YStack>
  )
}

/* -------------------------------------------------------------------------- */
/* 历史监控                                                                   */
/* -------------------------------------------------------------------------- */

function HistoryPanel({
  deviceType,
  sn,
}: {
  deviceType: 'gauge' | 'inverter'
  sn: string
}) {
  const { width } = useWindowDimensions()
  const wide = width >= WIDE_BREAKPOINT
  const { brandColor } = useTemplateConfig()
  const params = deviceType === 'gauge' ? GAUGE_PARAMS : INVERTER_PARAMS
  const initialRange = useMemo(() => defaultRange(), [])

  const [param, setParam] = useState<string>(params[0]?.value ?? '')
  const [start, setStart] = useState(initialRange[0])
  const [end, setEnd] = useState(initialRange[1])
  const [points, setPoints] = useState<HistoryPoint[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<null | string>(null)
  const requestRef = useRef(0)

  const paramLabel = useMemo(
    () => params.find((item) => item.value === param)?.label ?? '',
    [param, params]
  )

  const load = useCallback(async () => {
    if (!sn || !param) return
    const requestId = requestRef.current + 1
    requestRef.current = requestId
    setLoading(true)
    setError(null)
    try {
      const body = {
        deviceParameterEnum: param,
        endTime: end,
        sn,
        startTime: start,
      }
      const data =
        deviceType === 'gauge'
          ? await getHistoryGaugeTable(body)
          : await getHistoryDev(body)
      if (requestRef.current !== requestId) return
      setPoints(flattenSeries(Array.isArray(data) ? data : []))
    } catch (err) {
      if (requestRef.current !== requestId) return
      setPoints([])
      setError(errorMessage(err, '历史数据加载失败'))
    } finally {
      if (requestRef.current === requestId) setLoading(false)
    }
  }, [deviceType, end, param, sn, start])

  // 参数变化时按当前区间重新查询；时间改动只在点「查询」后生效
  const loadRef = useRef(load)
  loadRef.current = load
  useEffect(() => {
    void loadRef.current()
  }, [param])

  const chart = useMemo(() => {
    if (points.length === 0) return null
    return {
      categories: sparseLabels(points.map((point) => point.time.slice(5, 16))),
      series: [
        {
          color: brandColor,
          data: points.map((point) => point.value),
          name: paramLabel,
        },
      ],
    }
  }, [brandColor, paramLabel, points])

  return (
    <YStack width="100%" gap={16}>
      <XStack width="100%" items="center" gap={12} flexWrap="wrap">
        <YStack width={wide ? 300 : '100%'}>
          <AppSelect
            onChange={(value) => setParam(value)}
            options={params.map((item) => ({ ...item }))}
            placeholder="监控参数"
            value={param}
          />
        </YStack>
        <YStack width={wide ? 190 : '100%'}>
          <DateField
            mode="datetime"
            onChange={setStart}
            placeholder="开始时间"
            size="sm"
            value={start}
          />
        </YStack>
        <Text fontSize={14} color="$gray10">
          至
        </Text>
        <YStack width={wide ? 190 : '100%'}>
          <DateField
            mode="datetime"
            onChange={setEnd}
            placeholder="结束时间"
            size="sm"
            value={end}
          />
        </YStack>
        <AppButton variant="primary" onPress={() => void load()}>
          查询
        </AppButton>
      </XStack>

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

      <ChartCard
        extra={
          <Text fontSize={12} color="$gray9">
            {paramLabel}
          </Text>
        }
        title="历史曲线"
      >
        {loading ? (
          <XStack width="100%" items="center" justify="center" py={40}>
            <Spinner size="large" color="$gray9" />
          </XStack>
        ) : chart ? (
          <SimpleAreaChart
            categories={chart.categories}
            height={460}
            series={chart.series}
          />
        ) : (
          <EmptyState text="暂无数据" />
        )}
      </ChartCard>
    </YStack>
  )
}

/* -------------------------------------------------------------------------- */
/* 页面                                                                       */
/* -------------------------------------------------------------------------- */

export default function DeviceMonitorPage() {
  const { width } = useWindowDimensions()
  const wide = width >= WIDE_BREAKPOINT
  const theme = useTheme()
  const iconColor = theme.gray11?.get?.() ?? gray[600]

  const [stations, setStations] = useState<Array<{ label: string; value: string }>>([])
  const [stationsLoading, setStationsLoading] = useState(true)
  const [stationError, setStationError] = useState<null | string>(null)
  const [stationUuid, setStationUuid] = useState('')

  const [devices, setDevices] = useState<MonitorDevice[]>([])
  const [devicesLoading, setDevicesLoading] = useState(false)
  const [devicesError, setDevicesError] = useState<null | string>(null)
  const [device, setDevice] = useState<MonitorDevice | null>(null)

  const [info, setInfo] = useState<MonitorDevice | null>(null)
  const [gauge, setGauge] = useState<GaugeRealtime | null>(null)
  const [inverter, setInverter] = useState<InverterRealtime | null>(null)
  const [cameraStream, setCameraStream] = useState('')
  const [cameraLoading, setCameraLoading] = useState(false)
  const [cameraError, setCameraError] = useState<null | string>(null)
  const [autoRefresh, setAutoRefresh] = useState(true)
  const [dataLoading, setDataLoading] = useState(false)
  const [dataError, setDataError] = useState<null | string>(null)
  const [tab, setTab] = useState<'history' | 'real'>('real')

  const requestRef = useRef(0)

  const supportsHistory = ['gauge', 'inverter'].includes(deviceKindOf(device))
  const deviceType = deviceKindOf(device) === 'inverter' ? 'inverter' : 'gauge'

  const loadStations = useCallback(async () => {
    setStationsLoading(true)
    setStationError(null)
    try {
      const body = await getStationPage({ current: 1, pageSize: STATION_PAGE_SIZE })
      const list = (body.data ?? []).map((row) => ({ label: row.name, value: row.uuid }))
      setStations(list)
      if (list.length > 0) {
        setStationUuid((prev) =>
          prev && list.some((item) => item.value === prev) ? prev : list[0].value
        )
      }
    } catch (err) {
      setStations([])
      setStationError(errorMessage(err, '电站加载失败'))
    } finally {
      setStationsLoading(false)
    }
  }, [])

  const loadDeviceData = useCallback(async (target: MonitorDevice, silent = false) => {
    const requestId = requestRef.current + 1
    requestRef.current = requestId
    if (!silent) {
      setDataLoading(true)
      setDataError(null)
      setInfo(null)
      setGauge(null)
      setInverter(null)
      setCameraStream('')
      setCameraError(null)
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

      const kind = deviceKindOf(target)
      if (kind === 'inverter') {
        const data = await getInverterRealtime(target.sn)
        if (requestRef.current !== requestId) return
        setInverter(data)
        setGauge(null)
      } else if (kind === 'gauge') {
        const data = await getGaugeRealtime(target.sn)
        if (requestRef.current !== requestId) return
        setGauge(data)
        setInverter(null)
      } else if (kind === 'camera') {
        setCameraLoading(true)
        setCameraError(null)
        if (!target.id) {
          setCameraStream('')
          setCameraError('设备缺少 ID，无法获取摄像头流地址')
          setCameraLoading(false)
        } else {
          try {
            const data = await getDeviceByIot(target.id)
            if (requestRef.current !== requestId) return
            setCameraStream(String(data?.dynamicValueVOs?.[0]?.value ?? '').trim())
          } catch (err) {
            if (requestRef.current !== requestId) return
            setCameraStream('')
            setCameraError(errorMessage(err, '摄像头流地址加载失败'))
          } finally {
            if (requestRef.current === requestId) setCameraLoading(false)
          }
        }
      }
      setDataError(null)
    } catch (err) {
      if (requestRef.current !== requestId) return
      setDataError(errorMessage(err, '实时数据加载失败'))
    } finally {
      if (requestRef.current === requestId) setDataLoading(false)
    }
  }, [])

  const loadDevices = useCallback(
    async (uuid: string) => {
      if (!uuid) return
      requestRef.current += 1
      setDevicesLoading(true)
      setDevicesError(null)
      setDevices([])
      setDevice(null)
      setInfo(null)
      setGauge(null)
      setInverter(null)
      setCameraStream('')
      setCameraError(null)
      setDataError(null)
      setTab('real')
      try {
        const list = (await getMonitorDevicesByStation(uuid)) ?? []
        setDevices(list)
        const first = list[0]
        if (first) {
          setDevice(first)
          void loadDeviceData(first)
        }
      } catch (err) {
        setDevicesError(errorMessage(err, '设备加载失败'))
      } finally {
        setDevicesLoading(false)
      }
    },
    [loadDeviceData]
  )

  useEffect(() => {
    void loadStations()
  }, [loadStations])

  useEffect(() => {
    if (!stationUuid) return
    void loadDevices(stationUuid)
  }, [loadDevices, stationUuid])

  // 实时数据 5 分钟轮询（与参考页一致；可关闭）
  useEffect(() => {
    if (!device || !autoRefresh) return
    if (!['camera', 'gauge', 'inverter'].includes(deviceKindOf(device))) return
    const timer = setInterval(() => {
      void loadDeviceData(device, true)
    }, POLL_INTERVAL)
    return () => clearInterval(timer)
  }, [autoRefresh, device, loadDeviceData])

  const selectDevice = (target: MonitorDevice) => {
    setDevice(target)
    setTab('real')
    void loadDeviceData(target)
  }

  const deviceOptions = useMemo(
    () =>
      devices.map((item) => ({
        label: `${item.name}（${item.sn}）`,
        value: item.sn,
      })),
    [devices]
  )

  const realtimeContent = () => {
    const kind = deviceKindOf(device)
    if (kind === 'inverter') {
      return inverter ? (
        <InverterView data={inverter} sn={device?.sn ?? ''} />
      ) : (
        <EmptyState text="暂无实时数据" />
      )
    }
    if (kind === 'gauge') {
      return gauge ? <GaugeTableView data={gauge} /> : <EmptyState text="暂无实时数据" />
    }
    if (kind === 'camera' && device) {
      return (
        <CameraView
          device={device}
          error={cameraError}
          loading={cameraLoading}
          onRefresh={() => void loadDeviceData(device)}
          stream={cameraStream}
        />
      )
    }
    const typeLabel = DEVICE_TYPE_LABELS[kind] ?? kind
    return (
      <YStack width="100%" gap={12}>
        <Alert
          variant="info"
          title={`${typeLabel}实时数据待接入`}
          message="该设备类型的实时数据接口尚未接入，接入后按参考页展示市电监测 / 干刷机器人的实时数据。"
        />
        <EmptyState text="暂无数据" />
      </YStack>
    )
  }

  const handleRefresh = () => {
    if (device) {
      void loadDeviceData(device)
      return
    }
    if (stationUuid) {
      void loadDevices(stationUuid)
      return
    }
    void loadStations()
  }

  const toggleFullscreen = () => {
    if (Platform.OS !== 'web') return
    const doc = (globalThis as { document?: any }).document
    if (!doc) return
    if (doc.fullscreenElement) {
      void doc.exitFullscreen?.()
    } else {
      void doc.documentElement?.requestFullscreen?.()
    }
  }

  return (
    <PageShell
      title="设备监测"
      extra={
        <XStack items="center" gap={12} flexWrap="wrap" justify="flex-end">
          <Checkbox
            label="自动刷新（5 分钟）"
            checked={autoRefresh}
            onChange={setAutoRefresh}
          />
          <AppButton
            size="sm"
            variant="default"
            startIcon={<RefreshCw color={iconColor} size={16} />}
            onPress={handleRefresh}
          >
            刷新
          </AppButton>
          {Platform.OS === 'web' ? (
            <AppButton
              size="sm"
              variant="default"
              startIcon={<Maximize2 color={iconColor} size={16} />}
              onPress={toggleFullscreen}
            >
              全屏
            </AppButton>
          ) : null}
        </XStack>
      }
    >
      <CardBox p={wide ? 24 : 16} gap={16}>
        {/* 电站 / 设备选择 */}
        <XStack width="100%" items="center" gap={12} flexWrap="wrap">
          <Text fontSize={14} color="$color">
            电站
          </Text>
          <YStack width={wide ? 260 : '100%'}>
            <AppSelect
              disabled={stationsLoading}
              onChange={(value) => setStationUuid(value)}
              options={stations}
              placeholder="请选择电站"
              value={stationUuid}
            />
          </YStack>

          <Text fontSize={14} color="$color">
            设备
          </Text>
          <YStack width={wide ? 320 : '100%'}>
            <AppSelect
              disabled={devicesLoading || devices.length === 0}
              onChange={(value) => {
                const target = devices.find((item) => item.sn === value)
                if (target) selectDevice(target)
              }}
              options={deviceOptions}
              placeholder="请选择设备"
              value={device?.sn ?? ''}
            />
          </YStack>
        </XStack>

        {stationError ? (
          <YStack width="100%" gap={8}>
            <ErrorState title="电站加载失败" message={stationError} />
            <XStack>
              <AppButton size="sm" variant="outline" onPress={() => void loadStations()}>
                重新加载
              </AppButton>
            </XStack>
          </YStack>
        ) : null}

        {devicesError ? (
          <YStack width="100%" gap={8}>
            <ErrorState title="设备加载失败" message={devicesError} />
            <XStack>
              <AppButton
                size="sm"
                variant="outline"
                onPress={() => void loadDevices(stationUuid)}
              >
                重新加载
              </AppButton>
            </XStack>
          </YStack>
        ) : null}

        {device ? (
          <>
            <DeviceHeader device={device} info={info} />

            <CardBox p={16} gap={12} width="100%">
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

              {dataError ? (
                <YStack width="100%" gap={8}>
                  <ErrorState title="实时数据加载失败" message={dataError} />
                  <XStack>
                    <AppButton
                      size="sm"
                      variant="outline"
                      onPress={() => void loadDeviceData(device)}
                    >
                      重试
                    </AppButton>
                  </XStack>
                </YStack>
              ) : null}

              {tab === 'history' && supportsHistory ? (
                <HistoryPanel
                  key={`${device.sn}-${deviceType}`}
                  deviceType={deviceType}
                  sn={device.sn}
                />
              ) : dataLoading && !gauge && !inverter ? (
                <XStack width="100%" items="center" justify="center" py={40}>
                  <Spinner size="large" color="$gray9" />
                </XStack>
              ) : (
                realtimeContent()
              )}
            </CardBox>
          </>
        ) : (
          <EmptyState
            text={
              devicesLoading
                ? '加载中…'
                : devicesError
                  ? '暂无可选设备'
                  : '请选择设备'
            }
          />
        )}
      </CardBox>
    </PageShell>
  )
}
