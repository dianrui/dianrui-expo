import { Alert, type AlertVariant } from '@/components/ui/Alert'
import { AppButton } from '@/components/ui/Button'
import { Text, XStack, YStack } from 'tamagui'

export type ErrorStateProps = {
  /** 错误文案（接口返回的 msg 或统一兜底文案） */
  message: string
  /** 标题，默认「加载失败」 */
  title?: string
  /** 提供后显示「重试」按钮 */
  onRetry?: () => void
  /** 额外操作（如「返回列表」） */
  extra?: React.ReactNode
  variant?: AlertVariant
}

/**
 * 统一错误态：错误卡片 + 重试按钮。
 *
 * 之前各页面直接渲染 `<Alert variant="error" message={error} />`，用户看到错误
 * 却没有下一步动作；这里把「重试」固定下来，避免每页各写一遍。
 */
export function ErrorState({
  message,
  title = '加载失败',
  onRetry,
  extra,
  variant = 'error',
}: ErrorStateProps) {
  if (!message) return null

  return (
    <YStack width="100%" gap={8}>
      <Alert variant={variant} title={title} message={message} />
      {onRetry || extra ? (
        <XStack width="100%" items="center" justify="flex-end" gap={8} flexWrap="wrap">
          {extra}
          {onRetry ? (
            <AppButton size="sm" variant="default" onPress={onRetry}>
              重试
            </AppButton>
          ) : null}
        </XStack>
      ) : null}
    </YStack>
  )
}

/** 纯文本错误行（表单一类的小范围错误，不需要大卡片） */
export function InlineError({ text }: { text: string }) {
  return (
    <Text fontSize={13} lineHeight={20} color="$red10">
      {text}
    </Text>
  )
}
