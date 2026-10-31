import { request, requestBody } from '@/lib/api/client'

/**
 * 营账 · 账龄统计数据适配层
 *
 * 真实接口（与 Vue 源站一致）：
 * - GET  /api/aofei-energy-benefits/energyBenefits/aging_statistics/page
 * - GET  /api/aofei-energy-benefits/energyBenefits/aging_statistics/queryById/{id}
 * - POST /api/aofei-energy-benefits/energyBenefits/aging_statistics/update
 * - POST /api/aofei-energy-benefits/energyBenefits/aging_statistics/updateBatch
 * - POST /api/aofei-energy-benefits/energyBenefits/aging_statistics/updateInvoice
 * - POST /api/aofei-energy-benefits/energyBenefits/aging_statistics/updateBatchInvoice
 * - POST /api/aofei-energy-benefits/energyBenefits/aging_statistics/delete
 * - GET  /api/aofei-system-setting/charging/selectAllSettlementOrgan
 * - GET  /api/aofei-energy-benefits/billing/selectSite
 *
 * 接口字段（settlementOrganizationName / powerStationName / statisticsMonth /
 * status / invoiceState / accountsReceivable / accountsPaid / accountsPayment /
 * aging / lastUpdateDatetime / invoiceTime）与页面模型不同，统一在此映射。
 */
const AGING_BASE = '/api/aofei-energy-benefits/energyBenefits/aging_statistics'
const SETTLEMENT_ORGANIZATIONS =
  '/api/aofei-system-setting/charging/selectAllSettlementOrgan'
const SITE_OPTIONS = '/api/aofei-energy-benefits/billing/selectSite'

/** 缴费状态：原站枚举 <-> 页面文案 */
const PAYMENT_STATUS_LABEL: Record<string, string> = {
  PaidUp: '已缴清',
  PartialPayment: '未缴清',
  UnpaidFee: '未缴费',
}

const PAYMENT_STATUS_VALUE: Record<string, string> = {
  已缴清: 'PaidUp',
  未缴清: 'PartialPayment',
  未缴费: 'UnpaidFee',
}

/** 开票状态：原站枚举 <-> 页面文案 */
const INVOICE_STATE_LABEL: Record<string, string> = {
  already: '已开票',
  not_yet: '未开票',
}

const INVOICE_STATE_VALUE: Record<string, string> = {
  已开票: 'already',
  未开票: 'not_yet',
}

export type AgingOption = {
  label: string
  value: string
}

export type AgingQuery = {
  /** 统计月份范围：开始月的 1 号 */
  beginTime?: string
  current?: number
  /** 统计月份范围：结束月的月末 */
  endTime?: string
  pageSize?: number
  powerStationUuid?: string
  settlementOrganizationUuid?: string
  /** PaidUp / PartialPayment / UnpaidFee，空表示全部 */
  status?: string
}

export type AgingRow = {
  /** 账龄天数（原站 aging 形如 “27天”） */
  agingDays: number
  id: string
  invoiceStatus: string
  invoiceTime: string
  lastUpdate: string
  /** 统计月份 YYYY-MM */
  month: string
  organization: string
  paid: string
  paymentStatus: string
  pending: string
  receivable: string
  /** 原站整行，更新时回传，避免丢失后端字段 */
  raw: Record<string, any>
  station: string
  uuid: string
}

export type AgingPageResult = {
  items: AgingRow[]
  total: number
}

export type AgingUpdatePatch = {
  accountsPaid: number
  invoiceState: string
  invoiceTime: null | string
}

export function toNumber(value: unknown): number {
  const num = Number(value)
  return Number.isFinite(num) ? num : 0
}

/** 金额展示：0 显示 0，其余保留两位（与源站表格一致） */
export function formatAmount(value: unknown): string {
  const num = toNumber(value)
  if (num === 0) return '0'
  return (Math.round(num * 100) / 100).toFixed(2)
}

/** “27天” -> 27；“-”/null -> 0 */
export function parseAgingDays(value: unknown): number {
  if (value === null || value === undefined) return 0
  const matched = String(value).match(/\d+/)
  return matched ? Number(matched[0]) : 0
}

/** 接口行 -> 页面行 */
export function mapAgingRow(raw: Record<string, any>): AgingRow {
  const receivable = toNumber(raw?.accountsReceivable)
  const paid = toNumber(raw?.accountsPaid)
  const statisticsMonth = String(raw?.statisticsMonth ?? '')
  return {
    agingDays: parseAgingDays(raw?.aging),
    id: String(raw?.id ?? ''),
    invoiceStatus: String(
      INVOICE_STATE_LABEL[raw?.invoiceState] ?? raw?.invoiceState ?? '未开票'
    ),
    invoiceTime: raw?.invoiceTime
      ? String(raw.invoiceTime).slice(0, 10)
      : '-',
    lastUpdate: String(raw?.lastUpdateDatetime ?? '-'),
    month: statisticsMonth ? statisticsMonth.slice(0, 7) : '',
    organization: String(raw?.settlementOrganizationName ?? '-'),
    paid: formatAmount(paid),
    paymentStatus: String(
      PAYMENT_STATUS_LABEL[raw?.status] ?? raw?.status ?? '未缴费'
    ),
    pending: formatAmount(
      raw?.accountsPayment === null || raw?.accountsPayment === undefined
        ? Math.max(receivable - paid, 0)
        : raw.accountsPayment
    ),
    raw: raw ?? {},
    receivable: formatAmount(receivable),
    station: String(raw?.powerStationName ?? '-'),
    uuid: String(raw?.uuid ?? ''),
  }
}

/** 分页查询账龄（查询条件全部走服务端） */
export async function queryAgingPage(
  params: AgingQuery = {}
): Promise<AgingPageResult> {
  const envelope = await requestBody<Record<string, any>[]>(
    `${AGING_BASE}/page`,
    {
      params: {
        beginTime: params.beginTime,
        current: params.current ?? 1,
        endTime: params.endTime,
        pageSize: params.pageSize ?? 10,
        powerStationUuid: params.powerStationUuid,
        settlementOrganizationUuid: params.settlementOrganizationUuid,
        status: params.status,
      },
    }
  )
  const rows = Array.isArray(envelope.data) ? envelope.data : []
  return {
    items: rows.map(mapAgingRow),
    total: Number(envelope.total ?? rows.length ?? 0),
  }
}

/** 按 ID 查询账龄详情 */
export async function queryAgingDetail(id: string): Promise<AgingRow | null> {
  const data = await request<Record<string, any> | null>(
    `${AGING_BASE}/queryById/${encodeURIComponent(id)}`
  )
  return data ? mapAgingRow(data) : null
}

/** 单条更新：已缴账款 + 开票状态/时间（与源站一致，回传整行） */
export async function updateAging(row: AgingRow, patch: AgingUpdatePatch) {
  const payload: Record<string, any> = { ...row.raw }
  payload.id = row.raw?.id ?? row.id
  payload.accountsPaid = toNumber(patch.accountsPaid)
  payload.invoiceState = patch.invoiceState
  payload.invoiceTime = patch.invoiceTime || null
  // 源站更新时会剔除这两个只读字段
  delete payload.accountsReceivable
  delete payload.powerStationName
  return request<unknown>(`${AGING_BASE}/update`, {
    method: 'POST',
    body: payload,
  })
}

/** 批量更新：逐条回传 id + 已缴账款 + 开票状态/时间 */
export async function batchUpdateAging(
  ids: string[],
  patch: AgingUpdatePatch
) {
  const payload = ids.map((id) => ({
    accountsPaid: toNumber(patch.accountsPaid),
    id,
    invoiceState: patch.invoiceState,
    invoiceTime: patch.invoiceTime || null,
  }))
  return request<unknown>(`${AGING_BASE}/updateBatch`, {
    method: 'POST',
    body: payload,
  })
}

/** 仅更新开票信息（单条） */
export async function updateAgingInvoice(
  id: string,
  patch: { invoiceState: string; invoiceTime?: null | string }
) {
  return request<unknown>(`${AGING_BASE}/updateInvoice`, {
    method: 'POST',
    body: {
      id,
      invoiceState: patch.invoiceState,
      invoiceTime: patch.invoiceTime || null,
    },
  })
}

/** 仅更新开票信息（批量） */
export async function batchUpdateAgingInvoice(
  ids: string[],
  patch: { invoiceState: string; invoiceTime?: null | string }
) {
  return request<unknown>(`${AGING_BASE}/updateBatchInvoice`, {
    method: 'POST',
    body: ids.map((id) => ({
      id,
      invoiceState: patch.invoiceState,
      invoiceTime: patch.invoiceTime || null,
    })),
  })
}

/** 删除账龄记录 */
export async function deleteAging(ids: string[]) {
  return request<unknown>(`${AGING_BASE}/delete`, {
    method: 'POST',
    body: { idList: ids },
  })
}

/** 结算组织下拉（uuid 作为查询条件） */
export async function querySettlementOrganizations(): Promise<AgingOption[]> {
  const data = await request<unknown>(SETTLEMENT_ORGANIZATIONS)
  const rows: any[] = Array.isArray(data) ? data : []
  return rows
    .map((item) => ({
      label: String(item?.name ?? ''),
      value: String(item?.organUuid ?? ''),
    }))
    .filter((option) => option.label !== '' && option.value !== '')
}

/** 电站下拉（uuid 作为查询条件） */
export async function querySiteOptions(): Promise<AgingOption[]> {
  const data = await request<unknown>(SITE_OPTIONS)
  const rows: any[] = Array.isArray(data) ? data : []
  return rows
    .map((item) => ({
      label: String(item?.siteName ?? ''),
      value: String(item?.siteUuid ?? ''),
    }))
    .filter((option) => option.label !== '' && option.value !== '')
}

/** 页面文案 -> 接口枚举（供页面提交时使用） */
export function toInvoiceState(label: string) {
  return INVOICE_STATE_VALUE[label] ?? label
}

export function toPaymentStatus(label: string) {
  return PAYMENT_STATUS_VALUE[label] ?? label
}
