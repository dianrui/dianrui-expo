import { request, requestBody } from '@/lib/api/client'

export type EmissionRow = {
  area: string
  coalReduction: number
  co2Reduction: number
  dph: number
  name: string
  time: string
  totalGeneration?: number
  treeEquivalence: number
  uuid: string
  [key: string]: unknown
}

export type EmissionParams = {
  current: number
  district?: string
  endTime: string
  granularity: 'day' | 'month' | 'year'
  pageSize: number
  startTime: string
}

export function getEmissionPage(params: EmissionParams) {
  return requestBody<EmissionRow[]>(
    '/api/aofei-statistic/Statistic/EmissionReduction/getEmissionReduction',
    { params }
  )
}

export type ProvinceStationStat = {
  inverterNum: number
  province: string
  stationNumber: number
  totalInstallcapacity: number
  [key: string]: unknown
}

export function getProvinceStationStats() {
  return request<ProvinceStationStat[]>(
    '/api/aofei-online-monitor/onLine_monitor/PowerStation/getStationNumberByProvince'
  )
}

export type CurvePoint = {
  powerStationName: string
  /** yyyyMMdd */
  time: number
  value: number
}

export function getGenerationCurve(params: {
  date?: string
  powerStationUuids: string[]
}) {
  return request<CurvePoint[][]>(
    '/api/aofei-statistic/Statistic/PowerGeneration/curve',
    { method: 'POST', body: params }
  )
}
