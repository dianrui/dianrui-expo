import { request, requestBody } from '@/lib/api/client'

export type StringDeviceRow = {
  deviceName: string
  siteName: string
  sn: string
  usageStatus?: string
  uuid: string
  [key: string]: unknown
}

export type StringDetailItem = {
  id: string
  maxModulePower?: null | number | string
  moduleOpenCircuitVoltage?: null | number | string
  moduleQuantity?: null | number | string
  moduleShortCircuitCurrent?: null | number | string
  optimalModuleOperatingCurrent?: null | number | string
  optimalModuleOperatingVoltage?: null | number | string
  pvIndex: string
  stringCapacity?: null | number | string
  [key: string]: unknown
}

export function getStringDevicePage(params: {
  current: number
  pageSize: number
  sn?: string
  uuid?: string
}) {
  return requestBody<StringDeviceRow[]>(
    '/api/aofei-power-station/PowerStation/StringDetail/getDeviceList',
    { params }
  )
}

export function getStringDetailList(sn: string) {
  return request<StringDetailItem[]>(
    '/api/aofei-power-station/PowerStation/StringDetail/v2/getStringDetailList',
    { params: { sn } }
  )
}
