import { useEffect, useState } from 'react'

/**
 * 会话级页面状态：切页 / 切 tab 回来时保留筛选条件等轻量状态。
 *
 * 只存在内存里（App 重启即清空），避免把临时筛选写进本地存储造成「上次的
 * 过滤条件莫名其妙还在」。滚动位置由 `layout/AppLayout.tsx` 单独记忆。
 */
const store = new Map<string, unknown>()

export function useSessionState<T>(key: string, initial: T) {
  const [value, setValue] = useState<T>(() =>
    store.has(key) ? (store.get(key) as T) : initial
  )

  useEffect(() => {
    store.set(key, value)
  }, [key, value])

  return [value, setValue] as const
}
