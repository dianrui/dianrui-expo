import type { ReactNode } from 'react'
import { Text, XStack } from 'tamagui'

import { useTemplateConfig } from '@/context/TemplateConfigContext'
import { useThemeMode } from '@/context/ThemeContext'
import { error, gray, success, warning } from '@/theme/colors'

export type TagVariant = 'success' | 'processing' | 'error' | 'warning' | 'default'

export type TagProps = {
  children: ReactNode
  variant?: TagVariant
  size?: 'sm' | 'md'
}

/**
 * Ant Design `a-tag` equivalent: rounded 4, 2/8 padding, 12px label.
 * Colors come from `@/theme/colors` (light/dark aware).
 */
export function Tag({ children, variant = 'default', size = 'md' }: TagProps) {
  const { resolvedTheme } = useThemeMode()
  const { brandColor } = useTemplateConfig()
  const dark = resolvedTheme === 'dark'

  let bg: string
  let fg: string

  switch (variant) {
    case 'success':
      bg = dark ? 'rgba(18,183,106,0.16)' : success[50]
      fg = dark ? success[500] : success[600]
      break
    case 'error':
      bg = dark ? 'rgba(240,68,56,0.16)' : error[50]
      fg = dark ? error[500] : error[600]
      break
    case 'warning':
      bg = dark ? 'rgba(247,144,9,0.16)' : warning[50]
      fg = dark ? warning[500] : warning[600]
      break
    case 'processing':
      bg = dark ? `${brandColor}26` : `${brandColor}1a`
      fg = brandColor
      break
    default:
      bg = dark ? 'rgba(255,255,255,0.08)' : gray[100]
      fg = dark ? gray[300] : gray[600]
      break
  }

  return (
    <XStack
      items="center"
      justify="center"
      gap={4}
      px={size === 'sm' ? 6 : 8}
      py={2}
      rounded={4}
      bg={bg as never}
      borderWidth={1}
      borderColor="transparent"
      maxW="100%"
    >
      <Text
        fontSize={size === 'sm' ? 11 : 12}
        lineHeight={size === 'sm' ? 16 : 18}
        fontWeight="500"
        color={fg as never}
        numberOfLines={1}
      >
        {children}
      </Text>
    </XStack>
  )
}
