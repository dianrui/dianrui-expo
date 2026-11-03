import { Alert, type AlertVariant } from '@/components/ui/Alert'
import { AppButton } from '@/components/ui/Button'
import { usePageRefreshState } from '@/context/PageRefreshContext'
import { Text, XStack, YStack } from 'tamagui'

export type ErrorStateProps = {
  /** 错误文案（接口返回的 msg 或统一兜底文案） */
  message: string
  /** 标题，默认「加载失败」 */
  title?: string
  /** 自定义重试；不传时会尝试用页面注册的下拉刷新回调 */
  onRetry?: () => void
  /** 额外操作（如「返回列表」） */
  extra?: React.ReactNode
  variant?: AlertVariant
}

/**
 * 统一错误态：错误卡片 + 重试按钮。
 *
 * 之前各页面直接渲染 `<Alert variant="error" message={error} />`，用户看到错误
 * 却没有下一步动作。这里默认复用页面通过 `usePageRefresh` 注册的加载函数，
 * 所以列表页不用逐个改也能有可用的「重试」。
 */
export function ErrorState({
  message,
  title = '加载失败',
  onRetry,
  extra,
  variant = 'error',
}: ErrorStateProps) {
  const refresh = usePageRefreshState()
  const retry = onRetry ?? (refresh.enabled ? refresh.reload : undefined)

  if (!message) return null

  return (
    <YStack width="100%" gap={8}>
      <Alert variant={variant} title={title} message={message} />
      {retry || extra ? (
        <XStack width="100%" items="center" justify="flex-end" gap={8} flexWrap="wrap">
          {extra}
          {retry ? (
            <AppButton
              size="sm"
              variant="default"
              loading={refresh.refreshing}
              onPress={retry}
            >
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
