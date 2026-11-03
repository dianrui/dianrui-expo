import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'

type RefreshHandler = () => Promise<unknown> | unknown

type PageRefreshContextValue = {
  /** 当前页面是否注册了刷新逻辑（没注册就不显示下拉刷新） */
  enabled: boolean
  refreshing: boolean
  reload: () => void
  register: (handler: RefreshHandler | null) => void
}

const PageRefreshContext = createContext<PageRefreshContextValue | undefined>(undefined)

/**
 * 页面级下拉刷新。
 *
 * 外壳只有一个滚动容器（`layout/AppLayout.tsx`），所以下拉刷新只能在那一层，
 * 页面通过 `usePageRefresh(load)` 把「重新拉一次数据」的函数注册上来。
 * 没注册的页面不会出现下拉手势，避免空转。
 */
export function PageRefreshProvider({ children }: { children: ReactNode }) {
  const handlerRef = useRef<RefreshHandler | null>(null)
  const [enabled, setEnabled] = useState(false)
  const [refreshing, setRefreshing] = useState(false)

  const register = useCallback((handler: RefreshHandler | null) => {
    handlerRef.current = handler
    setEnabled(Boolean(handler))
  }, [])

  const reload = useCallback(() => {
    const handler = handlerRef.current
    if (!handler || refreshing) return
    setRefreshing(true)
    void Promise.resolve()
      .then(handler)
      .catch(() => undefined)
      .finally(() => setRefreshing(false))
  }, [refreshing])

  const value = useMemo<PageRefreshContextValue>(
    () => ({ enabled, refreshing, reload, register }),
    [enabled, refreshing, reload, register]
  )

  return <PageRefreshContext.Provider value={value}>{children}</PageRefreshContext.Provider>
}

/** 外壳用：拿到刷新状态与触发器。 */
export function usePageRefreshState() {
  const ctx = useContext(PageRefreshContext)
  return ctx ?? { enabled: false, refreshing: false, reload: () => undefined, register: () => undefined }
}

/**
 * 页面用：把本页的重新加载函数注册给外壳。
 *
 * ```tsx
 * usePageRefresh(() => load(page, pageSize, filters, activeTitle))
 * ```
 *
 * 传 `undefined`（例如工具栏根本没有刷新按钮）时表示本页不支持下拉刷新。
 */
export function usePageRefresh(handler?: RefreshHandler) {
  const ctx = useContext(PageRefreshContext)
  const register = ctx?.register
  const handlerRef = useRef(handler)
  handlerRef.current = handler
  const present = Boolean(handler)

  useEffect(() => {
    if (!register) return
    if (!present) {
      register(null)
      return
    }
    register(() => handlerRef.current?.())
    return () => register(null)
  }, [present, register])
}
