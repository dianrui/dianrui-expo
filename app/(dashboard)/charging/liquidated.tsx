import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  Popover,
  Text,
  useTheme,
  XStack,
  YStack,
} from 'tamagui'

import { DataTable, type DataTableColumn } from '@/components/DataTable'
import { PlatformGate } from '@/components/PlatformGate'
import { TablePager } from '@/components/TablePager'
import { Checkbox } from '@/components/form/Checkbox'
import { AppInput } from '@/components/form/Input'
import { AppSelect } from '@/components/form/Select'
import { DateField } from '@/components/kit/DateField'
import { Descriptions, type DescriptionItem } from '@/components/kit/Descriptions'
import { AppDrawer } from '@/components/kit/Drawer'
import { FormItem } from '@/components/kit/FormItem'
import { AppModal } from '@/components/kit/Modal'
import { Tag, type TagVariant } from '@/components/kit/Tag'
import {
  ColumnSettingIcon,
  ToolbarIcons,
} from '@/components/kit/ToolbarIcons'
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
  insertLiquidated,
  queryAllLiquidatedSettings,
  queryLiquidatedPage,
  queryLiquidatedSettings,
  queryStationBills,
  saveLiquidatedSetting,
  updateLiquidated,
  type LiquidatedQuery,
  type LiquidatedRow,
  type LiquidatedSettingRow,
  type StationBillOption,
} from '@/lib/api/charging'
import {
  querySettlementOrganizations,
  querySiteOptions,
  type AgingOption,
} from '@/lib/api/charging-aging'
import { gray } from '@/theme/colors'

/**
 * 营账 · 违约金管理
 *
 * 结构对齐 aofeine-yz `power-station/pages/charge-liquidated/index.vue`：
 *
 * PageShell(违约金管理)
 * ├─ FilterCard：结算组织 / 账单名称 / 是否违约
 * └─ TableCard：工具栏（违约金设置 / 生成违约金 + 导出/刷新/密度/列设置）
 *    → DataTable（行操作 查看 / 编辑）→ TablePager
 * 抽屉：违约金设置（按电站维护缴费期限与违约日利率）
 * 弹窗：生成违约金 / 违约金详情 / 编辑违约金 / 列设置
 *
 * 数据逻辑沿用 `@/lib/api/charging`，字段映射、校验与文案与参考页一致。
 */

const PAGE_SIZE_OPTIONS = [10, 20, 50]
const DEFAULT_DAY_RATE = 0.05
const DEFAULT_PAYMENT_PERIOD = 100

const YES_NO_OPTIONS: AgingOption[] = [
  { label: '是', value: '是' },
  { label: '否', value: '否' },
]

const PAYMENT_STATUS_OPTIONS: AgingOption[] = [
  { label: '已缴清', value: '已缴清' },
  { label: '未缴清', value: '未缴清' },
  { label: '未缴费', value: '未缴费' },
]

const OPTIONAL_COLUMNS = [
  { key: 'pending', label: '待缴金额(元)' },
  { key: 'startDate', label: '违约开始日期' },
  { key: 'days', label: '违约天数' },
  { key: 'dailyRate', label: '违约日利率' },
  { key: 'isLiquidated', label: '是否违约' },
  { key: 'paymentStatus', label: '缴费状态' },
  { key: 'amount', label: '违约金（元）' },
] as const

const DEFAULT_VISIBLE_KEYS = OPTIONAL_COLUMNS.map((column) => column.key)
const FIXED_COLUMN_KEYS = new Set(['organization', 'station', 'billName'])

const SETTING_COLUMNS = [
  { key: 'station', label: '电站' },
  { key: 'paymentPeriod', label: '缴费期限（天）' },
  { key: 'dayRate', label: '违约日利率（%）' },
  { key: 'operation', label: '操作' },
] as const

type LiquidatedFilters = {
  billName: string
  isLiquidated: string
  organization: string
}

const EMPTY_FILTERS: LiquidatedFilters = {
  billName: '',
  isLiquidated: '',
  organization: '',
}

type Notice = {
  text: string
  tone: 'error' | 'success' | 'warning'
}

function noticeColor(tone: Notice['tone']) {
  if (tone === 'success') return '$green10'
  if (tone === 'warning') return '$yellow10'
  return '$red10'
}

function display(value: unknown, fallback = '-') {
  if (value === null || value === undefined || value === '') return fallback
  return String(value)
}

/** 参考页 formatMoney：千分位 + 两位小数 */
function formatMoney(value: unknown) {
  const parsed = Number(value ?? 0)
  if (!Number.isFinite(parsed)) return '0.00'
  return parsed.toLocaleString('zh-CN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })
}

/** 参考页 formatRate：`0.05` -> `0.05%` */
function formatRate(value: unknown) {
  return `${Number(value ?? 0).toFixed(2)}%`
}

function paymentStatusVariant(status: string): TagVariant {
  if (status === '已缴清') return 'success'
  if (status === '未缴清') return 'warning'
  if (status === '未缴费') return 'error'
  return 'default'
}

function liquidatedVariant(flag: string): TagVariant {
  return flag === '是' ? 'error' : 'success'
}

function todayStart() {
  const now = new Date()
  return new Date(now.getFullYear(), now.getMonth(), now.getDate())
}

/** 参考页 `dayjs(startDate).isAfter(dayjs().startOf('day'))` */
function isAfterToday(value: string) {
  const matched = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim())
  if (!matched) return false
  const target = new Date(
    Number(matched[1]),
    Number(matched[2]) - 1,
    Number(matched[3])
  )
  return target.getTime() > todayStart().getTime()
}

/** 筛选条件 -> 接口查询参数（与参考页 buildQuery 一致） */
function toQuery(filters: LiquidatedFilters): LiquidatedQuery {
  return {
    electricityBillName: filters.billName.trim() || undefined,
    isLiquidated:
      filters.isLiquidated === ''
        ? undefined
        : filters.isLiquidated === '是'
          ? 'Liquidated'
          : 'normal',
    settlementOrganizationUuid: filters.organization || undefined,
  }
}

function ChargeLiquidatedContent() {
  const theme = useTheme()
  const iconColor = theme.gray9?.get?.() ?? gray[600]

  const [rows, setRows] = useState<LiquidatedRow[]>([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(10)
  const [filters, setFilters] = useState<LiquidatedFilters>(EMPTY_FILTERS)
  const [applied, setApplied] = useState<LiquidatedFilters>(EMPTY_FILTERS)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<null | string>(null)
  const [notice, setNotice] = useState<null | Notice>(null)
  const [tableSize, setTableSize] = useState<'middle' | 'small'>('small')

  const [organizationOptions, setOrganizationOptions] = useState<AgingOption[]>([])
  const [siteOptions, setSiteOptions] = useState<AgingOption[]>([])

  const [visibleKeys, setVisibleKeys] = useState<string[]>([
    ...DEFAULT_VISIBLE_KEYS,
  ])
  const [columnsOpen, setColumnsOpen] = useState(false)
  const [draftKeys, setDraftKeys] = useState<string[]>([...DEFAULT_VISIBLE_KEYS])

  // 违约金设置抽屉
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [settingsLoading, setSettingsLoading] = useState(false)
  const [settingRows, setSettingRows] = useState<LiquidatedSettingRow[]>([])
  const [settingCurrent, setSettingCurrent] = useState(1)
  const [settingPageSize, setSettingPageSize] = useState(10)
  const [settingTotal, setSettingTotal] = useState(0)
  const [settingTableSize, setSettingTableSize] = useState<'middle' | 'small'>(
    'small'
  )
  const [settingVisibleKeys, setSettingVisibleKeys] = useState<string[]>(
    SETTING_COLUMNS.map((column) => column.key)
  )
  const [editingId, setEditingId] = useState<null | string>(null)
  const [editDraft, setEditDraft] = useState({
    dayRate: String(DEFAULT_DAY_RATE),
    paymentPeriod: String(DEFAULT_PAYMENT_PERIOD),
  })
  const [settingsNotice, setSettingsNotice] = useState<null | Notice>(null)
  const [allSettings, setAllSettings] = useState<LiquidatedSettingRow[]>([])

  // 生成违约金
  const [generateOpen, setGenerateOpen] = useState(false)
  const [generateSaving, setGenerateSaving] = useState(false)
  const [billsLoading, setBillsLoading] = useState(false)
  const [stationBills, setStationBills] = useState<StationBillOption[]>([])
  const [generateForm, setGenerateForm] = useState({
    billName: '',
    dayRate: String(DEFAULT_DAY_RATE),
    startDate: '',
    station: '',
  })
  const [generateErrors, setGenerateErrors] = useState<Record<string, string>>({})

  // 详情 / 编辑
  const [viewOpen, setViewOpen] = useState(false)
  const [viewing, setViewing] = useState<LiquidatedRow | null>(null)
  const [editOpen, setEditOpen] = useState(false)
  const [editSaving, setEditSaving] = useState(false)
  const [editingRow, setEditingRow] = useState<LiquidatedRow | null>(null)
  const [editForm, setEditForm] = useState({
    dailyRate: String(DEFAULT_DAY_RATE),
    isLiquidated: '否' as '否' | '是',
    paymentStatus: '未缴费',
    startDate: '',
  })
  const [editError, setEditError] = useState<null | string>(null)

  const load = useCallback(
    async (nextPage: number, nextSize: number, nextFilters: LiquidatedFilters, options?: { append?: boolean }) => {
      setLoading(true)
      setError(null)
      try {
        const result = await queryLiquidatedPage({
          current: nextPage,
          pageSize: nextSize,
          ...toQuery(nextFilters),
        })
        const pagedList = result.items
        if (options?.append) setRows((prev) => [...prev, ...pagedList])
        else setRows(pagedList)
        setTotal(result.total)
        setPage(nextPage)
        setPageSize(nextSize)
        return true
      } catch (err) {
        // 不保留旧页数据，避免错误状态被误读成当前筛选结果
        setRows([])
        setTotal(0)
        setError(err instanceof Error ? err.message : '加载失败')
        return false
      } finally {
        setLoading(false)
      }
    },
    []
  )

  useEffect(() => {
    void load(1, 10, EMPTY_FILTERS)
  }, [load])

  useEffect(() => {
    let cancelled = false
    void querySettlementOrganizations()
      .then((options) => {
        if (!cancelled) setOrganizationOptions(options)
      })
      .catch(() => {})
    void querySiteOptions()
      .then((options) => {
        if (!cancelled) setSiteOptions(options)
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    if (!notice) return
    const timer = setTimeout(() => setNotice(null), 4000)
    return () => clearTimeout(timer)
  }, [notice])

  useEffect(() => {
    if (!settingsNotice) return
    const timer = setTimeout(() => setSettingsNotice(null), 4000)
    return () => clearTimeout(timer)
  }, [settingsNotice])

  const pages = Math.max(1, Math.ceil(total / pageSize))

  const pendingText = useMemo(() => {
    const bill = stationBills.find(
      (item) => item.agingId === generateForm.billName
    )
    return bill ? `${Number(bill.pending).toFixed(2)}元` : '-'
  }, [generateForm.billName, stationBills])

  function handleSearch() {
    setApplied(filters)
    setPage(1)
    void load(1, pageSize, filters)
  }

  function handleReset() {
    setFilters(EMPTY_FILTERS)
    setApplied(EMPTY_FILTERS)
    setPage(1)
    void load(1, pageSize, EMPTY_FILTERS)
  }

  function handlePageChange(nextPage: number, append = false) {
    const target = Math.min(Math.max(1, nextPage), pages)
    if (target === page) return
    void load(target, pageSize, applied, { append })
  }

  function handlePageSizeChange(size: number) {
    if (size === pageSize) return
    void load(1, size, applied)
  }

  async function handleRefresh() {
    const ok = await load(page, pageSize, applied)
    if (ok) setNotice({ text: '刷新成功', tone: 'success' })
  }

  function handleExport() {
    // 参考页按当前筛选条件拉全量并导出 CSV；Expo 端暂不提供 Blob 下载入口。
    setNotice({
      text: '导出功能暂未在 Expo 端开放，请在源站导出违约金数据。',
      tone: 'warning',
    })
  }

  function toggleDensity() {
    setTableSize((prev) => (prev === 'small' ? 'middle' : 'small'))
  }

  function openColumns() {
    setDraftKeys([...visibleKeys])
    setColumnsOpen(true)
  }

  function toggleDraft(key: string) {
    setDraftKeys((prev) =>
      prev.includes(key) ? prev.filter((item) => item !== key) : [...prev, key]
    )
  }

  function applyColumns() {
    if (draftKeys.length === 0) {
      setNotice({ text: '请至少保留一列表格数据', tone: 'warning' })
      return
    }
    setVisibleKeys([...draftKeys])
    setColumnsOpen(false)
    setNotice({ text: '列设置已更新', tone: 'success' })
  }

  function resetDraft() {
    setDraftKeys([...DEFAULT_VISIBLE_KEYS])
  }

  /* ------------------------------ 违约金设置 ------------------------------ */

  const loadSettings = useCallback(
    async (nextPage: number, nextSize: number, tips = false) => {
      setSettingsLoading(true)
      try {
        const result = await queryLiquidatedSettings({
          current: nextPage,
          pageSize: nextSize,
        })
        setSettingRows(result.items)
        setSettingTotal(result.total)
        setSettingCurrent(nextPage)
        setSettingPageSize(nextSize)
        if (tips) {
          setSettingsNotice({ text: '刷新成功', tone: 'success' })
        }
      } catch (err) {
        setSettingRows([])
        setSettingTotal(0)
        setSettingsNotice({
          text: err instanceof Error ? err.message : '加载失败',
          tone: 'error',
        })
      } finally {
        setSettingsLoading(false)
      }
    },
    []
  )

  async function openSettings() {
    setSettingsOpen(true)
    setSettingCurrent(1)
    setEditingId(null)
    setSettingsNotice(null)
    await loadSettings(1, 10)
  }

  function startEdit(rule: LiquidatedSettingRow) {
    setEditingId(rule.id)
    setEditDraft({
      dayRate: String(rule.dayRate),
      paymentPeriod: String(rule.paymentPeriod),
    })
    setSettingsNotice(null)
  }

  function cancelEdit() {
    setEditingId(null)
    setSettingsNotice(null)
  }

  async function saveRule(rule: LiquidatedSettingRow) {
    const paymentPeriod = Number(editDraft.paymentPeriod)
    const dayRate = Number(editDraft.dayRate)
    if (!Number.isInteger(paymentPeriod) || paymentPeriod < 0) {
      setSettingsNotice({
        text: '缴费期限需为不小于 0 的整数',
        tone: 'warning',
      })
      return
    }
    if (!(dayRate >= 0)) {
      setSettingsNotice({ text: '违约日利率不能小于 0', tone: 'warning' })
      return
    }
    try {
      await saveLiquidatedSetting(rule, { dayRate, paymentPeriod })
      setEditingId(null)
      setSettingsNotice({ text: '保存成功！', tone: 'success' })
      setAllSettings([])
      await loadSettings(settingCurrent, settingPageSize)
    } catch (err) {
      setSettingsNotice({
        text: err instanceof Error ? err.message : '保存失败',
        tone: 'error',
      })
    }
  }

  function refreshSettings() {
    setEditingId(null)
    setAllSettings([])
    void loadSettings(settingCurrent, settingPageSize, true)
  }

  function toggleSettingDensity() {
    setSettingTableSize((prev) => (prev === 'small' ? 'middle' : 'small'))
  }

  function resetSettingColumns() {
    setSettingVisibleKeys(SETTING_COLUMNS.map((column) => column.key))
  }

  function toggleSettingColumn(key: string) {
    setSettingVisibleKeys((prev) =>
      prev.includes(key) ? prev.filter((item) => item !== key) : [...prev, key]
    )
  }

  function handleSettingPageChange(nextPage: number) {
    const totalPages = Math.max(1, Math.ceil(settingTotal / settingPageSize))
    const target = Math.min(Math.max(1, nextPage), totalPages)
    if (target === settingCurrent) return
    setEditingId(null)
    void loadSettings(target, settingPageSize)
  }

  function handleSettingPageSizeChange(size: number) {
    if (size === settingPageSize) return
    setEditingId(null)
    void loadSettings(1, size)
  }

  async function ruleForStation(station?: string) {
    if (!station) return undefined
    let rules = allSettings
    if (rules.length === 0) {
      try {
        rules = await queryAllLiquidatedSettings()
        setAllSettings(rules)
      } catch {
        rules = []
      }
    }
    return rules.find((rule) => rule.station === station)
  }

  /* ------------------------------- 生成违约金 ------------------------------ */

  const billOptions = useMemo(
    () =>
      stationBills.map((bill) => ({ label: bill.label, value: bill.agingId })),
    [stationBills]
  )

  const selectedBill = useMemo(
    () => stationBills.find((bill) => bill.agingId === generateForm.billName),
    [generateForm.billName, stationBills]
  )

  function openGenerate() {
    setGenerateForm({
      billName: '',
      dayRate: String(DEFAULT_DAY_RATE),
      startDate: '',
      station: '',
    })
    setStationBills([])
    setGenerateErrors({})
    setGenerateOpen(true)
  }

  async function handleStationChange(value: string) {
    setGenerateForm((prev) => ({
      ...prev,
      billName: '',
      startDate: '',
      station: value,
    }))
    setStationBills([])
    setGenerateErrors({})
    if (!value) return

    const stationName = siteOptions.find((item) => item.value === value)?.label
    const rule = await ruleForStation(stationName)
    setGenerateForm((prev) => ({
      ...prev,
      dayRate: String(rule?.dayRate ?? DEFAULT_DAY_RATE),
    }))

    setBillsLoading(true)
    try {
      const bills = await queryStationBills(value)
      setStationBills(bills)
    } catch {
      setStationBills([])
    } finally {
      setBillsLoading(false)
    }
  }

  async function submitGenerate() {
    const nextErrors: Record<string, string> = {}
    if (!generateForm.billName) nextErrors.billName = '请选择账单名称'
    if (!generateForm.startDate) nextErrors.startDate = '请选择违约开始日期'
    if (!generateForm.dayRate.trim()) {
      nextErrors.dayRate = '请输入违约日利率'
    } else if (!(Number(generateForm.dayRate) >= 0)) {
      nextErrors.dayRate = '违约日利率不能小于 0'
    }
    if (
      generateForm.startDate &&
      isAfterToday(generateForm.startDate)
    ) {
      nextErrors.startDate = '违约开始日期不能晚于今天'
    }
    if (Object.keys(nextErrors).length > 0) {
      setGenerateErrors(nextErrors)
      return
    }

    const bill = selectedBill
    if (!bill) {
      setGenerateErrors({ billName: '请选择账单名称' })
      return
    }

    setGenerateSaving(true)
    setGenerateErrors({})
    try {
      await insertLiquidated({
        agingId: bill.agingId,
        dayRate: Number(generateForm.dayRate),
        electricityBillUuid: bill.billUuid,
        liquidatedTime: generateForm.startDate,
      })
      setGenerateOpen(false)
      setNotice({ text: '保存成功！', tone: 'success' })
      setPage(1)
      await load(1, pageSize, applied)
    } catch (err) {
      setGenerateErrors({
        submit: err instanceof Error ? err.message : '保存失败',
      })
    } finally {
      setGenerateSaving(false)
    }
  }

  /* --------------------------------- 查看 --------------------------------- */

  function openView(row: LiquidatedRow) {
    setViewing(row)
    setViewOpen(true)
  }

  function editFromView() {
    if (!viewing) return
    const target = viewing
    setViewOpen(false)
    openEdit(target)
  }

  /* --------------------------------- 编辑 --------------------------------- */

  function openEdit(row: LiquidatedRow) {
    setEditingRow(row)
    setEditForm({
      dailyRate: String(row.dailyRate),
      isLiquidated: row.isLiquidated,
      paymentStatus:
        row.paymentStatus === '已缴清' || row.paymentStatus === '未缴清'
          ? row.paymentStatus
          : '未缴费',
      startDate: row.startDate || '',
    })
    setEditError(null)
    setEditOpen(true)
  }

  async function submitEdit() {
    const row = editingRow
    if (!row) return

    if (editForm.isLiquidated === '是' && !editForm.startDate) {
      setEditError('请选择违约开始日期')
      return
    }
    if (!(Number(editForm.dailyRate) > 0)) {
      setEditError('违约日利率必须大于 0')
      return
    }

    setEditSaving(true)
    setEditError(null)
    try {
      await updateLiquidated(row, {
        dailyRate: Number(editForm.dailyRate),
        isLiquidated: editForm.isLiquidated,
        paymentStatus: editForm.paymentStatus,
        startDate:
          editForm.isLiquidated === '是' ? editForm.startDate : '',
      })
      setEditOpen(false)
      setNotice({ text: '违约金信息已更新', tone: 'success' })
      await load(page, pageSize, applied)
    } catch (err) {
      setEditError(err instanceof Error ? err.message : '更新失败')
    } finally {
      setEditSaving(false)
    }
  }

  /* -------------------------------- 列配置 -------------------------------- */

  const columns = useMemo<DataTableColumn<LiquidatedRow>[]>(() => {
    const all: DataTableColumn<LiquidatedRow>[] = [
      {
        key: 'organization',
        title: '结算组织',
        width: 190,
        render: (row) => (
          <Text fontSize={14} color="$color" numberOfLines={2}>
            {display(row.organization)}
          </Text>
        ),
      },
      {
        key: 'station',
        title: '电站名称',
        width: 175,
        render: (row) => (
          <Text fontSize={14} color="$color" numberOfLines={2}>
            {display(row.station)}
          </Text>
        ),
      },
      {
        key: 'billName',
        title: '账单名称',
        width: 150,
        render: (row) => (
          <Text fontSize={14} color="$color" numberOfLines={2}>
            {display(row.billName)}
          </Text>
        ),
      },
      {
        key: 'pending',
        title: '待缴金额(元)',
        width: 110,
        render: (row) => (
          <Text fontSize={14} color="$color">
            {formatMoney(row.pending)}
          </Text>
        ),
      },
      {
        key: 'startDate',
        title: '违约开始日期',
        width: 110,
        render: (row) => (
          <Text fontSize={14} color="$color">
            {row.startDate || '-'}
          </Text>
        ),
      },
      {
        key: 'days',
        title: '违约天数',
        width: 75,
        render: (row) => (
          <Text fontSize={14} color="$color">
            {display(row.days)}
          </Text>
        ),
      },
      {
        key: 'dailyRate',
        title: '违约日利率',
        width: 95,
        render: (row) => (
          <Text fontSize={14} color="$color">
            {formatRate(row.dailyRate)}
          </Text>
        ),
      },
      {
        key: 'isLiquidated',
        title: '是否违约',
        width: 75,
        render: (row) => (
          <Tag variant={liquidatedVariant(row.isLiquidated)}>
            {row.isLiquidated}
          </Tag>
        ),
      },
      {
        key: 'paymentStatus',
        title: '缴费状态',
        width: 85,
        render: (row) => (
          <Tag variant={paymentStatusVariant(row.paymentStatus)}>
            {row.paymentStatus}
          </Tag>
        ),
      },
      {
        key: 'amount',
        title: '违约金（元）',
        width: 110,
        render: (row) => (
          <Text fontSize={14} color="$color">
            {formatMoney(row.amount)}
          </Text>
        ),
      },
      {
        key: '__operation',
        title: '操作',
        width: 128,
        fixed: 'right',
        render: (row) => (
          <XStack items="center" gap={2}>
            <AppButton size="sm" variant="link" onPress={() => openView(row)}>
              查看
            </AppButton>
            <AppButton size="sm" variant="link" onPress={() => openEdit(row)}>
              编辑
            </AppButton>
          </XStack>
        ),
      },
    ]

    const optionalKeys = new Set<string>(DEFAULT_VISIBLE_KEYS)
    return all.filter(
      (column) =>
        FIXED_COLUMN_KEYS.has(column.key) ||
        !optionalKeys.has(column.key) ||
        visibleKeys.includes(column.key)
    )
  }, [visibleKeys])

  const settingColumns = useMemo<DataTableColumn<LiquidatedSettingRow>[]>(() => {
    const all: DataTableColumn<LiquidatedSettingRow>[] = [
      {
        key: 'station',
        title: '电站',
        width: 220,
        render: (row) => (
          <Text fontSize={14} color="$color" numberOfLines={2}>
            {display(row.station)}
          </Text>
        ),
      },
      {
        key: 'paymentPeriod',
        title: '缴费期限（天）',
        width: 130,
        render: (row) =>
          editingId === row.id ? (
            <AppInput
              size="sm"
              value={editDraft.paymentPeriod}
              keyboardType="number-pad"
              onChangeText={(text) =>
                setEditDraft((prev) => ({ ...prev, paymentPeriod: text }))
              }
            />
          ) : (
            <Text fontSize={14} color="$color">
              {display(row.paymentPeriod)}
            </Text>
          ),
      },
      {
        key: 'dayRate',
        title: '违约日利率（%）',
        width: 130,
        render: (row) =>
          editingId === row.id ? (
            <AppInput
              size="sm"
              value={editDraft.dayRate}
              keyboardType="decimal-pad"
              onChangeText={(text) =>
                setEditDraft((prev) => ({ ...prev, dayRate: text }))
              }
            />
          ) : (
            <Text fontSize={14} color="$color">
              {Number(row.dayRate).toFixed(2)}
            </Text>
          ),
      },
      {
        key: 'operation',
        title: '操作',
        width: 100,
        fixed: 'right',
        render: (row) =>
          editingId === row.id ? (
            <XStack items="center" gap={2}>
              <AppButton
                size="sm"
                variant="link"
                onPress={() => void saveRule(row)}
              >
                保存
              </AppButton>
              <AppButton size="sm" variant="link" onPress={cancelEdit}>
                取消
              </AppButton>
            </XStack>
          ) : (
            <AppButton size="sm" variant="link" onPress={() => startEdit(row)}>
              编辑
            </AppButton>
          ),
      },
    ]

    return all.filter((column) => settingVisibleKeys.includes(column.key))
  }, [
    editDraft,
    editingId,
    loadSettings,
    settingCurrent,
    settingPageSize,
    settingVisibleKeys,
  ])

  const viewItems = useMemo<DescriptionItem[]>(() => {
    if (!viewing) return []
    return [
      { label: '结算组织', value: display(viewing.organization), span: 2 },
      { label: '电站名称', value: display(viewing.station), span: 2 },
      { label: '账单名称', value: display(viewing.billName), span: 2 },
      { label: '待缴金额(元)', value: formatMoney(viewing.pending) },
      { label: '违约金（元）', value: formatMoney(viewing.amount) },
      { label: '违约开始日期', value: viewing.startDate || '-' },
      { label: '违约天数', value: display(viewing.days) },
      { label: '违约日利率', value: formatRate(viewing.dailyRate) },
      {
        label: '是否违约',
        value: (
          <XStack>
            <Tag variant={liquidatedVariant(viewing.isLiquidated)}>
              {viewing.isLiquidated}
            </Tag>
          </XStack>
        ),
      },
      {
        label: '缴费状态',
        value: (
          <XStack>
            <Tag variant={paymentStatusVariant(viewing.paymentStatus)}>
              {viewing.paymentStatus}
            </Tag>
          </XStack>
        ),
      },
    ]
  }, [viewing])

  return (
    <PageShell title="违约金管理">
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
          <FilterRow label="结算组织">
            <AppSelect
              options={organizationOptions}
              value={filters.organization}
              placeholder="请选择"
              allowClear
              onChange={(value) =>
                setFilters((prev) => ({ ...prev, organization: value }))
              }
            />
          </FilterRow>
          <FilterRow label="账单名称">
            <AppInput
              value={filters.billName}
              placeholder="请输入"
              allowClear
              onChangeText={(text) =>
                setFilters((prev) => ({ ...prev, billName: text }))
              }
            />
          </FilterRow>
          <FilterRow label="是否违约">
            <AppSelect
              options={YES_NO_OPTIONS}
              value={filters.isLiquidated}
              placeholder="请选择"
              allowClear
              onChange={(value) =>
                setFilters((prev) => ({ ...prev, isLiquidated: value }))
              }
            />
          </FilterRow>
        </FilterGrid>
      </FilterCard>

      {error ? (
        <Alert variant="error" title="加载失败" message={error} />
      ) : null}

      <TableCard
        toolbar={
          <TableToolbar
            size={tableSize}
            onExport={handleExport}
            onRefresh={() => void handleRefresh()}
            onToggleDensity={toggleDensity}
            onColumnSetting={openColumns}
          >
            <AppButton variant="default" onPress={() => void openSettings()}>
              违约金设置
            </AppButton>
            <AppButton variant="primary" onPress={openGenerate}>
              生成违约金
            </AppButton>
          </TableToolbar>
        }
      >
        {notice ? (
          <Text fontSize={12} color={noticeColor(notice.tone) as never} mb={8}>
            {notice.text}
          </Text>
        ) : null}

        <DataTable
          columns={columns}
          rows={rows}
          rowKey={(row) => row.id}
          size={tableSize}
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
          loadedCount={rows.length}
          onLoadMore={() => handlePageChange(page + 1, true)}
          onPageChange={handlePageChange}
          onPageSizeChange={handlePageSizeChange}
        />
      </TableCard>

      {/* 违约金设置：按电站维护缴费期限与违约日利率 */}
      <AppDrawer
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        title="违约金设置"
        width={800}
      >
        <XStack items="center" justify="flex-end" gap={2}>
          <ToolbarIcons
            onRefresh={refreshSettings}
            onDensity={toggleSettingDensity}
            densityLabel={
              settingTableSize === 'small' ? '标准密度' : '紧凑密度'
            }
          />
          <Popover placement="bottom-end">
            <Popover.Trigger
              width={36}
              height={36}
              rounded={8}
              items="center"
              justify="center"
              cursor="pointer"
              aria-label="列设置"
              hoverStyle={{ bg: '$backgroundHover' }}
              pressStyle={{ bg: '$backgroundPress' }}
            >
              <ColumnSettingIcon color={iconColor} />
            </Popover.Trigger>
            <Popover.Content
              width={190}
              p={12}
              rounded={8}
              borderWidth={1}
              borderColor="$borderColor"
              bg="$backgroundStrong"
              elevation={8}
              enterStyle={{ opacity: 0, y: -4 }}
              exitStyle={{ opacity: 0, y: -4 }}
            >
              <XStack items="center" justify="space-between" mb={8}>
                <Text fontSize={14} fontWeight="500" color="$color">
                  列展示
                </Text>
                <AppButton
                  size="xs"
                  variant="link"
                  onPress={resetSettingColumns}
                >
                  重置
                </AppButton>
              </XStack>
              <YStack gap={8}>
                {SETTING_COLUMNS.map((column) => (
                  <Checkbox
                    key={column.key}
                    label={column.label}
                    checked={settingVisibleKeys.includes(column.key)}
                    onChange={() => toggleSettingColumn(column.key)}
                  />
                ))}
              </YStack>
            </Popover.Content>
          </Popover>
        </XStack>

        {settingsNotice ? (
          <Text
            fontSize={12}
            color={noticeColor(settingsNotice.tone) as never}
          >
            {settingsNotice.text}
          </Text>
        ) : null}

        <DataTable
          columns={settingColumns}
          rows={settingRows}
          rowKey={(row) => row.id}
          size={settingTableSize}
          loading={settingsLoading}
          emptyText="暂无数据"
        />

        <TablePager
          page={settingCurrent}
          pageSize={settingPageSize}
          total={settingTotal}
          loading={settingsLoading}
          pageSizeOptions={PAGE_SIZE_OPTIONS}
          onPageChange={handleSettingPageChange}
          onPageSizeChange={handleSettingPageSizeChange}
        />
      </AppDrawer>

      {/* 生成违约金：选择电站与账单，填写违约开始日期与日利率 */}
      <AppModal
        open={generateOpen}
        onClose={() => {
          if (!generateSaving) setGenerateOpen(false)
        }}
        title="生成违约金"
        width={800}
        footer={
          <XStack gap={8} justify="flex-end">
            <AppButton
              variant="default"
              disabled={generateSaving}
              onPress={() => setGenerateOpen(false)}
            >
              取消
            </AppButton>
            <AppButton
              variant="primary"
              loading={generateSaving}
              onPress={() => void submitGenerate()}
            >
              确定
            </AppButton>
          </XStack>
        }
      >
        {generateErrors.submit ? (
          <Text fontSize={12} color="$red10">
            {generateErrors.submit}
          </Text>
        ) : null}

        <YStack gap={16}>
          <FormItem label="电站名称" horizontal labelWidth={130}>
            <AppSelect
              options={siteOptions}
              value={generateForm.station}
              placeholder="请选择电站"
              allowClear
              onChange={(value) => void handleStationChange(value)}
            />
          </FormItem>
          <FormItem
            label="账单名称"
            horizontal
            required
            labelWidth={130}
            error={generateErrors.billName}
          >
            <AppSelect
              options={billOptions}
              value={generateForm.billName}
              placeholder="请选择"
              disabled={!generateForm.station || billsLoading}
              onChange={(value) => {
                setGenerateForm((prev) => ({ ...prev, billName: value }))
                setGenerateErrors((prev) => ({ ...prev, billName: '' }))
              }}
            />
          </FormItem>
          <FormItem label="待缴金额" horizontal labelWidth={130}>
            <Text fontSize={14} color="$color">
              {pendingText}
            </Text>
          </FormItem>
          <FormItem
            label="违约开始日期"
            horizontal
            required
            labelWidth={130}
            error={generateErrors.startDate}
          >
            <DateField
              value={generateForm.startDate}
              placeholder="请选择"
              onChange={(value) => {
                setGenerateForm((prev) => ({ ...prev, startDate: value }))
                setGenerateErrors((prev) => ({ ...prev, startDate: '' }))
              }}
            />
          </FormItem>
          <FormItem
            label="违约日利率"
            horizontal
            required
            labelWidth={130}
            error={generateErrors.dayRate}
          >
            <AppInput
              value={generateForm.dayRate}
              placeholder="请输入违约日利率"
              keyboardType="decimal-pad"
              suffix={
                <Text fontSize={13} color="$gray10">
                  %
                </Text>
              }
              onChangeText={(text) => {
                setGenerateForm((prev) => ({ ...prev, dayRate: text }))
                setGenerateErrors((prev) => ({ ...prev, dayRate: '' }))
              }}
            />
          </FormItem>
        </YStack>
      </AppModal>

      {/* 违约金详情 */}
      <AppModal
        open={viewOpen}
        onClose={() => setViewOpen(false)}
        title="违约金详情"
        width={760}
        footer={
          <XStack gap={8} justify="flex-end">
            <AppButton variant="default" onPress={() => setViewOpen(false)}>
              关闭
            </AppButton>
            <AppButton variant="primary" onPress={editFromView}>
              编辑
            </AppButton>
          </XStack>
        }
      >
        <Descriptions items={viewItems} columns={2} bordered size="sm" />
      </AppModal>

      {/* 编辑违约金 */}
      <AppModal
        open={editOpen}
        onClose={() => {
          if (!editSaving) setEditOpen(false)
        }}
        title="编辑违约金"
        width={600}
        footer={
          <XStack gap={8} justify="flex-end">
            <AppButton
              variant="default"
              disabled={editSaving}
              onPress={() => setEditOpen(false)}
            >
              取消
            </AppButton>
            <AppButton
              variant="primary"
              loading={editSaving}
              onPress={() => void submitEdit()}
            >
              保存
            </AppButton>
          </XStack>
        }
      >
        {editError ? (
          <Text fontSize={12} color="$red10">
            {editError}
          </Text>
        ) : null}

        <YStack gap={16}>
          <FormItem label="违约开始日期" horizontal labelWidth={110}>
            <DateField
              value={editForm.startDate}
              placeholder="请选择日期"
              disabled={editForm.isLiquidated === '否'}
              onChange={(value) =>
                setEditForm((prev) => ({ ...prev, startDate: value }))
              }
            />
          </FormItem>
          <FormItem label="违约日利率" horizontal labelWidth={110}>
            <AppInput
              value={editForm.dailyRate}
              placeholder="请输入违约日利率"
              keyboardType="decimal-pad"
              suffix={
                <Text fontSize={13} color="$gray10">
                  %
                </Text>
              }
              onChangeText={(text) =>
                setEditForm((prev) => ({ ...prev, dailyRate: text }))
              }
            />
          </FormItem>
          <FormItem label="是否违约" horizontal labelWidth={110}>
            <AppSelect
              options={YES_NO_OPTIONS}
              value={editForm.isLiquidated}
              placeholder="请选择"
              onChange={(value) =>
                setEditForm((prev) => ({
                  ...prev,
                  isLiquidated: value === '是' ? '是' : '否',
                }))
              }
            />
          </FormItem>
          <FormItem label="缴费状态" horizontal labelWidth={110}>
            <AppSelect
              options={PAYMENT_STATUS_OPTIONS}
              value={editForm.paymentStatus}
              placeholder="请选择"
              onChange={(value) =>
                setEditForm((prev) => ({ ...prev, paymentStatus: value }))
              }
            />
          </FormItem>
        </YStack>
      </AppModal>

      {/* 列设置 */}
      <AppModal
        open={columnsOpen}
        onClose={() => setColumnsOpen(false)}
        title="列设置"
        width={420}
        footer={
          <XStack justify="space-between" items="center" width="100%">
            <AppButton variant="link" onPress={resetDraft}>
              恢复默认
            </AppButton>
            <XStack gap={8}>
              <AppButton variant="default" onPress={() => setColumnsOpen(false)}>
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
          勾选需要在表格中展示的列，结算组织、电站名称、账单名称与操作为固定列。
        </Text>
        <YStack gap={12}>
          {OPTIONAL_COLUMNS.map((column) => (
            <Checkbox
              key={column.key}
              label={column.label}
              checked={draftKeys.includes(column.key)}
              onChange={() => toggleDraft(column.key)}
            />
          ))}
        </YStack>
      </AppModal>
    </PageShell>
  )
}

export default function ChargingLiquidatedPage() {
  return (
    <PlatformGate platform="charging" title="营账 · 违约金管理">
      <ChargeLiquidatedContent />
    </PlatformGate>
  )
}
