import { request } from '@/lib/api/client'

/**
 * 组串详情 / 编辑接口，与 aofeine 运维平台
 * `/PowerStation/StringDetail` 保持一致。
 */

const BASE = '/api/aofei-power-station/PowerStation/StringDetail'

export type StringDetail = {
  cellQuantity?: null | number | string
  coefficient?: null | number | string
  deviceName?: null | string
  fillFactor?: null | number | string
  gridConnectionDate?: null | string
  groupStringOrientation?: null | string
  id: string
  id2?: null | string
  maxModulePower?: null | number | string
  maxPowerTemperatureCoefficient?: null | number | string
  maxWorkTemperature?: null | number | string
  minWorkTemperature?: null | number | string
  moduleDegradationRateFromSecondYear?: null | number | string
  moduleDegradationRateInFirstYear?: null | number | string
  moduleManufacturer?: null | string
  moduleModel?: null | string
  moduleOpenCircuitVoltage?: null | number | string
  moduleQuantity?: null | number | string
  moduleShortCircuitCurrent?: null | number | string
  moduleType?: null | string
  nominalModuleEfficiency?: null | number | string
  northSouthSlope?: null | string
  openCircuitVoltageTemperatureCoefficient?: null | number | string
  optimalModuleOperatingCurrent?: null | number | string
  optimalModuleOperatingVoltage?: null | number | string
  pvIndex: string
  pvType?: null | string
  remark?: null | string
  shortCircuitCurrentTemperatureCoefficient?: null | number | string
  siteName?: null | string
  sn: string
  stringCapacity?: null | number | string
  [key: string]: unknown
}

export type DictItem = {
  code: string
  desc: string
  id?: string
}

export type DictResult = {
  valueList: DictItem[]
}

/** 单条组串详情；接口 data 为空时返回 null。 */
export function getStringDetail(id: string) {
  return request<null | StringDetail>(`${BASE}/getStringDetail`, {
    params: { id },
  })
}

/** 按字典 code 获取字典项；组串详情用 `pv_type` 翻译 pvType 文案。 */
export function getDictByKey(code: string) {
  return request<null | DictResult>(`/api/aofei-system/system/dict/getKey/${code}`)
}

/**
 * 更新单条组串详情。成功时接口在 `data` 中回显提示文案，
 * 失败时由 client 抛出 ApiError（含 401 / 500）。
 */
export function updateStringDetail(data: StringDetail) {
  return request<unknown>(`${BASE}/updateStringDetail`, {
    body: data,
    method: 'POST',
  })
}
