import { requestBody } from '@/lib/api/client'

/**
 * 区域分析（源：`views/oam/analysis/area/index.vue`）
 *
 * 原站接口为 GET + query：
 * `GET /aofei-power-station/PowerStation/health/area/page?current&pageSize&month&siteName&regionName`
 * 用 POST 会被网关判为 405，因此这里只传 query。
 */

/** 区域分析行（`AreaRow`） */
export type AreaRow = {
  /** 统计月份，形如 `2026-10` */
  month: string
  siteName: string
  /** 所在地区（省-市-区） */
  provincecitydistrict: string
  /** 地区日均满发小时数，单位 h */
  areaHour: number
  /** 装机容量，单位 kWp */
  installcapacity: number
  /** 发电量，单位 kWh */
  powerGeneration: number
  /** 当月实际满发小时数，单位 h */
  fullLoadHour: number
  /** 补偿电量，单位 kWh（源列名 exceptionPowerGeneration） */
  exceptionPowerGeneration: number
  /** 上次清洗时间 */
  lastCleanDate: string
  /** 电站健康度 */
  finalHealth: number
  /** 是否建议清洗，后端返回 `是` / `否` */
  DoYouRecommendCleaning: string
  id?: string
  [key: string]: unknown
}

export type AreaPageParams = {
  current: number
  pageSize: number
  /** 统计月份，`YYYY-MM`；留空表示不限月份 */
  month?: string
  /** 所在地区，后端按地区名称匹配 */
  regionName?: string
  /** 电站名称，后端按名称匹配 */
  siteName?: string
}

/**
 * 区域分析分页查询（保留 envelope 顶层的 `total`）。
 *
 * 已知证据：demo 租户调用返回 `200 / { code: 200, total: 0, data: [] }`，
 * 因此页面必须能正确展示空态，不能伪造行数据。
 */
export function getAreaPage(params: AreaPageParams) {
  return requestBody<AreaRow[]>(
    '/api/aofei-power-station/PowerStation/health/area/page',
    { params }
  )
}
