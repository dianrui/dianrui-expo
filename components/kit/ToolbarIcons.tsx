import type { ReactNode } from 'react'
import Svg, { Circle, Path } from 'react-native-svg'
import { Button, Text, Tooltip, XStack, useTheme } from 'tamagui'

import { gray } from '@/theme/colors'

/**
 * Table toolbar icon buttons — Ant Design text buttons + tooltips, matching the
 * Vue reference (`table-toolbar/index.vue`). A button is only rendered when its
 * handler is provided.
 */

export type ToolbarIconsProps = {
  onExport?: () => void
  onRefresh?: () => void
  onDensity?: () => void
  onSettings?: () => void
  /** Tooltip text for the density toggle: 紧凑密度 / 标准密度. */
  densityLabel?: string
}

const ICON_SIZE = 18

export function ExportIcon({ color, size = ICON_SIZE }: { color: string; size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M12 3v10m0 0 4-4m-4 4-4-4M4 15v4a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-4"
        stroke={color}
        strokeWidth={1.75}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  )
}

export function RefreshIcon({ color, size = ICON_SIZE }: { color: string; size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M20 12a8 8 0 1 1-2.34-5.66M20 4v6h-6"
        stroke={color}
        strokeWidth={1.75}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  )
}

export function DensityIcon({ color, size = ICON_SIZE }: { color: string; size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M4 6h16M4 10h16M4 14h16M4 18h16"
        stroke={color}
        strokeWidth={1.75}
        strokeLinecap="round"
      />
    </Svg>
  )
}

export function ColumnSettingIcon({
  color,
  size = ICON_SIZE,
}: {
  color: string
  size?: number
}) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M4 7h9M17 7h3M4 17h3M11 17h9"
        stroke={color}
        strokeWidth={1.75}
        strokeLinecap="round"
      />
      <Circle cx={15} cy={7} r={2} stroke={color} strokeWidth={1.75} />
      <Circle cx={9} cy={17} r={2} stroke={color} strokeWidth={1.75} />
    </Svg>
  )
}

function IconButton({
  label,
  onPress,
  children,
}: {
  label: string
  onPress: () => void
  children: ReactNode
}) {
  return (
    <Tooltip delay={200}>
      <Tooltip.Trigger asChild>
        <Button
          unstyled
          width={36}
          height={36}
          rounded={8}
          items="center"
          justify="center"
          cursor="pointer"
          aria-label={label}
          hoverStyle={{ bg: '$backgroundHover' }}
          pressStyle={{ bg: '$backgroundPress' }}
          onPress={onPress}
        >
          {children}
        </Button>
      </Tooltip.Trigger>
      <Tooltip.Content bg="$gray12" px={8} py={4} rounded={6}>
        <Text fontSize={12} color="$gray1">
          {label}
        </Text>
      </Tooltip.Content>
    </Tooltip>
  )
}

export function ToolbarIcons({
  onExport,
  onRefresh,
  onDensity,
  onSettings,
  densityLabel = '切换密度',
}: ToolbarIconsProps) {
  const theme = useTheme()
  const iconColor = theme.gray9?.get?.() ?? gray[600]
  const hasAny = onExport || onRefresh || onDensity || onSettings

  if (!hasAny) return null

  return (
    <XStack items="center" gap={2}>
      {onExport ? (
        <IconButton label="导出" onPress={onExport}>
          <ExportIcon color={iconColor} />
        </IconButton>
      ) : null}
      {onRefresh ? (
        <IconButton label="刷新" onPress={onRefresh}>
          <RefreshIcon color={iconColor} />
        </IconButton>
      ) : null}
      {onDensity ? (
        <IconButton label={densityLabel} onPress={onDensity}>
          <DensityIcon color={iconColor} />
        </IconButton>
      ) : null}
      {onSettings ? (
        <IconButton label="列设置" onPress={onSettings}>
          <ColumnSettingIcon color={iconColor} />
        </IconButton>
      ) : null}
    </XStack>
  )
}
