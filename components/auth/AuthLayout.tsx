import type { ReactNode } from 'react'
import { Link } from 'expo-router'
import { useWindowDimensions } from 'react-native'
import { ScrollView, Text, XStack, YStack } from 'tamagui'

import { NavIcon } from '@/components/icons'
import { ThemeToggleButton } from '@/components/ThemeToggleButton'
import { useTemplateConfig } from '@/context/TemplateConfigContext'

/** Auth panel width matches the Vue reference `md:max-w-md` form column. */
const FORM_MAX_WIDTH = 420
/** The slogan panel only exists from `lg` up, like the Vue layout. */
const ASIDE_BREAKPOINT = 1024

function BrandMark({ size }: { size: number }) {
  const { brandColor } = useTemplateConfig()

  return (
    <YStack
      width={size}
      height={size}
      rounded={size / 4}
      items="center"
      justify="center"
      bg={brandColor as never}
    >
      <Text color="#fff" fontWeight="700" fontSize={size * 0.45}>
        D
      </Text>
    </YStack>
  )
}

/**
 * Vben `AuthPageLayout` equivalent (src/layouts/auth.vue in the Vue project):
 * logo top-left, toolbar top-right, a centered form column (`max-w-md`) and the
 * slogan panel on the right from `lg` up. `page-title` / `page-description`
 * come from the reference layout, while the pages themselves own title/fields.
 */
export function AuthLayout({ children }: { children: ReactNode }) {
  const { width } = useWindowDimensions()
  const { brandColor } = useTemplateConfig()
  const showAside = width >= ASIDE_BREAKPOINT

  return (
    <YStack flex={1} bg="$backgroundStrong" minH="100%">
      <XStack flex={1} minH="100%">
        <ScrollView
          flex={1}
          minW={0}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{ grow: 1, justify: 'center' }}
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
                    <BrandMark size={36} />
                    <Text fontSize={18} fontWeight="600" color="$color">
                      Dianrui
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
              <YStack
                width={160}
                height={160}
                rounded={32}
                items="center"
                justify="center"
                bg={brandColor as never}
              >
                <NavIcon name="grid" color="#fff" size={72} />
              </YStack>
              <XStack width="100%" justify="center" mt={24}>
                <Text
                  fontSize={24}
                  lineHeight={32}
                  fontWeight="600"
                  letterSpacing={-0.3}
                  color="$color"
                >
                  光伏智能管家
                </Text>
              </XStack>
              <XStack width="100%" justify="center" mt={8}>
                <Text fontSize={14} lineHeight={22} color="$gray10">
                  营账结算与电站运维一体化管理平台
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
            <BrandMark size={40} />
            <Text fontSize={20} fontWeight="600" color="$color">
              Dianrui
            </Text>
          </XStack>
        </Link>
      ) : null}

      <YStack position="absolute" t={16} r={16} z={10}>
        <ThemeToggleButton />
      </YStack>
    </YStack>
  )
}
