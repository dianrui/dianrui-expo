import { useState } from 'react'
import { useWindowDimensions } from 'react-native'
import { XStack } from 'tamagui'

import { CardBox, PageShell } from '@/components/kit/TableShell'
import { BaseSetting } from '@/components/profile/BaseSetting'
import { NotificationSetting } from '@/components/profile/NotificationSetting'
import { PasswordSetting } from '@/components/profile/PasswordSetting'
import { ProfileSidebar, type ProfileTab, type ProfileTabItem } from '@/components/profile/ProfileSidebar'
import { SecuritySetting } from '@/components/profile/SecuritySetting'

/** 参考页 `_core/profile/index.vue` 的页签名称与顺序 */
const TABS: ProfileTabItem[] = [
  { label: '基本设置', value: 'basic' },
  { label: '安全设置', value: 'security' },
  { label: '修改密码', value: 'password' },
  { label: '新消息提醒', value: 'notice' },
]

/**
 * 个人中心，对照 `aofeine-yz/src/views/_core/profile/index.vue`：
 * 左侧资料卡（头像 + 姓名 + 用户名 + 竖向页签），右侧内容卡放当前页签表单。
 */
export default function ProfilePage() {
  const [tab, setTab] = useState<ProfileTab>('basic')
  const { width } = useWindowDimensions()
  const stacked = width < 768

  return (
    <PageShell title="个人中心">
      <XStack
        width="100%"
        flexDirection={stacked ? 'column' : 'row'}
        items="flex-start"
        gap={24}
      >
        <CardBox width={stacked ? '100%' : 240} shrink={0} p={16}>
          <ProfileSidebar tabs={TABS} value={tab} onChange={setTab} />
        </CardBox>

        <CardBox
          flex={1}
          minW={0}
          width={stacked ? '100%' : undefined}
          p={stacked ? 16 : 32}
        >
          {tab === 'basic' ? <BaseSetting /> : null}
          {tab === 'security' ? <SecuritySetting /> : null}
          {tab === 'password' ? <PasswordSetting /> : null}
          {tab === 'notice' ? <NotificationSetting /> : null}
        </CardBox>
      </XStack>
    </PageShell>
  )
}
