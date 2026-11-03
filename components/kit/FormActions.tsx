import { useEffect, type ReactNode } from 'react'
import { XStack } from 'tamagui'

import { useBreakpoints } from '@/context/BreakpointsContext'
import { usePageActions } from '@/context/PageActionsContext'

export type FormActionsProps = {
  children: ReactNode
  /** 桌面端对齐方式，默认右对齐 */
  align?: 'between' | 'right'
}

/**
 * 表单底部操作条。
 *
 * - 桌面：保持原来的行内右对齐；
 * - 手机：把按钮交给 `layout/PageActionsBar` 固定在底部导航之上，
 *   页面里不再渲染（避免长表单要滚到底才能保存）。
 */
export function FormActions({ children, align = 'right' }: FormActionsProps) {
  const { isPhone } = useBreakpoints()
  const ctx = usePageActions()
  const setActions = ctx?.setActions

  useEffect(() => {
    if (!setActions || !isPhone) return
    setActions(children)
    return () => setActions(null)
  }, [children, isPhone, setActions])

  if (isPhone) return null

  return (
    <XStack
      width="100%"
      justify={align === 'between' ? 'space-between' : 'flex-end'}
      items="center"
      gap={8}
      flexWrap="wrap"
    >
      {children}
    </XStack>
  )
}
