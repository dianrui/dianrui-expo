import { useEffect, useState } from 'react'
import { Platform } from 'react-native'

export type PdfObjectUrlState = {
  error: null | string
  url: null | string
}

/**
 * 取回 PDF 原件并转成可渲染的 `blob:` 地址。
 *
 * 线上的确认单 / 账单详情都是「接口取 blob → 阅读器渲染」：这里统一处理
 * objectURL 的创建与回收（卸载 / 换单据时 `revokeObjectURL`，避免内存泄漏）。
 * 原生端没有 blob URL 与 PDF 渲染，直接跳过请求。
 *
 * `load` 必须是模块级函数（如 `getEnergyConfirmationPdf`），否则每次渲染都会
 * 重新发请求。
 */
export function usePdfObjectUrl(
  id: string,
  load: (id: string) => Promise<Blob>,
  enabled = true
): PdfObjectUrlState {
  const [url, setUrl] = useState<null | string>(null)
  const [error, setError] = useState<null | string>(null)

  useEffect(() => {
    if (!enabled || !id || Platform.OS !== 'web') return
    let cancelled = false
    let objectUrl = ''
    setUrl(null)
    setError(null)
    ;(async () => {
      try {
        const blob = await load(id)
        if (cancelled) return
        objectUrl = URL.createObjectURL(blob)
        setUrl(objectUrl)
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : '原件加载失败')
      }
    })()
    return () => {
      cancelled = true
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [enabled, id, load])

  return { error, url }
}
