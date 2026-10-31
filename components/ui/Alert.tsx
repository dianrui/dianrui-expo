import { Link } from 'expo-router'
import { CircleAlert, CircleCheck, Info, TriangleAlert } from 'lucide-react-native'
import { Text, XStack, YStack } from 'tamagui'

import { useThemeMode } from '@/context/ThemeContext'
import { error, success, warning } from '@/theme/colors'

export type AlertVariant = 'success' | 'error' | 'warning' | 'info'

type AlertProps = {
  variant: AlertVariant
  title: string
  message: string
  showLink?: boolean
  linkHref?: string
  linkText?: string
}

function palette(variant: AlertVariant, dark: boolean) {
  const map = {
    success: {
      border: dark ? 'rgba(18,183,106,0.3)' : success[500],
      bg: dark ? 'rgba(18,183,106,0.15)' : success[50],
      icon: success[500],
    },
    error: {
      border: dark ? 'rgba(240,68,56,0.3)' : error[500],
      bg: dark ? 'rgba(240,68,56,0.15)' : error[50],
      icon: error[500],
    },
    warning: {
      border: dark ? 'rgba(247,144,9,0.3)' : warning[500],
      bg: dark ? 'rgba(247,144,9,0.15)' : warning[50],
      icon: warning[500],
    },
    info: {
      border: dark ? 'rgba(11,165,236,0.3)' : '#0ba5ec',
      bg: dark ? 'rgba(11,165,236,0.15)' : '#f0f9ff',
      icon: '#0ba5ec',
    },
  } as const
  return map[variant]
}

const ALERT_ICONS = {
  success: CircleCheck,
  error: CircleAlert,
  warning: TriangleAlert,
  info: Info,
} as const

function AlertIcon({ variant, color }: { variant: AlertVariant; color: string }) {
  const Glyph = ALERT_ICONS[variant]
  return <Glyph color={color} size={22} strokeWidth={1.9} />
}

export function Alert({
  variant,
  title,
  message,
  showLink = false,
  linkHref = '/',
  linkText = 'Learn more',
}: AlertProps) {
  const { resolvedTheme } = useThemeMode()
  const theme = palette(variant, resolvedTheme === 'dark')

  return (
    <YStack rounded={12} borderWidth={1} borderColor={theme.border} bg={theme.bg} p="$4">
      <XStack items="flex-start" gap="$3">
        <YStack mt={-2}>
          <AlertIcon variant={variant} color={theme.icon} />
        </YStack>
        <YStack flex={1} gap="$1" minW={0}>
          <Text fontSize={14} fontWeight="600" color="$color" numberOfLines={2}>
            {title}
          </Text>
          <Text fontSize={14} color="$gray10">
            {message}
          </Text>
          {showLink ? (
            <Link href={linkHref as any}>
              <Text
                mt="$2"
                fontSize={14}
                fontWeight="500"
                color="$gray10"
                textDecorationLine="underline"
              >
                {linkText}
              </Text>
            </Link>
          ) : null}
        </YStack>
      </XStack>
    </YStack>
  )
}
