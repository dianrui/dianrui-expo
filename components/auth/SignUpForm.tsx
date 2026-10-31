import { Link } from 'expo-router'
import { useState } from 'react'
import { Text, XStack, YStack } from 'tamagui'

import { AuthTitle } from '@/components/auth/AuthTitle'
import { Checkbox } from '@/components/form/Checkbox'
import { AppInput } from '@/components/form/Input'
import { FormItem } from '@/components/kit/FormItem'
import { AppButton } from '@/components/ui/Button'
import { useTemplateConfig } from '@/context/TemplateConfigContext'

/** Reference `authentication.passwordStrength` copy. */
const PASSWORD_STRENGTH_TIP = '使用 8 个或更多字符，混合字母、数字和符号'

type SignUpErrors = {
  agree?: string
  confirmPassword?: string
  password?: string
  username?: string
}

/**
 * `_core/authentication/register.vue` + `AuthenticationRegister`:
 * 标题/副标题 → 账号 → 密码（强度提示）→ 确认密码 → 同意隐私政策/条款 → 注册
 * → 底部「已经有账号了? 去登录」。
 *
 * The Vue reference has no register API either (`handleSubmit` is empty), so the
 * submit keeps the same validation rules and leaves provisioning to the backend.
 */
export function SignUpForm() {
  const { brandColor } = useTemplateConfig()
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [agree, setAgree] = useState(false)
  const [errors, setErrors] = useState<SignUpErrors>({})

  const handleSubmit = () => {
    const nextErrors: SignUpErrors = {}
    if (!username.trim()) nextErrors.username = '请输入用户名'
    if (!password) nextErrors.password = '请输入密码'
    if (!confirmPassword) nextErrors.confirmPassword = '请输入密码'
    else if (confirmPassword !== password) {
      nextErrors.confirmPassword = '两次输入的密码不一致'
    }
    if (!agree) nextErrors.agree = '请同意隐私政策和条款'
    setErrors(nextErrors)
  }

  return (
    <YStack width="100%" gap={20}>
      <AuthTitle
        title="创建一个账号 🚀"
        subtitle="让您的应用程序管理变得简单而有趣"
      />

      <YStack width="100%" gap={18}>
        <FormItem label="账号" required error={errors.username}>
          <AppInput
            value={username}
            onChangeText={(value) => {
              setUsername(value)
              setErrors((prev) => ({ ...prev, username: undefined }))
            }}
            placeholder="请输入用户名"
            error={Boolean(errors.username)}
            onSubmitEditing={handleSubmit}
          />
        </FormItem>

        <FormItem
          label="密码"
          required
          error={errors.password}
          hint={PASSWORD_STRENGTH_TIP}
        >
          <AppInput
            value={password}
            onChangeText={(value) => {
              setPassword(value)
              setErrors((prev) => ({ ...prev, password: undefined }))
            }}
            secureTextEntry={!showPassword}
            placeholder="密码"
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

        <FormItem label="确认密码" required error={errors.confirmPassword}>
          <AppInput
            value={confirmPassword}
            onChangeText={(value) => {
              setConfirmPassword(value)
              setErrors((prev) => ({ ...prev, confirmPassword: undefined }))
            }}
            secureTextEntry={!showPassword}
            placeholder="确认密码"
            error={Boolean(errors.confirmPassword)}
            onSubmitEditing={handleSubmit}
          />
        </FormItem>
      </YStack>

      <YStack width="100%" gap={6}>
        <XStack width="100%" items="flex-start" gap={8}>
          <Checkbox
            checked={agree}
            onChange={(value) => {
              setAgree(value)
              if (value) setErrors((prev) => ({ ...prev, agree: undefined }))
            }}
          />
          <XStack flex={1} minW={0} items="center" flexWrap="wrap">
            <Text fontSize={14} lineHeight={22} color="$color">
              我同意
            </Text>
            <Text
              ml={4}
              fontSize={14}
              lineHeight={22}
              fontWeight="500"
              color={brandColor as never}
            >
              隐私政策 &amp; 条款
            </Text>
          </XStack>
        </XStack>
        {errors.agree ? (
          <Text fontSize={12} lineHeight={18} color="$red9">
            {errors.agree}
          </Text>
        ) : null}
      </YStack>

      <AppButton variant="primary" size="md" block onPress={handleSubmit}>
        注册
      </AppButton>

      <XStack width="100%" justify="center" items="center" gap={4} flexWrap="wrap">
        <Text fontSize={14} lineHeight={22} color="$gray10">
          已经有账号了?
        </Text>
        <Link href="/signin">
          <Text fontSize={14} lineHeight={22} fontWeight="500" color={brandColor as never}>
            去登录
          </Text>
        </Link>
      </XStack>
    </YStack>
  )
}
