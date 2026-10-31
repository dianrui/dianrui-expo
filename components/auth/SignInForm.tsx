import { useState } from 'react'
import { Pressable } from 'react-native'
import { Text, XStack, YStack } from 'tamagui'

import { AppInput } from '@/components/form/Input'
import { Label } from '@/components/form/Label'
import { AppButton } from '@/components/ui/Button'
import { useAuth } from '@/context/AuthContext'
import { useTemplateConfig } from '@/context/TemplateConfigContext'
import type { AppPlatform } from '@/lib/api/client'
import {
  DEFAULT_CREDENTIALS,
  type DefaultCredential,
} from '@/lib/auth/defaultCredentials'
import { error as errorPalette } from '@/theme/colors'

const PLATFORMS: Array<{ label: string; value: AppPlatform }> = [
  { label: '光伏运维平台', value: 'oam' },
  { label: '光伏营账平台', value: 'charging' },
]

export function SignInForm() {
  const { clearError, error, signIn } = useAuth()
  const { brandColor } = useTemplateConfig()
  const [platform, setPlatform] = useState<AppPlatform>('oam')
  const [credentials, setCredentials] = useState<Record<AppPlatform, DefaultCredential>>(() => ({
    oam: { ...DEFAULT_CREDENTIALS.oam },
    charging: { ...DEFAULT_CREDENTIALS.charging },
  }))
  const [showPassword, setShowPassword] = useState(false)
  const [submitting, setSubmitting] = useState(false)

  const { username, password } = credentials[platform]

  const updateCredential = (field: keyof DefaultCredential, value: string) => {
    setCredentials((prev) => ({
      ...prev,
      [platform]: { ...prev[platform], [field]: value },
    }))
  }

  const selectPlatform = (next: AppPlatform) => {
    if (next === platform) return
    setPlatform(next)
    setShowPassword(false)
    clearError()
  }

  const handleSubmit = async () => {
    if (submitting || !username.trim() || !password) return
    setSubmitting(true)
    try {
      await signIn({ password, platform, username: username.trim() })
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <YStack width="100%" maxW={420} self="center" gap="$5">
      <YStack gap="$2">
        <Text fontSize={28} fontWeight="600" color="$color" letterSpacing={-0.4}>
          登录 Dianrui
        </Text>
        <Text fontSize={14} color="$gray10">
          选择平台后将自动填入对应的默认账号
        </Text>
      </YStack>

      <YStack gap="$3">
        <Label>平台</Label>
        <XStack gap="$2" flexWrap="wrap">
          {PLATFORMS.map((item) => {
            const active = platform === item.value
            return (
              <Pressable key={item.value} onPress={() => selectPlatform(item.value)}>
                <XStack
                  px={14}
                  py={10}
                  rounded={8}
                  borderWidth={1}
                  borderColor={(active ? brandColor : '$borderColor') as any}
                  bg={(active ? '$blue3' : '$background') as any}
                  items="center"
                >
                  <Text fontSize={13} fontWeight="500" color="$color">
                    {item.label}
                  </Text>
                </XStack>
              </Pressable>
            )
          })}
        </XStack>
        <Text fontSize={12} color="$gray9">
          已填入默认账号，可直接登录，也可修改为其他账号。
        </Text>
      </YStack>

      <YStack gap="$4">
        <YStack>
          <Label>
            账号 <Text color={errorPalette[500] as any}>*</Text>
          </Label>
          <AppInput
            value={username}
            onChangeText={(value) => updateCredential('username', value)}
            placeholder="手机号 / 用户名"
            keyboardType="default"
          />
        </YStack>

        <YStack>
          <Label>
            密码 <Text color={errorPalette[500] as any}>*</Text>
          </Label>
          <XStack position="relative" width="100%">
            <YStack flex={1}>
              <AppInput
                value={password}
                onChangeText={(value) => updateCredential('password', value)}
                secureTextEntry={!showPassword}
                placeholder="请输入密码"
                paddingRight={56}
              />
            </YStack>
            <Pressable
              onPress={() => setShowPassword((value) => !value)}
              style={{ position: 'absolute', right: 14, top: 12 }}
            >
              <Text color="$gray10" fontSize={13}>
                {showPassword ? '隐藏' : '显示'}
              </Text>
            </Pressable>
          </XStack>
        </YStack>

        {error ? (
          <YStack
            rounded={8}
            borderWidth={1}
            borderColor={errorPalette[500] as any}
            bg={'$red2' as any}
            px={12}
            py={10}
          >
            <Text fontSize={13} color={errorPalette[500] as any}>
              {error}
            </Text>
          </YStack>
        ) : null}

        <XStack justify="center" width="100%">
          <AppButton variant="primary" size="md" onPress={handleSubmit} disabled={submitting}>
            {submitting ? '登录中…' : '登录'}
          </AppButton>
        </XStack>

        <Text text="center" fontSize={12} color="$gray9">
          登录即代表你已获得 aofeine 平台授权。Token 有效期 24 小时。
        </Text>
      </YStack>
    </YStack>
  )
}
