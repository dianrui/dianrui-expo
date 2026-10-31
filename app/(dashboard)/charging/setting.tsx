import { useEffect, useMemo, useState } from 'react'
import { Text, useWindowDimensions, XStack, YStack } from 'tamagui'

import { DataTable, type DataTableColumn } from '@/components/DataTable'
import { PlatformGate } from '@/components/PlatformGate'
import { TablePager } from '@/components/TablePager'
import { Checkbox } from '@/components/form/Checkbox'
import { AppInput } from '@/components/form/Input'
import { RadioGroupField } from '@/components/form/Radio'
import { AppSelect } from '@/components/form/Select'
import { AppTextArea } from '@/components/form/TextArea'
import { DateField } from '@/components/kit/DateField'
import { FormItem } from '@/components/kit/FormItem'
import { AppModal } from '@/components/kit/Modal'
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
import { useTemplateConfig } from '@/context/TemplateConfigContext'
import {
  chargeBoolOf,
  fetchAllChargeSettings,
  fetchChargeSettingDetail,
  mapChargeSetting,
  saveChargeSetting,
  type ChargeAbsorptionDiscount,
  type ChargeAgeDiscount,
  type ChargeSettingRow,
} from '@/lib/api/charging'
import {
  querySettlementOrganizations,
  type AgingOption,
} from '@/lib/api/charging-aging'

/**
 * 营账 · 计费管理
 *
 * 结构对齐 aofeine-yz `power-station/pages/charge-setting/index.vue`：
 *
 * PageShell(计费管理)
 * ├─ FilterCard：结算组织 / 电站 / 计价方式 / 优惠方式
 * └─ TableCard：工具栏（导出/刷新/密度/列设置）→ DataTable（行操作「设置」）
 *    → TablePager
 * 弹窗：计费设置（基本信息 / 详细信息 / 电费缴付说明 / 结算优惠方式 +
 *      折扣除编辑器 + 注意）、独立分时电价配置、列设置
 *
 * 参考页一次性拉取全部计费设置后在本地筛选/分页，本页保持同一行为。
 */

const PAGE_SIZE_OPTIONS = [10, 20, 50]

/* ------------------------------- 源站枚举字典 ------------------------------- */

type ChargeModeKey = 'TouPrice' | 'UnifiedPrice' | 'UNIQUE_TIME_DIVISION'
type DiscountKey = 'Absorption' | 'Age'
type SettlementTypeKey =
  | 'Normal'
  | 'Type1'
  | 'Type2'
  | 'Type3'
  | 'TypePh1'
  | 'TypePh2'

type TriState = '-' | '否' | '是'

const CHARGE_MODE_LABELS: Record<ChargeModeKey, string> = {
  TouPrice: '分时计价',
  UnifiedPrice: '统一计价',
  UNIQUE_TIME_DIVISION: '独立计价',
}

const DISCOUNT_LABELS: Record<DiscountKey, string> = {
  Age: '年限折扣',
  Absorption: '消纳折扣',
}

const SETTLEMENT_TYPE_LABELS: Record<SettlementTypeKey, string> = {
  Normal: '发电正向-上网反向',
  Type1: '发电反向-上网反向',
  Type2: '发电正向-发电反向-上网反向',
  Type3: '发电反向-发电正向-上网反向',
  TypePh1: '发电正向有功总-上网反向有功总',
  TypePh2: '发电反向有功总-上网反向有功总',
}

const YES_NO_OPTIONS = [
  { label: '是', value: '是' },
  { label: '否', value: '否' },
]

const CHARGE_MODE_OPTIONS = (
  Object.keys(CHARGE_MODE_LABELS) as ChargeModeKey[]
).map((value) => ({ label: CHARGE_MODE_LABELS[value], value }))

const DISCOUNT_OPTIONS = (Object.keys(DISCOUNT_LABELS) as DiscountKey[]).map(
  (value) => ({ label: DISCOUNT_LABELS[value], value })
)

const SETTLEMENT_TYPE_OPTIONS = (
  Object.keys(SETTLEMENT_TYPE_LABELS) as SettlementTypeKey[]
).map((value) => ({ label: SETTLEMENT_TYPE_LABELS[value], value }))

/** 源站「开发渠道」取 PowerStationChannel 接口，克隆环境用固定选项 */
const CHANNELS = ['自主开发', '合作开发', '渠道代理'] as const
const CHANNEL_OPTIONS = CHANNELS.map((value) => ({ label: value, value }))

/** 源站「电价类型」取电价配置，克隆环境沿用两部制/单一制 */
const ELECTRICITY_TYPES = ['两部制', '单一制'] as const
const ELECTRICITY_TYPE_OPTIONS = ELECTRICITY_TYPES.map((value) => ({
  label: value,
  value,
}))

const OPTIONAL_COLUMNS = [
  { key: 'organization', label: '结算组织' },
  { key: 'station', label: '电站名称' },
  { key: 'disCountMethod', label: '计价方式' },
  { key: 'electricityPriceChargeMode', label: '优惠方式' },
  { key: 'contact', label: '开票客户名称' },
  { key: 'contractNo', label: '合同编号' },
  { key: 'billServiceCharge', label: '是否包含银行转账手续费' },
  { key: 'hasAdditionalSubsidies', label: '是否去除政府性基金及附加费用' },
] as const

const DEFAULT_VISIBLE_KEYS = OPTIONAL_COLUMNS.map((column) => column.key)

type ChargeSettingFilters = {
  disCountMethod: string
  electricityPriceChargeMode: string
  organization: string
  station: string
}

const EMPTY_FILTERS: ChargeSettingFilters = {
  disCountMethod: '',
  electricityPriceChargeMode: '',
  organization: '',
  station: '',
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

function clean(value: string | undefined) {
  return !value || value === '-' ? '' : value
}

function yesNoOf(value: TriState): string {
  return value === '是' || value === '否' ? value : ''
}

function numText(value: number | undefined) {
  return value === null || value === undefined ? '' : String(value)
}

function parseNum(value: string): number | undefined {
  if (value.trim() === '') return undefined
  const num = Number(value)
  return Number.isFinite(num) ? num : undefined
}

let rowSequence = 0
function nextRowId(prefix: string) {
  rowSequence += 1
  return `${prefix}-${Date.now()}-${rowSequence}`
}

/* ------------------------------- 可编辑折扣行 ------------------------------ */

type EditableAgeRow = {
  disCount: string
  endMonth: string
  id: string
  startMonth: string
}

type EditableAbsorptionRow = {
  disCount: string
  id: string
  maxValue: string
  minValue: string
}

type SettingFormState = {
  billServiceCharge: string
  channel: string
  concatno: string
  contact: string
  contractNo: string
  disCountMethod: string
  electricityPriceChargeMode: string
  electricityType: string
  hasAdditionalSubsidies: string
  hasStipulation7DayConfirmation: string
  localSubsidies: string
  organUuid: string
  paymentStatement: string
  projectcode: string
  projectname: string
  settlementType: string
  taxpayerNum: string
  unifiedPrice: string
}

const EMPTY_FORM: SettingFormState = {
  billServiceCharge: '',
  channel: '',
  concatno: '',
  contact: '',
  contractNo: '',
  disCountMethod: '',
  electricityPriceChargeMode: '',
  electricityType: '',
  hasAdditionalSubsidies: '',
  hasStipulation7DayConfirmation: '',
  localSubsidies: '',
  organUuid: '',
  paymentStatement: '',
  projectcode: '',
  projectname: '',
  settlementType: '',
  taxpayerNum: '',
  unifiedPrice: '',
}

type PriceConfigDraft = {
  additionalFees: string
  flatConfig: string
  month: string
  peakConfig: string
  tipConfig: string
  valleyConfig: string
  whetherToExecute: string
}

function currentMonth() {
  const now = new Date()
  const month = String(now.getMonth() + 1).padStart(2, '0')
  return `${now.getFullYear()}-${month}`
}

function SectionTitle({ children }: { children: string }) {
  const { brandColor } = useTemplateConfig()
  return (
    <XStack
      borderLeftWidth={3}
      borderColor={brandColor as never}
      pl={8}
      mb={16}
    >
      <Text fontSize={15} fontWeight="600" lineHeight={21} color="$color">
        {children}
      </Text>
    </XStack>
  )
}

function ChargeSettingContent() {
  const { width } = useWindowDimensions()
  const twoCols = width >= 640

  const [rows, setRows] = useState<ChargeSettingRow[]>([])
  const [organizations, setOrganizations] = useState<AgingOption[]>([])
  const [pageLoading, setPageLoading] = useState(true)
  const [loadError, setLoadError] = useState<null | string>(null)
  const [notice, setNotice] = useState<null | Notice>(null)
  const [filters, setFilters] = useState<ChargeSettingFilters>(EMPTY_FILTERS)
  const [applied, setApplied] = useState<ChargeSettingFilters>(EMPTY_FILTERS)
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(10)
  const [tableSize, setTableSize] = useState<'middle' | 'small'>('small')

  const [visibleKeys, setVisibleKeys] = useState<string[]>([
    ...DEFAULT_VISIBLE_KEYS,
  ])
  const [columnsOpen, setColumnsOpen] = useState(false)
  const [draftKeys, setDraftKeys] = useState<string[]>([...DEFAULT_VISIBLE_KEYS])

  // 计费设置弹窗
  const [editOpen, setEditOpen] = useState(false)
  const [editingRow, setEditingRow] = useState<ChargeSettingRow | null>(null)
  const [form, setForm] = useState<SettingFormState>(EMPTY_FORM)
  const [formErrors, setFormErrors] = useState<Record<string, string>>({})
  const [formNotice, setFormNotice] = useState<null | Notice>(null)
  const [saving, setSaving] = useState(false)
  const [ageRows, setAgeRows] = useState<EditableAgeRow[]>([])
  const [absorptionRows, setAbsorptionRows] = useState<EditableAbsorptionRow[]>(
    []
  )

  // 独立分时电价配置
  const [priceConfigOpen, setPriceConfigOpen] = useState(false)
  const [priceConfigDraft, setPriceConfigDraft] = useState<PriceConfigDraft>({
    additionalFees: '',
    flatConfig: '',
    month: currentMonth(),
    peakConfig: '',
    tipConfig: '',
    valleyConfig: '',
    whetherToExecute: '是',
  })
  const [priceConfigErrors, setPriceConfigErrors] = useState<
    Record<string, string>
  >({})

  const loadRows = async (tips = false) => {
    setPageLoading(true)
    setLoadError(null)
    try {
      const result = await fetchAllChargeSettings()
      setRows(result.items)
      if (tips) setNotice({ text: '刷新成功', tone: 'success' })
    } catch (err) {
      setRows([])
      setLoadError(err instanceof Error ? err.message : '加载失败')
    } finally {
      setPageLoading(false)
    }
  }

  useEffect(() => {
    void loadRows()
    let cancelled = false
    void querySettlementOrganizations()
      .then((options) => {
        if (!cancelled) setOrganizations(options)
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

  const organizationFilterOptions = useMemo(
    () => organizations.map((item) => ({ label: item.label, value: item.label })),
    [organizations]
  )

  const stationFilterOptions = useMemo(
    () =>
      Array.from(new Set(rows.map((row) => row.station)))
        .filter((name) => name && name !== '-')
        .map((name) => ({ label: name, value: name })),
    [rows]
  )

  const filteredRows = useMemo(
    () =>
      rows.filter((row) => {
        if (applied.organization && row.organization !== applied.organization) {
          return false
        }
        if (applied.station && row.station !== applied.station) return false
        if (
          applied.disCountMethod &&
          row.disCountMethod !== applied.disCountMethod
        ) {
          return false
        }
        if (
          applied.electricityPriceChargeMode &&
          row.electricityPriceChargeMode !==
            applied.electricityPriceChargeMode
        ) {
          return false
        }
        return true
      }),
    [applied, rows]
  )

  const pages = Math.max(1, Math.ceil(filteredRows.length / pageSize))
  const pagedRows = useMemo(
    () =>
      filteredRows.slice((page - 1) * pageSize, page * pageSize),
    [filteredRows, page, pageSize]
  )

  function handleSearch() {
    setApplied(filters)
    setPage(1)
  }

  function handleReset() {
    setFilters(EMPTY_FILTERS)
    setApplied(EMPTY_FILTERS)
    setPage(1)
  }

  function handlePageChange(nextPage: number) {
    setPage(Math.min(Math.max(1, nextPage), pages))
  }

  function handlePageSizeChange(size: number) {
    if (size === pageSize) return
    setPageSize(size)
    setPage(1)
  }

  function handleRefresh() {
    void loadRows(true)
  }

  function handleExport() {
    // 参考页把已加载行拼成 CSV 下载；Expo 端暂不提供 Blob 下载入口。
    setNotice({
      text: '导出功能暂未在 Expo 端开放，请在源站导出计费设置。',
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

  /* ------------------------------- 计费设置 ------------------------------- */

  function setField(key: keyof SettingFormState, value: string) {
    setForm((prev) => ({ ...prev, [key]: value }))
    setFormErrors((prev) => {
      if (!(key in prev)) return prev
      const next = { ...prev }
      delete next[key]
      return next
    })
    setFormNotice(null)
  }

  async function openSetting(target: ChargeSettingRow) {
    const detail = await fetchChargeSettingDetail(target.id).catch(() => null)
    let current = target
    if (detail) {
      const mapped = mapChargeSetting(detail)
      current = {
        ...target,
        ...mapped,
        id: mapped.id || target.id,
        raw: detail,
        station: mapped.station !== '-' ? mapped.station : target.station,
      }
      setRows((prev) =>
        prev.map((item) => (item.id === target.id ? current : item))
      )
    }

    const organization =
      current.organUuid && organizations.some((item) => item.value === current.organUuid)
        ? current.organUuid
        : (organizations.find((item) => item.label === current.organization)
            ?.value ?? '')

    setEditingRow(current)
    setForm({
      billServiceCharge: yesNoOf(current.billServiceCharge),
      channel: clean(current.channel),
      concatno: clean(current.concatno),
      contact: clean(current.contact),
      contractNo: clean(current.contractNo),
      disCountMethod:
        current.disCountMethod === '-' ? '' : current.disCountMethod,
      electricityPriceChargeMode:
        current.electricityPriceChargeMode === '-'
          ? ''
          : current.electricityPriceChargeMode,
      electricityType: current.electricityType ?? '',
      hasAdditionalSubsidies: yesNoOf(current.hasAdditionalSubsidies),
      hasStipulation7DayConfirmation: yesNoOf(
        current.hasStipulation7DayConfirmation
      ),
      localSubsidies: numText(current.localSubsidies),
      organUuid: organization,
      paymentStatement: clean(current.paymentStatement),
      projectcode: clean(current.projectcode),
      projectname: clean(current.projectname),
      settlementType: current.settlementType ?? '',
      taxpayerNum: clean(current.taxpayerNum),
      unifiedPrice: numText(current.unifiedPrice),
    })
    setAgeRows(
      (current.ageDiscounts ?? []).map((item) => ({
        disCount: numText(item.disCount),
        endMonth: item.endMonth ?? '',
        id: item.id,
        startMonth: item.startMonth ?? '',
      }))
    )
    setAbsorptionRows(
      (current.absorptionDiscounts ?? []).map((item) => ({
        disCount: numText(item.disCount),
        id: item.id,
        maxValue: numText(item.maxValue),
        minValue: numText(item.minValue),
      }))
    )
    setFormErrors({})
    setFormNotice(null)
    setPriceConfigErrors({})
    setEditOpen(true)
  }

  function addAgeRow() {
    setAgeRows((prev) => [
      ...prev,
      { disCount: '', endMonth: '', id: nextRowId('age'), startMonth: '' },
    ])
  }

  function removeAgeRow(id: string) {
    setAgeRows((prev) => prev.filter((item) => item.id !== id))
  }

  function addAbsorptionRow() {
    setAbsorptionRows((prev) => [
      ...prev,
      { disCount: '', id: nextRowId('absorption'), maxValue: '', minValue: '' },
    ])
  }

  function removeAbsorptionRow(id: string) {
    setAbsorptionRows((prev) => prev.filter((item) => item.id !== id))
  }

  function validateDiscountTables() {
    if (form.disCountMethod === 'Age') {
      if (ageRows.length === 0) {
        setFormNotice({ text: '请至少添加一条年限折扣', tone: 'warning' })
        return false
      }
      for (const row of ageRows) {
        if (!row.startMonth || !row.endMonth) {
          setFormNotice({
            text: '请选择年限折扣的执行时间段',
            tone: 'warning',
          })
          return false
        }
        if (row.disCount.trim() === '') {
          setFormNotice({
            text: '请输入年限折扣的优惠折扣',
            tone: 'warning',
          })
          return false
        }
      }
    }

    if (form.disCountMethod === 'Absorption') {
      if (absorptionRows.length === 0) {
        setFormNotice({ text: '请至少添加一条消纳折扣', tone: 'warning' })
        return false
      }
      for (const row of absorptionRows) {
        if (row.minValue.trim() === '') {
          setFormNotice({
            text: '请输入消纳折扣的消纳率',
            tone: 'warning',
          })
          return false
        }
        if (row.disCount.trim() === '') {
          setFormNotice({
            text: '请输入消纳折扣的优惠折扣',
            tone: 'warning',
          })
          return false
        }
      }
    }

    return true
  }

  async function submitSetting() {
    const nextErrors: Record<string, string> = {}
    if (!form.organUuid) nextErrors.organUuid = '请选择结算组织'
    if (!form.contractNo.trim()) nextErrors.contractNo = '请输入合同编号'
    if (!form.contact.trim()) nextErrors.contact = '请输入开票客户名称'
    if (!form.electricityPriceChargeMode) {
      nextErrors.electricityPriceChargeMode = '请选择电费计价方式'
    }
    if (form.electricityPriceChargeMode === 'UnifiedPrice' && !form.unifiedPrice.trim()) {
      nextErrors.unifiedPrice = '请输入统一电价'
    }
    if (form.localSubsidies.trim() === '') {
      nextErrors.localSubsidies = '请输入补贴电价'
    }
    if (!form.billServiceCharge) {
      nextErrors.billServiceCharge = '请选择是否包含银行转账手续费'
    }
    if (!form.hasAdditionalSubsidies) {
      nextErrors.hasAdditionalSubsidies = '请选择是否去除政府性基金及附加费用'
    }
    if (!form.settlementType) nextErrors.settlementType = '请选择结算方式'
    if (!form.disCountMethod) nextErrors.disCountMethod = '请选择结算优惠方式'

    if (Object.keys(nextErrors).length > 0) {
      setFormErrors(nextErrors)
      setFormNotice(null)
      return
    }

    setFormErrors({})
    setFormNotice(null)
    if (!validateDiscountTables()) return

    const row = editingRow
    if (!row) return

    const organization = organizations.find(
      (item) => item.value === form.organUuid
    )

    const ageDiscounts: ChargeAgeDiscount[] =
      form.disCountMethod === 'Age'
        ? ageRows.map((item) => ({
            disCount: parseNum(item.disCount),
            endMonth: item.endMonth || undefined,
            id: item.id,
            startMonth: item.startMonth || undefined,
          }))
        : []

    const absorptionDiscounts: ChargeAbsorptionDiscount[] =
      form.disCountMethod === 'Absorption'
        ? absorptionRows.map((item) => ({
            disCount: parseNum(item.disCount),
            id: item.id,
            maxValue: parseNum(item.maxValue),
            minValue: parseNum(item.minValue),
          }))
        : []

    const updated: ChargeSettingRow = {
      ...row,
      ageDiscounts: form.disCountMethod === 'Age' ? ageDiscounts : undefined,
      absorptionDiscounts:
        form.disCountMethod === 'Absorption' ? absorptionDiscounts : undefined,
      billServiceCharge: (form.billServiceCharge || '-') as TriState,
      channel: form.channel || '-',
      concatno: form.concatno.trim() || '-',
      contact: form.contact.trim() || '-',
      contractNo: form.contractNo.trim() || '-',
      disCountMethod: form.disCountMethod || '-',
      electricityPriceChargeMode: form.electricityPriceChargeMode || '-',
      electricityType:
        form.electricityPriceChargeMode === 'TouPrice'
          ? form.electricityType || undefined
          : undefined,
      hasAdditionalSubsidies: (form.hasAdditionalSubsidies || '-') as TriState,
      hasStipulation7DayConfirmation: (form.hasStipulation7DayConfirmation ||
        '-') as TriState,
      localSubsidies: parseNum(form.localSubsidies),
      organization: organization?.label ?? '-',
      organUuid: organization?.value,
      paymentStatement: form.paymentStatement.trim() || '-',
      projectcode: form.projectcode.trim() || '-',
      projectname: form.projectname.trim() || '-',
      settlementType: form.settlementType || undefined,
      taxpayerNum: form.taxpayerNum.trim() || '-',
      unifiedPrice:
        form.electricityPriceChargeMode === 'UnifiedPrice'
          ? parseNum(form.unifiedPrice)
          : undefined,
    }

    const raw = row.raw ?? {}
    const payload: Record<string, any> = {
      ...raw,
      absorptionDiscountVOS:
        updated.disCountMethod === 'Absorption'
          ? (updated.absorptionDiscounts ?? []).map((item) => ({
              disCount: item.disCount,
              maxValue: item.maxValue,
              minValue: item.minValue,
            }))
          : [],
      ageDiscountsVOS:
        updated.disCountMethod === 'Age'
          ? (updated.ageDiscounts ?? []).map((item) => ({
              disCount: item.disCount,
              endMonth: item.endMonth,
              startMonth: item.startMonth,
            }))
          : [],
      billServiceCharge: chargeBoolOf(updated.billServiceCharge),
      concatno: clean(updated.concatno),
      contact: clean(updated.contact),
      contractNo: clean(updated.contractNo),
      disCountMethod: clean(updated.disCountMethod) || undefined,
      electricityPriceChargeMode:
        clean(updated.electricityPriceChargeMode) || undefined,
      electricityType: updated.electricityType,
      hasAdditionalSubsidies: chargeBoolOf(updated.hasAdditionalSubsidies),
      hasStipulation7DayConfirmation: chargeBoolOf(
        updated.hasStipulation7DayConfirmation
      ),
      id: updated.id,
      localSubsidies: updated.localSubsidies,
      organUuid: updated.organUuid,
      paymentStatement: clean(updated.paymentStatement),
      projectcode: clean(updated.projectcode),
      projectname: clean(updated.projectname),
      settlementType: updated.settlementType,
      taxpayerNum: clean(updated.taxpayerNum),
      unifiedPrice: updated.unifiedPrice,
    }

    setSaving(true)
    try {
      await saveChargeSetting(payload)
      setRows((prev) =>
        prev.map((item) => (item.id === updated.id ? updated : item))
      )
      setEditOpen(false)
      setNotice({
        text: `「${updated.station}」计费设置已保存`,
        tone: 'success',
      })
      await loadRows()
    } catch (err) {
      setFormNotice({
        text: err instanceof Error ? err.message : '保存失败',
        tone: 'error',
      })
    } finally {
      setSaving(false)
    }
  }

  /* --------------------------- 独立分时电价配置 --------------------------- */

  function openPriceConfig() {
    const config = editingRow?.priceConfig
    setPriceConfigDraft({
      additionalFees: numText(config?.additionalFees),
      flatConfig: numText(config?.flatConfig),
      month: config?.month || currentMonth(),
      peakConfig: numText(config?.peakConfig),
      tipConfig: numText(config?.tipConfig),
      valleyConfig: numText(config?.valleyConfig),
      whetherToExecute: config?.whetherToExecute ?? '是',
    })
    setPriceConfigErrors({})
    setPriceConfigOpen(true)
  }

  function savePriceConfig() {
    const nextErrors: Record<string, string> = {}
    if (!priceConfigDraft.month) nextErrors.month = '请选择月份'
    if (!priceConfigDraft.additionalFees.trim()) {
      nextErrors.additionalFees = '请输入政府性基金及附加费用'
    }
    if (Object.keys(nextErrors).length > 0) {
      setPriceConfigErrors(nextErrors)
      return
    }

    const row = editingRow
    if (!row) return

    const priceConfig = {
      additionalFees: parseNum(priceConfigDraft.additionalFees),
      flatConfig: parseNum(priceConfigDraft.flatConfig),
      month: priceConfigDraft.month || undefined,
      peakConfig: parseNum(priceConfigDraft.peakConfig),
      tipConfig: parseNum(priceConfigDraft.tipConfig),
      valleyConfig: parseNum(priceConfigDraft.valleyConfig),
      whetherToExecute:
        priceConfigDraft.whetherToExecute === '否'
          ? ('否' as const)
          : ('是' as const),
    }

    const updated: ChargeSettingRow = { ...row, priceConfig }
    setEditingRow(updated)
    setRows((prev) =>
      prev.map((item) => (item.id === updated.id ? updated : item))
    )
    setPriceConfigOpen(false)
    setFormNotice({ text: '保存成功！', tone: 'success' })
  }

  /* -------------------------------- 列配置 ------------------------------- */

  const columns = useMemo<DataTableColumn<ChargeSettingRow>[]>(() => {
    const all: DataTableColumn<ChargeSettingRow>[] = [
      {
        key: 'organization',
        title: '结算组织',
        width: 180,
        render: (row) => (
          <Text fontSize={14} color="$color" numberOfLines={2}>
            {display(row.organization)}
          </Text>
        ),
      },
      {
        key: 'station',
        title: '电站名称',
        width: 220,
        render: (row) => (
          <Text fontSize={14} color="$color" numberOfLines={2}>
            {display(row.station)}
          </Text>
        ),
      },
      {
        key: 'disCountMethod',
        title: '计价方式',
        width: 100,
        render: (row) => (
          <Text fontSize={14} color="$color" numberOfLines={2}>
            {DISCOUNT_LABELS[row.disCountMethod as DiscountKey] ??
              display(row.disCountMethod)}
          </Text>
        ),
      },
      {
        key: 'electricityPriceChargeMode',
        title: '优惠方式',
        width: 110,
        render: (row) => (
          <Text fontSize={14} color="$color" numberOfLines={2}>
            {CHARGE_MODE_LABELS[
              row.electricityPriceChargeMode as ChargeModeKey
            ] ?? display(row.electricityPriceChargeMode)}
          </Text>
        ),
      },
      {
        key: 'contact',
        title: '开票客户名称',
        width: 180,
        render: (row) => (
          <Text fontSize={14} color="$color" numberOfLines={2}>
            {display(row.contact)}
          </Text>
        ),
      },
      {
        key: 'contractNo',
        title: '合同编号',
        width: 160,
        render: (row) => (
          <Text fontSize={14} color="$color" numberOfLines={2}>
            {display(row.contractNo)}
          </Text>
        ),
      },
      {
        key: 'billServiceCharge',
        title: '是否包含银行转账手续费',
        width: 110,
        render: (row) => (
          <Text fontSize={14} color="$color">
            {display(row.billServiceCharge)}
          </Text>
        ),
      },
      {
        key: 'hasAdditionalSubsidies',
        title: '是否去除政府性基金及附加费用',
        width: 110,
        render: (row) => (
          <Text fontSize={14} color="$color">
            {display(row.hasAdditionalSubsidies)}
          </Text>
        ),
      },
    ]

    return all.filter((column) => visibleKeys.includes(column.key))
  }, [visibleKeys])

  const allColumns: DataTableColumn<ChargeSettingRow>[] = [
    ...columns,
    {
      key: '__operation',
      title: '操作',
      width: 100,
      fixed: 'right',
      render: (row) => (
        <AppButton
          size="sm"
          variant="link"
          onPress={() => void openSetting(row)}
        >
          设置
        </AppButton>
      ),
    },
  ]

  const ageColumns = useMemo<DataTableColumn<EditableAgeRow>[]>(
    () => [
      {
        key: 'date',
        title: '执行时间段',
        width: 260,
        render: (row) => (
          <XStack width="100%" items="center" gap={6}>
            <YStack flex={1} minW={0}>
              <DateField
                size="sm"
                mode="month"
                value={row.startMonth}
                placeholder="开始月份"
                onChange={(value) =>
                  setAgeRows((prev) =>
                    prev.map((item) =>
                      item.id === row.id
                        ? { ...item, startMonth: value }
                        : item
                    )
                  )
                }
              />
            </YStack>
            <Text fontSize={12} color="$gray10">
              至
            </Text>
            <YStack flex={1} minW={0}>
              <DateField
                size="sm"
                mode="month"
                value={row.endMonth}
                placeholder="结束月份"
                onChange={(value) =>
                  setAgeRows((prev) =>
                    prev.map((item) =>
                      item.id === row.id ? { ...item, endMonth: value } : item
                    )
                  )
                }
              />
            </YStack>
          </XStack>
        ),
      },
      {
        key: 'disCount',
        title: '优惠折扣',
        width: 150,
        render: (row) => (
          <AppInput
            size="sm"
            value={row.disCount}
            placeholder="请输入优惠折扣"
            keyboardType="decimal-pad"
            suffix={
              <Text fontSize={12} color="$gray10">
                %
              </Text>
            }
            onChangeText={(text) =>
              setAgeRows((prev) =>
                prev.map((item) =>
                  item.id === row.id ? { ...item, disCount: text } : item
                )
              )
            }
          />
        ),
      },
      {
        key: 'action',
        title: '操作',
        width: 80,
        render: (row) => (
          <AppButton
            size="sm"
            variant="link"
            danger
            onPress={() => removeAgeRow(row.id)}
          >
            删除
          </AppButton>
        ),
      },
    ],
    []
  )

  const absorptionColumns = useMemo<DataTableColumn<EditableAbsorptionRow>[]>(
    () => [
      {
        key: 'minValue',
        title: '消纳率（%）',
        width: 130,
        render: (row) => (
          <AppInput
            size="sm"
            value={row.minValue}
            placeholder="最小值"
            keyboardType="decimal-pad"
            onChangeText={(text) =>
              setAbsorptionRows((prev) =>
                prev.map((item) =>
                  item.id === row.id ? { ...item, minValue: text } : item
                )
              )
            }
          />
        ),
      },
      {
        key: 'tilde',
        title: '',
        width: 40,
        render: () => (
          <Text fontSize={14} color="$gray10">
            ~
          </Text>
        ),
      },
      {
        key: 'maxValue',
        title: '',
        width: 130,
        render: (row) => (
          <AppInput
            size="sm"
            value={row.maxValue}
            placeholder="最大值"
            keyboardType="decimal-pad"
            onChangeText={(text) =>
              setAbsorptionRows((prev) =>
                prev.map((item) =>
                  item.id === row.id ? { ...item, maxValue: text } : item
                )
              )
            }
          />
        ),
      },
      {
        key: 'disCount',
        title: '优惠折扣',
        width: 150,
        render: (row) => (
          <AppInput
            size="sm"
            value={row.disCount}
            placeholder="请输入优惠折扣"
            keyboardType="decimal-pad"
            suffix={
              <Text fontSize={12} color="$gray10">
                %
              </Text>
            }
            onChangeText={(text) =>
              setAbsorptionRows((prev) =>
                prev.map((item) =>
                  item.id === row.id ? { ...item, disCount: text } : item
                )
              )
            }
          />
        ),
      },
      {
        key: 'action',
        title: '操作',
        width: 80,
        render: (row) => (
          <AppButton
            size="sm"
            variant="link"
            danger
            onPress={() => removeAbsorptionRow(row.id)}
          >
            删除
          </AppButton>
        ),
      },
    ],
    []
  )

  const fieldWidth = twoCols ? '48.5%' : '100%'

  return (
    <PageShell title="计费管理">
      <FilterCard
        actions={
          <>
            <AppButton variant="default" onPress={handleReset}>
              重置
            </AppButton>
            <AppButton variant="primary" loading={pageLoading} onPress={handleSearch}>
              查询
            </AppButton>
          </>
        }
      >
        <FilterGrid>
          <FilterRow label="结算组织">
            <AppSelect
              options={organizationFilterOptions}
              value={filters.organization}
              placeholder="请选择"
              allowClear
              onChange={(value) =>
                setFilters((prev) => ({ ...prev, organization: value }))
              }
            />
          </FilterRow>
          <FilterRow label="电站">
            <AppSelect
              options={stationFilterOptions}
              value={filters.station}
              placeholder="请选择电站"
              allowClear
              onChange={(value) =>
                setFilters((prev) => ({ ...prev, station: value }))
              }
            />
          </FilterRow>
          <FilterRow label="计价方式">
            <AppSelect
              options={DISCOUNT_OPTIONS}
              value={filters.disCountMethod}
              placeholder="请选择"
              allowClear
              onChange={(value) =>
                setFilters((prev) => ({ ...prev, disCountMethod: value }))
              }
            />
          </FilterRow>
          <FilterRow label="优惠方式">
            <AppSelect
              options={CHARGE_MODE_OPTIONS}
              value={filters.electricityPriceChargeMode}
              placeholder="请选择"
              allowClear
              onChange={(value) =>
                setFilters((prev) => ({
                  ...prev,
                  electricityPriceChargeMode: value,
                }))
              }
            />
          </FilterRow>
        </FilterGrid>
      </FilterCard>

      {loadError ? (
        <Alert variant="error" title="加载失败" message={loadError} />
      ) : null}

      <TableCard
        toolbar={
          <TableToolbar
            size={tableSize}
            onExport={handleExport}
            onRefresh={handleRefresh}
            onToggleDensity={toggleDensity}
            onColumnSetting={openColumns}
          />
        }
      >
        {notice ? (
          <Text fontSize={12} color={noticeColor(notice.tone) as never} mb={8}>
            {notice.text}
          </Text>
        ) : null}

        <DataTable
          columns={allColumns}
          rows={pagedRows}
          rowKey={(row) => row.id}
          size={tableSize}
          loading={pageLoading}
          emptyText="暂无数据"
        />

        <TablePager
          page={page}
          pageSize={pageSize}
          pages={pages}
          total={filteredRows.length}
          loading={pageLoading}
          pageSizeOptions={PAGE_SIZE_OPTIONS}
          onPageChange={handlePageChange}
          onPageSizeChange={handlePageSizeChange}
        />
      </TableCard>

      {/* 计费设置 */}
      <AppModal
        open={editOpen}
        onClose={() => {
          if (!saving) setEditOpen(false)
        }}
        title="计费设置"
        width={1040}
        footer={
          <XStack gap={8} justify="flex-end">
            <AppButton
              variant="default"
              disabled={saving}
              onPress={() => setEditOpen(false)}
            >
              取消
            </AppButton>
            <AppButton
              variant="primary"
              loading={saving}
              onPress={() => void submitSetting()}
            >
              保存
            </AppButton>
          </XStack>
        }
      >
        <YStack bg="$gray2" rounded={8} px={16} py={12} gap={4}>
          <XStack gap={8}>
            <Text fontSize={13} color="$gray10" shrink={0}>
              电站名称：
            </Text>
            <Text flex={1} minW={0} fontSize={13} color="$color">
              {display(editingRow?.station)}
            </Text>
          </XStack>
          <XStack gap={8}>
            <Text fontSize={13} color="$gray10" shrink={0}>
              电站 ID：
            </Text>
            <Text flex={1} minW={0} fontSize={13} color="$color">
              {display(editingRow?.powerStationId)}
            </Text>
          </XStack>
        </YStack>

        {formNotice ? (
          <Text fontSize={12} color={noticeColor(formNotice.tone) as never}>
            {formNotice.text}
          </Text>
        ) : null}

        <YStack width="100%">
          <SectionTitle>基本信息</SectionTitle>
          <XStack width="100%" flexWrap="wrap" columnGap={16} rowGap={0}>
            <YStack width={fieldWidth} mb={18}>
              <FormItem
                label="结算组织"
                required
                error={formErrors.organUuid}
              >
                <AppSelect
                  options={organizations.map((item) => ({
                    label: item.label,
                    value: item.value,
                  }))}
                  value={form.organUuid}
                  placeholder="请选择结算组织"
                  allowClear
                  onChange={(value) => setField('organUuid', value)}
                />
              </FormItem>
            </YStack>
            <YStack width={fieldWidth} mb={18}>
              <FormItem label="开发渠道">
                <AppSelect
                  options={CHANNEL_OPTIONS}
                  value={form.channel}
                  placeholder="请选择开发渠道"
                  allowClear
                  onChange={(value) => setField('channel', value)}
                />
              </FormItem>
            </YStack>
            <YStack width={fieldWidth} mb={18}>
              <FormItem
                label="合同编号"
                required
                error={formErrors.contractNo}
              >
                <AppInput
                  value={form.contractNo}
                  placeholder="请输入合同编号"
                  maxLength={40}
                  allowClear
                  onChangeText={(text) => setField('contractNo', text)}
                />
              </FormItem>
            </YStack>
            <YStack width={fieldWidth} mb={18}>
              <FormItem label="客户编码">
                <AppInput
                  value={form.concatno}
                  placeholder="请输入客户编码"
                  maxLength={40}
                  allowClear
                  onChangeText={(text) => setField('concatno', text)}
                />
              </FormItem>
            </YStack>
            <YStack width={fieldWidth} mb={18}>
              <FormItem
                label="开票客户名称"
                required
                error={formErrors.contact}
              >
                <AppInput
                  value={form.contact}
                  placeholder="请输入开票客户名称"
                  maxLength={50}
                  allowClear
                  onChangeText={(text) => setField('contact', text)}
                />
              </FormItem>
            </YStack>
            <YStack width={fieldWidth} mb={18}>
              <FormItem label="项目编码">
                <AppInput
                  value={form.projectcode}
                  placeholder="请输入项目编码"
                  maxLength={40}
                  allowClear
                  onChangeText={(text) => setField('projectcode', text)}
                />
              </FormItem>
            </YStack>
            <YStack width={fieldWidth} mb={18}>
              <FormItem label="项目名称">
                <AppInput
                  value={form.projectname}
                  placeholder="请输入项目名称"
                  maxLength={60}
                  allowClear
                  onChangeText={(text) => setField('projectname', text)}
                />
              </FormItem>
            </YStack>
            <YStack width={fieldWidth} mb={18}>
              <FormItem label="纳税人识别号">
                <AppInput
                  value={form.taxpayerNum}
                  placeholder="请输入纳税人识别号"
                  maxLength={30}
                  allowClear
                  onChangeText={(text) => setField('taxpayerNum', text)}
                />
              </FormItem>
            </YStack>
          </XStack>
        </YStack>

        <YStack width="100%">
          <SectionTitle>详细信息</SectionTitle>
          <XStack width="100%" flexWrap="wrap" columnGap={16} rowGap={0}>
            <YStack width={fieldWidth} mb={18}>
              <FormItem
                label="电费计价方式"
                required
                error={formErrors.electricityPriceChargeMode}
              >
                <RadioGroupField
                  options={CHARGE_MODE_OPTIONS}
                  value={form.electricityPriceChargeMode}
                  orientation="horizontal"
                  onChange={(value) =>
                    setField('electricityPriceChargeMode', value)
                  }
                />
              </FormItem>
            </YStack>

            {form.electricityPriceChargeMode === 'UnifiedPrice' ? (
              <YStack width={fieldWidth} mb={18}>
                <FormItem
                  label="统一电价"
                  required
                  error={formErrors.unifiedPrice}
                >
                  <AppInput
                    value={form.unifiedPrice}
                    placeholder="请输入统一电价"
                    keyboardType="decimal-pad"
                    suffix={
                      <Text fontSize={13} color="$gray10">
                        元/kWh
                      </Text>
                    }
                    onChangeText={(text) => setField('unifiedPrice', text)}
                  />
                </FormItem>
              </YStack>
            ) : null}

            {form.electricityPriceChargeMode === 'TouPrice' ? (
              <YStack width={fieldWidth} mb={18}>
                <FormItem label="电价类型">
                  <AppSelect
                    options={ELECTRICITY_TYPE_OPTIONS}
                    value={form.electricityType}
                    placeholder="请选择电价类型"
                    allowClear
                    onChange={(value) => setField('electricityType', value)}
                  />
                </FormItem>
              </YStack>
            ) : null}

            {form.electricityPriceChargeMode === 'UNIQUE_TIME_DIVISION' ? (
              <YStack width={fieldWidth} mb={18}>
                <FormItem label="电价配置">
                  <AppButton variant="default" onPress={openPriceConfig}>
                    独立分时电价配置
                  </AppButton>
                </FormItem>
              </YStack>
            ) : null}

            <YStack width={fieldWidth} mb={18}>
              <FormItem
                label="补贴电价"
                required
                error={formErrors.localSubsidies}
              >
                <AppInput
                  value={form.localSubsidies}
                  placeholder="请输入补贴电价"
                  keyboardType="decimal-pad"
                  suffix={
                    <Text fontSize={13} color="$gray10">
                      元/kWh
                    </Text>
                  }
                  onChangeText={(text) => setField('localSubsidies', text)}
                />
              </FormItem>
            </YStack>
            <YStack width={fieldWidth} mb={18}>
              <FormItem
                label="是否包含银行转账手续费"
                required
                error={formErrors.billServiceCharge}
              >
                <RadioGroupField
                  options={YES_NO_OPTIONS}
                  value={form.billServiceCharge}
                  orientation="horizontal"
                  onChange={(value) => setField('billServiceCharge', value)}
                />
              </FormItem>
            </YStack>
            <YStack width={fieldWidth} mb={18}>
              <FormItem
                label="是否去除政府性基金及附加费用"
                required
                error={formErrors.hasAdditionalSubsidies}
              >
                <RadioGroupField
                  options={YES_NO_OPTIONS}
                  value={form.hasAdditionalSubsidies}
                  orientation="horizontal"
                  onChange={(value) =>
                    setField('hasAdditionalSubsidies', value)
                  }
                />
              </FormItem>
            </YStack>
            <YStack width={fieldWidth} mb={18}>
              <FormItem
                label="结算方式"
                required
                error={formErrors.settlementType}
              >
                <AppSelect
                  options={SETTLEMENT_TYPE_OPTIONS}
                  value={form.settlementType}
                  placeholder="请选择结算方式"
                  allowClear
                  onChange={(value) => setField('settlementType', value)}
                />
              </FormItem>
            </YStack>
            <YStack width={fieldWidth} mb={18}>
              <FormItem label="账单推送超时自动确认">
                <RadioGroupField
                  options={YES_NO_OPTIONS}
                  value={form.hasStipulation7DayConfirmation}
                  orientation="horizontal"
                  onChange={(value) =>
                    setField('hasStipulation7DayConfirmation', value)
                  }
                />
              </FormItem>
            </YStack>
          </XStack>

          <YStack width="100%" mb={18}>
            <FormItem label="电费缴付说明">
              <AppTextArea
                value={form.paymentStatement}
                placeholder="请输入电费缴付说明"
                numberOfLines={2}
                minH={56}
                onChangeText={(text) => setField('paymentStatement', text)}
              />
            </FormItem>
          </YStack>

          <YStack width="100%" mb={18}>
            <FormItem
              label="结算优惠方式"
              required
              error={formErrors.disCountMethod}
            >
              <RadioGroupField
                options={DISCOUNT_OPTIONS}
                value={form.disCountMethod}
                orientation="horizontal"
                onChange={(value) => setField('disCountMethod', value)}
              />
            </FormItem>
          </YStack>

          {form.disCountMethod === 'Age' ? (
            <YStack
              width="100%"
              mb={20}
              p={12}
              gap={8}
              borderWidth={1}
              borderColor="$borderColor"
              rounded={8}
              bg="$gray1"
            >
              <DataTable
                columns={ageColumns}
                rows={ageRows}
                rowKey={(row) => row.id}
                size="small"
                emptyText="暂无数据"
              />
              <AppButton variant="default" block onPress={addAgeRow}>
                添加一行数据
              </AppButton>
            </YStack>
          ) : null}

          {form.disCountMethod === 'Absorption' ? (
            <YStack
              width="100%"
              mb={20}
              p={12}
              gap={8}
              borderWidth={1}
              borderColor="$borderColor"
              rounded={8}
              bg="$gray1"
            >
              <DataTable
                columns={absorptionColumns}
                rows={absorptionRows}
                rowKey={(row) => row.id}
                size="small"
                emptyText="暂无数据"
              />
              <AppButton variant="default" block onPress={addAbsorptionRow}>
                添加一行数据
              </AppButton>
            </YStack>
          ) : null}
        </YStack>

        <YStack p={12} px={16} gap={2} rounded={8} bg="$gray2">
          <Text fontSize={13} fontWeight="600" color="$color">
            注意
          </Text>
          <Text fontSize={12} lineHeight={22} color="$gray10">
            1、对电站进行计费设置是平台进行电量和电费统计的前提，请及时完成相关计费设置；
          </Text>
          <Text fontSize={12} lineHeight={22} color="$gray10">
            2、当电站计费设置修改后，仅会作用于未来下一周期的数据，对历史数据无影响，
          </Text>
          <Text fontSize={12} lineHeight={22} color="$gray10">
            比如当月修改的计费设置，如果当月已经产生了账单，那么当月的账单不受影响，次月开始使用新设置的计费参数，如当月账单需要使用新的计费方式，则需要将账单删除，重新生成即可
          </Text>
        </YStack>
      </AppModal>

      {/* 独立分时电价配置 */}
      <AppModal
        open={priceConfigOpen}
        onClose={() => setPriceConfigOpen(false)}
        title={`${editingRow?.station ?? ''} 电价配置`}
        width={560}
        footer={
          <XStack gap={8} justify="flex-end">
            <AppButton
              variant="default"
              onPress={() => setPriceConfigOpen(false)}
            >
              取消
            </AppButton>
            <AppButton variant="primary" onPress={savePriceConfig}>
              保存
            </AppButton>
          </XStack>
        }
      >
        <YStack gap={16}>
          <FormItem label="月份" required error={priceConfigErrors.month}>
            <DateField
              mode="month"
              value={priceConfigDraft.month}
              placeholder="请选择月份"
              onChange={(value) =>
                setPriceConfigDraft((prev) => ({ ...prev, month: value }))
              }
            />
          </FormItem>

          <FormItem label="尖峰电价">
            <RadioGroupField
              options={YES_NO_OPTIONS}
              value={priceConfigDraft.whetherToExecute}
              orientation="horizontal"
              onChange={(value) =>
                setPriceConfigDraft((prev) => ({
                  ...prev,
                  whetherToExecute: value,
                }))
              }
            />
          </FormItem>

          <FormItem
            label="政府性基金及附加费用"
            required
            error={priceConfigErrors.additionalFees}
          >
            <AppInput
              value={priceConfigDraft.additionalFees}
              placeholder="请输入政府性基金及附加费用"
              keyboardType="decimal-pad"
              suffix={
                <Text fontSize={13} color="$gray10">
                  元/kWh
                </Text>
              }
              onChangeText={(text) =>
                setPriceConfigDraft((prev) => ({
                  ...prev,
                  additionalFees: text,
                }))
              }
            />
          </FormItem>

          <XStack width="100%" flexWrap="wrap" columnGap={16} rowGap={0}>
            <YStack width={fieldWidth} mb={16}>
              <FormItem label="尖值电价">
                <AppInput
                  value={priceConfigDraft.tipConfig}
                  placeholder="请输入尖值电价"
                  keyboardType="decimal-pad"
                  suffix={
                    <Text fontSize={13} color="$gray10">
                      元/kWh
                    </Text>
                  }
                  onChangeText={(text) =>
                    setPriceConfigDraft((prev) => ({ ...prev, tipConfig: text }))
                  }
                />
              </FormItem>
            </YStack>
            <YStack width={fieldWidth} mb={16}>
              <FormItem label="峰值电价">
                <AppInput
                  value={priceConfigDraft.peakConfig}
                  placeholder="请输入峰值电价"
                  keyboardType="decimal-pad"
                  suffix={
                    <Text fontSize={13} color="$gray10">
                      元/kWh
                    </Text>
                  }
                  onChangeText={(text) =>
                    setPriceConfigDraft((prev) => ({
                      ...prev,
                      peakConfig: text,
                    }))
                  }
                />
              </FormItem>
            </YStack>
            <YStack width={fieldWidth} mb={16}>
              <FormItem label="平值电价">
                <AppInput
                  value={priceConfigDraft.flatConfig}
                  placeholder="请输入平值电价"
                  keyboardType="decimal-pad"
                  suffix={
                    <Text fontSize={13} color="$gray10">
                      元/kWh
                    </Text>
                  }
                  onChangeText={(text) =>
                    setPriceConfigDraft((prev) => ({
                      ...prev,
                      flatConfig: text,
                    }))
                  }
                />
              </FormItem>
            </YStack>
            <YStack width={fieldWidth} mb={16}>
              <FormItem label="谷值电价">
                <AppInput
                  value={priceConfigDraft.valleyConfig}
                  placeholder="请输入谷值电价"
                  keyboardType="decimal-pad"
                  suffix={
                    <Text fontSize={13} color="$gray10">
                      元/kWh
                    </Text>
                  }
                  onChangeText={(text) =>
                    setPriceConfigDraft((prev) => ({
                      ...prev,
                      valleyConfig: text,
                    }))
                  }
                />
              </FormItem>
            </YStack>
          </XStack>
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
          勾选需要在表格中展示的列，操作为固定列。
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

export default function ChargingSettingPage() {
  return (
    <PlatformGate platform="charging" title="营账 · 计费管理">
      <ChargeSettingContent />
    </PlatformGate>
  )
}
