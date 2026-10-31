import { Progress, Text, XStack, YStack } from 'tamagui'

import { useTemplateConfig } from '@/context/TemplateConfigContext'

export type KitProgressProps = {
  /** 0 - 100 */
  value: number
  /** bar height in px (default 8) */
  size?: number
  showLabel?: boolean
}

/**
 * Ant Design `a-progress` line equivalent using Tamagui `Progress` +
 * `Progress.Indicator`. Track is `$gray4`, indicator uses the template brand color.
 */
export function KitProgress({ value, size = 8, showLabel = false }: KitProgressProps) {
  const { brandColor } = useTemplateConfig()
  const pct = Math.max(0, Math.min(100, Math.round(value)))
  const barHeight = Math.max(4, size)

  const bar = (
    <Progress
      value={pct}
      max={100}
      height={barHeight}
      rounded={999}
      bg="$gray4"
      overflow="hidden"
      width="100%"
    >
      <Progress.Indicator bg={brandColor as never} rounded={999} />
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
