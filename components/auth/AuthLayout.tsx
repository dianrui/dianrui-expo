import type { ReactNode } from 'react'
import { Link } from 'expo-router'
import { Image } from 'expo-image'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { ScrollView, Text, XStack, YStack } from 'tamagui'

import { ThemeToggleButton } from '@/components/ThemeToggleButton'
import { SiteTitle } from '@/components/SiteTitle'
import { useBreakpoints } from '@/context/BreakpointsContext'
import { useSiteBrand } from '@/lib/brand'

/** 电睿品牌 logo（透明底 PNG） */
const LOGO = require('@/assets/images/logo.png')

/** Auth panel width matches the Vue reference `md:max-w-md` form column. */
const FORM_MAX_WIDTH = 420
/** The slogan panel only exists from `lg` up, like the Vue layout. */
const ASIDE_BREAKPOINT = 1024

function BrandMark({ label, size }: { label: string; size: number }) {
  return (
    <Image
      source={LOGO}
      style={{ width: size, height: size }}
      contentFit="contain"
      accessibilityLabel={label}
    />
  )
}

/**
 * Vben `AuthPageLayout` equivalent (src/layouts/auth.vue in the Vue project):
 * logo top-left, toolbar top-right, a centered form column (`max-w-md`) and the
 * slogan panel on the right from `lg` up. `page-title` / `page-description`
 * come from the reference layout, while the pages themselves own title/fields.
 *
 * 站点名称跟着「登录平台」走：营账 → 电睿营账平台，运维 → 电睿运维平台，
 * 由 `useSiteBrand` 从登录页当前选中的平台读取。
 */
export function AuthLayout({ children }: { children: ReactNode }) {
  const { isDesktop } = useBreakpoints()
  const insets = useSafeAreaInsets()
  const { siteName, tagline } = useSiteBrand()
  const showAside = isDesktop

  return (
    <YStack
      flex={1}
      bg="$backgroundStrong"
      minH="100%"
      style={{ paddingTop: insets.top, paddingBottom: insets.bottom }}
    >
      <SiteTitle />
      <XStack flex={1} minH="100%">
        <ScrollView
          flex={1}
          minW={0}
          showsVerticalScrollIndicator={false}
          automaticallyAdjustKeyboardInsets
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ grow: 1, justify: 'center', width: '100%' }}
        >
          <YStack width="100%" px={showAside ? 32 : 24} py={40} items="center">
            <YStack width="100%" maxW={FORM_MAX_WIDTH}>
              {showAside ? null : (
                <Link href="/" asChild>
                  <XStack
                    width="100%"
                    items="center"
                    gap={10}
                    mb={32}
                    cursor="pointer"
                    pressStyle={{ opacity: 0.85 }}
                  >
                    <BrandMark size={36} label={siteName} />
                    <Text fontSize={18} fontWeight="600" color="$color">
                      {siteName}
                    </Text>
                  </XStack>
                </Link>
              )}
              {children}
            </YStack>
          </YStack>
        </ScrollView>

        {showAside ? (
          <YStack
            flex={1}
            minW={0}
            bg="$background"
            borderLeftWidth={1}
            borderColor="$borderColor"
            items="center"
            justify="center"
            px={48}
            py={40}
          >
            <YStack items="center" maxW={360}>
              <Image
                source={LOGO}
                style={{ width: 180, height: 180 }}
                contentFit="contain"
                accessibilityLabel={siteName}
              />
              <XStack width="100%" justify="center" mt={24}>
                <Text
                  fontSize={24}
                  lineHeight={32}
                  fontWeight="600"
                  letterSpacing={-0.3}
                  color="$color"
                >
                  {siteName}
                </Text>
              </XStack>
              <XStack width="100%" justify="center" mt={8}>
                <Text fontSize={14} lineHeight={22} color="$gray10">
                  {tagline}
                </Text>
              </XStack>
            </YStack>
          </YStack>
        ) : null}
      </XStack>

      {showAside ? (
        <Link href="/" asChild>
          <XStack
            position="absolute"
            t={24}
            l={24}
            z={10}
            items="center"
            gap={10}
            cursor="pointer"
            pressStyle={{ opacity: 0.85 }}
          >
            <BrandMark size={40} label={siteName} />
            <Text fontSize={20} fontWeight="600" color="$color">
              {siteName}
            </Text>
          </XStack>
        </Link>
      ) : null}

      <YStack position="absolute" t={insets.top + 8} r={16} z={10}>
        <ThemeToggleButton />
      </YStack>
    </YStack>
  )
}
