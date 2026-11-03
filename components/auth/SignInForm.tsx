import AsyncStorage from '@react-native-async-storage/async-storage'
import { useEffect, useRef, useState } from 'react'
import { Text, XStack, YStack } from 'tamagui'

import { AuthTitle } from '@/components/auth/AuthTitle'
import { Checkbox } from '@/components/form/Checkbox'
import { AppInput } from '@/components/form/Input'
import { AppSelect } from '@/components/form/Select'
import { FormItem } from '@/components/kit/FormItem'
import { AppButton } from '@/components/ui/Button'
import { useAuth } from '@/context/AuthContext'
import type { AppPlatform } from '@/lib/api/client'
import { PLATFORM_LABELS, useSiteBrand } from '@/lib/brand'
import {
  DEFAULT_CREDENTIALS,
  type DefaultCredential,
} from '@/lib/auth/defaultCredentials'

/** Reference `PLATFORM_OPTIONS` order: 营账 (charging) first, 运维 (oam) second. */
const PLATFORM_OPTIONS: Array<{ label: string; value: AppPlatform }> = [
  { label: PLATFORM_LABELS.charging, value: 'charging' },
  { label: PLATFORM_LABELS.oam, value: 'oam' },
]

/** Vue reference stores the remembered account under this key. */
const REMEMBER_ME_KEY = 'REMEMBER_ME_USERNAME'

type SignInErrors = {
  password?: string
  username?: string
}

/**
 * `_core/authentication/login.vue` + `AuthenticationLogin`:
 * 标题/副标题 → 登录平台 → 账号 → 密码 → 记住账号 → 登录。
 * 登录接口、平台切换与默认账号逻辑沿用 `@/context/AuthContext`。
 */
export function SignInForm() {
  const {
    clearError,
    error,
    platform: storedPlatform,
    selectPlatform,
    signIn,
  } = useAuth()
  const { siteName } = useSiteBrand()
  const [platform, setPlatform] = useState<AppPlatform>(storedPlatform)
  const [credentials, setCredentials] = useState<
    Record<AppPlatform, DefaultCredential>
  >(() => ({
    oam: { ...DEFAULT_CREDENTIALS.oam },
    charging: { ...DEFAULT_CREDENTIALS.charging },
  }))
  const [rememberMe, setRememberMe] = useState(false)
  const passwordRef = useRef<{ focus: () => void }>(null)
  const [showPassword, setShowPassword] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [errors, setErrors] = useState<SignInErrors>({})

  const { password, username } = credentials[platform]

  // Same behaviour as the Vue page: restore the remembered account on mount.
  useEffect(() => {
    let cancelled = false
    AsyncStorage.getItem(REMEMBER_ME_KEY)
      .then((saved) => {
        if (cancelled || !saved) return
        setRememberMe(true)
        setCredentials((prev) => ({
          ...prev,
          [storedPlatform]: { ...prev[storedPlatform], username: saved },
        }))
      })
      .catch(() => null)
    return () => {
      cancelled = true
    }
  }, [storedPlatform])

  const updateCredential = (field: keyof DefaultCredential, value: string) => {
    setCredentials((prev) => ({
      ...prev,
      [platform]: { ...prev[platform], [field]: value },
    }))
    setErrors((prev) => ({ ...prev, [field]: undefined }))
  }

  const handlePlatformChange = (next: string) => {
    const value = next as AppPlatform
    if (value === platform) return
    setPlatform(value)
    // 站点名称（电睿营账平台 / 电睿运维平台）跟着登录平台切换。
    selectPlatform(value)
    setShowPassword(false)
    clearError()
  }

  const handleSubmit = async () => {
    if (submitting) return

    const nextErrors: SignInErrors = {}
    if (!username.trim()) nextErrors.username = '请输入手机号'
    if (!password) nextErrors.password = '请输入密码'
    setErrors(nextErrors)
    if (nextErrors.username || nextErrors.password) return

    // Remember before the request, matching the Vue store (a failed login keeps
    // the remembered account so the next attempt is prefilled).
    void AsyncStorage.setItem(
      REMEMBER_ME_KEY,
      rememberMe ? username.trim() : ''
    ).catch(() => null)

    setSubmitting(true)
    try {
      await signIn({ password, platform, username: username.trim() })
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <YStack width="100%" gap={20}>
      <AuthTitle title={siteName} subtitle="两个平台共用账号体系，请按所属平台登录" />

      <YStack width="100%" gap={18}>
        <FormItem label="登录平台" required>
          <AppSelect
            options={PLATFORM_OPTIONS}
            value={platform}
            placeholder="请选择登录平台"
            onChange={handlePlatformChange}
          />
        </FormItem>

        <FormItem label="账号" required error={errors.username}>
          <AppInput
            value={username}
            onChangeText={(value) => updateCredential('username', value)}
            placeholder="请输入手机号"
            keyboardType="phone-pad"
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="username"
            returnKeyType="next"
            error={Boolean(errors.username)}
            onSubmitEditing={() => passwordRef.current?.focus()}
          />
        </FormItem>

        <FormItem label="密码" required error={errors.password}>
          <AppInput
            value={password}
            onChangeText={(value) => updateCredential('password', value)}
            inputRef={passwordRef}
            secureTextEntry={!showPassword}
            placeholder="密码"
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="current-password"
            returnKeyType="done"
            error={Boolean(errors.password)}
            onSubmitEditing={handleSubmit}
            suffix={
              <XStack
                items="center"
                cursor="pointer"
                onPress={() => setShowPassword((value) => !value)}
                pressStyle={{ opacity: 0.6 }}
                aria-label="切换密码显示"
              >
                <Text fontSize={12} color="$gray10">
                  {showPassword ? '隐藏' : '显示'}
                </Text>
              </XStack>
            }
          />
        </FormItem>
      </YStack>

      <XStack width="100%" items="center" justify="space-between">
        <Checkbox label="记住账号" checked={rememberMe} onChange={setRememberMe} />
      </XStack>

      {error ? (
        <YStack
          width="100%"
          rounded={8}
          borderWidth={1}
          borderColor="$red9"
          bg="$red5"
          px={12}
          py={10}
        >
          <Text fontSize={13} lineHeight={20} color="$red9">
            {error}
          </Text>
        </YStack>
      ) : null}

      <AppButton
        variant="primary"
        size="md"
        block
        loading={submitting}
        onPress={handleSubmit}
      >
        登录
      </AppButton>
    </YStack>
  )
}
