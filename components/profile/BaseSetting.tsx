import { useEffect, useState } from 'react'
import { useWindowDimensions } from 'react-native'
import { XStack, YStack } from 'tamagui'

import { AppInput } from '@/components/form/Input'
import { AppSelect, type SelectOption } from '@/components/form/Select'
import { AppTextArea } from '@/components/form/TextArea'
import { FormItem } from '@/components/kit/FormItem'
import { Alert } from '@/components/ui/Alert'
import { AppButton } from '@/components/ui/Button'
import { useAuth } from '@/context/AuthContext'

/** 参考页 `base-setting.vue` 的角色选项（名称与顺序一致） */
const ROLE_OPTIONS: SelectOption[] = [
  { label: '管理员', value: 'super' },
  { label: '用户', value: 'user' },
  { label: '测试', value: 'test' },
]

/**
 * 「基本设置」页签，对应参考页 `_core/profile/base-setting.vue`：
 * 姓名 / 用户名 / 角色 / 个人简介 + 「更新基本信息」。
 * 资料来自 `@/context/AuthContext` 的登录会话；保存接口未接入，提交只提示。
 */
export function BaseSetting() {
  const { user } = useAuth()
  const { width } = useWindowDimensions()
  const horizontal = width >= 768

  const [realName, setRealName] = useState('')
  const [username, setUsername] = useState('')
  const [role, setRole] = useState('')
  const [introduction, setIntroduction] = useState('')
  const [notice, setNotice] = useState(false)

  useEffect(() => {
    setRealName(user?.fullName ?? '')
    setUsername(user?.username ?? '')
    setRole(user?.role ?? '')
  }, [user?.fullName, user?.username, user?.role])

  // 会话里的角色码不在参考页的 3 个选项内时，补一个同名选项，避免下拉框显示空白
  const roleOptions: SelectOption[] =
    role && !ROLE_OPTIONS.some((option) => option.value === role)
      ? [...ROLE_OPTIONS, { label: role, value: role }]
      : ROLE_OPTIONS

  const handleSubmit = () => {
    setNotice(true)
  }

  return (
    <YStack width="100%" gap={16}>
      <FormItem label="姓名" horizontal={horizontal} labelWidth={100}>
        <AppInput value={realName} onChangeText={setRealName} placeholder="请输入姓名" />
      </FormItem>

      <FormItem label="用户名" horizontal={horizontal} labelWidth={100}>
        <AppInput value={username} onChangeText={setUsername} placeholder="请输入用户名" />
      </FormItem>

      <FormItem label="角色" horizontal={horizontal} labelWidth={100}>
        <AppSelect
          options={roleOptions}
          value={role}
          onChange={setRole}
          placeholder="请选择角色"
        />
      </FormItem>

      <FormItem label="个人简介" horizontal={horizontal} labelWidth={100}>
        <AppTextArea
          value={introduction}
          onChangeText={setIntroduction}
          placeholder="请输入个人简介"
          numberOfLines={4}
        />
      </FormItem>

      <XStack width="100%" justify="flex-start" pt={8}>
        <AppButton variant="primary" onPress={handleSubmit}>
          更新基本信息
        </AppButton>
      </XStack>

      {notice ? (
        <Alert
          variant="warning"
          title="接口未接入"
          message="更新基本信息接口未接入当前客户端，本次修改未提交，请前往 Web 端维护个人资料。"
        />
      ) : null}
    </YStack>
  )
}
