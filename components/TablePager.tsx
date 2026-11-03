import { Text, XStack, YStack } from 'tamagui'

import { AppButton } from '@/components/ui/Button'
import { useBreakpoints } from '@/context/BreakpointsContext'
import { formatNumber } from '@/lib/format'

/**
 * Right-aligned pagination matching the Ant Design `a-pagination` used by the
 * Vue reference pages: `第 x-y 条/总共 n 条` on the left, page size + page
 * buttons on the right. Legacy props (`onPrev` / `onNext` / `pages`) still work.
 */

export type TablePagerProps = {
  page?: number
  pageSize?: number
  total?: number
  /** Pre-computed page count; derived from total/pageSize when omitted. */
  pages?: number
  loading?: boolean
  onPrev?: () => void
  onNext?: () => void
  onPageChange?: (page: number) => void
  onPageSizeChange?: (size: number) => void
  pageSizeOptions?: number[]
  showSizeChanger?: boolean
  /** 手机端改为「加载更多」：提供后不再渲染翻页按钮 */
  onLoadMore?: () => void
  /** 已加载条数（配合 onLoadMore 显示进度） */
  loadedCount?: number
}

const DEFAULT_PAGE_SIZE = 10
const DEFAULT_PAGE_SIZE_OPTIONS = [10, 20, 50]
const MAX_PAGE_BUTTONS = 5

function pageWindow(current: number, totalPages: number): number[] {
  if (totalPages <= 0) return []
  const count = Math.min(MAX_PAGE_BUTTONS, totalPages)
  let start = Math.max(1, current - Math.floor(count / 2))
  const end = Math.min(totalPages, start + count - 1)
  start = Math.max(1, end - count + 1)
  return Array.from({ length: end - start + 1 }, (_, index) => start + index)
}

export function TablePager({
  page = 1,
  pageSize = DEFAULT_PAGE_SIZE,
  total = 0,
  pages,
  loading = false,
  onPrev,
  onNext,
  onPageChange,
  onPageSizeChange,
  pageSizeOptions = DEFAULT_PAGE_SIZE_OPTIONS,
  showSizeChanger,
  onLoadMore,
  loadedCount,
}: TablePagerProps) {
  const size = pageSize > 0 ? pageSize : DEFAULT_PAGE_SIZE
  const totalPages = pages ?? (total > 0 ? Math.ceil(total / size) : 1)
  const current = Math.min(Math.max(page, 1), Math.max(totalPages, 1))
  const { isPhone } = useBreakpoints()

  const rangeStart = total === 0 ? 0 : (current - 1) * size + 1
  const rangeEnd = Math.min(current * size, total)

  const goPrev = () => {
    if (loading || current <= 1) return
    if (onPageChange) onPageChange(current - 1)
    else onPrev?.()
  }

  const goNext = () => {
    if (loading || current >= totalPages) return
    if (onPageChange) onPageChange(current + 1)
    else onNext?.()
  }

  const options = pageSizeOptions.length > 0 ? pageSizeOptions : DEFAULT_PAGE_SIZE_OPTIONS
  const cyclePageSize = () => {
    if (!onPageSizeChange) return
    const index = options.indexOf(size)
    const next = options[(index + 1) % options.length] ?? options[0] ?? DEFAULT_PAGE_SIZE
    onPageSizeChange(next)
  }

  const showSizer = onPageSizeChange != null && showSizeChanger !== false

  // 手机 + 支持累加加载：改为「加载更多」，避免翻页后回到顶部
  if (isPhone && onLoadMore) {
    const loaded = loadedCount ?? total
    const hasMore = loaded < total
    // 一条都没有时让表格自己的空态说话，避免出现两个「暂无数据」
    if (total === 0) return null
    return (
      <YStack
        width="100%"
        items="center"
        gap={6}
        borderTopWidth={1}
        borderColor="$borderColor"
        mt={8}
        pt={12}
        pb={4}
      >
        {hasMore ? (
          <AppButton size="sm" variant="default" block loading={loading} onPress={onLoadMore}>
            {`加载更多（已显示 ${formatNumber(loaded)}/${formatNumber(total)}）`}
          </AppButton>
        ) : (
          <Text fontSize={12} color="$gray9">
            {`已全部加载（共 ${formatNumber(loaded)} 条）`}
          </Text>
        )}
      </YStack>
    )
  }

  // 手机：只保留「上一页 / 当前页 / 下一页」，8 个 32px 按钮换行会吃掉半屏。
  if (isPhone) {
    return (
      <XStack
        width="100%"
        items="center"
        justify="space-between"
        gap={10}
        flexWrap="wrap"
        borderTopWidth={1}
        borderColor="$borderColor"
        mt={8}
        pt={12}
        pb={4}
      >
        <Text fontSize={13} color="$gray10" numberOfLines={1}>
          第 {formatNumber(rangeStart)}-{formatNumber(rangeEnd)} 条/共 {formatNumber(total)} 条
        </Text>

        <XStack items="center" gap={8}>
          <AppButton
            size="sm"
            variant="default"
            disabled={loading || current <= 1}
            onPress={goPrev}
          >
            上一页
          </AppButton>
          <Text fontSize={13} fontWeight="600" color="$color" minW={52} text="center">
            {current}/{Math.max(totalPages, 1)}
          </Text>
          <AppButton
            size="sm"
            variant="default"
            disabled={loading || current >= totalPages}
            onPress={goNext}
          >
            下一页
          </AppButton>
        </XStack>
      </XStack>
    )
  }

  return (
    <XStack
      width="100%"
      items="center"
      justify="flex-end"
      gap={12}
      flexWrap="wrap"
      borderTopWidth={1}
      borderColor="$borderColor"
      mt={8}
      pt={16}
      pb={4}
    >
      <Text fontSize={14} color="$gray10">
        第 {formatNumber(rangeStart)}-{formatNumber(rangeEnd)} 条/总共 {formatNumber(total)} 条
      </Text>

      <XStack items="center" gap={8} flexWrap="wrap" justify="flex-end">
        {showSizer ? (
          <AppButton size="sm" variant="default" onPress={cyclePageSize}>
            {size} 条/页
          </AppButton>
        ) : null}

        <AppButton
          size="sm"
          variant="default"
          disabled={loading || current <= 1}
          onPress={goPrev}
        >
          上一页
        </AppButton>

        {onPageChange
          ? pageWindow(current, totalPages).map((pageNumber) => (
              <AppButton
                key={pageNumber}
                size="sm"
                variant={pageNumber === current ? 'primary' : 'default'}
                disabled={loading}
                onPress={() => onPageChange(pageNumber)}
              >
                {String(pageNumber)}
              </AppButton>
            ))
          : null}

        <AppButton
          size="sm"
          variant="default"
          disabled={loading || current >= totalPages}
          onPress={goNext}
        >
          下一页
        </AppButton>
      </XStack>
    </XStack>
  )
}
