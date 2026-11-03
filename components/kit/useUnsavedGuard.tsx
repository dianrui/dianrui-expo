import { useNavigation } from 'expo-router'
import { useEffect, useRef, useState } from 'react'

import { ConfirmModal } from '@/components/kit/Modal'

/**
 * 未保存离开拦截。
 *
 * 表单页把「有没有改动」传进来，用户在保存前按返回 / 点侧栏跳转时，
 * 拦截本次导航并弹确认框；确认后才真正离开。
 *
 * 用法：
 * ```tsx
 * const { dialog } = useUnsavedGuard(dirty)
 * return (<>{dialog}…页面内容</>)
 * ```
 */
export function useUnsavedGuard(dirty: boolean, bypass?: { current: boolean }) {
  const navigation = useNavigation()
  const [pending, setPending] = useState<null | (() => void)>(null)
  const dirtyRef = useRef(dirty)
  dirtyRef.current = dirty

  useEffect(() => {
    const unsubscribe = navigation.addListener('beforeRemove', (event: any) => {
      if (!dirtyRef.current || bypass?.current) return
      event.preventDefault()
      setPending(() => () => navigation.dispatch(event.data.action))
    })
    return unsubscribe
  }, [bypass, navigation])

  const dialog = (
    <ConfirmModal
      open={pending !== null}
      title="放弃未保存的修改？"
      message="当前页面还有未保存的改动，离开后这些内容会丢失。"
      confirmText="放弃修改"
      cancelText="继续编辑"
      danger
      onConfirm={() => {
        const leave = pending
        setPending(null)
        leave?.()
      }}
      onCancel={() => setPending(null)}
    />
  )

  return { dialog }
}
