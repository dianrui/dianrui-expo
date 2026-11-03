import { createContext, useContext } from 'react'

type ScrollControl = {
  /** 把外壳滚动容器滚回顶部（表单校验失败时用来把错误带到视野里） */
  scrollToTop: (animated?: boolean) => void
}

const ScrollControlContext = createContext<ScrollControl | null>(null)

export const ScrollControlProvider = ScrollControlContext.Provider

export function useScrollControl() {
  return useContext(ScrollControlContext)
}
