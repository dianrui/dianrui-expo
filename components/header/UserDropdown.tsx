import { useState } from 'react'
import { Image } from 'expo-image'
import { useRouter } from 'expo-router'
import { ChevronDown } from 'lucide-react-native'
import { useWindowDimensions } from 'react-native'
import { Popover, Text, XStack, YStack } from 'tamagui'

import { useAuth } from '@/context/AuthContext'
import { useTemplateConfig } from '@/context/TemplateConfigContext'
import { gray } from '@/theme/colors'

const LINKS = [
  { label: 'Edit profile', href: '/profile' as const },
  { label: 'Account settings', href: '/profile' as const },
  { label: 'Support', href: '/blank' as const },
]

/**
 * Header account menu built on Tamagui `Popover` (`Popover.Trigger` /
 * `Popover.Content`). Replaces the previous RN `Modal` + `Pressable` +
 * `StyleSheet` overlay, which needed `position: fixed` hacks on web and
 * re-mounted the theme providers inside every portal.
 */
export function UserDropdown() {
  const [open, setOpen] = useState(false)
  const { width } = useWindowDimensions()
  const { brandColor } = useTemplateConfig()
  const { signOut, user } = useAuth()
  const router = useRouter()
  const showName = width >= 640

  return (
    <Popover open={open} onOpenChange={setOpen} placement="bottom-end" allowFlip>
      <Popover.Trigger asChild>
        <XStack
          items="center"
          gap={10}
          cursor="pointer"
          pressStyle={{ opacity: 0.7 }}
          focusStyle={{ outlineWidth: 0 }}
          aria-label="User menu"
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
                py={10}
                rounded={8}
                items="center"
                cursor="pointer"
                hoverStyle={{ bg: '$backgroundHover' }}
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
          </YStack>

          <XStack
            width="100%"
            mt={4}
            px={12}
            py={10}
            rounded={8}
            borderWidth={1}
            borderColor="$borderColor"
            items="center"
            justify="center"
            cursor="pointer"
            hoverStyle={{ bg: '$backgroundHover' }}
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
              Sign out
            </Text>
          </XStack>
        </YStack>
      </Popover.Content>
    </Popover>
  )
}
