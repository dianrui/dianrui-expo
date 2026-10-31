import { requestBody } from '@/lib/api/client'

export type UnusualStringRow = {
  area?: string
  broken?: number
  devName?: string
  diodeFault?: number
  diff?: number
  firstSeen?: string
  fullServiceHours?: number
  lastSeen?: string
  lowEfficiency?: number
  lowEfficiencyShade?: number
  shade?: number
  siteName: string
  stringName: string
  voltageAbnormal?: number
  workAbnormal?: number
  [key: string]: unknown
}

export function getUnusualStringPage(params: {
  area?: string
  areaLevel: string
  current: number
  pageSize: number
  siteName?: string
  unit: string
}) {
  return requestBody<UnusualStringRow[]>(
    '/api/aofei-diagnostic-analysis/PowerStationAnalysis/v2/getUnusualString',
    { params }
  )
}
