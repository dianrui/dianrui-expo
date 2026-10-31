import { useState } from 'react'
import { useWindowDimensions } from 'react-native'
import { XStack, YStack } from 'tamagui'

import { AppInput } from '@/components/form/Input'
import { FormItem } from '@/components/kit/FormItem'
import { Alert } from '@/components/ui/Alert'
import { AppButton } from '@/components/ui/Button'

type PasswordErrors = {
  confirm?: string
  next?: string
  old?: string
}

/**
 * 「修改密码」页签，对应参考页 `_core/profile/password-setting.vue`：
 * 旧密码 / 新密码 / 确认密码 + 「更新密码」，确认密码需与新密码一致。
 * 密码修改接口未接入，校验通过后只提示，不伪造成功。
 */
export function PasswordSetting() {
  const { width } = useWindowDimensions()
  const horizontal = width >= 768

  const [oldPassword, setOldPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [errors, setErrors] = useState<PasswordErrors>({})
  const [notice, setNotice] = useState(false)

  const handleSubmit = () => {
    const next: PasswordErrors = {}
    if (!oldPassword) next.old = '请输入旧密码'
    if (!newPassword) next.next = '请输入新密码'
    if (!confirmPassword) {
      next.confirm = '请再次输入新密码'
    } else if (confirmPassword !== newPassword) {
      next.confirm = '两次输入的密码不一致'
    }
    setErrors(next)
    if (Object.keys(next).length > 0) {
      setNotice(false)
      return
    }
    setNotice(true)
  }

  return (
    // 参考页给密码表单加了 `w-1/3`，这里用 maxW 保持「密码表单窄于内容卡」的结构
    <YStack width="100%" maxW={520} gap={16}>
      <FormItem label="旧密码" horizontal={horizontal} labelWidth={130} error={errors.old}>
        <AppInput
          value={oldPassword}
          onChangeText={(value) => {
            setOldPassword(value)
            setErrors((prev) => ({ ...prev, old: undefined }))
          }}
          placeholder="请输入旧密码"
          secureTextEntry
        />
      </FormItem>

      <FormItem label="新密码" horizontal={horizontal} labelWidth={130} error={errors.next}>
        <AppInput
          value={newPassword}
          onChangeText={(value) => {
            setNewPassword(value)
            setErrors((prev) => ({ ...prev, next: undefined }))
          }}
          placeholder="请输入新密码"
          secureTextEntry
        />
      </FormItem>

      <FormItem label="确认密码" horizontal={horizontal} labelWidth={130} error={errors.confirm}>
        <AppInput
          value={confirmPassword}
          onChangeText={(value) => {
            setConfirmPassword(value)
            setErrors((prev) => ({ ...prev, confirm: undefined }))
          }}
          placeholder="请再次输入新密码"
          secureTextEntry
        />
      </FormItem>

      <XStack width="100%" justify="flex-start" pt={8}>
        <AppButton variant="primary" onPress={handleSubmit}>
          更新密码
        </AppButton>
      </XStack>

      {notice ? (
        <Alert
          variant="warning"
          title="接口未接入"
          message="修改密码接口未接入当前客户端，密码未更新，请前往 Web 端修改密码。"
        />
      ) : null}
    </YStack>
  )
}
