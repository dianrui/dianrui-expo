import type { ReactNode } from 'react'
import { Text, useMedia, XStack, YStack } from 'tamagui'

export type DescriptionItem = {
  label: string
  value: ReactNode
  /** how many grid columns this item spans (clamped to `columns`) */
  span?: number
}

export type DescriptionsProps = {
  items: DescriptionItem[]
  columns?: 1 | 2 | 3
  bordered?: boolean
  size?: 'sm' | 'md'
}

type Row = Array<{ item: DescriptionItem; span: number } | null>

/**
 * Text-like values keep the 14px `$color` styling; anything else (Tag, link,
 * custom node) is rendered as-is so components never end up inside a `Text`.
 */
function DescriptionValue({ value, size }: { value: ReactNode; size: number }) {
  if (value === null || value === undefined || value === '') {
    return (
      <Text fontSize={size} color="$color">
        —
      </Text>
    )
  }
  if (typeof value === 'string' || typeof value === 'number') {
    return (
      <Text fontSize={size} color="$color">
        {value}
      </Text>
    )
  }
  return <>{value}</>
}

function buildRows(items: DescriptionItem[], columns: number): Row[] {
  const rows: Row[] = []
  let row: Row = []
  let used = 0

  for (const item of items) {
    const span = Math.min(Math.max(item.span ?? 1, 1), columns)
    if (used + span > columns && used > 0) {
      while (used < columns) {
        row.push(null)
        used += 1
      }
      rows.push(row)
      row = []
      used = 0
    }
    row.push({ item, span })
    used += span
  }

  if (row.length > 0) {
    while (used < columns) {
      row.push(null)
      used += 1
    }
    rows.push(row)
  }

  return rows
}

/**
 * Ant Design `a-descriptions` equivalent. Label is 13px gray, value is 14px
 * `$color`; layout switches to a single column below the `md` breakpoint.
 */
export function Descriptions({
  items,
  columns = 3,
  bordered = false,
  size = 'md',
}: DescriptionsProps) {
  const media = useMedia()
  const isMobile = media['max-md']
  const cols = isMobile ? 1 : columns
  const rows = buildRows(items, cols)
  const compact = size === 'sm'
  const labelSize = compact ? 12 : 13
  const valueSize = compact ? 13 : 14
  const cellPy = compact ? 8 : 10

  if (bordered) {
    return (
      <YStack borderWidth={1} borderColor="$borderColor" rounded={4} overflow="hidden" width="100%">
        {rows.map((row, rowIndex) => (
          <XStack
            key={`row-${rowIndex}`}
            borderBottomWidth={rowIndex === rows.length - 1 ? 0 : 1}
            borderColor="$borderColor"
            items="stretch"
          >
            {row.map((cell, cellIndex) => (
              <YStack
                key={`cell-${rowIndex}-${cellIndex}`}
                flex={cell?.span ?? 1}
                minW={0}
                borderRightWidth={cellIndex === row.length - 1 ? 0 : 1}
                borderColor="$borderColor"
              >
                {cell ? (
                  <>
                    <YStack bg="$gray2" px={12} py={compact ? 6 : 8}>
                      <Text fontSize={labelSize} color="$gray10" numberOfLines={1}>
                        {cell.item.label}
                      </Text>
                    </YStack>
                    {/*
                     * 只能 `grow={1}` + `flexBasis: auto`：写成 `flex={1}` 会得到
                     * `flex-basis: 0`，而单元格高度由内容决定，Yoga 量出 0 高，
                     * 值会被下一行压住（标签行高盖住正文）。
                     */}
                    <YStack grow={1} style={{ flexBasis: 'auto' }} px={12} py={cellPy}>
                      <DescriptionValue value={cell.item.value} size={valueSize} />
                    </YStack>
                  </>
                ) : null}
              </YStack>
            ))}
          </XStack>
        ))}
      </YStack>
    )
  }

  return (
    <YStack gap={16} width="100%">
      {rows.map((row, rowIndex) => (
        <XStack key={`row-${rowIndex}`} gap={24} items="flex-start" flexWrap="nowrap">
          {row.map((cell, cellIndex) =>
            cell ? (
              <YStack key={`cell-${rowIndex}-${cellIndex}`} flex={cell.span} minW={0} gap={4}>
                <Text fontSize={labelSize} color="$gray10" numberOfLines={1}>
                  {cell.item.label}
                </Text>
                <DescriptionValue value={cell.item.value} size={valueSize} />
              </YStack>
            ) : (
              <YStack key={`fill-${rowIndex}-${cellIndex}`} flex={1} />
            )
          )}
        </XStack>
      ))}
    </YStack>
  )
}
