import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useLocalSearchParams } from 'expo-router'
import { Search } from 'lucide-react-native'
import { useWindowDimensions } from 'react-native'
import {
  Button,
  ScrollView,
  Spinner,
  Text,
  useTheme,
  XStack,
  YStack,
} from 'tamagui'

import { DataTable, type DataTableColumn } from '@/components/DataTable'
import { PageShell } from '@/components/PageShell'
import { TablePager } from '@/components/TablePager'
import { AppModal } from '@/components/kit/Modal'
import { EmptyState } from '@/components/kit/EmptyState'
import { FormItem } from '@/components/kit/FormItem'
import { KitProgress } from '@/components/kit/Progress'
import { Statistic } from '@/components/kit/Statistic'
import { Tag, type TagVariant } from '@/components/kit/Tag'
import {
  CardBox,
  FilterCard,
  FilterGrid,
  FilterRow,
  TableCard,
} from '@/components/kit/TableShell'
import { TableToolbar } from '@/components/kit/TableToolbar'
import { RefreshIcon } from '@/components/kit/ToolbarIcons'
import { Tooltip } from '@/components/kit/Tooltip'
import { Checkbox } from '@/components/form/Checkbox'
import { AppInput } from '@/components/form/Input'
import { AppSelect } from '@/components/form/Select'
import { AppTextArea } from '@/components/form/TextArea'
import { Alert } from '@/components/ui/Alert'
import { AppButton } from '@/components/ui/Button'
import { useTemplateConfig } from '@/context/TemplateConfigContext'
import { getStationPage, type StationRow } from '@/lib/api/station'
import {
  getStringAnalysisAreaTree,
  type StringAnalysisAreaNode,
} from '@/lib/api/string-analysis'
import {
  createWorkOrderStringHealth,
  getStringHealthBatchList,
  getStringHealthPage,
  type StringHealthBatch,
  type StringHealthOverview,
  type StringHealthRow,
} from '@/lib/api/string-health'
import { gray } from '@/theme/colors'

/**
 * 异常组串派单（组串健康度）
 *
 * 结构对照参考页 `Analysis/StringHealth/:defaultSiteId`（gfgj.aofeine.com）：
 * 左侧「选择电站」区域树 + 右侧「等级统计 → 筛选卡 → 表格卡」，派单使用 `AppModal`。
 *
 * 左栏与「电站组串分析」共用同一个区域树接口：
 * `GET /aofei-power-station/PowerStation/power_station/v3/getAreaTreePowerStationList`
 * 未传 `stringHealthLevelList` 时，节点 `count` 与顶层 `total` 都是「异常组串数量」，
 * 其中 `total` 即左栏提示条上的数字（随批次变化）。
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

/* -------------------------------------------------------------------------- */
/* 区域树（与「电站组串分析」同一个 v3 接口）                                   */
/* -------------------------------------------------------------------------- */

/** children 为空即电站（叶子） */
function isStationNode(node: StringAnalysisAreaNode) {
  return !node.children || node.children.length === 0
}

function nodeName(node: StringAnalysisAreaNode) {
  return String(node.regionname ?? '').trim() || '未命名电站'
}

/** 按名称过滤区域树：命中的节点保留整棵子树，否则按子节点命中保留父节点 */
function filterAreaNodes(
  nodes: StringAnalysisAreaNode[],
  keyword: string
): StringAnalysisAreaNode[] {
  if (!keyword) return nodes
  const result: StringAnalysisAreaNode[] = []
  for (const node of nodes) {
    const children = filterAreaNodes(node.children ?? [], keyword)
    const selfMatch = nodeName(node).toLowerCase().includes(keyword)
    if (selfMatch) result.push(node)
    else if (children.length > 0) result.push({ ...node, children })
  }
  return result
}

/** 找到某座电站的祖先链（含自身），用于自动展开 */
function findNodePath(
  nodes: StringAnalysisAreaNode[],
  uuid: string,
  trail: StringAnalysisAreaNode[] = []
): StringAnalysisAreaNode[] | null {
  for (const node of nodes) {
    const next = [...trail, node]
    if (node.uuid === uuid && isStationNode(node)) return next
    const found = findNodePath(node.children ?? [], uuid, next)
    if (found) return found
  }
  return null
}

function findStationNode(
  nodes: StringAnalysisAreaNode[],
  uuid: string
): StringAnalysisAreaNode | null {
  const path = findNodePath(nodes, uuid)
  return path ? path[path.length - 1] : null
}

/** 默认选中：参考页 `selectFirstLeaf` 的第一座电站 */
function firstStationNode(nodes: StringAnalysisAreaNode[]): StringAnalysisAreaNode | null {
  for (const node of nodes) {
    if (isStationNode(node)) return node
    const found = firstStationNode(node.children ?? [])
    if (found) return found
  }
  return null
}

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

/* -------------------------------------------------------------------------- */
/* 轻量图标 / 图标按钮（与电站清洗分析左栏同一套）                              */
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
      <Button
        unstyled
        width={24}
        height={24}
        items="center"
        justify="center"
        rounded={4}
        cursor="pointer"
        aria-label={label}
        hoverStyle={{ bg: '$backgroundHover' }}
        pressStyle={{ opacity: 0.6 }}
        onPress={onPress}
      >
        {children}
      </Button>
    </Tooltip>
  )
}

/* -------------------------------------------------------------------------- */
/* 左侧电站树                                                                  */
/* 与「电站清洗分析」左栏同一套行样式：缩进 + 展开箭头 + 复选外观的单选行；      */
/* kit 无 Tree，用递归行手写。只有电站（叶子）可选，同一时刻只能选中一座电站。    */
/* 节点右侧红框数字为该区域 / 电站的异常组串数（接口 count 字段）。               */
/* -------------------------------------------------------------------------- */

function TreeRow({
  branch,
  count,
  depth,
  onPress,
  open,
  selected = false,
  title,
}: {
  branch: boolean
  count?: number
  depth: number
  onPress: () => void
  open: boolean
  selected?: boolean
  title: string
}) {
  return (
    <XStack
      width="100%"
      items="center"
      gap={6}
      py={5}
      pr={8}
      pl={8 + depth * 14}
      rounded={6}
      bg={(selected ? '$blue3' : 'transparent') as never}
      hoverStyle={{ bg: (selected ? '$blue3' : '$backgroundHover') as never }}
      cursor="pointer"
      onPress={onPress}
    >
      <XStack width={12} items="center" justify="center">
        <Text fontSize={10} lineHeight={14} color="$gray9">
          {branch ? (open ? '▾' : '▸') : '·'}
        </Text>
      </XStack>

      {/* 复选外观仅表示当前选中项；点击行即切换，不存在多选状态 */}
      <XStack pointerEvents="none">
        <Checkbox checked={selected} onChange={() => undefined} />
      </XStack>

      <Text
        flex={1}
        minW={0}
        fontSize={13}
        lineHeight={20}
        fontWeight={selected ? '600' : '400'}
        color={(selected ? '$blue10' : '$color') as never}
        numberOfLines={2}
      >
        {title}
      </Text>

      {count && count > 0 ? (
        <XStack
          minW={20}
          height={18}
          px={5}
          items="center"
          justify="center"
          rounded={4}
          bg="$red5"
          borderWidth={1}
          borderColor="$red9"
        >
          <Text fontSize={12} lineHeight={16} color="$red10">
            {count}
          </Text>
        </XStack>
      ) : null}
    </XStack>
  )
}

/** 左侧电站树：省 → 市 → 电站（节点来自区域树接口，叶子为电站） */
function StationTree({
  depth = 0,
  expanded,
  forceOpen,
  nodes,
  onSelect,
  onToggle,
  selectedUuid,
}: {
  depth?: number
  expanded: Set<string>
  forceOpen: boolean
  nodes: StringAnalysisAreaNode[]
  onSelect: (node: StringAnalysisAreaNode) => void
  onToggle: (key: string) => void
  selectedUuid: string
}) {
  return (
    <YStack width="100%">
      {nodes.map((node) => {
        const branch = !isStationNode(node)
        const open = forceOpen || expanded.has(node.uuid)
        const selected = isStationNode(node) && node.uuid === selectedUuid
        return (
          <YStack key={node.uuid} width="100%">
            <TreeRow
              branch={branch}
              count={Number(node.count ?? 0)}
              depth={depth}
              onPress={() => {
                // 省 / 市只展开收起；选中态只落在电站上
                if (branch) onToggle(node.uuid)
                else onSelect(node)
              }}
              open={open}
              selected={selected}
              title={nodeName(node)}
            />
            {branch && open ? (
              <StationTree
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
    </YStack>
  )
}

export default function StringHealthPage() {
  const { height, width } = useWindowDimensions()
  const wide = width >= 900
  /** 左栏宽度 / 树可视高度与「电站清洗分析」一致 */
  const asideWidth = width < 1200 ? 250 : 280
  const treeMaxHeight = Math.max(height - 340, 320)
  const { brandColor } = useTemplateConfig()
  const theme = useTheme()
  const iconColor = (theme.gray9?.get?.() as string | undefined) ?? brandColor ?? gray[600]

  /* -------------------------------- 电站 -------------------------------- */

  const params = useLocalSearchParams<{ defaultSiteId?: string | string[] }>()
  const defaultSiteId = useMemo(() => {
    const raw = params.defaultSiteId
    const value = Array.isArray(raw) ? raw[0] : raw
    return String(value ?? '').trim()
  }, [params.defaultSiteId])

  /** 区域电站树（省 / 市 / 电站，节点 count 为异常组串数） */
  const [areaNodes, setAreaNodes] = useState<StringAnalysisAreaNode[]>([])
  /** 顶层 total：左栏「异常组串数量」，与参考页同源 */
  const [treeTotal, setTreeTotal] = useState(0)
  const [treeLoading, setTreeLoading] = useState(true)
  const [treeError, setTreeError] = useState<null | string>(null)
  const [expandedKeys, setExpandedKeys] = useState<Set<string>>(() => new Set())
  const [stationKeyword, setStationKeyword] = useState('')
  const [stationUuid, setStationUuid] = useState('')

  /** 电站列表仅用于派单弹窗回填「工作负责人」 */
  const [stations, setStations] = useState<StationRow[]>([])

  const treeSeq = useRef(0)
  const stationUuidRef = useRef('')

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
  const [dispatchError, setDispatchError] = useState<null | string>(null)
  const [dispatching, setDispatching] = useState(false)

  const requestRef = useRef(0)

  const selectedStation = useMemo(
    () => stations.find((station) => station.uuid === stationUuid) ?? null,
    [stationUuid, stations]
  )

  const searching = stationKeyword.trim().length > 0

  const visibleTree = useMemo(
    () => filterAreaNodes(areaNodes, stationKeyword.trim().toLowerCase()),
    [areaNodes, stationKeyword]
  )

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

  /** 参考页 tip：区域树接口顶层 total（随批次变化） */
  const abnormalCount = treeTotal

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
    try {
      const body = await getStationPage({ current: 1, pageSize: 500 })
      setStations(body.data ?? [])
    } catch {
      // 仅用于「工作负责人」回填，失败不影响左侧电站树
      setStations([])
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

  /**
   * 左侧区域树 + 「异常组串数量」。
   * 与参考页一致：`areaLevel=2&stringHealthBatchId=<批次>`，不传等级过滤，
   * 接口顶层 `total` 即异常组串总数，节点 `count` 为该区域/电站的异常组串数。
   */
  const loadAreaTree = useCallback(
    async (batch: string, preferredUuid?: string) => {
      if (!batch) {
        setTreeLoading(false)
        return
      }
      const seq = treeSeq.current + 1
      treeSeq.current = seq
      setTreeLoading(true)
      setTreeError(null)
      try {
        const body = await getStringAnalysisAreaTree({
          areaLevel: 2,
          stringHealthBatchId: batch,
        })
        if (treeSeq.current !== seq) return
        const nodes = Array.isArray(body.data) ? body.data : []
        setAreaNodes(nodes)
        setTreeTotal(Number(body.total ?? 0))

        // 默认选中：当前电站 > 路由参数 defaultSiteId > 第一座电站（参考页 selectFirstLeaf）
        const current = preferredUuid || stationUuidRef.current
        const keep = current ? findStationNode(nodes, current) : null
        const target =
          keep ??
          (defaultSiteId ? findStationNode(nodes, defaultSiteId) : null) ??
          firstStationNode(nodes)

        if (target) {
          const path = findNodePath(nodes, target.uuid) ?? [target]
          setExpandedKeys((prev) => {
            const next = new Set(prev)
            for (const node of path.slice(0, -1)) next.add(node.uuid)
            return next
          })
          stationUuidRef.current = target.uuid
          setStationUuid(target.uuid)
        } else {
          stationUuidRef.current = ''
          setStationUuid('')
        }
      } catch (err) {
        if (treeSeq.current !== seq) return
        setAreaNodes([])
        setTreeTotal(0)
        setTreeError(errorMessage(err))
      } finally {
        if (treeSeq.current === seq) setTreeLoading(false)
      }
    },
    [defaultSiteId]
  )

  useEffect(() => {
    void loadStations()
    void loadBatches()
  }, [loadBatches, loadStations])

  /* 批次变化 → 重新拉区域树与异常组串数量（并保持当前电站，找不到则回退第一座） */
  useEffect(() => {
    if (!batchId) {
      setTreeLoading(false)
      setAreaNodes([])
      setTreeTotal(0)
      return
    }
    void loadAreaTree(batchId)
  }, [batchId, loadAreaTree])

  const load = useCallback(
    async (
      nextPage: number,
      siteUuid: string,
      batch: string,
      levelFilter: HealthLevel[],
      size: number
    , options?: { append?: boolean }) => {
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
        const pagedList = data?.list ?? []
        if (options?.append) setRows((prev) => [...prev, ...pagedList])
        else setRows(pagedList)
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

  const selectStation = useCallback((node: StringAnalysisAreaNode) => {
    if (!isStationNode(node)) return
    stationUuidRef.current = node.uuid
    setStationUuid(node.uuid)
    setPage(1)
  }, [])

  /** 省 / 市节点只负责展开、收起；选中态只落在电站上，同一时刻仅一座电站 */
  const toggleNode = useCallback((key: string) => {
    setExpandedKeys((prev) => {
      const next = new Set(prev)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })
  }, [])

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

  const goPage = (next: number, append = false) => {
    if (!stationUuid || !batchId) return
    const pages = Math.max(1, Math.ceil(total / pageSize))
    if (next < 1 || next > pages || loading) return
    void load(next, stationUuid, batchId, appliedLevels, pageSize, { append })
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
    setDispatchError(null)
    setDispatchOpen(true)
  }

  const closeDispatch = () => {
    if (dispatching) return
    setDispatchOpen(false)
    setOwnerError(null)
    setDispatchError(null)
  }

  /** 自动单：把选中的异常组串合并成一张组串维护工单（多任务）。 */
  const submitDispatch = async () => {
    if (dispatching) return
    if (!dispatchOwner.trim()) {
      setOwnerError('请选择工作负责人')
      return
    }
    const ids = dispatchTargets
      .map((row) => String(row.id ?? ''))
      .filter((id) => id.length > 0)
    if (ids.length === 0) {
      setDispatchError('选中的异常组串缺少 id，无法生成工单')
      return
    }
    const count = ids.length
    const title = dispatchTitle.trim() || '异常组串处理工单'
    const owner = dispatchOwner.trim()
    const receiver = dispatchReceiver.trim()
    setDispatching(true)
    setDispatchError(null)
    try {
      await createWorkOrderStringHealth({
        operationMan: receiver || undefined,
        remark: dispatchRemark.trim() || undefined,
        responsiblePerson: owner,
        siteUuid: stationUuid || undefined,
        stringHealthBatchId: batchId || undefined,
        stringHealthIdList: ids,
        workOrderName: title,
      })
      setDispatchOpen(false)
      setOwnerError(null)
      setSelectedIds(new Set())
      setNotice(
        `已生成工单「${title}」：包含 ${count} 个组串任务，工作负责人 ${owner}${
          receiver ? `，接单人 ${receiver}` : ''
        }。`
      )
    } catch (err) {
      setDispatchError(
        err instanceof Error && err.message.trim()
          ? `生成工单失败：${err.message}`
          : '生成工单失败，请稍后重试'
      )
    } finally {
      setDispatching(false)
    }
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
        {/* 左侧：选择电站（与「电站清洗分析」同一套左栏） */}
        <CardBox
          width={wide ? asideWidth : '100%'}
          p={12}
          gap={10}
          shrink={0}
        >
          <XStack width="100%" items="center" justify="space-between" gap={8}>
            <Text fontSize={18} fontWeight="600" color="$color">
              选择电站
            </Text>
            <XStack items="center" gap={2}>
              <IconAction
                label="刷新"
                onPress={() => {
                  void loadAreaTree(batchId, stationUuidRef.current)
                  refreshRows()
                }}
              >
                <RefreshIcon color={iconColor} size={16} />
              </IconAction>
            </XStack>
          </XStack>

          <AppInput
            value={stationKeyword}
            onChangeText={setStationKeyword}
            placeholder="请输入查询"
            allowClear
            prefix={<Search color={iconColor} size={14} strokeWidth={1.75} />}
          />

          <XStack
            bg="$yellow5"
            borderWidth={1}
            borderColor="$yellow9"
            px={10}
            py={5}
            rounded={4}
          >
            <Text fontSize={14} color="$yellow10">
              异常组串数量：
              <Text fontSize={14} fontWeight="600" color="$yellow10">
                {abnormalCount}
              </Text>{' '}
              个
            </Text>
          </XStack>

          {treeError ? (
            <YStack gap={6}>
              <Text fontSize={12} color="$red10">
                {treeError}
              </Text>
              <AppButton
                size="sm"
                variant="outline"
                onPress={() => void loadAreaTree(batchId, stationUuidRef.current)}
              >
                重新加载电站
              </AppButton>
            </YStack>
          ) : null}

          <ScrollView
            width="100%"
            maxH={wide ? treeMaxHeight : 320}
            showsVerticalScrollIndicator={false}
            nestedScrollEnabled
          >
            {treeLoading ? (
              <YStack width="100%" items="center" py={24}>
                <Spinner size="small" color="$gray9" />
              </YStack>
            ) : visibleTree.length === 0 ? (
              <EmptyState text="暂无电站" compact />
            ) : (
              <StationTree
                expanded={expandedKeys}
                forceOpen={searching}
                nodes={visibleTree}
                onSelect={selectStation}
                onToggle={toggleNode}
                selectedUuid={stationUuid}
              />
            )}
          </ScrollView>
        </CardBox>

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
              loadedCount={rows.length}
                onLoadMore={() => goPage(page + 1, true)}
                onPageChange={goPage}
              onPageSizeChange={setPageSize}
            />
          </TableCard>
        </YStack>
      </YStack>

      {/* 一键派单（自动生成工单） */}
      <AppModal
        open={dispatchOpen}
        onClose={closeDispatch}
        title="一键派单"
        width={520}
        footer={
          <XStack gap={8} justify="flex-end">
            <AppButton variant="default" disabled={dispatching} onPress={closeDispatch}>
              取消
            </AppButton>
            <AppButton
              variant="primary"
              loading={dispatching}
              onPress={() => void submitDispatch()}
            >
              生成工单
            </AppButton>
          </XStack>
        }
      >
        {dispatchError ? (
          <Alert variant="error" title="生成失败" message={dispatchError} />
        ) : null}

        <Text fontSize={12} color="$gray10" mb={12}>
          一张工单会包含选中的全部组串任务（多任务），生成后可在「组串维护工单」中查看。
        </Text>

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
            {dispatchTargets.length} 个异常组串（{dispatchTargets.length} 个任务）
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
