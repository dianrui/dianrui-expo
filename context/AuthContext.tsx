import AsyncStorage from '@react-native-async-storage/async-storage'
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'

import {
  getAccessCodesApi,
  getUserDetailApi,
  loginApi,
  logoutApi,
  type LoginDetail,
} from '@/lib/api/auth'
import {
  setApiPlatform,
  setApiToken,
  setUnauthorizedHandler,
  type AppPlatform,
} from '@/lib/api/client'

const TOKEN_KEY = 'dianrui.api.token'
const PLATFORM_KEY = 'dianrui.api.platform'
const USER_KEY = 'dianrui.api.user'

export type SessionUser = {
  avatar: string
  fullName: string
  platform: string
  role: null | string
  tenantName: string
  userId: string
  username: string
}

type AuthStatus = 'loading' | 'signedIn' | 'signedOut'

type AuthContextValue = {
  clearError: () => void
  error: null | string
  platform: AppPlatform
  /** 登录页切换「登录平台」：站点名称、请求平台头随选中项即时切换。 */
  selectPlatform: (platform: AppPlatform) => void
  signIn: (input: {
    password: string
    platform: AppPlatform
    username: string
  }) => Promise<boolean>
  signOut: () => Promise<void>
  status: AuthStatus
  user: null | SessionUser
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined)

function toSessionUser(detail: LoginDetail): SessionUser {
  return {
    avatar: detail.avatar ?? '',
    fullName: detail.fullName || detail.username,
    platform: detail.platform,
    role: detail.role,
    tenantName: detail.tenantName,
    userId: detail.userId,
    username: detail.username,
  }
}

async function readStoredUser(): Promise<null | SessionUser> {
  try {
    const raw = await AsyncStorage.getItem(USER_KEY)
    return raw ? (JSON.parse(raw) as SessionUser) : null
  } catch {
    return null
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<AuthStatus>('loading')
  const [user, setUser] = useState<null | SessionUser>(null)
  const [platform, setPlatform] = useState<AppPlatform>('oam')
  const [error, setError] = useState<null | string>(null)

  const clearSession = useCallback(async () => {
    setApiToken(null)
    setUser(null)
    setStatus('signedOut')
    await AsyncStorage.multiRemove([TOKEN_KEY, USER_KEY])
  }, [])

  useEffect(() => {
    setUnauthorizedHandler(() => {
      void clearSession()
    })
    return () => setUnauthorizedHandler(null)
  }, [clearSession])

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      const entries = await AsyncStorage.multiGet([TOKEN_KEY, PLATFORM_KEY, USER_KEY])
      const stored = Object.fromEntries(entries) as Record<string, null | string>
      const token = stored[TOKEN_KEY]
      const savedPlatform: AppPlatform = stored[PLATFORM_KEY] === 'charging' ? 'charging' : 'oam'

      setApiPlatform(savedPlatform)
      setPlatform(savedPlatform)

      if (!token) {
        if (!cancelled) setStatus('signedOut')
        return
      }

      setApiToken(token)
      const cachedUser = await readStoredUser()
      if (cachedUser && !cancelled) {
        setUser(cachedUser)
        setStatus('signedIn')
      }

      try {
        const detail = await getUserDetailApi()
        if (cancelled) return
        const nextUser = toSessionUser(detail)
        setUser(nextUser)
        setStatus('signedIn')
        await AsyncStorage.setItem(USER_KEY, JSON.stringify(nextUser))
      } catch {
        if (cancelled) return
        // Keep the cached session on transient network failures; clear only when
        // the token was rejected (the client already handles 401).
        if (!cachedUser) {
          await clearSession()
        }
      } finally {
        await getAccessCodesApi().catch(() => null)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [clearSession])

  /**
   * 登录页只选平台、还没提交账号密码时也要生效：站点名称（电睿营账平台 /
   * 电睿运维平台）与请求平台头立刻跟随选择，并记住，下次打开仍是这个平台。
   */
  const selectPlatform = useCallback((next: AppPlatform) => {
    setPlatform(next)
    setApiPlatform(next)
    void AsyncStorage.setItem(PLATFORM_KEY, next).catch(() => null)
  }, [])

  const signIn = useCallback(
    async (input: { password: string; platform: AppPlatform; username: string }) => {
      setError(null)
      setPlatform(input.platform)
      setApiPlatform(input.platform)
      try {
        const result = await loginApi(input)
        if (!result?.accessToken) {
          throw new Error('登录接口未返回 accessToken')
        }
        setApiToken(result.accessToken)
        const detail = await getUserDetailApi()
        const nextUser = toSessionUser(detail)
        await AsyncStorage.multiSet([
          [TOKEN_KEY, result.accessToken],
          [PLATFORM_KEY, input.platform],
          [USER_KEY, JSON.stringify(nextUser)],
        ])
        setUser(nextUser)
        setStatus('signedIn')
        return true
      } catch (err) {
        setApiToken(null)
        setStatus('signedOut')
        await AsyncStorage.multiRemove([TOKEN_KEY, USER_KEY])
        setError(err instanceof Error ? err.message : '登录失败，请稍后重试')
        return false
      }
    },
    []
  )

  const signOut = useCallback(async () => {
    await logoutApi().catch(() => null)
    await clearSession()
  }, [clearSession])

  const value = useMemo<AuthContextValue>(
    () => ({
      clearError: () => setError(null),
      error,
      platform,
      selectPlatform,
      signIn,
      signOut,
      status,
      user,
    }),
    [error, platform, selectPlatform, signIn, signOut, status, user]
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const context = useContext(AuthContext)
  if (!context) throw new Error('useAuth must be used within AuthProvider')
  return context
}
