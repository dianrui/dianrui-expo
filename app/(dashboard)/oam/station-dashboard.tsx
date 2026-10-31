import { useCallback, useEffect, useMemo, useState } from 'react'
import { Pressable, ScrollView, useWindowDimensions } from 'react-native'
import { useRouter } from 'expo-router'
import { Text, XStack, YStack } from 'tamagui'

import { DataTable, type DataTableColumn } from '@/components/DataTable'
import { PageBreadcrumb } from '@/components/PageBreadcrumb'
import { SimpleAreaChart } from '@/components/charts/SimpleAreaChart'
import { AppInput } from '@/components/form/Input'
import { AppButton } from '@/components/ui/Button'
import { useTemplateConfig } from '@/context/TemplateConfigContext'
import {
  getDashboardCleanLogs,
  getDashboardDayStat,
  getDashboardEnergyFlow,
  getDashboardForecast,
  getDashboardHistory,
  getDashboardPowerCurve,
  getDashboardStationDetail,
  getDashboardStations,
  type DashboardCleanLog,
  type DashboardDayStat,
  type DashboardEnergyFlow,
  type DashboardForecastDay,
  type DashboardHistoryPoint,
  type DashboardPowerPoint,
  type DashboardStation,
  type DashboardStationDetail,
  type HistoryGranularity,
} from '@/lib/api/station-dashboard'

type TabKey = 'energy' | 'generation' | 'info'
type HistoryPeriod = HistoryGranularity

const TABS: Array<{ label: string; value: TabKey }> = [
  { label: '电站信息', value: 'info' },
  { label: '发电量', value: 'generation' },
  { label: '能量流', value: 'energy' },
]

const HISTORY_OPTIONS: Array<{ label: string; value: HistoryPeriod }> = [
  { label: '月', value: 'month' },
  { label: '年', value: 'year' },
  { label: '全部', value: 'all' },
]

const STATION_TYPE_LABELS: Record<string, string> = {
  Centralized: '集中式',
  Distributed: '分布式',
  Ground: '地面电站',
  Rooftop: '屋顶电站',
}

function pad2(value: number) {
  return String(value).padStart(2, '0')
}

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

function amount(value: number | undefined | null, digits = 2) {
  const parsed = Number(value)
  if (!Number.isFinite(parsed)) return '-'
  return parsed.toLocaleString('zh-CN', {
    maximumFractionDigits: digits,
    minimumFractionDigits: digits,
  })
}

function stationTypeLabel(value?: string) {
  if (!value) return ''
  return STATION_TYPE_LABELS[value] ?? value
}

function weatherText(value?: string) {
  return String(value ?? '')
    .replace(/[（(][^）)]*[）)]/g, '')
    .trim()
}

function forecastLabel(day: DashboardForecastDay, index: number) {
  if (index === 0) return '今天'
  if (index === 1) return '明天'
  return day.weekday || day.date.slice(5)
}

type CityNode = { city: string; key: string; stations: DashboardStation[] }
type ProvinceNode = { cities: CityNode[]; key: string; province: string }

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

function KpiCard({
  hint,
  label,
  unit,
  value,
}: {
  hint?: string
  label: string
  unit: string
  value: string
}) {
  return (
    <YStack
      flex={1}
      minW={150}
      rounded={12}
      borderWidth={1}
      borderColor="$borderColor"
      bg="$backgroundStrong"
      p={14}
      gap={5}
    >
      <Text fontSize={12} color="$gray10">
        {label}
      </Text>
      <XStack items="baseline" gap={4}>
        <Text fontSize={22} fontWeight="700" color="$color">
          {value}
        </Text>
        <Text fontSize={11} color="$gray9">
          {unit}
        </Text>
      </XStack>
      {hint ? (
        <Text fontSize={10} color="$gray9" numberOfLines={2}>
          {hint}
        </Text>
      ) : null}
    </YStack>
  )
}

function StatCard({ label, unit, value }: { label: string; unit: string; value: string }) {
  return (
    <YStack
      flex={1}
      minW={130}
      rounded={10}
      borderWidth={1}
      borderColor="$borderColor"
      bg="$background"
      p={12}
      gap={4}
    >
      <Text fontSize={11} color="$gray10">
        {label}
      </Text>
      <XStack items="baseline" gap={3}>
        <Text fontSize={18} fontWeight="600" color="$color">
          {value}
        </Text>
        <Text fontSize={10} color="$gray9">
          {unit}
        </Text>
      </XStack>
    </YStack>
  )
}

function Field({ label, value }: { label: string; value: string }) {
  return (
    <YStack minW={150} flex={1} gap={3}>
      <Text fontSize={11} color="$gray10">
        {label}
      </Text>
      <Text fontSize={13} color="$color" numberOfLines={2}>
        {value}
      </Text>
    </YStack>
  )
}

function Meta({ label, value }: { label: string; value: string }) {
  return (
    <XStack gap={4} items="baseline">
      <Text fontSize={11} color="$gray10">
        {label}
      </Text>
      <Text fontSize={12} color="$color" numberOfLines={1}>
        {value}
      </Text>
    </XStack>
  )
}

function ErrorNote({ message }: { message: string }) {
  return (
    <YStack rounded={8} borderWidth={1} borderColor="$red7" bg="$red2" px={10} py={7}>
      <Text fontSize={12} color="$red10">
        {message}
      </Text>
    </YStack>
  )
}

function EmptyNote({ text }: { text: string }) {
  return (
    <YStack items="center" py={18}>
      <Text fontSize={12} color="$gray10">
        {text}
      </Text>
    </YStack>
  )
}

function SectionTitle({ extra, title }: { extra?: string; title: string }) {
  return (
    <XStack justify="space-between" items="center" gap={10}>
      <Text fontSize={15} fontWeight="600" color="$color">
        {title}
      </Text>
      {extra ? (
        <Text fontSize={11} color="$gray10" numberOfLines={1}>
          {extra}
        </Text>
      ) : null}
    </XStack>
  )
}

function Segmented<T extends string>({
  onChange,
  options,
  value,
}: {
  onChange: (value: T) => void
  options: Array<{ label: string; value: T }>
  value: T
}) {
  return (
    <XStack gap={3} bg="$gray3" rounded={8} p={3}>
      {options.map((option) => {
        const active = option.value === value
        return (
          <Pressable key={option.value} onPress={() => onChange(option.value)}>
            <XStack
              px={12}
              py={5}
              rounded={6}
              bg={active ? '$backgroundStrong' : 'transparent'}
            >
              <Text
                fontSize={12}
                fontWeight={active ? '600' : '400'}
                color={active ? '$color' : '$gray10'}
              >
                {option.label}
              </Text>
            </XStack>
          </Pressable>
        )
      })}
    </XStack>
  )
}

function FlowNode({
  color,
  label,
  primary,
  secondary,
}: {
  color: string
  label: string
  primary: string
  secondary?: string
}) {
  return (
    <YStack items="center" gap={4} minW={110}>
      <YStack
        width={60}
        height={60}
        rounded={999}
        items="center"
        justify="center"
        bg={color as any}
      >
        <Text fontSize={12} fontWeight="700" color="#fff">
          {label.slice(0, 2)}
        </Text>
      </YStack>
      <Text fontSize={12} color="$color">
        {label}
      </Text>
      <Text fontSize={11} color="$gray10">
        {primary}
      </Text>
      {secondary ? (
        <Text fontSize={10} color="$gray9">
          {secondary}
        </Text>
      ) : null}
    </YStack>
  )
}

export default function OamStationDashboardPage() {
  const router = useRouter()
  const { width } = useWindowDimensions()
  const wide = width >= 1024
  const { brandColor } = useTemplateConfig()

  const [today] = useState(todayString)
  const [stations, setStations] = useState<DashboardStation[]>([])
  const [stationsLoading, setStationsLoading] = useState(true)
  const [loadError, setLoadError] = useState<null | string>(null)
  const [keyword, setKeyword] = useState('')
  const [expanded, setExpanded] = useState<Set<string>>(new Set())
  const [selectedUuid, setSelectedUuid] = useState('')
  const [tab, setTab] = useState<TabKey>('info')
  const [refreshKey, setRefreshKey] = useState(0)

  const [detail, setDetail] = useState<DashboardStationDetail | null>(null)
  const [detailError, setDetailError] = useState<null | string>(null)
  const [dayStat, setDayStat] = useState<DashboardDayStat | null>(null)
  const [dayError, setDayError] = useState<null | string>(null)
  const [energy, setEnergy] = useState<DashboardEnergyFlow | null>(null)
  const [energyError, setEnergyError] = useState<null | string>(null)
  const [forecast, setForecast] = useState<DashboardForecastDay[]>([])
  const [forecastError, setForecastError] = useState<null | string>(null)
  const [cleanLogs, setCleanLogs] = useState<DashboardCleanLog[]>([])
  const [cleanTotal, setCleanTotal] = useState(0)
  const [cleanError, setCleanError] = useState<null | string>(null)
  const [coreLoading, setCoreLoading] = useState(false)

  const [historyPeriod, setHistoryPeriod] = useState<HistoryPeriod>('month')
  const [historyMonthInput, setHistoryMonthInput] = useState(today.slice(0, 7))
  const [historyMonth, setHistoryMonth] = useState(today.slice(0, 7))
  const [historyNonce, setHistoryNonce] = useState(0)
  const [historyPoints, setHistoryPoints] = useState<DashboardHistoryPoint[]>([])
  const [historyLoading, setHistoryLoading] = useState(false)
  const [historyError, setHistoryError] = useState<null | string>(null)

  const [powerDate, setPowerDate] = useState(today)
  const [powerQuery, setPowerQuery] = useState(today)
  const [powerNonce, setPowerNonce] = useState(0)
  const [powerPoints, setPowerPoints] = useState<DashboardPowerPoint[]>([])
  const [powerLoading, setPowerLoading] = useState(false)
  const [powerError, setPowerError] = useState<null | string>(null)

  const loadStations = useCallback(async () => {
    setStationsLoading(true)
    setLoadError(null)
    try {
      const list = await getDashboardStations()
      setStations(list)
      setSelectedUuid((previous) => {
        if (previous && list.some((station) => station.uuid === previous)) return previous
        return list[0]?.uuid ?? ''
      })
      const first = list[0]
      if (first) {
        setExpanded((previous) => {
          const next = new Set(previous)
          next.add(`province:${first.province}`)
          next.add(`city:${first.province}/${first.city}`)
          return next
        })
      }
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

  useEffect(() => {
    if (!selected) {
      setDetail(null)
      setDayStat(null)
      setEnergy(null)
      setForecast([])
      setCleanLogs([])
      setCleanTotal(0)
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
    setCleanLogs([])
    setCleanTotal(0)
    setCleanError(null)

    const latitude = Number(selected.latitude)
    const longitude = Number(selected.longitude)
    const hasCoordinates =
      Number.isFinite(latitude) &&
      Number.isFinite(longitude) &&
      latitude !== 0 &&
      longitude !== 0
    const forecastRequest: Promise<DashboardForecastDay[]> = hasCoordinates
      ? getDashboardForecast({ day: 7, lat: latitude, lng: longitude })
      : Promise.resolve([])

    void Promise.allSettled([
      getDashboardStationDetail(selected.uuid),
      getDashboardDayStat({ date: today, uuid: selected.uuid }),
      getDashboardEnergyFlow(selected.uuid),
      getDashboardCleanLogs({ current: 1, pageSize: 5, uuid: selected.uuid }),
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
          setCleanLogs(cleanResult.value.rows)
          setCleanTotal(cleanResult.value.total)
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
  }, [refreshKey, selected, today])

  useEffect(() => {
    if (tab !== 'generation' || !selectedUuid) return
    if (!/^\d{4}-\d{2}$/.test(historyMonth)) {
      setHistoryPoints([])
      setHistoryLoading(false)
      setHistoryError('月份格式应为 YYYY-MM')
      return
    }

    let cancelled = false
    setHistoryLoading(true)
    setHistoryError(null)
    setHistoryPoints([])
    const dateTime = historyPeriod === 'month' ? historyMonth : historyMonth.slice(0, 4)

    getDashboardHistory({
      dateTime,
      granularity: historyPeriod,
      uuid: selectedUuid,
    })
      .then((points) => {
        if (!cancelled) setHistoryPoints(points)
      })
      .catch((error) => {
        if (cancelled) return
        setHistoryPoints([])
        setHistoryError(errorMessage(error))
      })
      .finally(() => {
        if (!cancelled) setHistoryLoading(false)
      })

    return () => {
      cancelled = true
    }
  }, [historyMonth, historyNonce, historyPeriod, selectedUuid, tab])

  useEffect(() => {
    if (tab !== 'energy' || !selectedUuid) return
    if (!/^\d{4}-\d{2}-\d{2}$/.test(powerQuery)) {
      setPowerPoints([])
      setPowerLoading(false)
      setPowerError('日期格式应为 YYYY-MM-DD')
      return
    }

    let cancelled = false
    setPowerLoading(true)
    setPowerError(null)
    setPowerPoints([])

    getDashboardPowerCurve({ date: powerQuery, uuid: selectedUuid })
      .then((points) => {
        if (!cancelled) setPowerPoints(points)
      })
      .catch((error) => {
        if (cancelled) return
        setPowerPoints([])
        setPowerError(errorMessage(error))
      })
      .finally(() => {
        if (!cancelled) setPowerLoading(false)
      })

    return () => {
      cancelled = true
    }
  }, [powerNonce, powerQuery, selectedUuid, tab])

  const toggle = (key: string) => {
    setExpanded((previous) => {
      const next = new Set(previous)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })
  }

  const selectStation = (station: DashboardStation) => {
    setSelectedUuid(station.uuid)
    setExpanded((previous) => {
      const next = new Set(previous)
      next.add(`province:${station.province}`)
      next.add(`city:${station.province}/${station.city}`)
      return next
    })
  }

  const applyHistory = () => {
    setHistoryMonth(historyMonthInput.trim())
    setHistoryNonce((value) => value + 1)
  }

  const applyPower = () => {
    setPowerQuery(powerDate.trim())
    setPowerNonce((value) => value + 1)
  }

  const provinceCount = tree.length
  const stationName = detail?.name ?? selected?.name ?? ''
  const installCapacity = Number(detail?.installcapacity ?? selected?.installcapacity ?? 0)
  const region = [selected?.province, selected?.city, selected?.district]
    .filter((part) => Boolean(part))
    .join(' / ')
  const stationType = stationTypeLabel(
    detail?.powerStationCategoryName ?? selected?.powerstationtype
  )
  const address = detail?.address ?? selected?.address ?? ''
  const chargeperson = detail?.chargeperson ?? selected?.chargeperson ?? ''
  const phone = detail?.phone ?? selected?.phone ?? ''
  const longitude =
    detail?.longitude ?? (selected?.longitude !== undefined ? String(selected.longitude) : '')
  const latitude =
    detail?.latitude ?? (selected?.latitude !== undefined ? String(selected.latitude) : '')

  const powerPercent =
    energy && energy.installCapacity > 0
      ? ((energy.p / energy.installCapacity) * 100).toFixed(2)
      : '—'

  const historyChartRows = useMemo(
    () =>
      historyPoints.map((point) => {
        const raw = point.date
        if (historyPeriod === 'month') {
          return {
            ...point,
            label: raw.includes('-') ? raw.slice(-2) : raw.padStart(2, '0'),
          }
        }
        if (historyPeriod === 'year') {
          const month = raw.includes('-') ? raw.slice(-2) : raw.padStart(2, '0')
          return { ...point, label: `${Number(month)}月` }
        }
        return { ...point, label: raw }
      }),
    [historyPeriod, historyPoints]
  )

  const periodLabel =
    historyPeriod === 'month' ? '本月' : historyPeriod === 'year' ? '本年' : '累计'

  const generationStats = useMemo(() => {
    if (historyPoints.length === 0) return []
    const total = historyPoints.reduce(
      (sum, point) => sum + Number(point.powerGeneration ?? 0),
      0
    )
    const coal = (total * 0.4) / 1000
    const co2 = (total * 0.475) / 1000
    return [
      { label: `${periodLabel}发电量`, unit: 'MWh', value: amount(total / 1000) },
      {
        label: `${periodLabel}有效利用时长`,
        unit: 'h',
        value: installCapacity > 0 ? amount(total / installCapacity) : '—',
      },
      { label: `${periodLabel}节约标准煤`, unit: 't', value: amount(coal) },
      { label: `${periodLabel}二氧化碳排量`, unit: 't', value: amount(co2) },
      {
        label: `${periodLabel}等效种植树`,
        unit: '棵',
        value: String(Math.round(co2 * 1.36)),
      },
    ]
  }, [historyPoints, installCapacity, periodLabel])

  const powerChart = useMemo(() => {
    if (powerPoints.length === 0) {
      return { actual: [] as number[], categories: [] as string[], theoretical: [] as number[] }
    }
    const step = Math.max(1, Math.ceil(powerPoints.length / 24))
    const sampled = powerPoints.filter((_, index) => index % step === 0)
    return {
      categories: sampled.map((point) =>
        point.time.length >= 16 ? point.time.slice(11, 16) : point.time
      ),
      actual: sampled.map((point) => point.actualPower),
      theoretical: sampled.map((point) => point.theoreticalPower),
    }
  }, [powerPoints])

  const powerSeries = useMemo(() => {
    const series = [
      { name: '实际功率 (kW)', color: brandColor, data: powerChart.actual },
    ]
    if (powerChart.theoretical.some((value) => value > 0)) {
      series.push({ name: '理论功率 (kW)', color: '#f79009', data: powerChart.theoretical })
    }
    return series
  }, [brandColor, powerChart])

  const cleanColumns: DataTableColumn<DashboardCleanLog>[] = [
    {
      key: 'startTime',
      title: '开始时间',
      width: 180,
      render: (row) => (
        <Text fontSize={12} color="$color" numberOfLines={1}>
          {display(row.startTime)}
        </Text>
      ),
    },
    {
      key: 'endTime',
      title: '完成时间',
      width: 180,
      render: (row) => (
        <Text fontSize={12} color="$color" numberOfLines={1}>
          {display(row.endTime)}
        </Text>
      ),
    },
    {
      key: 'workOrderId',
      title: '工单号',
      width: 180,
      render: (row) => (
        <Text fontSize={12} color="$gray10" numberOfLines={1}>
          {display(row.workOrderId)}
        </Text>
      ),
    },
  ]

  return (
    <YStack gap={20} width="100%">
      <PageBreadcrumb pageTitle="电站看板"  hideTitle />

      <XStack justify="space-between" items="flex-end" gap={12} flexWrap="wrap">
        <YStack gap={4}>
          <Text fontSize={24} fontWeight="700" color="$color" letterSpacing={-0.4}>
            电站看板
          </Text>
          <Text fontSize={13} color="$gray10">
            共 {stations.length} 座电站 · {provinceCount} 个省级区域 · 按省/市浏览
          </Text>
        </YStack>
        <XStack gap={8}>
          <AppButton size="sm" variant="outline" onPress={() => void loadStations()}>
            刷新电站
          </AppButton>
          <AppButton
            size="sm"
            variant="outline"
            disabled={!selected || coreLoading}
            onPress={() => setRefreshKey((value) => value + 1)}
          >
            刷新详情
          </AppButton>
        </XStack>
      </XStack>

      {loadError ? (
        <YStack rounded={10} borderWidth={1} borderColor="$red7" bg="$red2" px={14} py={10} gap={8}>
          <Text fontSize={13} color="$red10">
            {loadError}
          </Text>
          <XStack>
            <AppButton size="sm" variant="outline" onPress={() => void loadStations()}>
              重试
            </AppButton>
          </XStack>
        </YStack>
      ) : null}

      <XStack flexDirection={wide ? 'row' : 'column'} items="flex-start" gap={16} width="100%">
        <YStack
          width={wide ? 300 : '100%'}
          rounded={14}
          borderWidth={1}
          borderColor="$borderColor"
          bg="$backgroundStrong"
          p={12}
          gap={8}
        >
          <XStack justify="space-between" items="center" gap={8}>
            <Text fontSize={14} fontWeight="600" color="$color">
              选择电站
            </Text>
            <Text fontSize={11} color="$gray10">
              {stations.length} 座
            </Text>
          </XStack>

          <AppInput
            value={keyword}
            onChangeText={setKeyword}
            placeholder="搜索电站 / 负责人"
          />

          {stationsLoading ? (
            <Text fontSize={12} color="$gray10" p={6}>
              电站加载中…
            </Text>
          ) : filteredTree.length === 0 ? (
            <Text fontSize={12} color="$gray10" p={6}>
              {searching ? '没有匹配的电站' : '暂无电站数据'}
            </Text>
          ) : (
            <ScrollView style={{ maxHeight: wide ? 620 : 300 }}>
              {filteredTree.map((province) => {
                const provinceOpen = searching || expanded.has(province.key)
                return (
                  <YStack key={province.key}>
                    <Pressable onPress={() => toggle(province.key)}>
                      <XStack px={6} py={7} gap={6} items="center">
                        <Text fontSize={10} color="$gray9" width={10}>
                          {provinceOpen ? '▾' : '▸'}
                        </Text>
                        <Text fontSize={13} fontWeight="600" color="$color" numberOfLines={1}>
                          {province.province}
                        </Text>
                        <Text fontSize={10} color="$gray9">
                          {province.cities.reduce((sum, city) => sum + city.stations.length, 0)}
                        </Text>
                      </XStack>
                    </Pressable>

                    {provinceOpen
                      ? province.cities.map((city) => {
                          const cityOpen = searching || expanded.has(city.key)
                          return (
                            <YStack key={city.key}>
                              <Pressable onPress={() => toggle(city.key)}>
                                <XStack pl={22} pr={6} py={6} gap={6} items="center">
                                  <Text fontSize={10} color="$gray9" width={10}>
                                    {cityOpen ? '▾' : '▸'}
                                  </Text>
                                  <Text fontSize={12} color="$gray11" numberOfLines={1}>
                                    {city.city}
                                  </Text>
                                  <Text fontSize={10} color="$gray9">
                                    {city.stations.length}
                                  </Text>
                                </XStack>
                              </Pressable>

                              {cityOpen
                                ? city.stations.map((station) => {
                                    const active = station.uuid === selectedUuid
                                    return (
                                      <Pressable
                                        key={station.uuid}
                                        onPress={() => selectStation(station)}
                                      >
                                        <XStack
                                          pl={40}
                                          pr={8}
                                          py={6}
                                          rounded={6}
                                          bg={active ? '$blue3' : 'transparent'}
                                          gap={6}
                                        >
                                          <Text
                                            flex={1}
                                            fontSize={12}
                                            color="$color"
                                            fontWeight={active ? '600' : '400'}
                                            numberOfLines={1}
                                          >
                                            {station.name}
                                          </Text>
                                          <Text fontSize={10} color="$gray9">
                                            {amount(station.installcapacity, 0)}
                                          </Text>
                                        </XStack>
                                      </Pressable>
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
            </ScrollView>
          )}
        </YStack>

        <YStack flex={1} minW={0} width="100%" gap={16}>
          {!selected ? (
            <YStack
              rounded={14}
              borderWidth={1}
              borderColor="$borderColor"
              bg="$backgroundStrong"
              p={28}
              items="center"
            >
              <Text fontSize={14} color="$gray10">
                {stationsLoading ? '加载中…' : '请选择左侧电站'}
              </Text>
            </YStack>
          ) : (
            <>
              <YStack
                rounded={14}
                borderWidth={1}
                borderColor="$borderColor"
                bg="$backgroundStrong"
                p={18}
                gap={12}
              >
                <XStack justify="space-between" items="flex-start" gap={12} flexWrap="wrap">
                  <YStack gap={4} flex={1} minW={220}>
                    <XStack items="center" gap={8} flexWrap="wrap">
                      <Text fontSize={20} fontWeight="700" color="$color" numberOfLines={2}>
                        {stationName}
                      </Text>
                      {stationType ? (
                        <YStack px={8} py={2} rounded={999} bg="$blue3">
                          <Text fontSize={11} color="$blue10">
                            {stationType}
                          </Text>
                        </YStack>
                      ) : null}
                      {coreLoading ? (
                        <Text fontSize={11} color="$gray10">
                          详情加载中…
                        </Text>
                      ) : null}
                    </XStack>
                    <Text fontSize={12} color="$gray10">
                      {region || '-'}
                    </Text>
                  </YStack>

                  <XStack gap={8} flexWrap="wrap">
                    <AppButton
                      size="sm"
                      variant="outline"
                      onPress={() => router.push('/oam/device' as any)}
                    >
                      设备列表
                    </AppButton>
                    <AppButton
                      size="sm"
                      variant="outline"
                      onPress={() => router.push('/oam/realtime' as any)}
                    >
                      实时监测
                    </AppButton>
                    <AppButton
                      size="sm"
                      variant="outline"
                      onPress={() => router.push('/analysis/cleaning' as any)}
                    >
                      清洗分析
                    </AppButton>
                    <AppButton
                      size="sm"
                      onPress={() =>
                        router.push(
                          `/oam/station-edit?id=${detail?.id ?? selected.id}` as any
                        )
                      }
                    >
                      编辑电站
                    </AppButton>
                  </XStack>
                </XStack>

                <XStack flexWrap="wrap" gap={14}>
                  <Meta label="装机容量" value={`${amount(installCapacity)} kWp`} />
                  <Meta label="负责人" value={display(chargeperson)} />
                  <Meta label="电话" value={display(phone)} />
                  <Meta label="电站编号" value={display(detail?.innerSiteId ?? selected.siteno)} />
                </XStack>

                <Text fontSize={12} color="$gray11" numberOfLines={3}>
                  电站地址：{display(address)}
                </Text>

                {detailError ? <ErrorNote message={`电站详情加载失败：${detailError}`} /> : null}
              </YStack>

              <XStack flexWrap="wrap" gap={10} width="100%">
                <KpiCard
                  label="当日发电量"
                  unit="kWh"
                  value={
                    dayStat
                      ? amount(dayStat.actualElectricityGeneration)
                      : coreLoading
                        ? '…'
                        : '—'
                  }
                  hint={dayError ? '当日指标加载失败' : dayStat ? undefined : '当日暂无统计数据'}
                />
                <KpiCard
                  label="等效利用小时"
                  unit="h"
                  value={
                    dayStat
                      ? amount(dayStat.effectiveHourUtilization)
                      : coreLoading
                        ? '…'
                        : '—'
                  }
                  hint={dayError ? '当日指标加载失败' : undefined}
                />
                <KpiCard
                  label="理论发电量"
                  unit="kWh"
                  value={
                    dayStat
                      ? amount(dayStat.theoreticalPowerGeneration)
                      : coreLoading
                        ? '…'
                        : '—'
                  }
                  hint={dayError ? '当日指标加载失败' : undefined}
                />
                <KpiCard
                  label="峰值日照"
                  unit="h"
                  value={dayStat ? amount(dayStat.solarIrradiance) : coreLoading ? '…' : '—'}
                  hint={dayError ? '当日指标加载失败' : undefined}
                />
                <KpiCard
                  label="当日 PR"
                  unit="%"
                  value={dayStat ? amount(dayStat.pr) : coreLoading ? '…' : '—'}
                  hint={dayError ? '当日指标加载失败' : undefined}
                />
              </XStack>

              <XStack gap={6} flexWrap="wrap" items="center">
                <Segmented options={TABS} value={tab} onChange={setTab} />
                <Text fontSize={11} color="$gray10">
                  {tab === 'info'
                    ? '电站档案、天气预报与清洗记录'
                    : tab === 'generation'
                      ? '按日 / 月 / 年查看发电量与减排折算'
                      : '实时功率流向与当日功率曲线'}
                </Text>
              </XStack>

              {tab === 'info' ? (
                <>
                  <YStack
                    rounded={14}
                    borderWidth={1}
                    borderColor="$borderColor"
                    bg="$backgroundStrong"
                    p={18}
                    gap={14}
                  >
                    <SectionTitle title="电站信息" extra={selected.uuid} />
                    <XStack flexWrap="wrap" gap={14}>
                      <Field label="区域" value={display(selected.provincecitydistrict, region)} />
                      <Field label="装机容量" value={`${amount(installCapacity)} kWp`} />
                      <Field label="电站类型" value={stationType || '-'} />
                      <Field
                        label="电站分类"
                        value={display(
                          detail?.powerStationCategoryName ?? selected.powerStationCategoryName
                        )}
                      />
                      <Field
                        label="并网电压"
                        value={display(
                          detail?.gridsupplypointvoltage ?? selected.gridsupplypointvoltage
                        )}
                      />
                      <Field label="建站日期" value={display(selected.builddate)} />
                      <Field label="负责人" value={display(chargeperson)} />
                      <Field label="联系电话" value={display(phone)} />
                      <Field label="经度" value={display(longitude)} />
                      <Field label="纬度" value={display(latitude)} />
                      <Field label="电站编号" value={display(selected.siteno)} />
                      <Field label="内部编号" value={display(detail?.innerSiteId)} />
                    </XStack>
                    <YStack gap={3}>
                      <Text fontSize={11} color="$gray10">
                        电站地址
                      </Text>
                      <Text fontSize={13} color="$color">
                        {display(address)}
                      </Text>
                    </YStack>
                  </YStack>

                  <YStack
                    rounded={14}
                    borderWidth={1}
                    borderColor="$borderColor"
                    bg="$backgroundStrong"
                    p={18}
                    gap={12}
                  >
                    <SectionTitle title="天气预报" extra={forecast[0]?.city ?? ''} />
                    {forecastError ? (
                      <ErrorNote message={`天气预报加载失败：${forecastError}`} />
                    ) : forecast.length === 0 ? (
                      <EmptyNote
                        text={coreLoading ? '天气预报加载中…' : '暂无天气预报数据（电站缺少经纬度或接口未返回）'}
                      />
                    ) : (
                      <XStack flexWrap="wrap" gap={10}>
                        {forecast.slice(0, 5).map((day, index) => (
                          <YStack
                            key={day.date}
                            flex={1}
                            minW={96}
                            rounded={10}
                            borderWidth={1}
                            borderColor="$borderColor"
                            p={10}
                            gap={4}
                            items="center"
                          >
                            <Text fontSize={12} fontWeight="600" color="$color">
                              {forecastLabel(day, index)}
                            </Text>
                            <Text fontSize={12} color="$gray11" numberOfLines={1}>
                              {weatherText(day.weather) || '—'}
                            </Text>
                            <Text fontSize={10} color="$gray10">
                              {day.low}°C ~ {day.high}°C
                            </Text>
                          </YStack>
                        ))}
                      </XStack>
                    )}
                  </YStack>

                  <YStack
                    rounded={14}
                    borderWidth={1}
                    borderColor="$borderColor"
                    bg="$backgroundStrong"
                    p={18}
                    gap={12}
                  >
                    <SectionTitle title="清洗记录" extra={`共 ${cleanTotal} 条`} />
                    {cleanError ? (
                      <ErrorNote message={`清洗记录加载失败：${cleanError}`} />
                    ) : cleanLogs.length === 0 ? (
                      <EmptyNote text={coreLoading ? '清洗记录加载中…' : '暂无清洗记录'} />
                    ) : (
                      <DataTable columns={cleanColumns} rows={cleanLogs} />
                    )}
                    <Text fontSize={10} color="$gray9">
                      清洗时间编辑、同步逆变器历史数据等写操作暂未迁移。
                    </Text>
                  </YStack>
                </>
              ) : null}

              {tab === 'generation' ? (
                <YStack
                  rounded={14}
                  borderWidth={1}
                  borderColor="$borderColor"
                  bg="$backgroundStrong"
                  p={18}
                  gap={14}
                >
                  <XStack justify="space-between" items="center" gap={10} flexWrap="wrap">
                    <SectionTitle title="发电历史" />
                    <XStack gap={8} flexWrap="wrap" items="flex-end">
                      <Segmented
                        options={HISTORY_OPTIONS}
                        value={historyPeriod}
                        onChange={setHistoryPeriod}
                      />
                      <YStack width={120}>
                        <AppInput
                          value={historyMonthInput}
                          onChangeText={setHistoryMonthInput}
                          placeholder={historyPeriod === 'month' ? 'YYYY-MM' : 'YYYY'}
                        />
                      </YStack>
                      <AppButton size="sm" onPress={applyHistory}>
                        查询
                      </AppButton>
                    </XStack>
                  </XStack>

                  {historyError ? <ErrorNote message={historyError} /> : null}

                  {historyPoints.length > 0 ? (
                    <XStack flexWrap="wrap" gap={10}>
                      {generationStats.map((stat) => (
                        <StatCard
                          key={stat.label}
                          label={stat.label}
                          unit={stat.unit}
                          value={stat.value}
                        />
                      ))}
                    </XStack>
                  ) : null}

                  {historyLoading ? (
                    <Text fontSize={12} color="$gray10">
                      发电数据加载中…
                    </Text>
                  ) : historyChartRows.length === 0 ? (
                    <EmptyNote text={historyError ? '发电数据加载失败' : '该周期暂无发电数据'} />
                  ) : (
                    <SimpleAreaChart
                      height={280}
                      series={[
                        {
                          name: '发电量 (kWh)',
                          color: brandColor,
                          data: historyChartRows.map((row) => row.powerGeneration),
                        },
                      ]}
                      categories={historyChartRows.map((row) => row.label)}
                    />
                  )}
                  <Text fontSize={10} color="$gray9">
                    减排折算按发电量 × 0.4（标准煤）与 × 0.475（二氧化碳）估算，与源站一致。
                  </Text>
                </YStack>
              ) : null}

              {tab === 'energy' ? (
                <>
                  <YStack
                    rounded={14}
                    borderWidth={1}
                    borderColor="$borderColor"
                    bg="$backgroundStrong"
                    p={18}
                    gap={14}
                  >
                    <SectionTitle title="能量流动图" extra={`实时功率比 ${powerPercent}%`} />
                    {energyError ? (
                      <ErrorNote message={`能量流加载失败：${energyError}`} />
                    ) : coreLoading ? (
                      <Text fontSize={12} color="$gray10">
                        能量流加载中…
                      </Text>
                    ) : energy ? (
                      <XStack flexWrap="wrap" gap={16} justify="space-around" width="100%">
                        <FlowNode
                          color="#1677ff"
                          label="光伏板组件"
                          primary={`直流 ${amount(energy.p)} kW`}
                          secondary={`装机 ${amount(energy.installCapacity)} kWp`}
                        />
                        <FlowNode
                          color="#52c41a"
                          label="逆变器"
                          primary={`交流 ${amount(energy.pdc)} kW`}
                          secondary="直流转交流"
                        />
                        <FlowNode
                          color="#69b1ff"
                          label="电网"
                          primary="并网送电"
                          secondary="暂无计量数据"
                        />
                        <FlowNode
                          color="#ff7875"
                          label="用电"
                          primary="站内负载"
                          secondary="暂无计量数据"
                        />
                      </XStack>
                    ) : (
                      <EmptyNote text="该电站暂无能量流数据" />
                    )}
                  </YStack>

                  <YStack
                    rounded={14}
                    borderWidth={1}
                    borderColor="$borderColor"
                    bg="$backgroundStrong"
                    p={18}
                    gap={14}
                  >
                    <XStack justify="space-between" items="center" gap={10} flexWrap="wrap">
                      <SectionTitle title="发电功率" />
                      <XStack gap={8} items="flex-end">
                        <YStack width={140}>
                          <AppInput
                            value={powerDate}
                            onChangeText={setPowerDate}
                            placeholder="YYYY-MM-DD"
                          />
                        </YStack>
                        <AppButton size="sm" onPress={applyPower}>
                          查询
                        </AppButton>
                      </XStack>
                    </XStack>

                    {powerError ? <ErrorNote message={powerError} /> : null}

                    {powerLoading ? (
                      <Text fontSize={12} color="$gray10">
                        功率曲线加载中…
                      </Text>
                    ) : powerChart.categories.length === 0 ? (
                      <EmptyNote text={powerError ? '功率曲线加载失败' : '该日期暂无功率数据'} />
                    ) : (
                      <SimpleAreaChart
                        height={280}
                        series={powerSeries}
                        categories={powerChart.categories}
                      />
                    )}
                    <Text fontSize={10} color="$gray9">
                      曲线为 15 分钟粒度采样（图上按小时抽稀展示），单位 kW。
                    </Text>
                  </YStack>
                </>
              ) : null}
            </>
          )}
        </YStack>
      </XStack>
    </YStack>
  )
}
