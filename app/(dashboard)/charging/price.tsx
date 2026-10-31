import { useCallback, useEffect, useMemo, useState } from 'react'
import { Platform, useWindowDimensions } from 'react-native'
import { ScrollView, Text, XStack, YStack } from 'tamagui'

import { DataTable, type DataTableColumn } from '@/components/DataTable'
import { PlatformGate } from '@/components/PlatformGate'
import { TablePager } from '@/components/TablePager'
import { Checkbox } from '@/components/form/Checkbox'
import { AppInput } from '@/components/form/Input'
import { RadioGroupField } from '@/components/form/Radio'
import { AppSelect } from '@/components/form/Select'
import { DateField } from '@/components/kit/DateField'
import { EmptyState } from '@/components/kit/EmptyState'
import { FormItem } from '@/components/kit/FormItem'
import { AppModal, ConfirmModal } from '@/components/kit/Modal'
import { TableTabs } from '@/components/kit/TableTabs'
import {
  FilterCard,
  FilterGrid,
  FilterRow,
  PageShell,
  TableCard,
} from '@/components/kit/TableShell'
import { TableToolbar } from '@/components/kit/TableToolbar'
import { Alert } from '@/components/ui/Alert'
import { AppButton } from '@/components/ui/Button'
import {
  createElectricityPrice,
  createElectricityType,
  deleteElectricityPrices,
  deleteElectricityType,
  fetchElectricityPriceDetail,
  fetchPriceTypes,
  fetchRegionTree,
  queryAllPrices,
  queryPricePage,
  updateElectricityPrice,
  updateElectricityType,
  type PriceCategory,
  type PriceRow,
  type PriceTypeConfig,
  type RegionOption,
  type RegionTreeNode,
} from '@/lib/api/charging'

/**
 * 营账 · 电价维护 —— 对照 aofeine-yz
 * `src/views/power-station/pages/config-price/index.vue`（+ `components/list-view.vue`）：
 *
 * PageShell(电价维护, extra=电价类型管理 / 新建电价)
 * ├─ FilterCard：执行月份（月份）/ 应用区域
 * └─ TableCard
 *    ├─ tabs 行：两部制 / 单一制 下拉 + 电压等级页签（电价类型）
 *    ├─ Toolbar：批量删除 + 已选择 N 项 + 导出 / 刷新 / 密度 / 列设置
 *    ├─ DataTable：电价名称 / 执行月份 / 应用区域 + 操作（编辑 / 删除），可多选
 *    └─ TablePager
 * 弹窗：新建 / 编辑电价（左侧电价区域树 + 右侧电价信息表单）、电价类型管理、
 *       列设置、删除确认（单条 / 批量 / 电价类型）。
 *
 * 数据逻辑沿用 `@/lib/api/charging` 的电价配置适配层（端点、参数、校验、
 * 分页与参考页一致）。
 */

const PAGE_SIZE_OPTIONS = [10, 20, 50]
const NAME_MAX = 40
const TYPE_NAME_MAX = 20

const BINARY: PriceCategory = 'BINARY_SYSTEM_KILO_VOLT'
const UNITARY: PriceCategory = 'UNITARY_SYSTEM_KILO_VOLT'

const CATEGORY_OPTIONS: Array<{ label: string; value: PriceCategory }> = [
  { label: '两部制', value: BINARY },
  { label: '单一制', value: UNITARY },
]

/** 电价名称与操作列为固定列，其余由列设置控制 */
const OPTIONAL_COLUMNS = [
  { key: 'month', label: '执行月份' },
  { key: 'area', label: '应用区域' },
] as const

const DEFAULT_VISIBLE_KEYS = OPTIONAL_COLUMNS.map((column) => column.key)

const NEW_TYPE_UUID = '__new__'

type Notice = {
  text: string
  tone: 'success' | 'warning'
}

type PriceFilters = {
  area: string
  month: string
}

type PriceForm = {
  additionalFees: string
  electricityType: string
  flatConfig: string
  month: string
  name: string
  peakConfig: string
  tipConfig: string
  valleyConfig: string
  whetherToExecute: '' | '否' | '是'
}

type PriceFormErrors = Partial<Record<keyof PriceForm, string>>

type ManageRow = PriceTypeConfig & { isNew: boolean }

type FlatRegion = {
  hasChildren: boolean
  key: string
  level: number
  parentKeys: string[]
  title: string
}

const EMPTY_FILTERS: PriceFilters = { area: '', month: '' }

const EMPTY_FORM: PriceForm = {
  additionalFees: '',
  electricityType: '',
  flatConfig: '',
  month: '',
  name: '',
  peakConfig: '',
  tipConfig: '',
  valleyConfig: '',
  whetherToExecute: '',
}

function display(value: unknown, fallback = '-') {
  if (value === null || value === undefined) return fallback
  const text = String(value).trim()
  return text === '' ? fallback : text
}

/** 价格输入框文案 -> 接口数字（空值提交 null） */
function priceValue(text: string): null | number {
  const trimmed = text.trim()
  if (trimmed === '') return null
  const num = Number(trimmed)
  return Number.isFinite(num) ? num : null
}

function isNumeric(text: string) {
  const trimmed = text.trim()
  return trimmed === '' || Number.isFinite(Number(trimmed))
}

/** 参考页 typesOf：按 category 过滤后按 sort、名称排序 */
function sortTypes(list: PriceTypeConfig[]) {
  return [...list].sort(
    (left, right) =>
      left.sort - right.sort || left.name.localeCompare(right.name)
  )
}

function timestamp() {
  const now = new Date()
  const pad = (value: number) => String(value).padStart(2, '0')
  return `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(
    now.getHours()
  )}${pad(now.getMinutes())}${pad(now.getSeconds())}`
}

/** 金额输入 + 「元/kWh」单位（参考页 `.price-money-field`） */
function MoneyField({
  onChangeText,
  value,
}: {
  onChangeText: (text: string) => void
  value: string
}) {
  return (
    <XStack width="100%" items="center" gap={6}>
      <YStack flex={1} minW={0}>
        <AppInput
          value={value}
          onChangeText={onChangeText}
          placeholder="请输入"
          keyboardType="decimal-pad"
        />
      </YStack>
      <Text fontSize={12} color="$gray10" shrink={0}>
        元/kWh
      </Text>
    </XStack>
  )
}

function PriceConfigContent() {
  const { width } = useWindowDimensions()
  const narrow = width < 768

  /* -------------------------------- 基础数据 -------------------------------- */

  const [priceTypes, setPriceTypes] = useState<PriceTypeConfig[]>([])
  const [regionTree, setRegionTree] = useState<RegionTreeNode[]>([])
  const [regionOptions, setRegionOptions] = useState<RegionOption[]>([])
  const [nameMap, setNameMap] = useState<Map<string, string>>(() => new Map())

  /* -------------------------------- 列表状态 -------------------------------- */

  const [rows, setRows] = useState<PriceRow[]>([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(10)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<null | string>(null)
  const [notice, setNotice] = useState<null | Notice>(null)
  const [tableSize, setTableSize] = useState<'middle' | 'small'>('small')

  const [activeCategory, setActiveCategory] = useState<PriceCategory>(BINARY)
  const [activeTypeId, setActiveTypeId] = useState('')

  const [filters, setFilters] = useState<PriceFilters>(EMPTY_FILTERS)
  const [applied, setApplied] = useState<PriceFilters>(EMPTY_FILTERS)
  const [reloadToken, setReloadToken] = useState(0)

  const [selectedIds, setSelectedIds] = useState<string[]>([])

  // 列设置
  const [visibleKeys, setVisibleKeys] = useState<string[]>([
    ...DEFAULT_VISIBLE_KEYS,
  ])
  const [columnOpen, setColumnOpen] = useState(false)
  const [draftKeys, setDraftKeys] = useState<string[]>([
    ...DEFAULT_VISIBLE_KEYS,
  ])

  // 新建 / 编辑电价
  const [formOpen, setFormOpen] = useState(false)
  const [editingId, setEditingId] = useState<null | string>(null)
  const [form, setForm] = useState<PriceForm>(EMPTY_FORM)
  const [formErrors, setFormErrors] = useState<PriceFormErrors>({})
  const [formError, setFormError] = useState<null | string>(null)
  const [saving, setSaving] = useState(false)
  const [checkedKeys, setCheckedKeys] = useState<string[]>([])
  const [expandedKeys, setExpandedKeys] = useState<string[]>([])

  // 电价类型管理
  const [typeManageOpen, setTypeManageOpen] = useState(false)
  const [manageCategory, setManageCategory] = useState<PriceCategory>(BINARY)
  const [editingUuid, setEditingUuid] = useState('')
  const [newDraft, setNewDraft] = useState(false)
  const [draftName, setDraftName] = useState('')
  const [draftSort, setDraftSort] = useState('1')
  const [typeError, setTypeError] = useState<null | string>(null)

  // 删除确认
  const [deleteTarget, setDeleteTarget] = useState<null | PriceRow>(null)
  const [batchDeleteOpen, setBatchDeleteOpen] = useState(false)
  const [typeDeleteTarget, setTypeDeleteTarget] =
    useState<null | PriceTypeConfig>(null)

  /* ------------------------------- 派生 / 工具 ------------------------------- */

  const typesOf = useCallback(
    (category: PriceCategory) =>
      sortTypes(priceTypes.filter((item) => item.category === category)),
    [priceTypes]
  )

  const categoryTypes = useMemo(
    () => typesOf(activeCategory),
    [activeCategory, typesOf]
  )

  const typeTabs = useMemo(
    () =>
      categoryTypes.map((item) => ({ label: item.name, value: item.uuid })),
    [categoryTypes]
  )

  const typeSelectOptions = useMemo(
    () =>
      CATEGORY_OPTIONS.flatMap((category) =>
        typesOf(category.value).map((item) => ({
          label: item.name,
          value: item.uuid,
        }))
      ),
    [typesOf]
  )

  const regionOptionMap = useMemo(
    () => new Map(regionOptions.map((option) => [option.key, option])),
    [regionOptions]
  )

  const childrenMap = useMemo(() => {
    const map = new Map<string, string[]>()
    for (const option of regionOptions) {
      const parent = option.parentKeys[option.parentKeys.length - 1]
      if (!parent) continue
      const list = map.get(parent) ?? []
      list.push(option.key)
      map.set(parent, list)
    }
    return map
  }, [regionOptions])

  /** 已选区域：只展示勾选层级最高的节点（整市勾选时展示「山西省太原市」） */
  const selectedRegions = useMemo(() => {
    const checked = new Set(checkedKeys)
    return regionOptions.filter(
      (option) =>
        checked.has(option.key) &&
        !option.parentKeys.some((key) => checked.has(key))
    )
  }, [checkedKeys, regionOptions])

  /** 区域树拍平（配合展开状态渲染缩进列表） */
  const flatRegions = useMemo(() => {
    const out: FlatRegion[] = []
    const walk = (
      nodes: RegionTreeNode[],
      level: number,
      parentKeys: string[]
    ) => {
      for (const node of nodes) {
        const hasChildren =
          Array.isArray(node.children) && node.children.length > 0
        out.push({
          hasChildren,
          key: node.key,
          level,
          parentKeys,
          title: node.title,
        })
        if (hasChildren && node.children) {
          walk(node.children, level + 1, [...parentKeys, node.key])
        }
      }
    }
    walk(regionTree, 1, [])
    return out
  }, [regionTree])

  const visibleRegions = useMemo(
    () =>
      flatRegions.filter((region) =>
        region.parentKeys.every((key) => expandedKeys.includes(key))
      ),
    [expandedKeys, flatRegions]
  )

  /* -------------------------------- 数据加载 -------------------------------- */

  const reloadTypes = useCallback(async () => {
    try {
      setPriceTypes(await fetchPriceTypes())
    } catch {
      // 类型接口失败时保留已有页签，错误由列表请求统一提示
    }
  }, [])

  useEffect(() => {
    let cancelled = false
    void fetchPriceTypes()
      .then((list) => {
        if (!cancelled) setPriceTypes(list)
      })
      .catch(() => {
        if (!cancelled) setPriceTypes([])
      })
    void fetchRegionTree()
      .then((result) => {
        if (cancelled) return
        setRegionTree(result.tree)
        setRegionOptions(result.options)
        setNameMap(result.nameMap)
      })
      .catch(() => {
        // 区域接口失败（源站内置重试）时保持空树，页面不伪造区域
      })
    return () => {
      cancelled = true
    }
  }, [])

  /** 当前页签必须属于当前两级分类；类型被删除 / 分类切换后自动落到第一个页签 */
  useEffect(() => {
    const list = typesOf(activeCategory)
    if (list.some((item) => item.uuid === activeTypeId)) return
    setActiveTypeId(list[0]?.uuid ?? '')
  }, [activeCategory, activeTypeId, typesOf])

  useEffect(() => {
    if (!activeTypeId) {
      setRows([])
      setTotal(0)
      setLoading(false)
      return
    }

    let cancelled = false
    setLoading(true)
    setError(null)
    void queryPricePage(
      {
        area: applied.area || undefined,
        current: page,
        electricityType: activeTypeId,
        month: applied.month || undefined,
        pageSize,
      },
      priceTypes,
      nameMap
    )
      .then((result) => {
        if (cancelled) return
        setRows(result.items)
        setTotal(result.total)
      })
      .catch((err) => {
        if (cancelled) return
        setRows([])
        setTotal(0)
        setError(err instanceof Error ? err.message : '加载失败')
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })

    return () => {
      cancelled = true
    }
  }, [activeTypeId, applied, nameMap, page, pageSize, priceTypes, reloadToken])

  const reload = () => setReloadToken((token) => token + 1)

  const selectCategory = useCallback(
    (category: PriceCategory, typeId?: string) => {
      setActiveCategory(category)
      const list = typesOf(category)
      const next =
        typeId && list.some((item) => item.uuid === typeId)
          ? typeId
          : (list[0]?.uuid ?? '')
      setActiveTypeId(next)
      setPage(1)
      setSelectedIds([])
    },
    [typesOf]
  )

  const handleCategoryChange = (value: string) => {
    if (value === BINARY || value === UNITARY) {
      selectCategory(value)
    }
  }

  const handleTabChange = (value: string) => {
    setActiveTypeId(value)
    setPage(1)
    setSelectedIds([])
  }

  const handleSearch = () => {
    setApplied({ ...filters })
    setPage(1)
    setSelectedIds([])
  }

  const handleReset = () => {
    setFilters(EMPTY_FILTERS)
    setApplied(EMPTY_FILTERS)
    setPage(1)
    setSelectedIds([])
    reload()
  }

  const handleRefresh = () => {
    void reloadTypes()
    reload()
    setNotice({ text: '刷新成功', tone: 'success' })
  }

  /* ------------------------------ 新建 / 编辑电价 ----------------------------- */

  const resetForm = () => {
    setForm({
      ...EMPTY_FORM,
      electricityType: activeTypeId || priceTypes[0]?.uuid || '',
    })
    setFormErrors({})
    setFormError(null)
    setCheckedKeys([])
    setExpandedKeys(regionTree.map((node) => node.key))
  }

  const expandForRegions = (keys: string[]) => {
    const expanded = new Set(regionTree.map((node) => node.key))
    for (const key of keys) {
      const option = regionOptionMap.get(key)
      if (!option) continue
      option.parentKeys.forEach((parentKey) => expanded.add(parentKey))
      if (option.hasChildren) expanded.add(key)
    }
    setExpandedKeys([...expanded])
  }

  const fillForm = (row: PriceRow) => {
    setForm({
      additionalFees: String(row.additionalFees ?? ''),
      electricityType: row.electricityType || activeTypeId,
      flatConfig: row.flatConfig === null ? '' : String(row.flatConfig),
      month: row.month,
      name: row.name,
      peakConfig: row.peakConfig === null ? '' : String(row.peakConfig),
      tipConfig: row.tipConfig === null ? '' : String(row.tipConfig),
      valleyConfig: row.valleyConfig === null ? '' : String(row.valleyConfig),
      whetherToExecute: row.whetherToExecute,
    })
    setFormErrors({})
    setFormError(null)
    const nextChecked = row.regionUuids.filter((key) => regionOptionMap.has(key))
    setCheckedKeys(nextChecked)
    expandForRegions(nextChecked)
  }

  const openCreate = () => {
    setEditingId(null)
    resetForm()
    setFormOpen(true)
  }

  const openEdit = async (row: PriceRow) => {
    setEditingId(row.id)
    let detail = row
    try {
      const remote = await fetchElectricityPriceDetail(row.id, priceTypes, nameMap)
      if (remote) detail = remote
    } catch {
      // 详情接口失败时退回列表行数据
    }
    fillForm(detail)
    setFormOpen(true)
  }

  const closeForm = () => {
    if (saving) return
    setFormOpen(false)
  }

  const descendantsOf = (key: string) => {
    const out: string[] = []
    const stack = [key]
    while (stack.length > 0) {
      const current = stack.pop()!
      out.push(current)
      const kids = childrenMap.get(current)
      if (kids) stack.push(...kids)
    }
    return out
  }

  /** antd Tree 的勾选语义：勾选级联子节点，父节点在子节点全选时才算勾选 */
  const toggleRegion = (key: string) => {
    const next = new Set(checkedKeys)
    const target = descendantsOf(key)
    if (next.has(key)) {
      target.forEach((item) => next.delete(item))
    } else {
      target.forEach((item) => next.add(item))
    }
    const ancestors = regionOptionMap.get(key)?.parentKeys ?? []
    for (let index = ancestors.length - 1; index >= 0; index -= 1) {
      const parent = ancestors[index]!
      const kids = childrenMap.get(parent) ?? []
      if (kids.length > 0 && kids.every((item) => next.has(item))) {
        next.add(parent)
      } else {
        next.delete(parent)
      }
    }
    setCheckedKeys([...next])
  }

  const toggleExpand = (key: string) => {
    setExpandedKeys((prev) =>
      prev.includes(key) ? prev.filter((item) => item !== key) : [...prev, key]
    )
  }

  const validateForm = () => {
    const next: PriceFormErrors = {}
    if (form.name.trim().length > NAME_MAX) next.name = `最多 ${NAME_MAX} 个字符`
    if (!form.electricityType) next.electricityType = '请选择电价类型'
    if (!form.additionalFees.trim()) {
      next.additionalFees = '请输入政府性基金及附加费用'
    } else if (!isNumeric(form.additionalFees)) {
      next.additionalFees = '请输入正确的政府性基金及附加费用'
    }
    if (!form.month) next.month = '请选择执行月份'
    if (!form.whetherToExecute) next.whetherToExecute = '请选择是否执行尖峰电价'
    if (!isNumeric(form.tipConfig)) next.tipConfig = '请输入正确的电价'
    if (!isNumeric(form.peakConfig)) next.peakConfig = '请输入正确的电价'
    if (!isNumeric(form.flatConfig)) next.flatConfig = '请输入正确的电价'
    if (!isNumeric(form.valleyConfig)) next.valleyConfig = '请输入正确的电价'
    setFormErrors(next)
    return Object.keys(next).length === 0
  }

  const handleSubmit = async () => {
    setFormError(null)
    if (!validateForm()) return

    const regions = selectedRegions
    if (regions.length === 0) {
      setFormError('请选择电价区域')
      return
    }

    const type = priceTypes.find((item) => item.uuid === form.electricityType)
    if (!type) {
      setFormError('请选择电价类型')
      return
    }

    const firstRegion = regions[0]!
    const location = `${firstRegion.cityTitle ?? firstRegion.title}${
      firstRegion.districtTitle ?? ''
    }`
    const autoName = `${location}${type.name}电价`

    const payload: Partial<PriceRow> = {
      additionalFees: Number(form.additionalFees) || 0,
      electricityType: type.uuid,
      flatConfig: priceValue(form.flatConfig),
      month: form.month,
      name: form.name.trim() || autoName,
      peakConfig: priceValue(form.peakConfig),
      regionUuids: checkedKeys.filter((key) => regionOptionMap.has(key)),
      tipConfig: priceValue(form.tipConfig),
      valleyConfig: priceValue(form.valleyConfig),
      whetherToExecute: form.whetherToExecute === '是' ? '是' : '否',
    }

    setSaving(true)
    try {
      if (editingId) {
        await updateElectricityPrice(editingId, payload)
        setNotice({ text: '电价已更新', tone: 'success' })
      } else {
        await createElectricityPrice(payload)
        setNotice({ text: '电价已创建', tone: 'success' })
      }
    } catch (err) {
      setFormError(err instanceof Error ? err.message : '保存失败')
      return
    } finally {
      setSaving(false)
    }

    setFormOpen(false)
    /* 保存的类型与当前页签不一致时自动切过去，避免「保存成功却看不到」 */
    const tabChanged =
      activeCategory !== type.category || activeTypeId !== type.uuid
    selectCategory(type.category, type.uuid)
    if (!tabChanged) {
      setPage(1)
      reload()
    }
  }

  /* ---------------------------------- 删除 ---------------------------------- */

  const handleDelete = async () => {
    const target = deleteTarget
    setDeleteTarget(null)
    if (!target) return
    try {
      await deleteElectricityPrices([target.id])
      const nextPage = rows.length === 1 && page > 1 ? page - 1 : page
      setPage(nextPage)
      setSelectedIds([])
      reload()
      setNotice({ text: '删除成功', tone: 'success' })
    } catch (err) {
      setError(err instanceof Error ? err.message : '删除失败')
    }
  }

  const handleBatchDelete = async () => {
    const ids = [...selectedIds]
    setBatchDeleteOpen(false)
    if (ids.length === 0) return
    try {
      await deleteElectricityPrices(ids)
      setSelectedIds([])
      setPage(1)
      reload()
      setNotice({ text: `已删除 ${ids.length} 条电价`, tone: 'success' })
    } catch (err) {
      setError(err instanceof Error ? err.message : '批量删除失败')
    }
  }

  /* -------------------------------- 电价类型管理 ------------------------------- */

  const nextSort = () =>
    typesOf(manageCategory).reduce(
      (max, item) => Math.max(max, item.sort),
      0
    ) + 1

  const manageRows = useMemo<ManageRow[]>(() => {
    const list: ManageRow[] = typesOf(manageCategory).map((item) => ({
      ...item,
      isNew: false,
    }))
    if (newDraft) {
      list.push({
        category: manageCategory,
        id: '',
        isNew: true,
        name: '',
        sort: nextSort(),
        uuid: NEW_TYPE_UUID,
      })
    }
    return list
  }, [manageCategory, newDraft, typesOf])

  const cancelEdit = () => {
    setEditingUuid('')
    setNewDraft(false)
    setDraftName('')
    setDraftSort('1')
  }

  const openTypeManage = () => {
    setManageCategory(activeCategory)
    cancelEdit()
    setTypeError(null)
    setTypeManageOpen(true)
  }

  const handleManageCategoryChange = (value: string) => {
    if (value !== BINARY && value !== UNITARY) return
    setManageCategory(value)
    cancelEdit()
    setTypeError(null)
  }

  const startEdit = (record: ManageRow) => {
    setEditingUuid(record.uuid)
    setNewDraft(false)
    setDraftName(record.name)
    setDraftSort(String(record.sort))
    setTypeError(null)
  }

  const startCreate = () => {
    if (editingUuid) cancelEdit()
    setNewDraft(true)
    setEditingUuid(NEW_TYPE_UUID)
    setDraftName('')
    setDraftSort(String(nextSort()))
    setTypeError(null)
  }

  const saveEdit = async () => {
    if (!editingUuid) return
    const name = draftName.trim()
    if (!name) {
      setTypeError('名称不能为空')
      return
    }
    const duplicate = priceTypes.some(
      (item) =>
        item.uuid !== editingUuid &&
        item.category === manageCategory &&
        item.name === name
    )
    if (duplicate) {
      setTypeError('该电价类型已存在')
      return
    }

    const sort = Math.max(1, Math.round(Number(draftSort) || 1))
    setTypeError(null)
    try {
      if (editingUuid === NEW_TYPE_UUID) {
        await createElectricityType({ category: manageCategory, name, sort })
      } else {
        const target = priceTypes.find((item) => item.uuid === editingUuid)
        if (!target) return
        await updateElectricityType({ ...target, name, sort })
      }
    } catch (err) {
      setTypeError(err instanceof Error ? err.message : '保存失败')
      return
    }

    cancelEdit()
    await reloadTypes()
    setNotice({ text: '保存成功！', tone: 'success' })
  }

  const handleDeleteType = async () => {
    const record = typeDeleteTarget
    setTypeDeleteTarget(null)
    if (!record) return
    try {
      await deleteElectricityType(record.id)
      if (activeTypeId === record.uuid) selectCategory(activeCategory)
      await reloadTypes()
      setNotice({ text: '删除成功！', tone: 'success' })
    } catch (err) {
      setTypeError(err instanceof Error ? err.message : '删除失败')
    }
  }

  const requestDeleteType = (record: ManageRow) => {
    if (record.uuid === NEW_TYPE_UUID) {
      cancelEdit()
      return
    }
    if (typesOf(record.category).length <= 1) {
      setTypeError('至少保留一种电价类型')
      return
    }
    setTypeDeleteTarget(record)
  }

  /* ------------------------------- 列设置 / 导出 ------------------------------ */

  const openColumns = () => {
    setDraftKeys([...visibleKeys])
    setColumnOpen(true)
  }

  const resetDraftKeys = () => setDraftKeys([...DEFAULT_VISIBLE_KEYS])

  const applyColumns = () => {
    if (draftKeys.length === 0) {
      setNotice({ text: '请至少保留一列表格数据', tone: 'warning' })
      return
    }
    setVisibleKeys([...draftKeys])
    setColumnOpen(false)
    setNotice({ text: '列设置已更新', tone: 'success' })
  }

  const typeName = (uuid: string) =>
    priceTypes.find((item) => item.uuid === uuid)?.name ?? ''

  const exportCsv = async () => {
    if (Platform.OS !== 'web') {
      setNotice({ text: '当前平台不支持导出，请在 Web 端使用', tone: 'warning' })
      return
    }

    let exported = rows
    try {
      const result = await queryAllPrices(
        {
          area: applied.area || undefined,
          electricityType: activeTypeId || undefined,
          month: applied.month || undefined,
        },
        priceTypes,
        nameMap
      )
      exported = result.items
    } catch {
      // 导出接口失败时退回当前页数据
    }

    const header = [
      '电价名称',
      '执行月份',
      '应用区域',
      '电价类型',
      '政府性基金及附加费用(元/kWh)',
      '尖峰电价',
      '尖值电价(元/kWh)',
      '峰值电价(元/kWh)',
      '平值电价(元/kWh)',
      '谷值电价(元/kWh)',
    ]
    const body = exported.map((row) => [
      row.name,
      row.month,
      row.area,
      typeName(row.electricityType),
      row.additionalFees.toFixed(4),
      row.whetherToExecute,
      row.tipConfig === null ? '-' : row.tipConfig.toFixed(4),
      row.peakConfig === null ? '-' : row.peakConfig.toFixed(4),
      row.flatConfig === null ? '-' : row.flatConfig.toFixed(4),
      row.valleyConfig === null ? '-' : row.valleyConfig.toFixed(4),
    ])
    const csv = [header, ...body]
      .map((cells) =>
        cells
          .map((cell) => `"${String(cell).replaceAll('"', '""')}"`)
          .join(',')
      )
      .join('\r\n')
    const blob = new Blob([`\uFEFF${csv}`], {
      type: 'text/csv;charset=utf-8',
    })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `电价维护-${timestamp()}.csv`
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
    setNotice({ text: `已导出 ${exported.length} 条电价数据`, tone: 'success' })
  }

  /* ---------------------------------- 表格 ---------------------------------- */

  const columns: DataTableColumn<PriceRow>[] = [
    {
      key: 'name',
      title: '电价名称',
      width: 340,
      render: (row) => (
        <Text fontSize={14} color="$color" numberOfLines={2}>
          {display(row.name)}
        </Text>
      ),
    },
    {
      key: 'month',
      title: '执行月份',
      width: 150,
      render: (row) => (
        <Text fontSize={14} color="$color">
          {display(row.month)}
        </Text>
      ),
    },
    {
      key: 'area',
      title: '应用区域',
      width: 280,
      render: (row) => (
        <Text fontSize={14} color="$color" numberOfLines={2}>
          {display(row.area)}
        </Text>
      ),
    },
    {
      key: '__operation',
      title: '操作',
      width: 128,
      fixed: 'right',
      render: (row) => (
        <XStack gap={8} items="center" justify="flex-end">
          <AppButton size="sm" variant="link" onPress={() => void openEdit(row)}>
            编辑
          </AppButton>
          <AppButton
            size="sm"
            variant="link"
            danger
            onPress={() => setDeleteTarget(row)}
          >
            删除
          </AppButton>
        </XStack>
      ),
    },
  ]

  const optionalKeys = new Set<string>(DEFAULT_VISIBLE_KEYS)
  const visibleColumns = columns.filter(
    (column) =>
      column.key === '__operation' ||
      !optionalKeys.has(column.key) ||
      visibleKeys.includes(column.key)
  )

  const pages = Math.max(1, Math.ceil(total / pageSize))

  const manageColumns: DataTableColumn<ManageRow>[] = [
    {
      key: 'name',
      title: '名称',
      render: (row) =>
        editingUuid === row.uuid ? (
          <AppInput
            size="sm"
            value={draftName}
            onChangeText={setDraftName}
            placeholder="请输入名称"
            maxLength={TYPE_NAME_MAX}
          />
        ) : (
          <Text fontSize={14} color="$color" numberOfLines={1}>
            {row.name}
          </Text>
        ),
    },
    {
      key: 'sort',
      title: '排序',
      width: 80,
      render: (row) =>
        editingUuid === row.uuid ? (
          <AppInput
            size="sm"
            value={draftSort}
            onChangeText={setDraftSort}
            placeholder="请输入"
            keyboardType="number-pad"
          />
        ) : (
          <Text fontSize={14} color="$color">
            {row.sort}
          </Text>
        ),
    },
    {
      key: '__operation',
      title: '操作',
      width: 150,
      fixed: 'right',
      render: (row) =>
        editingUuid === row.uuid ? (
          <XStack gap={8} items="center" justify="flex-end">
            <AppButton size="sm" variant="link" onPress={() => void saveEdit()}>
              保存
            </AppButton>
            <AppButton size="sm" variant="link" onPress={cancelEdit}>
              取消
            </AppButton>
            <AppButton
              size="sm"
              variant="link"
              danger
              onPress={() => requestDeleteType(row)}
            >
              删除
            </AppButton>
          </XStack>
        ) : (
          <XStack justify="flex-end" width="100%">
            <AppButton size="sm" variant="link" onPress={() => startEdit(row)}>
              编辑
            </AppButton>
          </XStack>
        ),
    },
  ]

  const rowWidth = narrow ? '100%' : '48%'

  return (
    <PageShell
      title="电价维护"
      extra={
        <>
          <AppButton variant="default" onPress={openTypeManage}>
            电价类型管理
          </AppButton>
          <AppButton variant="primary" onPress={openCreate}>
            新建电价
          </AppButton>
        </>
      }
    >
      <FilterCard
        actions={
          <>
            <AppButton variant="default" onPress={handleReset}>
              重置
            </AppButton>
            <AppButton variant="primary" loading={loading} onPress={handleSearch}>
              查询
            </AppButton>
          </>
        }
      >
        <FilterGrid>
          <FilterRow label="执行月份">
            <DateField
              mode="month"
              value={filters.month}
              placeholder="请选择月份"
              onChange={(value) =>
                setFilters((prev) => ({ ...prev, month: value }))
              }
            />
          </FilterRow>
          <FilterRow label="应用区域">
            <AppInput
              value={filters.area}
              onChangeText={(text) =>
                setFilters((prev) => ({ ...prev, area: text }))
              }
              placeholder="请输入"
              allowClear
              onSubmitEditing={handleSearch}
            />
          </FilterRow>
        </FilterGrid>
      </FilterCard>

      <TableCard
        tabs={
          <XStack
            width="100%"
            items="center"
            gap={12}
            flexWrap="wrap"
            minW={0}
          >
            <YStack width={120} shrink={0}>
              <AppSelect
                options={CATEGORY_OPTIONS}
                value={activeCategory}
                onChange={handleCategoryChange}
              />
            </YStack>
            <YStack flex={1} minW={0}>
              <TableTabs
                tabs={typeTabs}
                value={activeTypeId}
                onChange={handleTabChange}
              />
            </YStack>
          </XStack>
        }
        toolbar={
          <TableToolbar
            size={tableSize}
            selectedCount={selectedIds.length}
            onExport={() => void exportCsv()}
            onRefresh={handleRefresh}
            onToggleDensity={() =>
              setTableSize((prev) => (prev === 'small' ? 'middle' : 'small'))
            }
            onColumnSetting={openColumns}
          >
            <AppButton
              variant="default"
              disabled={selectedIds.length === 0}
              onPress={() => setBatchDeleteOpen(true)}
            >
              批量删除
            </AppButton>
          </TableToolbar>
        }
      >
        {notice ? (
          <Text
            fontSize={12}
            color={notice.tone === 'success' ? '$green10' : '$yellow10'}
            mb={8}
          >
            {notice.text}
          </Text>
        ) : null}
        {error ? (
          <XStack width="100%" mb={12}>
            <Alert variant="error" title="加载失败" message={error} />
          </XStack>
        ) : null}

        <DataTable
          columns={visibleColumns}
          rows={rows}
          rowKey={(row) => row.id}
          size={tableSize}
          selectable
          selectedKeys={selectedIds}
          onSelectionChange={setSelectedIds}
          loading={loading}
          emptyText="暂无数据"
        />

        <TablePager
          page={page}
          pageSize={pageSize}
          pages={pages}
          total={total}
          loading={loading}
          pageSizeOptions={PAGE_SIZE_OPTIONS}
          onPageChange={setPage}
          onPageSizeChange={(size) => {
            setPageSize(size)
            setPage(1)
          }}
        />
      </TableCard>

      {/* 新建 / 编辑电价：左侧电价区域 + 右侧电价信息（字段顺序同参考页） */}
      <AppModal
        open={formOpen}
        onClose={closeForm}
        title={editingId ? '编辑电价' : '新建电价'}
        width={980}
        footer={
          <XStack gap={8} justify="flex-end">
            <AppButton variant="default" disabled={saving} onPress={closeForm}>
              取消
            </AppButton>
            <AppButton
              variant="primary"
              loading={saving}
              onPress={() => void handleSubmit()}
            >
              保存
            </AppButton>
          </XStack>
        }
      >
        <XStack
          width="100%"
          gap={20}
          items="flex-start"
          flexDirection={narrow ? 'column' : 'row'}
        >
          <YStack
            width={narrow ? '100%' : 260}
            shrink={0}
            p={12}
            borderWidth={1}
            borderColor="$borderColor"
            rounded={8}
            gap={10}
          >
            <Text fontSize={14} fontWeight="600" color="$color">
              电价区域
            </Text>
            <ScrollView height={narrow ? 180 : 360} showsVerticalScrollIndicator>
              <YStack gap={2}>
                {visibleRegions.map((region) => (
                  <XStack
                    key={region.key}
                    width="100%"
                    items="center"
                    gap={6}
                    pl={(region.level - 1) * 16}
                    py={3}
                    minW={0}
                  >
                    {region.hasChildren ? (
                      <XStack
                        width={16}
                        height={16}
                        items="center"
                        justify="center"
                        cursor="pointer"
                        aria-label={expandedKeys.includes(region.key) ? '收起' : '展开'}
                        onPress={() => toggleExpand(region.key)}
                        hoverStyle={{ opacity: 0.7 }}
                        pressStyle={{ opacity: 0.5 }}
                      >
                        <Text fontSize={10} lineHeight={12} color="$gray10">
                          {expandedKeys.includes(region.key) ? '▾' : '▸'}
                        </Text>
                      </XStack>
                    ) : (
                      <YStack width={16} />
                    )}
                    <Checkbox
                      label={region.title}
                      checked={checkedKeys.includes(region.key)}
                      onChange={() => toggleRegion(region.key)}
                    />
                  </XStack>
                ))}
                {visibleRegions.length === 0 ? (
                  <EmptyState text="暂无区域数据" compact />
                ) : null}
              </YStack>
            </ScrollView>
            <YStack pt={8} borderTopWidth={1} borderColor="$borderColor">
              <Text fontSize={12} color="$gray10">
                已选 {selectedRegions.length} 个区域
              </Text>
            </YStack>
          </YStack>

          <YStack flex={1} minW={0} gap={16}>
            <Text fontSize={14} fontWeight="600" color="$color">
              电价信息
            </Text>

            {formError ? (
              <Text fontSize={12} lineHeight={18} color="$red10">
                {formError}
              </Text>
            ) : null}

            <XStack width="100%" flexWrap="wrap" gap={16}>
              <YStack width={rowWidth} minW={0}>
                <FormItem
                  label="电价类型"
                  required
                  error={formErrors.electricityType}
                >
                  <AppSelect
                    options={typeSelectOptions}
                    value={form.electricityType}
                    placeholder="请选择电价类型"
                    onChange={(value) =>
                      setForm((prev) => ({ ...prev, electricityType: value }))
                    }
                  />
                </FormItem>
              </YStack>

              <YStack width={rowWidth} minW={0}>
                <FormItem label="电价名称" error={formErrors.name}>
                  <AppInput
                    value={form.name}
                    onChangeText={(text) =>
                      setForm((prev) => ({ ...prev, name: text }))
                    }
                    placeholder="自动生成"
                    maxLength={NAME_MAX}
                    allowClear
                  />
                </FormItem>
              </YStack>

              <YStack width={rowWidth} minW={0}>
                <FormItem
                  label="政府性基金及附加费用"
                  required
                  error={formErrors.additionalFees}
                >
                  <MoneyField
                    value={form.additionalFees}
                    onChangeText={(text) =>
                      setForm((prev) => ({ ...prev, additionalFees: text }))
                    }
                  />
                </FormItem>
              </YStack>

              <YStack width={rowWidth} minW={0}>
                <FormItem label="执行月份" required error={formErrors.month}>
                  <DateField
                    mode="month"
                    value={form.month}
                    placeholder="请选择执行月份"
                    onChange={(value) =>
                      setForm((prev) => ({ ...prev, month: value }))
                    }
                  />
                </FormItem>
              </YStack>
            </XStack>

            <FormItem
              label="尖峰电价"
              required
              error={formErrors.whetherToExecute}
            >
              <RadioGroupField
                options={[
                  { label: '是', value: '是' },
                  { label: '否', value: '否' },
                ]}
                value={form.whetherToExecute}
                orientation="horizontal"
                onChange={(value) =>
                  setForm((prev) => ({
                    ...prev,
                    whetherToExecute: value === '是' ? '是' : '否',
                  }))
                }
              />
            </FormItem>

            <XStack width="100%" flexWrap="wrap" gap={16}>
              <YStack width={rowWidth} minW={0}>
                <FormItem label="尖值电价" error={formErrors.tipConfig}>
                  <MoneyField
                    value={form.tipConfig}
                    onChangeText={(text) =>
                      setForm((prev) => ({ ...prev, tipConfig: text }))
                    }
                  />
                </FormItem>
              </YStack>
              <YStack width={rowWidth} minW={0}>
                <FormItem label="峰值电价" error={formErrors.peakConfig}>
                  <MoneyField
                    value={form.peakConfig}
                    onChangeText={(text) =>
                      setForm((prev) => ({ ...prev, peakConfig: text }))
                    }
                  />
                </FormItem>
              </YStack>
              <YStack width={rowWidth} minW={0}>
                <FormItem label="平值电价" error={formErrors.flatConfig}>
                  <MoneyField
                    value={form.flatConfig}
                    onChangeText={(text) =>
                      setForm((prev) => ({ ...prev, flatConfig: text }))
                    }
                  />
                </FormItem>
              </YStack>
              <YStack width={rowWidth} minW={0}>
                <FormItem label="谷值电价" error={formErrors.valleyConfig}>
                  <MoneyField
                    value={form.valleyConfig}
                    onChangeText={(text) =>
                      setForm((prev) => ({ ...prev, valleyConfig: text }))
                    }
                  />
                </FormItem>
              </YStack>
            </XStack>
          </YStack>
        </XStack>
      </AppModal>

      {/* 电价类型管理：按两部制 / 单一制维护名称与排序 */}
      <AppModal
        open={typeManageOpen}
        onClose={() => setTypeManageOpen(false)}
        title="电价类型管理"
        width={640}
      >
        <TableTabs
          tabs={[
            { label: '两部制', value: BINARY },
            { label: '单一制', value: UNITARY },
          ]}
          value={manageCategory}
          onChange={handleManageCategoryChange}
        />

        {typeError ? (
          <Text fontSize={12} lineHeight={18} color="$red10">
            {typeError}
          </Text>
        ) : null}

        <DataTable
          columns={manageColumns}
          rows={manageRows}
          rowKey={(row) => row.uuid}
          size="small"
          emptyText="暂无数据"
        />

        <AppButton
          variant="default"
          block
          disabled={editingUuid !== '' && !newDraft}
          onPress={startCreate}
        >
          新增电价类型
        </AppButton>

        <Text fontSize={12} color="$gray10">
          电价类型即电价维护列表上方的电压等级页签，排序值越小越靠前。
        </Text>
      </AppModal>

      {/* 列设置 */}
      <AppModal
        open={columnOpen}
        onClose={() => setColumnOpen(false)}
        title="列设置"
        width={420}
        footer={
          <XStack justify="space-between" items="center" width="100%">
            <AppButton variant="link" onPress={resetDraftKeys}>
              恢复默认
            </AppButton>
            <XStack gap={8}>
              <AppButton variant="default" onPress={() => setColumnOpen(false)}>
                取消
              </AppButton>
              <AppButton variant="primary" onPress={applyColumns}>
                确定
              </AppButton>
            </XStack>
          </XStack>
        }
      >
        <Text fontSize={14} color="$gray10">
          勾选需要在表格中展示的列，电价名称与操作为固定列。
        </Text>
        <YStack gap={12}>
          {OPTIONAL_COLUMNS.map((column) => (
            <Checkbox
              key={column.key}
              label={column.label}
              checked={draftKeys.includes(column.key)}
              onChange={() =>
                setDraftKeys((prev) =>
                  prev.includes(column.key)
                    ? prev.filter((key) => key !== column.key)
                    : [...prev, column.key]
                )
              }
            />
          ))}
        </YStack>
      </AppModal>

      {/* 删除确认：单条电价 / 批量删除 / 电价类型 */}
      <ConfirmModal
        open={deleteTarget !== null}
        title="删除确认"
        message={`确定删除电价「${deleteTarget?.name ?? ''}」（${
          deleteTarget?.month ?? ''
        } · ${deleteTarget?.area ?? ''}）吗？删除后不可恢复。`}
        confirmText="删除"
        cancelText="取消"
        danger
        onConfirm={() => void handleDelete()}
        onCancel={() => setDeleteTarget(null)}
      />

      <ConfirmModal
        open={batchDeleteOpen}
        title="批量删除"
        message={`已选择 ${selectedIds.length} 条电价，删除后不可恢复，确定继续吗？`}
        confirmText="删除"
        cancelText="取消"
        danger
        onConfirm={() => void handleBatchDelete()}
        onCancel={() => setBatchDeleteOpen(false)}
      />

      <ConfirmModal
        open={typeDeleteTarget !== null}
        title="删除确认"
        message={`确定删除电价类型「${typeDeleteTarget?.name ?? ''}」吗？删除后不可恢复。`}
        confirmText="删除"
        cancelText="取消"
        danger
        onConfirm={() => void handleDeleteType()}
        onCancel={() => setTypeDeleteTarget(null)}
      />
    </PageShell>
  )
}

export default function ChargingPricePage() {
  return (
    <PlatformGate platform="charging" title="营账 · 电价维护">
      <PriceConfigContent />
    </PlatformGate>
  )
}
