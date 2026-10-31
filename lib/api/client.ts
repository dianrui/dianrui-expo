import { Platform } from 'react-native'

export type AppPlatform = 'oam' | 'charging'

export type ApiEnvelope<T> = {
  code: number
  data: T
  msg?: string
  success?: boolean
  total?: number
}

export class ApiError extends Error {
  code: number
  status: number

  constructor(message: string, code: number, status = 0) {
    super(message)
    this.name = 'ApiError'
    this.code = code
    this.status = status
  }
}

let accessToken: null | string = null
let platform: AppPlatform = 'oam'
let unauthorizedHandler: (() => void) | null = null

export function setApiToken(token: null | string) {
  accessToken = token
}

export function setApiPlatform(next: AppPlatform) {
  platform = next
}

export function setUnauthorizedHandler(handler: (() => void) | null) {
  unauthorizedHandler = handler
}

function nativeOrigin(target: AppPlatform) {
  return target === 'charging'
    ? 'https://public.aofeine.com'
    : 'https://gfgj.aofeine.com'
}

/**
 * Web dev uses the local proxy in scripts/dev-proxy.cjs because the backend
 * answers CORS preflight with HTTP 500. Production web is served behind Nginx
 * (same origin), matching the Vue app's deployment.
 */
export function getApiOrigin(): string {
  const configured = process.env.EXPO_PUBLIC_API_ORIGIN?.trim()
  if (configured) return configured.replace(/\/$/, '')
  if (Platform.OS === 'web') return __DEV__ ? 'http://localhost:5320' : ''
  return nativeOrigin(platform)
}

export function buildQuery(params?: Record<string, unknown>): string {
  if (!params) return ''
  const search = new URLSearchParams()
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === '') continue
    search.set(key, String(value))
  }
  const text = search.toString()
  return text ? `?${text}` : ''
}

type RequestOptions = {
  method?: 'DELETE' | 'GET' | 'POST' | 'PUT'
  body?: unknown
  params?: Record<string, unknown>
  signal?: AbortSignal
  token?: null | string
}

async function requestEnvelope<T>(
  path: string,
  options: RequestOptions = {}
): Promise<ApiEnvelope<T>> {
  const url = `${getApiOrigin()}${path}${buildQuery(options.params)}`
  const token = options.token === undefined ? accessToken : options.token
  const headers: Record<string, string> = {
    Accept: 'application/json',
    'Accept-Language': 'zh-CN',
    'x-aofei-platform': platform,
  }
  if (options.body !== undefined) headers['Content-Type'] = 'application/json'
  if (token) headers.Authorization = token

  let response: Response
  try {
    response = await fetch(url, {
      method: options.method ?? (options.body === undefined ? 'GET' : 'POST'),
      headers,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      signal: options.signal,
    })
  } catch (error) {
    throw new ApiError(
      `网络请求失败，请检查服务是否可达：${error instanceof Error ? error.message : url}`,
      -2
    )
  }

  const text = await response.text()
  let payload: unknown = null
  try {
    payload = text ? JSON.parse(text) : null
  } catch {
    throw new ApiError(`接口返回非 JSON（HTTP ${response.status}）`, -2, response.status)
  }

  if (!response.ok) {
    const message =
      (payload as { msg?: string; message?: string } | null)?.msg ??
      (payload as { msg?: string; message?: string } | null)?.message ??
      `HTTP ${response.status}`
    throw new ApiError(message, response.status, response.status)
  }

  const envelope = payload as ApiEnvelope<T> | null
  if (!envelope || typeof envelope !== 'object' || !('code' in envelope)) {
    // Some endpoints (e.g. recommendations) return a bare object.
    return { code: 200, data: payload as T }
  }

  if (envelope.code === 401) {
    unauthorizedHandler?.()
    throw new ApiError(envelope.msg || '登录已过期，请重新登录', 401, 401)
  }
  if (envelope.code !== 0 && envelope.code !== 200) {
    throw new ApiError(envelope.msg || '请求失败', envelope.code, response.status)
  }
  return envelope
}

export async function request<T>(path: string, options?: RequestOptions): Promise<T> {
  const envelope = await requestEnvelope<T>(path, options)
  return envelope.data
}

/** Keeps pagination totals that the Vue app read via `responseReturn: 'body'`. */
export async function requestBody<T>(path: string, options?: RequestOptions) {
  return requestEnvelope<T>(path, options)
}
