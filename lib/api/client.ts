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

/** 弱网兜底：15 秒没有响应就中止，避免页面无限转圈。 */
const REQUEST_TIMEOUT_MS = 15000
/** 幂等请求（GET）失败后自动重试一次，地铁 / 电梯里断一下不必让用户手动重来。 */
const RETRYABLE_ATTEMPTS = 2
const RETRY_DELAY_MS = 400

function delay(ms: number) {
  return new Promise<void>((resolve) => setTimeout(resolve, ms))
}

/**
 * 带超时的 fetch。
 *
 * 同时兼容调用方传入的 `signal`（切页 / 卸载时的取消）：任一方 abort 都会
 * 中止请求，调用方取消不会被误报成超时。
 */
async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number,
  externalSignal?: AbortSignal
) {
  const controller = new AbortController()
  let timedOut = false
  const onExternalAbort = () => controller.abort()
  if (externalSignal) {
    if (externalSignal.aborted) controller.abort()
    else externalSignal.addEventListener('abort', onExternalAbort)
  }
  const timer = setTimeout(() => {
    timedOut = true
    controller.abort()
  }, timeoutMs)

  try {
    return await fetch(url, { ...init, signal: controller.signal })
  } catch (error) {
    if (timedOut) {
      throw Object.assign(new Error('timeout'), { name: 'TimeoutError' })
    }
    throw error
  } finally {
    clearTimeout(timer)
    externalSignal?.removeEventListener('abort', onExternalAbort)
  }
}

async function requestEnvelope<T>(
  path: string,
  options: RequestOptions = {}
): Promise<ApiEnvelope<T>> {
  const url = `${getApiOrigin()}${path}${buildQuery(options.params)}`
  const token = options.token === undefined ? accessToken : options.token
  const method = options.method ?? (options.body === undefined ? 'GET' : 'POST')
  const headers: Record<string, string> = {
    Accept: 'application/json',
    'Accept-Language': 'zh-CN',
    'x-aofei-platform': platform,
  }
  if (options.body !== undefined) headers['Content-Type'] = 'application/json'
  if (token) headers.Authorization = token

  const attempts = method === 'GET' ? RETRYABLE_ATTEMPTS : 1
  let response: Response | null = null
  let lastError: unknown = null

  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      response = await fetchWithTimeout(
        url,
        {
          method,
          headers,
          body: options.body === undefined ? undefined : JSON.stringify(options.body),
        },
        REQUEST_TIMEOUT_MS,
        options.signal
      )
      break
    } catch (error) {
      lastError = error
      if (options.signal?.aborted) break
      if (attempt < attempts) await delay(RETRY_DELAY_MS * attempt)
    }
  }

  if (!response) {
    const errorName = (lastError as { name?: string } | null)?.name
    if (options.signal?.aborted) {
      throw new ApiError('请求已取消', -3)
    }
    if (errorName === 'TimeoutError') {
      throw new ApiError(`请求超时（${REQUEST_TIMEOUT_MS / 1000} 秒），请检查网络后重试`, -2)
    }
    throw new ApiError(
      `网络请求失败，请检查服务是否可达：${
        lastError instanceof Error ? lastError.message : url
      }`,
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

/* -------------------------------------------------------------------------- */
/* 文件上传 / 下载                                                            */
/* -------------------------------------------------------------------------- */

/** 待上传的文件：Web 端带 `file`（File），原生端只有本地 `uri`。 */
export type UploadAsset = {
  file?: File
  mimeType?: string
  name: string
  uri: string
}

function authHeaders(extra?: Record<string, string>) {
  const headers: Record<string, string> = {
    Accept: 'application/json',
    'Accept-Language': 'zh-CN',
    'x-aofei-platform': platform,
    ...extra,
  }
  if (accessToken) headers.Authorization = accessToken
  return headers
}

function envelopeData<T>(payload: unknown, status: number): T {
  const envelope = payload as ApiEnvelope<T> | null
  if (!envelope || typeof envelope !== 'object' || !('code' in envelope)) {
    return payload as T
  }
  if (envelope.code === 401) {
    unauthorizedHandler?.()
    throw new ApiError(envelope.msg || '登录已过期，请重新登录', 401, 401)
  }
  if (envelope.code !== 0 && envelope.code !== 200) {
    throw new ApiError(envelope.msg || '请求失败', envelope.code, status)
  }
  return envelope.data
}

/**
 * 上传单张图片（multipart，字段名 `files`）。
 * 返回 `{ [附件 id]: 访问地址 }`，与源站 `/aofei-system/system/attachment/upload/image` 一致。
 */
export async function uploadImageFile(
  path: string,
  asset: UploadAsset
): Promise<Record<string, string>> {
  const form = new FormData()
  if (Platform.OS === 'web') {
    const file = asset.file ?? (await (await fetch(asset.uri)).blob())
    form.append('files', file, asset.name)
  } else {
    form.append(
      'files',
      {
        name: asset.name,
        type: asset.mimeType ?? 'image/jpeg',
        uri: asset.uri,
      } as unknown as Blob
    )
  }

  let response: Response
  try {
    response = await fetchWithTimeout(
      `${getApiOrigin()}${path}`,
      {
        method: 'POST',
        headers: authHeaders(),
        body: form,
      },
      // 上传比普通请求慢，超时放宽到 60 秒
      60000
    )
  } catch (error) {
    const timedOut = (error as { name?: string } | null)?.name === 'TimeoutError'
    throw new ApiError(
      timedOut
        ? '上传超时，请检查网络后重试'
        : `上传失败，请检查网络：${error instanceof Error ? error.message : path}`,
      -2
    )
  }

  const text = await response.text()
  let payload: unknown = null
  try {
    payload = text ? JSON.parse(text) : null
  } catch {
    throw new ApiError(`上传接口返回非 JSON（HTTP ${response.status}）`, -2, response.status)
  }
  if (!response.ok) {
    const message =
      (payload as { msg?: string } | null)?.msg ?? `上传失败（HTTP ${response.status}）`
    throw new ApiError(message, response.status, response.status)
  }
  return envelopeData<Record<string, string>>(payload, response.status)
}

/** 下载二进制文件（用于导出 xlsx；Web 端使用）。 */
export async function downloadFile(path: string, params?: Record<string, unknown>) {
  let response: Response
  try {
    response = await fetchWithTimeout(
      `${getApiOrigin()}${path}${buildQuery(params)}`,
      { headers: authHeaders() },
      60000
    )
  } catch (error) {
    const timedOut = (error as { name?: string } | null)?.name === 'TimeoutError'
    throw new ApiError(
      timedOut
        ? '下载超时，请检查网络后重试'
        : `下载失败，请检查网络：${error instanceof Error ? error.message : path}`,
      -2
    )
  }
  if (!response.ok) {
    throw new ApiError(`下载失败（HTTP ${response.status}）`, response.status, response.status)
  }
  return response.blob()
}
