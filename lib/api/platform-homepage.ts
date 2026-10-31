import { request } from '@/lib/api/client'

/**
 * 国内首页（电站管理 / 平台首页）API。
 *
 * 路径与原站 gfgj.aofeine.com 的 `/PowerStation/platformHomepage` 保持一致：
 * 原站进入页面即实时查询 `/statistics` 与 `/progress*`，并每 30 分钟刷新一次；
 * 这里沿用同样的取值方式，避免用静态快照导致「当年发电量 / 当月发电量」
 * 等数字与原站不一致。
 */

const BASE = '/api/aofei-power-station/powerStationProductionPlanning'

export type HomeAccuracy = 'MONTH' | 'YEAR'

/** 顶部指标（电量单位 kWh、装机容量 kWp、达成率 0~1） */
export type HomeStatisticsRow = {
  energyKwh?: number | string
  energyKwhAsOfToday?: number | string
  energyKwhCurrentAsOfToday?: number | string
  energyKwhMonth?: number | string
  energyKwhMonthAsOfToday?: number | string
  energyKwhMonthCurrentAsOfToday?: number | string
  installcapacity?: number | string
  progressAsOfToday?: number | string
  progressMonthAsOfToday?: number | string
  stationNum?: number | string
}

/** 全国省市看板的一行（一个省份） */
export type HomeProvinceRow = {
  energyKwh?: number | string
  energyKwhAsOfToday?: number | string
  energyKwhAsOfTodayServiceHours?: number | string
  energyKwhCurrentAsOfToday?: number | string
  energyKwhCurrentAsOfTodayServiceHours?: number | string
  id?: number | string
  installcapacity?: number | string
  month?: string
  progressAsOfToday?: number | string
  province?: string
  serviceHours?: number | string
  stationNum?: number | string
}

/** 运维经理看板的一行（一个运维经理） */
export type HomeManagerRow = {
  differenceTotal?: number | string
  energyKwh?: number | string
  energyKwhAsOfToday?: number | string
  energyKwhCurrentAsOfToday?: number | string
  fullName?: string
  generalTotal?: number | string
  goodTotal?: number | string
  id?: number | string
  installcapacity?: number | string
  niceTotal?: number | string
  noPowerGenerationTotal?: number | string
  normalTotal?: number | string
  progressAsOfToday?: number | string
  stationNum?: number | string
  uuid?: string
}

/** 省份下钻后的电站明细 */
export type HomeSiteRow = {
  energyKwh?: number | string
  energyKwhAsOfToday?: number | string
  energyKwhAsOfTodayServiceHours?: number | string
  energyKwhCurrentAsOfToday?: number | string
  energyKwhCurrentAsOfTodayServiceHours?: number | string
  id?: number | string
  installcapacity?: number | string
  month?: string
  progressAsOfToday?: number | string
  serviceHours?: number | string
  siteName?: string
  siteUuid?: string
}

export type HomeProgressQuery = {
  accuracy: HomeAccuracy
  /** 统计月份，格式 YYYY-MM；年视图忽略 */
  month?: string
}

/** 后端 month 参数按「当月第一天」查询，如 2026-10 → 2026-10-01 */
function monthParam(query: HomeProgressQuery) {
  if (query.accuracy !== 'MONTH') return undefined
  return query.month ? `${query.month}-01` : undefined
}

function rowsOf<T>(list: T[] | null) {
  return Array.isArray(list) ? list.filter((item) => Boolean(item)) : []
}

/** 顶部指标：电站数量、装机容量、当年 / 当月目标与发电量、达成率 */
export async function getHomeStatistics(): Promise<HomeStatisticsRow> {
  const data = await request<HomeStatisticsRow | null>(`${BASE}/statistics`)
  return data && typeof data === 'object' ? data : {}
}

/** 全国省市发电看板 */
export async function getHomeProvinceProgress(
  query: HomeProgressQuery
): Promise<HomeProvinceRow[]> {
  const list = await request<HomeProvinceRow[] | null>(`${BASE}/progress`, {
    params: { accuracy: query.accuracy, month: monthParam(query) },
  })
  return rowsOf(list)
}

/** 运维经理看板 */
export async function getHomeManagerProgress(
  query: HomeProgressQuery
): Promise<HomeManagerRow[]> {
  const list = await request<HomeManagerRow[] | null>(`${BASE}/progress/operationManager`, {
    params: { accuracy: query.accuracy, month: monthParam(query) },
  })
  return rowsOf(list)
}

/** 省份下钻：该省范围内的电站达成明细 */
export async function getHomeSiteProgress(
  query: HomeProgressQuery & { province: string }
): Promise<HomeSiteRow[]> {
  const list = await request<HomeSiteRow[] | null>(`${BASE}/progress/site`, {
    params: {
      accuracy: query.accuracy,
      month: monthParam(query),
      province: query.province,
    },
  })
  return rowsOf(list)
}
