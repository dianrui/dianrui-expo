import { Redirect, useLocalSearchParams, useRouter } from 'expo-router'
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { Platform } from 'react-native'
import { Text, XStack, YStack } from 'tamagui'

import { DataTable, type DataTableColumn } from '@/components/DataTable'
import { TablePager } from '@/components/TablePager'
import { PageShell } from '@/components/PageShell'
import { FilterCard, FilterGrid, FilterRow, TableCard } from '@/components/kit/TableShell'
import { TableToolbar } from '@/components/kit/TableToolbar'
import { AppModal, ConfirmModal } from '@/components/kit/Modal'
import { Descriptions } from '@/components/kit/Descriptions'
import { DateField } from '@/components/kit/DateField'
import { FormItem } from '@/components/kit/FormItem'
import { Tag, type TagVariant } from '@/components/kit/Tag'
import { AppInput } from '@/components/form/Input'
import { AppSelect, type SelectOption } from '@/components/form/Select'
import { AppTextArea } from '@/components/form/TextArea'
import { Checkbox } from '@/components/form/Checkbox'
import { Alert } from '@/components/ui/Alert'
import { AppButton } from '@/components/ui/Button'
import { ApiError, request } from '@/lib/api/client'
import { auditWorkOrder } from '@/lib/api/work-order-detail'
import {
  getOperationManList,
  getResponsiblePersonList,
  type WorkOrderPerson,
} from '@/lib/api/work-order-dispatch'
import {
  getInspectionOrderDetail,
  type InspectionOrderDetail,
} from '@/lib/api/work-order-inspection'
import {
  getWorkOrderPage,
  type WorkOrderRow,
  type WorkOrderType,
} from '@/lib/api/work-orders'

/**
 * 巡检工单 / 组串维护工单列表 —— 对照 aofeine-yz
 * `oam/devops/work-order/index.vue`（同一个页面按路由的工单类型区分）：
 *
 *   页头 → 筛选卡（名称 / 电站 / 巡检类型 / 工作负责人 / 接单人 /
 *   工单状态 / 审核状态）
 *   → 表格卡（工具栏：新建巡检单 + 导出 / 刷新 / 密度 / 列设置）
 *   → 表格（名称 / 电站 / 工单类型 / 巡检类型 / 开始时间 / 完成时间 /
 *     工作负责人 / 接单人 / 工单状态 / 审核状态 / 创建时间 / 创建人 / 操作）
 *   → 分页（10 / 20 / 50）
 *   → 行操作（查看 / 编辑 / 完成 / 转派 / 延期 / 取消 / 导出 / 审核，按源站
 *     `v-if` 条件显隐）与对应弹窗。
 *
 * 路由参数：
 *  - `type=INSPECTION_ORDER`（默认）/ `STRING_UPHOLD_ORDER` 选择列表类型，
 *    与源站按路由区分 `INSPECTION_ORDER` / `STRING_UPHOLD_ORDER` 一致；
 *  - 旧的巡检单详情深链 `?id=..&mode=..` 会重定向到 `inspection-detail`。
 *
 * 列表接口与分页沿用 `@/lib/api/work-orders`；巡检单详情（导出）沿用
 * `@/lib/api/work-order-inspection`；审核走 `@/lib/api/work-order-detail`。
 */

const PAGE_SIZE_OPTIONS = [10, 20, 50]
const DEFAULT_PAGE_SIZE = 10

/** 源站 `typeLabel` */
const TYPE_LABELS: Record<string, string> = {
  ALARM_LOSS_ORDER: '告警消缺单',
  INSPECTION_ORDER: '巡检单',
  STRING_UPHOLD_ORDER: '组串维护单',
}

/** 源站 `stateLabel` / `stateColor`（巡检 / 组串列表用「进行中」） */
const STATE_LABELS: Record<string, string> = {
  Complete: '已完成',
  Processing: '进行中',
  Unstarted: '未开始',
}

const STATE_TAGS: Record<string, TagVariant> = {
  Complete: 'success',
  Processing: 'processing',
  Unstarted: 'default',
}

/** 源站 `auditLabel` / `auditColor` */
const AUDIT_LABELS: Record<string, string> = {
  NOT_PASS: '未通过',
  PASS: '已通过',
  PENDING_AUDIT: '待审核',
}

const AUDIT_TAGS: Record<string, TagVariant> = {
  NOT_PASS: 'error',
  PASS: 'success',
  PENDING_AUDIT: 'warning',
}

/** 后端枚举只有这三个值（PendingAudit 会返回「参数有误」） */
const STATE_OPTIONS: SelectOption[] = Object.entries(STATE_LABELS).map(
  ([value, label]) => ({ label, value })
)
const AUDIT_OPTIONS: SelectOption[] = Object.entries(AUDIT_LABELS).map(
  ([value, label]) => ({ label, value })
)

/** 源站 `work-order-meta.ts` 的巡检类型选项（字典不可用时的兜底） */
const FALLBACK_INSPECTION_TYPES: SelectOption[] = [
  '电站清洗',
  '协查',
  '电站巡检',
  '漏水',
  '功率因数',
  '厂房拆装',
  '数据补采',
  '抄表器',
].map((value) => ({ label: value, value }))

/** 列设置（源站 `OPTIONAL_COLUMNS`，操作列为固定列，不参与设置） */
const OPTIONAL_COLUMNS = [
  { key: 'workOrderName', label: '名称' },
  { key: 'siteName', label: '电站' },
  { key: 'workOrderType', label: '工单类型' },
  { key: 'inspectionType', label: '巡检类型' },
  { key: 'actualProcessingStartTime', label: '开始时间' },
  { key: 'actualProcessingEndTime', label: '完成时间' },
  { key: 'responsiblePerson', label: '工作负责人' },
  { key: 'operationMan', label: '接单人' },
  { key: 'workOrderState', label: '工单状态' },
  { key: 'workOrderAudit', label: '审核状态' },
  { key: 'createdDate', label: '创建时间' },
  { key: 'createPerson', label: '创建人' },
]

/* -------------------------------------------------------------------------- */
/* 源站接口：lib/api 尚未导出的工单动作（与源站路径 / 入参保持一致）           */
/* -------------------------------------------------------------------------- */

const WORK_ORDER_BASE = '/api/aofei-work-order/v2/workOrder'
const DICT_URL = '/api/aofei-system/system/dict'

type DictNode = {
  children?: DictNode[] | null
  code?: number | string | null
  desc?: number | string | null
  id?: number | string | null
  valueList?: DictNode[] | null
}

/** 巡检类型树（字典 order_inspection_item 的一级节点） */
function getInspectionTypeTree() {
  return request<DictNode | null>(`${DICT_URL}/getKeyTreeByLevel`, {
    params: {
      code: 'order_inspection_item',
      level: 2,
      needChildren: true,
      needValue: false,
    },
  })
}

/** 完成工单（源站 `completeWorkOrder`：POST updateWorkOrderState/complete） */
function completeWorkOrder(id: number | string) {
  return request<unknown>(`${WORK_ORDER_BASE}/updateWorkOrderState/complete`, {
    body: { data: String(id) },
    method: 'POST',
  })
}

/** 转派工单（源站 `appointWorkOrder`，入参 id / operationManUuid / userUuid） */
function appointWorkOrder(data: {
  id: string
  operationManUuid?: string
  userUuid?: string
}) {
  return request<unknown>(`${WORK_ORDER_BASE}/appointWorkOrder`, {
    body: data,
    method: 'POST',
  })
}

/** 延期工单（源站 `extendWorkOrder`：POST extension） */
function extendWorkOrder(data: {
  extensionEndTime: string
  extensionRemark: string
  extensionStartTime: string
  id: string
}) {
  return request<unknown>(`${WORK_ORDER_BASE}/extension`, {
    body: data,
    method: 'POST',
  })
}

/** 取消工单（源站 `cancelWorkOrder`：入参是 `{ data: id }`） */
function cancelWorkOrder(id: number | string) {
  return request<unknown>(`${WORK_ORDER_BASE}/deleteWorkOrder`, {
    body: { data: String(id) },
    method: 'POST',
  })
}

/* -------------------------------------------------------------------------- */
/* helpers                                                                    */
/* -------------------------------------------------------------------------- */

function display(value: unknown, fallback = '-') {
  if (value === null || value === undefined || value === '') return fallback
  return String(value)
}

/** 只取日期部分（源站列表同样截取前 10 位） */
function datePart(value?: null | string) {
  const text = display(value, '')
  if (!text) return '-'
  return text.slice(0, 10)
}

function errorText(error: unknown) {
  if (error instanceof ApiError) {
    if (error.code === 401) {
      return '未登录或登录已过期，请重新登录后再查询工单。'
    }
    if (error.code === 500) {
      return `工单服务暂时不可用（500）：${error.message}`
    }
    return error.message
  }
  return error instanceof Error ? error.message : '加载工单失败，请稍后重试'
}

function normalizeType(value: unknown): WorkOrderType {
  const text = Array.isArray(value) ? value[0] : value
  if (text === 'STRING_UPHOLD_ORDER') return 'STRING_UPHOLD_ORDER'
  return 'INSPECTION_ORDER'
}

function normalizeId(value: unknown) {
  const text = Array.isArray(value) ? value[0] : value
  return text === null || text === undefined ? '' : String(text).trim()
}

function toggleKey(list: string[], key: string) {
  return list.includes(key)
    ? list.filter((item) => item !== key)
    : [...list, key]
}

function personLabel(person: WorkOrderPerson) {
  return person.fullName || person.uuid
}

function stateText(row: WorkOrderRow) {
  const code = row.workOrderState ?? ''
  return STATE_LABELS[code] ?? row.workOrderStateDesc ?? (code || '-')
}

function auditText(row: WorkOrderRow) {
  const code = row.workOrderAudit ?? ''
  return AUDIT_LABELS[code] ?? row.workOrderAuditDesc ?? (code || '-')
}

/** 源站按 CSV 转义规则导出当前页数据 */
function downloadCsv(filename: string, lines: string[][]) {
  if (Platform.OS !== 'web') return false
  const csv = lines
    .map((cells) =>
      cells.map((cell) => `"${String(cell).replaceAll('"', '""')}"`).join(',')
    )
    .join('\r\n')
  const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
  return true
}

function safeFilename(name?: null | string) {
  const text = display(name, '巡检单')
  return text.replaceAll(/[\\/:*?"<>|]/g, '-')
}

/* -------------------------------------------------------------------------- */
/* 单元格                                                                     */
/* -------------------------------------------------------------------------- */

function StateTag({ row }: { row: WorkOrderRow }) {
  const code = row.workOrderState ?? ''
  return (
    <Tag variant={STATE_TAGS[code] ?? 'default'}>{stateText(row)}</Tag>
  )
}

function AuditTag({ row }: { row: WorkOrderRow }) {
  const code = row.workOrderAudit ?? ''
  return (
    <Tag variant={AUDIT_TAGS[code] ?? 'default'}>{auditText(row)}</Tag>
  )
}

/* -------------------------------------------------------------------------- */
/* 路由入口：详情深链重定向                                                    */
/* -------------------------------------------------------------------------- */

export default function InspectionWorkOrderRoute() {
  const params = useLocalSearchParams<{
    id?: string
    mode?: string
    type?: string
  }>()
  const detailId = normalizeId(params.id)

  // 旧链接 `inspection?mode=edit&id=..` 改为独立详情页，避免与列表混淆
  if (detailId) {
    return (
      <Redirect
        href={
          {
            pathname: '/oam/work-orders/inspection-detail',
            params: {
              id: detailId,
              ...(params.mode
                ? {
                    mode: Array.isArray(params.mode)
                      ? params.mode[0]
                      : params.mode,
                  }
                : {}),
            },
          } as any
        }
      />
    )
  }

  return <InspectionWorkOrderList type={normalizeType(params.type)} />
}

/* -------------------------------------------------------------------------- */
/* 列表                                                                       */
/* -------------------------------------------------------------------------- */

type Filters = {
  inspectionType: string
  operationMan: string
  responsiblePerson: string
  siteName: string
  workOrderAudit: string
  workOrderName: string
  workOrderState: string
}

const EMPTY_FILTERS: Filters = {
  inspectionType: '',
  operationMan: '',
  responsiblePerson: '',
  siteName: '',
  workOrderAudit: '',
  workOrderName: '',
  workOrderState: '',
}

type ActionNotice = { text: string; tone: 'error' | 'success' }

function InspectionWorkOrderList({ type }: { type: WorkOrderType }) {
  const router = useRouter()
  const activeType = type
  const isInspection = activeType === 'INSPECTION_ORDER'

  const [filters, setFilters] = useState<Filters>(EMPTY_FILTERS)
  const [rows, setRows] = useState<WorkOrderRow[]>([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<null | string>(null)
  const [notice, setNotice] = useState<ActionNotice | null>(null)
  const [tableSize, setTableSize] = useState<'middle' | 'small'>('middle')
  const [visibleKeys, setVisibleKeys] = useState<string[]>(
    OPTIONAL_COLUMNS.map((column) => column.key)
  )
  const [inspectionTypeOptions, setInspectionTypeOptions] = useState<
    SelectOption[]
  >(FALLBACK_INSPECTION_TYPES)

  // 列设置
  const [columnOpen, setColumnOpen] = useState(false)
  const [draftKeys, setDraftKeys] = useState<string[]>([])

  // 完成 / 取消
  const [completeTarget, setCompleteTarget] = useState<null | WorkOrderRow>(null)
  const [completeBusy, setCompleteBusy] = useState(false)
  const [cancelTarget, setCancelTarget] = useState<null | WorkOrderRow>(null)
  const [cancelBusy, setCancelBusy] = useState(false)

  // 转派
  const [transferRow, setTransferRow] = useState<null | WorkOrderRow>(null)
  const [transferBusy, setTransferBusy] = useState(false)
  const [transferError, setTransferError] = useState<null | string>(null)
  const [transferForm, setTransferForm] = useState({
    operationManUuid: '',
    responsiblePersonUuid: '',
  })
  const [personOptions, setPersonOptions] = useState<{
    operationMan: SelectOption[]
    responsible: SelectOption[]
  }>({ operationMan: [], responsible: [] })

  // 延期
  const [extendRow, setExtendRow] = useState<null | WorkOrderRow>(null)
  const [extendBusy, setExtendBusy] = useState(false)
  const [extendError, setExtendError] = useState<null | string>(null)
  const [extendForm, setExtendForm] = useState({
    end: '',
    remark: '',
    start: '',
  })

  // 审核
  const [auditRow, setAuditRow] = useState<null | WorkOrderRow>(null)
  const [auditBusy, setAuditBusy] = useState(false)
  const [auditError, setAuditError] = useState<null | string>(null)
  const [auditRemark, setAuditRemark] = useState('')

  // 导出
  const [exportRow, setExportRow] = useState<null | WorkOrderRow>(null)
  const [exportDetail, setExportDetail] =
    useState<InspectionOrderDetail | null>(null)
  const [exportBusy, setExportBusy] = useState(false)
  const [exportLoading, setExportLoading] = useState(false)
  const [exportError, setExportError] = useState<null | string>(null)

  const requestSeq = useRef(0)
  const personsLoaded = useRef(false)

  const load = useCallback(
    async (
      nextType: WorkOrderType,
      nextPage: number,
      nextSize: number,
      nextFilters: Filters
    , options?: { append?: boolean }) => {
      const seq = requestSeq.current + 1
      requestSeq.current = seq
      setLoading(true)
      setError(null)
      try {
        const body = await getWorkOrderPage({
          current: nextPage,
          pageSize: nextSize,
          inspectionType:
            nextType === 'INSPECTION_ORDER'
              ? nextFilters.inspectionType || undefined
              : undefined,
          operationMan: nextFilters.operationMan.trim() || undefined,
          responsiblePerson:
            nextFilters.responsiblePerson.trim() || undefined,
          siteName: nextFilters.siteName.trim() || undefined,
          workOrderAudit: nextFilters.workOrderAudit || undefined,
          workOrderName: nextFilters.workOrderName.trim() || undefined,
          workOrderState: nextFilters.workOrderState || undefined,
          workOrderType: nextType,
        })
        // 快速切换类型 / 翻页时丢弃过期响应
        if (seq !== requestSeq.current) return
        const pagedList = Array.isArray(body.data) ? body.data : []
        if (options?.append) setRows((prev) => [...prev, ...pagedList])
        else setRows(pagedList)
        setTotal(typeof body.total === 'number' ? body.total : 0)
        setPage(nextPage)
        setPageSize(nextSize)
      } catch (err) {
        if (seq !== requestSeq.current) return
        setRows([])
        setTotal(0)
        setPage(1)
        setError(errorText(err))
      } finally {
        if (seq === requestSeq.current) setLoading(false)
      }
    },
    []
  )

  // 工单类型由路由决定：切换类型时清空筛选并从第一页查询（源站切路由行为）
  useEffect(() => {
    setFilters(EMPTY_FILTERS)
    setNotice(null)
    void load(activeType, 1, DEFAULT_PAGE_SIZE, EMPTY_FILTERS)
  }, [activeType, load])

  // 巡检类型字典（失败时沿用源站内置选项）
  useEffect(() => {
    let cancelled = false
    void (async () => {
      try {
        const dict = await getInspectionTypeTree()
        if (cancelled) return
        const list = (dict?.children ?? [])
          .map((item) => ({
            label: String(item.desc ?? ''),
            value: String(item.code ?? ''),
          }))
          .filter((item) => item.label !== '' && item.value !== '')
        if (list.length > 0) setInspectionTypeOptions(list)
      } catch {
        // 字典不可用时沿用内置选项
      }
    })()
    return () => {
      cancelled = true
    }
  }, [])

  const pages = Math.max(1, Math.ceil(total / pageSize))

  const updateFilter = useCallback((key: keyof Filters, value: string) => {
    setFilters((prev) => ({ ...prev, [key]: value }))
  }, [])

  const handleQuery = () => {
    setNotice(null)
    void load(activeType, 1, pageSize, filters)
  }

  const handleReset = () => {
    setFilters(EMPTY_FILTERS)
    setNotice(null)
    void load(activeType, 1, pageSize, EMPTY_FILTERS)
  }

  const refresh = () => {
    setNotice({ text: '刷新成功', tone: 'success' })
    void load(activeType, page, pageSize, filters)
  }

  const reloadCurrent = () => load(activeType, page, pageSize, filters)

  const toggleDensity = () =>
    setTableSize((prev) => (prev === 'small' ? 'middle' : 'small'))

  const openColumnSetting = () => {
    setDraftKeys([...visibleKeys])
    setColumnOpen(true)
  }

  const applyColumnSetting = () => {
    if (draftKeys.length === 0) {
      setNotice({ text: '请至少保留一列表格数据', tone: 'error' })
      return
    }
    setVisibleKeys(
      OPTIONAL_COLUMNS.map((column) => column.key).filter((key) =>
        draftKeys.includes(key)
      )
    )
    setColumnOpen(false)
    setNotice({ text: '列设置已更新', tone: 'success' })
  }

  /** 源站 `exportCsv`：按 OPTIONAL_COLUMNS 导出当前页数据 */
  const exportCsv = () => {
    if (rows.length === 0) {
      setNotice({ text: '暂无可导出的数据', tone: 'error' })
      return
    }
    const header = OPTIONAL_COLUMNS.map((column) => column.label)
    const body = rows.map((row) => [
      row.workOrderName ?? '',
      row.siteName ?? '',
      TYPE_LABELS[row.workOrderType ?? ''] ?? row.workOrderType ?? '',
      row.inspectionType ?? '',
      row.actualProcessingStartTime ?? '',
      row.actualProcessingEndTime ?? '',
      row.responsiblePerson ?? '',
      row.operationMan ?? '',
      STATE_LABELS[row.workOrderState ?? ''] ?? row.workOrderState ?? '',
      AUDIT_LABELS[row.workOrderAudit ?? ''] ?? row.workOrderAudit ?? '',
      row.createdDate ?? '',
      row.createPerson ?? '',
    ])
    const ok = downloadCsv(
      `${TYPE_LABELS[activeType] || '工单'}-${new Date().toISOString().slice(0, 10)}.csv`,
      [header, ...body]
    )
    setNotice(
      ok
        ? { text: `已导出 ${rows.length} 条数据`, tone: 'success' }
        : { text: '当前平台不支持导出，请在 Web 端使用', tone: 'error' }
    )
  }

  /* ---------------------------------------------------------------- 完成 */

  const handleComplete = async () => {
    if (!completeTarget) return
    setCompleteBusy(true)
    try {
      await completeWorkOrder(completeTarget.id)
      setCompleteTarget(null)
      setNotice({ text: '工单已完成', tone: 'success' })
      await reloadCurrent()
    } catch (err) {
      setNotice({ text: `完成失败：${errorText(err)}`, tone: 'error' })
      setCompleteTarget(null)
    } finally {
      setCompleteBusy(false)
    }
  }

  /* ---------------------------------------------------------------- 取消 */

  const handleCancel = async () => {
    if (!cancelTarget) return
    setCancelBusy(true)
    try {
      await cancelWorkOrder(cancelTarget.id)
      setCancelTarget(null)
      setNotice({ text: '工单已取消', tone: 'success' })
      await reloadCurrent()
    } catch (err) {
      setNotice({ text: `取消失败：${errorText(err)}`, tone: 'error' })
      setCancelTarget(null)
    } finally {
      setCancelBusy(false)
    }
  }

  /* ---------------------------------------------------------------- 转派 */

  const fallbackPersonOptions = (): SelectOption[] => {
    const names = new Set<string>()
    for (const row of rows) {
      if (row.responsiblePerson) names.add(row.responsiblePerson)
      if (row.operationMan) names.add(row.operationMan)
    }
    return [...names].map((name) => ({ label: name, value: name }))
  }

  const ensureOption = (options: SelectOption[], name?: null | string) => {
    if (name && !options.some((option) => option.label === name)) {
      options.push({ label: name, value: name })
    }
  }

  const openTransfer = async (row: WorkOrderRow) => {
    setTransferError(null)
    setTransferRow(row)
    setTransferForm({ operationManUuid: '', responsiblePersonUuid: '' })

    // 人员接口只取一次；之后复用首次结果，避免每次打开都退化到列表姓名
    let responsible: SelectOption[] = [...personOptions.responsible]
    let operationMan: SelectOption[] = [...personOptions.operationMan]
    if (!personsLoaded.current) {
      try {
        const [responsibleList, operationManList] = await Promise.all([
          getResponsiblePersonList(),
          getOperationManList(),
        ])
        responsible = (responsibleList ?? []).map((person) => ({
          label: personLabel(person),
          value: person.uuid,
        }))
        operationMan = (operationManList ?? []).map((person) => ({
          label: personLabel(person),
          value: person.uuid,
        }))
      } catch {
        // 人员接口不可用时退化为使用列表中的已有人员
      }
      personsLoaded.current = true
    }
    if (responsible.length === 0) responsible = fallbackPersonOptions()
    if (operationMan.length === 0) operationMan = fallbackPersonOptions()
    ensureOption(responsible, row.responsiblePerson)
    ensureOption(operationMan, row.operationMan)
    setPersonOptions({ operationMan, responsible })
    setTransferForm({
      operationManUuid:
        operationMan.find((option) => option.label === row.operationMan)
          ?.value ?? '',
      responsiblePersonUuid:
        responsible.find((option) => option.label === row.responsiblePerson)
          ?.value ?? '',
    })
  }

  const submitTransfer = async () => {
    if (!transferRow) return
    if (!transferForm.responsiblePersonUuid) {
      setTransferError('请选择工作负责人')
      return
    }
    if (transferRow.operationMan && !transferForm.operationManUuid) {
      setTransferError('请选择接单人')
      return
    }
    setTransferBusy(true)
    setTransferError(null)
    try {
      await appointWorkOrder({
        id: String(transferRow.id),
        operationManUuid: transferForm.operationManUuid || undefined,
        userUuid: transferForm.responsiblePersonUuid,
      })
      setTransferRow(null)
      setNotice({ text: '转派成功', tone: 'success' })
      await reloadCurrent()
    } catch (err) {
      setTransferError(errorText(err))
    } finally {
      setTransferBusy(false)
    }
  }

  /* ---------------------------------------------------------------- 延期 */

  const openExtend = (row: WorkOrderRow) => {
    setExtendError(null)
    setExtendRow(row)
    setExtendForm({ end: '', remark: '', start: '' })
  }

  const submitExtend = async () => {
    if (!extendRow) return
    const start = extendForm.start.trim()
    const end = extendForm.end.trim()
    if (!start || !end) {
      setExtendError('请选择延期时间')
      return
    }
    if (start >= end) {
      setExtendError('开始时间不能等于或晚于结束时间')
      return
    }
    if (!extendForm.remark.trim()) {
      setExtendError('请输入延期原因')
      return
    }
    setExtendBusy(true)
    setExtendError(null)
    try {
      await extendWorkOrder({
        extensionEndTime: `${end} 00:00:00`,
        extensionRemark: extendForm.remark.trim(),
        extensionStartTime: `${start} 00:00:00`,
        id: String(extendRow.id),
      })
      setExtendRow(null)
      setNotice({ text: '延期成功', tone: 'success' })
      await reloadCurrent()
    } catch (err) {
      setExtendError(errorText(err))
    } finally {
      setExtendBusy(false)
    }
  }

  /* ---------------------------------------------------------------- 审核 */

  const openAudit = (row: WorkOrderRow) => {
    setAuditError(null)
    setAuditRemark('')
    setAuditRow(row)
  }

  const submitAudit = async (audit: 'NOT_PASS' | 'PASS') => {
    if (!auditRow) return
    if (audit === 'NOT_PASS' && !auditRemark.trim()) {
      setAuditError('请填写审核备注')
      return
    }
    setAuditBusy(true)
    setAuditError(null)
    try {
      await auditWorkOrder({
        audit,
        auditRemark: auditRemark.trim(),
        id: auditRow.id,
        type: 'INSPECTION_ORDER',
      })
      setAuditRow(null)
      setNotice({ text: '审核完成', tone: 'success' })
      await reloadCurrent()
    } catch (err) {
      setAuditError(errorText(err))
    } finally {
      setAuditBusy(false)
    }
  }

  /* ---------------------------------------------------------------- 导出 */

  const openExport = async (row: WorkOrderRow) => {
    setExportRow(row)
    setExportDetail(null)
    setExportError(null)
    setExportLoading(true)
    try {
      const detail = await getInspectionOrderDetail(String(row.id))
      setExportDetail(detail)
    } catch (err) {
      setExportError(`加载巡检单失败：${errorText(err)}`)
    } finally {
      setExportLoading(false)
    }
  }

  const confirmExport = () => {
    const row = exportDetail ?? exportRow
    if (!row) return
    if (Platform.OS !== 'web') {
      setExportError('当前平台不支持导出，请在 Web 端使用')
      return
    }
    setExportBusy(true)
    const lines: string[][] = [
      ['工单名称', row.workOrderName ?? ''],
      ['电站', row.siteName ?? ''],
      ['巡检类型', row.inspectionType ?? ''],
      ['工作负责人', row.responsiblePerson ?? ''],
      ['业主名', row.contactOwner ?? ''],
      ['业主电话', row.contactPhone ?? ''],
      ['派单时间', row.appointTime || row.createdDate || ''],
      ['完成时间', row.actualProcessingEndTime || ''],
      ['摘要', row.remarkPrompt || row.description || ''],
      ['备注', row.remark ?? ''],
      [],
      ['序号', '巡检项目', '检查范围', '备注', '检查结果', '附件'],
      ...(exportDetail?.itemList ?? []).map((item, index) => [
        String(index + 1),
        item.checkType ?? '',
        item.checkItem ?? '',
        item.remark ?? '',
        item.checkResult ?? '',
        (item.showUrlList ?? []).join(' '),
      ]),
    ]
    const ok = downloadCsv(`${safeFilename(row.workOrderName)}.csv`, lines)
    setExportBusy(false)
    if (ok) {
      setExportRow(null)
      setExportDetail(null)
      setNotice({ text: '导出成功', tone: 'success' })
    } else {
      setExportError('当前平台不支持导出，请在 Web 端使用')
    }
  }

  /* ---------------------------------------------------------------- 列 */

  const optionalColumns = isInspection
    ? OPTIONAL_COLUMNS
    : OPTIONAL_COLUMNS.filter((column) => column.key !== 'inspectionType')

  const operationWidth = activeType === 'STRING_UPHOLD_ORDER' ? 240 : 280

  const allColumns: DataTableColumn<WorkOrderRow>[] = [
    {
      key: 'workOrderName',
      title: '名称',
      width: 220,
      render: (row) => (
        <Text fontSize={14} color="$color" numberOfLines={1}>
          {display(row.workOrderName)}
        </Text>
      ),
    },
    {
      key: 'siteName',
      title: '电站',
      width: 200,
      render: (row) => (
        <Text fontSize={14} color="$color" numberOfLines={1}>
          {display(row.siteName)}
        </Text>
      ),
    },
    {
      key: 'workOrderType',
      title: '工单类型',
      width: 120,
      render: (row) => (
        <Text fontSize={14} color="$color" numberOfLines={1}>
          {TYPE_LABELS[row.workOrderType ?? ''] ?? display(row.workOrderType)}
        </Text>
      ),
    },
    ...(isInspection
      ? [
          {
            key: 'inspectionType',
            title: '巡检类型',
            width: 110,
            render: (row: WorkOrderRow) => (
              <Text fontSize={14} color="$color" numberOfLines={1}>
                {display(row.inspectionType)}
              </Text>
            ),
          } satisfies DataTableColumn<WorkOrderRow>,
        ]
      : []),
    {
      key: 'actualProcessingStartTime',
      title: '开始时间',
      width: 120,
      render: (row) => (
        <Text fontSize={14} color="$gray11" numberOfLines={1}>
          {datePart(row.actualProcessingStartTime)}
        </Text>
      ),
    },
    {
      key: 'actualProcessingEndTime',
      title: '完成时间',
      width: 120,
      render: (row) => (
        <Text fontSize={14} color="$gray11" numberOfLines={1}>
          {datePart(row.actualProcessingEndTime)}
        </Text>
      ),
    },
    {
      key: 'responsiblePerson',
      title: '工作负责人',
      width: 120,
      render: (row) => (
        <Text fontSize={14} color="$color" numberOfLines={1}>
          {display(row.responsiblePerson)}
        </Text>
      ),
    },
    {
      key: 'operationMan',
      title: '接单人',
      width: 100,
      render: (row) => (
        <Text fontSize={14} color="$color" numberOfLines={1}>
          {display(row.operationMan)}
        </Text>
      ),
    },
    {
      key: 'workOrderState',
      title: '工单状态',
      width: 110,
      render: (row) => <StateTag row={row} />,
    },
    {
      key: 'workOrderAudit',
      title: '审核状态',
      width: 100,
      render: (row) => <AuditTag row={row} />,
    },
    {
      key: 'createdDate',
      title: '创建时间',
      width: 120,
      render: (row) => (
        <Text fontSize={14} color="$gray11" numberOfLines={1}>
          {datePart(row.createdDate)}
        </Text>
      ),
    },
    {
      key: 'createPerson',
      title: '创建人',
      width: 100,
      render: (row) => (
        <Text fontSize={14} color="$color" numberOfLines={1}>
          {display(row.createPerson)}
        </Text>
      ),
    },
    {
      fixed: 'right',
      key: '__operation',
      title: '操作',
      width: operationWidth,
      render: (row) => {
        const state = row.workOrderState ?? ''
        const rowType = (row.workOrderType ?? activeType) as WorkOrderType
        const completed = state === 'Complete'
        const actions: ReactNode[] = []

        actions.push(
          <AppButton
            key="view"
            size="xs"
            variant="link"
            onPress={() => {
              if (rowType === 'INSPECTION_ORDER') {
                router.push(
                  {
                    pathname: '/oam/work-orders/inspection-detail',
                    params: { id: String(row.id), mode: 'view' },
                  } as any
                )
                return
              }
              // 源站 handleView：组串维护单跳 `stringDetail` → string-order.vue
              router.push(
                {
                  pathname: '/oam/work-orders/string-order',
                  params: { id: String(row.id), mode: 'detail' },
                } as any
              )
            }}
          >
            查看
          </AppButton>
        )

        if (!completed) {
          actions.push(
            <AppButton
              key="edit"
              size="xs"
              variant="link"
              onPress={() => {
                if (rowType === 'INSPECTION_ORDER') {
                  router.push(
                    {
                      pathname: '/oam/work-orders/inspection-detail',
                      params: { id: String(row.id), mode: 'edit' },
                    } as any
                  )
                  return
                }
                router.push(
                  {
                    pathname: '/oam/work-orders/string-order',
                    params: { id: String(row.id), mode: 'edit' },
                  } as any
                )
              }}
            >
              编辑
            </AppButton>
          )
        }

        // 源站：完成仅对组串维护单（且处理中）开放
        if (state === 'Processing' && !isInspection) {
          actions.push(
            <AppButton
              key="complete"
              size="xs"
              variant="link"
              onPress={() => setCompleteTarget(row)}
            >
              完成
            </AppButton>
          )
        }

        if (!completed) {
          actions.push(
            <AppButton
              key="transfer"
              size="xs"
              variant="link"
              onPress={() => void openTransfer(row)}
            >
              转派
            </AppButton>
          )
          actions.push(
            <AppButton
              key="extend"
              size="xs"
              variant="link"
              onPress={() => openExtend(row)}
            >
              延期
            </AppButton>
          )
        }

        // 源站：取消 / 导出 / 审核 仅巡检单（组串维护单不提供）
        if (isInspection && !completed) {
          actions.push(
            <AppButton
              key="cancel"
              size="xs"
              variant="link"
              danger
              onPress={() => setCancelTarget(row)}
            >
              取消
            </AppButton>
          )
        }
        if (isInspection) {
          actions.push(
            <AppButton
              key="export"
              size="xs"
              variant="link"
              onPress={() => void openExport(row)}
            >
              导出
            </AppButton>
          )
          if (row.workOrderAudit === 'PENDING_AUDIT') {
            actions.push(
              <AppButton
                key="audit"
                size="xs"
                variant="link"
                onPress={() => openAudit(row)}
              >
                审核
              </AppButton>
            )
          }
        }

        return (
          <XStack gap={8} items="center" justify="flex-end" flexWrap="wrap">
            {actions}
          </XStack>
        )
      },
    },
  ]

  const columns = allColumns.filter(
    (column) =>
      column.key === '__operation' || visibleKeys.includes(column.key)
  )

  const pageTitle =
    activeType === 'INSPECTION_ORDER' ? '巡检工单' : '组串维护工单'

  return (
    <PageShell title={pageTitle}>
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
          <FilterRow label="名称">
            <AppInput
              value={filters.workOrderName}
              onChangeText={(value) => updateFilter('workOrderName', value)}
              placeholder="请输入"
              allowClear
              onSubmitEditing={handleQuery}
            />
          </FilterRow>
          <FilterRow label="电站">
            <AppInput
              value={filters.siteName}
              onChangeText={(value) => updateFilter('siteName', value)}
              placeholder="请输入"
              allowClear
              onSubmitEditing={handleQuery}
            />
          </FilterRow>
          {isInspection ? (
            <FilterRow label="巡检类型">
              <AppSelect
                options={inspectionTypeOptions}
                value={filters.inspectionType}
                placeholder="请选择"
                allowClear
                onChange={(value) => updateFilter('inspectionType', value)}
              />
            </FilterRow>
          ) : null}
          <FilterRow label="工作负责人">
            <AppInput
              value={filters.responsiblePerson}
              onChangeText={(value) => updateFilter('responsiblePerson', value)}
              placeholder="请输入"
              allowClear
              onSubmitEditing={handleQuery}
            />
          </FilterRow>
          <FilterRow label="接单人">
            <AppInput
              value={filters.operationMan}
              onChangeText={(value) => updateFilter('operationMan', value)}
              placeholder="请输入"
              allowClear
              onSubmitEditing={handleQuery}
            />
          </FilterRow>
          <FilterRow label="工单状态">
            <AppSelect
              options={STATE_OPTIONS}
              value={filters.workOrderState}
              placeholder="请选择"
              allowClear
              onChange={(value) => updateFilter('workOrderState', value)}
            />
          </FilterRow>
          <FilterRow label="审核状态">
            <AppSelect
              options={AUDIT_OPTIONS}
              value={filters.workOrderAudit}
              placeholder="请选择"
              allowClear
              onChange={(value) => updateFilter('workOrderAudit', value)}
            />
          </FilterRow>
        </FilterGrid>
      </FilterCard>

      <TableCard
        toolbar={
          <TableToolbar
            size={tableSize}
            onExport={exportCsv}
            onRefresh={refresh}
            onToggleDensity={toggleDensity}
            onColumnSetting={openColumnSetting}
          >
            {isInspection ? (
              <AppButton
                variant="primary"
                onPress={() =>
                  router.push(
                    {
                      pathname: '/oam/work-orders/edit',
                      params: { mode: 'create', type: 'INSPECTION_ORDER' },
                    } as any
                  )
                }
              >
                新建巡检单
              </AppButton>
            ) : null}
          </TableToolbar>
        }
      >
        {notice ? (
          <Text
            fontSize={12}
            color={notice.tone === 'error' ? '$red10' : '$green10'}
            mb={8}
          >
            {notice.text}
          </Text>
        ) : null}
        {error ? (
          <YStack mb={12}>
            <Alert variant="error" title="加载失败" message={error} />
          </YStack>
        ) : null}

        <DataTable
          columns={columns}
          rows={rows}
          size={tableSize}
          loading={loading}
          emptyText="暂无数据"
          rowKey={(row) => String(row.id)}
        />

        <TablePager
          page={page}
          pageSize={pageSize}
          pages={pages}
          total={total}
          loading={loading}
          pageSizeOptions={PAGE_SIZE_OPTIONS}
          loadedCount={rows.length}
          onLoadMore={() => void load(activeType, page + 1, pageSize, filters, { append: true })}
          onPageChange={(next) => void load(activeType, next, pageSize, filters)}
          onPageSizeChange={(size) => void load(activeType, 1, size, filters)}
        />
      </TableCard>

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
              onPress={() =>
                setDraftKeys(optionalColumns.map((column) => column.key))
              }
            >
              恢复默认
            </AppButton>
            <XStack gap={8}>
              <AppButton variant="default" onPress={() => setColumnOpen(false)}>
                取消
              </AppButton>
              <AppButton variant="primary" onPress={applyColumnSetting}>
                确定
              </AppButton>
            </XStack>
          </XStack>
        }
      >
        <YStack gap={12}>
          <Text fontSize={14} color="$gray10">
            勾选需要在表格中展示的列，操作列为固定列。
          </Text>
          {optionalColumns.map((item) => (
            <Checkbox
              key={item.key}
              label={item.label}
              checked={draftKeys.includes(item.key)}
              onChange={() =>
                setDraftKeys((prev) => toggleKey(prev, item.key))
              }
            />
          ))}
        </YStack>
      </AppModal>

      {/* 完成确认 */}
      <ConfirmModal
        open={completeTarget !== null}
        title="提示"
        message={`请确认是否完成工单「${completeTarget?.workOrderName ?? ''}」？完成后工单状态将变为已完成。`}
        confirmText="确定"
        cancelText="取消"
        onConfirm={() => void handleComplete()}
        onCancel={() => {
          if (!completeBusy) setCompleteTarget(null)
        }}
      />

      {/* 取消确认 */}
      <ConfirmModal
        open={cancelTarget !== null}
        title="提示"
        message={`请确认是否取消！${cancelTarget ? `\n${cancelTarget.workOrderName}（${cancelTarget.siteName || '-'}）` : ''}`}
        confirmText="确认"
        cancelText="取消"
        danger
        onConfirm={() => void handleCancel()}
        onCancel={() => {
          if (!cancelBusy) setCancelTarget(null)
        }}
      />

      {/* 转派工单 */}
      <AppModal
        open={transferRow !== null}
        onClose={() => {
          if (!transferBusy) setTransferRow(null)
        }}
        title="转派工单"
        width={620}
        footer={
          <>
            <AppButton
              variant="default"
              onPress={() => setTransferRow(null)}
              disabled={transferBusy}
            >
              取消
            </AppButton>
            <AppButton
              variant="primary"
              loading={transferBusy}
              onPress={() => void submitTransfer()}
            >
              确定
            </AppButton>
          </>
        }
      >
        <FormItem label="工作负责人" required>
          <AppSelect
            options={personOptions.responsible}
            value={transferForm.responsiblePersonUuid}
            placeholder="请选择工作负责人"
            allowClear
            onChange={(value) =>
              setTransferForm((prev) => ({
                ...prev,
                responsiblePersonUuid: value,
              }))
            }
          />
        </FormItem>
        <FormItem label="接单人">
          <AppSelect
            options={personOptions.operationMan}
            value={transferForm.operationManUuid}
            placeholder="请选择接单人"
            allowClear
            onChange={(value) =>
              setTransferForm((prev) => ({ ...prev, operationManUuid: value }))
            }
          />
        </FormItem>
        {transferError ? (
          <Text fontSize={12} color="$red10">
            {transferError}
          </Text>
        ) : null}
      </AppModal>

      {/* 延期 */}
      <AppModal
        open={extendRow !== null}
        onClose={() => {
          if (!extendBusy) setExtendRow(null)
        }}
        title="延期"
        width={620}
        footer={
          <>
            <AppButton
              variant="default"
              onPress={() => setExtendRow(null)}
              disabled={extendBusy}
            >
              取消
            </AppButton>
            <AppButton
              variant="primary"
              loading={extendBusy}
              onPress={() => void submitExtend()}
            >
              确定
            </AppButton>
          </>
        }
      >
        <FormItem label="延期时间" required>
          <XStack gap={8} items="center" width="100%">
            <YStack flex={1} minW={0}>
              <DateField
                value={extendForm.start}
                onChange={(value) =>
                  setExtendForm((prev) => ({ ...prev, start: value }))
                }
                mode="date"
                placeholder="开始日期"
              />
            </YStack>
            <Text fontSize={14} color="$gray10">
              至
            </Text>
            <YStack flex={1} minW={0}>
              <DateField
                value={extendForm.end}
                onChange={(value) =>
                  setExtendForm((prev) => ({ ...prev, end: value }))
                }
                mode="date"
                placeholder="结束日期"
              />
            </YStack>
          </XStack>
        </FormItem>
        <FormItem label="延期原因" required>
          <AppTextArea
            value={extendForm.remark}
            onChangeText={(text) =>
              setExtendForm((prev) => ({ ...prev, remark: text.slice(0, 200) }))
            }
            placeholder="请输入延期原因"
            numberOfLines={3}
          />
        </FormItem>
        {extendError ? (
          <Text fontSize={12} color="$red10">
            {extendError}
          </Text>
        ) : null}
      </AppModal>

      {/* 审核 */}
      <AppModal
        open={auditRow !== null}
        onClose={() => {
          if (!auditBusy) setAuditRow(null)
        }}
        title="审核工单"
        width={640}
        footer={
          <>
            <AppButton
              variant="danger"
              loading={auditBusy}
              onPress={() => void submitAudit('NOT_PASS')}
            >
              驳回
            </AppButton>
            <AppButton
              variant="primary"
              loading={auditBusy}
              onPress={() => void submitAudit('PASS')}
            >
              审核通过
            </AppButton>
          </>
        }
      >
        {auditRow ? (
          <Descriptions
            bordered
            size="sm"
            columns={2}
            items={[
              { label: '名称', value: display(auditRow.workOrderName) },
              { label: '电站', value: display(auditRow.siteName) },
              {
                label: '工作负责人',
                value: display(auditRow.responsiblePerson),
              },
              { label: '当前状态', value: stateText(auditRow) },
              {
                label: '工单说明',
                span: 2,
                value: display(auditRow.description),
              },
            ]}
          />
        ) : null}
        <FormItem label="审核备注" hint="不通过时必填">
          <AppTextArea
            value={auditRemark}
            onChangeText={(text) => setAuditRemark(text.slice(0, 200))}
            placeholder="请输入审核备注"
            numberOfLines={3}
          />
        </FormItem>
        {auditError ? (
          <Text fontSize={12} color="$red10">
            {auditError}
          </Text>
        ) : null}
      </AppModal>

      {/* 导出 */}
      <AppModal
        open={exportRow !== null}
        onClose={() => {
          if (!exportBusy) {
            setExportRow(null)
            setExportDetail(null)
          }
        }}
        title="导出"
        width={560}
        footer={
          <>
            <AppButton
              variant="default"
              onPress={() => {
                setExportRow(null)
                setExportDetail(null)
              }}
              disabled={exportBusy}
            >
              取消
            </AppButton>
            <AppButton
              variant="primary"
              loading={exportBusy}
              disabled={exportLoading}
              onPress={confirmExport}
            >
              确认导出
            </AppButton>
          </>
        }
      >
        <Text fontSize={14} color="$color">
          确认导出该巡检单吗？
        </Text>
        <Descriptions
          bordered
          size="sm"
          columns={1}
          items={[
            {
              label: '工单名称',
              value: display(exportDetail?.workOrderName ?? exportRow?.workOrderName),
            },
            {
              label: '电站',
              value: display(exportDetail?.siteName ?? exportRow?.siteName),
            },
            {
              label: '巡检类型',
              value: display(
                exportDetail?.inspectionType ?? exportRow?.inspectionType
              ),
            },
          ]}
        />
        {exportLoading ? (
          <Text fontSize={12} color="$gray10">
            加载中…
          </Text>
        ) : null}
        {exportError ? (
          <Text fontSize={12} color="$red10">
            {exportError}
          </Text>
        ) : null}
      </AppModal>
    </PageShell>
  )
}
