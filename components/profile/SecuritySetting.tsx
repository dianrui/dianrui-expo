import { useState } from 'react'
import { YStack } from 'tamagui'

import { SettingRow } from '@/components/profile/SettingRow'
import { Alert } from '@/components/ui/Alert'

type SecurityField =
  | 'accountPassword'
  | 'securityPhone'
  | 'securityQuestion'
  | 'securityEmail'
  | 'securityMfa'

type SecurityItem = {
  field: SecurityField
  label: string
  description: string
  value: boolean
}

/** 参考页 `security-setting.vue` 的 5 项，名称、说明、顺序与默认值一致 */
const SECURITY_ITEMS: SecurityItem[] = [
  {
    field: 'accountPassword',
    label: '账户密码',
    description: '当前密码强度：强',
    value: true,
  },
  {
    field: 'securityPhone',
    label: '密保手机',
    description: '已绑定手机：138****8293',
    value: true,
  },
  {
    field: 'securityQuestion',
    label: '密保问题',
    description: '未设置密保问题，密保问题可有效保护账户安全',
    value: true,
  },
  {
    field: 'securityEmail',
    label: '备用邮箱',
    description: '已绑定邮箱：ant***sign.com',
    value: true,
  },
  {
    field: 'securityMfa',
    label: 'MFA 设备',
    description: '未绑定 MFA 设备，绑定后，可以进行二次确认',
    value: false,
  },
]

/**
 * 「安全设置」页签，对应参考页 `_core/profile/security-setting.vue`。
 * 参考页只有开关、没有保存按钮，这里同样只做展示；保存接口未接入，明确提示。
 */
export function SecuritySetting() {
  const [values, setValues] = useState<Record<SecurityField, boolean>>(() => {
    const initial = {} as Record<SecurityField, boolean>
    for (const item of SECURITY_ITEMS) initial[item.field] = item.value
    return initial
  })
  const [notice, setNotice] = useState(false)

  return (
    <YStack width="100%" gap={16}>
      {SECURITY_ITEMS.map((item) => (
        <SettingRow
          key={item.field}
          label={item.label}
          description={item.description}
          checked={values[item.field]}
          onChange={(checked) => {
            setValues((prev) => ({ ...prev, [item.field]: checked }))
            setNotice(true)
          }}
        />
      ))}

      {notice ? (
        <Alert
          variant="warning"
          title="接口未接入"
          message="安全设置保存接口未接入当前客户端，开关仅作展示，本次变更不会保存。"
        />
      ) : null}
    </YStack>
  )
}
