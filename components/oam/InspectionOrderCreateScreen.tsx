import { useRouter } from 'expo-router'
import { ChevronDown, ChevronRight, Plus, Search } from 'lucide-react-native'
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { useWindowDimensions } from 'react-native'
import {
  ScrollView,
  Spinner,
  Text,
  XStack,
  YStack,
} from 'tamagui'

import { PageShell } from '@/components/PageShell'
import { CardBox } from '@/components/kit/TableShell'
import { FormItem } from '@/components/kit/FormItem'
import { Checkbox } from '@/components/form/Checkbox'
import { AppInput } from '@/components/form/Input'
import { AppSelect, type SelectOption } from '@/components/form/Select'
import { AppTextArea } from '@/components/form/TextArea'
import { Switch } from '@/components/form/Switch'
import { Alert } from '@/components/ui/Alert'
import { AppButton } from '@/components/ui/Button'
import { useTemplateConfig } from '@/context/TemplateConfigContext'
import { gray } from '@/theme/colors'
import { ApiError } from '@/lib/api/client'
import {
  getOperationManList,
  getResponsiblePersonList,
  type WorkOrderPerson,
} from '@/lib/api/work-order-dispatch'
import {
  CUSTOM_ITEM_TYPES,
  createBatchInspectionOrder,
  createInspectionOrder,
  getInspectionStations,
  getInspectionTypeItems,
  getInspectionTypeTree,
  getRoofStructureOptions,
  type InspectionItemOption,
  type InspectionOrderCreatePayload,
  type InspectionStationOption,
  type InspectionTypeOption,
} from '@/lib/api/work-order-inspection-create'
import { getWorkOrderPage } from '@/lib/api/work-orders'

/**
 * OAM 新建巡检单
 *
 * 对照 aofeine-yz `src/views/oam/devops/work-order/index.vue` 的「新建巡检单」
 * 抽屉（`/DevOps/workOrder/INSPECTION_ORDER` 工具栏入口，提交走
 * `orderInspection/create` / `orderInspection/create/batch`）：
 *
 *   基础信息卡（工作负责人* / 巡检类型* / 屋顶结构 / 接单人* / 关联工单 /
 *   摘要(占两列) / 摘要附件）
 *   → 选择电站面板（搜索 + 批量开关 + 省份树，电站选 1 个或批量选 N 个）
 *   → 选择巡检项目面板（搜索 + 类型全选 + 项目勾选，未选类型时为空态）
 *   → 底部「取消 / 提交」。
 *
 * 与源站一致的关键行为：
 *  - 工作负责人 / 关联工单在选择电站前禁用（占位文案同源站）；
 *  - 切换巡检类型后重新拉取该类型的巡检项目并清空已选项；
 *  - 漏水 / 厂房拆装没有预置项目，用巡检类型名称作为自定义检查范围；
 *  - 选多个电站时提交 create/batch，单个电站提交 create；
 *  - 提交需要电站的省份 regionId（区域树里电站节点的 parentuuid）。
 *
 * 页面参数由 `edit.tsx` 判断（`mode=create&type=INSPECTION_ORDER`）；这里只负责
 * 表单本身，取消与保存成功都回到巡检工单列表。
 */

const LIST_HREF = {
  pathname: '/oam/work-orders',
  params: { type: 'INSPECTION_ORDER' },
} as const

/** 源站 `inspectionTypeOptions` 兜底（字典不可用时） */
const FALLBACK_TYPE_OPTIONS: SelectOption[] = [
  '电站清洗',
  '协查',
  '电站巡检',
  '漏水',
  '功率因数',
  '厂房拆装',
  '数据补采',
  '抄表器',
].map((value) => ({ label: value, value }))

/** 源站 `inspectionRoofSelectOptions` 兜底：彩钢瓦 19 / 水泥屋顶 63 */
const FALLBACK_ROOF_OPTIONS: SelectOption[] = [
  { label: '彩钢瓦', value: '19' },
  { label: '水泥屋顶', value: '63' },
]

/** 参考页 `.inspection-basic-grid` gap: 16px 24px */
const GRID_GAP_X = 24
const GRID_GAP_Y = 16
const BREAKPOINT_STACK = 900

type FormState = {
  inspectionType: string
  operationMan: string
  relatedOrder: string
  responsiblePerson: string
  roofStructure: string
  summary: string
}

type FormErrors = Partial<
  Record<keyof FormState | 'projects' | 'station', string>
>

const EMPTY_FORM: FormState = {
  inspectionType: '',
  operationMan: '',
  relatedOrder: '',
  responsiblePerson: '',
  roofStructure: '',
  summary: '',
}

function display(value: unknown) {
  if (value === null || value === undefined) return ''
  return String(value)
}

function errorText(error: unknown) {
  if (error instanceof ApiError) {
    if (error.code === 401) return '登录已过期，请重新登录后再试。'
    if (error.status >= 500 || error.code === 500) {
      return error.message
        ? `服务端异常：${error.message}`
        : '服务端异常（HTTP 500），请稍后重试。'
    }
    return error.message || '请求失败，请稍后重试。'
  }
  return error instanceof Error
    ? error.message || '请求失败，请稍后重试。'
    : '请求失败，请稍后重试。'
}

function personLabel(person: WorkOrderPerson) {
  return person.fullName || person.uuid
}

/** 源站 `.inspection-section-title`：3px 主色标题条 + 16/600 标题 */
function SectionTitle({
  children,
  mb = 16,
}: {
  children: ReactNode
  mb?: number
}) {
  const { brandColor } = useTemplateConfig()
  return (
    <XStack items="center" gap={10} mb={mb}>
      <YStack width={3} height={18} rounded={2} bg={brandColor as never} />
      <Text fontSize={16} fontWeight="600" color="$color">
        {children}
      </Text>
    </XStack>
  )
}

/* -------------------------------------------------------------------------- */
/* 电站区域树（对照「电站清洗分析」页的左侧选择电站树）                        */
/* -------------------------------------------------------------------------- */

type StationTreeNode = {
  children: StationTreeNode[]
  isStation: boolean
  key: string
  /** 所属省份（电站节点提交 regionId 时用） */
  province: string
  station?: InspectionStationOption
  title: string
}

/** 省份分组 → 电站节点（顶级为省份，叶子为电站） */
function buildStationTree(
  stations: InspectionStationOption[]
): StationTreeNode[] {
  const provinces = new Map<string, StationTreeNode>()
  for (const station of stations) {
    const province = station.province || '其他'
    let parent = provinces.get(province)
    if (!parent) {
      parent = {
        children: [],
        isStation: false,
        key: `province:${province}`,
        province,
        title: province,
      }
      provinces.set(province, parent)
    }
    parent.children.push({
      children: [],
      isStation: true,
      key: `station:${station.uuid}`,
      province,
      station,
      title: station.name,
    })
  }
  return [...provinces.values()]
}

/** 递归过滤：保留命中的电站及其上级省份（同「电站清洗分析」filterNodes） */
function filterStationTree(
  nodes: StationTreeNode[],
  keyword: string
): StationTreeNode[] {
  if (!keyword) return nodes
  const result: StationTreeNode[] = []
  for (const node of nodes) {
    if (node.isStation) {
      if (node.title.toLowerCase().includes(keyword)) result.push(node)
      continue
    }
    const children = filterStationTree(node.children, keyword)
    if (children.length > 0) result.push({ ...node, children })
  }
  return result
}

/**
 * 树形行：折叠箭头 + 复选框 + 名称。
 * 与「电站清洗分析」一致：省份行点击只展开 / 收起，电站行点击选中。
 * 树默认折叠，搜索时自动展开命中的省份。
 */
function StationTreeBranch({
  depth,
  expandedKeys,
  forceOpen,
  nodes,
  onSelect,
  onToggle,
  selectedKeys,
}: {
  depth: number
  expandedKeys: string[]
  forceOpen: boolean
  nodes: StationTreeNode[]
  onSelect: (node: StationTreeNode) => void
  onToggle: (key: string) => void
  selectedKeys: string[]
}) {
  return (
    <>
      {nodes.map((node) => {
        const branch = node.children.length > 0
        const open = forceOpen || expandedKeys.includes(node.key)
        const selected = !branch && selectedKeys.includes(node.key)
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
              pressStyle={{ opacity: 0.75 }}
              cursor="pointer"
              aria-label={node.title}
              onPress={() => {
                if (branch) {
                  onToggle(node.key)
                  return
                }
                onSelect(node)
              }}
            >
              <XStack width={12} items="center" justify="center" shrink={0}>
                {branch ? (
                  open ? (
                    <ChevronDown size={12} color={gray[500]} strokeWidth={1.75} />
                  ) : (
                    <ChevronRight
                      size={12}
                      color={gray[500]}
                      strokeWidth={1.75}
                    />
                  )
                ) : (
                  <Text fontSize={10} lineHeight={14} color="$gray9">
                    ·
                  </Text>
                )}
              </XStack>

              {/* 树形选择：kit 无 Tree，用缩进 + 可点行 + Checkbox 呈现选中态 */}
              <XStack pointerEvents="none" shrink={0} opacity={branch ? 0.55 : 1}>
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
                {node.title}
              </Text>
            </XStack>

            {branch && open ? (
              <StationTreeBranch
                depth={depth + 1}
                expandedKeys={expandedKeys}
                forceOpen={forceOpen}
                nodes={node.children}
                onSelect={onSelect}
                onToggle={onToggle}
                selectedKeys={selectedKeys}
              />
            ) : null}
          </YStack>
        )
      })}
    </>
  )
}

type FieldDef = {
  key: string
  node: ReactNode
  /** 占几列（源站摘要 `grid-column: span 2`） */
  span?: number
}

/**
 * 按列数把字段排成行：等价于 CSS grid 的自动放置（span 放不下时换行）。
 * 参考页用 3 列栅格，本项目沿用 1 / 2 / 3 列的既有断点。
 */
function buildFieldRows(fields: FieldDef[], columns: number) {
  const rows: { field: FieldDef; span: number }[][] = []
  let current: { field: FieldDef; span: number }[] = []
  let used = 0

  for (const field of fields) {
    const span = Math.min(field.span ?? 1, columns)
    if (used + span > columns) {
      rows.push(current)
      current = []
      used = 0
    }
    current.push({ field, span })
    used += span
    if (used === columns) {
      rows.push(current)
      current = []
      used = 0
    }
  }
  if (current.length > 0) rows.push(current)
  return rows
}

export function InspectionOrderCreateScreen() {
  const router = useRouter()
  const { width } = useWindowDimensions()
  const columns = width >= 1280 ? 3 : width >= 768 ? 2 : 1
  const stacked = width < BREAKPOINT_STACK
  const panelHeight = stacked ? 360 : 480

  const [form, setForm] = useState<FormState>(EMPTY_FORM)
  const [errors, setErrors] = useState<FormErrors>({})
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [formError, setFormError] = useState<null | string>(null)
  const [notice, setNotice] = useState<null | string>(null)

  const [types, setTypes] = useState<InspectionTypeOption[]>([])
  /** 巡检类型字典不可用，退回源站内置选项 */
  const [fallbackTypes, setFallbackTypes] = useState(false)
  const [roofOptions, setRoofOptions] = useState<SelectOption[]>(
    FALLBACK_ROOF_OPTIONS
  )
  const [stations, setStations] = useState<InspectionStationOption[]>([])
  /** 区域树不可用，退回电站列表（此时电站没有 regionId，无法提交） */
  const [stationsDegraded, setStationsDegraded] = useState(false)
  const [responsibleOptions, setResponsibleOptions] = useState<SelectOption[]>(
    []
  )
  const [operationManOptions, setOperationManOptions] = useState<
    SelectOption[]
  >([])
  const [dictError, setDictError] = useState<null | string>(null)
  const [stationError, setStationError] = useState<null | string>(null)
  const [personError, setPersonError] = useState<null | string>(null)

  const [items, setItems] = useState<InspectionItemOption[]>([])
  const [itemsLoading, setItemsLoading] = useState(false)
  const [itemError, setItemError] = useState<null | string>(null)
  const [itemsReloadKey, setItemsReloadKey] = useState(0)
  const [projectKeyword, setProjectKeyword] = useState('')
  const [projects, setProjects] = useState<string[]>([])

  const [stationKeyword, setStationKeyword] = useState('')
  const [stationKeys, setStationKeys] = useState<string[]>([])
  /** 省 / 市节点展开状态（默认全部折叠，搜索时临时展开命中的省份） */
  const [expandedNodeKeys, setExpandedNodeKeys] = useState<string[]>([])
  const [batch, setBatch] = useState(false)

  const [relatedOptions, setRelatedOptions] = useState<SelectOption[]>([])

  const redirectTimer = useRef<null | ReturnType<typeof setTimeout>>(null)

  useEffect(() => {
    return () => {
      if (redirectTimer.current) clearTimeout(redirectTimer.current)
    }
  }, [])

  /* ------------------------------------------------------------------ 基础数据 */

  const load = useCallback(async () => {
    setLoading(true)
    setDictError(null)
    setStationError(null)
    setPersonError(null)

    const [typesResult, roofResult, stationResult, personResult, manResult] =
      await Promise.allSettled([
        getInspectionTypeTree(),
        getRoofStructureOptions(),
        getInspectionStations(),
        getResponsiblePersonList(),
        getOperationManList(),
      ])

    // 巡检类型（源站字典 order_inspection_item）
    if (
      typesResult.status === 'fulfilled' &&
      typesResult.value.length > 0
    ) {
      setTypes(typesResult.value)
      setFallbackTypes(false)
    } else {
      setTypes([])
      setFallbackTypes(true)
      setDictError(
        typesResult.status === 'rejected'
          ? errorText(typesResult.reason)
          : '巡检类型字典为空。'
      )
    }

    // 屋顶结构（源站字典 roof_structure）
    if (roofResult.status === 'fulfilled' && roofResult.value.length > 0) {
      setRoofOptions(roofResult.value)
    } else {
      setRoofOptions(FALLBACK_ROOF_OPTIONS)
    }

    // 电站（区域树 + 省份 regionId）
    if (stationResult.status === 'fulfilled') {
      setStations(stationResult.value.stations)
      // 电站树默认折叠，展开交给用户（搜索时临时展开命中的省份）
      setExpandedNodeKeys([])
      setStationsDegraded(stationResult.value.degraded)
      setStationError(null)
    } else {
      setStations([])
      setStationsDegraded(false)
      setStationError(errorText(stationResult.reason))
    }

    // 工作负责人 / 接单人
    if (personResult.status === 'fulfilled') {
      setResponsibleOptions(
        (personResult.value ?? []).map((person) => ({
          label: personLabel(person),
          value: person.uuid,
        }))
      )
    } else {
      setResponsibleOptions([])
    }
    if (manResult.status === 'fulfilled') {
      setOperationManOptions(
        (manResult.value ?? []).map((person) => ({
          label: personLabel(person),
          value: person.uuid,
        }))
      )
    } else {
      setOperationManOptions([])
    }
    if (
      personResult.status === 'rejected' ||
      manResult.status === 'rejected'
    ) {
      const rejected =
        personResult.status === 'rejected' ? personResult : manResult
      setPersonError(errorText((rejected as PromiseRejectedResult).reason))
    }

    setLoading(false)
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  /* ------------------------------------------------------------------ 类型联动 */

  const activeType = types.find(
    (type) => type.code === form.inspectionType
  )
  const typeLabel =
    activeType?.desc ||
    FALLBACK_TYPE_OPTIONS.find(
      (option) => option.value === form.inspectionType
    )?.label ||
    form.inspectionType

  const loadItems = useCallback(
    async (code: string) => {
      if (!code) {
        setItems([])
        setItemError(null)
        setItemsLoading(false)
        return
      }
      const custom = CUSTOM_ITEM_TYPES.has(code)
      setItemsLoading(true)
      setItemError(null)
      try {
        const list = await getInspectionTypeItems(code)
        if (list.length > 0) {
          setItems(list)
          return
        }
        // 漏水 / 厂房拆装没有预置项目：用巡检类型名称作为自定义检查范围
        if (custom) {
          setItems([
            {
              desc: activeType?.desc || code,
              id: `custom:${code}`,
            },
          ])
          return
        }
        setItems([])
      } catch (error) {
        if (custom) {
          setItems([{ desc: activeType?.desc || code, id: `custom:${code}` }])
        } else {
          setItems([])
          setItemError(`巡检项目加载失败：${errorText(error)}`)
        }
      } finally {
        setItemsLoading(false)
      }
    },
    [activeType]
  )

  // 切换巡检类型：清空项目查询 / 已选项目并重新取项目（源站 watch）
  useEffect(() => {
    setProjectKeyword('')
    setProjects([])
    setErrors((prev) => {
      if (!prev.projects) return prev
      const next = { ...prev }
      delete next.projects
      return next
    })
    void loadItems(form.inspectionType)
  }, [form.inspectionType, itemsReloadKey, loadItems])

  /* ------------------------------------------------------------------ 电站 → 关联工单 */

  const primaryStation = useMemo(
    () =>
      stations.find((station) =>
        stationKeys.includes(`station:${station.uuid}`)
      ) ?? null,
    [stationKeys, stations]
  )

  const relatedSiteName = primaryStation?.name ?? ''

  useEffect(() => {
    if (!relatedSiteName) {
      setRelatedOptions([])
      return
    }
    let cancelled = false
    void (async () => {
      try {
        const body = await getWorkOrderPage({
          current: 1,
          pageSize: 50,
          siteName: relatedSiteName,
          workOrderType: 'INSPECTION_ORDER',
        })
        if (cancelled) return
        const options = (body.data ?? []).map((row) => ({
          label: `${display(row.workOrderName)}  ${display(row.siteName)}`,
          value: String(row.id),
        }))
        setRelatedOptions(options)
        setForm((prev) =>
          prev.relatedOrder &&
          !options.some((option) => option.value === prev.relatedOrder)
            ? { ...prev, relatedOrder: '' }
            : prev
        )
      } catch {
        if (!cancelled) setRelatedOptions([])
      }
    })()
    return () => {
      cancelled = true
    }
  }, [relatedSiteName])

  /* ------------------------------------------------------------------ 交互 */

  const update = useCallback(
    <K extends keyof FormState>(key: K, value: FormState[K]) => {
      setForm((prev) => ({ ...prev, [key]: value }))
      setFormError(null)
      setErrors((prev) => {
        if (!prev[key]) return prev
        const next = { ...prev }
        delete next[key]
        return next
      })
    },
    []
  )

  const toggleStation = useCallback(
    (station: InspectionStationOption) => {
      const key = `station:${station.uuid}`
      setStationKeys((prev) => {
        if (!batch) return [key]
        return prev.includes(key)
          ? prev.filter((item) => item !== key)
          : [...prev, key]
      })
      setFormError(null)
      setErrors((prev) => {
        if (!prev.station) return prev
        const next = { ...prev }
        delete next.station
        return next
      })
    },
    [batch]
  )

  const toggleBatch = useCallback(
    (next: boolean) => {
      setBatch(next)
      // 源站：关闭批量后只保留第一个已选电站
      if (!next) setStationKeys((prev) => prev.slice(0, 1))
    },
    []
  )

  const toggleStationNode = useCallback((key: string) => {
    setExpandedNodeKeys((prev) =>
      prev.includes(key)
        ? prev.filter((item) => item !== key)
        : [...prev, key]
    )
  }, [])

  /** 区域树：省份 → 电站（同「电站清洗分析」页的左侧选择电站树） */
  const stationTree = useMemo(() => buildStationTree(stations), [stations])
  const visibleStationTree = useMemo(
    () => filterStationTree(stationTree, stationKeyword.trim().toLowerCase()),
    [stationKeyword, stationTree]
  )

  const projectOptions = useMemo(() => {
    const keyword = projectKeyword.trim()
    return keyword
      ? items.filter((item) => item.desc.includes(keyword))
      : items
  }, [items, projectKeyword])

  const allProjectsSelected =
    projectOptions.length > 0 &&
    projectOptions.every((item) => projects.includes(item.id))

  const toggleAllProjects = useCallback(
    (checked: boolean) => {
      setProjects((prev) => {
        if (checked) {
          return [...new Set([...prev, ...projectOptions.map((item) => item.id)])]
        }
        return prev.filter(
          (id) => !projectOptions.some((item) => item.id === id)
        )
      })
      setFormError(null)
      setErrors((prev) => {
        if (!prev.projects) return prev
        const next = { ...prev }
        delete next.projects
        return next
      })
    },
    [projectOptions]
  )

  const toggleProject = useCallback((id: string, checked: boolean) => {
    setProjects((prev) =>
      checked ? [...new Set([...prev, id])] : prev.filter((item) => item !== id)
    )
    setFormError(null)
    setErrors((prev) => {
      if (!prev.projects) return prev
      const next = { ...prev }
      delete next.projects
      return next
    })
  }, [])

  const goBack = useCallback(() => {
    if (router.canGoBack()) router.back()
    else router.replace(LIST_HREF as never)
  }, [router])

  /* ------------------------------------------------------------------ 提交 */

  const submit = useCallback(async () => {
    if (saving || saved || loading) return
    setFormError(null)
    setNotice(null)

    const nextErrors: FormErrors = {}
    if (!form.responsiblePerson) nextErrors.responsiblePerson = '请选择工作负责人'
    if (!form.inspectionType) nextErrors.inspectionType = '请选择巡检类型'
    if (!form.operationMan) nextErrors.operationMan = '请选择接单人'
    if (stationKeys.length === 0) nextErrors.station = '请选择电站'
    if (projects.length === 0) nextErrors.projects = '请选择巡检项目'
    setErrors(nextErrors)
    if (Object.keys(nextErrors).length > 0) {
      // 源站 devops.workOrderForm.tips
      setFormError('请填写必填字段')
      return
    }

    const selectedStations = stations.filter((station) =>
      stationKeys.includes(`station:${station.uuid}`)
    )
    const [primary, ...rest] = selectedStations
    if (!primary) {
      setFormError('请选择电站')
      return
    }
    if (!primary.regionId) {
      setFormError('电站区域信息缺失，请刷新页面后重试')
      return
    }

    const isCustom = CUSTOM_ITEM_TYPES.has(form.inspectionType)
    if (isCustom && !activeType?.id) {
      setFormError('巡检类型字典缺失，无法提交自定义检查范围')
      return
    }

    const selectedItems = items.filter((item) =>
      projects.includes(item.id)
    )

    const payload: InspectionOrderCreatePayload = {
      attachmentUrlList: [],
      inspectionType: form.inspectionType,
      lnkWorkOrderId: form.relatedOrder || null,
      operationManUuid: form.operationMan,
      regionId: primary.regionId,
      remarkPrompt: form.summary,
      responsiblePersonUuid: form.responsiblePerson,
      roofStructureId: form.roofStructure || null,
      siteName: primary.name,
      siteUuid: primary.uuid,
      siteUuidList: rest.map((station) => station.uuid),
    }
    if (isCustom) {
      payload.addItemMap = {
        [String(activeType?.id ?? '')]: selectedItems.map((item) => item.desc),
      }
    } else {
      payload.itemIdList = projects.map((id) => String(id))
    }

    setSaving(true)
    try {
      const isBatch = Boolean(
        payload.siteUuidList && payload.siteUuidList.length > 0
      )
      if (isBatch) await createBatchInspectionOrder(payload)
      else await createInspectionOrder(payload)

      setSaved(true)
      setNotice('保存成功，正在返回工单列表…')
      if (redirectTimer.current) clearTimeout(redirectTimer.current)
      redirectTimer.current = setTimeout(() => {
        router.replace(LIST_HREF as never)
      }, 900)
    } catch (error) {
      setFormError(`保存失败：${errorText(error)}`)
    } finally {
      setSaving(false)
    }
  }, [
    activeType,
    form,
    items,
    loading,
    projects,
    router,
    saved,
    saving,
    stationKeys,
    stations,
  ])

  /* ------------------------------------------------------------------ 基础信息字段 */

  const fields: FieldDef[] = [
    {
      key: 'responsiblePerson',
      node: (
        <FormItem
          error={errors.responsiblePerson}
          label="工作负责人"
          required
        >
          <AppSelect
            disabled={stationKeys.length === 0}
            onChange={(value) => update('responsiblePerson', value)}
            options={responsibleOptions}
            placeholder={
              stationKeys.length === 0
                ? '请先选择电站，再选择工作负责人'
                : '请选择工作负责人'
            }
            value={form.responsiblePerson}
          />
        </FormItem>
      ),
    },
    {
      key: 'inspectionType',
      node: (
        <FormItem
          error={errors.inspectionType}
          hint={fallbackTypes ? '字典未取到，暂用内置选项' : undefined}
          label="巡检类型"
          required
        >
          <AppSelect
            allowClear
            onChange={(value) => update('inspectionType', value)}
            options={
              fallbackTypes
                ? FALLBACK_TYPE_OPTIONS
                : types.map((type) => ({
                    label: type.desc,
                    value: type.code,
                  }))
            }
            placeholder="请选择"
            value={form.inspectionType}
          />
        </FormItem>
      ),
    },
    {
      key: 'roofStructure',
      node: (
        <FormItem label="屋顶结构">
          <AppSelect
            allowClear
            onChange={(value) => update('roofStructure', value)}
            options={roofOptions}
            placeholder="请选择"
            value={form.roofStructure}
          />
        </FormItem>
      ),
    },
    {
      key: 'operationMan',
      node: (
        <FormItem error={errors.operationMan} label="接单人" required>
          <AppSelect
            onChange={(value) => update('operationMan', value)}
            options={operationManOptions}
            placeholder="请选择接单人"
            value={form.operationMan}
          />
        </FormItem>
      ),
    },
    {
      key: 'relatedOrder',
      node: (
        <FormItem label="关联工单">
          <AppSelect
            allowClear
            disabled={stationKeys.length === 0}
            onChange={(value) => update('relatedOrder', value)}
            options={relatedOptions}
            placeholder={
              stationKeys.length === 0
                ? '请先选择电站，再选择关联工单'
                : '请选择'
            }
            value={form.relatedOrder}
          />
        </FormItem>
      ),
    },
    {
      key: 'summary',
      span: 2,
      node: (
        <FormItem label="摘要">
          <AppTextArea
            numberOfLines={4}
            onChangeText={(text) => update('summary', text.slice(0, 500))}
            placeholder="请输入"
            value={form.summary}
          />
        </FormItem>
      ),
    },
    {
      key: 'attachments',
      node: (
        <FormItem
          hint="仅支持 jpg / png，最多 3 张（上传暂未接入）"
          label="摘要附件"
        >
          <YStack
            width={96}
            height={96}
            rounded={6}
            borderWidth={1}
            borderStyle="dashed"
            borderColor="$borderColor"
            bg="$backgroundStrong"
            items="center"
            justify="center"
            gap={2}
          >
            <Plus size={18} color={gray[500]} strokeWidth={1.75} />
            <Text fontSize={13} color="$gray10">
              Upload
            </Text>
          </YStack>
        </FormItem>
      ),
    },
  ]

  const rows = buildFieldRows(fields, columns)

  /* ------------------------------------------------------------------ 面板 */

  const stationPanel = (
    <CardBox p={16} flex={1} minW={0} height={panelHeight}>
      <XStack
        items="center"
        justify="space-between"
        gap={12}
        mb={10}
        flexWrap="wrap"
      >
        <SectionTitle mb={0}>选择电站</SectionTitle>
        <Switch checked={batch} label="批量" onChange={toggleBatch} />
      </XStack>

      <YStack mb={12}>
        <AppInput
          allowClear
          onChangeText={setStationKeyword}
          placeholder="请输入查询"
          prefix={<Search size={13} color={gray[500]} strokeWidth={1.75} />}
          value={stationKeyword}
        />
      </YStack>

      <ScrollView flex={1} minH={0} showsVerticalScrollIndicator>
        {visibleStationTree.length === 0 ? (
          <YStack items="center" justify="center" py={40}>
            <Text fontSize={14} color="$gray10">
              {stations.length === 0 ? '暂无电站数据' : '暂无匹配的电站'}
            </Text>
          </YStack>
        ) : (
          <StationTreeBranch
            depth={0}
            expandedKeys={expandedNodeKeys}
            forceOpen={stationKeyword.trim().length > 0}
            nodes={visibleStationTree}
            selectedKeys={stationKeys}
            onSelect={(node) => {
              if (node.station) toggleStation(node.station)
            }}
            onToggle={toggleStationNode}
          />
        )}
      </ScrollView>

      {errors.station ? (
        <Text fontSize={12} color="$red9" mt={6}>
          {errors.station}
        </Text>
      ) : null}
    </CardBox>
  )

  const projectPanel = (
    <CardBox p={16} flex={1} minW={0} height={panelHeight}>
      <SectionTitle mb={10}>选择巡检项目</SectionTitle>

      {form.inspectionType === '' ? (
        <YStack flex={1} items="center" justify="center" py={40}>
          <Text fontSize={14} color="$gray10">
            请先选择巡检类型
          </Text>
        </YStack>
      ) : (
        <>
          <YStack mb={12}>
            <AppInput
              allowClear
              onChangeText={setProjectKeyword}
              placeholder="请输入查询"
              prefix={<Search size={13} color={gray[500]} strokeWidth={1.75} />}
              value={projectKeyword}
            />
          </YStack>

          {itemsLoading ? (
            <XStack items="center" gap={8} mb={12}>
              <Spinner size="small" color="$gray9" />
              <Text fontSize={13} color="$gray10">
                加载中…
              </Text>
            </XStack>
          ) : null}

          {itemError ? (
            <XStack items="center" gap={8} mb={12} flexWrap="wrap">
              <Text fontSize={13} color="$red10">
                {itemError}
              </Text>
              <AppButton
                size="xs"
                variant="link"
                onPress={() => setItemsReloadKey((key) => key + 1)}
              >
                重试
              </AppButton>
            </XStack>
          ) : null}

          <YStack mb={12}>
            <Checkbox
              checked={allProjectsSelected}
              label={typeLabel}
              onChange={toggleAllProjects}
            />
          </YStack>

          <ScrollView flex={1} minH={0} showsVerticalScrollIndicator>
            <YStack pl={24} gap={12} pb={8}>
              {projectOptions.map((project) => (
                <Checkbox
                  key={project.id}
                  checked={projects.includes(project.id)}
                  label={project.desc}
                  onChange={(next) => toggleProject(project.id, next)}
                />
              ))}
              {projectOptions.length === 0 && !itemsLoading ? (
                <Text fontSize={13} color="$gray10">
                  暂无匹配的巡检项目
                </Text>
              ) : null}
            </YStack>
          </ScrollView>

          {errors.projects ? (
            <Text fontSize={12} color="$red9" mt={6}>
              {errors.projects}
            </Text>
          ) : null}
        </>
      )}
    </CardBox>
  )

  /* ------------------------------------------------------------------ 页面 */

  return (
    <PageShell title="新建巡检单">
      {dictError ? (
        <YStack width="100%" gap={10}>
          <Alert
            message={`巡检类型字典加载失败：${dictError}，暂用内置选项。`}
            title="字典加载失败"
            variant="warning"
          />
          <XStack gap={8} flexWrap="wrap" justify="flex-end">
            <AppButton size="sm" variant="default" onPress={() => void load()}>
              重新加载
            </AppButton>
          </XStack>
        </YStack>
      ) : null}

      {stationError ? (
        <YStack width="100%" gap={10}>
          <Alert
            message={`${stationError}，电站列表可能为空。`}
            title="电站加载失败"
            variant="error"
          />
          <XStack gap={8} flexWrap="wrap" justify="flex-end">
            <AppButton size="sm" variant="default" onPress={() => void load()}>
              重新加载
            </AppButton>
          </XStack>
        </YStack>
      ) : null}

      {stationsDegraded ? (
        <Alert
          message="电站区域树不可用，已退回电站列表：电站缺少省份区域信息，提交会失败，请稍后重试。"
          title="电站区域信息缺失"
          variant="warning"
        />
      ) : null}

      {personError ? (
        <YStack width="100%" gap={10}>
          <Alert
            message={`${personError}，工作负责人 / 接单人下拉可能为空。`}
            title="人员选项加载失败"
            variant="warning"
          />
          <XStack gap={8} flexWrap="wrap" justify="flex-end">
            <AppButton size="sm" variant="default" onPress={() => void load()}>
              重新加载
            </AppButton>
          </XStack>
        </YStack>
      ) : null}

      {formError ? (
        <Alert title="请检查表单" message={formError} variant="error" />
      ) : null}

      {notice ? (
        <Alert title="保存成功" message={notice} variant="success" />
      ) : null}

      {loading ? (
        <CardBox p={28} items="center">
          <Spinner size="large" color="$gray9" />
        </CardBox>
      ) : (
        <>
          <CardBox p={20}>
            <SectionTitle>基础信息</SectionTitle>
            <YStack width="100%">
              {rows.map((row, rowIndex) => {
                const used = row.reduce((total, item) => total + item.span, 0)
                return (
                  <XStack
                    key={`row-${rowIndex}`}
                    width="100%"
                    gap={GRID_GAP_X}
                    items="flex-start"
                    mb={rowIndex === rows.length - 1 ? 0 : GRID_GAP_Y}
                  >
                    {row.map(({ field, span }) => (
                      <YStack key={field.key} flex={span} minW={0}>
                        {field.node}
                      </YStack>
                    ))}
                    {Array.from({ length: columns - used }).map((_, index) => (
                      <YStack key={`filler-${rowIndex}-${index}`} flex={1} />
                    ))}
                  </XStack>
                )
              })}
            </YStack>
          </CardBox>

          {stacked ? (
            <YStack width="100%" gap={16}>
              {stationPanel}
              {projectPanel}
            </YStack>
          ) : (
            <XStack width="100%" gap={16} items="flex-start">
              {stationPanel}
              {projectPanel}
            </XStack>
          )}

          <CardBox p={16}>
            <XStack
              width="100%"
              gap={10}
              items="center"
              justify="flex-end"
              flexWrap="wrap"
            >
              <AppButton
                disabled={saving}
                variant="default"
                onPress={goBack}
              >
                取消
              </AppButton>
              <AppButton
                disabled={saved}
                loading={saving}
                variant="primary"
                onPress={() => void submit()}
              >
                提交
              </AppButton>
            </XStack>
          </CardBox>
        </>
      )}
    </PageShell>
  )
}
