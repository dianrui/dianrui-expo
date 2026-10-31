import { useState } from 'react'
import { YStack } from 'tamagui'

import { SettingRow } from '@/components/profile/SettingRow'
import { Alert } from '@/components/ui/Alert'

type NoticeField = 'accountPassword' | 'systemMessage' | 'todoTask'

type NoticeItem = {
  field: NoticeField
  label: string
  description: string
  value: boolean
}

/** 参考页 `notification-setting.vue` 的 3 项，名称、说明、顺序与默认值一致 */
const NOTICE_ITEMS: NoticeItem[] = [
  {
    field: 'accountPassword',
    label: '账户密码',
    description: '其他用户的消息将以站内信的形式通知',
    value: true,
  },
  {
    field: 'systemMessage',
    label: '系统消息',
    description: '系统消息将以站内信的形式通知',
    value: true,
  },
  {
    field: 'todoTask',
    label: '待办任务',
    description: '待办任务将以站内信的形式通知',
    value: true,
  },
]

/**
 * 「新消息提醒」页签，对应参考页 `_core/profile/notification-setting.vue`。
 * 参考页只有开关、没有保存按钮，这里同样只做展示；保存接口未接入，明确提示。
 */
export function NotificationSetting() {
  const [values, setValues] = useState<Record<NoticeField, boolean>>(() => {
    const initial = {} as Record<NoticeField, boolean>
    for (const item of NOTICE_ITEMS) initial[item.field] = item.value
    return initial
  })
  const [notice, setNotice] = useState(false)

  return (
    <YStack width="100%" gap={16}>
      {NOTICE_ITEMS.map((item) => (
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
          message="新消息提醒保存接口未接入当前客户端，开关仅作展示，本次变更不会保存。"
        />
      ) : null}
    </YStack>
  )
}
