import { Text, YStack } from 'tamagui'

export type EmptyStateProps = {
  text?: string
  /** Tighter vertical rhythm for table bodies / inline panels. */
  compact?: boolean
}

/** Centered muted placeholder — Ant Design `a-empty` equivalent. */
export function EmptyState({ text = '暂无数据', compact = false }: EmptyStateProps) {
  return (
    <YStack width="100%" items="center" justify="center" py={compact ? 20 : 40} gap={4}>
      <Text fontSize={14} color="$gray9">
        {text}
      </Text>
    </YStack>
  )
}
