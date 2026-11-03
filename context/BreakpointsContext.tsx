import { createContext, useContext, useMemo, type ReactNode } from 'react'
import { useWindowDimensions } from 'react-native'

import { PHONE_MAX_WIDTH, TABLET_MAX_WIDTH } from '@/theme/layout'

export type BreakpointTier = 'sm' | 'md' | 'lg'

type BreakpointsContextValue = {
  tier: BreakpointTier
  isPhone: boolean
  isTablet: boolean
  isDesktop: boolean
}

const BreakpointsContext = createContext<BreakpointsContextValue | undefined>(undefined)

function tierFor(width: number): BreakpointTier {
  if (width < PHONE_MAX_WIDTH) return 'sm'
  if (width < TABLET_MAX_WIDTH) return 'md'
  return 'lg'
}

/**
 * 全站唯一的断点来源。
 *
 * 之前每个组件各自 `useWindowDimensions()`（全项目 112 处），安卓键盘弹出把窗口
 * 高度改掉时会让整棵树跟着重渲染。这里只在**档位**变化时才更新 context，
 * 像素级变化不会传给任何订阅者。
 */
export function BreakpointsProvider({ children }: { children: ReactNode }) {
  const { width } = useWindowDimensions()
  const tier = tierFor(width)

  const value = useMemo<BreakpointsContextValue>(
    () => ({
      tier,
      isPhone: tier === 'sm',
      isTablet: tier === 'md',
      isDesktop: tier === 'lg',
    }),
    [tier]
  )

  return <BreakpointsContext.Provider value={value}>{children}</BreakpointsContext.Provider>
}

/**
 * 读取当前断点档位。没有 Provider 时按窗口宽度自行计算，保证单独渲染的
 * 组件（如登录页）不会抛错。
 */
export function useBreakpoints(): BreakpointsContextValue {
  const ctx = useContext(BreakpointsContext)
  const { width } = useWindowDimensions()
  const fallbackTier = tierFor(width)

  return useMemo<BreakpointsContextValue>(() => {
    if (ctx) return ctx
    return {
      tier: fallbackTier,
      isPhone: fallbackTier === 'sm',
      isTablet: fallbackTier === 'md',
      isDesktop: fallbackTier === 'lg',
    }
  }, [ctx, fallbackTier])
}

/** 只关心“是不是手机”时的简写。 */
export function useIsPhone() {
  return useBreakpoints().isPhone
}
