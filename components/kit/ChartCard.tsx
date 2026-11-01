import type { ReactNode } from 'react'
import { Text, useMedia, XStack, YStack } from 'tamagui'

export type ChartCardProps = {
  title: string
  extra?: ReactNode
  children: ReactNode
  /** fixed content height in px (charts usually pass 300) */
  height?: number
}

/**
 * Ant Design `a-card` with title + extra (mirrors
 * `power-station/components/chart-card.vue`). White card, header 16/600,
 * right-aligned `extra`, content area below.
 */
export function ChartCard({ title, extra, children, height }: ChartCardProps) {
  const media = useMedia()
  const compact = media['max-md']
  const pad = compact ? 16 : 20

  return (
    <YStack
      minW={0}
      bg="$backgroundStrong"
      borderWidth={1}
      borderColor="$borderColor"
      rounded={12}
      overflow="hidden"
    >
      <XStack
        items="center"
        justify="space-between"
        gap={12}
        px={pad}
        py={compact ? 12 : 16}
        borderBottomWidth={1}
        borderColor="$borderColor"
        flexWrap="wrap"
      >
        <Text fontSize={16} fontWeight="600" color="$color" flex={1} minW={0} numberOfLines={1}>
          {title}
        </Text>
        {extra ? (
          // `shrink`/`minW` let the action row wrap inside the header instead of
          // overflowing the card when the viewport is narrow (RN-Web defaults to
          // flex-shrink: 0 for views).
          <XStack items="center" gap={8} flexWrap="wrap" minW={0} shrink={1}>
            {extra}
          </XStack>
        ) : null}
      </XStack>

      <YStack px={pad} py={pad} gap={12} minW={0} height={height}>
        {children}
      </YStack>
    </YStack>
  )
}
