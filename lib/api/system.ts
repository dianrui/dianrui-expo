import { request, requestBody } from '@/lib/api/client'

export type DictKeyRow = {
  chargeDate?: null | string
  chargePerson?: null | string
  children?: unknown
  code: string
  createPerson?: string
  createdDate?: string
  desc: string
  disabled: boolean | string
  id: number | string
  [key: string]: unknown
}

export type DictValueRow = {
  chargeDate?: string
  chargePerson?: string
  code: string
  defaulted: boolean | null | string
  desc: string
  disabled: boolean | string
  id: number | string
  keyId: string
  remark?: string
  sort: number
  [key: string]: unknown
}

export function getDictKeys() {
  return request<DictKeyRow[]>('/api/aofei-system/system/dict/getKey', {
    params: { current: 1, pageSize: 1000 },
  })
}

export function getDictValuePage(params: {
  code?: string
  current: number
  desc?: string
  keyId: string
  pageSize: number
}) {
  return requestBody<DictValueRow[]>('/api/aofei-system/system/dict/getValue', {
    params,
  })
}

export type LoginLogRow = {
  errorMsg?: null | string
  fullName: string
  loginIp: string
  loginTime: string
  loginType: string
  loginUsername: string
  state: string
  tenantName: string
  [key: string]: unknown
}

export function getLoginLogPage(params: {
  current: number
  fullName?: string
  loginType?: string
  loginUsername?: string
  pageSize: number
}) {
  return requestBody<LoginLogRow[]>('/api/aofei-system/loginLog/selectLoginLog', {
    params,
  })
}

export type RoleRow = {
  createTime: string
  id: string
  name: string
  remake?: null | string
  remark?: null | string
  state?: string
  [key: string]: unknown
}

export function getRolePage(params: {
  current: number
  name?: string
  pageSize: number
}) {
  return requestBody<RoleRow[]>('/api/aofei-system/role/selectRole', { params })
}

export function deleteRole(id: string) {
  return requestBody<unknown>('/api/aofei-system/role/delete', {
    method: 'POST',
    body: { id },
  })
}

export type SettlementOrganBank = {
  account: string
  bankName?: string
  bankType: string
  [key: string]: unknown
}

export type SettlementOrganRow = {
  code: string
  createdDate: string
  createrName: string
  id: string
  name: string
  number: string
  organParentName?: string
  organizationAccountDOList?: SettlementOrganBank[]
  submitter?: null | string
  taxpayerNum?: string
  [key: string]: unknown
}

export function getSettlementOrganPage(params: {
  current: number
  name?: string
  pageSize: number
}) {
  return requestBody<SettlementOrganRow[]>(
    '/api/aofei-system/SettlementOrgan/selectOrgan',
    { params }
  )
}

export type ActionLogRow = {
  errorMsg?: null | string
  method: string
  operIp: string
  operName: string
  operParam?: null | string
  operTime: string
  status: number | string
  title: string
  [key: string]: unknown
}

export function getActionLogPage(params: {
  current: number
  operName?: string
  pageSize: number
  status?: string
  title?: string
}) {
  return requestBody<ActionLogRow[]>('/api/aofei-system/log/selectLog', {
    params,
  })
}
