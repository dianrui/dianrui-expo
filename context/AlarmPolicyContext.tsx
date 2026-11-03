import AsyncStorage from '@react-native-async-storage/async-storage'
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

/**
 * 设备告警策略（白名单 / 最低告警级别）
 *
 * 后端目前没有白名单、告警阈值接口；策略先保存在本机（AsyncStorage），
 * 用于前端告警派单列表的过滤。后端告警服务接入后，把 `load` / `persist`
 * 换成服务端读写即可，页面与调用方无需改动。
 */

export type AlarmLevel = '紧急' | '重要' | '忽略'
export type MinAlarmLevel = '全部' | AlarmLevel

export type DeviceAlarmPolicy = {
  /** 设备 SN（唯一键） */
  sn: string
  /** 加入白名单后不再显示该设备的告警 */
  whitelisted: boolean
  /** 最低告警级别：低于该级别的告警不展示 */
  minLevel: MinAlarmLevel
  /** 不可抗力 / 豁免原因 */
  reason?: string
  updatedAt: string
}

type PolicyMap = Record<string, DeviceAlarmPolicy>

type AlarmPolicyContextValue = {
  getPolicy: (sn: string) => DeviceAlarmPolicy | null
  isWhitelisted: (sn: string) => boolean
  loading: boolean
  policies: PolicyMap
  removePolicy: (sn: string) => void
  /** 该设备是否应隐藏此级别的告警 */
  shouldSuppress: (sn: null | string | undefined, level?: null | string) => boolean
  upsertPolicy: (
    policy: Omit<DeviceAlarmPolicy, 'updatedAt'> & { updatedAt?: string }
  ) => void
}

const STORAGE_KEY = 'dianrui.alarm.policies.v1'

/** 级别排序：紧急 > 重要 > 忽略 */
const LEVEL_RANK: Record<AlarmLevel, number> = {
  紧急: 3,
  重要: 2,
  忽略: 1,
}

const AlarmPolicyContext = createContext<AlarmPolicyContextValue | undefined>(undefined)

function normalizeLevel(value?: null | string): AlarmLevel | null {
  const text = String(value ?? '').trim()
  if (!text) return null
  if (/紧急|urgent|critical/i.test(text)) return '紧急'
  if (/重要|important|major/i.test(text)) return '重要'
  if (/忽略|ignore|minor|一般|普通|提示|次要/i.test(text)) return '忽略'
  return null
}

function parsePolicies(raw: null | string): PolicyMap {
  if (!raw) return {}
  try {
    const parsed = JSON.parse(raw) as unknown
    if (!parsed || typeof parsed !== 'object') return {}
    const result: PolicyMap = {}
    for (const [sn, value] of Object.entries(parsed as Record<string, unknown>)) {
      if (!value || typeof value !== 'object') continue
      const item = value as Partial<DeviceAlarmPolicy>
      if (!item.sn) continue
      result[String(item.sn)] = {
        minLevel:
          item.minLevel === '紧急' || item.minLevel === '重要' || item.minLevel === '忽略'
            ? item.minLevel
            : '全部',
        reason: item.reason,
        sn: String(item.sn),
        updatedAt: String(item.updatedAt ?? ''),
        whitelisted: Boolean(item.whitelisted),
      }
    }
    return result
  } catch {
    return {}
  }
}

export function AlarmPolicyProvider({ children }: { children: ReactNode }) {
  const [policies, setPolicies] = useState<PolicyMap>({})
  const [loading, setLoading] = useState(true)
  const policiesRef = useRef<PolicyMap>({})

  useEffect(() => {
    let cancelled = false
    AsyncStorage.getItem(STORAGE_KEY)
      .then((raw) => {
        if (cancelled) return
        const next = parsePolicies(raw)
        policiesRef.current = next
        setPolicies(next)
      })
      .catch(() => null)
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [])

  const commit = useCallback((next: PolicyMap) => {
    policiesRef.current = next
    setPolicies(next)
    void AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(next)).catch(() => null)
  }, [])

  const upsertPolicy = useCallback(
    (input: Omit<DeviceAlarmPolicy, 'updatedAt'> & { updatedAt?: string }) => {
      const policy: DeviceAlarmPolicy = {
        ...input,
        sn: String(input.sn),
        updatedAt: input.updatedAt ?? new Date().toISOString(),
      }
      commit({ ...policiesRef.current, [policy.sn]: policy })
    },
    [commit]
  )

  const removePolicy = useCallback(
    (sn: string) => {
      const next = { ...policiesRef.current }
      delete next[sn]
      commit(next)
    },
    [commit]
  )

  const getPolicy = useCallback(
    (sn: string) => policies[sn] ?? null,
    [policies]
  )

  const isWhitelisted = useCallback(
    (sn: string) => Boolean(policies[sn]?.whitelisted),
    [policies]
  )

  const shouldSuppress = useCallback(
    (sn: null | string | undefined, level?: null | string) => {
      if (!sn) return false
      const policy = policies[sn]
      if (!policy) return false
      if (policy.whitelisted) return true
      if (!policy.minLevel || policy.minLevel === '全部') return false
      const normalized = normalizeLevel(level)
      if (!normalized) return false
      return LEVEL_RANK[normalized] < LEVEL_RANK[policy.minLevel]
    },
    [policies]
  )

  const value = useMemo<AlarmPolicyContextValue>(
    () => ({
      getPolicy,
      isWhitelisted,
      loading,
      policies,
      removePolicy,
      shouldSuppress,
      upsertPolicy,
    }),
    [getPolicy, isWhitelisted, loading, policies, removePolicy, shouldSuppress, upsertPolicy]
  )

  return <AlarmPolicyContext.Provider value={value}>{children}</AlarmPolicyContext.Provider>
}

export function useAlarmPolicy() {
  const context = useContext(AlarmPolicyContext)
  if (!context) {
    throw new Error('useAlarmPolicy 必须在 AlarmPolicyProvider 内使用')
  }
  return context
}
