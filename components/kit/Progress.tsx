import { Progress, Text, XStack, YStack } from 'tamagui'

import { useTemplateConfig } from '@/context/TemplateConfigContext'

export type KitProgressProps = {
  /** 0 - 100 */
  value: number
  /** bar height in px (default 8) */
  size?: number
  showLabel?: boolean
  /** Override the indicator color (defaults to the active brand color). */
  color?: string
}

/**
 * Ant Design `a-progress` line equivalent using Tamagui `Progress` +
 * `Progress.Indicator`. Track is `$gray4`, indicator uses the template brand color.
 */
export function KitProgress({ value, size = 8, showLabel = false, color }: KitProgressProps) {
  const { brandColor } = useTemplateConfig()
  const pct = Math.max(0, Math.min(100, Math.round(value)))
  const barHeight = Math.max(4, size)

  const bar = (
    <Progress
      value={pct}
      max={100}
      height={barHeight}
      // Tamagui's default `size` variant of `Progress` sets `minWidth` to
      // `height * 20` (220px for `$true`). Without this reset a bar inside a
      // flex row overflows its track and paints over neighbouring labels —
      // e.g. the "达成率" row covering the percentage text.
      minW={0}
      rounded={999}
      bg="$gray4"
      overflow="hidden"
      width="100%"
    >
      <Progress.Indicator bg={(color ?? brandColor) as never} rounded={999} />
    </Progress>
  )

  if (!showLabel) {
    return <YStack width="100%">{bar}</YStack>
  }

  return (
    <XStack items="center" gap={12} width="100%">
      <YStack flex={1} minW={0}>
        {bar}
      </YStack>
      <Text fontSize={13} color="$gray10" minW={40} text="right">
        {pct}%
      </Text>
    </XStack>
  )
}
