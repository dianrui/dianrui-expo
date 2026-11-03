import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react'

export type FilterSession = {
  /** 次级页标题，默认「筛选」 */
  title?: string
  /** 筛选表单内容（页面自己的 FilterGrid） */
  content: ReactNode
  /** 从页面 actions 里解析出的「查询」回调 */
  query?: () => void
  /** 从页面 actions 里解析出的「重置」回调 */
  reset?: () => void
}

type FilterSessionContextValue = {
  session: FilterSession | null
  setSession: (session: FilterSession | null) => void
}

const FilterSessionContext = createContext<FilterSessionContextValue | null>(null)

/**
 * 手机端筛选会话。
 *
 * 列表页的 `FilterCard` 在手机上不再内联渲染筛选表单，而是把表单注册到这里，
 * 用户点「筛选」跳到 `/filters` 次级页填写，点「查询」应用后返回。
 */
export function FilterSessionProvider({ children }: { children: ReactNode }) {
  const [session, setSessionState] = useState<FilterSession | null>(null)
  const setSession = useCallback((next: FilterSession | null) => setSessionState(next), [])
  const value = useMemo<FilterSessionContextValue>(
    () => ({ session, setSession }),
    [session, setSession]
  )

  return <FilterSessionContext.Provider value={value}>{children}</FilterSessionContext.Provider>
}

export function useFilterSession() {
  return useContext(FilterSessionContext)
}

/**
 * 标记「当前渲染在筛选次级页里」。
 *
 * `FilterGrid` 在手机端默认只露 2 行并把其余收进「更多筛选」；但在筛选次级页里
 * 用户就是来填全部条件的，不该再折叠。
 */
export const FilterPageContext = createContext(false)

export function useInFilterPage() {
  return useContext(FilterPageContext)
}
