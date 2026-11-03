import { useState } from 'react'
import { Image } from 'expo-image'
import { useRouter } from 'expo-router'
import { ChevronDown } from 'lucide-react-native'
import { Popover, Text, XStack, YStack } from 'tamagui'

import { useAuth } from '@/context/AuthContext'
import { useBreakpoints } from '@/context/BreakpointsContext'
import { useConfigPanel } from '@/context/ConfigPanelContext'
import { useTemplateConfig } from '@/context/TemplateConfigContext'
import { gray } from '@/theme/colors'

const LINKS = [{ label: '个人资料', href: '/profile' as const }]

/**
 * Header account menu built on Tamagui `Popover` (`Popover.Trigger` /
 * `Popover.Content`). Replaces the previous RN `Modal` + `Pressable` +
 * `StyleSheet` overlay, which needed `position: fixed` hacks on web and
 * re-mounted the theme providers inside every portal.
 */
export function UserDropdown() {
  const [open, setOpen] = useState(false)
  const { isPhone } = useBreakpoints()
  const { brandColor } = useTemplateConfig()
  const { signOut, user } = useAuth()
  const { toggle: toggleConfig } = useConfigPanel()
  const router = useRouter()
  const showName = !isPhone

  return (
    <Popover open={open} onOpenChange={setOpen} placement="bottom-end" allowFlip>
      <Popover.Trigger asChild>
        <XStack
          items="center"
          gap={10}
          cursor="pointer"
          pressStyle={{ opacity: 0.7 }}
          focusStyle={{ outlineWidth: 0 }}
          aria-label="用户菜单"
        >
          <Image
            source={
              user?.avatar
                ? { uri: user.avatar }
                : require('@/assets/demo/user/john-doe.png')
            }
            style={{ width: 44, height: 44, borderRadius: 22 }}
            contentFit="cover"
          />
          {showName ? (
            <Text fontSize={14} fontWeight="500" color="$gray11" lineHeight={18}>
              {user?.fullName ?? '未登录'}
            </Text>
          ) : null}
          <ChevronDown size={14} color={gray[500]} strokeWidth={1.75} />
        </XStack>
      </Popover.Trigger>

      <Popover.Content
        width={280}
        p={16}
        rounded={16}
        borderWidth={1}
        borderColor="$borderColor"
        bg="$backgroundStrong"
        elevation={12}
        z={100000}
        enterStyle={{ opacity: 0, y: -8 }}
        exitStyle={{ opacity: 0, y: -8 }}
      >
        <YStack width="100%" gap={12}>
          <YStack gap={4} pb={12} borderBottomWidth={1} borderColor="$borderColor">
            <Text fontSize={14} fontWeight="600" color="$color" lineHeight={20}>
              {user?.fullName ?? '未登录'}
            </Text>
            <Text fontSize={12} color="$gray10" lineHeight={18}>
              {user?.tenantName || user?.username || ''}
            </Text>
          </YStack>

          <YStack gap={4}>
            {LINKS.map((item) => (
              <XStack
                key={item.label}
                width="100%"
                px={12}
                minH={44}
                rounded={8}
                items="center"
                cursor="pointer"
                hoverStyle={{ bg: '$backgroundHover' }}
                pressStyle={{ opacity: 0.7 }}
                onPress={() => {
                  setOpen(false)
                  router.push(item.href)
                }}
              >
                <Text fontSize={14} fontWeight="500" color="$color" lineHeight={20}>
                  {item.label}
                </Text>
              </XStack>
            ))}

            {isPhone ? (
              <XStack
                width="100%"
                px={12}
                minH={44}
                rounded={8}
                items="center"
                cursor="pointer"
                hoverStyle={{ bg: '$backgroundHover' }}
                pressStyle={{ opacity: 0.7 }}
                onPress={() => {
                  setOpen(false)
                  toggleConfig()
                }}
              >
                <Text fontSize={14} fontWeight="500" color="$color" lineHeight={20}>
                  外观设置
                </Text>
              </XStack>
            ) : null}
          </YStack>

          <XStack
            width="100%"
            mt={4}
            px={12}
            minH={44}
            rounded={8}
            borderWidth={1}
            borderColor="$borderColor"
            items="center"
            justify="center"
            cursor="pointer"
            hoverStyle={{ bg: '$backgroundHover' }}
            pressStyle={{ opacity: 0.7 }}
            onPress={() => {
              setOpen(false)
              void signOut()
            }}
          >
            <Text
              fontSize={14}
              fontWeight="500"
              color={brandColor as any}
              lineHeight={20}
              text="center"
            >
              退出登录
            </Text>
          </XStack>
        </YStack>
      </Popover.Content>
    </Popover>
  )
}
