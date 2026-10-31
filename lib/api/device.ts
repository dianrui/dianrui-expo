import { request, requestBody } from '@/lib/api/client'

export type DeviceType = {
  name: string
  title: string
}

export type DeviceRow = {
  alarmstate: string
  area?: string
  changeddate?: string
  createddate?: string
  esnCode?: string
  id: string
  isVirtually?: boolean
  modelname?: string
  name: string
  offlinetime?: string
  powerStationName?: string
  province?: string
  sn: string
  usagestatus?: string
  [key: string]: unknown
}

export type DevicePageParams = {
  alarmstate?: string
  current: number
  isVirtually?: boolean | string
  name?: string
  pageSize: number
  powerStationName?: string
  province?: string
  sn?: string
  title?: string
}

const BASE = '/api/aofei-power-station/PowerStation/device_management'

export function getDeviceTypes() {
  return request<DeviceType[]>(`${BASE}/dynamictype`)
}

export function getDevicePage(params: DevicePageParams) {
  return requestBody<DeviceRow[]>(`${BASE}/page`, { params })
}

export function deleteDevice(id: string) {
  return requestBody<unknown>(`${BASE}/deleteById/${id}`, { method: 'POST', body: {} })
}

export type DeviceDetail = {
  dynamicValueVOs?: Array<{
    fieldId: string
    id: string
    objectId: string
    value?: string
  }>
  photovoltaicDeviceVO: DeviceRow
}

export function getDeviceDetail(id: string) {
  return request<DeviceDetail>(`${BASE}/selectById/${id}`)
}
