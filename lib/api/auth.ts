import { request, type AppPlatform } from '@/lib/api/client'

export type LoginResult = {
  accessToken: string
  active: boolean
  expiresIn: number
  ip: string
  isFirstLogin: boolean
  port: number
  serverIp: string
}

export type LoginDetail = {
  active: boolean
  avatar: null | string
  fullName: string
  platform: string
  role: null | string
  sex: string
  tenantName: string
  tenantUuid: string
  userId: string
  username: string
  userUuId: string
}

export function loginApi(input: {
  password: string
  platform: AppPlatform
  username: string
}) {
  return request<LoginResult>('/auth-server/doLogin', {
    method: 'POST',
    body: {
      loginType: 'sys',
      password: input.password,
      platform: input.platform,
      username: input.username,
    },
  })
}

export function logoutApi() {
  return request<unknown>('/auth-server/doLogout', { method: 'POST', body: {} })
}

export function getUserDetailApi() {
  return request<LoginDetail>('/api/aofei-manager/loginUser/getLoginDetail')
}

export function getAccessCodesApi() {
  return request<{ menuList: unknown[]; permsList: string[] }>(
    '/api/aofei-system/menu/getMenuForTree'
  )
}
