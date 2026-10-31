import { request, requestBody } from '@/lib/api/client'

/**
 * 电站分析（源：`views/oam/analysis/powerstation/index.vue`）
 *
 * 接口路径与 aofeine `/api` 网关保持一致，全部为 GET + query：
 * 用 POST 会被后端判为 405，因此这里只用 query 参数。
 */

/** 区域 / 电站发电分析行（`GET /PowerStation/health/area/page`） */
export type StationAnalysisRow = {
  /** 统计月份，形如 `2026-10` */
  month: string
  siteName: string
  provincecitydistrict: string
  areaHour: number
  /** 装机容量，单位 kWp */
  installcapacity: number
  /** 发电量，单位 kWh */
  powerGeneration: number
  /** 有效利用小时数，单位 h */
  fullLoadHour: number
  exceptionPowerGeneration: number
  lastCleanDate: string
  finalHealth: number
  DoYouRecommendCleaning: string
  id?: string
  [key: string]: unknown
}

export type StationAnalysisParams = {
  current: number
  pageSize: number
  /**
   * 统计周期：按年为 `YYYY`，按月 / 按日为 `YYYY-MM`（原站日期选择器同样只取到月）。
   * 缺省时不按周期过滤。
   */
  month?: string
  /** 电站名称，原站为下拉选中的电站名，后端按名称匹配 */
  siteName?: string
}

/**
 * 电站分析分页查询（保留 envelope 顶层的 `total`）。
 * 原站：`GET /aofei-power-station/PowerStation/health/area/page?current&pageSize&month&siteName`
 */
export function getAreaPage(params: StationAnalysisParams) {
  return requestBody<StationAnalysisRow[]>(
    '/api/aofei-power-station/PowerStation/health/area/page',
    { params }
  )
}

/** 逆变器发电曲线（`GET /InverterAnalysis/data_GeneratedPower`） */
export type InverterChart = {
  time: string[]
  theoreticalPower: number[]
  actualPower: number[]
  powerRatio?: number[]
  stringCurrentDispersion?: number[]
  transferEfficiency?: number[]
}

function todayText() {
  const now = new Date()
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const day = String(now.getDate()).padStart(2, '0')
  return `${now.getFullYear()}-${month}-${day}`
}

/**
 * 逆变器发电曲线。
 *
 * 原站契约：`sn=<设备SN>&time=yyyy-MM-dd`
 * - 缺 `time` 会返回 `code:-1 时间类型不能为空`；
 * - `sn` 为空时后端返回 `data: []`（原站页面缺少设备选择器，所以一直是空的），
 *   因此这里把非对象的返回值统一归一成 `null`，页面只处理有/无曲线两种情况。
 */
export async function getInverterChart(params?: { sn?: string; time?: string }) {
  const data = await request<InverterChart | InverterChart[] | null>(
    '/api/aofei-diagnostic-analysis/InverterAnalysis/data_GeneratedPower',
    { params: { sn: '', time: todayText(), ...params } }
  )
  if (!data || Array.isArray(data)) return null
  return data
}
