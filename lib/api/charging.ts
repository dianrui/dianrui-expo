import { request, requestBody } from '@/lib/api/client'

export type BillRow = {
  actualCharge?: number
  billStatus: string
  billingName: string
  createTime: string
  customerconfirmername?: null | string
  discountChargeFlat?: number
  discountChargePeak?: number
  discountChargeSum?: number
  discountChargeTip?: number
  discountChargeValley?: number
  electricityCharge?: number
  electricityChargeFlat?: number
  electricityChargePeak?: number
  electricityChargeTip?: number
  electricityChargeValley?: number
  energyId?: string
  id: string
  reasonsForRejection?: null | string
  saveElectricityFlat?: number
  saveElectricityPeak?: number
  saveElectricitySum?: number
  saveElectricityTip?: number
  saveElectricityValley?: number
  siteUuid?: string
  statisticalTime: string
  [key: string]: unknown
}

export type BillDetail = {
  billStatus?: string
  checkTime?: string
  checkUsername?: string
  createName?: string
  createTime?: string
  energyId?: string
  energyName?: string
  isUpload?: boolean
  siteName?: string
  statisticalTime?: string
  [key: string]: unknown
}

export function getBillPage(params: {
  billingState?: string
  current: number
  endTime?: string
  pageSize: number
  startTime?: string
}) {
  return requestBody<BillRow[]>('/api/aofei-energy-benefits/billing/selectBilling', {
    method: 'POST',
    body: params,
  })
}

export function getBillDetail(id: string) {
  return request<BillDetail>(
    `/api/aofei-energy-benefits/billing/selectBillingById/${encodeURIComponent(id)}`
  )
}

export type EnergyRow = {
  alarm?: number
  billStatus?: string
  checkStatus: string
  checkTime?: string
  checkUsername?: string
  createTime?: string
  diff?: number | string
  id: string
  monthElectricityConsumption?: number | string
  monthGenerateElectricity?: number | string
  monthOnGridEnergy?: number | string
  name: string
  siteName: string
  statisticalTime: string
  [key: string]: unknown
}

export function getEnergyPage(params: {
  checkStatus?: string
  current: number
  endTime?: string
  pageSize: number
  startTime?: string
}) {
  return requestBody<EnergyRow[]>(
    '/api/aofei-energy-benefits/energyConfirmation/selectEnergyConfirmation',
    { method: 'POST', body: params }
  )
}

export type EnergyGauge = {
  currentRealityElectricDays?: number
  electricityStatisticsList?: Array<Record<string, unknown>>
  inverterEnergy?: number | string
  recordList?: Array<Record<string, unknown>>
  settlementType?: string
  [key: string]: unknown
}

export function getEnergyGauge(id: string) {
  return request<EnergyGauge>(
    '/api/aofei-energy-benefits/energyConfirmation/showGaugeEnergy',
    { params: { id } }
  )
}

export type GridConnectionRow = {
  electricitybuyer?: null | string
  electricitybuyercompany?: null | string
  electricitybuyercompanycode?: null | string
  electricitysales?: null | string
  id: string
  powerplantsn?: null | string
  powerusersn?: null | string
  siteuuid?: null | string
  sitename?: null | string
  taxrate?: null | number | string
  [key: string]: unknown
}

export function getGridConnectionPage(params: {
  current: number
  pageSize: number
  siteUuid?: string
}) {
  return requestBody<GridConnectionRow[]>(
    '/api/aofei-energy-benefits/gridConnection/selectGridConnection',
    { params }
  )
}
