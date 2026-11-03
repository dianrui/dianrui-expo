import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react'

import type { StationChoice } from '@/components/StationSelectModal'

export type StationSelectSession = {
  /** 候选电站（页面级一次加载） */
  stations: StationChoice[]
  loading?: boolean
  error?: null | string
  /** 回填的已选电站 */
  value?: StationChoice[]
  multiple?: boolean
  max?: number
  onConfirm: (picked: StationChoice[]) => void
}

type StationSelectContextValue = {
  session: StationSelectSession | null
  setSession: (session: StationSelectSession | null) => void
}

const StationSelectContext = createContext<StationSelectContextValue | null>(null)

/**
 * 手机端「选择电站」会话。
 *
 * 原来是一个弹窗，手机上改成 `/select-station` 次级页：点字段登记候选列表与
 * 回调，跳到页面里搜索/勾选，确定后回写并返回。
 */
export function StationSelectProvider({ children }: { children: ReactNode }) {
  const [session, setSessionState] = useState<StationSelectSession | null>(null)
  const setSession = useCallback((next: StationSelectSession | null) => setSessionState(next), [])
  const value = useMemo(() => ({ session, setSession }), [session, setSession])
  return <StationSelectContext.Provider value={value}>{children}</StationSelectContext.Provider>
}

export function useStationSelect() {
  return useContext(StationSelectContext)
}
