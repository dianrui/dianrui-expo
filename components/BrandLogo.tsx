import { Link } from 'expo-router'
import { Image } from 'expo-image'
import { Text, XStack, YStack } from 'tamagui'

import { useSidebar } from '@/context/SidebarContext'
import { useThemeMode } from '@/context/ThemeContext'
import { useSiteBrand } from '@/lib/brand'

/** 电睿品牌 logo（透明底 PNG），侧栏折叠时只保留图标。 */
const LOGO = require('@/assets/images/logo.png')

export function BrandLogo() {
  const { isExpanded, isHovered, isMobileOpen } = useSidebar()
  const { resolvedTheme } = useThemeMode()
  const { siteName, tagline } = useSiteBrand()
  const wide = isExpanded || isHovered || isMobileOpen

  return (
    <Link href="/" asChild>
      <XStack items="center" gap="$2" cursor="pointer" pressStyle={{ opacity: 0.85 }}>
        <Image
          source={LOGO}
          style={{ width: 36, height: 36 }}
          contentFit="contain"
          accessibilityLabel={siteName}
        />
        {wide ? (
          <YStack>
            <Text
              fontSize={19}
              fontWeight="700"
              color={resolvedTheme === 'dark' ? '#fff' : '#101828'}
              letterSpacing={-0.3}
            >
              {siteName}
            </Text>
            <Text fontSize={10} color="$gray10" mt={-2}>
              {tagline}
            </Text>
          </YStack>
        ) : null}
      </XStack>
    </Link>
  )
}
