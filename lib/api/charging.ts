import { requestBody } from '@/lib/api/client'

export type BillRow = {
  actualCharge?: number
  billStatus: string
  billingName: string
  createTime: string
  customerconfirmername?: null | string
  electricityCharge?: number
  id: string
  siteUuid?: string
  statisticalTime: string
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
