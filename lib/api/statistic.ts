import { requestBody } from '@/lib/api/client'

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
