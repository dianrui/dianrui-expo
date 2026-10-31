import { Text, XStack } from 'tamagui'

import { AppButton } from '@/components/ui/Button'

export function TablePager({
  loading,
  onNext,
  onPrev,
  page,
  pageSize,
  pages,
  total,
}: {
  loading?: boolean
  onNext: () => void
  onPrev: () => void
  page: number
  pageSize: number
  pages: number
  total: number
}) {
  return (
    <XStack justify="space-between" items="center" gap={12} flexWrap="wrap">
      <Text fontSize={12} color="$gray10">
        共 {total} 条 · 第 {page} / {pages} 页 · 每页 {pageSize} 条
      </Text>
      <XStack gap={8}>
        <AppButton
          size="sm"
          variant="outline"
          disabled={loading || page <= 1}
          onPress={onPrev}
        >
          上一页
        </AppButton>
        <AppButton
          size="sm"
          variant="outline"
          disabled={loading || page >= pages}
          onPress={onNext}
        >
          下一页
        </AppButton>
      </XStack>
    </XStack>
  )
}
