import { request, requestBody } from '@/lib/api/client'

/**
 * 运维目标报表 API。
 *
 * 路径与 aofeine 光伏运维平台（gfgj.aofeine.com）原站保持一致：
 *   /aofei-power-station/powerStationProductionPlanning/...
 */

const BASE = '/api/aofei-power-station/powerStationProductionPlanning'

/** 运维经理（负责人） */
export type ObjectiveResponsiblePerson = {
  avatar: string
  fullName: string
  id: string
  phone?: string
  uuid: string
  [key: string]: unknown
}

/** 报表查询参数 */
export type ObjectiveTargetQuery = {
  chargeperson?: string
  current?: number
  pageSize?: number
  siteName?: string
  /** 统计年份；原站仅部分年份有目标数据 */
  year?: number | string
}

/**
 * 报表行。
 *
 * 除下面列出的年度字段外，后端还会返回 1-12 月的明细字段：
 * `energyKwhMonth{n}` / `energyKwhCurrentMonth{n}` / `progressMonth{n}`，
 * 因此保留索引签名以便按月份动态取值。
 */
export type ObjectiveTargetRow = {
  chargeperson?: string
  costPerWatt?: number
  energyKwh?: number
  energyKwhCurrentAsOfToday?: number
  energyKwhCurrentAsOfTodayServiceHours?: number
  id?: string
  installcapacity?: number
  investmentTotal?: number
  numOfMonthsOnline?: number | string
  progressAsOfToday?: number
  serviceHours?: number
  siteName?: string
  [key: string]: unknown
}

/** 运维经理（负责人）列表 */
export function getObjectivePersons() {
  return request<ObjectiveResponsiblePerson[]>(
    `${BASE}/list/responsiblePerson`,
    { params: { filtered: true } }
  )
}

/** 运维目标报表查询（保留 total） */
export function getObjectiveTargetPage(params: ObjectiveTargetQuery) {
  return requestBody<ObjectiveTargetRow[]>(`${BASE}/pageTarget`, {
    params: {
      current: 1,
      pageSize: 9999,
      ...params,
    },
  })
}
