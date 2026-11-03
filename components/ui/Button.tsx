import type { ReactNode } from 'react'
import { Package } from 'lucide-react-native'
import { Button as TButton, Spinner, Text } from 'tamagui'

import { useBreakpoints } from '@/context/BreakpointsContext'
import { useTemplateConfig } from '@/context/TemplateConfigContext'
import { useThemeMode } from '@/context/ThemeContext'
import { tapFeedback } from '@/lib/haptics'
import { PHONE_BUTTON_HEIGHT, touchHeight } from '@/theme/layout'
import { error, gray } from '@/theme/colors'

export type ButtonSize = 'xs' | 'sm' | 'md'

/** Ant Design `type` + `danger` collapsed into one variant list. */
export type ButtonVariant = 'primary' | 'outline' | 'default' | 'text' | 'link' | 'danger'

export type AppButtonProps = {
  children: ReactNode
  size?: ButtonSize
  /**
   * Exact control height in px, overriding the size token. The default is
   * already 32px (matching 32px inputs); pass 28 to line up with the compact
   * `size="sm"` inputs / date fields.
   */
  height?: number
  variant?: ButtonVariant
  /** Ant Design `danger` modifier: turns the active variant red. */
  danger?: boolean
  startIcon?: ReactNode
  endIcon?: ReactNode
  onPress?: () => void
  disabled?: boolean
  /** shows a spinner and blocks presses (button stays mounted for layout) */
  loading?: boolean
  /** full width (Ant Design `block`) */
  block?: boolean
}

/**
 * Site-wide button metrics.
 *
 * Every size renders 32px tall — the same height as `AppInput` (md) and
 * `DateField` — so a button sitting next to a form field lines up instead of
 * towering over it. `md` is the default; `sm` is kept as an alias of the same
 * middle size (the Vue pages that used `a-button size="small"` in filter cards
 * and pagers were still 32px tall there), and `xs` keeps the tighter padding
 * used by in-table text actions.
 */
const MIDDLE_BUTTON = { px: 16, height: 32, fontSize: 14, rounded: 8, gap: 8 } as const

const sizeStyles = {
  xs: { px: 10, height: 32, fontSize: 12, rounded: 6, gap: 6 },
  sm: MIDDLE_BUTTON,
  md: MIDDLE_BUTTON,
} as const

function resolvePalette(
  variant: ButtonVariant,
  danger: boolean,
  dark: boolean,
  brandColor: string
) {
  const dangerText = dark ? '#f97066' : error[600]
  const dangerBorder = dark ? 'rgba(240,68,56,0.55)' : error[500]

  // solid variants first, honouring the danger modifier
  if (variant === 'primary') {
    if (danger) {
      return {
        bg: error[500] as string,
        borderColor: error[500] as string,
        borderWidth: 0,
        text: '#ffffff',
        hover: { opacity: 0.9 },
      }
    }
    return {
      bg: brandColor,
      borderColor: 'transparent',
      borderWidth: 0,
      text: '#ffffff',
      hover: { opacity: 0.9 },
    }
  }

  if (variant === 'danger') {
    return {
      bg: 'transparent',
      borderColor: dangerBorder,
      borderWidth: 1,
      text: dangerText,
      hover: { bg: dark ? 'rgba(255,255,255,0.04)' : error[50] },
    }
  }

  const redText = danger

  if (variant === 'text') {
    return {
      bg: 'transparent',
      borderColor: 'transparent',
      borderWidth: 0,
      text: redText ? dangerText : dark ? gray[300] : gray[700],
      hover: { bg: dark ? 'rgba(255,255,255,0.04)' : gray[100] },
    }
  }

  if (variant === 'link') {
    return {
      bg: 'transparent',
      borderColor: 'transparent',
      borderWidth: 0,
      text: redText ? dangerText : brandColor,
      hover: { opacity: 0.8 },
    }
  }

  // `default` and the legacy `outline` alias: white card button with 1px border
  return {
    bg: '$backgroundStrong',
    borderColor: redText ? dangerBorder : '$borderColor',
    borderWidth: 1,
    text: redText ? dangerText : dark ? gray[300] : gray[700],
    hover: { bg: '$backgroundHover' },
  }
}

/**
 * Tamagui `Button` with the Ant Design button surface:
 * primary / default / text / link / danger (+ legacy `outline`), plus the
 * `danger` modifier for solid red primaries.
 */
export function AppButton({
  children,
  size = 'md',
  height,
  variant = 'primary',
  danger = false,
  startIcon,
  endIcon,
  onPress,
  disabled = false,
  loading = false,
  block = false,
}: AppButtonProps) {
  const sizing = sizeStyles[size]
  const { resolvedTheme } = useThemeMode()
  const { isPhone } = useBreakpoints()
  const { brandColor } = useTemplateConfig()
  const dark = resolvedTheme === 'dark'
  const palette = resolvePalette(variant, danger, dark, brandColor)
  const isDisabled = disabled || loading
  // `sm` / `md` carry the site-wide 32px control height; `height` overrides it
  // for rows built from smaller fields (e.g. 28px `size="sm"` inputs).
  // 手机上视觉高度收到 38px（比输入框 44px 矮一档，工具栏里不显笨重），
  // 再用 hitSlop 把可点区域补到 46px，仍满足触控下限。
  const controlHeight =
    isPhone && height == null ? PHONE_BUTTON_HEIGHT : touchHeight(height ?? sizing.height, isPhone)
  // 手机上小号按钮的字号也抬一档，避免 44px 高、12px 字的“空壳按钮”。
  const labelFontSize = isPhone && sizing.fontSize < 13 ? 13 : sizing.fontSize
  // `default` / `outline` have a light background, so a muted foreground is fine;
  // every other variant carries its own text color.
  const foreground = palette.text
  // 主操作 / 危险操作用轻触感反馈，普通按钮不震（避免整页按钮都在抖）
  const withHaptics = variant === 'primary' || variant === 'danger' || danger
  const handlePress = () => {
    if (!onPress) return
    if (withHaptics) tapFeedback()
    onPress()
  }

  return (
    <TButton
      unstyled
      disabled={isDisabled}
      onPress={isDisabled ? undefined : handlePress}
      width={block ? '100%' : undefined}
      height={controlHeight}
      minH={controlHeight}
      opacity={isDisabled ? 0.6 : 1}
      cursor={isDisabled ? 'not-allowed' : 'pointer'}
      flexDirection="row"
      items="center"
      justify="center"
      gap={sizing.gap}
      rounded={sizing.rounded}
      px={isPhone ? Math.max(12, sizing.px - 2) : sizing.px}
      py={0}
      hitSlop={isPhone ? { top: 4, bottom: 4, left: 2, right: 2 } : undefined}
      bg={palette.bg as never}
      borderWidth={palette.borderWidth}
      borderColor={palette.borderColor as never}
      hoverStyle={isDisabled ? undefined : (palette.hover as never)}
      pressStyle={isDisabled ? undefined : { opacity: 0.85 }}
    >
      {loading ? (
        <Spinner size="small" color={foreground as never} />
      ) : (
        startIcon
      )}
      <Text
        maxFontSizeMultiplier={1.3}
        fontSize={labelFontSize}
        fontWeight="500"
        lineHeight={labelFontSize + 6}
        color={foreground as never}
        numberOfLines={1}
      >
        {children}
      </Text>
      {loading ? null : endIcon}
    </TButton>
  )
}

export function BoxIcon({ color = '#fff', size = 20 }: { color?: string; size?: number }) {
  return <Package color={color} size={size} strokeWidth={1.75} />
}
