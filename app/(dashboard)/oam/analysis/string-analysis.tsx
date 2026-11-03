import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useRouter } from 'expo-router'
import { Search } from 'lucide-react-native'
import { useWindowDimensions } from 'react-native'
import { Button, ScrollView, Spinner, Text, useTheme, XStack, YStack } from 'tamagui'

import { PageShell } from '@/components/PageShell'
import { TableTabs } from '@/components/kit/TableTabs'
import { CardBox } from '@/components/kit/TableShell'
import { EmptyState } from '@/components/kit/EmptyState'
import { FormItem } from '@/components/kit/FormItem'
import { Statistic } from '@/components/kit/Statistic'
import { Tooltip } from '@/components/kit/Tooltip'
import { AppInput } from '@/components/form/Input'
import { AppSelect } from '@/components/form/Select'
import { Checkbox } from '@/components/form/Checkbox'
import { ErrorState } from '@/components/kit/ErrorState'
import { Alert } from '@/components/ui/Alert'
import { AppButton } from '@/components/ui/Button'
import { RefreshIcon } from '@/components/kit/ToolbarIcons'
import { useTemplateConfig } from '@/context/TemplateConfigContext'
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

/**
 * 电站组串分析 —— 对照 aofeine-yz
 * `src/views/oam/analysis/string-analysis/index.vue` 重写。
 *
 * 参考页不是表格页，而是「左侧电站树 + 右侧组串看板」工作台：
 * Page(电站组串分析)
 * ├─ 左卡片(330)：运维可行性 Tabs → 选择批次 / 组串状态 →
 * │   选择电站(标题 + 刷新 / 搜索 / 异常组串提示 / 默认折叠的单选省·市·电站树，
 * │   与「电站清洗分析」左栏保持同一套 UI，同一时刻只能选中一个电站)
 * └─ 右内容：5 个指标卡 → 3 个运维可行性卡片 → 电站名 + 我要派单 →
 *     按「运维可行性 → 逆变器」分组的组串色块
 *
 * 参考页没有图表 / 明细表 / 图例 / 页脚说明，因此这里不引入 DataTable、
 * TablePager、ChartCard，也不添加参考页之外的操作按钮。
 */

/** 明细接口按逆变器分页；这里一次拉全，再按运维可行性 / 逆变器分组。 */
const DETAIL_PAGE_SIZE = 9999

/**
 * 健康等级配色：参考页用 enum.StringAnalysis.stringHealthLevel.* 的具体色值，
 * 本项目按 UI 契约改用 Tamagui 主题 token（差/可/中/良/优 = 红/橙/黄/蓝/绿）。
 */
type LevelStyle = {
  /** 等级条 / 色块边框 */
  bar: string
  /** 色块背景 */
  bg: string
  /** 色块文字 */
  fg: string
  label: string
}

/** 健康等级配色，顺序与源站 enum 一致 */
const HEALTH_LEVELS: Record<StringHealthLevelKey, LevelStyle> = {
  '0': { bar: '$red9', bg: '$red5', fg: '$red10', label: '差' },
  '1': { bar: '$orange9', bg: '$orange5', fg: '$orange10', label: '可' },
  '2': { bar: '$yellow9', bg: '$yellow5', fg: '$yellow10', label: '中' },
  '3': { bar: '$blue9', bg: '$blue3', fg: '$blue10', label: '良' },
  '4': { bar: '$green9', bg: '$green5', fg: '$green10', label: '优' },
}

/** 筛选项顺序：优 -> 差 */
const HEALTH_LEVEL_KEYS: StringHealthLevelKey[] = ['4', '3', '2', '1', '0']

/** 运维可行性配色，与原站 enum.StringAnalysis.pvType.* 对应 */
const PV_TYPES: Record<PvTypeKey, LevelStyle> = {
  GIVE_UP_TREATMENT: {
    bar: '$gray8',
    bg: '$gray3',
    fg: '$gray10',
    label: '无法处理型',
  },
  NORMAL: { bar: '$green9', bg: '$green5', fg: '$green10', label: '正常运维型' },
  WAITING_FOR_RECOVERY: {
    bar: '$purple9',
    bg: '$purple5',
    fg: '$purple10',
    label: '等待恢复型',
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
  return String(value)
}

function formatHours(value: unknown) {
  if (value === null || value === undefined || value === '') return '-'
  return `${value}h`
}

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : '加载失败，请稍后重试'
}

function levelStyleOf(row: StringAnalysisStringRow): LevelStyle {
  if (row.pvType === 'GIVE_UP_TREATMENT') return PV_TYPES.GIVE_UP_TREATMENT
  return (
    HEALTH_LEVELS[String(row.stringHealthLevel ?? '0') as StringHealthLevelKey] ??
    HEALTH_LEVELS['0']
  )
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

/** 所有可展开（有子节点）分支的 key；树默认折叠，仅用于保留用户已展开的节点。 */
function collectBranchKeys(nodes: AnalysisTreeNode[]): string[] {
  const keys: string[] = []
  for (const node of nodes) {
    if (node.children?.length) {
      keys.push(node.key)
      keys.push(...collectBranchKeys(node.children))
    }
  }
  return keys
}

function findStation(
  nodes: AnalysisTreeNode[],
  onlyWithData: boolean
): AnalysisTreeNode | undefined {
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

function findStationByKey(
  nodes: AnalysisTreeNode[],
  key: string
): AnalysisTreeNode | undefined {
  for (const node of nodes) {
    if (node.key === key) return node.isStation ? node : undefined
    const matched = findStationByKey(node.children ?? [], key)
    if (matched) return matched
  }
  return undefined
}

/* -------------------------------------------------------------------------- */
/* 轻量图标 / 图标按钮（与电站清洗分析左栏保持同一套）                          */
/* -------------------------------------------------------------------------- */

function SearchIcon({ color, size = 14 }: { color: string; size?: number }) {
  return <Search color={color} size={size} strokeWidth={1.75} />
}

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
/* 左侧电站树（与电站清洗分析一致：复选外观 + 单选，kit 无 Tree 故手写递归行）   */
/* -------------------------------------------------------------------------- */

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
          <YStack key={node.key} width="100%">
            <XStack
              items="center"
              gap={6}
              py={5}
              pr={8}
              pl={8 + depth * 14}
              rounded={6}
              bg={selected ? '$accentBackground' : 'transparent'}
              hoverStyle={{ bg: '$backgroundHover' }}
              cursor="pointer"
              onPress={() => {
                // 只有电站（叶子节点）可选；省市节点仅负责展开/收起，
                // 保证同一时刻最多一个电站处于选中态。
                if (branch) onToggle(node.key)
                else onSelect(node)
              }}
            >
              <XStack width={12} items="center" justify="center">
                <Text fontSize={10} lineHeight={14} color="$gray9">
                  {branch ? (open ? '▾' : '▸') : '·'}
                </Text>
              </XStack>

              {/* 单选态用复选外观呈现（与清洗分析一致），点击行即切换选中电站 */}
              <XStack pointerEvents="none">
                <Checkbox checked={selected} onChange={() => undefined} />
              </XStack>

              <Text
                flex={1}
                minW={0}
                fontSize={13}
                lineHeight={20}
                color="$color"
                numberOfLines={2}
                fontWeight={selected ? '600' : '400'}
              >
                {node.regionname || '未命名电站'}
              </Text>

              {node.count > 0 ? (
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
                    {node.count}
                  </Text>
                </XStack>
              ) : null}
            </XStack>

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

/* -------------------------------------------------------------------------- */
/* 组串色块 / 逆变器卡片                                                       */
/* -------------------------------------------------------------------------- */

function StringChip({ row, width }: { row: StringAnalysisStringRow; width: number | string }) {
  const style = levelStyleOf(row)

  return (
    <YStack
      width={width as never}
      items="center"
      rounded={6}
      borderWidth={1}
      borderColor={style.bar as never}
      bg={style.bg as never}
      px={2}
      py={3}
    >
      <Text fontSize={11} lineHeight={15} color={style.fg as never} opacity={0.8} numberOfLines={1}>
        {display(row.pvIndex)}
      </Text>
      <Text
        fontSize={15}
        lineHeight={20}
        fontWeight="600"
        color={style.fg as never}
        numberOfLines={1}
      >
        {formatScore(row.stringHealthScore)}
      </Text>
      <Text fontSize={11} lineHeight={15} color={style.fg as never} opacity={0.8} numberOfLines={1}>
        {formatHours(row.serviceHours)}
      </Text>
    </YStack>
  )
}

function InverterCard({
  chipWidth,
  inverter,
  width,
}: {
  chipWidth: number | string
  inverter: InverterGroup
  width: number | string
}) {
  return (
    <CardBox width={width as never} p={12} gap={8}>
      <Text fontSize={14} fontWeight="500" color="$color" numberOfLines={1}>
        {inverter.devName || inverter.sn}
      </Text>

      <XStack width="100%" flexWrap="wrap" columnGap={2} rowGap={2}>
        {inverter.items.map((item) => (
          <StringChip
            key={item.id || `${inverter.sn}-${item.pvIndex ?? ''}`}
            row={item}
            width={chipWidth}
          />
        ))}
      </XStack>
    </CardBox>
  )
}

export default function StringAnalysisPage() {
  const router = useRouter()
  const { width } = useWindowDimensions()
  const wide = width >= 1024
  const { brandColor } = useTemplateConfig()
  const theme = useTheme()
  const iconColor = (theme.gray9?.get?.() as string | undefined) ?? brandColor

  const [dictTypes, setDictTypes] = useState<Array<{ label: string; value: PvTypeKey }>>([])
  const [pvTypeDesc, setPvTypeDesc] = useState<Record<string, string>>({})
  const [batches, setBatches] = useState<StringHealthBatch[]>([])
  const [batchId, setBatchId] = useState('')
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

  /** 右侧内容实测宽度：用于指标卡 / 运维卡片 / 逆变器卡片栅格等宽排布 */
  const [contentWidth, setContentWidth] = useState(0)

  const treeSeq = useRef(0)
  const analysisSeq = useRef(0)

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
          // 原站未选批次时传空字符串，而不是不带该参数
          stringHealthBatchId: batch,
          // 该参数不能为空，类型与等级同时传时后端按「与」过滤
          stringHealthLevelList: [type, ...levels].join(','),
        })
        if (seq !== analysisSeq.current) return
        setAnalysis(body.data ?? null)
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
          // 原站未选批次时传空字符串
          stringHealthBatchId: input.batchId,
          stringHealthLevelList: input.levels.join(','),
        })
        if (seq !== treeSeq.current) return
        const nodes = body.data ?? []
        setTree(nodes)
        setTreeTotal(num(body.total))
        const treeNodes = toTreeNodes(nodes)
        // 默认折叠：首次加载不展开任何省/市；重新查询时只保留仍然存在的展开项，
        // 避免切批次/组串状态后把用户手动展开的层级重置掉。
        const branchKeys = new Set(collectBranchKeys(treeNodes))
        setExpanded((prev) => new Set([...prev].filter((key) => branchKeys.has(key))))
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

  const pvTypeTabs = useMemo(
    () =>
      dictTypes.length > 0
        ? dictTypes
        : PV_TYPE_KEYS.map((key) => ({ label: PV_TYPES[key].label, value: key })),
    [dictTypes]
  )

  const batchOptions = useMemo(
    () =>
      batches
        .filter((batch) => batch?.id !== undefined)
        .map((batch) => ({
          label: `${batch.countStartTime}至${batch.countEndTime}`,
          value: batch.id,
        })),
    [batches]
  )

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
                  ...HEALTH_LEVELS[level],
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
    reloadWith({ type })
  }

  const handleBatchChange = (nextBatch: string) => {
    if (nextBatch === batchId) return
    setBatchId(nextBatch)
    reloadWith({ batchId: nextBatch })
  }

  const handleToggleLevel = (level: StringHealthLevelKey) => {
    const levels = selectedLevels.includes(level)
      ? selectedLevels.filter((item) => item !== level)
      : [...selectedLevels, level]
    setSelectedLevels(levels)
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
    void loadAnalysis(site, activeType, batchId, selectedLevels)
  }

  const handleDispatch = () => {
    if (!selectedSite) return
    // 对应源站「我要派单」：跳到异常组串派单页并带上当前电站。
    router.push({
      pathname: '/oam/analysis/string-health',
      params: { defaultSiteId: selectedSite.uuid },
    } as any)
  }

  /* 参考页栅格：指标 2/3/5 列，运维卡片 1/3 列，逆变器卡片 1/2/3/4 列 */
  const kpiColumns = width >= 1280 ? 5 : width >= 768 ? 3 : 2
  const typeColumns = width >= 768 ? 3 : 1
  const inverterColumns = width >= 1536 ? 4 : width >= 1280 ? 3 : width >= 640 ? 2 : 1

  const kpiWidth =
    contentWidth > 0 ? (contentWidth - 12 * (kpiColumns - 1)) / kpiColumns : '100%'
  const typeWidth =
    contentWidth > 0 ? (contentWidth - 12 * (typeColumns - 1)) / typeColumns : '100%'
  const inverterWidth =
    contentWidth > 0
      ? (contentWidth - 16 * (inverterColumns - 1)) / inverterColumns
      : '100%'
  const chipColumns =
    typeof inverterWidth === 'number'
      ? inverterWidth >= 360
        ? 5
        : inverterWidth >= 280
          ? 4
          : 3
      : 3
  const chipWidth =
    typeof inverterWidth === 'number'
      ? (inverterWidth - 26 - 2 * (chipColumns - 1)) / chipColumns
      : `${Math.floor(100 / chipColumns) - 2}%`

  return (
    <PageShell title="电站组串分析">
      { error ? <ErrorState title="加载失败" message={error} /> : null }

      <XStack
        width="100%"
        flexDirection={wide ? 'row' : 'column'}
        items="flex-start"
        gap={16}
      >
        {/* 左侧：运维可行性页签 + 筛选 + 电站选择（与电站清洗分析同一套左栏） */}
        <CardBox width={wide ? 330 : '100%'} p={12} gap={10} shrink={0}>
          <TableTabs
            tabs={pvTypeTabs}
            value={activeType}
            onChange={(value) => handleTypeChange(value as PvTypeKey)}
          />

          <YStack width="100%" gap={10}>
            <FormItem label="选择批次">
              <AppSelect
                value={batchId}
                options={batchOptions}
                placeholder="请选择批次"
                allowClear
                onChange={handleBatchChange}
              />
            </FormItem>

            <FormItem label="组串状态">
              <XStack flexWrap="wrap" columnGap={12} rowGap={8} width="100%">
                {HEALTH_LEVEL_KEYS.map((level) => (
                  <Checkbox
                    key={level}
                    label={HEALTH_LEVELS[level].label}
                    checked={selectedLevels.includes(level)}
                    onChange={() => handleToggleLevel(level)}
                  />
                ))}
              </XStack>
            </FormItem>
          </YStack>

          {/* 电站选择：对齐电站清洗分析左栏（标题 + 刷新 / 搜索 / 数量提示 / 单选树） */}
          <YStack
            width="100%"
            gap={10}
            pt={10}
            borderTopWidth={1}
            borderColor="$borderColor"
          >
            <XStack width="100%" items="center" justify="space-between" gap={8}>
              <Text fontSize={16} fontWeight="600" color="$color">
                选择电站
              </Text>
              <IconAction label="刷新" onPress={() => reloadWith({})}>
                <RefreshIcon color={iconColor} size={16} />
              </IconAction>
            </XStack>

            <AppInput
              value={stationKeyword}
              onChangeText={setStationKeyword}
              placeholder="请输入查询"
              allowClear
              prefix={<SearchIcon color={iconColor} />}
            />

            <XStack
              px={10}
              py={5}
              rounded={4}
              bg="$yellow5"
              borderWidth={1}
              borderColor="$yellow9"
            >
              <Text flex={1} minW={0} fontSize={13} lineHeight={20} color="$yellow10">
                {treeTip}
              </Text>
            </XStack>

            <ScrollView
              width="100%"
              maxH={wide ? 520 : 320}
              showsVerticalScrollIndicator
              nestedScrollEnabled
            >
              {treeLoading ? (
                <XStack width="100%" items="center" justify="center" py={24}>
                  <Spinner size="small" color="$gray9" />
                </XStack>
              ) : visibleTree.length === 0 ? (
                <EmptyState text="暂无电站数据" compact />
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
        </CardBox>

        {/* 右侧：指标卡 -> 运维可行性卡片 -> 电站标题/派单 -> 组串色块 */}
        <YStack
          flex={1}
          width={wide ? undefined : '100%'}
          minW={0}
          gap={16}
          onLayout={(event) => setContentWidth(event.nativeEvent.layout.width)}
        >
          {analysisLoading ? (
            <XStack width="100%" items="center" justify="center" py={4}>
              <Spinner size="small" color="$gray9" />
            </XStack>
          ) : null}

          <XStack width="100%" flexWrap="wrap" columnGap={12} rowGap={12}>
            {kpis.map((item) => (
              <YStack key={item.label} width={kpiWidth} height={104}>
                <Statistic
                  title={item.label}
                  value={
                    <Text
                      fontSize={20}
                      fontWeight="600"
                      lineHeight={26}
                      color={item.danger ? '$red10' : '$color'}
                    >
                      {item.value}
                      <Text fontSize={12} fontWeight="400" color="$gray10">
                        {' '}
                        {item.unit}
                      </Text>
                    </Text>
                  }
                />
              </YStack>
            ))}
          </XStack>

          <XStack width="100%" flexWrap="wrap" columnGap={12} rowGap={12}>
            {typeCards.map((card) => {
              const active = activeType === card.key
              return (
                <Button
                  unstyled
                  key={card.key}
                  width={typeWidth}
                  flexDirection="column"
                  cursor="pointer"
                  aria-label={card.label}
                  onPress={() => handleTypeChange(card.key)}
                >
                  <CardBox
                    width="100%"
                    height="100%"
                    p={16}
                    gap={8}
                    borderColor={(active ? brandColor : '$borderColor') as never}
                  >
                    <XStack items="center" justify="space-between" gap={8}>
                      <Text flex={1} minW={0} fontSize={14} fontWeight="600" color="$color" numberOfLines={1}>
                        {card.label}
                      </Text>
                      {active ? (
                        <YStack
                          width={20}
                          height={20}
                          rounded={999}
                          bg={brandColor as never}
                          items="center"
                          justify="center"
                        >
                          <Text fontSize={11} color="$color">
                            ✓
                          </Text>
                        </YStack>
                      ) : null}
                    </XStack>

                    <XStack items="baseline" flexWrap="wrap" columnGap={4} rowGap={4}>
                      <Text fontSize={24} fontWeight="600" color="$color">
                        {card.count}
                      </Text>
                      <Text fontSize={12} color="$gray10">
                        个
                      </Text>
                      <Text fontSize={16} fontWeight="500" color="$color" ml={8}>
                        {card.capacity}
                      </Text>
                      <Text fontSize={12} color="$gray10">
                        kWp
                      </Text>
                    </XStack>

                    {card.levels.length > 0 ? (
                      <XStack width="100%" columnGap={4}>
                        {card.levels.map((level) => (
                          <YStack key={level.key} flex={1} minW={0} gap={4}>
                            <Text
                              fontSize={10}
                              lineHeight={15}
                              color="$gray10"
                              numberOfLines={1}
                            >
                              {level.label}:{level.count}个
                            </Text>
                            <YStack height={4} rounded={2} bg={level.bar as never} />
                          </YStack>
                        ))}
                      </XStack>
                    ) : null}
                  </CardBox>
                </Button>
              )
            })}
          </XStack>

          <XStack width="100%" items="center" justify="space-between" gap={12} flexWrap="wrap">
            <Text flex={1} minW={0} fontSize={16} fontWeight="600" color="$color" numberOfLines={1}>
              {selectedSite?.name ?? ''}
            </Text>
            <AppButton
              variant="primary"
              disabled={!selectedSite}
              onPress={handleDispatch}
            >
              我要派单
            </AppButton>
          </XStack>

          {pvSections.length > 0 ? (
            <YStack width="100%" gap={16}>
              {pvSections.map((section) => (
                <YStack key={section.key} width="100%" gap={8}>
                  {pvSections.length > 1 ? (
                    <Text fontSize={14} fontWeight="600" color="$color">
                      {section.title}
                    </Text>
                  ) : null}

                  <XStack width="100%" flexWrap="wrap" columnGap={16} rowGap={16}>
                    {section.inverters.map((inverter) => (
                      <InverterCard
                        key={`${section.key}-${inverter.sn}`}
                        chipWidth={chipWidth}
                        inverter={inverter}
                        width={inverterWidth}
                      />
                    ))}
                  </XStack>
                </YStack>
              ))}
            </YStack>
          ) : (
            <EmptyState text={emptyHint} />
          )}
        </YStack>
      </XStack>
    </PageShell>
  )
}
