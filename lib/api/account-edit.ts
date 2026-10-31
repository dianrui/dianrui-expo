import { request } from '@/lib/api/client'

/**
 * OAM 账号新增 / 编辑接口。
 *
 * 路径与 Vue 源项目 `src/api/oam/system` 保持一致：
 * - 详情：GET  /aofei-system/accountManager/{id}
 * - 保存：POST /aofei-system/accountManager/save
 * - 电站选项：GET /aofei-system/accountManager/stationOptions
 * - 角色列表：GET /aofei-system/role/selectRole
 */

export type AccountRoleOption = {
  alias?: null | string
  id: string
  name: string
  [key: string]: unknown
}

export type AccountStationOption = {
  city?: null | string
  district?: null | string
  name: string
  province?: null | string
  uuid?: null | string
  [key: string]: unknown
}

export type AccountDetail = {
  areaPermissions?: string[] | null
  blockedStations?: string[] | null
  description?: null | string
  fullName?: null | string
  gender?: null | string
  id?: null | string
  jobNumber?: null | string
  outsideStations?: string[] | null
  password?: null | string
  phone?: null | string
  position?: null | string
  roleName?: null | string
  roleNames?: string[] | null
  serviceExpireDate?: null | string
  serviceExpireType?: null | string
  state?: null | string
  username?: null | string
  validityPeriod?: null | string
  [key: string]: unknown
}

export type AccountSavePayload = {
  areaPermissions?: string[]
  blockedStations?: string[]
  description?: string
  fullName?: string
  gender?: string
  id?: string
  jobNumber?: string
  outsideStations?: string[]
  password?: string
  phone?: string
  position?: string
  /** 后端按逗号分隔的角色名保存 */
  roleName?: string
  roleNames?: string[]
  serviceExpireDate?: string
  serviceExpireType?: string
  state?: string
  username?: string
  validityPeriod?: string
}

const ACCOUNT_BASE = '/api/aofei-system/accountManager'

/** 账号详情（编辑态初始化表单） */
export function getAccountDetail(id: string) {
  return request<AccountDetail>(`${ACCOUNT_BASE}/${encodeURIComponent(id)}`)
}

/** 区域权限外授权 / 内屏蔽可选的电站 */
export function getAccountStationOptions() {
  return request<AccountStationOption[]>(`${ACCOUNT_BASE}/stationOptions`)
}

/** 可选角色（与源项目一致：角色分页接口取前 100 条） */
export function getAccountRoles() {
  return request<AccountRoleOption[]>('/api/aofei-system/role/selectRole', {
    params: { current: 1, pageSize: 100 },
  })
}

/** 新增 / 更新账号 */
export function saveAccount(data: AccountSavePayload) {
  return request<AccountDetail | null>(`${ACCOUNT_BASE}/save`, {
    method: 'POST',
    body: data,
  })
}
