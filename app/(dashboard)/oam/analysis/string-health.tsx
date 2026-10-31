import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useWindowDimensions } from 'react-native'
import { ScrollView, Spinner, Text, XStack, YStack } from 'tamagui'

import { DataTable, type DataTableColumn } from '@/components/DataTable'
import { PageShell } from '@/components/PageShell'
import { TablePager } from '@/components/TablePager'
import { AppModal } from '@/components/kit/Modal'
import { EmptyState } from '@/components/kit/EmptyState'
import { FormItem } from '@/components/kit/FormItem'
import { KitProgress } from '@/components/kit/Progress'
import { Statistic } from '@/components/kit/Statistic'
import { Tag, type TagVariant } from '@/components/kit/Tag'
import { FilterCard, FilterGrid, FilterRow, TableCard } from '@/components/kit/TableShell'
import { TableToolbar } from '@/components/kit/TableToolbar'
import { ToolbarIcons } from '@/components/kit/ToolbarIcons'
import { Checkbox } from '@/components/form/Checkbox'
import { AppInput } from '@/components/form/Input'
import { AppSelect } from '@/components/form/Select'
import { AppTextArea } from '@/components/form/TextArea'
import { AppButton } from '@/components/ui/Button'
import { getStationPage, type StationRow } from '@/lib/api/station'
import {
  getStringHealthBatchList,
  getStringHealthPage,
  type StringHealthBatch,
  type StringHealthOverview,
  type StringHealthRow,
} from '@/lib/api/string-health'

/**
 * 异常组串派单（组串健康度）
 *
 * 结构对照 `aofeine-yz/src/views/oam/analysis/string-health/index.vue`：
 * 左侧电站树 + 右侧「等级统计 → 筛选卡 → 表格卡（工具栏 / 表格 / 分页）」，
 * 派单使用 `AppModal`。数据调用 / 参数 / 分页逻辑沿用原页面。
 */

const DEFAULT_PAGE_SIZE = 10
/** 后端要求 stringHealthLevelList 必传；不筛选时传全部等级 */
const ALL_LEVEL_VALUE_LIST = '4,3,2,1,0'

const LEVELS = ['优', '良', '中', '可', '差'] as const
type HealthLevel = (typeof LEVELS)[number]

/** 健康等级 -> 后端 stringHealthLevel 数值 */
const LEVEL_VALUE: Record<HealthLevel, number> = {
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

const LEVEL_TAG_VARIANT: Record<HealthLevel, TagVariant> = {
  优: 'success',
  良: 'processing',
  中: 'warning',
  可: 'default',
  差: 'error',
}

/** 与参考页一致：派单人下拉的候选值 */
const PERSON_NAMES = ['张伟', '王芳', '李强', '刘洋']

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

/** 组串健康分数：进度条 + 「xx 分」 */
function HealthScore({ score }: { score: unknown }) {
  const percent = Math.max(0, Math.min(100, asNumber(score)))
  return (
    <XStack gap={8} items="center" minW={120} width="100%">
      <YStack flex={1} minW={0}>
        <KitProgress value={percent} size={10} />
      </YStack>
      <Text fontSize={12} color="$color">
        {formatNumber(score)} 分
      </Text>
    </XStack>
  )
}

/** 等级统计卡：参考页 2 / 3 / 6 列栅格，数据为接口返回的全量汇总 */
function SummaryCards({
  cards,
}: {
  cards: { capacity: string; count: number; label: string }[]
}) {
  const { width } = useWindowDimensions()
  const columns = width >= 1280 ? 6 : width >= 640 ? 3 : 2
  const gap = 12
  const rows = useMemo(() => {
    const chunked: (typeof cards)[] = []
    for (let index = 0; index < cards.length; index += columns) {
      chunked.push(cards.slice(index, index + columns))
    }
    return chunked
  }, [cards, columns])

  return (
    <YStack width="100%" gap={gap}>
      {rows.map((row) => (
        <XStack key={row[0]?.label ?? 'row'} width="100%" gap={gap} items="stretch">
          {row.map((card) => (
            <Statistic
              key={card.label}
              title={card.label}
              value={card.count}
              suffix="个"
              description={`${card.capacity} kWp`}
            />
          ))}
          {Array.from({ length: columns - row.length }).map((_, index) => (
            <YStack key={`spacer-${index}`} flex={1} minW={0} />
          ))}
        </XStack>
      ))}
    </YStack>
  )
}

/** 左侧电站树：省 → 市 → 电站（对应参考页 a-tree，节点用 Tamagui 原语） */
function StationTree({
  expandedCities,
  expandedProvinces,
  forceOpen,
  groups,
  onSelectCity,
  onSelectProvince,
  onSelectStation,
  selectedUuid,
}: {
  expandedCities: Set<string>
  expandedProvinces: Set<string>
  forceOpen: boolean
  groups: ProvinceGroup[]
  onSelectCity: (group: CityGroup, province: string) => void
  onSelectProvince: (group: ProvinceGroup) => void
  onSelectStation: (station: StationRow) => void
  selectedUuid: string
}) {
  return (
    <YStack width="100%" gap={2}>
      {groups.map((group) => {
        const provinceOpen = forceOpen || expandedProvinces.has(group.province)
        return (
          <YStack key={group.province} width="100%">
            <XStack
              items="center"
              gap={6}
              px={8}
              py={7}
              rounded={6}
              cursor="pointer"
              hoverStyle={{ bg: '$backgroundHover' }}
              onPress={() => onSelectProvince(group)}
            >
              <Text fontSize={10} color="$gray9" width={10}>
                {provinceOpen ? '▾' : '▸'}
              </Text>
              <Text
                flex={1}
                minW={0}
                fontSize={14}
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

            {provinceOpen
              ? group.cities.map((cityGroup) => {
                  const cityOpen = forceOpen || expandedCities.has(cityGroup.key)
                  return (
                    <YStack key={cityGroup.key} width="100%">
                      <XStack
                        items="center"
                        gap={6}
                        pl={24}
                        pr={8}
                        py={6}
                        rounded={6}
                        cursor="pointer"
                        hoverStyle={{ bg: '$backgroundHover' }}
                        onPress={() => onSelectCity(cityGroup, group.province)}
                      >
                        <Text fontSize={10} color="$gray9" width={10}>
                          {cityOpen ? '▾' : '▸'}
                        </Text>
                        <Text
                          flex={1}
                          minW={0}
                          fontSize={13}
                          color="$gray11"
                          numberOfLines={1}
                        >
                          {cityGroup.city}
                        </Text>
                        <Text fontSize={11} color="$gray10">
                          {cityGroup.stations.length}
                        </Text>
                      </XStack>

                      {cityOpen
                        ? cityGroup.stations.map((station) => {
                            const active = station.uuid === selectedUuid
                            return (
                              <XStack
                                key={station.uuid}
                                items="center"
                                gap={6}
                                pl={40}
                                pr={8}
                                py={6}
                                rounded={6}
                                cursor="pointer"
                                bg={(active ? '$blue3' : 'transparent') as never}
                                hoverStyle={{
                                  bg: (active ? '$blue3' : '$backgroundHover') as never,
                                }}
                                onPress={() => onSelectStation(station)}
                              >
                                <Text
                                  flex={1}
                                  minW={0}
                                  fontSize={13}
                                  fontWeight={active ? '600' : '400'}
                                  color={(active ? '$blue10' : '$color') as never}
                                  numberOfLines={2}
                                >
                                  {station.name}
                                </Text>
                              </XStack>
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
  )
}

export default function StringHealthPage() {
  const { height, width } = useWindowDimensions()
  const wide = width >= 900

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
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<null | string>(null)
  const [notice, setNotice] = useState<null | string>(null)
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set())
  const [tableSize, setTableSize] = useState<'middle' | 'small'>('middle')

  /* -------------------------------- 派单弹窗 -------------------------------- */

  const [dispatchOpen, setDispatchOpen] = useState(false)
  const [dispatchTargets, setDispatchTargets] = useState<StringHealthRow[]>([])
  const [dispatchTitle, setDispatchTitle] = useState('异常组串处理工单')
  const [dispatchOwner, setDispatchOwner] = useState('')
  const [dispatchReceiver, setDispatchReceiver] = useState('')
  const [dispatchRemark, setDispatchRemark] = useState('')
  const [ownerError, setOwnerError] = useState<null | string>(null)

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
            stations: [...list].sort((a, b) => a.name.localeCompare(b.name, 'zh-CN')),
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

  const batchOptions = useMemo(
    () =>
      batches.map((batch) => ({
        label: `${batch.countStartTime ?? ''} 至 ${batch.countEndTime ?? ''}`,
        value: batch.id,
      })),
    [batches]
  )

  const abnormalCount = Number(summary?.noPowerGenerationQuantity ?? 0)

  const summaryCards = useMemo(
    () => [
      {
        capacity: formatCapacity(summary?.totalCapacity),
        count: Number(summary?.totalQuantity ?? 0),
        label: '组串总览',
      },
      {
        capacity: formatCapacity(summary?.niceCapacity),
        count: Number(summary?.niceQuantity ?? 0),
        label: '优',
      },
      {
        capacity: formatCapacity(summary?.goodCapacity),
        count: Number(summary?.goodQuantity ?? 0),
        label: '良',
      },
      {
        capacity: formatCapacity(summary?.generalCapacity),
        count: Number(summary?.generalQuantity ?? 0),
        label: '中',
      },
      {
        capacity: formatCapacity(summary?.differenceCapacity),
        count: Number(summary?.differenceQuantity ?? 0),
        label: '可',
      },
      {
        capacity: formatCapacity(summary?.noPowerGenerationCapacity),
        count: Number(summary?.noPowerGenerationQuantity ?? 0),
        label: '差',
      },
    ],
    [summary]
  )

  const personOptions = useMemo(() => {
    const names = [...PERSON_NAMES]
    const chargeperson = selectedStation?.chargeperson?.trim()
    if (chargeperson && !names.includes(chargeperson)) names.unshift(chargeperson)
    return names.map((name) => ({ label: name, value: name }))
  }, [selectedStation])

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
      levelFilter: HealthLevel[],
      size: number
    ) => {
      const requestId = requestRef.current + 1
      requestRef.current = requestId
      setLoading(true)
      setError(null)
      try {
        const levelList = levelFilter.length
          ? levelFilter.map((level) => LEVEL_VALUE[level]).join(',')
          : ALL_LEVEL_VALUE_LIST
        const body = await getStringHealthPage({
          current: nextPage,
          pageSize: size,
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

  /* 电站 / 批次 / 已应用等级 / 每页条数变化时回到第一页重新查询 */
  useEffect(() => {
    if (!stationUuid || !batchId) return
    void load(1, stationUuid, batchId, appliedLevels, pageSize)
  }, [appliedLevels, batchId, load, pageSize, stationUuid])

  const selectStation = useCallback((station: StationRow) => {
    const region = regionOf(station)
    setStationUuid(station.uuid)
    setExpandedProvinces((prev) => new Set(prev).add(region.province))
    setExpandedCities((prev) => new Set(prev).add(region.cityKey))
    setPage(1)
  }, [])

  /** 点击省：展开并选中其下第一座电站（明细必须按电站查询） */
  const toggleProvince = (group: ProvinceGroup) => {
    const opening = !expandedProvinces.has(group.province)
    setExpandedProvinces((prev) => {
      const next = new Set(prev)
      if (opening) next.add(group.province)
      else next.delete(group.province)
      return next
    })
    if (!opening) return
    const first = group.cities.flatMap((city) => city.stations)[0]
    if (first) {
      setExpandedCities((prev) => new Set(prev).add(regionOf(first).cityKey))
      setStationUuid(first.uuid)
      setPage(1)
    }
  }

  /** 点击市：展开并选中其下第一座电站 */
  const toggleCity = (cityGroup: CityGroup, province: string) => {
    const opening = !expandedCities.has(cityGroup.key)
    setExpandedCities((prev) => {
      const next = new Set(prev)
      if (opening) next.add(cityGroup.key)
      else next.delete(cityGroup.key)
      return next
    })
    if (!opening) return
    const first = cityGroup.stations[0]
    if (first) {
      setExpandedProvinces((prev) => new Set(prev).add(province))
      setStationUuid(first.uuid)
      setPage(1)
    }
  }

  const handleBatchChange = (id: string) => {
    setBatchId(id)
    setPage(1)
  }

  const toggleLevel = (level: HealthLevel) => {
    setLevels((prev) =>
      prev.includes(level) ? prev.filter((item) => item !== level) : [...prev, level]
    )
  }

  const handleQuery = () => {
    if (!stationUuid || !batchId) {
      setError('请先选择电站和统计批次。')
      return
    }
    setError(null)
    setNotice(null)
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
    void load(page, stationUuid, batchId, appliedLevels, pageSize)
  }

  const goPage = (next: number) => {
    if (!stationUuid || !batchId) return
    const pages = Math.max(1, Math.ceil(total / pageSize))
    if (next < 1 || next > pages || loading) return
    void load(next, stationUuid, batchId, appliedLevels, pageSize)
  }

  const dispatchSelected = () => {
    const targets = rows.filter((row) => selectedIds.has(rowKey(row)))
    const effective = targets.length > 0 ? targets : rows
    if (effective.length === 0) {
      setNotice('暂无可派单的异常组串')
      return
    }
    setDispatchTargets(effective)
    setDispatchTitle('异常组串处理工单')
    setDispatchOwner(selectedStation?.chargeperson ?? '')
    setDispatchReceiver('')
    setDispatchRemark('')
    setOwnerError(null)
    setDispatchOpen(true)
  }

  const closeDispatch = () => {
    setDispatchOpen(false)
    setOwnerError(null)
  }

  const submitDispatch = () => {
    if (!dispatchOwner.trim()) {
      setOwnerError('请选择工作负责人')
      return
    }
    const count = dispatchTargets.length
    const title = dispatchTitle.trim() || '异常组串处理工单'
    const owner = dispatchOwner.trim()
    const receiver = dispatchReceiver.trim()
    setDispatchOpen(false)
    setOwnerError(null)
    setSelectedIds(new Set())
    setNotice(
      `已生成派单草稿「${title}」：${count} 个异常组串，工作负责人 ${owner}${
        receiver ? `，接单人 ${receiver}` : ''
      }。工单接口尚未开放，暂未提交至后端。`
    )
  }

  const toggleDensity = () => {
    setTableSize((prev) => (prev === 'small' ? 'middle' : 'small'))
  }

  const pages = Math.max(1, Math.ceil(total / pageSize))

  const columns: DataTableColumn<StringHealthRow>[] = [
    {
      key: 'siteName',
      title: '电站名称',
      width: 120,
      render: (row) => (
        <Text fontSize={14} color="$color" numberOfLines={2}>
          {display(row.siteName)}
        </Text>
      ),
    },
    {
      key: 'devName',
      title: '逆变器',
      width: 80,
      render: (row) => (
        <Text fontSize={14} color="$color" numberOfLines={2}>
          {display(row.devName)}
        </Text>
      ),
    },
    {
      key: 'pvIndex',
      title: '组串',
      width: 70,
      render: (row) => (
        <Text fontSize={14} color="$color">
          {display(row.pvIndex)}
        </Text>
      ),
    },
    {
      key: 'status',
      title: '状态',
      width: 64,
      render: (row) => {
        const level = levelOf(row)
        return <Tag variant={LEVEL_TAG_VARIANT[level]}>{level}</Tag>
      },
    },
    {
      key: 'healthScore',
      title: '组串健康分数',
      width: 140,
      render: (row) => <HealthScore score={row.stringHealthScore} />,
    },
    {
      key: 'serviceHours',
      title: '满发小时数',
      width: 100,
      render: (row) => (
        <Text fontSize={14} color="$color">
          {formatNumber(row.serviceHours)}
        </Text>
      ),
    },
    {
      key: 'stringCapacity',
      title: '组串容量(Wp)',
      width: 112,
      render: (row) => (
        <Text fontSize={14} color="$color">
          {formatNumber(row.stringCapacity)}
        </Text>
      ),
    },
    {
      key: 'moduleQuantity',
      title: '组件数量',
      width: 80,
      render: (row) => (
        <Text fontSize={14} color="$color">
          {formatNumber(row.moduleQuantity)}
        </Text>
      ),
    },
    {
      key: 'maxModulePower',
      title: '组件最大功率(W)',
      width: 132,
      render: (row) => (
        <Text fontSize={14} color="$color">
          {formatNumber(row.maxModulePower)}
        </Text>
      ),
    },
  ]

  const selectedKeys = useMemo(() => [...selectedIds], [selectedIds])

  return (
    <PageShell title="异常组串派单">
      <YStack
        width="100%"
        flexDirection={wide ? 'row' : 'column'}
        items="flex-start"
        gap={16}
      >
        {/* 左侧：选择电站 */}
        <YStack
          width={wide ? 280 : '100%'}
          shrink={0}
          bg="$backgroundStrong"
          borderWidth={1}
          borderColor="$borderColor"
          rounded={12}
          p={12}
          gap={10}
        >
          <XStack width="100%" items="center" justify="space-between" gap={8}>
            <Text fontSize={18} fontWeight="600" color="$color">
              选择电站
            </Text>
            <ToolbarIcons onRefresh={() => void loadStations()} />
          </XStack>

          <AppInput
            value={stationKeyword}
            onChangeText={setStationKeyword}
            placeholder="请输入查询"
            allowClear
          />

          <XStack
            bg="$orange2"
            borderWidth={1}
            borderColor="$orange7"
            px={10}
            py={6}
            rounded={4}
          >
            <Text fontSize={14} color="$orange10">
              异常组串数量：
              <Text fontSize={14} fontWeight="600" color="$orange10">
                {abnormalCount}
              </Text>{' '}
              个
            </Text>
          </XStack>

          {stationError ? (
            <YStack gap={6}>
              <Text fontSize={12} color="$red10">
                {stationError}
              </Text>
              <AppButton size="sm" variant="outline" onPress={() => void loadStations()}>
                重新加载电站
              </AppButton>
            </YStack>
          ) : null}

          <ScrollView
            width="100%"
            maxH={wide ? Math.max(360, height - 340) : 320}
            showsVerticalScrollIndicator
          >
            {stationsLoading ? (
              <YStack width="100%" items="center" py={24}>
                <Spinner size="small" color="$gray9" />
              </YStack>
            ) : filteredGroups.length === 0 ? (
              <EmptyState text="暂无电站" compact />
            ) : (
              <StationTree
                expandedCities={expandedCities}
                expandedProvinces={expandedProvinces}
                forceOpen={searching}
                groups={filteredGroups}
                onSelectCity={toggleCity}
                onSelectProvince={toggleProvince}
                onSelectStation={selectStation}
                selectedUuid={stationUuid}
              />
            )}
          </ScrollView>
        </YStack>

        {/* 右侧：统计 → 筛选 → 表格 */}
        <YStack
          minW={0}
          width={wide ? undefined : '100%'}
          gap={24}
          {...(wide ? { flex: 1 } : null)}
        >
          <SummaryCards cards={summaryCards} />

          <FilterCard
            actions={
              <>
                <AppButton variant="default" onPress={handleReset}>
                  重置
                </AppButton>
                <AppButton variant="primary" onPress={handleQuery}>
                  查询
                </AppButton>
              </>
            }
          >
            <FilterGrid>
              <FilterRow label="批次">
                <YStack width="100%" gap={4}>
                  <AppSelect
                    options={batchOptions}
                    value={batchId}
                    placeholder="请选择批次"
                    disabled={batchesLoading}
                    onChange={handleBatchChange}
                  />
                  {batchError ? (
                    <XStack gap={8} items="center" flexWrap="wrap">
                      <Text fontSize={12} color="$red10">
                        {batchError}
                      </Text>
                      <AppButton size="xs" variant="link" onPress={() => void loadBatches()}>
                        重新加载
                      </AppButton>
                    </XStack>
                  ) : null}
                </YStack>
              </FilterRow>

              <FilterRow label="状态">
                <XStack gap={16} flexWrap="wrap" items="center" minW={0}>
                  {LEVELS.map((level) => (
                    <Checkbox
                      key={level}
                      label={level}
                      checked={levels.includes(level)}
                      onChange={() => toggleLevel(level)}
                    />
                  ))}
                </XStack>
              </FilterRow>
            </FilterGrid>
          </FilterCard>

          <TableCard
            toolbar={
              <TableToolbar
                size={tableSize}
                showExport={false}
                showColumnSetting={false}
                onRefresh={refreshRows}
                onToggleDensity={toggleDensity}
              >
                <AppButton variant="primary" onPress={dispatchSelected}>
                  一键派单
                </AppButton>
                <Text fontSize={14} color="$gray10">
                  统计时间：{batchLabel}
                </Text>
              </TableToolbar>
            }
          >
            {notice ? (
              <Text fontSize={12} color="$green10" mb={8}>
                {notice}
              </Text>
            ) : null}
            {error ? (
              <Text fontSize={12} color="$red10" mb={8}>
                {error}
              </Text>
            ) : null}

            <DataTable
              columns={columns}
              rows={rows}
              rowKey={rowKey}
              size={tableSize}
              loading={loading}
              emptyText="暂无数据"
              selectable
              selectedKeys={selectedKeys}
              onSelectionChange={(keys) => setSelectedIds(new Set(keys))}
            />

            <TablePager
              page={page}
              pageSize={pageSize}
              pages={pages}
              total={total}
              loading={loading}
              pageSizeOptions={[10, 20, 50, 100]}
              onPageChange={goPage}
              onPageSizeChange={setPageSize}
            />
          </TableCard>
        </YStack>
      </YStack>

      {/* 一键派单 */}
      <AppModal
        open={dispatchOpen}
        onClose={closeDispatch}
        title="一键派单"
        width={520}
        footer={
          <XStack gap={8} justify="flex-end">
            <AppButton variant="default" onPress={closeDispatch}>
              取消
            </AppButton>
            <AppButton variant="primary" onPress={submitDispatch}>
              确定
            </AppButton>
          </XStack>
        }
      >
        <FormItem label="工单名称">
          <AppInput
            value={dispatchTitle}
            onChangeText={setDispatchTitle}
            placeholder="请输入工单名称"
          />
        </FormItem>

        <FormItem label="工作负责人" required error={ownerError ?? undefined}>
          <AppSelect
            options={personOptions}
            value={dispatchOwner}
            placeholder="请选择工作负责人"
            onChange={(value) => {
              setDispatchOwner(value)
              if (value) setOwnerError(null)
            }}
          />
        </FormItem>

        <FormItem label="接单人">
          <AppSelect
            options={personOptions}
            value={dispatchReceiver}
            placeholder="请选择接单人"
            allowClear
            onChange={setDispatchReceiver}
          />
        </FormItem>

        <FormItem label="派单组串">
          <Text fontSize={14} color="$gray10">
            {dispatchTargets.length} 个异常组串
          </Text>
        </FormItem>

        <FormItem label="备注">
          <AppTextArea
            value={dispatchRemark}
            onChangeText={setDispatchRemark}
            numberOfLines={3}
            placeholder="请输入备注"
          />
        </FormItem>
      </AppModal>
    </PageShell>
  )
}
