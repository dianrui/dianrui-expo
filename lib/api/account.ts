import { request, requestBody } from '@/lib/api/client'

export type AccountRow = {
  createBy?: string
  createTime?: string
  fullName?: string
  id: string
  phone?: string
  roleName?: string
  state?: string
  tenantName?: string
  username?: string
  validityPeriod?: string
  [key: string]: unknown
}

export type AccountRole = {
  alias?: null | string
  id: string
  name: string
  [key: string]: unknown
}

export type AccountPageParams = {
  current: number
  pageSize: number
  /**
   * The backend filters by user name through `name`; its `fullName` parameter
   * is accepted but ignored.
   */
  name?: string
  phone?: string
  /** selectAccount requires a roleId; omitting it always returns 0 rows. */
  roleId: string
  siteUuid?: string
  state?: string
  username?: string
}

export function getAccountPage(params: AccountPageParams) {
  return requestBody<AccountRow[]>('/api/aofei-system/accountManager/selectAccount', {
    params,
  })
}

export function getAccountRoles() {
  return request<AccountRole[]>('/api/aofei-system/accountManager/selectAllRole')
}

export function resetAccountPassword(id: string) {
  return requestBody<unknown>('/api/aofei-system/accountManager/resetPassword', {
    method: 'POST',
    body: { id },
  })
}

export function deleteAccount(id: string) {
  return requestBody<unknown>('/api/aofei-system/accountManager/delete', {
    method: 'POST',
    body: { id },
  })
}
