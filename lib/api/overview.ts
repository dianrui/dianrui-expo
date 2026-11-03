import { request } from '@/lib/api/client'

/**
 * 光伏大屏（原站 `/Extend/Overview/photovoltaics2`）数据接口。
 *
 * 五个接口与原站一一对应，路径、参数、字段名全部照抄：
 * - `getRealTimePower`        实时功率 + 总/年/月/日发电量（原站 2.5 分钟轮询一次）
 * - `getStationNumberByProvince` 各省电站数量（地图打点，原站 30 分钟轮询）
 * - `getTotalData`            电站概览四宫格（电站数 / 逆变器数 / 装机容量 / 运行天数）
 * - `getEnergyMonth`          发电量历史（按天）
 * - `data_GeneratedPowerOfPowerStationList` 发电功率曲线（按 15 分钟）
 *
 * 排名与海外电站原站读的是静态 `/file/json/*.json`，已随仓库快照化，
 * 见 `lib/overview/snapshot.ts`。
 */

const STATISTIC_BASE = '/api/aofei-statistic'
const MONITOR_BASE = '/api/aofei-online-monitor'
const DIAGNOSTIC_BASE = '/api/aofei-diagnostic-analysis'

export type RealtimePower = {
  annualPowerGeneration?: number
  dailyPowerGeneration?: number
  grossPowerGeneration?: number
  monthlyPowerGeneration?: number
  power?: number
}

export type OverviewTotals = {
  /** 运行天数 */
  day?: number
  inverterNum?: number
  stationsNum?: number
  totalInstallcapacity?: number
}

export type ProvinceStat = {
  province?: string
  stationNumber?: number
}

export type EnergyMonthRow = {
  energyKwh?: number
  time?: string
}

export type PowerRow = {
  actualPower?: number
  time?: string
}

export type RankRow = {
  installCapacity?: number
  rankName?: string
  value?: number
}

export function getRealtimePower() {
  return request<RealtimePower>(`${STATISTIC_BASE}/Statistic/PowerGeneration/v2/getRealTimePower`)
}

export function getOverviewTotals() {
  return request<OverviewTotals>(`${MONITOR_BASE}/app/informations/getTotalData`)
}

export function getProvinceStats() {
  return request<ProvinceStat[]>(`${MONITOR_BASE}/onLine_monitor/PowerStation/getStationNumberByProvince`)
}

export function getEnergyMonth(date: string) {
  return request<EnergyMonthRow[]>(`${STATISTIC_BASE}/Statistic/PowerGeneration/getEnergyMonth`, {
    params: { date },
  })
}

export function getPowerList(time: string) {
  return request<PowerRow[]>(`${DIAGNOSTIC_BASE}/InverterAnalysis/data_GeneratedPowerOfPowerStationList`, {
    params: { time },
  })
}
