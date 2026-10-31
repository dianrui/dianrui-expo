import { useCallback, useEffect, useMemo, useState } from 'react'
import { Platform, useWindowDimensions } from 'react-native'
import { Text, XStack, YStack } from 'tamagui'

import { DataTable, type DataTableColumn } from '@/components/DataTable'
import { PlatformGate } from '@/components/PlatformGate'
import { TablePager } from '@/components/TablePager'
import { Checkbox } from '@/components/form/Checkbox'
import { AppInput } from '@/components/form/Input'
import { AppSelect } from '@/components/form/Select'
import { AppTextArea } from '@/components/form/TextArea'
import { DateField } from '@/components/kit/DateField'
import { FormItem } from '@/components/kit/FormItem'
import { AppModal, ConfirmModal } from '@/components/kit/Modal'
import {
  FilterCard,
  FilterGrid,
  FilterRow,
  PageShell,
  TableCard,
} from '@/components/kit/TableShell'
import { TableToolbar } from '@/components/kit/TableToolbar'
import { Tag } from '@/components/kit/Tag'
import { Alert } from '@/components/ui/Alert'
import { AppButton } from '@/components/ui/Button'
import {
  batchConfirmOngridStatement,
  calculateOngridCharge,
  computeDiffRatio,
  confirmOngridStatement,
  generateOngridStatement,
  queryOngridPage,
  saveOngridStatement,
  updateOngridStatement,
  type OngridQuery,
  type OngridRow,
} from '@/lib/api/charging'
import {
  querySettlementOrganizations,
  querySiteOptions,
  type AgingOption,
} from '@/lib/api/charging-aging'

/**
 * 营账 · 上网电量结算统计 —— 对照 aofeine-yz
 * `src/views/power-station/pages/charge-ongrid/index.vue`
 * （+ `pages/charge-aging/server-list-page.vue`）：
 *
 * PageShell(上网电量结算统计)
 * ├─ FilterCard：结算组织 / 电站 / 月份 / 省份 / 状态（重置 · 查询）
 * └─ TableCard
 *    ├─ Toolbar：新建 / 批量确认 + 已选择 N 项 + 导出 / 刷新 / 密度 / 列设置
 *    ├─ DataTable：电站名称 … 备注 共 15 列 + 操作（编辑 / 确认），可多选
 *    └─ TablePager
 * 弹窗：新建 / 编辑上网电量结算、列设置、确认结算记录（单条 / 批量）。
 *
 * 接口沿用 `@/lib/api/charging` 的并网结算单适配层（端点、参数、生成 / 计算
 * 规则与参考页一致）；结算组织、电站下拉复用 `@/lib/api/charging-aging`。
 */

const PAGE_SIZE_OPTIONS = [10, 20, 50]
const PROVINCE_OPTIONS = ['山西省', '江苏省'] as const

const STATUS_OPTIONS: AgingOption[] = [
  { label: '未确认', value: 'unconfirmed' },
  { label: '已确认', value: 'confirmed' },
]

const COLUMN_OPTIONS = [
  { key: 'station', label: '电站名称' },
  { key: 'month', label: '统计月份' },
  { key: 'totalEnergy', label: '合计电量' },
  { key: 'supplyEnergy', label: '供电电量' },
  { key: 'diffRatio', label: '差异比例' },
  { key: 'status', label: '状态' },
  { key: 'totalFee', label: '合计电费' },
  { key: 'netFee', label: '不含税电费' },
  { key: 'ratio', label: '综合倍率' },
  { key: 'currentReading', label: '本期示数' },
  { key: 'previousReading', label: '上期示数' },
  { key: 'plantCode', label: '电厂编号' },
  { key: 'buyerName', label: '购电方名称' },
  { key: 'sellerName', label: '售电方名称' },
  { key: 'remark', label: '备注' },
] as const

const DEFAULT_VISIBLE_KEYS = COLUMN_OPTIONS.map((column) => column.key)

type OngridFilters = {
  month: string
  province: string
  settlementOrg: string
  station: string
  status: string
}

type Notice = {
  text: string
  tone: 'success' | 'warning'
}

type EditorForm = {
  buyerName: string
  currentReading: string
  month: string
  netFee: string
  plantCode: string
  previousReading: string
  ratio: string
  remark: string
  sellerName: string
  station: string
  supplyEnergy: string
  totalEnergy: string
  totalFee: string
}

type EditorErrors = Partial<Record<'month' | 'station' | 'totalEnergy', string>>

type ConfirmState = {
  mode: 'batch' | 'single'
  pendingCount: number
  rows: OngridRow[]
}

const EMPTY_FILTERS: OngridFilters = {
  month: '',
  province: '',
  settlementOrg: '',
  station: '',
  status: '',
}

const EMPTY_FORM: EditorForm = {
  buyerName: '',
  currentReading: '0',
  month: '',
  netFee: '0',
  plantCode: '',
  previousReading: '0',
  ratio: '1',
  remark: '',
  sellerName: '',
  station: '',
  supplyEnergy: '0',
  totalEnergy: '0',
  totalFee: '0',
}

/** 与参考页一致的千分位格式 */
const ENERGY_FORMATTER = new Intl.NumberFormat('zh-CN', {
  maximumFractionDigits: 2,
})
const MONEY_FORMATTER = new Intl.NumberFormat('zh-CN', {
  maximumFractionDigits: 2,
  minimumFractionDigits: 2,
})
const PERCENT_FORMATTER = new Intl.NumberFormat('zh-CN', {
  maximumFractionDigits: 2,
})

function formatEnergy(value: number) {
  const num = Number(value) || 0
  // 与源站一致：整数不带小数（0 显示为 0），非整数保留两位
  if (Number.isInteger(num)) return ENERGY_FORMATTER.format(num)
  return num.toLocaleString('zh-CN', {
    maximumFractionDigits: 2,
    minimumFractionDigits: 2,
  })
}

function formatMoney(value: number) {
  return `¥${MONEY_FORMATTER.format(Number(value) || 0)}`
}

function formatPercent(value: number) {
  return `${PERCENT_FORMATTER.format(Number(value) || 0)}%`
}

function formatPlain(value: number) {
  return `${Number(value) || 0}`
}

/** 空文本在表格中统一显示为 「-」，与源站一致 */
function dashText(value: null | number | string | undefined) {
  if (value === undefined || value === null) return '-'
  const text = String(value).trim()
  return text === '' ? '-' : text
}

function numText(value: unknown) {
  if (value === null || value === undefined || value === '') return '0'
  return String(value)
}

function timestamp() {
  const now = new Date()
  const pad = (value: number) => String(value).padStart(2, '0')
  return `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(
    now.getHours()
  )}${pad(now.getMinutes())}${pad(now.getSeconds())}`
}

function OngridContent() {
  const { width } = useWindowDimensions()
  const narrow = width < 768

  const [rows, setRows] = useState<OngridRow[]>([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(10)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<null | string>(null)
  const [notice, setNotice] = useState<null | Notice>(null)
  const [tableSize, setTableSize] = useState<'middle' | 'small'>('small')
  const [reloadToken, setReloadToken] = useState(0)

  const [filters, setFilters] = useState<OngridFilters>(EMPTY_FILTERS)
  const [applied, setApplied] = useState<OngridFilters>(EMPTY_FILTERS)

  const [organizationOptions, setOrganizationOptions] = useState<AgingOption[]>(
    []
  )
  const [siteOptions, setSiteOptions] = useState<AgingOption[]>([])

  const [selectedIds, setSelectedIds] = useState<string[]>([])

  // 列设置
  const [visibleKeys, setVisibleKeys] = useState<string[]>([
    ...DEFAULT_VISIBLE_KEYS,
  ])
  const [columnOpen, setColumnOpen] = useState(false)
  const [draftKeys, setDraftKeys] = useState<string[]>([
    ...DEFAULT_VISIBLE_KEYS,
  ])

  // 新建 / 编辑弹窗
  const [editorOpen, setEditorOpen] = useState(false)
  const [editorMode, setEditorMode] = useState<'create' | 'edit'>('create')
  const [editingRow, setEditingRow] = useState<null | OngridRow>(null)
  const [generatedRaw, setGeneratedRaw] = useState<null | Record<string, any>>(
    null
  )
  const [form, setForm] = useState<EditorForm>(EMPTY_FORM)
  const [editorErrors, setEditorErrors] = useState<EditorErrors>({})
  const [editorError, setEditorError] = useState<null | string>(null)
  const [editorWarning, setEditorWarning] = useState<null | string>(null)
  const [saving, setSaving] = useState(false)

  // 确认（单条 / 批量）
  const [confirm, setConfirm] = useState<null | ConfirmState>(null)

  /* -------------------------------- 数据加载 -------------------------------- */

  const buildQuery = useCallback(
    (next: OngridFilters, nextPage: number, nextSize: number): OngridQuery => {
      const query: OngridQuery = { current: nextPage, pageSize: nextSize }
      if (next.settlementOrg) query.settlementuuid = next.settlementOrg
      if (next.station) query.siteuuid = next.station
      if (next.month) query.month = next.month
      if (next.province) query.province = next.province
      if (next.status) query.status = next.status
      return query
    },
    []
  )

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setError(null)
    void queryOngridPage(buildQuery(applied, page, pageSize))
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
  }, [applied, buildQuery, page, pageSize, reloadToken])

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

  // 与参考页一致：翻页 / 总数变化后清空已选行
  useEffect(() => {
    setSelectedIds([])
  }, [page, total])

  const reload = () => setReloadToken((token) => token + 1)

  const pages = Math.max(1, Math.ceil(total / pageSize))
  const selectedRows = useMemo(
    () => rows.filter((row) => selectedIds.includes(row.id)),
    [rows, selectedIds]
  )

  const handleSearch = () => {
    setApplied({ ...filters })
    setPage(1)
  }

  const handleReset = () => {
    setFilters(EMPTY_FILTERS)
    setApplied(EMPTY_FILTERS)
    setPage(1)
    reload()
  }

  const handleRefresh = () => {
    reload()
    setNotice({ text: '刷新成功', tone: 'success' })
  }

  const stationNameOf = (stationUuid?: string) => {
    if (!stationUuid) return ''
    return siteOptions.find((item) => item.value === stationUuid)?.label ?? ''
  }

  /* ------------------------------ 新建 / 编辑弹窗 ----------------------------- */

  const resetFormState = () => {
    setForm(EMPTY_FORM)
    setEditorErrors({})
    setEditorError(null)
    setEditorWarning(null)
  }

  const openEditor = (row?: OngridRow) => {
    if (!row) {
      setEditorMode('create')
      setEditingRow(null)
      setGeneratedRaw(null)
      resetFormState()
    } else {
      setEditorMode('edit')
      setEditingRow(row)
      setGeneratedRaw(row.raw ?? null)
      setEditorErrors({})
      setEditorError(null)
      setEditorWarning(null)
      setForm({
        buyerName: row.buyerName,
        currentReading: numText(row.currentReading),
        month: row.month,
        netFee: numText(row.netFee),
        plantCode: row.plantCode,
        previousReading: numText(row.previousReading),
        ratio: numText(row.ratio),
        remark: row.remark,
        sellerName: row.sellerName,
        station: row.siteUuid || '',
        supplyEnergy: numText(row.supplyEnergy),
        totalEnergy: numText(row.totalEnergy),
        totalFee: numText(row.totalFee),
      })
    }
    setEditorOpen(true)
  }

  const closeEditor = () => {
    if (saving) return
    setEditorOpen(false)
  }

  /**
   * 新建时按「电站 + 月份」生成结算单草稿，自动带出合计电量、倍率、示数与电费；
   * 后端返回 -1 表示该月份不可生成（如早于建站时间），用 msg 提示。
   */
  const applyGenerate = async (stationUuid: string, month: string) => {
    if (editorMode !== 'create') return
    if (!stationUuid || !month) return
    try {
      const result = await generateOngridStatement({
        siteuuid: stationUuid,
        statisticstime: month,
      })
      if (!result) return
      if (!result.ok) {
        setGeneratedRaw(null)
        setEditorWarning(result.message)
        return
      }
      const row = result.row
      setGeneratedRaw(row.raw)
      setEditorWarning(null)
      setEditorError(null)
      setEditorErrors((prev) => ({ ...prev, totalEnergy: undefined }))
      setForm((prev) => ({
        ...prev,
        buyerName: row.buyerName,
        currentReading: numText(row.currentReading),
        month: row.month || month,
        netFee: numText(row.netFee),
        plantCode: row.plantCode,
        previousReading: numText(row.previousReading),
        ratio: numText(row.ratio),
        remark: row.remark,
        sellerName: row.sellerName,
        station: stationUuid,
        supplyEnergy: numText(row.supplyEnergy),
        totalEnergy: numText(row.totalEnergy),
        totalFee: numText(row.totalFee),
      }))
    } catch {
      setGeneratedRaw(null)
    }
  }

  /** 合计电量变化后按电站电价重算电费 */
  const handleTotalEnergyChange = async (text: string, stationUuid: string) => {
    if (!stationUuid) return
    try {
      const result = await calculateOngridCharge({
        electricitysum: Number(text) || 0,
        siteuuid: stationUuid,
      })
      setForm((prev) => ({
        ...prev,
        netFee: numText(result.netFee),
        totalFee: numText(result.totalFee),
      }))
    } catch {
      // 计算失败时保留用户输入的合计电量，电费仍可手工填写
    }
  }

  const handleSubmit = async () => {
    const nextErrors: EditorErrors = {}
    if (!form.month) nextErrors.month = '请选择统计月份'
    if (!form.station) nextErrors.station = '请选择电站名称'
    if (!form.totalEnergy.trim()) nextErrors.totalEnergy = '请输入合计电量'
    setEditorErrors(nextErrors)
    if (Object.keys(nextErrors).length > 0) return

    const totalEnergy = Number(form.totalEnergy) || 0
    const supplyEnergy = Number(form.supplyEnergy) || 0
    const payload: Record<string, any> = {
      aftertaxelectricitycharge: Number(form.netFee) || 0,
      currentperiodenergy: Number(form.currentReading) || 0,
      electricitybuyer: form.buyerName.trim(),
      electricitycharge: Number(form.totalFee) || 0,
      electricitysales: form.sellerName.trim(),
      electricitysum: totalEnergy,
      multiplyingpower: Number(form.ratio) || 0,
      note: form.remark.trim(),
      powerplantsn: form.plantCode.trim(),
      priorperiodenergy: Number(form.previousReading) || 0,
      sitename: stationNameOf(form.station),
      siteuuid: form.station,
      statisticstime: form.month,
      supplyelectricitysum: supplyEnergy,
    }

    setSaving(true)
    setEditorError(null)
    try {
      if (editorMode === 'create') {
        await saveOngridStatement({
          ...(generatedRaw ?? {}),
          ...payload,
          status: 'unconfirmed',
        })
        setNotice({ text: '新建成功', tone: 'success' })
        setPage(1)
      } else if (editingRow) {
        await updateOngridStatement(editingRow, payload)
        setNotice({ text: '保存成功', tone: 'success' })
      }
    } catch (err) {
      setEditorError(err instanceof Error ? err.message : '保存失败')
      return
    } finally {
      setSaving(false)
    }

    setEditorOpen(false)
    reload()
  }

  /* --------------------------------- 确认 ---------------------------------- */

  const requestConfirm = (row: OngridRow) => {
    if (row.status === '已确认') {
      setNotice({ text: '该记录已确认，无需重复确认', tone: 'warning' })
      return
    }
    setConfirm({ mode: 'single', pendingCount: 1, rows: [row] })
  }

  const handleBatchConfirm = () => {
    if (selectedRows.length === 0) {
      setNotice({ text: '请先勾选需要确认的记录', tone: 'warning' })
      return
    }
    const pending = selectedRows.filter((row) => row.status === '未确认')
    if (pending.length === 0) {
      setNotice({ text: '选中的记录均为已确认状态', tone: 'warning' })
      return
    }
    setConfirm({
      mode: 'batch',
      pendingCount: pending.length,
      rows: selectedRows,
    })
  }

  const handleConfirm = async () => {
    const target = confirm
    setConfirm(null)
    if (!target) return
    try {
      if (target.mode === 'single') {
        await confirmOngridStatement(target.rows[0]!)
        setNotice({ text: '确认成功', tone: 'success' })
      } else {
        await batchConfirmOngridStatement(
          target.rows
            .filter((row) => row.status === '未确认')
            .map((row) => row.id)
        )
        setNotice({
          text: `已确认 ${target.pendingCount} 条记录`,
          tone: 'success',
        })
      }
      setSelectedIds([])
      reload()
    } catch (err) {
      setError(err instanceof Error ? err.message : '确认失败')
    }
  }

  /* ------------------------------- 列设置 / 导出 ------------------------------ */

  const openColumns = () => {
    setDraftKeys([...visibleKeys])
    setColumnOpen(true)
  }

  const applyColumns = () => {
    if (draftKeys.length === 0) {
      setNotice({ text: '请至少保留一列', tone: 'warning' })
      return
    }
    setVisibleKeys([...draftKeys])
    setColumnOpen(false)
    setNotice({ text: '列设置已更新', tone: 'success' })
  }

  const exportCsv = async () => {
    if (Platform.OS !== 'web') {
      setNotice({ text: '当前平台不支持导出，请在 Web 端使用', tone: 'warning' })
      return
    }

    let exported: OngridRow[] = []
    try {
      const result = await queryOngridPage({
        ...buildQuery(applied, 1, 500),
      })
      exported = result.items
    } catch {
      return
    }

    const header = [
      '电站名称',
      '统计月份',
      '合计电量',
      '供电电量',
      '差异比例',
      '状态',
      '合计电费',
      '不含税电费',
      '综合倍率',
      '本期示数',
      '上期示数',
      '电厂编号',
      '购电方名称',
      '售电方名称',
      '备注',
    ]
    const body = exported.map((row) => [
      row.station,
      row.month,
      formatEnergy(row.totalEnergy),
      formatEnergy(row.supplyEnergy),
      formatPercent(row.diffRatio),
      row.status,
      formatMoney(row.totalFee),
      formatMoney(row.netFee),
      formatPlain(row.ratio),
      formatPlain(row.currentReading),
      formatPlain(row.previousReading),
      dashText(row.plantCode),
      dashText(row.buyerName),
      dashText(row.sellerName),
      dashText(row.remark),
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
    link.download = `上网电量结算统计-${timestamp()}.csv`
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
    setNotice({ text: `已导出 ${exported.length} 条数据`, tone: 'success' })
  }

  /* ---------------------------------- 表格 ---------------------------------- */

  const columns: DataTableColumn<OngridRow>[] = [
    {
      key: 'station',
      title: '电站名称',
      width: 240,
      render: (row) => (
        <Text fontSize={14} color="$color" numberOfLines={2}>
          {dashText(row.station)}
        </Text>
      ),
    },
    {
      key: 'month',
      title: '统计月份',
      width: 100,
      render: (row) => (
        <Text fontSize={14} color="$color">
          {dashText(row.month)}
        </Text>
      ),
    },
    {
      key: 'totalEnergy',
      title: '合计电量',
      width: 110,
      align: 'right',
      render: (row) => (
        <Text fontSize={14} color="$color">
          {formatEnergy(row.totalEnergy)}
        </Text>
      ),
    },
    {
      key: 'supplyEnergy',
      title: '供电电量',
      width: 110,
      align: 'right',
      render: (row) => (
        <Text fontSize={14} color="$color">
          {formatEnergy(row.supplyEnergy)}
        </Text>
      ),
    },
    {
      key: 'diffRatio',
      title: '差异比例',
      width: 100,
      align: 'right',
      render: (row) => (
        <Text fontSize={14} color="$color">
          {formatPercent(row.diffRatio)}
        </Text>
      ),
    },
    {
      key: 'status',
      title: '状态',
      width: 90,
      render: (row) => (
        <Tag variant={row.status === '已确认' ? 'success' : 'error'} size="sm">
          {row.status === '已确认' ? '已确认' : '未确认'}
        </Tag>
      ),
    },
    {
      key: 'totalFee',
      title: '合计电费',
      width: 110,
      align: 'right',
      render: (row) => (
        <Text fontSize={14} color="$color">
          {formatMoney(row.totalFee)}
        </Text>
      ),
    },
    {
      key: 'netFee',
      title: '不含税电费',
      width: 120,
      align: 'right',
      render: (row) => (
        <Text fontSize={14} color="$color">
          {formatMoney(row.netFee)}
        </Text>
      ),
    },
    {
      key: 'ratio',
      title: '综合倍率',
      width: 100,
      align: 'right',
      render: (row) => (
        <Text fontSize={14} color="$color">
          {formatPlain(row.ratio)}
        </Text>
      ),
    },
    {
      key: 'currentReading',
      title: '本期示数',
      width: 100,
      align: 'right',
      render: (row) => (
        <Text fontSize={14} color="$color">
          {formatPlain(row.currentReading)}
        </Text>
      ),
    },
    {
      key: 'previousReading',
      title: '上期示数',
      width: 100,
      align: 'right',
      render: (row) => (
        <Text fontSize={14} color="$color">
          {formatPlain(row.previousReading)}
        </Text>
      ),
    },
    {
      key: 'plantCode',
      title: '电厂编号',
      width: 110,
      render: (row) => (
        <Text fontSize={14} color="$color" numberOfLines={1}>
          {dashText(row.plantCode)}
        </Text>
      ),
    },
    {
      key: 'buyerName',
      title: '购电方名称',
      width: 200,
      render: (row) => (
        <Text fontSize={14} color="$color" numberOfLines={2}>
          {dashText(row.buyerName)}
        </Text>
      ),
    },
    {
      key: 'sellerName',
      title: '售电方名称',
      width: 200,
      render: (row) => (
        <Text fontSize={14} color="$color" numberOfLines={2}>
          {dashText(row.sellerName)}
        </Text>
      ),
    },
    {
      key: 'remark',
      title: '备注',
      width: 160,
      render: (row) => (
        <Text fontSize={14} color="$gray11" numberOfLines={2}>
          {dashText(row.remark)}
        </Text>
      ),
    },
    {
      key: '__operation',
      title: '操作',
      width: 120,
      fixed: 'right',
      render: (row) => (
        <XStack gap={8} items="center" justify="flex-end">
          <AppButton size="sm" variant="link" onPress={() => openEditor(row)}>
            编辑
          </AppButton>
          <AppButton
            size="sm"
            variant="link"
            onPress={() => requestConfirm(row)}
          >
            确认
          </AppButton>
        </XStack>
      ),
    },
  ]

  const visibleColumns = columns.filter(
    (column) =>
      column.key === '__operation' || visibleKeys.includes(column.key)
  )

  const formDiffRatio = formatPercent(
    computeDiffRatio(Number(form.totalEnergy) || 0, Number(form.supplyEnergy) || 0)
  )

  const rowWidth = narrow ? '100%' : '48%'

  const confirmMessage =
    confirm?.mode === 'batch'
      ? `已选择 ${confirm.rows.length} 条记录，其中 ${confirm.pendingCount} 条可确认，是否继续？`
      : `确定确认「${confirm?.rows[0]?.station ?? ''}」${
          confirm?.rows[0]?.month ?? ''
        } 的上网电量结算记录吗？`

  return (
    <PageShell title="上网电量结算统计">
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
              value={filters.settlementOrg}
              placeholder="请选择结算组织"
              allowClear
              onChange={(value) =>
                setFilters((prev) => ({ ...prev, settlementOrg: value }))
              }
            />
          </FilterRow>
          <FilterRow label="电站">
            <AppSelect
              options={siteOptions}
              value={filters.station}
              placeholder="请选择电站"
              allowClear
              onChange={(value) =>
                setFilters((prev) => ({ ...prev, station: value }))
              }
            />
          </FilterRow>
          <FilterRow label="月份">
            <DateField
              mode="month"
              value={filters.month}
              placeholder="请选择月份"
              onChange={(value) =>
                setFilters((prev) => ({ ...prev, month: value }))
              }
            />
          </FilterRow>
          <FilterRow label="省份">
            <AppSelect
              options={PROVINCE_OPTIONS.map((item) => ({
                label: item,
                value: item,
              }))}
              value={filters.province}
              placeholder="请选择"
              allowClear
              onChange={(value) =>
                setFilters((prev) => ({ ...prev, province: value }))
              }
            />
          </FilterRow>
          <FilterRow label="状态">
            <AppSelect
              options={STATUS_OPTIONS}
              value={filters.status}
              placeholder="请选择"
              allowClear
              onChange={(value) =>
                setFilters((prev) => ({ ...prev, status: value }))
              }
            />
          </FilterRow>
        </FilterGrid>
      </FilterCard>

      <TableCard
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
            <AppButton variant="primary" onPress={() => openEditor()}>
              新建
            </AppButton>
            <AppButton variant="default" onPress={handleBatchConfirm}>
              批量确认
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

      {/* 新建 / 编辑上网电量结算（AntD Modal width=min(760px, 94vw)） */}
      <AppModal
        open={editorOpen}
        onClose={closeEditor}
        title={editorMode === 'create' ? '新建上网电量结算' : '编辑上网电量结算'}
        width={760}
        footer={
          <XStack gap={8} justify="flex-end">
            <AppButton variant="default" disabled={saving} onPress={closeEditor}>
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
        {editorError ? (
          <Text fontSize={12} lineHeight={18} color="$red10">
            {editorError}
          </Text>
        ) : null}
        {editorWarning ? (
          <Text fontSize={12} lineHeight={18} color="$yellow10">
            {editorWarning}
          </Text>
        ) : null}

        <XStack width="100%" flexWrap="wrap" gap={16}>
          <YStack width={rowWidth} minW={0}>
            <FormItem label="电站名称" required error={editorErrors.station}>
              <AppSelect
                options={siteOptions}
                value={form.station}
                placeholder="请选择电站名称"
                onChange={(value) => {
                  setForm((prev) => ({ ...prev, station: value }))
                  setEditorErrors((prev) => ({ ...prev, station: undefined }))
                  void applyGenerate(value, form.month)
                }}
              />
            </FormItem>
          </YStack>

          <YStack width={rowWidth} minW={0}>
            <FormItem label="统计月份" required error={editorErrors.month}>
              <DateField
                mode="month"
                value={form.month}
                placeholder="请选择月份"
                onChange={(value) => {
                  setForm((prev) => ({ ...prev, month: value }))
                  setEditorErrors((prev) => ({ ...prev, month: undefined }))
                  void applyGenerate(form.station, value)
                }}
              />
            </FormItem>
          </YStack>

          <YStack width={rowWidth} minW={0}>
            <FormItem label="合计电量" required error={editorErrors.totalEnergy}>
              <AppInput
                value={form.totalEnergy}
                onChangeText={(text) => {
                  setForm((prev) => ({ ...prev, totalEnergy: text }))
                  setEditorErrors((prev) => ({ ...prev, totalEnergy: undefined }))
                  void handleTotalEnergyChange(text, form.station)
                }}
                placeholder="请输入合计电量"
                keyboardType="decimal-pad"
              />
            </FormItem>
          </YStack>

          <YStack width={rowWidth} minW={0}>
            <FormItem label="供电电量">
              <AppInput
                value={form.supplyEnergy}
                onChangeText={(text) =>
                  setForm((prev) => ({ ...prev, supplyEnergy: text }))
                }
                placeholder="请输入供电电量"
                keyboardType="decimal-pad"
              />
            </FormItem>
          </YStack>

          <YStack width={rowWidth} minW={0}>
            <FormItem label="合计电费">
              <AppInput
                value={form.totalFee}
                onChangeText={(text) =>
                  setForm((prev) => ({ ...prev, totalFee: text }))
                }
                placeholder="请输入合计电费"
                keyboardType="decimal-pad"
              />
            </FormItem>
          </YStack>

          <YStack width={rowWidth} minW={0}>
            <FormItem label="不含税电费">
              <AppInput
                value={form.netFee}
                onChangeText={(text) =>
                  setForm((prev) => ({ ...prev, netFee: text }))
                }
                placeholder="请输入不含税电费"
                keyboardType="decimal-pad"
              />
            </FormItem>
          </YStack>

          <YStack width={rowWidth} minW={0}>
            <FormItem label="综合倍率">
              <AppInput
                value={form.ratio}
                onChangeText={(text) =>
                  setForm((prev) => ({ ...prev, ratio: text }))
                }
                placeholder="请输入综合倍率"
                keyboardType="number-pad"
              />
            </FormItem>
          </YStack>

          <YStack width={rowWidth} minW={0}>
            <FormItem label="本期示数">
              <AppInput
                value={form.currentReading}
                onChangeText={(text) =>
                  setForm((prev) => ({ ...prev, currentReading: text }))
                }
                placeholder="请输入本期示数"
                keyboardType="decimal-pad"
              />
            </FormItem>
          </YStack>

          <YStack width={rowWidth} minW={0}>
            <FormItem label="上期示数">
              <AppInput
                value={form.previousReading}
                onChangeText={(text) =>
                  setForm((prev) => ({ ...prev, previousReading: text }))
                }
                placeholder="请输入上期示数"
                keyboardType="decimal-pad"
              />
            </FormItem>
          </YStack>

          <YStack width="100%" minW={0}>
            <FormItem label="备注">
              <AppTextArea
                value={form.remark}
                onChangeText={(text) =>
                  setForm((prev) => ({ ...prev, remark: text }))
                }
                placeholder="请输入备注"
                numberOfLines={2}
              />
            </FormItem>
          </YStack>
        </XStack>

        <Text fontSize={14} color="$gray10">
          差异比例（自动计算）：{formDiffRatio}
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
            <AppButton
              variant="link"
              onPress={() => setDraftKeys([...DEFAULT_VISIBLE_KEYS])}
            >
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
          勾选需要在表格中展示的列，「操作」列为固定列。
        </Text>
        <YStack gap={12}>
          {COLUMN_OPTIONS.map((column) => (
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

      {/* 确认结算记录（单条 / 批量） */}
      <ConfirmModal
        open={confirm !== null}
        title={confirm?.mode === 'batch' ? '批量确认' : '确认结算记录'}
        message={confirmMessage}
        confirmText={confirm?.mode === 'batch' ? '批量确认' : '确认'}
        cancelText="取消"
        onConfirm={() => void handleConfirm()}
        onCancel={() => setConfirm(null)}
      />
    </PageShell>
  )
}

export default function ChargingOngridPage() {
  return (
    <PlatformGate platform="charging" title="营账 · 上网电量结算统计">
      <OngridContent />
    </PlatformGate>
  )
}
