import { ApiError, request, requestBody } from '@/lib/api/client'

/**
 * OAM 角色编辑 API（路径与 Vue 源站保持一致）。
 *
 * 注意：后端目前只稳定提供 selectRole（角色列表）。`GET /role/{id}` 与
 * `POST /role/save` 在演示环境返回 404，页面必须把这类失败如实展示出来，
 * 不能伪造角色详情或权限。
 */

export type RoleDetail = {
  createTime?: null | string
  handleWorkOrder?: boolean | null | number | string
  id: number | string
  menuPermissions?: null | string[]
  name: string
  remake?: null | string
  remark?: null | string
  state?: null | string
  [key: string]: unknown
}

export type RoleListRow = RoleDetail & {
  createBy?: null | string
}

export type RolePayload = {
  handleWorkOrder?: boolean
  id?: string
  menuPermissions?: string[]
  name: string
  remark?: string
}

export type RolePageParams = {
  current: number
  name?: string
  pageSize: number
}

const ROLE_BASE = '/api/aofei-system/role'

/** 角色详情，源站路径为 /aofei-system/role/{id} */
export function getRoleDetail(id: string) {
  return request<RoleDetail>(`${ROLE_BASE}/${encodeURIComponent(id)}`)
}

/** 角色列表，用于详情不可用时按 id 取回列表行 */
export function getRolePage(params: RolePageParams) {
  return requestBody<RoleListRow[]>(`${ROLE_BASE}/selectRole`, { params })
}

/** 新增 / 更新角色 */
export function saveRole(data: RolePayload) {
  return requestBody<unknown>(`${ROLE_BASE}/save`, {
    method: 'POST',
    body: data,
  })
}

/**
 * 在角色列表中按 id 查找一行。详情接口 404 时用它提供“基于列表行编辑”的
 * 回退数据；只读取列表已有字段，不推导任何权限。
 */
export async function findRoleRowById(id: string): Promise<null | RoleListRow> {
  const pageSize = 100
  let current = 1
  // selectRole 是分页接口；最多翻 20 页，避免异常 total 导致死循环。
  for (let page = 0; page < 20; page += 1) {
    const body = await getRolePage({ current, pageSize })
    const rows = body.data ?? []
    const match = rows.find((row) => String(row.id) === id)
    if (match) return match
    const total = body.total ?? 0
    if (rows.length < pageSize) return null
    if (total > 0 && current * pageSize >= total) return null
    current += 1
  }
  return null
}

/** 404 既可能表现为 HTTP status，也可能被网关包在 code 里 */
export function isNotFoundError(error: unknown): boolean {
  return error instanceof ApiError && (error.status === 404 || error.code === 404)
}

export function errorMessage(error: unknown, fallback = '请求失败，请稍后重试') {
  return error instanceof Error && error.message ? error.message : fallback
}
