import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useRouter } from 'expo-router'
import { Pressable, ScrollView, useWindowDimensions } from 'react-native'
import { Text, XStack, YStack } from 'tamagui'

import { DataTable, type DataTableColumn } from '@/components/DataTable'
import { PageBreadcrumb } from '@/components/PageBreadcrumb'
import { TablePager } from '@/components/TablePager'
import { AppInput } from '@/components/form/Input'
import { AppButton } from '@/components/ui/Button'
import {
  getPvTypeDict,
  getStringAnalysisAreaTree,
  getStringAnalysisDetail,
  getStringHealthBatchList,
  PV_TYPE_KEYS,
  type PvTypeKey,
  type StringAnalysisAreaNode,
  type StringAnalysisDetailData,
  type StringAnalysisStringRow,
  type StringHealthBatch,
  type StringHealthLevelKey,
} from '@/lib/api/string-analysis'

const PAGE_SIZE = 20
/** 源站按逆变器分页；这里一次拉全，再自行按逆变器/组串分组。 */
const DETAIL_PAGE_SIZE = 9999

type LevelStyle = {
  bgColor: string
  color: string
  label: string
  pvColor: string
}

/** 健康等级配色，与源站 enum.StringAnalysis.stringHealthLevel.* 一致 */
const HEALTH_LEVELS: Record<string, LevelStyle> = {
  '0': { bgColor: '#FCB6B3', color: '#652216', label: '差', pvColor: '#DC2626' },
  '1': { bgColor: '#FCDBB3', color: '#653516', label: '可', pvColor: '#EA580C' },
  '2': { bgColor: '#FCF0B3', color: '#655516', label: '中', pvColor: '#CA8A04' },
  '3': { bgColor: '#B3E5FC', color: '#164D65', label: '良', pvColor: '#2563EB' },
  '4': { bgColor: '#B6FCB3', color: '#166534', label: '优', pvColor: '#16A326' },
}

/** 筛选顺序：优 -> 差 */
const HEALTH_LEVEL_KEYS: StringHealthLevelKey[] = ['4', '3', '2', '1', '0']

/** 运维可行性配色，与源站 enum.StringAnalysis.pvType.* 一致 */
const PV_TYPES: Record<PvTypeKey, LevelStyle> = {
  GIVE_UP_TREATMENT: {
    bgColor: '#e8e8e7',
    color: '#6e6e6e',
    label: '无法处理型',
    pvColor: '#A6A6A6',
  },
  NORMAL: { bgColor: '#B6FCB3', color: '#166534', label: '正常运维型', pvColor: '#16A326' },
  WAITING_FOR_RECOVERY: {
    bgColor: '#CFB3FC',
    color: '#611665',
    label: '等待恢复型',
    pvColor: '#A216A3',
  },
}

/** 运维可行性 -> 接口里的汇总字段前缀 */
const PV_TYPE_FIELDS: Record<PvTypeKey, string> = {
  GIVE_UP_TREATMENT: 'giveUpTreatment',
  NORMAL: 'normal',
  WAITING_FOR_RECOVERY: 'waitingForRecovery',
}

/** 健康等级 -> 接口里的汇总字段前缀 */
const LEVEL_FIELDS: Record<StringHealthLevelKey, string> = {
  '0': 'noPowerGeneration',
  '1': 'difference',
  '2': 'general',
  '3': 'good',
  '4': 'nice',
}

interface AnalysisTreeNode {
  children?: AnalysisTreeNode[]
  count: number
  isStation: boolean
  key: string
  pathDesc?: string
  regionname: string
  uuid: string
}

interface InverterGroup {
  devName: string
  items: StringAnalysisStringRow[]
  sn: string
}

interface PvSection {
  inverters: InverterGroup[]
  key: string
  title: string
}

type SelectedSite = {
  name: string
  pathDesc?: string
  uuid: string
}

function num(value: unknown) {
  const n = Number(value)
  return Number.isFinite(n) ? n : 0
}

function fixed(value: unknown) {
  return num(value).toFixed(2)
}

function display(value: unknown, fallback = '-') {
  if (value === null || value === undefined || value === '') return fallback
  return String(value)
}

function formatScore(value: unknown) {
  if (value === null || value === undefined || value === '') return '-'
  return num(value).toFixed(2)
}

function formatHours(value: unknown) {
  return `${num(value).toFixed(2)}h`
}

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : '加载失败，请稍后重试'
}

function levelStyleOf(row: StringAnalysisStringRow): LevelStyle {
  if (row.pvType === 'GIVE_UP_TREATMENT') return PV_TYPES.GIVE_UP_TREATMENT
  return HEALTH_LEVELS[String(row.stringHealthLevel ?? '0')] ?? HEALTH_LEVELS['0']!
}

function toTreeNodes(nodes: StringAnalysisAreaNode[]): AnalysisTreeNode[] {
  return nodes.map((node) => {
    const children = node.children ?? []
    const title = String(node.regionname ?? node.pathDesc ?? '')
    return {
      children: children.length > 0 ? toTreeNodes(children) : undefined,
      count: num(node.count),
      isStation: children.length === 0,
      key: String(node.uuid ?? node.path ?? ''),
      pathDesc: node.pathDesc,
      regionname: title,
      uuid: String(node.uuid ?? ''),
    }
  })
}

function filterTree(nodes: AnalysisTreeNode[], word: string): AnalysisTreeNode[] {
  if (!word) return nodes
  const result: AnalysisTreeNode[] = []
  for (const node of nodes) {
    const children = filterTree(node.children ?? [], word)
    const selfMatch = node.regionname.toLowerCase().includes(word)
    if (selfMatch) {
      result.push({ ...node, children: node.children })
    } else if (children.length > 0) {
      result.push({ ...node, children })
    }
  }
  return result
}

function collectExpandedKeys(nodes: AnalysisTreeNode[]): string[] {
  const keys: string[] = []
  for (const node of nodes) {
    if (node.children?.length) {
      keys.push(node.key)
      keys.push(...collectExpandedKeys(node.children))
    }
  }
  return keys
}

function findStation(nodes: AnalysisTreeNode[], onlyWithData: boolean): AnalysisTreeNode | undefined {
  for (const node of nodes) {
    if (node.isStation) {
      if (!onlyWithData || node.count > 0) return node
    } else {
      const matched = findStation(node.children ?? [], onlyWithData)
      if (matched) return matched
    }
  }
  return undefined
}

function findStationByKey(nodes: AnalysisTreeNode[], key: string): AnalysisTreeNode | undefined {
  for (const node of nodes) {
    if (node.key === key) return node.isStation ? node : undefined
    const matched = findStationByKey(node.children ?? [], key)
    if (matched) return matched
  }
  return undefined
}

function batchLabel(batch: StringHealthBatch) {
  const suffix = batch.id === '0' ? '（默认）' : ''
  return `${batch.countStartTime}至${batch.countEndTime}${suffix}`
}

function TreeBranch({
  depth,
  expanded,
  forceOpen,
  nodes,
  onSelect,
  onToggle,
  selectedUuid,
}: {
  depth: number
  expanded: Set<string>
  forceOpen: boolean
  nodes: AnalysisTreeNode[]
  onSelect: (node: AnalysisTreeNode) => void
  onToggle: (key: string) => void
  selectedUuid?: string
}) {
  return (
    <>
      {nodes.map((node) => {
        const branch = Boolean(node.children && node.children.length > 0)
        const open = forceOpen || expanded.has(node.key)
        const selected = selectedUuid === node.uuid
        return (
          <YStack key={node.key}>
            <Pressable
              onPress={() => {
                if (branch) onToggle(node.key)
                else onSelect(node)
              }}
            >
              <XStack
                items="center"
                gap={6}
                py={7}
                pr={8}
                pl={8 + depth * 14}
                rounded={6}
                bg={selected ? '$blue3' : 'transparent'}
                hoverStyle={{ bg: '$backgroundHover' }}
              >
                <Text fontSize={10} color="$gray9" width={10}>
                  {branch ? (open ? '▾' : '▸') : '•'}
                </Text>
                <Text
                  flex={1}
                  minW={0}
                  fontSize={13}
                  color="$color"
                  numberOfLines={1}
                  fontWeight={selected ? '600' : '400'}
                >
                  {node.regionname || '未命名电站'}
                </Text>
                {node.count > 0 ? (
                  <Text fontSize={11} color="$red10">
                    {node.count}
                  </Text>
                ) : null}
              </XStack>
            </Pressable>
            {branch && open ? (
              <TreeBranch
                depth={depth + 1}
                expanded={expanded}
                forceOpen={forceOpen}
                nodes={node.children ?? []}
                onSelect={onSelect}
                onToggle={onToggle}
                selectedUuid={selectedUuid}
              />
            ) : null}
          </YStack>
        )
      })}
    </>
  )
}

function Metric({
  danger,
  label,
  unit,
  value,
}: {
  danger?: boolean
  label: string
  unit: string
  value: string
}) {
  return (
    <YStack
      flex={1}
      minW={140}
      rounded={14}
      borderWidth={1}
      borderColor="$borderColor"
      bg="$backgroundStrong"
      p={14}
      gap={6}
    >
      <Text fontSize={12} color="$gray10" numberOfLines={1}>
        {label}
      </Text>
      <XStack items="baseline" gap={4}>
        <Text
          fontSize={20}
          fontWeight="700"
          color={danger ? '$red10' : '$color'}
          numberOfLines={1}
        >
          {value}
        </Text>
        <Text fontSize={11} color="$gray10">
          {unit}
        </Text>
      </XStack>
    </YStack>
  )
}

function StringChip({ row }: { row: StringAnalysisStringRow }) {
  const style = levelStyleOf(row)
  return (
    <YStack
      width={70}
      rounded={6}
      borderWidth={1}
      px={2}
      py={3}
      items="center"
      bg={style.bgColor as any}
      borderColor={style.pvColor as any}
    >
      <Text fontSize={10} color={style.color as any} numberOfLines={1}>
        {display(row.pvIndex)}
      </Text>
      <Text fontSize={13} fontWeight="700" color={style.color as any} numberOfLines={1}>
        {formatScore(row.stringHealthScore)}
      </Text>
      <Text fontSize={10} color={style.color as any} numberOfLines={1}>
        {formatHours(row.serviceHours)}
      </Text>
    </YStack>
  )
}

export default function StringAnalysisPage() {
  const router = useRouter()
  const { width } = useWindowDimensions()
  const wide = width >= 1024

  const [dictTypes, setDictTypes] = useState<Array<{ label: string; value: PvTypeKey }>>([])
  const [pvTypeDesc, setPvTypeDesc] = useState<Record<string, string>>({})
  const [batches, setBatches] = useState<StringHealthBatch[]>([])
  const [batchId, setBatchId] = useState('')
  const [batchOpen, setBatchOpen] = useState(false)
  const [activeType, setActiveType] = useState<PvTypeKey>('NORMAL')
  const [selectedLevels, setSelectedLevels] = useState<StringHealthLevelKey[]>([])
  const [stationKeyword, setStationKeyword] = useState('')

  const [tree, setTree] = useState<StringAnalysisAreaNode[]>([])
  const [treeTotal, setTreeTotal] = useState(0)
  const [treeLoading, setTreeLoading] = useState(true)
  const [treeError, setTreeError] = useState<null | string>(null)
  const [expanded, setExpanded] = useState<Set<string>>(new Set())
  const [selectedSite, setSelectedSite] = useState<null | SelectedSite>(null)

  const [analysis, setAnalysis] = useState<null | StringAnalysisDetailData>(null)
  const [analysisLoading, setAnalysisLoading] = useState(false)
  const [analysisError, setAnalysisError] = useState<null | string>(null)

  const [view, setView] = useState<'inverter' | 'table'>('inverter')
  const [analysisPage, setAnalysisPage] = useState(1)

  const treeSeq = useRef(0)
  const analysisSeq = useRef(0)

  const pvTypeTabs = useMemo(
    () =>
      dictTypes.length > 0
        ? dictTypes
        : PV_TYPE_KEYS.map((key) => ({ label: PV_TYPES[key].label, value: key })),
    [dictTypes]
  )

  const clearAnalysis = useCallback(() => {
    analysisSeq.current += 1
    setAnalysis(null)
    setAnalysisLoading(false)
  }, [])

  const loadAnalysis = useCallback(
    async (site: SelectedSite, type: PvTypeKey, batch: string, levels: StringHealthLevelKey[]) => {
      const seq = ++analysisSeq.current
      setAnalysisLoading(true)
      setAnalysisError(null)
      // 选中新电站/切换筛选时先清空，避免旧电站的 KPI 与新站点标题混在一起。
      setAnalysis(null)
      try {
        const body = await getStringAnalysisDetail({
          current: 1,
          pageSize: DETAIL_PAGE_SIZE,
          siteUuid: site.uuid,
          stringHealthBatchId: batch,
          // 该参数不能为空，类型与等级同时传时后端按「与」过滤
          stringHealthLevelList: [type, ...levels].join(','),
        })
        if (seq !== analysisSeq.current) return
        setAnalysis(body.data ?? null)
        setAnalysisPage(1)
      } catch (error) {
        if (seq === analysisSeq.current) {
          setAnalysis(null)
          setAnalysisError(errorMessage(error))
        }
      } finally {
        if (seq === analysisSeq.current) setAnalysisLoading(false)
      }
    },
    []
  )

  const loadTree = useCallback(
    async (input: {
      type: PvTypeKey
      batchId: string
      levels: StringHealthLevelKey[]
      preferredUuid?: string
    }) => {
      const seq = ++treeSeq.current
      setTreeLoading(true)
      setTreeError(null)
      try {
        const body = await getStringAnalysisAreaTree({
          areaLevel: 2,
          pvTypeList: input.type,
          stringHealthBatchId: input.batchId,
          stringHealthLevelList: input.levels.join(','),
        })
        if (seq !== treeSeq.current) return
        const nodes = body.data ?? []
        setTree(nodes)
        setTreeTotal(num(body.total))
        const treeNodes = toTreeNodes(nodes)
        setExpanded(new Set(collectExpandedKeys(treeNodes)))
        const next =
          (input.preferredUuid ? findStationByKey(treeNodes, input.preferredUuid) : undefined) ??
          findStation(treeNodes, false)
        if (next) {
          const site: SelectedSite = {
            name: next.regionname,
            pathDesc: next.pathDesc,
            uuid: next.uuid,
          }
          setSelectedSite(site)
          void loadAnalysis(site, input.type, input.batchId, input.levels)
        } else {
          setSelectedSite(null)
          clearAnalysis()
        }
      } catch (error) {
        if (seq === treeSeq.current) {
          setTree([])
          setTreeTotal(0)
          setExpanded(new Set())
          setTreeError(errorMessage(error))
          setSelectedSite(null)
          clearAnalysis()
        }
      } finally {
        if (seq === treeSeq.current) setTreeLoading(false)
      }
    },
    [clearAnalysis, loadAnalysis]
  )

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      try {
        const dict = await getPvTypeDict()
        if (!cancelled) {
          const list = dict?.valueList ?? []
          if (list.length > 0) {
            setDictTypes(
              list.map((item) => ({ label: item.desc, value: item.code as PvTypeKey }))
            )
            setPvTypeDesc(
              Object.fromEntries(list.map((item) => [item.code, item.desc])) as Record<
                string,
                string
              >
            )
          }
        }
      } catch {
        // 字典失败时使用本地兜底文案
      }

      try {
        const list = await getStringHealthBatchList()
        if (!cancelled) setBatches((list ?? []).filter(Boolean))
      } catch {
        if (!cancelled) setBatches([])
      }

      if (!cancelled) await loadTree({ type: 'NORMAL', batchId: '', levels: [] })
    })()
    return () => {
      cancelled = true
    }
  }, [loadTree])

  const visibleTree = useMemo(
    () => filterTree(toTreeNodes(tree), stationKeyword.trim().toLowerCase()),
    [stationKeyword, tree]
  )

  const treeTip = useMemo(() => {
    if (selectedLevels.length > 0) {
      const labels = selectedLevels
        .map((level) => HEALTH_LEVELS[level]?.label ?? level)
        .join('、')
      return `状态为${labels}的组串数量：${treeTotal}`
    }
    return `异常组串数量：${treeTotal}`
  }, [selectedLevels, treeTotal])

  const selectedBatch = useMemo(
    () => batches.find((batch) => batch.id === batchId),
    [batchId, batches]
  )

  const kpis = useMemo(() => {
    const data = analysis
    const install = num(data?.installCapacity)
    const capacity = num(data?.totalCapacity)
    const mismatch = Boolean(data) && Math.abs(install - capacity) > 1
    return [
      { danger: mismatch, label: '装机容量', unit: 'kWp', value: data ? fixed(install) : '-' },
      {
        danger: mismatch,
        label: '组串容量',
        unit: 'kWp',
        value: data ? fixed(capacity) : '-',
      },
      {
        danger: false,
        label: '组串数量',
        unit: '个',
        value: data ? String(num(data.totalQuantity)) : '-',
      },
      {
        danger: false,
        label: '组串最高满发小时数',
        unit: 'h',
        value: data ? fixed(data.serviceHoursMax) : '-',
      },
      {
        danger: false,
        label: '组串平均满发小时数',
        unit: 'h',
        value: data ? fixed(data.serviceHoursAvg) : '-',
      },
    ]
  }, [analysis])

  const typeCards = useMemo(
    () =>
      PV_TYPE_KEYS.map((key) => {
        const field = PV_TYPE_FIELDS[key]
        const record = (analysis ?? {}) as Record<string, unknown>
        return {
          capacity: analysis ? fixed(record[`${field}Capacity`]) : '-',
          count: analysis ? num(record[`${field}Quantity`]) : 0,
          key,
          label: pvTypeDesc[key] ?? PV_TYPES[key].label,
          levels:
            key === 'NORMAL'
              ? HEALTH_LEVEL_KEYS.map((level) => ({
                  ...HEALTH_LEVELS[level]!,
                  count: analysis ? num(record[`${LEVEL_FIELDS[level]}Quantity`]) : 0,
                  key: level,
                }))
              : [],
        }
      }),
    [analysis, pvTypeDesc]
  )

  /** 组串按「运维可行性 -> 逆变器」两级分组，与源站一致 */
  const pvSections = useMemo<PvSection[]>(() => {
    const rows = analysis?.list ?? []
    const grouped = new Map<string, Map<string, InverterGroup>>()
    for (const row of rows) {
      const type = String(row.pvType ?? 'NORMAL')
      if (!grouped.has(type)) grouped.set(type, new Map())
      const byInverter = grouped.get(type)!
      const sn = String(row.sn ?? row.devName ?? '')
      if (!byInverter.has(sn)) {
        byInverter.set(sn, { devName: String(row.devName ?? sn), items: [], sn })
      }
      byInverter.get(sn)!.items.push(row)
    }
    return [...grouped.entries()]
      .sort(
        (a, b) =>
          PV_TYPE_KEYS.indexOf(a[0] as PvTypeKey) - PV_TYPE_KEYS.indexOf(b[0] as PvTypeKey)
      )
      .map(([type, byInverter]) => ({
        inverters: [...byInverter.values()]
          .map((inverter) => ({
            ...inverter,
            items: [...inverter.items].sort((a, b) =>
              String(a.pvIndex ?? '').localeCompare(String(b.pvIndex ?? ''), 'zh-CN', {
                numeric: true,
              })
            ),
          }))
          .sort((a, b) => a.devName.localeCompare(b.devName, 'zh-CN', { numeric: true })),
        key: type,
        title: pvTypeDesc[type] ?? PV_TYPES[type as PvTypeKey]?.label ?? type,
      }))
  }, [analysis, pvTypeDesc])

  const flatRows = analysis?.list ?? []
  const pages = Math.max(1, Math.ceil(flatRows.length / PAGE_SIZE))
  const pageRows = flatRows.slice((analysisPage - 1) * PAGE_SIZE, analysisPage * PAGE_SIZE)

  const emptyHint = useMemo(() => {
    if (!selectedSite) return '请选择左侧电站查看组串数据'
    if (analysisLoading) return '组串数据加载中…'
    if (!analysis) return '组串数据加载失败，请稍后重试'
    return num(analysis.totalQuantity) === 0
      ? '该批次暂无该电站的组串数据'
      : '当前筛选条件下暂无组串数据'
  }, [analysis, analysisLoading, selectedSite])

  const error = treeError ?? analysisError

  const reloadWith = (overrides: {
    batchId?: string
    levels?: StringHealthLevelKey[]
    preferredUuid?: string
    type?: PvTypeKey
  }) => {
    const type = overrides.type ?? activeType
    const nextBatch = overrides.batchId ?? batchId
    const levels = overrides.levels ?? selectedLevels
    const preferredUuid = overrides.preferredUuid ?? selectedSite?.uuid
    void loadTree({ type, batchId: nextBatch, levels, preferredUuid })
  }

  const handleTypeChange = (type: PvTypeKey) => {
    if (type === activeType) return
    setActiveType(type)
    setAnalysisPage(1)
    reloadWith({ type })
  }

  const handleBatchChange = (nextBatch: string) => {
    setBatchOpen(false)
    if (nextBatch === batchId) return
    setBatchId(nextBatch)
    setAnalysisPage(1)
    reloadWith({ batchId: nextBatch })
  }

  const handleToggleLevel = (level: StringHealthLevelKey) => {
    const levels = selectedLevels.includes(level)
      ? selectedLevels.filter((item) => item !== level)
      : [...selectedLevels, level]
    setSelectedLevels(levels)
    setAnalysisPage(1)
    reloadWith({ levels })
  }

  const handleToggleNode = (key: string) => {
    setExpanded((prev) => {
      const next = new Set(prev)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })
  }

  const handleSelectStation = (node: AnalysisTreeNode) => {
    const site: SelectedSite = {
      name: node.regionname,
      pathDesc: node.pathDesc,
      uuid: node.uuid,
    }
    setSelectedSite(site)
    setAnalysisPage(1)
    void loadAnalysis(site, activeType, batchId, selectedLevels)
  }

  const handleReset = () => {
    setActiveType('NORMAL')
    setBatchId('')
    setSelectedLevels([])
    setStationKeyword('')
    setBatchOpen(false)
    setAnalysisPage(1)
    void loadTree({
      type: 'NORMAL',
      batchId: '',
      levels: [],
      preferredUuid: selectedSite?.uuid,
    })
  }

  const handleDispatch = () => {
    if (!selectedSite) return
    // 对应源站「我要派单」：跳到异常组串派单页并带上当前电站。
    router.push({
      pathname: '/oam/analysis/string-health',
      params: { defaultSiteId: selectedSite.uuid },
    } as any)
  }

  const columns: DataTableColumn<StringAnalysisStringRow>[] = [
    {
      key: 'devName',
      title: '逆变器',
      width: 150,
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
      key: 'level',
      title: '状态',
      width: 90,
      render: (row) => {
        const style = levelStyleOf(row)
        return (
          <YStack px={8} py={2} rounded={999} bg={style.bgColor as any} self="flex-start">
            <Text fontSize={11} color={style.color as any} numberOfLines={1}>
              {style.label}
            </Text>
          </YStack>
        )
      },
    },
    {
      key: 'score',
      title: '健康分',
      width: 90,
      render: (row) => (
        <Text fontSize={12} color="$color" text="right">
          {formatScore(row.stringHealthScore)}
        </Text>
      ),
    },
    {
      key: 'hours',
      title: '满发小时 h',
      width: 110,
      render: (row) => (
        <Text fontSize={12} color="$color" text="right">
          {num(row.serviceHours).toFixed(2)}
        </Text>
      ),
    },
    {
      key: 'capacity',
      title: '组串容量 kWp',
      width: 130,
      render: (row) => (
        <Text fontSize={12} color="$gray11" text="right">
          {(num(row.stringCapacity) / 1000).toFixed(2)}
        </Text>
      ),
    },
  ]

  return (
    <YStack gap={20} width="100%">
      <PageBreadcrumb pageTitle="电站组串分析" />

      <XStack justify="space-between" items="flex-end" gap={12} flexWrap="wrap">
        <YStack gap={4}>
          <Text fontSize={24} fontWeight="700" color="$color" letterSpacing={-0.4}>
            电站组串分析
          </Text>
          <Text fontSize={13} color="$gray10">
            按批次查看电站组串健康度 · 数据来自 aofeine 运维平台
          </Text>
        </YStack>
        <XStack gap={8} flexWrap="wrap">
          <AppButton size="sm" variant="outline" onPress={handleReset}>
            重置条件
          </AppButton>
          <AppButton size="sm" onPress={() => reloadWith({})} disabled={treeLoading}>
            刷新
          </AppButton>
        </XStack>
      </XStack>

      {error ? (
        <YStack rounded={10} borderWidth={1} borderColor="$red7" bg="$red2" px={14} py={10}>
          <Text fontSize={13} color="$red10">
            {error}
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
          width={wide ? 340 : '100%'}
          rounded={14}
          borderWidth={1}
          borderColor="$borderColor"
          bg="$backgroundStrong"
          p={14}
          gap={12}
        >
          <ScrollView horizontal showsHorizontalScrollIndicator={false}>
            <XStack gap={6}>
              {pvTypeTabs.map((item) => {
                const active = item.value === activeType
                return (
                  <Pressable key={item.value} onPress={() => handleTypeChange(item.value)}>
                    <YStack
                      px={12}
                      py={8}
                      rounded={8}
                      borderWidth={1}
                      borderColor={active ? '$blue9' : 'transparent'}
                      bg={active ? '$blue3' : 'transparent'}
                    >
                      <Text
                        fontSize={12}
                        fontWeight={active ? '600' : '400'}
                        color="$color"
                        numberOfLines={1}
                      >
                        {item.label}
                      </Text>
                    </YStack>
                  </Pressable>
                )
              })}
            </XStack>
          </ScrollView>

          <YStack gap={6}>
            <Text fontSize={12} color="$gray10">
              选择批次
            </Text>
            <Pressable onPress={() => setBatchOpen((open) => !open)}>
              <XStack
                items="center"
                justify="space-between"
                gap={8}
                borderWidth={1}
                borderColor="$borderColor"
                rounded={8}
                px={12}
                py={10}
                bg="$background"
              >
                <Text flex={1} minW={0} fontSize={13} color="$color" numberOfLines={1}>
                  {selectedBatch ? batchLabel(selectedBatch) : '全部批次（默认最新）'}
                </Text>
                <Text fontSize={11} color="$gray10">
                  {batchOpen ? '▴' : '▾'}
                </Text>
              </XStack>
            </Pressable>
            {batchOpen ? (
              <YStack
                borderWidth={1}
                borderColor="$borderColor"
                rounded={8}
                bg="$backgroundStrong"
                maxH={220}
                overflow="hidden"
              >
                <ScrollView nestedScrollEnabled>
                  <Pressable onPress={() => handleBatchChange('')}>
                    <XStack
                      px={12}
                      py={9}
                      bg={batchId === '' ? '$blue3' : 'transparent'}
                    >
                      <Text fontSize={12} color="$color">
                        全部批次（默认最新）
                      </Text>
                    </XStack>
                  </Pressable>
                  {batches.map((batch) => (
                    <Pressable key={batch.id} onPress={() => handleBatchChange(batch.id)}>
                      <XStack
                        px={12}
                        py={9}
                        bg={batchId === batch.id ? '$blue3' : 'transparent'}
                      >
                        <Text fontSize={12} color="$color" numberOfLines={1}>
                          {batchLabel(batch)}
                        </Text>
                      </XStack>
                    </Pressable>
                  ))}
                  {batches.length === 0 ? (
                    <Text fontSize={12} color="$gray10" p={12}>
                      暂无批次数据
                    </Text>
                  ) : null}
                </ScrollView>
              </YStack>
            ) : null}
          </YStack>

          <YStack gap={6}>
            <Text fontSize={12} color="$gray10">
              组串状态
            </Text>
            <XStack gap={6} flexWrap="wrap">
              {HEALTH_LEVEL_KEYS.map((level) => {
                const style = HEALTH_LEVELS[level]!
                const active = selectedLevels.includes(level)
                return (
                  <Pressable key={level} onPress={() => handleToggleLevel(level)}>
                    <YStack
                      px={10}
                      py={7}
                      rounded={999}
                      borderWidth={1}
                      borderColor={(active ? style.pvColor : '$borderColor') as any}
                      bg={(active ? style.bgColor : 'transparent') as any}
                    >
                      <Text fontSize={12} color={(active ? style.color : '$gray11') as any}>
                        {style.label}
                      </Text>
                    </YStack>
                  </Pressable>
                )
              })}
            </XStack>
          </YStack>

          <YStack gap={6}>
            <Text fontSize={12} color="$gray10">
              电站名称
            </Text>
            <AppInput
              value={stationKeyword}
              onChangeText={setStationKeyword}
              placeholder="请输入电站名称或省市地区"
            />
          </YStack>

          <XStack items="center" justify="space-between" gap={8}>
            <Text flex={1} minW={0} fontSize={11} color="$gray10" numberOfLines={2}>
              {treeTip}
            </Text>
            <AppButton size="sm" variant="outline" onPress={() => reloadWith({})}>
              刷新
            </AppButton>
          </XStack>

          <ScrollView
            style={{ maxHeight: wide ? 560 : 320 }}
            nestedScrollEnabled
            showsVerticalScrollIndicator
          >
            {treeLoading ? (
              <Text fontSize={13} color="$gray10" p={8}>
                加载中…
              </Text>
            ) : visibleTree.length === 0 ? (
              <Text fontSize={13} color="$gray10" p={8}>
                暂无电站数据
              </Text>
            ) : (
              <TreeBranch
                depth={0}
                expanded={expanded}
                forceOpen={Boolean(stationKeyword.trim())}
                nodes={visibleTree}
                onSelect={handleSelectStation}
                onToggle={handleToggleNode}
                selectedUuid={selectedSite?.uuid}
              />
            )}
          </ScrollView>
        </YStack>

        <YStack flex={1} minW={0} width="100%" gap={16}>
          <XStack flexWrap="wrap" gap={12} width="100%">
            {kpis.map((item) => (
              <Metric
                key={item.label}
                danger={item.danger}
                label={item.label}
                unit={item.unit}
                value={item.value}
              />
            ))}
          </XStack>

          <XStack flexWrap="wrap" gap={12} width="100%">
            {typeCards.map((card) => {
              const active = activeType === card.key
              return (
                <Pressable
                  key={card.key}
                  onPress={() => handleTypeChange(card.key)}
                  style={{ flex: 1, minWidth: 150 }}
                >
                  <YStack
                    flex={1}
                    rounded={14}
                    borderWidth={1}
                    borderColor={active ? '$blue9' : '$borderColor'}
                    bg="$backgroundStrong"
                    p={14}
                    gap={8}
                  >
                    <XStack items="center" justify="space-between" gap={8}>
                      <Text fontSize={14} fontWeight="600" color="$color" numberOfLines={1}>
                        {card.label}
                      </Text>
                      {active ? (
                        <YStack
                          width={20}
                          height={20}
                          rounded={999}
                          bg="$blue9"
                          items="center"
                          justify="center"
                        >
                          <Text fontSize={11} color="#fff">
                            ✓
                          </Text>
                        </YStack>
                      ) : null}
                    </XStack>
                    <XStack items="baseline" gap={4} flexWrap="wrap">
                      <Text fontSize={22} fontWeight="700" color="$color">
                        {card.count}
                      </Text>
                      <Text fontSize={11} color="$gray10">
                        个
                      </Text>
                      <Text fontSize={15} fontWeight="600" color="$color" ml={6}>
                        {card.capacity}
                      </Text>
                      <Text fontSize={11} color="$gray10">
                        kWp
                      </Text>
                    </XStack>
                    {card.levels.length > 0 ? (
                      <XStack gap={4}>
                        {card.levels.map((level) => (
                          <YStack key={level.key} flex={1} minW={0} gap={4}>
                            <Text fontSize={10} color="$gray10" numberOfLines={1}>
                              {level.label}:{level.count}
                            </Text>
                            <YStack height={4} rounded={2} bg={level.pvColor as any} />
                          </YStack>
                        ))}
                      </XStack>
                    ) : null}
                  </YStack>
                </Pressable>
              )
            })}
          </XStack>

          <XStack
            justify="space-between"
            items="flex-end"
            gap={12}
            flexWrap="wrap"
            width="100%"
          >
            <YStack flex={1} minW={0} gap={3}>
              <Text fontSize={18} fontWeight="700" color="$color" numberOfLines={1}>
                {selectedSite?.name ?? '未选择电站'}
              </Text>
              <Text fontSize={12} color="$gray10" numberOfLines={2}>
                {analysis
                  ? `统计批次 ${display(analysis.countStartTime)} 至 ${display(
                      analysis.countEndTime
                    )} · 逆变器 ${num(analysis.totalCount)} 台 · 组串 ${num(
                      analysis.totalQuantity
                    )} 条`
                  : '请选择左侧电站查看组串数据'}
              </Text>
            </YStack>
            <XStack gap={8} flexWrap="wrap">
              <AppButton
                size="sm"
                variant={view === 'inverter' ? 'primary' : 'outline'}
                onPress={() => setView('inverter')}
              >
                逆变器视图
              </AppButton>
              <AppButton
                size="sm"
                variant={view === 'table' ? 'primary' : 'outline'}
                onPress={() => setView('table')}
              >
                组串明细
              </AppButton>
              <AppButton size="sm" onPress={handleDispatch} disabled={!selectedSite}>
                我要派单
              </AppButton>
            </XStack>
          </XStack>

          {analysisLoading ? (
            <Text fontSize={12} color="$blue10">
              组串数据加载中…
            </Text>
          ) : null}

          {pvSections.length > 0 ? (
            <XStack gap={10} flexWrap="wrap" items="center">
              <Text fontSize={11} color="$gray10">
                图例：
              </Text>
              {HEALTH_LEVEL_KEYS.map((level) => {
                const style = HEALTH_LEVELS[level]!
                return (
                  <XStack key={level} items="center" gap={3}>
                    <YStack width={8} height={8} rounded={2} bg={style.pvColor as any} />
                    <Text fontSize={11} color="$gray10">
                      {style.label}
                    </Text>
                  </XStack>
                )
              })}
              <XStack items="center" gap={3}>
                <YStack
                  width={8}
                  height={8}
                  rounded={2}
                  bg={PV_TYPES.GIVE_UP_TREATMENT.pvColor as any}
                />
                <Text fontSize={11} color="$gray10">
                  无法处理型
                </Text>
              </XStack>
            </XStack>
          ) : null}

          {view === 'inverter' ? (
            pvSections.length > 0 ? (
              <YStack gap={16}>
                {pvSections.map((section) => (
                  <YStack key={section.key} gap={10}>
                    {pvSections.length > 1 ? (
                      <Text fontSize={14} fontWeight="600" color="$color">
                        {section.title}
                      </Text>
                    ) : null}
                    <XStack flexWrap="wrap" gap={12} width="100%">
                      {section.inverters.map((inverter) => (
                        <YStack
                          key={`${section.key}-${inverter.sn}`}
                          flex={1}
                          minW={260}
                          rounded={14}
                          borderWidth={1}
                          borderColor="$borderColor"
                          bg="$backgroundStrong"
                          p={12}
                          gap={8}
                        >
                          <XStack items="center" justify="space-between" gap={8}>
                            <YStack flex={1} minW={0}>
                              <Text
                                fontSize={14}
                                fontWeight="600"
                                color="$color"
                                numberOfLines={1}
                              >
                                {inverter.devName || inverter.sn}
                              </Text>
                              <Text fontSize={11} color="$gray10" numberOfLines={1}>
                                {inverter.sn} · {inverter.items.length} 串
                              </Text>
                            </YStack>
                          </XStack>
                          <XStack flexWrap="wrap" gap={4}>
                            {inverter.items.map((item) => (
                              <StringChip
                                key={item.id || `${inverter.sn}-${item.pvIndex ?? ''}`}
                                row={item}
                              />
                            ))}
                          </XStack>
                        </YStack>
                      ))}
                    </XStack>
                  </YStack>
                ))}
              </YStack>
            ) : (
              <YStack
                rounded={14}
                borderWidth={1}
                borderColor="$borderColor"
                bg="$backgroundStrong"
                p={28}
                items="center"
                gap={6}
              >
                <Text fontSize={14} color="$gray10" text="center">
                  {emptyHint}
                </Text>
              </YStack>
            )
          ) : flatRows.length > 0 ? (
            <YStack
              rounded={14}
              borderWidth={1}
              borderColor="$borderColor"
              bg="$backgroundStrong"
              overflow="hidden"
            >
              <DataTable columns={columns} rows={pageRows} />
              <YStack px={14} py={12} borderTopWidth={1} borderColor="$borderColor">
                <TablePager
                  loading={analysisLoading}
                  onNext={() => setAnalysisPage((page) => Math.min(page + 1, pages))}
                  onPrev={() => setAnalysisPage((page) => Math.max(page - 1, 1))}
                  page={Math.min(analysisPage, pages)}
                  pageSize={PAGE_SIZE}
                  pages={pages}
                  total={flatRows.length}
                />
              </YStack>
            </YStack>
          ) : (
            <YStack
              rounded={14}
              borderWidth={1}
              borderColor="$borderColor"
              bg="$backgroundStrong"
              p={28}
              items="center"
              gap={6}
            >
              <Text fontSize={14} color="$gray10" text="center">
                {emptyHint}
              </Text>
            </YStack>
          )}

          <Text fontSize={11} color="$gray9" lineHeight={18}>
            健康分按 80/60/40/20 分档为优/良/中/可/差；无法处理型组串统一以灰色展示。组串容量单位为
            W，表格已换算为 kWp。
          </Text>
        </YStack>
      </XStack>
    </YStack>
  )
}
