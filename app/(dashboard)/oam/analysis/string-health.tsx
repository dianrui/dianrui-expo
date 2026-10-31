import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { Modal, Pressable, ScrollView, useWindowDimensions } from 'react-native'
import { Text, XStack, YStack } from 'tamagui'

import { DataTable, type DataTableColumn } from '@/components/DataTable'
import { PageBreadcrumb } from '@/components/PageBreadcrumb'
import { TablePager } from '@/components/TablePager'
import { AppInput } from '@/components/form/Input'
import { AppTextArea } from '@/components/form/TextArea'
import { AppButton } from '@/components/ui/Button'
import { getStationPage, type StationRow } from '@/lib/api/station'
import {
  getStringHealthBatchList,
  getStringHealthPage,
  type StringHealthBatch,
  type StringHealthLevelValue,
  type StringHealthOverview,
  type StringHealthRow,
} from '@/lib/api/string-health'

const PAGE_SIZE = 10
/** 后端要求 stringHealthLevelList 必传；不筛选时传全部等级 */
const ALL_LEVEL_VALUE_LIST = '4,3,2,1,0'

const LEVELS = ['优', '良', '中', '可', '差'] as const
type HealthLevel = (typeof LEVELS)[number]

/** 健康等级 -> 后端 stringHealthLevel 数值 */
const LEVEL_VALUE: Record<HealthLevel, StringHealthLevelValue> = {
  优: 4,
  良: 3,
  中: 2,
  可: 1,
  差: 0,
}

/** 后端 stringHealthLevel 是数值：4 优 / 3 良 / 2 中 / 1 可 / 0 差 */
const LEVEL_BY_VALUE: Record<number, HealthLevel> = {
  0: '差',
  1: '可',
  2: '中',
  3: '良',
  4: '优',
}

/** 兼容后端下发的 stringHealthLevelDesc（优秀/良好/中等/一般/较差） */
const LEVEL_BY_DESC: Record<string, HealthLevel> = {
  一般: '可',
  中等: '中',
  优秀: '优',
  良好: '良',
  优: '优',
  良: '良',
  中: '中',
  可: '可',
  差: '差',
  较差: '差',
}

const LEVEL_STYLES: Record<HealthLevel, { bg: string; fg: string }> = {
  优: { bg: '$green3', fg: '$green10' },
  良: { bg: '$blue3', fg: '$blue10' },
  中: { bg: '$yellow3', fg: '$yellow10' },
  可: { bg: '$orange3', fg: '$orange10' },
  差: { bg: '$red3', fg: '$red10' },
}

type SummaryTone = 'total' | HealthLevel

const SUMMARY_STYLES: Record<
  SummaryTone,
  { badge: string; badgeText: string; bg: string; border: string }
> = {
  total: { badge: '$blue9', badgeText: '#fff', bg: '$blue2', border: '$blue7' },
  优: { badge: '$green9', badgeText: '#fff', bg: '$green2', border: '$green7' },
  良: { badge: '$blue9', badgeText: '#fff', bg: '$blue2', border: '$blue7' },
  中: { badge: '$yellow9', badgeText: '#7c4a03', bg: '$yellow2', border: '$yellow7' },
  可: { badge: '$orange9', badgeText: '#fff', bg: '$orange2', border: '$orange7' },
  差: { badge: '$red9', badgeText: '#fff', bg: '$red2', border: '$red7' },
}

type CityGroup = { city: string; key: string; stations: StationRow[] }
type ProvinceGroup = { cities: CityGroup[]; count: number; province: string }

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : '请求失败，请稍后重试'
}

function display(value: unknown, fallback = '-') {
  if (value === null || value === undefined || value === '') return fallback
  return String(value)
}

function asNumber(value: unknown) {
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : 0
}

function formatNumber(value: unknown) {
  if (value === null || value === undefined || value === '') return '-'
  const parsed = Number(value)
  if (!Number.isFinite(parsed)) return '-'
  return String(parseFloat(parsed.toFixed(2)))
}

function formatCapacity(value: unknown) {
  return asNumber(value).toFixed(2)
}

function rowKey(row: StringHealthRow) {
  return row.id
    ? String(row.id)
    : `${row.siteUuid ?? ''}-${row.devName}-${row.pvIndex}`
}

/** 后端健康等级是数值，兼容中文 / 描述文案与分数兜底 */
function levelOf(row: StringHealthRow): HealthLevel {
  const raw: unknown = row.stringHealthLevel
  const numeric =
    typeof raw === 'number'
      ? raw
      : typeof raw === 'string' && raw.trim() !== ''
        ? Number(raw)
        : Number.NaN
  if (!Number.isNaN(numeric)) {
    const mapped = LEVEL_BY_VALUE[numeric]
    if (mapped) return mapped
  }
  const desc = String(row.stringHealthLevelDesc ?? '').trim()
  const mappedDesc = LEVEL_BY_DESC[desc]
  if (mappedDesc) return mappedDesc
  const score = Number(row.stringHealthScore ?? 0)
  if (score >= 90) return '优'
  if (score >= 75) return '良'
  if (score >= 65) return '中'
  if (score > 0) return '可'
  return '差'
}

/** 与电站列表一致：所在地区取自 provincecitydistrict（省-市-区） */
function regionOf(station: StationRow) {
  const [provincePart, cityPart] = String(station.provincecitydistrict ?? '').split('-')
  const province = (provincePart ?? '').trim() || '其他'
  const city = (cityPart ?? '').trim() || '其他'
  return { city, cityKey: `${province}/${city}`, province }
}

function LevelTag({ level }: { level: HealthLevel }) {
  const style = LEVEL_STYLES[level]
  return (
    <YStack px={8} py={2} rounded={999} bg={style.bg as any} self="flex-start">
      <Text fontSize={11} color={style.fg as any}>
        {level}
      </Text>
    </YStack>
  )
}

function HealthScore({ score, bad }: { score: unknown; bad: boolean }) {
  const parsed = asNumber(score)
  const percent = Math.max(0, Math.min(100, parsed))
  return (
    <XStack gap={8} items="center" minW={130} width="100%">
      <YStack
        flex={1}
        height={10}
        rounded={5}
        overflow="hidden"
        bg={(bad ? '$red2' : '$gray3') as any}
        borderWidth={bad ? 1 : 0}
        borderColor="$red7"
      >
        <YStack
          height="100%"
          width={`${percent}%` as any}
          rounded={5}
          bg={(bad ? '$red7' : '$green9') as any}
        />
      </YStack>
      <Text fontSize={12} color="$color">
        {formatNumber(parsed)} 分
      </Text>
    </XStack>
  )
}

function SummaryCard({
  capacity,
  count,
  label,
  tone,
}: {
  capacity: string
  count: number
  label: string
  tone: SummaryTone
}) {
  const style = SUMMARY_STYLES[tone]
  return (
    <YStack
      flex={1}
      minW={150}
      rounded={12}
      borderWidth={1}
      borderColor={style.border as any}
      bg={style.bg as any}
      p={14}
      gap={6}
    >
      <XStack justify="space-between" items="center" gap={6}>
        <Text flex={1} minW={0} fontSize={12} color="$gray11" numberOfLines={1}>
          {label}
        </Text>
        <YStack
          width={18}
          height={18}
          rounded={999}
          bg={style.badge as any}
          items="center"
          justify="center"
        >
          <Text fontSize={10} fontWeight="700" color={style.badgeText as any}>
            {tone === 'total' ? '总' : tone}
          </Text>
        </YStack>
      </XStack>
      <XStack items="baseline" gap={3}>
        <Text fontSize={24} fontWeight="700" color="$color" lineHeight={26}>
          {count}
        </Text>
        <Text fontSize={12} color="$gray10">
          个
        </Text>
      </XStack>
      <Text fontSize={12} color="$gray10" numberOfLines={1}>
        {capacity} kWp
      </Text>
    </YStack>
  )
}

function Chip({
  active,
  label,
  onPress,
}: {
  active: boolean
  label: string
  onPress: () => void
}) {
  return (
    <Pressable onPress={onPress}>
      <YStack
        px={12}
        py={7}
        rounded={8}
        borderWidth={1}
        borderColor={(active ? '$blue9' : '$borderColor') as any}
        bg={(active ? '$blue3' : '$background') as any}
        hoverStyle={{ bg: '$backgroundHover' }}
      >
        <Text
          fontSize={12}
          fontWeight={active ? '600' : '400'}
          color={(active ? '$blue10' : '$color') as any}
        >
          {label}
        </Text>
      </YStack>
    </Pressable>
  )
}

function SelectBox({
  checked,
  onPress,
}: {
  checked: boolean
  onPress: () => void
}) {
  return (
    <Pressable onPress={onPress} hitSlop={8}>
      <XStack
        width={20}
        height={20}
        rounded={4}
        borderWidth={1}
        borderColor={(checked ? '$blue9' : '$borderColor') as any}
        bg={(checked ? '$blue9' : 'transparent') as any}
        items="center"
        justify="center"
      >
        {checked ? (
          <Text fontSize={12} fontWeight="700" color="#fff" lineHeight={16}>
            ✓
          </Text>
        ) : null}
      </XStack>
    </Pressable>
  )
}

function Field({ children, label }: { children: ReactNode; label: string }) {
  return (
    <YStack gap={6}>
      <Text fontSize={13} color="$gray10">
        {label}
      </Text>
      {children}
    </YStack>
  )
}

export default function StringHealthPage() {
  const { width } = useWindowDimensions()
  const wide = width >= 1024

  /* -------------------------------- 电站 -------------------------------- */

  const [stations, setStations] = useState<StationRow[]>([])
  const [stationsLoading, setStationsLoading] = useState(true)
  const [stationError, setStationError] = useState<null | string>(null)
  const [stationKeyword, setStationKeyword] = useState('')
  const [expandedProvinces, setExpandedProvinces] = useState<Set<string>>(() => new Set())
  const [expandedCities, setExpandedCities] = useState<Set<string>>(() => new Set())
  const [stationUuid, setStationUuid] = useState('')

  /* -------------------------------- 批次 / 筛选 -------------------------------- */

  const [batches, setBatches] = useState<StringHealthBatch[]>([])
  const [batchesLoading, setBatchesLoading] = useState(true)
  const [batchError, setBatchError] = useState<null | string>(null)
  const [batchId, setBatchId] = useState('')

  const [levels, setLevels] = useState<HealthLevel[]>([])
  const [appliedLevels, setAppliedLevels] = useState<HealthLevel[]>([])

  /* -------------------------------- 明细 -------------------------------- */

  const [rows, setRows] = useState<StringHealthRow[]>([])
  const [summary, setSummary] = useState<StringHealthOverview | null>(null)
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<null | string>(null)
  const [notice, setNotice] = useState<null | string>(null)
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set())

  /* -------------------------------- 派单弹窗 -------------------------------- */

  const [dispatchOpen, setDispatchOpen] = useState(false)
  const [dispatchTitle, setDispatchTitle] = useState('异常组串处理工单')
  const [dispatchOwner, setDispatchOwner] = useState('')
  const [dispatchReceiver, setDispatchReceiver] = useState('')
  const [dispatchRemark, setDispatchRemark] = useState('')
  const [dispatchError, setDispatchError] = useState<null | string>(null)

  const requestRef = useRef(0)

  const selectedStation = useMemo(
    () => stations.find((station) => station.uuid === stationUuid) ?? null,
    [stationUuid, stations]
  )

  const stationGroups = useMemo<ProvinceGroup[]>(() => {
    const provinceMap = new Map<string, Map<string, StationRow[]>>()
    for (const station of stations) {
      const { city, province } = regionOf(station)
      const cityMap = provinceMap.get(province) ?? new Map<string, StationRow[]>()
      const list = cityMap.get(city) ?? []
      list.push(station)
      cityMap.set(city, list)
      provinceMap.set(province, cityMap)
    }
    return [...provinceMap.entries()]
      .map(([province, cityMap]) => {
        const cities = [...cityMap.entries()]
          .map(([city, list]) => ({
            city,
            key: `${province}/${city}`,
            stations: list,
          }))
          .sort((a, b) => a.city.localeCompare(b.city, 'zh-CN'))
        return {
          cities,
          count: cities.reduce((sum, city) => sum + city.stations.length, 0),
          province,
        }
      })
      .sort((a, b) => a.province.localeCompare(b.province, 'zh-CN'))
  }, [stations])

  const filteredGroups = useMemo<ProvinceGroup[]>(() => {
    const query = stationKeyword.trim().toLowerCase()
    if (!query) return stationGroups
    const result: ProvinceGroup[] = []
    for (const group of stationGroups) {
      const provinceMatch = group.province.toLowerCase().includes(query)
      const cities: CityGroup[] = []
      for (const city of group.cities) {
        const cityMatch = city.city.toLowerCase().includes(query)
        const matched =
          provinceMatch || cityMatch
            ? city.stations
            : city.stations.filter((station) =>
                station.name.toLowerCase().includes(query)
              )
        if (matched.length) cities.push({ ...city, stations: matched })
      }
      if (cities.length) {
        result.push({
          ...group,
          cities,
          count: cities.reduce((sum, city) => sum + city.stations.length, 0),
        })
      }
    }
    return result
  }, [stationGroups, stationKeyword])

  const searching = stationKeyword.trim().length > 0

  const batchLabel = useMemo(() => {
    const batch = batches.find((item) => item.id === batchId)
    return batch
      ? `${display(batch.countStartTime)} 至 ${display(batch.countEndTime)}`
      : '-'
  }, [batchId, batches])

  const abnormalCount = Number(summary?.noPowerGenerationQuantity ?? 0)

  const summaryCards = useMemo(
    () => [
      {
        capacity: formatCapacity(summary?.totalCapacity),
        count: Number(summary?.totalQuantity ?? 0),
        label: '组串总览',
        tone: 'total' as const,
      },
      {
        capacity: formatCapacity(summary?.niceCapacity),
        count: Number(summary?.niceQuantity ?? 0),
        label: '优',
        tone: '优' as const,
      },
      {
        capacity: formatCapacity(summary?.goodCapacity),
        count: Number(summary?.goodQuantity ?? 0),
        label: '良',
        tone: '良' as const,
      },
      {
        capacity: formatCapacity(summary?.generalCapacity),
        count: Number(summary?.generalQuantity ?? 0),
        label: '中',
        tone: '中' as const,
      },
      {
        capacity: formatCapacity(summary?.differenceCapacity),
        count: Number(summary?.differenceQuantity ?? 0),
        label: '可',
        tone: '可' as const,
      },
      {
        capacity: formatCapacity(summary?.noPowerGenerationCapacity),
        count: Number(summary?.noPowerGenerationQuantity ?? 0),
        label: '差',
        tone: '差' as const,
      },
    ],
    [summary]
  )

  const loadStations = useCallback(async () => {
    setStationsLoading(true)
    setStationError(null)
    try {
      const body = await getStationPage({ current: 1, pageSize: 500 })
      const list = body.data ?? []
      setStations(list)
      const first = list[0]
      if (first) {
        const region = regionOf(first)
        setExpandedProvinces((prev) => new Set(prev).add(region.province))
        setExpandedCities((prev) => new Set(prev).add(region.cityKey))
        setStationUuid((prev) => prev || first.uuid)
      }
    } catch (err) {
      setStationError(errorMessage(err))
    } finally {
      setStationsLoading(false)
    }
  }, [])

  const loadBatches = useCallback(async () => {
    setBatchesLoading(true)
    setBatchError(null)
    try {
      const list = await getStringHealthBatchList()
      const safe = Array.isArray(list) ? list : []
      setBatches(safe)
      const first = safe[0]
      if (first) {
        setBatchId((prev) =>
          prev && safe.some((batch) => batch.id === prev) ? prev : first.id
        )
      }
    } catch (err) {
      setBatchError(errorMessage(err))
    } finally {
      setBatchesLoading(false)
    }
  }, [])

  useEffect(() => {
    void loadStations()
    void loadBatches()
  }, [loadBatches, loadStations])

  const load = useCallback(
    async (
      nextPage: number,
      siteUuid: string,
      batch: string,
      levelFilter: HealthLevel[]
    ) => {
      const requestId = requestRef.current + 1
      requestRef.current = requestId
      setLoading(true)
      setError(null)
      setNotice(null)
      try {
        const levelList = levelFilter.length
          ? levelFilter.map((level) => LEVEL_VALUE[level]).join(',')
          : ALL_LEVEL_VALUE_LIST
        const body = await getStringHealthPage({
          current: nextPage,
          pageSize: PAGE_SIZE,
          siteUuid,
          stringHealthBatchId: batch || undefined,
          stringHealthLevelList: levelList,
        })
        if (requestRef.current !== requestId) return
        const data = body.data ?? null
        setRows(data?.list ?? [])
        setSummary(data)
        setTotal(Number(body.total ?? data?.totalCount ?? 0))
        setPage(nextPage)
        setSelectedIds(new Set())
      } catch (err) {
        if (requestRef.current !== requestId) return
        setRows([])
        setSummary(null)
        setTotal(0)
        setError(errorMessage(err))
      } finally {
        if (requestRef.current === requestId) setLoading(false)
      }
    },
    []
  )

  /* 电站 / 批次 / 已应用等级变化时回到第一页重新查询 */
  useEffect(() => {
    if (!stationUuid || !batchId) return
    void load(1, stationUuid, batchId, appliedLevels)
  }, [appliedLevels, batchId, load, stationUuid])

  const selectStation = useCallback((station: StationRow) => {
    const region = regionOf(station)
    setStationUuid(station.uuid)
    setExpandedProvinces((prev) => new Set(prev).add(region.province))
    setExpandedCities((prev) => new Set(prev).add(region.cityKey))
    setPage(1)
  }, [])

  const toggleProvince = (province: string) => {
    setExpandedProvinces((prev) => {
      const next = new Set(prev)
      if (next.has(province)) next.delete(province)
      else next.add(province)
      return next
    })
  }

  const toggleCity = (key: string) => {
    setExpandedCities((prev) => {
      const next = new Set(prev)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })
  }

  const selectBatch = (id: string) => {
    if (id === batchId) return
    setBatchId(id)
    setPage(1)
  }

  const toggleLevel = (level: HealthLevel) => {
    setLevels((prev) =>
      prev.includes(level)
        ? prev.filter((item) => item !== level)
        : [...prev, level]
    )
  }

  const handleQuery = () => {
    if (!stationUuid || !batchId) {
      setError('请先选择电站和统计批次。')
      return
    }
    setError(null)
    setPage(1)
    setAppliedLevels([...levels])
  }

  const handleReset = () => {
    setLevels([])
    setPage(1)
    setAppliedLevels([])
    setNotice(null)
  }

  const refreshRows = () => {
    if (!stationUuid || !batchId) return
    void load(page, stationUuid, batchId, appliedLevels)
  }

  const goPage = (next: number) => {
    if (!stationUuid || !batchId) return
    const pages = Math.max(1, Math.ceil(total / PAGE_SIZE))
    if (next < 1 || next > pages || loading) return
    setPage(next)
    void load(next, stationUuid, batchId, appliedLevels)
  }

  const pageIds = rows.map(rowKey)
  const allPageSelected =
    pageIds.length > 0 && pageIds.every((id) => selectedIds.has(id))

  const toggleRow = useCallback((key: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })
  }, [])

  const toggleSelectPage = () => {
    setSelectedIds((prev) => {
      const next = new Set(prev)
      if (pageIds.length > 0 && pageIds.every((id) => next.has(id))) {
        for (const id of pageIds) next.delete(id)
      } else {
        for (const id of pageIds) next.add(id)
      }
      return next
    })
  }

  const selectAbnormal = () => {
    const abnormalRows = rows.filter((row) => levelOf(row) === '差')
    if (!abnormalRows.length) {
      setError(null)
      setNotice('本页没有健康等级为「差」的异常组串。')
      return
    }
    setError(null)
    setSelectedIds(new Set(abnormalRows.map(rowKey)))
    setNotice(`已选择本页 ${abnormalRows.length} 个健康等级为「差」的异常组串。`)
  }

  const dispatchTargets = useMemo(
    () => rows.filter((row) => selectedIds.has(rowKey(row))),
    [rows, selectedIds]
  )

  const openDispatch = () => {
    if (!dispatchTargets.length) {
      setNotice(null)
      setError('请先勾选需要派单的异常组串。')
      return
    }
    setError(null)
    setNotice(null)
    setDispatchTitle('异常组串处理工单')
    setDispatchOwner(selectedStation?.chargeperson ?? '')
    setDispatchReceiver('')
    setDispatchRemark('')
    setDispatchError(null)
    setDispatchOpen(true)
  }

  const closeDispatch = () => {
    setDispatchOpen(false)
    setDispatchError(null)
  }

  const submitDispatch = () => {
    if (!dispatchOwner.trim()) {
      setDispatchError('请填写工作负责人')
      return
    }
    const count = dispatchTargets.length
    const title = dispatchTitle.trim() || '异常组串处理工单'
    const owner = dispatchOwner.trim()
    const receiver = dispatchReceiver.trim()
    setDispatchOpen(false)
    setDispatchError(null)
    setSelectedIds(new Set())
    setNotice(
      `已生成派单草稿「${title}」：${count} 个异常组串，工作负责人 ${owner}${
        receiver ? `，接单人 ${receiver}` : ''
      }。工单接口尚未开放，暂未提交至后端。`
    )
  }

  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE))

  const columns: DataTableColumn<StringHealthRow>[] = [
    {
      key: 'select',
      title: '选择',
      width: 56,
      render: (row) => {
        const key = rowKey(row)
        return <SelectBox checked={selectedIds.has(key)} onPress={() => toggleRow(key)} />
      },
    },
    {
      key: 'siteName',
      title: '电站名称',
      width: 170,
      render: (row) => (
        <Text fontSize={12} color="$color" numberOfLines={2}>
          {display(row.siteName)}
        </Text>
      ),
    },
    {
      key: 'devName',
      title: '逆变器',
      width: 110,
      render: (row) => (
        <Text fontSize={12} color="$color" numberOfLines={2}>
          {display(row.devName)}
        </Text>
      ),
    },
    {
      key: 'pvIndex',
      title: '组串',
      width: 80,
      render: (row) => (
        <Text fontSize={12} color="$color">
          {display(row.pvIndex)}
        </Text>
      ),
    },
    {
      key: 'status',
      title: '状态',
      width: 72,
      render: (row) => <LevelTag level={levelOf(row)} />,
    },
    {
      key: 'healthScore',
      title: '组串健康分数',
      width: 180,
      render: (row) => (
        <HealthScore score={row.stringHealthScore} bad={levelOf(row) === '差'} />
      ),
    },
    {
      key: 'serviceHours',
      title: '满发小时数',
      width: 100,
      render: (row) => (
        <Text fontSize={12} color="$color">
          {formatNumber(row.serviceHours)}
        </Text>
      ),
    },
    {
      key: 'stringCapacity',
      title: '组串容量(Wp)',
      width: 120,
      render: (row) => (
        <Text fontSize={12} color="$color">
          {formatNumber(row.stringCapacity)}
        </Text>
      ),
    },
    {
      key: 'moduleQuantity',
      title: '组件数量',
      width: 90,
      render: (row) => (
        <Text fontSize={12} color="$color">
          {formatNumber(row.moduleQuantity)}
        </Text>
      ),
    },
    {
      key: 'maxModulePower',
      title: '组件最大功率(W)',
      width: 140,
      render: (row) => (
        <Text fontSize={12} color="$color">
          {formatNumber(row.maxModulePower)}
        </Text>
      ),
    },
  ]

  return (
    <YStack gap={20} width="100%">
      <PageBreadcrumb pageTitle="异常组串派单"  hideTitle />

      <XStack justify="space-between" items="flex-end" gap={12} flexWrap="wrap">
        <YStack gap={4}>
          <Text fontSize={24} fontWeight="700" color="$color" letterSpacing={-0.4}>
            异常组串派单
          </Text>
          <Text fontSize={13} color="$gray10">
            {selectedStation ? selectedStation.name : '请选择电站'} · 统计批次 {batchLabel} · 共{' '}
            {total} 条
          </Text>
        </YStack>
        <AppButton
          size="sm"
          variant="outline"
          disabled={!stationUuid || !batchId || loading}
          onPress={refreshRows}
        >
          刷新
        </AppButton>
      </XStack>

      {error ? (
        <YStack rounded={10} borderWidth={1} borderColor="$red7" bg="$red2" px={14} py={10}>
          <Text fontSize={13} color="$red10">
            {error}
          </Text>
        </YStack>
      ) : null}

      {notice ? (
        <YStack
          rounded={10}
          borderWidth={1}
          borderColor="$green7"
          bg="$green2"
          px={14}
          py={10}
        >
          <Text fontSize={13} color="$green10">
            {notice}
          </Text>
        </YStack>
      ) : null}

      <XStack
        flexDirection={wide ? 'row' : 'column'}
        items="flex-start"
        gap={16}
        width="100%"
      >
        <YStack
          width={wide ? 300 : '100%'}
          rounded={14}
          borderWidth={1}
          borderColor="$borderColor"
          bg="$backgroundStrong"
          p={12}
          gap={10}
        >
          <XStack justify="space-between" items="center" gap={8}>
            <Text fontSize={15} fontWeight="600" color="$color">
              选择电站
            </Text>
            <Text fontSize={12} color="$gray10">
              共 {stations.length} 座
            </Text>
          </XStack>

          <AppInput
            value={stationKeyword}
            onChangeText={setStationKeyword}
            placeholder="搜索省份 / 城市 / 电站"
          />

          <XStack
            bg="$orange2"
            borderWidth={1}
            borderColor="$orange7"
            px={10}
            py={6}
            rounded={6}
          >
            <Text fontSize={12} color="$orange10">
              异常组串数量：{abnormalCount} 个
            </Text>
          </XStack>

          {stationError ? (
            <YStack gap={6}>
              <Text fontSize={12} color="$red10">
                {stationError}
              </Text>
              <AppButton
                size="sm"
                variant="outline"
                onPress={() => void loadStations()}
              >
                重新加载电站
              </AppButton>
            </YStack>
          ) : null}

          <ScrollView style={{ maxHeight: wide ? 560 : 320 }}>
            {stationsLoading ? (
              <Text fontSize={13} color="$gray10" p={8}>
                电站加载中…
              </Text>
            ) : filteredGroups.length === 0 ? (
              <Text fontSize={13} color="$gray10" p={8}>
                {stations.length === 0 ? '暂无电站' : '没有匹配的电站'}
              </Text>
            ) : (
              filteredGroups.map((group) => {
                const provinceOpen = searching || expandedProvinces.has(group.province)
                return (
                  <YStack key={group.province}>
                    <Pressable onPress={() => toggleProvince(group.province)}>
                      <XStack
                        items="center"
                        gap={6}
                        px={8}
                        py={7}
                        rounded={6}
                        hoverStyle={{ bg: '$backgroundHover' }}
                      >
                        <Text fontSize={10} color="$gray9" width={10}>
                          {provinceOpen ? '▾' : '▸'}
                        </Text>
                        <Text
                          flex={1}
                          minW={0}
                          fontSize={13}
                          fontWeight="600"
                          color="$color"
                          numberOfLines={1}
                        >
                          {group.province}
                        </Text>
                        <Text fontSize={11} color="$gray10">
                          {group.count} 座
                        </Text>
                      </XStack>
                    </Pressable>

                    {provinceOpen
                      ? group.cities.map((cityGroup) => {
                          const cityOpen =
                            searching || expandedCities.has(cityGroup.key)
                          return (
                            <YStack key={cityGroup.key}>
                              <Pressable
                                onPress={() => toggleCity(cityGroup.key)}
                              >
                                <XStack
                                  items="center"
                                  gap={6}
                                  pl={24}
                                  pr={8}
                                  py={6}
                                  rounded={6}
                                  hoverStyle={{ bg: '$backgroundHover' }}
                                >
                                  <Text fontSize={10} color="$gray9" width={10}>
                                    {cityOpen ? '▾' : '▸'}
                                  </Text>
                                  <Text
                                    flex={1}
                                    minW={0}
                                    fontSize={12}
                                    color="$gray11"
                                    numberOfLines={1}
                                  >
                                    {cityGroup.city}
                                  </Text>
                                  <Text fontSize={11} color="$gray10">
                                    {cityGroup.stations.length}
                                  </Text>
                                </XStack>
                              </Pressable>

                              {cityOpen
                                ? cityGroup.stations.map((station) => {
                                    const active = station.uuid === stationUuid
                                    return (
                                      <Pressable
                                        key={station.uuid}
                                        onPress={() => selectStation(station)}
                                      >
                                        <XStack
                                          items="center"
                                          gap={6}
                                          pl={40}
                                          pr={8}
                                          py={6}
                                          rounded={6}
                                          bg={(active ? '$blue3' : 'transparent') as any}
                                          hoverStyle={{
                                            bg: (active
                                              ? '$blue3'
                                              : '$backgroundHover') as any,
                                          }}
                                        >
                                          <Text
                                            flex={1}
                                            minW={0}
                                            fontSize={12}
                                            fontWeight={active ? '600' : '400'}
                                            color={(active ? '$blue10' : '$color') as any}
                                            numberOfLines={2}
                                          >
                                            {station.name}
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
              })
            )}
          </ScrollView>
        </YStack>

        <YStack flex={1} minW={0} width="100%" gap={16}>
          <YStack gap={8}>
            <XStack justify="space-between" items="center" gap={8} flexWrap="wrap">
              <Text fontSize={13} fontWeight="600" color="$color">
                组串健康度汇总
              </Text>
              <Text fontSize={11} color="$gray10">
                全量汇总，不受健康等级筛选影响
              </Text>
            </XStack>

            <XStack flexWrap="wrap" gap={12} width="100%">
              {summaryCards.map((card) => (
                <SummaryCard
                  key={card.tone}
                  capacity={card.capacity}
                  count={card.count}
                  label={card.label}
                  tone={card.tone}
                />
              ))}
            </XStack>
          </YStack>

          <YStack
            rounded={14}
            borderWidth={1}
            borderColor="$borderColor"
            bg="$backgroundStrong"
            p={14}
            gap={12}
          >
            <YStack gap={6}>
              <Text fontSize={12} color="$gray10">
                统计批次
              </Text>
              {batchesLoading ? (
                <Text fontSize={13} color="$gray10">
                  批次加载中…
                </Text>
              ) : batchError ? (
                <YStack gap={6}>
                  <Text fontSize={12} color="$red10">
                    {batchError}
                  </Text>
                  <AppButton
                    size="sm"
                    variant="outline"
                    onPress={() => void loadBatches()}
                  >
                    重新加载批次
                  </AppButton>
                </YStack>
              ) : batches.length === 0 ? (
                <Text fontSize={13} color="$gray10">
                  暂无统计批次
                </Text>
              ) : (
                <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                  <XStack gap={6} py={2}>
                    {batches.map((batch) => (
                      <Chip
                        key={batch.id}
                        active={batch.id === batchId}
                        label={`${display(batch.countStartTime)} 至 ${display(
                          batch.countEndTime
                        )}`}
                        onPress={() => selectBatch(batch.id)}
                      />
                    ))}
                  </XStack>
                </ScrollView>
              )}
            </YStack>

            <YStack gap={6}>
              <Text fontSize={12} color="$gray10">
                健康等级
              </Text>
              <XStack gap={6} flexWrap="wrap" items="center">
                {LEVELS.map((level) => (
                  <Chip
                    key={level}
                    active={levels.includes(level)}
                    label={level}
                    onPress={() => toggleLevel(level)}
                  />
                ))}
                <Text fontSize={11} color="$gray10">
                  不选则查询全部等级，修改后点击「查询」生效
                </Text>
              </XStack>
            </YStack>

            <XStack justify="flex-end" gap={8}>
              <AppButton size="sm" variant="outline" onPress={handleReset}>
                重置
              </AppButton>
              <AppButton
                size="sm"
                disabled={!stationUuid || !batchId}
                onPress={handleQuery}
              >
                查询
              </AppButton>
            </XStack>
          </YStack>

          <YStack
            rounded={14}
            borderWidth={1}
            borderColor="$borderColor"
            bg="$backgroundStrong"
            overflow="hidden"
          >
            <XStack
              px={14}
              py={12}
              justify="space-between"
              items="center"
              gap={10}
              flexWrap="wrap"
              borderBottomWidth={1}
              borderColor="$borderColor"
            >
              <YStack gap={2}>
                <Text fontSize={15} fontWeight="600" color="$color">
                  组串健康明细
                </Text>
                <Text fontSize={12} color="$gray10">
                  统计时间：{batchLabel} · 已选 {selectedIds.size} 个
                </Text>
              </YStack>
              <XStack gap={8} flexWrap="wrap">
                <AppButton
                  size="sm"
                  variant="outline"
                  disabled={rows.length === 0}
                  onPress={toggleSelectPage}
                >
                  {allPageSelected ? '取消全选' : '全选本页'}
                </AppButton>
                <AppButton
                  size="sm"
                  variant="outline"
                  disabled={rows.length === 0}
                  onPress={selectAbnormal}
                >
                  选择本页异常
                </AppButton>
                <AppButton
                  size="sm"
                  variant="outline"
                  disabled={selectedIds.size === 0}
                  onPress={() => setSelectedIds(new Set())}
                >
                  清空选择
                </AppButton>
                <AppButton
                  size="sm"
                  disabled={dispatchTargets.length === 0}
                  onPress={openDispatch}
                >
                  一键派单
                </AppButton>
              </XStack>
            </XStack>

            {loading ? (
              <Text fontSize={13} color="$gray10" p={14}>
                加载中…
              </Text>
            ) : rows.length === 0 ? (
              <YStack p={28} items="center" gap={6}>
                <Text fontSize={14} color="$gray10">
                  {!stationUuid || !batchId
                    ? '请选择电站与统计批次'
                    : appliedLevels.length
                      ? '当前筛选条件下暂无组串'
                      : '该电站当前批次暂无组串健康数据'}
                </Text>
                <Text fontSize={12} color="$gray10">
                  {!stationUuid || !batchId
                    ? '在左侧选择电站，并选择统计批次后查看。'
                    : '可切换统计批次或健康等级筛选后重试。'}
                </Text>
              </YStack>
            ) : (
              <DataTable columns={columns} rows={rows} />
            )}
          </YStack>

          <TablePager
            loading={loading}
            onNext={() => goPage(page + 1)}
            onPrev={() => goPage(page - 1)}
            page={page}
            pageSize={PAGE_SIZE}
            pages={pages}
            total={total}
          />
        </YStack>
      </XStack>

      <Modal
        animationType="fade"
        transparent
        visible={dispatchOpen}
        onRequestClose={closeDispatch}
      >
        <YStack
          flex={1}
          bg={'rgba(0, 0, 0, 0.45)' as any}
          items="center"
          justify="center"
          p={16}
        >
          <YStack
            width="100%"
            maxW={520}
            maxH={'90%' as any}
            rounded={14}
            borderWidth={1}
            borderColor="$borderColor"
            bg="$backgroundStrong"
            overflow="hidden"
          >
            <XStack
              px={18}
              py={14}
              justify="space-between"
              items="center"
              borderBottomWidth={1}
              borderColor="$borderColor"
            >
              <Text fontSize={16} fontWeight="700" color="$color">
                一键派单
              </Text>
              <Pressable onPress={closeDispatch} hitSlop={8}>
                <Text fontSize={20} color="$gray10">
                  ×
                </Text>
              </Pressable>
            </XStack>

            <ScrollView>
              <YStack p={18} gap={12}>
                <Field label="工单名称">
                  <AppInput
                    value={dispatchTitle}
                    onChangeText={setDispatchTitle}
                    placeholder="请输入工单名称"
                  />
                </Field>
                <Field label="工作负责人">
                  <AppInput
                    value={dispatchOwner}
                    onChangeText={setDispatchOwner}
                    placeholder="请输入工作负责人"
                  />
                </Field>
                <Field label="接单人（选填）">
                  <AppInput
                    value={dispatchReceiver}
                    onChangeText={setDispatchReceiver}
                    placeholder="请输入接单人"
                  />
                </Field>
                <Field label="派单组串">
                  <Text fontSize={13} color="$color">
                    {dispatchTargets.length} 个异常组串
                  </Text>
                </Field>
                <Field label="备注">
                  <AppTextArea
                    value={dispatchRemark}
                    onChangeText={setDispatchRemark}
                    numberOfLines={3}
                    placeholder="请输入备注"
                  />
                </Field>

                {dispatchError ? (
                  <Text fontSize={12} color="$red10">
                    {dispatchError}
                  </Text>
                ) : null}
                <Text fontSize={12} color="$gray10">
                  当前版本仅生成派单草稿；工单接口开放后再提交至后端。
                </Text>
              </YStack>
            </ScrollView>

            <XStack
              px={18}
              py={12}
              justify="flex-end"
              gap={8}
              borderTopWidth={1}
              borderColor="$borderColor"
            >
              <AppButton size="sm" variant="outline" onPress={closeDispatch}>
                取消
              </AppButton>
              <AppButton size="sm" onPress={submitDispatch}>
                确认派单
              </AppButton>
            </XStack>
          </YStack>
        </YStack>
      </Modal>
    </YStack>
  )
}
