import { request } from '@/lib/api/client'

/**
 * 运维目标看板 API。
 *
 * 路径与 aofeine 光伏运维平台（gfgj.aofeine.com）原站保持一致：
 *   /aofei-power-station/powerStationProductionPlanning/...
 *
 * 字段命名沿用后端返回值（energyKwh 为 kWh、installcapacity 为 kWp、
 * progress 为 0~1 的完成率），由页面负责换算成 MWh / MWp 展示。
 */

const BASE = '/api/aofei-power-station/powerStationProductionPlanning'

/** 运维经理（负责人） */
export type ObjectivePanelPerson = {
  avatar?: string
  fullName: string
  id?: string
  phone?: string
  uuid?: string
}

/** 月度目标 / 完成明细 */
export type ObjectivePanelMonth = {
  energyKwh?: number
  energyKwhTarget?: number
  month?: number | string
  progress?: number
  serviceHours?: number
  serviceHoursTarget?: number
}

/** 异常因素（看板中的「情况说明」） */
export type ObjectivePanelFactor = {
  exceptionFactorDesc?: string
  remark?: string
}

/** 电站工单统计 */
export type ObjectivePanelTicket = {
  processing?: number | string
  unstarted?: number | string
  workOrderType?: string
  workOrderTypeDesc?: string
}

/** 电站节点 */
export type ObjectivePanelStation = {
  chargeperson?: string
  energyKwh?: number
  energyKwhLastYear?: number
  energyKwhTarget?: number
  factorList?: ObjectivePanelFactor[]
  installcapacity?: number
  items?: ObjectivePanelMonth[]
  numOfMonthsOnline?: number | string
  phone?: string
  progress?: number
  province?: string
  samePeriodLastYear?: number
  serviceHours?: number
  serviceHoursTarget?: number
  siteName?: string
  siteUuid?: string
  workStatisticList?: ObjectivePanelTicket[]
}

/** 省份节点 */
export type ObjectivePanelProvince = {
  energyKwh?: number
  energyKwhTarget?: number
  installcapacity?: number
  items?: ObjectivePanelStation[]
  progress?: number
  province?: string
  serviceHours?: number
  serviceHoursTarget?: number
  siteCount?: number | string
}

/** 看板整体数据 */
export type ObjectivePanelOverview = {
  avatar?: string
  chargeperson?: string
  energyKwh?: number
  energyKwhTarget?: number
  installcapacity?: number
  items?: ObjectivePanelProvince[]
  phone?: string
  progress?: number
  serviceHours?: number
  serviceHoursTarget?: number
  siteCount?: number | string
}

/** 看板查询参数 */
export type ObjectivePanelQuery = {
  chargeperson?: string
  siteName?: string
  /** 统计年份；原站仅部分年份有目标数据 */
  year?: number | string
}

/** 运维经理（负责人）列表；后端未登录时返回 401，列表为空时返回 null */
export async function getObjectivePanelPersons(): Promise<ObjectivePanelPerson[]> {
  const list = await request<ObjectivePanelPerson[] | null>(
    `${BASE}/list/responsiblePerson`,
    { params: { filtered: true } }
  )
  return Array.isArray(list) ? list.filter((item) => Boolean(item?.fullName)) : []
}

/** 运维目标看板数据（后端按运维经理返回单条记录，这里统一成数组） */
export async function getObjectivePanelStatistic(
  params: ObjectivePanelQuery
): Promise<ObjectivePanelOverview[]> {
  const list = await request<ObjectivePanelOverview[] | null>(
    `${BASE}/operationManager/statistic`,
    {
      params: {
        chargeperson: params.chargeperson,
        siteName: params.siteName,
        year: params.year,
      },
    }
  )
  return Array.isArray(list) ? list.filter((item) => Boolean(item)) : []
}

/**
 * 电站「情况说明」接口 —— 与 aofeine-yz `api/oam/powerstation/station.ts` 一致：
 *
 * - 类型字典：`/aofei-system/system/dict/getKey/abnormal_type`（`valueList`）
 * - 已有说明：`/aofei-power-station/siteExceptionFactor/list/{siteUuid}`（路径参数）
 * - 保存：`POST /aofei-power-station/siteExceptionFactor/save`，只提交有内容的行
 */
const EXCEPTION_BASE = '/api/aofei-power-station/siteExceptionFactor'
const ABNORMAL_TYPE_DICT = '/api/aofei-system/system/dict/getKey/abnormal_type'

/** 异常类型（污染 / 故障 / 纠纷） */
export type AbnormalType = {
  code: string
  desc: string
}

/** 一条电站情况说明 */
export type StationExceptionFactor = {
  exceptionFactor?: string
  exceptionFactorDesc?: string
  remark?: string
  siteUuid?: string
}

/** 字典取不到时的兜底，与参考页写死的三项一致 */
const FALLBACK_ABNORMAL_TYPES: AbnormalType[] = [
  { code: 'POLLUTION', desc: '污染' },
  { code: 'FAULT', desc: '故障' },
  { code: 'CONFLICT', desc: '纠纷' },
]

/** 异常类型字典；为空时回退到 污染 / 故障 / 纠纷 */
export async function getAbnormalTypes(): Promise<AbnormalType[]> {
  const data = await request<{ valueList?: AbnormalType[] } | null>(ABNORMAL_TYPE_DICT)
  const list = Array.isArray(data?.valueList) ? data.valueList : []
  const types = list
    .filter((item) => Boolean(item?.code) && Boolean(item?.desc))
    .map((item) => ({ code: String(item.code), desc: String(item.desc) }))
  return types.length > 0 ? types : FALLBACK_ABNORMAL_TYPES
}

/** 某电站已保存的情况说明 */
export async function getSiteExceptionFactors(
  siteUuid: string
): Promise<StationExceptionFactor[]> {
  const list = await request<StationExceptionFactor[] | null>(
    `${EXCEPTION_BASE}/list/${encodeURIComponent(siteUuid)}`
  )
  return Array.isArray(list) ? list : []
}

/** 保存电站情况说明（`items` 只含有内容的行，后端按电站整体覆盖） */
export async function saveSiteExceptionFactors(params: {
  items: Array<{
    exceptionFactor: string
    exceptionFactorDesc: string
    remark: string
    siteUuid: string
  }>
  siteUuid: string
}): Promise<void> {
  await request<unknown>(`${EXCEPTION_BASE}/save`, {
    body: params,
    method: 'POST',
  })
}
