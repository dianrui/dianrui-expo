import { YStack } from 'tamagui'

import { usePageActions } from '@/context/PageActionsContext'

/**
 * 手机端吸底操作条：渲染当前页面通过 `FormActions` 注册的按钮。
 * 位置在滚动区之下、底部导航之上，滚动内容不会被遮挡。
 */
export function PageActionsBar() {
  const ctx = usePageActions()
  if (!ctx?.actions) return null

  return (
    <YStack
      width="100%"
      bg="$backgroundStrong"
      borderTopWidth={1}
      borderColor="$borderColor"
      px={16}
      py={10}
      gap={8}
    >
      {ctx.actions}
    </YStack>
  )
}
