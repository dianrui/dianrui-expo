import type { ReactNode } from 'react'
import { Text, YStack } from 'tamagui'

export type EmptyStateProps = {
  text?: string
  /** 主标题（可选）：比 `text` 更重的 15/600 一行 */
  title?: string
  /** 图标或插画（可选） */
  icon?: ReactNode
  /** 主操作按钮（可选），如「清空搜索」「重新加载」 */
  action?: ReactNode
  /** Tighter vertical rhythm for table bodies / inline panels. */
  compact?: boolean
}

/**
 * 统一空态：图标（可选）+ 标题/说明 + 操作按钮。
 *
 * 全站 70+ 处空态都走这里，避免有的在卡里、有的在页面上、有的没有下一步操作。
 */
export function EmptyState({ text = '暂无数据', title, icon, action, compact = false }: EmptyStateProps) {
  return (
    <YStack width="100%" items="center" justify="center" py={compact ? 20 : 40} gap={compact ? 6 : 10}>
      {icon ? <YStack items="center" justify="center">{icon}</YStack> : null}

      <YStack items="center" gap={4} px={16}>
        {title ? (
          <Text fontSize={15} fontWeight="600" color="$color" text="center">
            {title}
          </Text>
        ) : null}
        <Text fontSize={compact ? 13 : 14} color="$gray9" text="center">
          {text}
        </Text>
      </YStack>

      {action ? <YStack mt={compact ? 2 : 6}>{action}</YStack> : null}
    </YStack>
  )
}
