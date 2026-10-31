import { request, requestBody } from '@/lib/api/client'

export type StationRow = {
  address: string
  builddate: string
  chargeperson: string
  contactOwner?: string
  contactPhone?: string
  gridsupplypointvoltage: string
  id: string
  installcapacity: number
  investmentTotal?: number
  latitude?: number | string
  longitude?: number | string
  name: string
  phone: string
  powerStationCategoryName?: string
  powerstationcategory?: string
  powergenerationmode: string
  powerstationtype: string
  provincecitydistrict: string
  settlementorganizationname?: string
  siteno: string
  uuid: string
  [key: string]: unknown
}

export type StationPageParams = {
  chargeperson?: string
  current: number
  name?: string
  pageSize: number
  provincecitydistrict?: string
}

const BASE = '/api/aofei-power-station/PowerStation/power_station'

export function getStationPage(params: StationPageParams) {
  return requestBody<StationRow[]>(`${BASE}/page`, { params })
}

export function getStationDetail(id: string) {
  return request<StationRow>(`${BASE}/selectById/${id}`)
}

export function deleteStation(id: string) {
  return requestBody<unknown>(`${BASE}/deleteById/${id}`, { method: 'POST', body: {} })
}

export function syncStationDeviceSn(data: { siteUuid: string }) {
  return requestBody<unknown>(
    '/api/aofei-power-station/PowerStation/huawei_device/syncDeviceSn',
    { method: 'POST', body: data }
  )
}

export type StationCategory = {
  id: string
  name: string
  uuid: string
}

export type StationPayload = {
  address?: string
  builddate?: string
  chargeperson?: string
  contactOwner?: string
  contactPhone?: string
  gridsupplypointvoltage?: string
  installcapacity?: number
  investmentTotal?: number
  latitude?: number | string
  longitude?: number | string
  name: string
  phone?: string
  powerstationcategory?: string
  powergenerationmode?: string
  powerstationtype?: string
  provincecitydistrict?: string
  settlementorganizationname?: string
  uuid?: string
}

export function getStationCategories() {
  return request<StationCategory[]>(`${BASE}/powerstationcategory`)
}

export function addStation(data: StationPayload) {
  return requestBody<unknown>(`${BASE}/Add`, { method: 'POST', body: data })
}

export function updateStation(data: StationPayload) {
  return requestBody<unknown>(`${BASE}/update`, { method: 'POST', body: data })
}
