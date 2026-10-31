import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { useWindowDimensions } from 'react-native'
import { useRouter } from 'expo-router'
import Svg, { Circle, Path } from 'react-native-svg'
import {
  Popover,
  ScrollView,
  Spinner,
  Tabs,
  Text,
  XStack,
  YStack,
  useTheme,
} from 'tamagui'

import { DataTable, type DataTableColumn } from '@/components/DataTable'
import { SimpleAreaChart } from '@/components/charts/SimpleAreaChart'
import { SimpleBarChart } from '@/components/charts/SimpleBarChart'
import { AppInput } from '@/components/form/Input'
import { AppTextArea } from '@/components/form/TextArea'
import { ChartCard } from '@/components/kit/ChartCard'
import { DateField } from '@/components/kit/DateField'
import { EmptyState } from '@/components/kit/EmptyState'
import { AppModal, ConfirmModal } from '@/components/kit/Modal'
import { Statistic } from '@/components/kit/Statistic'
import { CardBox, PageShell } from '@/components/kit/TableShell'
import { ColumnSettingIcon, RefreshIcon } from '@/components/kit/ToolbarIcons'
import { Tooltip } from '@/components/kit/Tooltip'
import { Alert } from '@/components/ui/Alert'
import { AppButton } from '@/components/ui/Button'
import { useTemplateConfig } from '@/context/TemplateConfigContext'
import { brandPresets, error as errorPalette, gray, success, warning } from '@/theme/colors'
import { deleteStation, syncStationDeviceSn } from '@/lib/api/station'
import {
  getDashboardAbnormalTypes,
  getDashboardCleanLogs,
  getDashboardDayStat,
  getDashboardEnergyFlow,
  getDashboardExceptionFactors,
  getDashboardForecast,
  getDashboardHistory,
  getDashboardInverterPowerCurve,
  getDashboardPowerCurve,
  getDashboardStationDetail,
  getDashboardStations,
  saveDashboardExceptionFactors,
  syncDashboardStationHistory,
  updateDashboardCleanLog,
  type DashboardCleanLog,
  type DashboardDayStat,
  type DashboardEnergyFlow,
  type DashboardExceptionFactor,
  type DashboardForecastDay,
  type DashboardHistoryPoint,
  type DashboardInverterPowerSeries,
  type DashboardPowerPoint,
  type DashboardStation,
  type DashboardStationDetail,
  type HistoryGranularity,
} from '@/lib/api/station-dashboard'

/**
 * 电站看板 —— 对照 aofeine-yz `oam/powerstation/station-dashboard/index.vue`：
 *
 * 左侧「选择电站」树（省 → 市 → 电站 + 搜索 + 新增/固定/刷新）
 * → 页头「电站信息 + 操作菜单（详情/编辑/情况说明/同步设备名称与SN号/
 *   同步逆变器历史数据/删除）+ 今日天气」
 * → 能量流动图（光伏板组件 / 逆变器 / 电网 / 用电 + 5 项当日指标）
 * → 侧栏「天气预报」「清洗日志」（开始时间/完成时间 页签 + 清洗时间配置）
 * → 「发电历史」（月/年/全部 + 月份 + 5 项汇总 + 柱状图）
 * → 「发电功率」（日期 + 电站/逆变器 页签 + 曲线）
 * → 情况说明 / 清洗时间配置 / 同步逆变器历史数据 / 同步SN / 删除 弹窗。
 *
 * 数据逻辑沿用 `@/lib/api/station-dashboard`：电站切换即重载，发电历史按
 * 月/年/全部 + 月份查询，发电功率按日期 + 电站/逆变器查询，日期仍做
 * YYYY-MM / YYYY-MM-DD 格式校验。
 */

const DEFAULT_STATION_UUID = 'ps-0006'
/** 参考页清洗日志固定 5 条/页（分页关闭） */
const CLEAN_PAGE_SIZE = 5
/** 品牌色底上的文字：与 kit/DateField、ui/Button 一致使用纯白 */
const ON_BRAND = '#ffffff'
const WEATHER_TEXT = '多云'

type HistoryPeriod = HistoryGranularity
type PowerTab = 'inverter' | 'station'
type NoticeTone = 'error' | 'info' | 'success' | 'warning'
type Notice = { text: string; tone: NoticeTone }

/** 逆变器多曲线配色：取主题色板，避免页面里写死 hex（首条用品牌色） */
const INVERTER_PALETTE = [
  brandPresets.blue,
  brandPresets.teal,
  success[500],
  warning[500],
  gray[500],
  brandPresets.indigo,
  brandPresets.rose,
  brandPresets.amber,
  success[600],
  errorPalette[500],
]

const HISTORY_TABS: ReadonlyArray<{ label: string; value: HistoryPeriod }> = [
  { label: '月', value: 'month' },
  { label: '年', value: 'year' },
  { label: '全部', value: 'all' },
]

const POWER_TABS: ReadonlyArray<{ label: string; value: PowerTab }> = [
  { label: '电站', value: 'station' },
  { label: '逆变器', value: 'inverter' },
]

/** 清洗日志页签：与参考页一致，仅切换高亮，不改变查询参数 */
const CLEAN_TABS: ReadonlyArray<{ label: string; value: 'end' | 'start' }> = [
  { label: '开始时间', value: 'start' },
  { label: '完成时间', value: 'end' },
]

type CityNode = { city: string; key: string; stations: DashboardStation[] }
type ProvinceNode = { cities: CityNode[]; key: string; province: string }

function pad2(value: number) {
  return String(value).padStart(2, '0')
}

/** 本地时区的今天（yyyy-MM-dd）；toISOString 是 UTC，凌晨会算成前一天 */
function todayString() {
  const now = new Date()
  return `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())}`
}

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : '请求失败，请稍后重试'
}

function display(value: unknown, fallback = '-') {
  if (value === null || value === undefined || value === '') return fallback
  return String(value)
}

/** 参考页 `(value ?? 0).toFixed(2)`：指标缺失时显示 0.00 而不是空 */
function fixed(value: unknown, digits = 2) {
  const parsed = Number(value)
  return (Number.isFinite(parsed) ? parsed : 0).toFixed(digits)
}

/** 源站电站名做了两处简写（列表/看板一致） */
function stationLabel(name: string) {
  if (name.includes('不冻河')) return '不冻河净水厂光伏'
  if (name.includes('三大倾')) return '三大倾污水厂'
  return name
}

/** 天气文案去掉「（白天）」「(夜间)」等括号后缀 */
function weatherText(value?: string) {
  return String(value ?? '')
    .replace(/[（(][^）)]*[）)]/g, '')
    .trim()
}

function weatherEmoji(value?: string) {
  const text = String(value ?? '')
  if (text.includes('雨')) return '🌧️'
  if (text.includes('雪')) return '❄️'
  if (text.includes('阴')) return '☁️'
  if (text.includes('云')) return '⛅'
  return '☀️'
}

function forecastLabel(day: DashboardForecastDay, index: number) {
  if (index === 0) return '今天'
  if (index === 1) return '明天'
  return day.weekday || String(day.date ?? '').slice(5)
}

/** 曲线横轴：'YYYY-MM-DD HH:mm:ss' → 'HH:mm' */
function timeLabel(value: string) {
  return value.length >= 16 ? value.slice(11, 16) : value
}

function buildTree(stations: DashboardStation[]): ProvinceNode[] {
  const provinces = new Map<string, Map<string, DashboardStation[]>>()
  for (const station of stations) {
    const province = station.province || '其他'
    const city = station.city || '其他'
    if (!provinces.has(province)) provinces.set(province, new Map())
    const cities = provinces.get(province)
    if (!cities) continue
    if (!cities.has(city)) cities.set(city, [])
    cities.get(city)?.push(station)
  }

  return [...provinces.entries()]
    .map(([province, cities]) => ({
      province,
      key: `province:${province}`,
      cities: [...cities.entries()]
        .map(([city, list]) => ({
          city,
          key: `city:${province}/${city}`,
          stations: [...list].sort((a, b) => a.name.localeCompare(b.name, 'zh-CN')),
        }))
        .sort((a, b) => a.city.localeCompare(b.city, 'zh-CN')),
    }))
    .sort((a, b) => a.province.localeCompare(b.province, 'zh-CN'))
}

/** 参考页 onMounted 会展开全部省/市节点 */
function collectKeys(nodes: ProvinceNode[]) {
  const keys: string[] = []
  for (const province of nodes) {
    keys.push(province.key)
    for (const city of province.cities) keys.push(city.key)
  }
  return keys
}

/* -------------------------------------------------------------------------- */
/* 图标（装饰用，与 kit/DateField 一致用 react-native-svg）                     */
/* -------------------------------------------------------------------------- */

function PlusIcon({ color, size = 16 }: { color: string; size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path d="M12 5v14M5 12h14" stroke={color} strokeWidth={1.75} strokeLinecap="round" />
    </Svg>
  )
}

function PinIcon({ color, size = 16 }: { color: string; size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M14.5 3.5h-5l.8 5.4-2.8 2.9v1.4h3.7V20h1.6v-6.8h3.7v-1.4l-2.8-2.9.8-5.4Z"
        stroke={color}
        strokeWidth={1.6}
        strokeLinejoin="round"
      />
    </Svg>
  )
}

function SearchIcon({ color, size = 14 }: { color: string; size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Circle cx={11} cy={11} r={6.4} stroke={color} strokeWidth={1.75} />
      <Path d="m16 16 4.2 4.2" stroke={color} strokeWidth={1.75} strokeLinecap="round" />
    </Svg>
  )
}

/* -------------------------------------------------------------------------- */
/* 局部构件                                                                    */
/* -------------------------------------------------------------------------- */

function IconAction({
  children,
  label,
  onPress,
}: {
  children: ReactNode
  label: string
  onPress: () => void
}) {
  return (
    <Tooltip label={label}>
      <XStack
        width={26}
        height={26}
        rounded={5}
        items="center"
        justify="center"
        cursor="pointer"
        aria-label={label}
        hoverStyle={{ bg: '$backgroundHover' }}
        pressStyle={{ opacity: 0.6 }}
        onPress={onPress}
      >
        {children}
      </XStack>
    </Tooltip>
  )
}

/** 电站树的一行：省市显示展开箭头，电站显示选中态（参考页 a-tree block-node） */
function TreeRow({
  active = false,
  caret,
  depth,
  label,
  onPress,
  weight = '400',
}: {
  active?: boolean
  caret?: string
  depth: number
  label: string
  onPress: () => void
  weight?: '400' | '500' | '600'
}) {
  return (
    <XStack
      width="100%"
      pl={8 + depth * 14}
      pr={8}
      py={6}
      gap={6}
      items="center"
      rounded={6}
      bg={(active ? '$blue3' : 'transparent') as never}
      cursor="pointer"
      hoverStyle={{ bg: (active ? '$blue3' : '$backgroundHover') as never }}
      pressStyle={{ opacity: 0.7 }}
      onPress={onPress}
    >
      {caret ? (
        <Text width={10} fontSize={10} lineHeight={14} color="$gray9">
          {caret}
        </Text>
      ) : null}
      <Text
        flex={1}
        minW={0}
        fontSize={12}
        lineHeight={18}
        fontWeight={weight}
        color={(active ? '$blue10' : '$color') as never}
        numberOfLines={1}
      >
        {label}
      </Text>
    </XStack>
  )
}

/** 能量流动图节点（参考页 energy-node：圆形图标 + 百分比 + 名称 + 说明） */
function FlowNode({
  bg,
  descs,
  emoji,
  name,
  nameColor,
  percent,
  width = 110,
}: {
  bg: string
  descs: string[]
  emoji: string
  name: string
  nameColor?: string
  percent?: string
  width?: number
}) {
  return (
    <YStack items="center" width={width} gap={0}>
      <YStack width={64} height={64} rounded={999} items="center" justify="center" bg={bg as never}>
        <Text fontSize={26} lineHeight={30}>
          {emoji}
        </Text>
      </YStack>
      {percent ? (
        <Text mt={5} fontSize={13} lineHeight={18} color="$blue10">
          {percent}%
        </Text>
      ) : null}
      <Text
        mt={6}
        fontSize={14}
        lineHeight={20}
        color={(nameColor ?? '$gray10') as never}
        numberOfLines={1}
      >
        {name}
      </Text>
      {descs.map((line) => (
        <Text key={line} mt={5} fontSize={12} lineHeight={17} color="$gray9" numberOfLines={2}>
          {line}
        </Text>
      ))}
    </YStack>
  )
}

/** 等宽栅格里的一个指标格，容纳一张 `Statistic` */
function MetricSlot({ children, minW = 150 }: { children: ReactNode; minW?: number }) {
  return (
    <YStack flex={1} minW={minW}>
      {children}
    </YStack>
  )
}

/** 「操作」下拉（AntD Dropdown + Menu → Tamagui Popover） */
function OperationMenu({
  onDelete,
  onDetail,
  onEdit,
  onException,
  onSyncDevice,
  onSyncHistory,
}: {
  onDelete: () => void
  onDetail: () => void
  onEdit: () => void
  onException: () => void
  onSyncDevice: () => void
  onSyncHistory: () => void
}) {
  const { brandColor } = useTemplateConfig()
  const [open, setOpen] = useState(false)

  const items: Array<{ danger?: boolean; label: string; onPress: () => void }> = [
    { label: '详情', onPress: onDetail },
    { label: '编辑', onPress: onEdit },
    { label: '情况说明', onPress: onException },
    { label: '同步设备名称与SN号', onPress: onSyncDevice },
    { label: '同步逆变器历史数据', onPress: onSyncHistory },
    { danger: true, label: '删除', onPress: onDelete },
  ]

  return (
    <Popover open={open} onOpenChange={setOpen} placement="bottom-start">
      <Popover.Trigger
        height={28}
        px={10}
        rounded={6}
        borderWidth={1}
        borderColor={brandColor as never}
        bg="$backgroundStrong"
        flexDirection="row"
        items="center"
        justify="center"
        cursor="pointer"
        aria-label="操作"
        hoverStyle={{ borderColor: brandColor as never, opacity: 0.9 }}
      >
        <Text fontSize={14} lineHeight={20} color={brandColor as never}>
          操作
        </Text>
      </Popover.Trigger>

      <Popover.Content
        width={210}
        p={6}
        rounded={8}
        borderWidth={1}
        borderColor="$borderColor"
        bg="$backgroundStrong"
        elevation={8}
      >
        <YStack gap={2}>
          {items.map((item) => (
            <XStack
              key={item.label}
              px={10}
              py={8}
              rounded={6}
              items="center"
              cursor="pointer"
              hoverStyle={{ bg: '$backgroundHover' }}
              pressStyle={{ opacity: 0.7 }}
              onPress={() => {
                setOpen(false)
                item.onPress()
              }}
            >
              <Text
                fontSize={14}
                lineHeight={20}
                color={(item.danger ? '$red10' : '$color') as never}
              >
                {item.label}
              </Text>
            </XStack>
          ))}
        </YStack>
      </Popover.Content>
    </Popover>
  )
}

/* -------------------------------------------------------------------------- */
/* 页面                                                                        */
/* -------------------------------------------------------------------------- */

export default function OamStationDashboardPage() {
  const router = useRouter()
  const theme = useTheme()
  const { brandColor } = useTemplateConfig()
  const { width } = useWindowDimensions()
  const iconColor = (theme.gray9?.get?.() ?? gray[600]) as string

  /** 参考页断点：<1200 主栅格单列（侧栏变两列），<768 全部单列 */
  const stacked = width < 1200
  const mobile = width < 768
  const sideRow = stacked && !mobile

  const [today] = useState(todayString)
  const [stations, setStations] = useState<DashboardStation[]>([])
  const [stationsLoading, setStationsLoading] = useState(true)
  const [loadError, setLoadError] = useState<null | string>(null)
  const [keyword, setKeyword] = useState('')
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set())
  const [selectedUuid, setSelectedUuid] = useState('')
  const [notice, setNotice] = useState<null | Notice>(null)

  const [detail, setDetail] = useState<DashboardStationDetail | null>(null)
  const [detailError, setDetailError] = useState<null | string>(null)
  const [dayStat, setDayStat] = useState<DashboardDayStat | null>(null)
  const [dayError, setDayError] = useState<null | string>(null)
  const [energy, setEnergy] = useState<DashboardEnergyFlow | null>(null)
  const [energyError, setEnergyError] = useState<null | string>(null)
  const [forecast, setForecast] = useState<DashboardForecastDay[]>([])
  const [forecastError, setForecastError] = useState<null | string>(null)
  const [cleanRows, setCleanRows] = useState<DashboardCleanLog[]>([])
  const [cleanError, setCleanError] = useState<null | string>(null)
  const [cleanTab, setCleanTab] = useState<'end' | 'start'>('start')
  const [coreLoading, setCoreLoading] = useState(false)
  const [coreNonce, setCoreNonce] = useState(0)

  const [historyPeriod, setHistoryPeriod] = useState<HistoryPeriod>('month')
  const [historyMonth, setHistoryMonth] = useState(today.slice(0, 7))
  const [historyRows, setHistoryRows] = useState<DashboardHistoryPoint[]>([])
  const [historyLoading, setHistoryLoading] = useState(false)
  const [historyError, setHistoryError] = useState<null | string>(null)
  const [historyNonce, setHistoryNonce] = useState(0)

  const [powerTab, setPowerTab] = useState<PowerTab>('station')
  const [powerDate, setPowerDate] = useState(today)
  const [powerPoints, setPowerPoints] = useState<DashboardPowerPoint[]>([])
  const [inverterSeries, setInverterSeries] = useState<DashboardInverterPowerSeries[]>([])
  const [powerLoading, setPowerLoading] = useState(false)
  const [powerError, setPowerError] = useState<null | string>(null)
  const [powerNonce, setPowerNonce] = useState(0)

  /* 情况说明 */
  const [exceptionOpen, setExceptionOpen] = useState(false)
  const [exceptionLoading, setExceptionLoading] = useState(false)
  const [exceptionSaving, setExceptionSaving] = useState(false)
  const [exceptionTypes, setExceptionTypes] = useState<Array<{ code: string; desc: string }>>([])
  const [exceptionRemarks, setExceptionRemarks] = useState<Record<string, string>>({})

  /* 清洗时间配置 */
  const [cleanOpen, setCleanOpen] = useState(false)
  const [cleanTarget, setCleanTarget] = useState<DashboardCleanLog | null>(null)
  const [cleanValues, setCleanValues] = useState<{ endTime: string; startTime: string }>({
    endTime: '',
    startTime: '',
  })

  /* 同步逆变器历史数据 */
  const [syncOpen, setSyncOpen] = useState(false)
  const [syncValues, setSyncValues] = useState<{ endDate: string; startDate: string }>({
    endDate: '',
    startDate: '',
  })

  /* 二次确认（参考页 Modal.confirm） */
  const [syncSnOpen, setSyncSnOpen] = useState(false)
  const [deleteOpen, setDeleteOpen] = useState(false)

  /* ---------------------------------------------------------------- 电站树 */

  const loadStations = useCallback(async () => {
    setStationsLoading(true)
    setLoadError(null)
    try {
      const list = await getDashboardStations()
      setStations(list)
      setSelectedUuid((previous) => {
        if (previous && list.some((item) => item.uuid === previous)) return previous
        const preferred = list.find((item) => item.uuid === DEFAULT_STATION_UUID) ?? list[0]
        return preferred?.uuid ?? ''
      })
    } catch (error) {
      setLoadError(errorMessage(error))
    } finally {
      setStationsLoading(false)
    }
  }, [])

  useEffect(() => {
    void loadStations()
  }, [loadStations])

  const tree = useMemo(() => buildTree(stations), [stations])

  // 参考页 onMounted 展开全部省/市节点
  useEffect(() => {
    setExpanded(new Set(collectKeys(tree)))
  }, [tree])

  const filteredTree = useMemo(() => {
    const query = keyword.trim().toLowerCase()
    if (!query) return tree
    return tree.flatMap((province) => {
      if (province.province.toLowerCase().includes(query)) return [province]
      const cities = province.cities.flatMap((city) => {
        if (city.city.toLowerCase().includes(query)) return [city]
        const matched = city.stations.filter(
          (station) =>
            station.name.toLowerCase().includes(query) ||
            (station.chargeperson ?? '').toLowerCase().includes(query)
        )
        return matched.length > 0 ? [{ ...city, stations: matched }] : []
      })
      return cities.length > 0 ? [{ ...province, cities }] : []
    })
  }, [keyword, tree])

  const searching = keyword.trim().length > 0

  const selected = useMemo(
    () => stations.find((station) => station.uuid === selectedUuid) ?? null,
    [selectedUuid, stations]
  )

  const toggle = (key: string) => {
    setExpanded((previous) => {
      const next = new Set(previous)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })
  }

  const selectStation = (uuid: string) => {
    if (uuid === selectedUuid) return
    setSelectedUuid(uuid)
    const target = stations.find((station) => station.uuid === uuid)
    if (target) {
      setExpanded((previous) => {
        const next = new Set(previous)
        next.add(`province:${target.province}`)
        next.add(`city:${target.province}/${target.city}`)
        return next
      })
    }
  }

  /* ---------------------------------------------------- 核心数据（切换电站） */

  useEffect(() => {
    if (!selectedUuid) {
      setDetail(null)
      setDayStat(null)
      setEnergy(null)
      setForecast([])
      setCleanRows([])
      return
    }

    let cancelled = false
    setCoreLoading(true)
    setDetail(null)
    setDetailError(null)
    setDayStat(null)
    setDayError(null)
    setEnergy(null)
    setEnergyError(null)
    setForecast([])
    setForecastError(null)
    setCleanRows([])
    setCleanError(null)

    const target = stations.find((station) => station.uuid === selectedUuid)
    const latitude = Number(target?.latitude)
    const longitude = Number(target?.longitude)
    const hasCoordinates =
      Number.isFinite(latitude) &&
      Number.isFinite(longitude) &&
      latitude !== 0 &&
      longitude !== 0
    const forecastRequest = hasCoordinates
      ? getDashboardForecast({ day: 7, lat: latitude, lng: longitude })
      : Promise.resolve([] as DashboardForecastDay[])

    void Promise.allSettled([
      getDashboardStationDetail(selectedUuid),
      getDashboardDayStat({ date: today, uuid: selectedUuid }),
      getDashboardEnergyFlow(selectedUuid),
      getDashboardCleanLogs({ current: 1, pageSize: CLEAN_PAGE_SIZE, uuid: selectedUuid }),
      forecastRequest,
    ])
      .then(([detailResult, dayResult, energyResult, cleanResult, forecastResult]) => {
        if (cancelled) return

        if (detailResult.status === 'fulfilled') setDetail(detailResult.value)
        else setDetailError(errorMessage(detailResult.reason))

        if (dayResult.status === 'fulfilled') setDayStat(dayResult.value)
        else setDayError(errorMessage(dayResult.reason))

        if (energyResult.status === 'fulfilled') setEnergy(energyResult.value)
        else setEnergyError(errorMessage(energyResult.reason))

        if (cleanResult.status === 'fulfilled') {
          setCleanRows(cleanResult.value.rows)
        } else {
          setCleanError(errorMessage(cleanResult.reason))
        }

        if (forecastResult.status === 'fulfilled') setForecast(forecastResult.value)
        else setForecastError(errorMessage(forecastResult.reason))
      })
      .finally(() => {
        if (!cancelled) setCoreLoading(false)
      })

    return () => {
      cancelled = true
    }
  }, [coreNonce, selectedUuid, stations, today])

  /* ------------------------------------------------------------ 发电历史 */

  useEffect(() => {
    if (!selectedUuid) {
      setHistoryRows([])
      return
    }
    // 保留原有日期校验：月份必须是 YYYY-MM，否则不发请求
    const month = (historyMonth || today.slice(0, 7)).trim()
    if (!/^\d{4}-\d{2}$/.test(month)) {
      setHistoryRows([])
      setHistoryLoading(false)
      setHistoryError('月份格式应为 YYYY-MM')
      return
    }

    let cancelled = false
    setHistoryLoading(true)
    setHistoryError(null)
    // 原站契约：月视图 dateTime=YYYY-MM、年/全部视图 dateTime=YYYY
    const dateTime = historyPeriod === 'month' ? month : month.slice(0, 4)

    getDashboardHistory({ dateTime, granularity: historyPeriod, uuid: selectedUuid })
      .then((rows) => {
        if (cancelled) return
        setHistoryRows(
          rows.map((row) => ({
            ...row,
            // month 视图的 date 只有「日」，补成 YYYY-MM-DD 便于展示
            date: historyPeriod === 'month' ? `${dateTime}-${String(row.date).padStart(2, '0')}` : String(row.date),
          }))
        )
      })
      .catch((error) => {
        if (cancelled) return
        setHistoryRows([])
        setHistoryError(errorMessage(error))
      })
      .finally(() => {
        if (!cancelled) setHistoryLoading(false)
      })

    return () => {
      cancelled = true
    }
  }, [historyMonth, historyNonce, historyPeriod, selectedUuid, today])

  /* ------------------------------------------------------------ 发电功率 */

  useEffect(() => {
    if (!selectedUuid) {
      setPowerPoints([])
      setInverterSeries([])
      return
    }
    // 保留原有日期校验：日期必须是 YYYY-MM-DD
    const day = (powerDate || today).trim()
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) {
      setPowerPoints([])
      setInverterSeries([])
      setPowerLoading(false)
      setPowerError('日期格式应为 YYYY-MM-DD')
      return
    }

    let cancelled = false
    setPowerLoading(true)
    setPowerError(null)
    setPowerPoints([])
    setInverterSeries([])

    const request =
      powerTab === 'inverter'
        ? getDashboardInverterPowerCurve({ time: day, uuid: selectedUuid }).then((series) => {
            if (!cancelled) setInverterSeries(series)
          })
        : getDashboardPowerCurve({ date: day, uuid: selectedUuid }).then((points) => {
            if (!cancelled) setPowerPoints(points)
          })

    request
      .catch((error) => {
        if (cancelled) return
        setPowerPoints([])
        setInverterSeries([])
        setPowerError(errorMessage(error))
      })
      .finally(() => {
        if (!cancelled) setPowerLoading(false)
      })

    return () => {
      cancelled = true
    }
  }, [powerDate, powerNonce, powerTab, selectedUuid, today])

  /* ---------------------------------------------------------------- 操作 */

  const reloadStations = useCallback(async () => {
    try {
      const list = await getDashboardStations()
      setStations(list)
      setSelectedUuid((previous) => {
        if (list.length === 0) return ''
        const next = list.find((item) => item.uuid === previous) ?? list[0]
        return next?.uuid ?? ''
      })
    } catch (error) {
      setLoadError(errorMessage(error))
    }
  }, [])

  const resolveStationId = useCallback(async () => {
    if (!selectedUuid) return ''
    if (detail?.uuid === selectedUuid && detail.id) return detail.id
    try {
      const next = await getDashboardStationDetail(selectedUuid)
      if (next) {
        setDetail(next)
        return next.id
      }
    } catch {
      // 详情未就绪时按 uuid 现取失败，由调用方统一提示
    }
    return ''
  }, [detail, selectedUuid])

  const openStationForm = useCallback(
    async (look: boolean) => {
      const id = await resolveStationId()
      if (!id) {
        setNotice({ text: '电站信息加载中，请稍后再试', tone: 'warning' })
        return
      }
      router.push(`/oam/station-edit?id=${id}${look ? '&mode=look' : ''}` as never)
    },
    [resolveStationId, router]
  )

  const handleAddStation = () => {
    setNotice({ text: '新增电站功能建设中', tone: 'info' })
  }

  const handlePinStation = () => {
    setNotice({ text: '已固定当前电站', tone: 'success' })
  }

  const refreshAll = async () => {
    // 电站列表重新拉取会改变 stations 引用，核心数据 effect 会自动重跑
    setHistoryNonce((value) => value + 1)
    setPowerNonce((value) => value + 1)
    await loadStations()
    setNotice({ text: '刷新成功', tone: 'success' })
  }

  const openException = async () => {
    if (!selectedUuid) return
    setExceptionOpen(true)
    setExceptionLoading(true)
    setExceptionRemarks({})
    try {
      const [types, factors] = await Promise.all([
        getDashboardAbnormalTypes(),
        getDashboardExceptionFactors(selectedUuid),
      ])
      setExceptionTypes(
        types.length > 0
          ? types
          : [
              { code: 'POLLUTION', desc: '污染' },
              { code: 'FAULT', desc: '故障' },
              { code: 'CONFLICT', desc: '纠纷' },
            ]
      )
      const remarks: Record<string, string> = {}
      for (const item of factors) remarks[item.exceptionFactor] = item.remark ?? ''
      setExceptionRemarks(remarks)
    } catch (error) {
      setNotice({ text: `加载情况说明失败：${errorMessage(error)}`, tone: 'error' })
    } finally {
      setExceptionLoading(false)
    }
  }

  /** 一键清除：只清空输入框，保存后即为空说明 */
  const clearExceptions = () => {
    const next: Record<string, string> = {}
    for (const type of exceptionTypes) next[type.code] = ''
    setExceptionRemarks(next)
  }

  const saveException = async () => {
    if (!selectedUuid) return
    // 与原站一致：只提交有内容的行
    const items: DashboardExceptionFactor[] = exceptionTypes
      .map((type) => ({
        exceptionFactor: type.code,
        exceptionFactorDesc: type.desc,
        remark: (exceptionRemarks[type.code] ?? '').trim(),
        siteUuid: selectedUuid,
      }))
      .filter((item) => item.remark)
    setExceptionSaving(true)
    try {
      const result = await saveDashboardExceptionFactors({ items, siteUuid: selectedUuid })
      if (result.code !== 200) {
        setNotice({ text: result.msg || '保存失败', tone: 'error' })
        return
      }
      setNotice({ text: '保存成功', tone: 'success' })
      setExceptionOpen(false)
    } catch (error) {
      setNotice({ text: `保存失败：${errorMessage(error)}`, tone: 'error' })
    } finally {
      setExceptionSaving(false)
    }
  }

  const openClean = (row: DashboardCleanLog) => {
    setCleanTarget(row)
    setCleanValues({ endTime: row.endTime ?? '', startTime: row.startTime ?? '' })
    setCleanOpen(true)
  }

  const saveClean = async () => {
    if (!selectedUuid) return
    const { endTime, startTime } = cleanValues
    if (!startTime || !endTime) return
    try {
      await updateDashboardCleanLog({
        endTime,
        id: cleanTarget?.id,
        siteUuid: selectedUuid,
        startTime,
      })
      setNotice({ text: '保存成功', tone: 'success' })
      setCleanOpen(false)
      const body = await getDashboardCleanLogs({
        current: 1,
        pageSize: CLEAN_PAGE_SIZE,
        uuid: selectedUuid,
      })
      setCleanRows(body.rows)
    } catch (error) {
      setNotice({ text: `保存失败：${errorMessage(error)}`, tone: 'error' })
    }
  }

  const openSyncHistory = () => {
    setSyncValues({ endDate: '', startDate: '' })
    setSyncOpen(true)
  }

  const saveSyncHistory = async () => {
    if (!selectedUuid) return
    const { endDate, startDate } = syncValues
    if (!startDate || !endDate) return
    try {
      await syncDashboardStationHistory({ endDate, siteUuids: [selectedUuid], startDate })
      setNotice({ text: '保存成功', tone: 'success' })
      setSyncOpen(false)
      setCoreNonce((value) => value + 1)
      setHistoryNonce((value) => value + 1)
    } catch (error) {
      setNotice({ text: `同步失败：${errorMessage(error)}`, tone: 'error' })
    }
  }

  const confirmSyncSn = async () => {
    setSyncSnOpen(false)
    if (!selectedUuid) return
    try {
      const result = await syncStationDeviceSn({ siteUuid: selectedUuid })
      if (result.code === 200) setNotice({ text: '同步成功', tone: 'success' })
      else setNotice({ text: result.msg || '同步失败', tone: 'error' })
    } catch (error) {
      setNotice({ text: `同步失败：${errorMessage(error)}`, tone: 'error' })
    }
  }

  const confirmDelete = async () => {
    setDeleteOpen(false)
    const id = await resolveStationId()
    if (!id) {
      setNotice({ text: '电站信息加载中，请稍后再试', tone: 'warning' })
      return
    }
    try {
      const result = await deleteStation(id)
      if (result.code !== 200) {
        setNotice({ text: result.msg || '删除失败', tone: 'error' })
        return
      }
      setNotice({ text: '删除成功', tone: 'success' })
      await reloadStations()
    } catch (error) {
      setNotice({ text: `删除失败：${errorMessage(error)}`, tone: 'error' })
    }
  }

  /* ------------------------------------------------------------ 派生数据 */

  const stationName = detail?.name ?? selected?.name ?? ''
  const stationDisplayName = stationLabel(stationName)
  const installCapacity = Number(detail?.installcapacity ?? selected?.installcapacity ?? 0)
  const chargeperson = detail?.chargeperson ?? selected?.chargeperson ?? ''
  const phone = detail?.phone ?? selected?.phone ?? ''
  const address = detail?.address ?? selected?.address ?? ''

  const currentWeather = forecast[0] ?? null
  const currentWeatherText = weatherText(currentWeather?.weather) || WEATHER_TEXT
  const weatherTemp = currentWeather
    ? `${currentWeather.low ?? 0}°C ~ ${currentWeather.high ?? 0}°C`
    : '-'
  const powerPercent =
    energy && energy.installCapacity > 0
      ? ((energy.p / energy.installCapacity) * 100).toFixed(2)
      : '0.00'

  /** 能量流节点宽度：参考页移动端 110、宽屏 160，这里按可用宽度取更紧凑的值 */
  const nodeWidth = mobile ? 84 : 110

  const coreErrorText = [
    detailError ? `电站详情：${detailError}` : '',
    dayError ? `当日指标：${dayError}` : '',
    energyError ? `能量流：${energyError}` : '',
    forecastError ? `天气预报：${forecastError}` : '',
    cleanError ? `清洗日志：${cleanError}` : '',
  ]
    .filter(Boolean)
    .join('；')

  const kpiList = [
    { title: '当日发电量', unit: 'kWh', value: dayStat?.actualElectricityGeneration },
    { title: '当日有效利用时长', unit: 'h', value: dayStat?.effectiveHourUtilization },
    { title: '当日理论发电量', unit: 'kWh', value: dayStat?.theoreticalPowerGeneration },
    { title: '当日峰值日照小时数', unit: 'h', value: dayStat?.solarIrradiance },
    { title: '当日PR值', unit: '%', value: dayStat?.pr },
  ]

  const periodLabel = historyPeriod === 'year' ? '年' : historyPeriod === 'all' ? '全部' : '月'

  const historyStats = useMemo(() => {
    const total = historyRows.reduce((sum, row) => sum + Number(row.powerGeneration ?? 0), 0)
    const cap = installCapacity || 1
    const coal = (total * 0.4) / 1000
    const co2 = (total * 0.475) / 1000
    return [
      { label: `${periodLabel}发电量`, unit: 'MWh', value: (total / 1000).toFixed(2) },
      { label: `${periodLabel}有效利用时长`, unit: 'h', value: (total / cap).toFixed(2) },
      { label: `${periodLabel}节约标准煤`, unit: 't', value: coal.toFixed(2) },
      { label: `${periodLabel}二氧化碳排量`, unit: 't', value: co2.toFixed(2) },
      { label: `${periodLabel}等效种植树`, unit: '棵', value: Math.round(co2 * 1.36).toString() },
    ]
  }, [historyRows, installCapacity, periodLabel])

  const historyChart = useMemo(() => {
    const values = historyRows.map((row) => Number(row.powerGeneration ?? 0))
    const categories = historyRows.map((row) => {
      const raw = String(row.date ?? '')
      if (historyPeriod === 'month') return raw.slice(-2)
      if (historyPeriod === 'year') return `${Number(raw)}月`
      return raw
    })
    return { categories, values }
  }, [historyPeriod, historyRows])

  const powerChart = useMemo(() => {
    if (powerTab === 'inverter') {
      const axis =
        inverterSeries.find((series) => series.points.length > 0) ?? inverterSeries[0]
      const points = axis?.points ?? []
      const stride = Math.max(1, Math.ceil(points.length / 24))
      const indexes = points
        .map((_, index) => index)
        .filter((index) => index % stride === 0)
      return {
        categories: indexes.map((index) => timeLabel(points[index]?.time ?? '')),
        empty: points.length === 0,
        series: inverterSeries.map((series, index) => ({
          name: series.inverterName || `逆变器${index + 1}`,
          color: INVERTER_PALETTE[index % INVERTER_PALETTE.length] ?? brandColor,
          data: indexes.map((pointIndex) => Number(series.points[pointIndex]?.actualPower ?? 0)),
        })),
      }
    }

    const stride = Math.max(1, Math.ceil(powerPoints.length / 24))
    const sampled = powerPoints.filter((_, index) => index % stride === 0)
    return {
      categories: sampled.map((point) => timeLabel(point.time)),
      empty: powerPoints.length === 0,
      series: [
        {
          name: '功率',
          color: brandColor,
          data: sampled.map((point) => Number(point.actualPower ?? 0)),
        },
      ],
    }
  }, [brandColor, inverterSeries, powerPoints, powerTab])

  const cleanColumns: DataTableColumn<DashboardCleanLog>[] = [
    {
      key: 'startTime',
      title: '开始时间',
      width: 112,
      render: (row) => (
        <Text fontSize={12} lineHeight={18} color="$color" numberOfLines={1}>
          {display(row.startTime)}
        </Text>
      ),
    },
    {
      key: 'endTime',
      title: '完成时间',
      width: 112,
      render: (row) => (
        <Text fontSize={12} lineHeight={18} color="$color" numberOfLines={1}>
          {display(row.endTime)}
        </Text>
      ),
    },
    {
      key: '__operation',
      title: '',
      width: 40,
      align: 'center',
      fixed: 'right',
      render: (row) => (
        <Tooltip label="清洗时间配置">
          <XStack
            width={24}
            height={24}
            rounded={4}
            items="center"
            justify="center"
            cursor="pointer"
            aria-label="清洗时间配置"
            hoverStyle={{ bg: '$backgroundHover' }}
            pressStyle={{ opacity: 0.6 }}
            onPress={() => openClean(row)}
          >
            <ColumnSettingIcon color={iconColor} size={15} />
          </XStack>
        </Tooltip>
      ),
    },
  ]

  /* ---------------------------------------------------------------- 视图 */

  return (
    <PageShell title="电站看板">
      {loadError ? (
        <Alert variant="error" title="电站列表加载失败" message={loadError} />
      ) : null}

      {notice ? (
        <Alert variant={notice.tone} title="提示" message={notice.text} />
      ) : null}

      {coreErrorText ? (
        <Alert variant="error" title="部分数据加载失败" message={coreErrorText} />
      ) : null}

      <XStack
        width="100%"
        flexDirection={mobile ? 'column' : 'row'}
        items="flex-start"
        gap={16}
      >
        {/* 左侧：选择电站（参考页 station-tree-panel） */}
        <CardBox
          width={mobile ? '100%' : 300}
          shrink={0}
          p={mobile ? 16 : 18}
          gap={12}
        >
          <XStack width="100%" items="center" justify="space-between" gap={8}>
            <Text fontSize={18} lineHeight={24} fontWeight="600" color="$color">
              选择电站
            </Text>
            <XStack items="center" gap={2}>
              <IconAction label="新增电站" onPress={handleAddStation}>
                <PlusIcon color={brandColor} />
              </IconAction>
              <IconAction label="固定电站" onPress={handlePinStation}>
                <PinIcon color={brandColor} />
              </IconAction>
              <IconAction label="刷新" onPress={() => void refreshAll()}>
                <RefreshIcon color={brandColor} size={16} />
              </IconAction>
            </XStack>
          </XStack>

          <AppInput
            value={keyword}
            onChangeText={setKeyword}
            placeholder="请输入查询"
            allowClear
            prefix={<SearchIcon color={iconColor} />}
          />

          <ScrollView maxH={mobile ? 300 : 620} width="100%" showsVerticalScrollIndicator>
            {stationsLoading && stations.length === 0 ? (
              <EmptyState text="加载中…" compact />
            ) : filteredTree.length === 0 ? (
              <EmptyState text={searching ? '没有匹配的电站' : '暂无电站'} compact />
            ) : (
              <YStack width="100%" gap={1}>
                {filteredTree.map((province) => {
                  const provinceOpen = searching || expanded.has(province.key)
                  return (
                    <YStack key={province.key} width="100%">
                      <TreeRow
                        caret={provinceOpen ? '▾' : '▸'}
                        depth={0}
                        label={province.province}
                        weight="600"
                        onPress={() => toggle(province.key)}
                      />
                      {provinceOpen
                        ? province.cities.map((city) => {
                            const cityOpen = searching || expanded.has(city.key)
                            return (
                              <YStack key={city.key} width="100%">
                                <TreeRow
                                  caret={cityOpen ? '▾' : '▸'}
                                  depth={1}
                                  label={city.city}
                                  onPress={() => toggle(city.key)}
                                />
                                {cityOpen
                                  ? city.stations.map((station) => (
                                      <TreeRow
                                        key={station.uuid}
                                        active={station.uuid === selectedUuid}
                                        depth={2}
                                        label={stationLabel(station.name)}
                                        onPress={() => selectStation(station.uuid)}
                                      />
                                    ))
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

        {/* 右侧：看板内容 */}
        <YStack flex={1} minW={0} width="100%" gap={16}>
          {!selected ? (
            <CardBox p={28}>
              <EmptyState text={stationsLoading ? '加载中…' : '暂无电站'} />
            </CardBox>
          ) : (
            <>
              {/* 页头：电站信息 + 今日天气 */}
              <CardBox overflow="hidden">
                <XStack
                  width="100%"
                  flexDirection={mobile ? 'column' : 'row'}
                  items="stretch"
                  minH={mobile ? undefined : 160}
                >
                  <YStack flex={1} minW={0} px={mobile ? 16 : 24} py={18} justify="center">
                    <XStack width="100%" items="center" gap={10} flexWrap="wrap">
                      <YStack flex={1} minW={160}>
                        <Text
                          fontSize={20}
                          lineHeight={28}
                          fontWeight="600"
                          color="$color"
                          numberOfLines={1}
                        >
                          {stationDisplayName}
                        </Text>
                      </YStack>
                      <OperationMenu
                        onDelete={() => setDeleteOpen(true)}
                        onDetail={() => void openStationForm(true)}
                        onEdit={() => void openStationForm(false)}
                        onException={() => void openException()}
                        onSyncDevice={() => setSyncSnOpen(true)}
                        onSyncHistory={openSyncHistory}
                      />
                    </XStack>

                    <XStack
                      width="100%"
                      flexWrap="wrap"
                      columnGap={mobile ? 20 : 40}
                      rowGap={8}
                      mt={22}
                    >
                      <Text fontSize={14} lineHeight={20} color="$gray11">
                        {`装机容量（kWp）：${display(installCapacity, '0')}`}
                      </Text>
                      <Text fontSize={14} lineHeight={20} color="$gray11">
                        {`负责人：${display(chargeperson, '')}`}
                      </Text>
                      <Text fontSize={14} lineHeight={20} color="$gray11">
                        {`电话：${display(phone, '')}`}
                      </Text>
                    </XStack>

                    <Text
                      mt={14}
                      fontSize={14}
                      lineHeight={20}
                      color="$gray11"
                      numberOfLines={1}
                    >
                      {`电站地址：${display(address)}`}
                    </Text>
                  </YStack>

                  <YStack
                    width={mobile ? '100%' : 230}
                    minH={mobile ? 130 : undefined}
                    bg={brandColor as never}
                    px={18}
                    py={14}
                    gap={2}
                    items="center"
                    justify="center"
                  >
                    <XStack width="100%" justify="flex-end">
                      <Text fontSize={13} lineHeight={18} color={ON_BRAND}>
                        {today}
                      </Text>
                    </XStack>
                    <Text fontSize={42} lineHeight={46} color={ON_BRAND}>
                      {weatherEmoji(currentWeatherText)}
                    </Text>
                    <Text fontSize={22} lineHeight={28} fontWeight="500" color={ON_BRAND}>
                      {currentWeatherText}
                    </Text>
                    <Text fontSize={13} lineHeight={18} color={ON_BRAND}>
                      {weatherTemp}
                    </Text>
                  </YStack>
                </XStack>
              </CardBox>

              {/* 能量流动图 + 侧栏（天气预报 / 清洗日志） */}
              <XStack
                width="100%"
                flexDirection={stacked ? 'column' : 'row'}
                items="stretch"
                gap={16}
              >
                <YStack flex={1} minW={0}>
                  <ChartCard title="能量流动图">
                    {energyError ? (
                      <Text fontSize={12} lineHeight={18} color="$red10">
                        {`能量流加载失败：${energyError}`}
                      </Text>
                    ) : null}

                    {coreLoading && !energy ? (
                      <XStack width="100%" items="center" justify="center" py={60}>
                        <Spinner size="large" color="$color" />
                      </XStack>
                    ) : (
                      <YStack width="100%" gap={6}>
                        <XStack
                          width="100%"
                          items="flex-start"
                          justify="space-between"
                          gap={4}
                          py={10}
                        >
                          <FlowNode
                            bg="$blue3"
                            descs={[
                              `直流功率：${fixed(energy?.p)}kw`,
                              `装机容量：${fixed(energy?.installCapacity)}kWp`,
                            ]}
                            emoji="🔆"
                            name="光伏板组件"
                            percent={powerPercent}
                            width={nodeWidth}
                          />
                          <YStack
                            flex={1}
                            minW={16}
                            mt={37}
                            borderTopWidth={2}
                            borderStyle="dashed"
                            borderColor="$green9"
                          />
                          <FlowNode
                            bg="$green5"
                            descs={[`直流功率：${fixed(energy?.pdc)}kw`]}
                            emoji="⚡"
                            name="逆变器"
                            width={nodeWidth}
                          />
                          <YStack
                            flex={1}
                            minW={16}
                            mt={37}
                            borderTopWidth={2}
                            borderStyle="dashed"
                            borderColor="$green9"
                          />
                          <FlowNode
                            bg="$blue2"
                            descs={[]}
                            emoji="🏭"
                            name="电网"
                            width={nodeWidth}
                          />
                        </XStack>

                        <XStack width="100%" justify="flex-end" pr={mobile ? 0 : '12%'}>
                          <FlowNode
                            bg="$red5"
                            descs={[]}
                            emoji="💡"
                            name="用电"
                            nameColor="$red10"
                            width={nodeWidth}
                          />
                        </XStack>
                      </YStack>
                    )}

                    <YStack
                      width="100%"
                      gap={12}
                      pt={16}
                      borderTopWidth={1}
                      borderColor="$borderColor"
                    >
                      <XStack width="100%" flexWrap="wrap" gap={12}>
                        {kpiList.map((kpi) => (
                          <MetricSlot key={kpi.title} minW={140}>
                            <Statistic
                              title={kpi.title}
                              value={fixed(kpi.value)}
                              suffix={kpi.unit}
                            />
                          </MetricSlot>
                        ))}
                      </XStack>
                    </YStack>
                  </ChartCard>
                </YStack>

                <YStack
                  width={stacked ? '100%' : 300}
                  shrink={0}
                  flexDirection={sideRow ? 'row' : 'column'}
                  items="stretch"
                  gap={16}
                >
                  <YStack flex={sideRow ? 1 : undefined} minW={0}>
                    <ChartCard title="天气预报" extra={forecast[0]?.city || ''}>
                      {forecastError ? (
                        <Text fontSize={12} lineHeight={18} color="$red10">
                          {`天气预报加载失败：${forecastError}`}
                        </Text>
                      ) : null}

                      {forecast.length === 0 ? (
                        <EmptyState
                          text={coreLoading ? '加载中…' : '暂无天气预报数据'}
                          compact
                        />
                      ) : (
                        <XStack width="100%" gap={2} justify="space-between">
                          {forecast.slice(0, 5).map((day, index) => (
                            <YStack key={day.date} flex={1} minW={0} items="center" gap={5}>
                              <Text
                                fontSize={12}
                                lineHeight={17}
                                fontWeight="500"
                                color="$color"
                                numberOfLines={1}
                              >
                                {forecastLabel(day, index)}
                              </Text>
                              <Text fontSize={24} lineHeight={28} color="$yellow9">
                                {weatherEmoji(weatherText(day.weather))}
                              </Text>
                              <Text
                                fontSize={12}
                                lineHeight={17}
                                color="$gray9"
                                numberOfLines={1}
                              >
                                {weatherText(day.weather) || WEATHER_TEXT}
                              </Text>
                            </YStack>
                          ))}
                        </XStack>
                      )}
                    </ChartCard>
                  </YStack>

                  <YStack flex={sideRow ? 1 : undefined} minW={0}>
                    <ChartCard title="清洗日志">
                      <Tabs
                        value={cleanTab}
                        onValueChange={(next) =>
                          setCleanTab(next === 'end' ? 'end' : 'start')
                        }
                      >
                        <Tabs.List
                          width="100%"
                          bg="$blue2"
                          rounded={4}
                          borderWidth={0}
                          p={0}
                          gap={0}
                          overflow="hidden"
                        >
                          {CLEAN_TABS.map((tab) => {
                            const active = cleanTab === tab.value
                            return (
                              <Tabs.Trigger
                                key={tab.value}
                                value={tab.value}
                                flex={1}
                                px={8}
                                py={7}
                                rounded={0}
                                borderWidth={0}
                                bg={(active ? brandColor : 'transparent') as never}
                                items="center"
                                justify="center"
                                hoverStyle={{ opacity: 0.85 }}
                              >
                                <Text
                                  fontSize={13}
                                  lineHeight={18}
                                  color={(active ? ON_BRAND : '$blue10') as never}
                                >
                                  {tab.label}
                                </Text>
                              </Tabs.Trigger>
                            )
                          })}
                        </Tabs.List>
                      </Tabs>

                      <DataTable
                        columns={cleanColumns}
                        rows={cleanRows}
                        loading={coreLoading}
                        emptyText="暂无数据"
                        rowKey={(row, index) => `${row.id || 'clean'}-${index}`}
                      />
                    </ChartCard>
                  </YStack>
                </YStack>
              </XStack>

              {/* 发电历史 */}
              <ChartCard
                title="发电历史"
                extra={
                  <XStack items="center" gap={12} flexWrap="wrap">
                    <Tabs
                      value={historyPeriod}
                      onValueChange={(next) =>
                        setHistoryPeriod(
                          next === 'year' ? 'year' : next === 'all' ? 'all' : 'month'
                        )
                      }
                    >
                      <Tabs.List bg="transparent" borderWidth={0} rounded={0} p={0} gap={4}>
                        {HISTORY_TABS.map((tab) => {
                          const active = historyPeriod === tab.value
                          return (
                            <Tabs.Trigger
                              key={tab.value}
                              value={tab.value}
                              px={10}
                              py={5}
                              borderBottomWidth={2}
                              borderColor={(active ? brandColor : 'transparent') as never}
                              bg="transparent"
                              hoverStyle={{ bg: '$backgroundHover' }}
                            >
                              <Text
                                fontSize={14}
                                lineHeight={20}
                                fontWeight={active ? '600' : '500'}
                                color={(active ? '$color' : '$gray9') as never}
                              >
                                {tab.label}
                              </Text>
                            </Tabs.Trigger>
                          )
                        })}
                      </Tabs.List>
                    </Tabs>

                    <YStack width={120}>
                      <DateField
                        mode="month"
                        size="sm"
                        value={historyMonth}
                        onChange={(next) => {
                          // 参考页 allow-clear=false：清空时保留上一次的月份
                          if (next) setHistoryMonth(next)
                        }}
                        placeholder="请选择月份"
                      />
                    </YStack>
                  </XStack>
                }
              >
                {historyError ? (
                  <Text fontSize={12} lineHeight={18} color="$red10">
                    {historyError}
                  </Text>
                ) : null}

                <XStack width="100%" flexWrap="wrap" gap={12}>
                  {historyStats.map((stat) => (
                    <MetricSlot key={stat.label} minW={140}>
                      <Statistic title={stat.label} value={stat.value} suffix={stat.unit} />
                    </MetricSlot>
                  ))}
                </XStack>

                {historyLoading ? (
                  <XStack width="100%" items="center" justify="center" py={60}>
                    <Spinner size="large" color="$color" />
                  </XStack>
                ) : historyChart.values.length === 0 ? (
                  <EmptyState text="暂无数据" compact />
                ) : (
                  <SimpleBarChart
                    data={historyChart.values}
                    categories={historyChart.categories}
                    height={260}
                    color={brandColor}
                  />
                )}
              </ChartCard>

              {/* 发电功率 */}
              <ChartCard
                title="发电功率"
                extra={
                  <YStack width={130}>
                    <DateField
                      mode="date"
                      size="sm"
                      value={powerDate}
                      onChange={(next) => {
                        // 参考页 allow-clear=false：清空时保留上一次的日期
                        if (next) setPowerDate(next)
                      }}
                      placeholder="请选择日期"
                    />
                  </YStack>
                }
              >
                <XStack width="100%" items="center" gap={12} flexWrap="wrap">
                  <Tabs
                    value={powerTab}
                    onValueChange={(next) =>
                      setPowerTab(next === 'inverter' ? 'inverter' : 'station')
                    }
                  >
                    <Tabs.List bg="transparent" borderWidth={0} rounded={0} p={0} gap={4}>
                      {POWER_TABS.map((tab) => {
                        const active = powerTab === tab.value
                        return (
                          <Tabs.Trigger
                            key={tab.value}
                            value={tab.value}
                            px={10}
                            py={5}
                            borderBottomWidth={2}
                            borderColor={(active ? brandColor : 'transparent') as never}
                            bg="transparent"
                            hoverStyle={{ bg: '$backgroundHover' }}
                          >
                            <Text
                              fontSize={14}
                              lineHeight={20}
                              fontWeight={active ? '600' : '500'}
                              color={(active ? '$color' : '$gray9') as never}
                            >
                              {tab.label}
                            </Text>
                          </Tabs.Trigger>
                        )
                      })}
                    </Tabs.List>
                  </Tabs>
                  {powerLoading ? <Spinner size="small" color="$gray9" /> : null}
                </XStack>

                {powerError ? (
                  <Text fontSize={12} lineHeight={18} color="$red10">
                    {powerError}
                  </Text>
                ) : null}

                {powerLoading ? (
                  <XStack width="100%" items="center" justify="center" py={70}>
                    <Spinner size="large" color="$color" />
                  </XStack>
                ) : powerChart.empty ? (
                  <EmptyState text="暂无数据" compact />
                ) : (
                  <SimpleAreaChart
                    height={300}
                    series={powerChart.series}
                    categories={powerChart.categories}
                  />
                )}
              </ChartCard>
            </>
          )}
        </YStack>
      </XStack>

      {/* 情况说明 */}
      <AppModal
        open={exceptionOpen}
        onClose={() => {
          if (!exceptionSaving) setExceptionOpen(false)
        }}
        title="情况说明"
        width={820}
        footer={
          <XStack gap={8} justify="flex-end">
            <AppButton
              variant="default"
              size="sm"
              disabled={exceptionSaving}
              onPress={() => setExceptionOpen(false)}
            >
              取消
            </AppButton>
            <AppButton
              variant="primary"
              size="sm"
              loading={exceptionSaving}
              onPress={() => void saveException()}
            >
              确定
            </AppButton>
          </XStack>
        }
      >
        {exceptionLoading ? (
          <XStack width="100%" items="center" justify="center" py={40}>
            <Spinner size="large" color="$color" />
          </XStack>
        ) : (
          <YStack width="100%" borderWidth={1} borderColor="$borderColor" rounded={6} overflow="hidden">
            <XStack width="100%" items="stretch" bg="$blue2">
              <YStack width={150} px={12} py={10} items="center" justify="center">
                <Text fontSize={14} lineHeight={20} fontWeight="600" color="$color">
                  问题类型
                </Text>
              </YStack>
              <XStack
                flex={1}
                minW={0}
                px={16}
                py={10}
                gap={4}
                items="center"
                borderLeftWidth={1}
                borderColor="$borderColor"
              >
                <Text fontSize={14} lineHeight={20} fontWeight="500" color="$color">
                  说明
                </Text>
                <AppButton variant="link" size="xs" onPress={clearExceptions}>
                  一键清除
                </AppButton>
              </XStack>
            </XStack>

            {exceptionTypes.map((type) => (
              <XStack
                key={type.code}
                width="100%"
                items="stretch"
                borderTopWidth={1}
                borderColor="$borderColor"
              >
                <YStack width={150} px={12} py={12} items="center" justify="center">
                  <Text fontSize={14} lineHeight={20} color="$color" numberOfLines={2}>
                    {type.desc}
                  </Text>
                </YStack>
                <YStack
                  flex={1}
                  minW={0}
                  px={16}
                  py={12}
                  borderLeftWidth={1}
                  borderColor="$borderColor"
                >
                  <AppTextArea
                    value={exceptionRemarks[type.code] ?? ''}
                    onChangeText={(text) =>
                      setExceptionRemarks((previous) => ({ ...previous, [type.code]: text }))
                    }
                    placeholder="请输入"
                    numberOfLines={3}
                    minH={70}
                  />
                </YStack>
              </XStack>
            ))}
          </YStack>
        )}
      </AppModal>

      {/* 清洗时间配置 */}
      <AppModal
        open={cleanOpen}
        onClose={() => setCleanOpen(false)}
        title="清洗时间配置"
        width={480}
        footer={
          <XStack gap={8} justify="flex-end">
            <AppButton variant="default" size="sm" onPress={() => setCleanOpen(false)}>
              取消
            </AppButton>
            <AppButton variant="primary" size="sm" onPress={() => void saveClean()}>
              确定
            </AppButton>
          </XStack>
        }
      >
        <XStack width="100%" items="center" gap={12}>
          <Text width={80} fontSize={14} lineHeight={20} color="$color">
            开始时间
          </Text>
          <YStack flex={1} minW={0}>
            <DateField
              mode="datetime"
              value={cleanValues.startTime}
              onChange={(next) =>
                setCleanValues((previous) => ({ ...previous, startTime: next }))
              }
              placeholder="请选择时间"
            />
          </YStack>
        </XStack>
        <XStack width="100%" items="center" gap={12}>
          <Text width={80} fontSize={14} lineHeight={20} color="$color">
            完成时间
          </Text>
          <YStack flex={1} minW={0}>
            <DateField
              mode="datetime"
              value={cleanValues.endTime}
              onChange={(next) =>
                setCleanValues((previous) => ({ ...previous, endTime: next }))
              }
              placeholder="请选择时间"
            />
          </YStack>
        </XStack>
      </AppModal>

      {/* 同步逆变器历史数据 */}
      <AppModal
        open={syncOpen}
        onClose={() => setSyncOpen(false)}
        title="同步逆变器历史数据"
        width={480}
        footer={
          <XStack gap={8} justify="flex-end">
            <AppButton variant="default" size="sm" onPress={() => setSyncOpen(false)}>
              取消
            </AppButton>
            <AppButton variant="primary" size="sm" onPress={() => void saveSyncHistory()}>
              确定
            </AppButton>
          </XStack>
        }
      >
        <XStack width="100%" items="center" gap={12}>
          <Text width={80} fontSize={14} lineHeight={20} color="$color">
            开始时间
          </Text>
          <YStack flex={1} minW={0}>
            <DateField
              mode="datetime"
              value={syncValues.startDate}
              onChange={(next) =>
                setSyncValues((previous) => ({ ...previous, startDate: next }))
              }
              placeholder="请选择时间"
            />
          </YStack>
        </XStack>
        <XStack width="100%" items="center" gap={12}>
          <Text width={80} fontSize={14} lineHeight={20} color="$color">
            完成时间
          </Text>
          <YStack flex={1} minW={0}>
            <DateField
              mode="datetime"
              value={syncValues.endDate}
              onChange={(next) =>
                setSyncValues((previous) => ({ ...previous, endDate: next }))
              }
              placeholder="请选择时间"
            />
          </YStack>
        </XStack>
      </AppModal>

      {/* 同步设备名称与SN号（参考页 Modal.confirm） */}
      <ConfirmModal
        open={syncSnOpen}
        title="提示"
        message={`确定同步【${stationName}】的设备名称与SN号吗？`}
        confirmText="确定"
        cancelText="取消"
        onConfirm={() => void confirmSyncSn()}
        onCancel={() => setSyncSnOpen(false)}
      />

      {/* 删除电站（参考页 Modal.confirm，danger） */}
      <ConfirmModal
        open={deleteOpen}
        title="提示"
        message={`确定删除电站「${stationName}」吗？删除后不可恢复。`}
        confirmText="删除"
        cancelText="取消"
        danger
        onConfirm={() => void confirmDelete()}
        onCancel={() => setDeleteOpen(false)}
      />
    </PageShell>
  )
}
