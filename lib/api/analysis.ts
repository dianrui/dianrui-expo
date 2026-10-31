import { request, requestBody, type ApiEnvelope } from '@/lib/api/client'

export type AreaSiteNode = {
  children?: AreaSiteNode[]
  id: string
  mustCount?: number
  parentuuid: string
  path: string
  pathDesc: string
  regionname: string
  suggestCount?: number
  uuid: string
}

export type CleaningRow = {
  countEndTime: string
  id: string
  installcapacity: number
  lastCleanTime: string
  lossEnergyTotal: number
  lossIncomeTotal: number
  pollute: number
  priceEnergy: number
  priceTotalClean: number
  provincecitydistrict: string
  recommendCleaning: boolean
  siteName: string
  siteUuid: string
  suggestCleaned: string
  [key: string]: unknown
}

export type CleaningSummary = {
  installCapacity: number
  lossEnergyTotal: number
  pollute: number
  recommendedCount: number
}

export type CleaningDailyRow = {
  achievementRate?: string
  cleaned?: boolean
  countEndTime: string
  date?: string
  dateCleaned?: boolean
  energyKwh?: number
  id: string
  installcapacity?: number | string
  lastCleanTime?: string
  lossEnergy?: number
  lossEnergyTotal?: number
  lossIncome?: number
  lossIncomeTotal?: number
  pollute?: number
  priceEnergy?: number | string
  priceTotalClean?: number | string
  siteName?: string
  siteUuid: string
  suggestCleaned?: string
  [key: string]: unknown
}

export type CleaningSetting = {
  installCapacity: number
  lossEnergy: number
  lossEnergyTotal: number
  month: string
  priceEnergy: number
  priceTotalClean: number
  siteUuid: string
}

export type CleaningPvString = {
  achievementRate: string
  cleanType: string
  cleanTypeDesc: string
  id: string
  pollute: number
  pvIndex: string
  stringPolluteLevel?: number | string
  [key: string]: unknown
}

export type CleaningPvGroup = {
  itemList: CleaningPvString[]
  name: string
  sn: string
}

export type CleaningSiteReport = {
  conclusion?: Record<string, unknown>
  date?: string
  diagnosisDetails?: string
  generalDiagnosticOutline?: string
  response?: unknown
  review?: string
  [key: string]: unknown
}

export type CleaningRegionItem = {
  capacity: number
  cleanEnergy: number
  cost: number
  energy: number
  profitEnergy: number
  siteName: string
  [key: string]: unknown
}

export type CleaningRegionReport = {
  capacity?: number
  city?: null | string
  cleanEnergy?: number
  cost?: number
  energy?: number
  generalDiagnosticOutline?: string
  items?: CleaningRegionItem[]
  profitEnergy?: number
  province?: string
  [key: string]: unknown
}

export function getAreaSiteTree(params: { endDate: string }) {
  return request<AreaSiteNode[]>('/api/aofei-power-station/dayMppt/getAreaSiteTree', {
    params,
  })
}

/** Returns a map of siteUuid -> recommendation label; handles a bare object. */
export async function getCleaningRecommendations(params: { date: string }) {
  const body = await request<Record<string, string> | { data: Record<string, string> }>(
    '/api/aofei-weather/ai/getRecommendationsGroup',
    { params }
  )
  if (body && typeof body === 'object' && 'data' in body) {
    return (body.data ?? {}) as Record<string, string>
  }
  return (body ?? {}) as Record<string, string>
}

export function getCleaningSummary(params: {
  date?: string
  keyword?: string
  regionName?: string
}) {
  return request<CleaningSummary>('/api/aofei-power-station/powerStationPollute/count', {
    params,
  })
}

export function getCleaningAreaPage(params: {
  current?: number
  date?: string
  pageSize?: number
  regionName?: string
}) {
  return requestBody<CleaningRow[]>(
    '/api/aofei-power-station/powerStationPollute/page/area',
    { params }
  )
}

export function getCleaningDailyPage(params: {
  endDate: string
  siteUuid: string
  startDate: string
}) {
  return requestBody<CleaningDailyRow[]>('/api/aofei-power-station/dayMppt/site/page', {
    params: { current: 1, pageSize: 9999, ...params },
  })
}

export function getCleaningPvDetail(params: {
  endDate: string
  siteUuid: string
  startDate: string
}) {
  return requestBody<CleaningPvGroup[]>('/api/aofei-power-station/dayMppt/pv/detail', {
    params,
  })
}

export function getCleaningSetting(params: { siteUuid: string }) {
  return request<CleaningSetting | null>(
    '/api/aofei-power-station/powerStationPollute/getSetting',
    { params }
  )
}

export function getCleaningSiteReport(params: { date: string; siteUuid: string }) {
  return request<CleaningSiteReport | null>('/api/aofei-weather/ai/getReport', { params })
}

export function getCleaningRegionReport(params: {
  city?: string
  date: string
  province: string
}) {
  return request<CleaningRegionReport | null>('/api/aofei-weather/ai/getReport/region', {
    params,
  })
}

export type CleaningPageBody<Row> = ApiEnvelope<Row[]>
