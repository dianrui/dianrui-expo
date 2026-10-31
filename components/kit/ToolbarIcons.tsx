import type { ReactNode } from 'react'
import { Download, RefreshCw, Rows3, Settings2 } from 'lucide-react-native'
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
const STROKE = 1.75

export function ExportIcon({ color, size = ICON_SIZE }: { color: string; size?: number }) {
  return <Download color={color} size={size} strokeWidth={STROKE} />
}

export function RefreshIcon({ color, size = ICON_SIZE }: { color: string; size?: number }) {
  return <RefreshCw color={color} size={size} strokeWidth={STROKE} />
}

export function DensityIcon({ color, size = ICON_SIZE }: { color: string; size?: number }) {
  return <Rows3 color={color} size={size} strokeWidth={STROKE} />
}

export function ColumnSettingIcon({
  color,
  size = ICON_SIZE,
}: {
  color: string
  size?: number
}) {
  return <Settings2 color={color} size={size} strokeWidth={STROKE} />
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
