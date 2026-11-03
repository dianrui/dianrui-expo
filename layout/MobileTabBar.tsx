import { usePathname, useRouter } from 'expo-router'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Text, XStack, YStack } from 'tamagui'

import { NavIcon } from '@/components/icons'
import { useAuth } from '@/context/AuthContext'
import { useThemeMode } from '@/context/ThemeContext'
import { useTemplateConfig } from '@/context/TemplateConfigContext'
import { mobileTabs } from '@/navigation/tabRoutes'
import { tapFeedback } from '@/lib/haptics'
import { gray } from '@/theme/colors'
import { TAB_BAR_HEIGHT } from '@/theme/layout'

function isActive(pathname: string, href: string) {
  if (href === '/') return pathname === '/' || pathname === ''
  return pathname === href || pathname.startsWith(`${href}/`)
}

export function MobileTabBar() {
  const insets = useSafeAreaInsets()
  const pathname = usePathname()
  const router = useRouter()
  const { platform } = useAuth()
  const { resolvedTheme } = useThemeMode()
  const { brandColor } = useTemplateConfig()

  const inactive = resolvedTheme === 'dark' ? gray[400] : gray[500]
  const tabs = mobileTabs(platform)

  return (
    <XStack
      width="100%"
      items="stretch"
      bg="$backgroundStrong"
      borderTopWidth={1}
      borderColor="$borderColor"
      style={{ paddingBottom: insets.bottom }}
      z={30}
    >
      {tabs.map((tab) => {
        const active = isActive(pathname, tab.href)
        const color = active ? brandColor : inactive
        return (
          <YStack
            key={tab.href}
            flex={1}
            height={TAB_BAR_HEIGHT}
            items="center"
            justify="center"
            gap={3}
            cursor="pointer"
            pressStyle={{ opacity: 0.6 }}
            onPress={() => {
              tapFeedback()
              router.navigate(tab.href as never)
            }}
            aria-label={tab.label}
            aria-selected={active}
          >
            <NavIcon name={tab.icon} color={color} size={21} />
            <Text
              maxFontSizeMultiplier={1.2}
              fontSize={11}
              lineHeight={14}
              fontWeight={active ? '600' : '500'}
              color={color as never}
            >
              {tab.label}
            </Text>
          </YStack>
        )
      })}
    </XStack>
  )
}
