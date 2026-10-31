import type { ReactNode } from 'react'
import { useWindowDimensions } from 'react-native'
import Svg, { Path } from 'react-native-svg'
import { Checkbox, ScrollView, Spinner, Text, XStack, YStack } from 'tamagui'

import { EmptyState } from '@/components/kit/EmptyState'
import { useTemplateConfig } from '@/context/TemplateConfigContext'

/**
 * Responsive table per docs/ui-structure-spec.md §4:
 * - desktop (>=900): real table with `$gray2` header, hover rows, right-fixed
 *   operation column and horizontal scroll;
 * - narrow (<900): label/value cards (no horizontal scroll).
 */

/** White tick used inside the checked checkbox (the indicator frame is brand colored). */
function CheckMark({ size = 12 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="m5 13 4 4L19 7"
        stroke="#ffffff"
        strokeWidth={3}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  )
}

export type DataTableColumn<T> = {
  key: string
  title: string
  width?: number
  align?: 'left' | 'center' | 'right'
  /** Marks the operation column (key `__operation` also works). */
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

  const toggleAll = (checked: boolean) => {
    onSelectionChange?.(checked ? allKeys : [])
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

  const tableWidth =
    columns.reduce((sum, column) => sum + (column.width ?? DEFAULT_COLUMN_WIDTH), 0) +
    (selectable ? SELECT_COLUMN_WIDTH : 0)

  return (
    <YStack width="100%">
      <ScrollView horizontal showsHorizontalScrollIndicator>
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
            {columns.map((column) => {
              const operation = column.key === '__operation' || column.fixed === 'right'
              const align: Align = column.align ?? (operation ? 'right' : 'left')
              return (
                <XStack
                  key={column.key}
                  width={column.width ?? DEFAULT_COLUMN_WIDTH}
                  px={8}
                  py={12}
                  items="center"
                  justify={justifyFor(align)}
                >
                  <Text fontSize={14} fontWeight="600" color="$color" numberOfLines={1}>
                    {column.title}
                  </Text>
                </XStack>
              )
            })}
          </XStack>

          {rows.map((row, index) => {
            const key = keyOf(row, index)
            return (
              <XStack
                key={key}
                width={tableWidth}
                borderBottomWidth={1}
                borderColor="$borderColor"
                hoverStyle={{ bg: '$backgroundHover' }}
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
                {columns.map((column) => {
                  const operation = column.key === '__operation' || column.fixed === 'right'
                  const align: Align = column.align ?? (operation ? 'right' : 'left')
                  return (
                    <XStack
                      key={column.key}
                      width={column.width ?? DEFAULT_COLUMN_WIDTH}
                      px={8}
                      py={cellPy}
                      items="center"
                      justify={justifyFor(align)}
                    >
                      {column.render(row, index)}
                    </XStack>
                  )
                })}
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
