import { downloadFile, request, requestBody } from '@/lib/api/client'

/** 账单接口根路径（列表 / 生成 / PDF / 提醒 / 重签 / 删除共用） */
const BILLING_API = '/api/aofei-energy-benefits/billing'

export type BillRow = {
  actualCharge?: number
  billStatus: string
  billingName: string
  /** 客户确认时间：列表接口的真实字段（`confirmTime` / `checkTime` 不一定有） */
  confirmationtime?: null | string
  createTime: string
  customerconfirmername?: null | string
  discountChargeFlat?: number
  discountChargePeak?: number
  discountChargeSum?: number
  discountChargeTip?: number
  discountChargeValley?: number
  electricityCharge?: number
  electricityChargeFlat?: number
  electricityChargePeak?: number
  electricityChargeTip?: number
  electricityChargeValley?: number
  energyId?: string
  /** 合同约定 7 日确认是否已超时（接口可能返回 bool / 0|1 / 字符串） */
  hasStipulation7DayConfirmation?: boolean | number | string
  id: string
  reasonsForRejection?: null | string
  saveElectricityFlat?: number
  saveElectricityPeak?: number
  saveElectricitySum?: number
  saveElectricityTip?: number
  saveElectricityValley?: number
  siteName?: null | string
  siteUuid?: string
  statisticalTime: string
  [key: string]: unknown
}

export type BillDetail = {
  billStatus?: string
  checkTime?: string
  checkUsername?: string
  createName?: string
  createTime?: string
  energyId?: string
  energyName?: string
  isUpload?: boolean
  siteName?: string
  statisticalTime?: string
  [key: string]: unknown
}

/**
 * 账单列表查询条件 —— 与 Vue 参考页 `buildBillQuery` 一一对应：
 * `organUuid`（结算组织）/ `siteUuid`（电站，数组）/ `startTime` `endTime`
 * （统计月份 YYYY-MM）/ `billingState`（状态枚举）/
 * `hasStipulation7DayConfirmation`（合同约定 7 日确认是否超时）。
 */
export type BillPageParams = {
  billingState?: string
  current: number
  endTime?: string
  hasStipulation7DayConfirmation?: boolean
  organUuid?: string
  pageSize: number
  siteUuid?: string[]
  startTime?: string
}

export function getBillPage(params: BillPageParams) {
  return requestBody<BillRow[]>(`${BILLING_API}/selectBilling`, {
    method: 'POST',
    body: params,
  })
}

export function getBillDetail(id: string) {
  return request<BillDetail>(
    `${BILLING_API}/selectBillingById/${encodeURIComponent(id)}`
  )
}

/** 命中当前筛选条件的全部账单（「一键下载」一次取满，与参考页 pageSize 9999 一致） */
export async function queryAllBills(
  params: Omit<BillPageParams, 'current' | 'pageSize'>
): Promise<BillRow[]> {
  const body = await getBillPage({ ...params, current: 1, pageSize: 9999 })
  return body.data ?? []
}

/** 官方账单 PDF 文件流（`billing/getBillsPdf/{id}`） */
export function getBillPdf(id: string) {
  return downloadFile(`${BILLING_API}/getBillsPdf/${encodeURIComponent(id)}`)
}

export type BillEnergySaving = {
  energyId?: null | string
  siteName?: string
  siteUuid?: string
  /** `Errorless` = 确认单已核对无误，其它值（`Await`）不能生成账单 */
  statue?: null | string
  [key: string]: unknown
}

/** 节能量确认（生成向导步骤 2）：所选电站当月用电量确认单状态 */
export async function queryEnergySavingList(input: {
  siteUuid: string[]
  statisticalTime: string
}): Promise<BillEnergySaving[]> {
  const data = await request<BillEnergySaving[]>(`${BILLING_API}/energySaving`, {
    method: 'POST',
    body: input,
  })
  return Array.isArray(data) ? data : []
}

/** 生成用电量确认单（步骤 2「快速生成」） */
export function generateEnergyConfirmation(input: {
  siteUuid: string
  statisticalMonth: string
}) {
  return request<unknown>(
    '/api/aofei-energy-benefits/energyConfirmation/generatingEnergy',
    {
      method: 'POST',
      body: {
        ifinsert: true,
        siteUuid: input.siteUuid,
        statisticalMonth: input.statisticalMonth,
      },
    }
  )
}

export type BillSiteOption = {
  siteName?: string
  siteUuid?: string
  [key: string]: unknown
}

/**
 * 可生成账单的电站（向导步骤 1）：按统计月份查询，**已生成当月账单的电站不在
 * 列表里**（实测 2026-10 返回 181 项，比全部电站少 1 个）。
 */
export async function queryBillGenerateSites(
  statisticsMonth: string
): Promise<BillSiteOption[]> {
  const data = await request<BillSiteOption[]>(`${BILLING_API}/selectSite`, {
    params: { statisticsMonth },
  })
  return Array.isArray(data) ? data : []
}

export type BillPriceConfigRow = {
  billServiceCharge?: null | number
  /** 优惠折扣，接口可能返回空字符串 */
  disCount?: null | number | string
  discountMethod?: null | string
  /** 优惠方式：TouPrice / UnifiedPrice / UNIQUE_TIME_DIVISION */
  electricityPriceChargeMode?: null | string
  hasAdditionalSubsidies?: null | number
  price?: null | number
  siteName?: string
  siteUuid?: string
  whetherToExecute?: boolean | null
  [key: string]: unknown
}

/** 参数确认（向导步骤 3）：所选电站当月的账单电价配置 */
export async function queryBillPriceConfiguration(input: {
  siteUuid: string[]
  statisticalTime: string
}): Promise<BillPriceConfigRow[]> {
  const data = await request<BillPriceConfigRow[]>(
    `${BILLING_API}/getPriceConfiguration`,
    { method: 'POST', body: input }
  )
  return Array.isArray(data) ? data : []
}

export type GeneratedBillRow = {
  createBy?: string
  name?: string
  statisticalPeriod?: string
  [key: string]: unknown
}

/** 生成账单（向导步骤 4）：接口返回新建的账单列表 */
export async function generateBills(input: {
  siteUuid: string[]
  statisticalTime: string
}): Promise<GeneratedBillRow[]> {
  const data = await request<GeneratedBillRow[]>(`${BILLING_API}/generateBills`, {
    method: 'POST',
    body: input,
  })
  return Array.isArray(data) ? data : []
}

export type GenerateBillOutcome = {
  /** 账单前置的用电量确认单状态（未生成时为 null） */
  energy: BillEnergySaving | null
  ok: boolean
}

/**
 * 单站生成电费账单（列表页「生成电费账单」弹窗）。
 *
 * 线上向导第 2 步先查 `billing/energySaving`：没有确认单不能生成，确认单
 * 未核对（`statue !== 'Errorless'`）也不能生成；满足条件后调
 * `billing/generateBills`。`ok=false` 时把确认单状态回传给页面选提示文案。
 */
export async function generateBillForSite(
  siteUuid: string,
  statisticalTime: string
): Promise<GenerateBillOutcome> {
  const rows = await queryEnergySavingList({ siteUuid: [siteUuid], statisticalTime })
  const energy =
    rows.find((row) => String(row.siteUuid ?? '') === String(siteUuid)) ?? rows[0] ?? null
  if (!energy?.energyId || energy.statue !== 'Errorless') {
    return { energy, ok: false }
  }
  await generateBills({ siteUuid: [siteUuid], statisticalTime })
  return { energy, ok: true }
}

/** 提醒客户确认账单 */
export function pushBill(id: string) {
  return request<unknown>(`${BILLING_API}/billPush`, {
    method: 'POST',
    body: { id: String(id) },
  })
}

/** 重新发起客户签字（接口按 电站 + 统计月份 定位账单） */
export function reSignBill(input: { siteUuid?: string; statisticalTime: string }) {
  return request<unknown>(`${BILLING_API}/billReSign`, {
    method: 'POST',
    body: {
      siteUuid: input.siteUuid ? [input.siteUuid] : [],
      statisticalTime: input.statisticalTime,
    },
  })
}

/** 合同约定确认超时后由系统确认账单 */
export function systemConfirmBill(input: {
  siteUuid?: string
  statisticalTime: string
}) {
  return request<unknown>(`${BILLING_API}/systemConfirmBill`, {
    method: 'POST',
    body: {
      siteUuid: input.siteUuid ? [input.siteUuid] : [],
      statisticalTime: input.statisticalTime,
    },
  })
}

/** 删除账单（不可恢复） */
export function deleteBill(id: string) {
  return request<unknown>(
    `${BILLING_API}/deleteBillsById/${encodeURIComponent(id)}`,
    { method: 'POST', body: {} }
  )
}

export type EnergyRow = {
  alarm?: number
  billStatus?: string
  checkStatus: string
  checkTime?: string
  checkUsername?: string
  createTime?: string
  diff?: number | string
  id: string
  monthElectricityConsumption?: number | string
  monthGenerateElectricity?: number | string
  monthOnGridEnergy?: number | string
  name: string
  siteName: string
  statisticalTime: string
  [key: string]: unknown
}

/**
 * 电量确认单分页查询。
 *
 * 筛选参数与 Vue 参考页 `buildEnergyQuery` 一致：
 * `organUuid` / `siteUuid`（数组）/ `startTime` `endTime`（统计月份 YYYY-MM）/
 * `checkStartTime` `checkEndTime`（核对日期 YYYY-MM-DD）/
 * `alarm`（0 正常 · 1 异常）/ `diff`（0 = 0%-3% · 2 = 小于0% · 3 = 大于3%）。
 */
export function getEnergyPage(params: {
  alarm?: 0 | 1
  checkEndTime?: string
  checkStartTime?: string
  checkStatus?: string
  current: number
  diff?: number
  endTime?: string
  organUuid?: string
  pageSize: number
  siteUuid?: string[]
  startTime?: string
}) {
  return requestBody<EnergyRow[]>(
    '/api/aofei-energy-benefits/energyConfirmation/selectEnergyConfirmation',
    { method: 'POST', body: params }
  )
}

export type EnergyGauge = {
  currentRealityElectricDays?: number
  electricityStatisticsList?: Array<Record<string, unknown>>
  inverterEnergy?: number | string
  recordList?: Array<Record<string, unknown>>
  settlementType?: string
  [key: string]: unknown
}

export function getEnergyGauge(id: string) {
  return request<EnergyGauge>(
    '/api/aofei-energy-benefits/energyConfirmation/showGaugeEnergy',
    { params: { id } }
  )
}

/**
 * 用电量确认单详情（原站 `/Charge/energy/look/:id`）。
 *
 * 对照线上 `energyConfirmation/selectEnergyById/{id}?id={id}`：
 * 只返回确认单本身的信息，确认单正文是 PDF 附件（`energyFileUrl`），
 * 由 `getEnergyConfirmationPdf` 取回原件。
 */
export type EnergyConfirmationDetail = {
  billSetId?: null | string
  checkStatus?: string
  checkTime?: null | string
  checkUsername?: null | string
  createTime?: string
  energyFileUrl?: string
  /** 统计月份 YYYY-MM，生成账单时需要 */
  selectMonth?: string
  siteName?: string
  siteUuid?: string
  /** 已格式化的统计时段，如「2026年09月01日-2026年09月30日」 */
  statisticalTime?: string
}

export function getEnergyConfirmation(id: string) {
  return request<EnergyConfirmationDetail>(
    `/api/aofei-energy-benefits/energyConfirmation/selectEnergyById/${encodeURIComponent(id)}`,
    { params: { id } }
  )
}

/** 确认单原件（PDF blob）。原站 `responseType: 'blob'`。 */
export function getEnergyConfirmationPdf(id: string) {
  return downloadFile(
    `/api/aofei-energy-benefits/energyConfirmation/getBillsPdf/${encodeURIComponent(id)}`
  )
}

/** 核对确认单：`checkingEnergy/{id}`，成功后 `checkStatus` 变为 `Errorless`。 */
export function checkEnergyConfirmation(id: string) {
  return request<unknown>(
    `/api/aofei-energy-benefits/energyConfirmation/checkingEnergy/${encodeURIComponent(id)}`,
    { method: 'POST', body: {} }
  )
}

export type GridConnectionRow = {
  electricitybuyer?: null | string
  electricitybuyercompany?: null | string
  electricitybuyercompanycode?: null | string
  electricitysales?: null | string
  id: string
  powerplantsn?: null | string
  powerusersn?: null | string
  siteuuid?: null | string
  sitename?: null | string
  taxrate?: null | number | string
  [key: string]: unknown
}

export function getGridConnectionPage(params: {
  current: number
  pageSize: number
  siteUuid?: string
}) {
  return requestBody<GridConnectionRow[]>(
    '/api/aofei-energy-benefits/gridConnection/selectGridConnection',
    { params }
  )
}

/* -------------------------------------------------------------------------- */
/* 账号管理（营账）                                                             */
/* -------------------------------------------------------------------------- */

/**
 * 营账 · 账号管理接口，路径与 Vue 源项目
 * `src/views/power-station/pages/system-account/api.ts` + `src/api/charging` 一致：
 * - 列表：GET  /aofei-system/accountManager/selectAccount（必须带 roleId）
 * - 详情：GET  /aofei-system/accountManager/dataEcho/{id}
 * - 角色：GET  /aofei-system/accountManager/selectAllRole
 * - 电站：GET  /aofei-system/accountManager/selectAllSite
 * - 重名校验：GET /aofei-system/accountManager/duplicateQuery（msg 为 ok 表示可用）
 * - 新增 / 更新：POST insertAccount / updateAccount
 * - 删除：POST deleteById/{id}
 * - 重置密码：POST resetPassword/{id}（data 即新的初始密码）
 *
 * 与 `lib/api/account.ts` 的 OAM 账号接口不是同一套端点，故单独命名，避免改动已有函数。
 */

const CHARGING_ACCOUNT_BASE = '/api/aofei-system/accountManager'

/** 列表行 -> 页面模型（state/validityPeriod 的文案与源站一致） */
export type ChargingAccountRow = {
  /** 能源公司 */
  company: string
  /** 列表接口返回的原始行，编辑时作为兜底 */
  echo: Record<string, unknown>
  /** 账号 id（雪花字符串） */
  id: string
  /** 登陆账号 */
  login: string
  /** 账号是否长期有效 */
  longTerm: boolean
  /** 用户名称 */
  name: string
  /** 手机号码 */
  phone: string
  /** 所属角色（列表返回的角色名） */
  role: string
  /** 状态文案：接口 state 为空时页面显示「-」 */
  state: '' | '停用' | '启用'
  /** 状态筛选取值：接口 state 为空视为启用 */
  stateValue: '停用' | '启用'
  /** 账号有效期：长期有效 / YYYY-MM-DD / '-' */
  validity: string
}

export type ChargingAccountRole = {
  id: string
  name: string
}

export type ChargingAccountSite = {
  address: string
  siteName: string
  siteUuid: string
}

/** 服务端分页查询参数 */
export type ChargingAccountQuery = {
  current: number
  /** 用户名称，后端按 name 过滤 */
  name?: string
  pageSize: number
  phone?: string
  /** enable / disable */
  state?: string
  siteUuid?: string
}

/** dataEcho 返回的账号详情（页面只关心角色 / 电站 / 区域，其余字段原样回传） */
export type ChargingAccountDetail = {
  areaList?: unknown[]
  id?: number | string
  roleIds?: Array<number | string>
  siteUuidBlocklist?: Array<number | string>
  siteUuids?: Array<number | string>
  [key: string]: unknown
}

/** 页面模型 -> 接口提交体所需的输入 */
export type ChargingAccountSaveInput = {
  areaList: string[]
  /** dataEcho 原始对象，用于保留备注/性别/工号等页面未展示字段 */
  echo: ChargingAccountDetail
  id?: string
  login: string
  longTerm: boolean
  name: string
  phone: string
  roleIds: string[]
  siteUuidBlocklist: string[]
  siteUuids: string[]
  state: '停用' | '启用'
  /** 非长期有效时的到期日 YYYY-MM-DD */
  validityDate: string
}

function chargingAccountText(value: unknown): string {
  if (value === null || value === undefined) return ''
  return String(value).trim()
}

/** '2026-12-31 18:00:00' -> '2026-12-31' */
function chargingAccountDate(value: unknown): string {
  const text = chargingAccountText(value)
  if (!text) return ''
  const match = text.match(/\d{4}-\d{2}-\d{2}/)
  return match ? match[0] : text
}

/** 接口行 -> 页面模型 */
export function mapChargingAccountRow(
  raw: Record<string, unknown> | null | undefined
): ChargingAccountRow {
  const stateRaw = chargingAccountText(raw?.state)
  const validityRaw = chargingAccountText(raw?.validityPeriod)
  const longTerm = !validityRaw || validityRaw === '长期有效'

  return {
    company: chargingAccountText(raw?.tenantName),
    echo: raw ?? {},
    id: String(raw?.id ?? ''),
    login: chargingAccountText(raw?.username),
    longTerm,
    name: chargingAccountText(raw?.fullName),
    phone: chargingAccountText(raw?.phone),
    role: chargingAccountText(raw?.roleName),
    state: stateRaw === 'enable' ? '启用' : stateRaw === 'disable' ? '停用' : '',
    stateValue: stateRaw === 'disable' ? '停用' : '启用',
    validity: !validityRaw
      ? '-'
      : longTerm
        ? '长期有效'
        : chargingAccountDate(validityRaw),
  }
}

/** 按角色 + 查询条件分页查询账号（selectAccount 不带 roleId 时后端返回空集） */
export async function getChargingAccountPage(
  roleId: string,
  params: ChargingAccountQuery
): Promise<{ items: ChargingAccountRow[]; total: number }> {
  if (!roleId) return { items: [], total: 0 }
  const body = await requestBody<Array<Record<string, unknown>>>(
    `${CHARGING_ACCOUNT_BASE}/selectAccount`,
    { params: { ...params, roleId } }
  )
  return {
    items: (body.data ?? []).map(mapChargingAccountRow),
    total: body.total ?? 0,
  }
}

/** 查询全部角色（页签 + 新建/编辑下拉） */
export async function getChargingAccountRoles(): Promise<ChargingAccountRole[]> {
  const body = await requestBody<Array<Record<string, unknown>>>(
    `${CHARGING_ACCOUNT_BASE}/selectAllRole`
  )
  return (body.data ?? [])
    .map((raw) => ({
      id: chargingAccountText(raw?.id),
      name: chargingAccountText(raw?.name),
    }))
    .filter((role) => role.id !== '' && role.name !== '')
}

/** 查询全部电站（筛选 + 新建/编辑下拉） */
export async function getChargingAccountSites(): Promise<ChargingAccountSite[]> {
  const body = await requestBody<Array<Record<string, unknown>>>(
    `${CHARGING_ACCOUNT_BASE}/selectAllSite`,
    { params: { current: 1, pageSize: 99_999 } }
  )
  return (body.data ?? [])
    .map((raw) => ({
      address: chargingAccountText(raw?.address),
      siteName: chargingAccountText(raw?.siteName),
      siteUuid: String(raw?.siteUuid ?? ''),
    }))
    .filter((site) => site.siteUuid !== '')
}

/** 账号详情（角色 id、电站 uuid、备注等） */
export function getChargingAccountDetail(id: string) {
  return request<ChargingAccountDetail>(
    `${CHARGING_ACCOUNT_BASE}/dataEcho/${encodeURIComponent(id)}`
  )
}

/** 登陆账号是否可用：duplicateQuery 的 msg 为 ok 表示可注册 */
export async function checkChargingLoginAvailable(login: string): Promise<boolean> {
  const body = await requestBody<unknown>(`${CHARGING_ACCOUNT_BASE}/duplicateQuery`, {
    params: { loginUsername: login },
  })
  return body.msg === 'ok'
}

/** 页面模型 -> 接口提交体（字段与源站编辑页请求体一致） */
export function toChargingAccountPayload(input: ChargingAccountSaveInput) {
  const base: ChargingAccountDetail =
    input.echo && typeof input.echo === 'object' ? input.echo : {}
  return {
    ...base,
    areaList: input.areaList ?? [],
    id: input.id ?? '0',
    longTimeSwitch: input.longTerm,
    name: input.name,
    password: input.id ? '' : 'aoFEI123*',
    phone: input.phone,
    roleIds: input.roleIds,
    // 源站新建账号默认性别为 Male
    sex: base.sex ?? 'Male',
    siteUuidBlocklist: input.siteUuidBlocklist ?? [],
    siteUuids: input.siteUuids,
    state: input.state === '停用' ? 'disable' : 'enable',
    userLoginName: input.login,
    validityPeriod: input.longTerm ? '' : input.validityDate,
  }
}

/** 新建账号 */
export function createChargingAccount(input: ChargingAccountSaveInput) {
  return requestBody<unknown>(`${CHARGING_ACCOUNT_BASE}/insertAccount`, {
    method: 'POST',
    body: toChargingAccountPayload(input),
  })
}

/** 更新账号 */
export function updateChargingAccount(input: ChargingAccountSaveInput) {
  return requestBody<unknown>(`${CHARGING_ACCOUNT_BASE}/updateAccount`, {
    method: 'POST',
    body: toChargingAccountPayload(input),
  })
}

/** 删除账号 */
export function deleteChargingAccountById(id: string) {
  return requestBody<unknown>(
    `${CHARGING_ACCOUNT_BASE}/deleteById/${encodeURIComponent(id)}`,
    { method: 'POST', body: {} }
  )
}

/** 重置密码：接口 data 即新的初始密码 */
export async function resetChargingAccountPassword(id: string): Promise<string> {
  const body = await requestBody<unknown>(
    `${CHARGING_ACCOUNT_BASE}/resetPassword/${encodeURIComponent(id)}`,
    { method: 'POST', body: {} }
  )
  return typeof body.data === 'string' ? body.data : ''
}

/* -------------------------------------------------------------------------- */
/* 违约金管理（对照 power-station/pages/charge-liquidated/api.ts）            */
/* -------------------------------------------------------------------------- */

const LIQUIDATED_BASE = '/api/aofei-energy-benefits/energyBenefits/liquidated'
const LIQUIDATED_SETTING_BASE =
  '/api/aofei-energy-benefits/energyBenefits/liquidatedSetting'
const BILLING_BASE = BILLING_API

/** 缴费状态：原站枚举 <-> 页面文案 */
const LIQUIDATED_PAYMENT_LABEL: Record<string, string> = {
  PaidUp: '已缴清',
  PartialPayment: '未缴清',
  UnpaidFee: '未缴费',
}

const LIQUIDATED_PAYMENT_VALUE: Record<string, string> = {
  已缴清: 'PaidUp',
  未缴清: 'PartialPayment',
  未缴费: 'UnpaidFee',
}

/** 是否违约：原站枚举 <-> 页面文案 */
const LIQUIDATED_FLAG_LABEL: Record<string, '否' | '是'> = {
  Liquidated: '是',
  normal: '否',
}

const LIQUIDATED_FLAG_VALUE: Record<string, string> = {
  是: 'Liquidated',
  否: 'normal',
}

export type LiquidatedRow = {
  /** 违约金（元） */
  amount: number
  billName: string
  /** 违约日利率，百分数（0.05 表示 0.05%/天） */
  dailyRate: number
  days: number
  id: string
  isLiquidated: '否' | '是'
  organization: string
  paymentStatus: string
  /** 待缴金额（元） */
  pending: number
  /** 原站整行，更新时回传 */
  raw: Record<string, any>
  startDate: string
  station: string
}

export type LiquidatedQuery = {
  current?: number
  /** 账单名称（模糊查询） */
  electricityBillName?: string
  /** Liquidated / normal */
  isLiquidated?: string
  pageSize?: number
  settlementOrganizationUuid?: string
}

/** 违约金设置：按电站维护缴费期限与违约日利率 */
export type LiquidatedSettingRow = {
  dayRate: number
  id: string
  /** 缴费期限（天） */
  paymentPeriod: number
  raw: Record<string, any>
  station: string
}

export type StationBillOption = {
  agingId: string
  billUuid: string
  label: string
  pending: number
}

export function liquidatedToNumber(value: unknown): number {
  const num = Number(value)
  return Number.isFinite(num) ? num : 0
}

/** 接口行 -> 页面行 */
export function mapLiquidatedRow(raw: Record<string, any>): LiquidatedRow {
  const flag =
    LIQUIDATED_FLAG_LABEL[raw?.isLiquidated] ??
    (raw?.isLiquidated === '是' || raw?.isLiquidated === '否'
      ? (raw.isLiquidated as '否' | '是')
      : '否')
  return {
    amount: liquidatedToNumber(raw?.damages),
    billName: String(raw?.electricityBillName ?? '-'),
    dailyRate: liquidatedToNumber(raw?.dayRate),
    days: liquidatedToNumber(raw?.days),
    id: String(raw?.id ?? ''),
    isLiquidated: flag,
    organization: String(raw?.settlementOrganizationName ?? '-'),
    paymentStatus: String(
      LIQUIDATED_PAYMENT_LABEL[raw?.status] ?? raw?.status ?? '未缴费'
    ),
    pending: liquidatedToNumber(raw?.accountsPayment),
    raw: raw ?? {},
    startDate: raw?.liquidatedTime
      ? String(raw.liquidatedTime).slice(0, 10)
      : '',
    station: String(raw?.siteName ?? '-'),
  }
}

/** 分页查询违约金（查询条件走服务端） */
export async function queryLiquidatedPage(
  params: LiquidatedQuery = {}
): Promise<{ items: LiquidatedRow[]; total: number }> {
  const envelope = await requestBody<Record<string, any>[]>(
    `${LIQUIDATED_BASE}/listQuery`,
    {
      params: {
        current: params.current ?? 1,
        electricityBillName: params.electricityBillName,
        isLiquidated: params.isLiquidated,
        pageSize: params.pageSize ?? 10,
        settlementOrganizationUuid: params.settlementOrganizationUuid,
      },
    }
  )
  const rows = Array.isArray(envelope.data) ? envelope.data : []
  return {
    items: rows.map(mapLiquidatedRow),
    total: Number(envelope.total ?? rows.length ?? 0),
  }
}

/** 编辑违约金：回传整行 + 编辑后的违约开始日期 / 日利率 */
export async function updateLiquidated(
  row: LiquidatedRow,
  patch: {
    dailyRate: number
    isLiquidated: '否' | '是'
    paymentStatus: string
    startDate: string
  }
) {
  const payload: Record<string, any> = { ...row.raw }
  payload.id = row.raw?.id ?? row.id
  payload.dayRate = liquidatedToNumber(patch.dailyRate)
  payload.liquidatedTime = patch.startDate || null
  payload.isLiquidated =
    LIQUIDATED_FLAG_VALUE[patch.isLiquidated] ?? patch.isLiquidated
  payload.status =
    LIQUIDATED_PAYMENT_VALUE[patch.paymentStatus] ?? patch.paymentStatus
  return request<unknown>(`${LIQUIDATED_BASE}/update`, {
    method: 'POST',
    body: payload,
  })
}

/** 生成违约金：账单 + 违约开始日期 + 日利率 */
export async function insertLiquidated(payload: {
  agingId: string
  dayRate: number
  electricityBillUuid: string
  liquidatedTime: string
}) {
  return request<unknown>(`${LIQUIDATED_BASE}/insert`, {
    method: 'POST',
    body: {
      agingId: payload.agingId,
      dayRate: liquidatedToNumber(payload.dayRate),
      electricityBillUuid: payload.electricityBillUuid,
      liquidatedTime: payload.liquidatedTime,
    },
  })
}

/** 违约金设置分页 */
export async function queryLiquidatedSettings(
  params: { current?: number; pageSize?: number } = {}
): Promise<{ items: LiquidatedSettingRow[]; total: number }> {
  const envelope = await requestBody<Record<string, any>[]>(
    `${LIQUIDATED_SETTING_BASE}/listQuery`,
    {
      params: {
        current: params.current ?? 1,
        pageSize: params.pageSize ?? 10,
      },
    }
  )
  const rows = Array.isArray(envelope.data) ? envelope.data : []
  return {
    items: rows.map((raw) => ({
      dayRate: liquidatedToNumber(raw?.dayRate),
      id: String(raw?.id ?? ''),
      paymentPeriod: liquidatedToNumber(raw?.paymentPeriod),
      raw: raw ?? {},
      station: String(raw?.siteName ?? '-'),
    })),
    total: Number(envelope.total ?? rows.length ?? 0),
  }
}

/** 全量违约金设置（用于按电站带出默认日利率） */
export async function queryAllLiquidatedSettings() {
  const { items } = await queryLiquidatedSettings({ current: 1, pageSize: 500 })
  return items
}

/** 保存违约金设置（接口接收数组，单条编辑也按数组提交） */
export async function saveLiquidatedSetting(
  rule: LiquidatedSettingRow,
  patch: { dayRate: number; paymentPeriod: number }
) {
  const payload: Record<string, any> = { ...rule.raw }
  payload.id = rule.raw?.id ?? rule.id
  payload.paymentPeriod = liquidatedToNumber(patch.paymentPeriod)
  payload.dayRate = liquidatedToNumber(patch.dayRate)
  return request<unknown>(`${LIQUIDATED_SETTING_BASE}/update_list`, {
    method: 'POST',
    body: [payload],
  })
}

/** 电站下可生成违约金的账单（含 agingId 与 billUuid） */
export async function queryStationBills(
  siteUuid: string
): Promise<StationBillOption[]> {
  const envelope = await requestBody<Record<string, any>[]>(
    `${BILLING_BASE}/listQuery/${encodeURIComponent(siteUuid)}`,
    { params: { current: 1, pageSize: 200 } }
  )
  const rows = Array.isArray(envelope.data) ? envelope.data : []
  return rows.map((item) => ({
    agingId: String(item?.agingId ?? ''),
    billUuid: String(item?.billUuid ?? ''),
    label: String(item?.billShowName ?? item?.billRealName ?? '-'),
    pending: liquidatedToNumber(item?.accountsPayment),
  }))
}

/* -------------------------------------------------------------------------- */
/* 计费管理（对照 power-station/pages/charge-setting/api.ts）                 */
/* -------------------------------------------------------------------------- */

const CHARGING_SETTING_BASE = '/api/aofei-system-setting/charging'

export type ChargeAgeDiscount = {
  disCount?: number
  endMonth?: string
  id: string
  startMonth?: string
}

export type ChargeAbsorptionDiscount = {
  disCount?: number
  id: string
  maxValue?: number
  minValue?: number
}

export type ChargePriceConfig = {
  additionalFees?: number
  flatConfig?: number
  /** 已保存的配置主键；新建时为 undefined */
  id?: string
  month?: string
  peakConfig?: number
  tipConfig?: number
  valleyConfig?: number
  whetherToExecute?: '否' | '是'
}

export type ChargeSettingRow = {
  absorptionDiscounts?: ChargeAbsorptionDiscount[]
  ageDiscounts?: ChargeAgeDiscount[]
  /** 是否包含银行转账手续费 */
  billServiceCharge: '否' | '是' | '-'
  /** 开发渠道 */
  channel: string
  /** 客户编码 */
  concatno: string
  /** 开票客户名称 */
  contact: string
  /** 合同编号 */
  contractNo: string
  /** 结算优惠方式（表格「计价方式」列） */
  disCountMethod: string
  /** 电费计价方式（表格「优惠方式」列） */
  electricityPriceChargeMode: string
  /** 电价类型（分时计价时使用） */
  electricityType?: string
  /** 是否去除政府性基金及附加费用 */
  hasAdditionalSubsidies: '否' | '是' | '-'
  /** 账单推送超时自动确认 */
  hasStipulation7DayConfirmation: '否' | '是' | '-'
  id: string
  /** 补贴电价（元/kWh） */
  localSubsidies?: number
  /** 结算组织 */
  organization: string
  /** 结算组织标识 */
  organUuid?: string
  /** 电费缴付说明 */
  paymentStatement: string
  /** 电站 ID */
  powerStationId: string
  /** 独立分时电价配置 */
  priceConfig?: ChargePriceConfig
  /** 项目编码 */
  projectcode: string
  /** 项目名称 */
  projectname: string
  /** 原站整行，保存时回传 */
  raw: Record<string, any>
  /** 结算方式 */
  settlementType?: string
  /** 电站名称 */
  station: string
  /** 纳税人识别号 */
  taxpayerNum: string
  /** 统一电价（元/kWh） */
  unifiedPrice?: number
}

function chargingText(value: any): string {
  if (value === null || value === undefined) return ''
  return String(value).trim()
}

/** 接口布尔/空值 -> 页面「是/否/-」 */
export function chargeTriStateOf(value: any): '否' | '是' | '-' {
  if (value === true || value === 1 || value === '1' || value === 'true') {
    return '是'
  }
  if (value === false || value === 0 || value === '0' || value === 'false') {
    return '否'
  }
  return '-'
}

/** 页面「是/否」 -> 接口布尔 */
export function chargeBoolOf(value: string): boolean | undefined {
  if (value === '是') return true
  if (value === '否') return false
  return undefined
}

function optionalNumber(value: any): number | undefined {
  if (value === null || value === undefined || value === '') return undefined
  const num = Number(value)
  return Number.isFinite(num) ? num : undefined
}

/** 接口行 -> 页面行（字段与参考页 ChargeSettingRow 对齐） */
export function mapChargeSetting(raw: Record<string, any>): ChargeSettingRow {
  return {
    absorptionDiscounts: (raw?.absorptionDiscountVOS ?? []).map(
      (item: any) => ({
        disCount: optionalNumber(item?.disCount),
        id: String(item?.id ?? ''),
        maxValue: optionalNumber(item?.maxValue),
        minValue: optionalNumber(item?.minValue),
      })
    ),
    ageDiscounts: (raw?.ageDiscountsVOS ?? []).map((item: any) => ({
      disCount: optionalNumber(item?.disCount),
      endMonth: chargingText(item?.endMonth),
      id: String(item?.id ?? ''),
      startMonth: chargingText(item?.startMonth),
    })),
    billServiceCharge: chargeTriStateOf(raw?.billServiceCharge),
    channel: chargingText(raw?.channelName ?? raw?.channel) || '-',
    concatno: chargingText(raw?.concatno) || '-',
    contact: chargingText(raw?.contact) || '-',
    contractNo: chargingText(raw?.contractNo) || '-',
    disCountMethod: chargingText(raw?.disCountMethod) || '-',
    electricityPriceChargeMode:
      chargingText(raw?.electricityPriceChargeMode) || '-',
    electricityType: chargingText(raw?.electricityType) || undefined,
    hasAdditionalSubsidies: chargeTriStateOf(raw?.hasAdditionalSubsidies),
    hasStipulation7DayConfirmation: chargeTriStateOf(
      raw?.hasStipulation7DayConfirmation
    ),
    id: String(raw?.id ?? ''),
    localSubsidies: optionalNumber(raw?.localSubsidies),
    organization: chargingText(raw?.settlementName) || '-',
    organUuid: chargingText(raw?.organUuid),
    paymentStatement: chargingText(raw?.paymentStatement) || '-',
    powerStationId: chargingText(raw?.powerStationId ?? raw?.siteUuid),
    priceConfig: raw?.priceConfig
      ? {
          additionalFees: optionalNumber(raw.priceConfig.additionalFees),
          flatConfig: optionalNumber(raw.priceConfig.flatConfig),
          month: chargingText(raw.priceConfig.month),
          peakConfig: optionalNumber(raw.priceConfig.peakConfig),
          tipConfig: optionalNumber(raw.priceConfig.tipConfig),
          valleyConfig: optionalNumber(raw.priceConfig.valleyConfig),
          whetherToExecute:
            raw.priceConfig.whetherToExecute === '否' ? '否' : '是',
        }
      : undefined,
    projectcode: chargingText(raw?.projectcode) || '-',
    projectname: chargingText(raw?.projectname) || '-',
    raw: raw ?? {},
    settlementType: chargingText(raw?.settlementType) || undefined,
    station: chargingText(raw?.powerStationName) || '-',
    taxpayerNum: chargingText(raw?.taxpayerNum) || '-',
    unifiedPrice: optionalNumber(raw?.unifiedPrice),
  }
}

/** 一次性拉取全部计费设置（页面按本地筛选/分页展示） */
export async function fetchAllChargeSettings(): Promise<{
  items: ChargeSettingRow[]
  total: number
}> {
  const envelope = await requestBody<Record<string, any>[]>(
    `${CHARGING_SETTING_BASE}/selectCharging`,
    { params: { current: 1, pageSize: 500 } }
  )
  const rows = Array.isArray(envelope.data) ? envelope.data : []
  return {
    items: rows.map((raw) => ({ ...mapChargeSetting(raw), raw })),
    total: Number(envelope.total ?? rows.length ?? 0),
  }
}

/** 计费设置详情（编辑弹窗回填） */
export async function fetchChargeSettingDetail(
  id: string
): Promise<null | Record<string, any>> {
  return request<null | Record<string, any>>(
    `${CHARGING_SETTING_BASE}/selectChargingById/${encodeURIComponent(id)}`
  )
}

/** 保存计费设置 */
export async function saveChargeSetting(payload: Record<string, any>) {
  return request<unknown>(`${CHARGING_SETTING_BASE}/updateCharging`, {
    method: 'POST',
    body: payload,
  })
}

/* -------------------------- 计费设置页：下拉选项 -------------------------- */

const CHANNEL_BASE = '/api/aofei-system-setting/PowerStationChannel'
const UNIQUE_PRICE_BASE = '/api/aofei-system-setting/electricityPrice'

export type ChargeOption = { label: string; value: string }

/** 开发渠道（`/PowerStationChannel/listQuery`，值取渠道 uuid） */
export async function fetchChargeChannels(): Promise<ChargeOption[]> {
  const envelope = await requestBody<Record<string, any>[]>(
    `${CHANNEL_BASE}/listQuery`,
    { params: { current: 1, pageSize: 999 } }
  )
  const rows = Array.isArray(envelope.data) ? envelope.data : []
  return rows
    .map((item) => ({
      label: chargingText(item?.name),
      value: chargingText(item?.uuid),
    }))
    .filter((option) => option.label !== '' && option.value !== '')
}

/** 电价类型（分时计价时选择，值取电价类型 uuid） */
export async function fetchElectricityTypeOptions(): Promise<ChargeOption[]> {
  const rows = await fetchPriceTypes()
  return rows
    .map((row) => ({ label: row.name, value: row.uuid }))
    .filter((option) => option.label !== '' && option.value !== '')
}

/* ---------------------- 计费设置页：独立分时电价配置 ---------------------- */

/**
 * 独立分时电价配置（原站 `/Charge/setting/edit/:id` 弹窗）。
 *
 * - 查询：GET queryElectricityPriceUniqueBySiteUuidAndMonth?siteUuid=&month=
 * - 新增：POST insertElectricityPriceUnique
 * - 修改：POST updateElectricityPriceUniqueById
 *
 * 电价类型固定为 `UNIQUE_TIME_DIVISION_ELECTRICITY_PRICE`，按电站 + 月份唯一。
 */
export async function fetchUniquePriceConfig(
  siteUuid: string,
  month: string
): Promise<ChargePriceConfig | null> {
  if (!siteUuid) return null
  const data = await request<null | Record<string, any>>(
    `${UNIQUE_PRICE_BASE}/queryElectricityPriceUniqueBySiteUuidAndMonth`,
    { params: { month, siteUuid } }
  )
  if (!data || typeof data !== 'object') return null
  return {
    additionalFees: optionalNumber(data.additionalFees),
    flatConfig: optionalNumber(data.flatConfig),
    id: chargingText(data.id) || undefined,
    month: chargingText(data.month),
    peakConfig: optionalNumber(data.peakConfig),
    tipConfig: optionalNumber(data.tipConfig),
    valleyConfig: optionalNumber(data.valleyConfig),
    whetherToExecute:
      data.whetherToExecute === false ||
      data.whetherToExecute === 0 ||
      data.whetherToExecute === '0' ||
      data.whetherToExecute === 'false'
        ? '否'
        : '是',
  }
}

/** 保存独立分时电价配置（有 id 走修改，否则新增） */
export async function saveUniquePriceConfig(input: {
  config: ChargePriceConfig
  siteUuid: string
}) {
  const { config, siteUuid } = input
  const body: Record<string, any> = {
    additionalFees: config.additionalFees,
    electricityType: 'UNIQUE_TIME_DIVISION_ELECTRICITY_PRICE',
    flatConfig: config.flatConfig,
    month: config.month,
    peakConfig: config.peakConfig,
    siteUuid,
    tipConfig: config.tipConfig,
    valleyConfig: config.valleyConfig,
    whetherToExecute: config.whetherToExecute === '是',
  }
  const update = Boolean(config.id)
  if (update) body.id = config.id
  return request<unknown>(
    `${UNIQUE_PRICE_BASE}/${
      update ? 'updateElectricityPriceUniqueById' : 'insertElectricityPriceUnique'
    }`,
    { method: 'POST', body }
  )
}

/* -------------------------------------------------------------------------- */
/* 电价配置（对照 power-station/pages/config-price/api.ts）                    */
/* -------------------------------------------------------------------------- */

/**
 * 端点与 Vue 源项目 `src/api/charging` 一致（营账后端 /api/aofei-system-setting）：
 * - 电价：electricityPrice/selectElectricityPrice、selectElectricityPriceById/{id}、
 *         insertElectricityPrice、updateElectricityPriceById、deleteByIds
 * - 电价类型：electricityType/listQueryAll、insert、update、delete/{id}
 * - 区域：electricityPrice/getAllCity
 *
 * 查询参数：current / pageSize / electricityType / startTime / endTime /
 * provinceCityNames；提交字段：name / month / electricityType / additionalFees /
 * whetherToExecute / tipConfig / peakConfig / flatConfig / valleyConfig /
 * regionUuids；删除参数：{ ids } 逗号拼接字符串。
 */

const PRICE_BASE = '/api/aofei-system-setting/electricityPrice'
const PRICE_TYPE_BASE = '/api/aofei-system-setting/electricityType'

/** 源站表头的两级分类（两部制 / 单一制） */
export type PriceCategory = 'BINARY_SYSTEM_KILO_VOLT' | 'UNITARY_SYSTEM_KILO_VOLT'

/** 电价类型（列表页签 + 类型管理弹窗） */
export type PriceTypeConfig = {
  category: PriceCategory
  /** 接口主键，更新 / 删除类型时使用 */
  id: string
  name: string
  sort: number
  uuid: string
}

/** 列表行 */
export type PriceRow = {
  /** 政府性基金及附加费用（元/kWh） */
  additionalFees: number
  /** 应用区域展示文案，多个区域用顿号分隔 */
  area: string
  category: PriceCategory
  /** 电价类型 uuid */
  electricityType: string
  flatConfig: null | number
  id: string
  /** 执行月份 YYYY-MM */
  month: string
  name: string
  peakConfig: null | number
  regionUuids: string[]
  tipConfig: null | number
  updateTime: string
  valleyConfig: null | number
  whetherToExecute: '否' | '是'
}

/** 区域树节点（对应 antd Tree 的 treeData） */
export type RegionTreeNode = {
  children?: RegionTreeNode[]
  /** 区域 uuid */
  key: string
  title: string
}

/** 区域树扁平节点：回填勾选、生成电价名称 */
export type RegionOption = {
  /** 所属市，用于自动生成电价名称 */
  cityTitle?: string
  /** 区 / 县名称，选中区县时用于自动生成电价名称 */
  districtTitle?: string
  /** 完整区域名称，如 山西省太原市迎泽区 */
  fullName: string
  hasChildren: boolean
  /** 节点 key，即区域 uuid */
  key: string
  /** 1 省、2 市、3 区 / 县 */
  level: number
  /** 所有上级节点 key */
  parentKeys: string[]
  title: string
}

export type PriceQuery = {
  area?: string
  current: number
  electricityType?: string
  /** 执行月份 YYYY-MM */
  month?: string
  pageSize: number
}

function priceNumber(value: unknown, fallback = 0): number {
  const num = Number(value)
  return Number.isFinite(num) ? num : fallback
}

/** 价格字段空值保留 null，页面展示「-」 */
function priceNumberOrNull(value: unknown): null | number {
  if (value === null || value === undefined || value === '') return null
  const num = Number(value)
  return Number.isFinite(num) ? num : null
}

/** 月份统一为 YYYY-MM */
function priceMonth(value: unknown): string {
  const text = String(value ?? '').trim()
  if (!text) return ''
  const matched = /^(\d{4})[-/]?(\d{1,2})/.exec(text)
  if (!matched) return text.slice(0, 7)
  return `${matched[1]}-${String(matched[2]).padStart(2, '0')}`
}

/** 时间统一为 YYYY-MM-DD HH:mm:ss */
function priceTime(value: unknown): string {
  return String(value ?? '')
    .trim()
    .replace('T', ' ')
    .slice(0, 19)
}

/** 尖峰电价：兼容 boolean / 'true' / 1 / 是 */
function priceYesNo(value: unknown): '否' | '是' {
  if (value === true || value === 1) return '是'
  const text = String(value ?? '')
    .trim()
    .toLowerCase()
  return ['1', 'true', 'y', 'yes', '是'].includes(text) ? '是' : '否'
}

/** 区域展示文案：优先接口文案，缺失时用区域树反查 */
function priceArea(
  value: unknown,
  regionUuids: string[],
  nameMap: Map<string, string>
): string {
  if (Array.isArray(value)) {
    const text = value.filter(Boolean).join('、')
    if (text) return text
  }
  const text = String(value ?? '').trim()
  if (text) return text
  return regionUuids
    .map((uuid) => nameMap.get(uuid) ?? '')
    .filter(Boolean)
    .join('、')
}

/** 接口行 -> 页面行 */
export function mapPriceRow(
  raw: Record<string, any>,
  types: PriceTypeConfig[],
  nameMap: Map<string, string>
): PriceRow {
  const electricityType = String(raw?.electricityType ?? raw?.electricitytype ?? '')
  const category =
    types.find((item) => item.uuid === electricityType)?.category ??
    (String(raw?.category ?? '') === 'UNITARY_SYSTEM_KILO_VOLT'
      ? 'UNITARY_SYSTEM_KILO_VOLT'
      : 'BINARY_SYSTEM_KILO_VOLT')
  const regionUuids = Array.isArray(raw?.regionUuids)
    ? raw.regionUuids.map((item: unknown) => String(item))
    : Array.isArray(raw?.uuid)
      ? raw.uuid.map((item: unknown) => String(item))
      : []

  return {
    additionalFees: priceNumber(raw?.additionalFees),
    area: priceArea(raw?.provinceCityNames, regionUuids, nameMap),
    category,
    electricityType,
    flatConfig: priceNumberOrNull(raw?.flatConfig),
    id: String(raw?.id ?? ''),
    month: priceMonth(raw?.month),
    name: String(raw?.name ?? ''),
    peakConfig: priceNumberOrNull(raw?.peakConfig),
    regionUuids,
    tipConfig: priceNumberOrNull(raw?.tipConfig),
    updateTime: priceTime(raw?.changeddate ?? raw?.updateTime ?? raw?.createddate),
    valleyConfig: priceNumberOrNull(raw?.valleyConfig),
    whetherToExecute: priceYesNo(raw?.whetherToExecute),
  }
}

/** 页面行 -> 接口提交体 */
export function toPricePayload(row: Partial<PriceRow>) {
  return {
    additionalFees: priceNumber(row.additionalFees),
    electricityType: row.electricityType ?? '',
    flatConfig: priceNumberOrNull(row.flatConfig),
    month: row.month ?? '',
    name: (row.name ?? '').trim(),
    peakConfig: priceNumberOrNull(row.peakConfig),
    regionUuids: row.regionUuids ?? [],
    tipConfig: priceNumberOrNull(row.tipConfig),
    valleyConfig: priceNumberOrNull(row.valleyConfig),
    whetherToExecute: row.whetherToExecute === '是',
  }
}

/** 分页查询电价（页面只有单月筛选，源站按 startTime/endTime 区间查询） */
export async function queryPricePage(
  params: PriceQuery,
  types: PriceTypeConfig[],
  nameMap: Map<string, string>
): Promise<{ items: PriceRow[]; total: number }> {
  const query: Record<string, unknown> = {
    current: params.current,
    pageSize: params.pageSize,
  }
  if (params.electricityType) query.electricityType = params.electricityType
  if (params.month) {
    query.startTime = params.month
    query.endTime = params.month
  }
  if (params.area) query.provinceCityNames = params.area

  const envelope = await requestBody<Record<string, any>[]>(
    `${PRICE_BASE}/selectElectricityPrice`,
    { params: query }
  )
  const rows = Array.isArray(envelope.data) ? envelope.data : []
  return {
    items: rows.map((raw) => mapPriceRow(raw, types, nameMap)),
    total: Number(envelope.total ?? rows.length ?? 0),
  }
}

/** 按 id 查询详情（编辑回填区域） */
export async function fetchElectricityPriceDetail(
  id: string,
  types: PriceTypeConfig[],
  nameMap: Map<string, string>
): Promise<null | PriceRow> {
  const data = await request<null | Record<string, any>>(
    `${PRICE_BASE}/selectElectricityPriceById/${encodeURIComponent(id)}`
  )
  return data ? mapPriceRow(data, types, nameMap) : null
}

/** 新增电价 */
export function createElectricityPrice(row: Partial<PriceRow>) {
  return requestBody<unknown>(`${PRICE_BASE}/insertElectricityPrice`, {
    method: 'POST',
    body: toPricePayload(row),
  })
}

/** 更新电价 */
export function updateElectricityPrice(id: string, row: Partial<PriceRow>) {
  return requestBody<unknown>(`${PRICE_BASE}/updateElectricityPriceById`, {
    method: 'POST',
    body: { ...toPricePayload(row), id },
  })
}

/** 删除电价（源站把 id 逗号拼接后放在 ids 里） */
export async function deleteElectricityPrices(ids: string[]) {
  const valid = ids.filter(Boolean)
  if (valid.length === 0) return null
  return requestBody<unknown>(`${PRICE_BASE}/deleteByIds`, {
    method: 'POST',
    body: { ids: valid.join(',') },
  })
}

/** 全量电价类型（接口也可按分类过滤，这里一次取全量后按分类分组） */
export async function fetchPriceTypes(): Promise<PriceTypeConfig[]> {
  const data = await request<unknown>(`${PRICE_TYPE_BASE}/listQueryAll`)
  const rows: Record<string, any>[] = Array.isArray(data)
    ? (data as Record<string, any>[])
    : []
  return rows
    .map((raw) => ({
      category: (String(raw?.electricityType ?? '') === 'UNITARY_SYSTEM_KILO_VOLT'
        ? 'UNITARY_SYSTEM_KILO_VOLT'
        : 'BINARY_SYSTEM_KILO_VOLT') as PriceCategory,
      id: String(raw?.id ?? ''),
      name: String(raw?.name ?? ''),
      sort: priceNumber(raw?.sort, 1),
      uuid: String(raw?.uuid ?? ''),
    }))
    .filter((item) => item.uuid !== '' && item.name !== '')
}

/** 新增电价类型 */
export function createElectricityType(input: {
  category: PriceCategory
  name: string
  sort: number
}) {
  return requestBody<unknown>(`${PRICE_TYPE_BASE}/insert`, {
    method: 'POST',
    body: {
      electricityType: input.category,
      name: input.name,
      sort: input.sort,
    },
  })
}

/** 更新电价类型 */
export function updateElectricityType(input: PriceTypeConfig) {
  return requestBody<unknown>(`${PRICE_TYPE_BASE}/update`, {
    method: 'POST',
    body: {
      electricityType: input.category,
      id: input.id,
      name: input.name,
      sort: input.sort,
      uuid: input.uuid,
    },
  })
}

/** 删除电价类型 */
export function deleteElectricityType(id: string) {
  return requestBody<unknown>(`${PRICE_TYPE_BASE}/delete/${encodeURIComponent(id)}`, {
    method: 'POST',
    body: {},
  })
}

/** 区域树：getAllCity 返回省 -> 市 -> 区县三级 */
export async function fetchRegionTree(): Promise<{
  nameMap: Map<string, string>
  options: RegionOption[]
  tree: RegionTreeNode[]
}> {
  const data = await request<unknown>(`${PRICE_BASE}/getAllCity`)
  const provinces: Record<string, any>[] = Array.isArray(data)
    ? (data as Record<string, any>[])
    : []

  const options: RegionOption[] = []
  const nameMap = new Map<string, string>()
  const tree: RegionTreeNode[] = []

  const build = (
    nodes: Record<string, any>[],
    parentKeys: string[],
    level: number,
    parentName: string,
    cityTitle?: string
  ): RegionTreeNode[] =>
    nodes
      .filter((node) => node && node.uuid)
      .map((node) => {
        const key = String(node.uuid)
        const title = String(node.regionname ?? '').trim()
        const fullName = `${parentName}${title}`
        const children = Array.isArray(node.children) ? node.children : []
        const nodeChildren =
          level < 3 && children.length > 0
            ? build(
                children,
                [...parentKeys, key],
                level + 1,
                fullName,
                level === 2 ? title : cityTitle
              )
            : []
        nameMap.set(key, fullName)
        options.push({
          cityTitle,
          districtTitle: level === 3 ? title : undefined,
          fullName,
          hasChildren: nodeChildren.length > 0,
          key,
          level,
          parentKeys,
          title,
        })
        return {
          children: nodeChildren.length > 0 ? nodeChildren : undefined,
          key,
          title,
        }
      })

  tree.push(...build(provinces, [], 1, ''))
  return { nameMap, options, tree }
}

/** 一次取全部（导出用） */
export function queryAllPrices(
  params: Omit<PriceQuery, 'current' | 'pageSize'>,
  types: PriceTypeConfig[],
  nameMap: Map<string, string>
) {
  return queryPricePage({ ...params, current: 1, pageSize: 1000 }, types, nameMap)
}

/* -------------------------------------------------------------------------- */
/* 上网电量结算统计（对照 power-station/pages/charge-ongrid/api.ts）           */
/* -------------------------------------------------------------------------- */

/**
 * 端点与 Vue 源项目一致（/api/aofei-energy-benefits/gridConnectionStatement）：
 * - 查询：GET  selectGridConnectionStatement（current/pageSize/settlementuuid/siteuuid/month/status/province）
 * - 生成：GET  generateGridConnectionStatement（按电站 + 月份带出电量与电费）
 * - 计算：GET  calculateElectricityCharge（按电站 + 合计电量重算电费）
 * - 新建：POST SaveGridConnectionStatement
 * - 更新：POST updateGridConnectionStatement
 * - 确认：POST confirmedStatus/{id}
 * - 批量确认：POST updateBatchConfirmedStatus（{ idList }）
 */

const ONGRID_BASE = '/api/aofei-energy-benefits/gridConnectionStatement'

export type OngridStatus = '已确认' | '未确认'

export type OngridQuery = {
  current?: number
  /** YYYY-MM */
  month?: string
  pageSize?: number
  province?: string
  settlementuuid?: string
  siteuuid?: string
  /** confirmed / unconfirmed */
  status?: string
}

export type OngridRow = {
  buyerName: string
  currentReading: number
  diffRatio: number
  id: string
  /** 统计月份 YYYY-MM */
  month: string
  netFee: number
  plantCode: string
  previousReading: number
  province: string
  /** 原站整行，更新时回传，避免丢失后端字段 */
  raw: Record<string, any>
  /** 综合倍率 */
  ratio: number
  remark: string
  sellerName: string
  settlementOrg: string
  /** 电站 uuid，生成 / 计算时使用 */
  siteUuid: string
  station: string
  status: OngridStatus | string
  supplyEnergy: number
  totalEnergy: number
  totalFee: number
}

/** 差异比例 =（合计电量 - 供电电量）/ 合计电量 */
export function computeDiffRatio(totalEnergy: number, supplyEnergy: number) {
  const total = Number(totalEnergy) || 0
  const supply = Number(supplyEnergy) || 0
  if (total <= 0) return 0
  return Number((((total - supply) / total) * 100).toFixed(2))
}

function ongridNumber(value: unknown): number {
  const num = Number(value)
  return Number.isFinite(num) ? num : 0
}

/** 接口行 -> 页面行 */
export function mapOngridRow(raw: Record<string, any>): OngridRow {
  const totalEnergy = ongridNumber(raw?.electricitysum)
  const supplyEnergy = ongridNumber(raw?.supplyelectricitysum)
  return {
    buyerName: raw?.electricitybuyer ?? '',
    currentReading: ongridNumber(raw?.currentperiodenergy),
    diffRatio:
      raw?.electricitysumratio === null || raw?.electricitysumratio === undefined
        ? computeDiffRatio(totalEnergy, supplyEnergy)
        : ongridNumber(raw.electricitysumratio),
    id: String(raw?.id ?? ''),
    month: String(raw?.statisticstime ?? '').slice(0, 7),
    netFee: ongridNumber(raw?.aftertaxelectricitycharge),
    plantCode: raw?.powerplantsn ?? '',
    previousReading: ongridNumber(raw?.priorperiodenergy),
    province: raw?.province ?? '',
    raw: raw ?? {},
    ratio: ongridNumber(raw?.multiplyingpower),
    remark: raw?.note ?? '',
    sellerName: raw?.electricitysales ?? '',
    settlementOrg: raw?.settlementOrganizationName ?? '',
    siteUuid: raw?.siteuuid ?? '',
    station: raw?.sitename ?? '-',
    status: raw?.status === 'confirmed' ? '已确认' : '未确认',
    supplyEnergy,
    totalEnergy,
    totalFee: ongridNumber(raw?.electricitycharge),
  }
}

/** 分页查询并网结算单（查询条件走服务端） */
export async function queryOngridPage(params: OngridQuery = {}) {
  const envelope = await requestBody<Record<string, any>[]>(
    `${ONGRID_BASE}/selectGridConnectionStatement`,
    {
      params: {
        current: params.current ?? 1,
        month: params.month,
        pageSize: params.pageSize ?? 10,
        province: params.province,
        settlementuuid: params.settlementuuid,
        siteuuid: params.siteuuid,
        status: params.status,
      },
    }
  )
  const rows = Array.isArray(envelope.data) ? envelope.data : []
  return {
    items: rows.map(mapOngridRow),
    total: Number(envelope.total ?? rows.length ?? 0),
  }
}

/**
 * 新建时按「电站 + 月份」生成结算单草稿（带出电量与电费）。
 * 后端返回 -1 表示该月份不可生成（如早于建站时间），用 msg 提示。
 */
export async function generateOngridStatement(params: {
  siteuuid: string
  statisticstime: string
}): Promise<{ message: string; ok: false } | { ok: true; row: OngridRow } | null> {
  const envelope = await requestBody<unknown>(
    `${ONGRID_BASE}/generateGridConnectionStatement`,
    { params }
  )
  const data = envelope.data
  if (typeof data === 'number') {
    return { message: envelope.msg ?? '该月份无法生成结算单', ok: false }
  }
  if (!data || typeof data !== 'object') return null
  return { ok: true, row: mapOngridRow(data as Record<string, any>) }
}

/** 按合计电量重算电费 */
export async function calculateOngridCharge(params: {
  electricitysum: number
  siteuuid: string
}) {
  const data = await request<null | Record<string, any>>(
    `${ONGRID_BASE}/calculateElectricityCharge`,
    { params }
  )
  return {
    netFee: ongridNumber(data?.aftertaxelectricitycharge),
    totalFee: ongridNumber(data?.electricitycharge),
  }
}

/** 新建并网结算单 */
export function saveOngridStatement(payload: Record<string, any>) {
  return requestBody<unknown>(`${ONGRID_BASE}/SaveGridConnectionStatement`, {
    method: 'POST',
    body: payload,
  })
}

/** 更新并网结算单：回传整行 + 编辑后的字段 */
export function updateOngridStatement(row: OngridRow, patch: Record<string, any>) {
  const payload: Record<string, any> = { ...row.raw, ...patch }
  payload.id = row.raw?.id ?? row.id
  return requestBody<unknown>(`${ONGRID_BASE}/updateGridConnectionStatement`, {
    method: 'POST',
    body: payload,
  })
}

/** 确认单条结算记录 */
export function confirmOngridStatement(row: OngridRow) {
  const id = String(row.raw?.id ?? row.id)
  return requestBody<unknown>(`${ONGRID_BASE}/confirmedStatus/${encodeURIComponent(id)}`, {
    method: 'POST',
    body: {},
  })
}

/** 批量确认 */
export function batchConfirmOngridStatement(ids: string[]) {
  return requestBody<unknown>(`${ONGRID_BASE}/updateBatchConfirmedStatus`, {
    method: 'POST',
    body: { idList: ids },
  })
}
