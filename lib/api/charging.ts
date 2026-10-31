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
