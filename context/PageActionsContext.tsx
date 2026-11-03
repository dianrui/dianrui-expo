import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react'

type PageActionsContextValue = {
  /** 当前页面注册的吸底操作条内容（无则为 null） */
  actions: ReactNode | null
  setActions: (node: ReactNode | null) => void
}

const PageActionsContext = createContext<PageActionsContextValue | null>(null)

/**
 * 页面级吸底操作条。
 *
 * 手机长表单的「取消 / 保存」原本放在内容最末尾，要滚到底才能点到。
 * 这里让页面把操作按钮注册给外壳，由外壳渲染在底部导航之上，
 * 滚动区域自动让出高度，不需要页页都做绝对定位。
 */
export function PageActionsProvider({ children }: { children: ReactNode }) {
  const [actions, setActionsState] = useState<ReactNode | null>(null)
  const setActions = useCallback((node: ReactNode | null) => setActionsState(node), [])
  const value = useMemo<PageActionsContextValue>(
    () => ({ actions, setActions }),
    [actions, setActions]
  )

  return <PageActionsContext.Provider value={value}>{children}</PageActionsContext.Provider>
}

export function usePageActions() {
  return useContext(PageActionsContext)
}
