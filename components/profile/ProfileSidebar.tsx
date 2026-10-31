import { Tabs, Text, YStack } from 'tamagui'

import { KitAvatar } from '@/components/kit/Avatar'
import { useAuth } from '@/context/AuthContext'
import { useTemplateConfig } from '@/context/TemplateConfigContext'

export type ProfileTab = 'basic' | 'security' | 'password' | 'notice'

export type ProfileTabItem = {
  label: string
  value: ProfileTab
}

export type ProfileSidebarProps = {
  tabs: ProfileTabItem[]
  value: ProfileTab
  onChange: (value: ProfileTab) => void
}

/**
 * 参考页 `_core/profile/index.vue` 的左侧资料卡：
 * 头像 + 姓名 + 用户名 + 分隔线 + 竖向页签（基本设置 / 安全设置 / 修改密码 / 新消息提醒）。
 */
export function ProfileSidebar({ tabs, value, onChange }: ProfileSidebarProps) {
  const { user } = useAuth()
  const { brandColor } = useTemplateConfig()

  return (
    <YStack width="100%" gap={16}>
      <YStack width="100%" items="center" gap={16} py={16}>
        <KitAvatar
          src={user?.avatar ? user.avatar : undefined}
          name={user?.fullName || user?.username}
          size={80}
        />
        <YStack items="center" gap={4} width="100%">
          <Text fontSize={18} fontWeight="600" color="$color" numberOfLines={1}>
            {user?.fullName ?? ''}
          </Text>
          <Text fontSize={14} color="$gray10" numberOfLines={1}>
            {user?.username ?? ''}
          </Text>
        </YStack>
      </YStack>

      <YStack width="100%" height={1} bg="$borderColor" />

      <Tabs
        orientation="vertical"
        value={value}
        onValueChange={(next) => onChange(next as ProfileTab)}
      >
        <Tabs.List
          width="100%"
          flexDirection="column"
          bg="transparent"
          borderWidth={0}
          rounded={0}
          p={0}
          gap={4}
        >
          {tabs.map((tab) => {
            const active = tab.value === value
            return (
              <Tabs.Tab
                key={tab.value}
                value={tab.value}
                width="100%"
                height={48}
                minH={48}
                px={16}
                justify="flex-start"
                rounded={8}
                bg={(active ? brandColor : 'transparent') as never}
                hoverStyle={{
                  bg: (active ? brandColor : '$backgroundHover') as never,
                }}
                pressStyle={{ opacity: 0.9 }}
                cursor="pointer"
              >
                <Text
                  fontSize={14}
                  fontWeight={active ? '600' : '500'}
                  color={(active ? '#ffffff' : '$gray11') as never}
                  numberOfLines={1}
                >
                  {tab.label}
                </Text>
              </Tabs.Tab>
            )
          })}
        </Tabs.List>
      </Tabs>
    </YStack>
  )
}
