import type { ReactNode } from 'react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Check } from 'lucide-react-native'
import { Animated, Platform, useWindowDimensions } from 'react-native'
import type { NativeScrollEvent, NativeSyntheticEvent, ViewStyle } from 'react-native'
import { Checkbox, ScrollView, Spinner, Text, XStack, YStack } from 'tamagui'

import { EmptyState } from '@/components/kit/EmptyState'
import { useTemplateConfig } from '@/context/TemplateConfigContext'

/**
 * Responsive table per docs/ui-structure-spec.md §4:
 * - desktop (>=900): real table with `$gray2` header, hover rows, horizontally
 *   scrollable columns and a pinned (fixed) operation column that stays on the
 *   right edge while the table scrolls;
 * - narrow (<900): label/value cards (no horizontal scroll).
 */

/** White tick used inside the checked checkbox (the indicator frame is brand colored). */
function CheckMark({ size = 12 }: { size?: number }) {
  return <Check color="#ffffff" size={size} strokeWidth={3} />
}

export type DataTableColumn<T> = {
  key: string
  title: string
  width?: number
  align?: 'left' | 'center' | 'right'
  /**
   * AntD `fixed: 'right'`: keeps the column visible on the right edge while the
   * table scrolls horizontally. The operation column is always fixed.
   */
  fixed?: 'right'
  render: (row: T, index: number) => ReactNode
}

export type DataTableProps<T> = {
  columns: DataTableColumn<T>[]
  rows: T[]
  rowKey?: (row: T, index: number) => string
  size?: 'small' | 'middle'
  selectable?: boolean
  selectedKeys?: string[]
  onSelectionChange?: (keys: string[]) => void
  emptyText?: string
  loading?: boolean
}

const DESKTOP_BREAKPOINT = 900
const DEFAULT_COLUMN_WIDTH = 140
const SELECT_COLUMN_WIDTH = 44

type Align = 'left' | 'center' | 'right'

function justifyFor(align: Align): 'flex-start' | 'center' | 'flex-end' {
  if (align === 'center') return 'center'
  if (align === 'right') return 'flex-end'
  return 'flex-start'
}

/** 操作列：内容一律靠左对齐（`__operation` 或标题为「操作」）。 */
function isOperationColumn<T>(column: DataTableColumn<T>) {
  return column.key === '__operation' || column.title.trim() === '操作'
}

/** 固定列：横向滚动时钉在表格右边缘；操作列默认固定。 */
function isPinnedColumn<T>(column: DataTableColumn<T>) {
  return isOperationColumn(column) || column.fixed === 'right'
}

export function DataTable<T>({
  columns,
  rows,
  rowKey,
  size = 'small',
  selectable = false,
  selectedKeys,
  onSelectionChange,
  emptyText = '暂无数据',
  loading = false,
}: DataTableProps<T>) {
  const { width } = useWindowDimensions()
  const { brandColor } = useTemplateConfig()
  const wide = width >= DESKTOP_BREAKPOINT
  const cellPy = size === 'middle' ? 16 : 12
  const selected = selectedKeys ?? []

  const [viewportWidth, setViewportWidth] = useState(0)
  const [hoveredRow, setHoveredRow] = useState<null | string>(null)
  const scrollX = useRef(new Animated.Value(0)).current
  const maxScroll = useRef(new Animated.Value(0)).current
  const lastScrollX = useRef(0)

  const keyOf = (row: T, index: number) =>
    rowKey ? rowKey(row, index) : String((row as { id?: string | number }).id ?? index)

  const allKeys = rows.map((row, index) => keyOf(row, index))
  const allSelected = selectable && allKeys.length > 0 && allKeys.every((key) => selected.includes(key))

  const toggleRow = (key: string, checked: boolean) => {
    if (!onSelectionChange) return
    if (checked) {
      onSelectionChange(selected.includes(key) ? selected : [...selected, key])
      return
    }
    onSelectionChange(selected.filter((item) => item !== key))
  }

  /**
   * 表头勾选只作用于当前页：勾选时并入已选（跨页选择不被清空），取消时只移除本页。
   */
  const toggleAll = (checked: boolean) => {
    if (!onSelectionChange) return
    if (!checked) {
      onSelectionChange(selected.filter((key) => !allKeys.includes(key)))
      return
    }
    const merged = [...selected]
    for (const key of allKeys) if (!merged.includes(key)) merged.push(key)
    onSelectionChange(merged)
  }

  const rowCheckbox = (key: string, index: number) => (
    <Checkbox
      size="$4"
      checked={selected.includes(key)}
      onCheckedChange={(value) => toggleRow(key, value === true)}
      activeStyle={{ bg: brandColor as any }}
      aria-label={`选择第 ${index + 1} 行`}
    >
      <Checkbox.Indicator>
        <CheckMark />
      </Checkbox.Indicator>
    </Checkbox>
  )

  const tableWidth =
    columns.reduce((sum, column) => sum + (column.width ?? DEFAULT_COLUMN_WIDTH), 0) +
    (selectable ? SELECT_COLUMN_WIDTH : 0)

  /** 只有排在最后的连续固定列可以钉在右边缘（其余列跟内容一起滚动）。 */
  const pinnedKeys = useMemo(() => {
    const keys = new Set<string>()
    for (let index = columns.length - 1; index >= 0; index -= 1) {
      if (!isPinnedColumn(columns[index])) break
      keys.add(columns[index].key)
    }
    return keys
  }, [columns])

  /**
   * 固定列随横向滚动反向平移，始终停在可视区右边缘：
   * `scrollX - maxScroll`（`maxScroll` 为 0 时不平移，没有横向溢出）。
   */
  const pinTranslate = useMemo(() => Animated.subtract(scrollX, maxScroll), [maxScroll, scrollX])
  const pinStyle = useMemo(
    () => ({ transform: [{ translateX: pinTranslate }] }) as Animated.WithAnimatedValue<ViewStyle>,
    [pinTranslate]
  )

  useEffect(() => {
    if (viewportWidth <= 0) return
    const limit = Math.max(0, tableWidth - viewportWidth)
    maxScroll.setValue(limit)
    // 窗口尺寸变化后浏览器会把滚动位置夹到新的最大值，固定列的偏移要跟着回到 0。
    const nextScrollX = Math.min(lastScrollX.current, limit)
    lastScrollX.current = nextScrollX
    scrollX.setValue(nextScrollX)
  }, [maxScroll, scrollX, tableWidth, viewportWidth])

  const handleScroll = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const offset = event.nativeEvent.contentOffset.x
    lastScrollX.current = offset
    scrollX.setValue(offset)
  }

  /** 单元格：操作列内容靠左，固定列额外加底色与左侧分隔线（遮住滚过的内容）。 */
  const renderCell = (
    column: DataTableColumn<T>,
    content: ReactNode,
    py: number,
    header: boolean,
    hovered: boolean
  ) => {
    const align: Align = isOperationColumn(column) ? 'left' : (column.align ?? 'left')
    const pinned = pinnedKeys.has(column.key)
    const cell = (
      <XStack
        key={column.key}
        width={column.width ?? DEFAULT_COLUMN_WIDTH}
        px={8}
        py={py}
        items="center"
        justify={justifyFor(align)}
        {...(pinned
          ? {
              // 固定列自带底色：横向滚动时盖住从下面滚过的单元格；行 hover 时跟着变色。
              bg: header ? '$gray2' : hovered ? '$backgroundHover' : '$backgroundStrong',
              borderColor: '$borderColor',
              borderLeftWidth: 1,
              grow: 1,
            }
          : null)}
      >
        {content}
      </XStack>
    )

    if (!pinned) return cell

    return (
      <Animated.View key={column.key} style={pinStyle}>
        {cell}
      </Animated.View>
    )
  }

  if (!wide) {
    return (
      <YStack width="100%" gap={10}>
        {loading ? (
          <YStack width="100%" items="center" py={40}>
            <Spinner size="large" color="$gray9" />
          </YStack>
        ) : rows.length === 0 ? (
          <EmptyState text={emptyText} />
        ) : (
          rows.map((row, index) => {
            const key = keyOf(row, index)
            return (
              <XStack
                key={key}
                width="100%"
                gap={10}
                items="flex-start"
                rounded={12}
                borderWidth={1}
                borderColor="$borderColor"
                bg="$backgroundStrong"
                p={14}
              >
                {selectable ? (
                  <XStack pt={2}>{rowCheckbox(key, index)}</XStack>
                ) : null}
                <YStack flex={1} minW={0} gap={8}>
                  {columns.map((column) => (
                    <XStack key={column.key} gap={10} items="flex-start">
                      <Text width={110} fontSize={12} color="$gray10">
                        {column.title}
                      </Text>
                      <XStack flex={1} minW={0} justify="flex-end">
                        {column.render(row, index)}
                      </XStack>
                    </XStack>
                  ))}
                </YStack>
              </XStack>
            )
          })
        )}
      </YStack>
    )
  }

  return (
    <YStack
      width="100%"
      onLayout={(event) => setViewportWidth(event.nativeEvent.layout.width)}
    >
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator
        onScroll={handleScroll}
        scrollEventThrottle={16}
      >
        <YStack minW={tableWidth}>
          <XStack
            width={tableWidth}
            bg="$gray2"
            borderBottomWidth={1}
            borderColor="$borderColor"
          >
            {selectable ? (
              <XStack
                width={SELECT_COLUMN_WIDTH}
                px={8}
                py={12}
                items="center"
                justify="center"
              >
                <Checkbox
                  size="$4"
                  checked={allSelected}
                  onCheckedChange={(value) => toggleAll(value === true)}
                  activeStyle={{ bg: brandColor as any }}
                  aria-label="全选"
                >
                  <Checkbox.Indicator>
                    <CheckMark />
                  </Checkbox.Indicator>
                </Checkbox>
              </XStack>
            ) : null}
            {columns.map((column) =>
              renderCell(
                column,
                <Text fontSize={14} fontWeight="600" color="$color" numberOfLines={1}>
                  {column.title}
                </Text>,
                12,
                true,
                false
              )
            )}
          </XStack>

          {rows.map((row, index) => {
            const key = keyOf(row, index)
            const hovered = hoveredRow === key
            return (
              <XStack
                key={key}
                width={tableWidth}
                borderBottomWidth={1}
                borderColor="$borderColor"
                bg={hovered ? '$backgroundHover' : undefined}
                {...(Platform.OS === 'web'
                  ? {
                      onPointerEnter: () => setHoveredRow(key),
                      onPointerLeave: () =>
                        setHoveredRow((current) => (current === key ? null : current)),
                    }
                  : null)}
              >
                {selectable ? (
                  <XStack
                    width={SELECT_COLUMN_WIDTH}
                    px={8}
                    py={cellPy}
                    items="center"
                    justify="center"
                  >
                    {rowCheckbox(key, index)}
                  </XStack>
                ) : null}
                {columns.map((column) =>
                  renderCell(column, column.render(row, index), cellPy, false, hovered)
                )}
              </XStack>
            )
          })}
        </YStack>
      </ScrollView>

      {loading ? (
        <YStack width="100%" items="center" py={40}>
          <Spinner size="large" color="$gray9" />
        </YStack>
      ) : rows.length === 0 ? (
        <EmptyState text={emptyText} />
      ) : null}
    </YStack>
  )
}
