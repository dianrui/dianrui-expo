import { isValidElement, type ReactNode } from 'react'
import { Text, XStack } from 'tamagui'

import { error, gray, success, warning } from '@/theme/colors'
import { useTemplateConfig } from '@/context/TemplateConfigContext'
import { useThemeMode } from '@/context/ThemeContext'

type BadgeVariant = 'light' | 'solid'
type BadgeSize = 'sm' | 'md'
type BadgeColor =
  | 'primary'
  | 'success'
  | 'error'
  | 'warning'
  | 'info'
  | 'light'
  | 'dark'

type BadgeProps = {
  variant?: BadgeVariant
  size?: BadgeSize
  color?: BadgeColor
  startIcon?: ReactNode
  endIcon?: ReactNode
  children: ReactNode
}

const info = { 50: '#f0f9ff', 500: '#0ba5ec' }

function useBadgeColors(
  variant: BadgeVariant,
  color: BadgeColor,
  isDark: boolean,
  brandColor: string
) {
  if (variant === 'solid') {
    const map: Record<BadgeColor, { bg: string; fg: string }> = {
      primary: { bg: brandColor, fg: '#fff' },
      success: { bg: success[500], fg: '#fff' },
      error: { bg: error[500], fg: '#fff' },
      warning: { bg: warning[500], fg: '#fff' },
      info: { bg: info[500], fg: '#fff' },
      light: { bg: isDark ? 'rgba(255,255,255,0.05)' : gray[400], fg: '#fff' },
      dark: { bg: gray[700], fg: '#fff' },
    }
    return map[color]
  }

  const map: Record<BadgeColor, { bg: string; fg: string }> = {
    primary: {
      bg: isDark ? `${brandColor}26` : `${brandColor}1a`,
      fg: brandColor,
    },
    success: {
      bg: isDark ? 'rgba(18,183,106,0.15)' : success[50],
      fg: isDark ? success[500] : success[600],
    },
    error: {
      bg: isDark ? 'rgba(240,68,56,0.15)' : error[50],
      fg: isDark ? error[500] : error[600],
    },
    warning: {
      bg: isDark ? 'rgba(247,144,9,0.15)' : warning[50],
      fg: isDark ? warning[500] : warning[600],
    },
    info: {
      bg: isDark ? 'rgba(11,165,236,0.15)' : info[50],
      fg: info[500],
    },
    light: {
      bg: isDark ? 'rgba(255,255,255,0.05)' : gray[100],
      fg: isDark ? 'rgba(255,255,255,0.8)' : gray[700],
    },
    dark: {
      bg: isDark ? 'rgba(255,255,255,0.05)' : gray[500],
      fg: '#fff',
    },
  }
  return map[color]
}

/**
 * Pill badge built from Tamagui `XStack` + `Text` (Tamagui has no Badge
 * primitive). Props kept as-is for the existing pages.
 */
export function Badge({
  variant = 'light',
  color = 'primary',
  size = 'md',
  startIcon,
  endIcon,
  children,
}: BadgeProps) {
  const { resolvedTheme } = useThemeMode()
  const { brandColor } = useTemplateConfig()
  const palette = useBadgeColors(variant, color, resolvedTheme === 'dark', brandColor)
  const fontSize = size === 'sm' ? 12 : 14

  return (
    <XStack
      items="center"
      justify="center"
      gap={4}
      px={10}
      py={2}
      rounded={999}
      bg={palette.bg as never}
      maxW="100%"
    >
      {startIcon ? (
        <XStack items="center" justify="center">
          {renderSlotIcon(startIcon, palette.fg, fontSize)}
        </XStack>
      ) : null}
      <Text
        fontSize={fontSize}
        fontWeight="500"
        color={palette.fg as never}
        lineHeight={size === 'sm' ? 18 : 20}
        numberOfLines={1}
      >
        {children}
      </Text>
      {endIcon ? (
        <XStack items="center" justify="center">
          {renderSlotIcon(endIcon, palette.fg, fontSize)}
        </XStack>
      ) : null}
    </XStack>
  )
}

/** Legacy demo pages pass `<PlusGlyph />`; keep rendering the old "+" mark. */
function renderSlotIcon(icon: ReactNode, color: string, fontSize: number) {
  if (isValidElement(icon) && icon.type === PlusGlyph) {
    return (
      <Text fontSize={fontSize - 2} fontWeight="700" lineHeight={fontSize} color={color as never}>
        +
      </Text>
    )
  }
  return icon
}

/** Kept for page API parity with UI kit demos */
export function PlusGlyph(_props?: { color?: string; size?: number }) {
  return null
}
