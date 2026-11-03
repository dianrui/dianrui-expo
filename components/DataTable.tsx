import type { ReactNode } from 'react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Check } from 'lucide-react-native'
import { Animated, Platform } from 'react-native'
import type { NativeScrollEvent, NativeSyntheticEvent, ViewStyle } from 'react-native'
import { Checkbox, ScrollView, Spinner, Text, XStack, YStack } from 'tamagui'

import { EmptyState } from '@/components/kit/EmptyState'
import { ListCardSkeleton, TableSkeleton } from '@/components/kit/Skeleton'
import { useBreakpoints } from '@/context/BreakpointsContext'
import { useTemplateConfig } from '@/context/TemplateConfigContext'
import { TOUCH_MIN } from '@/theme/layout'

/**
 * Responsive table per docs/ui-structure-spec.md §4:
 * - desktop (>=900): real table with `$gray2` header, hover rows, horizontally
 *   scrollable columns and a pinned (fixed) operation column that stays on the
 *   right edge while the table scrolls;
 * - narrow (<900): label/value cards (no horizontal scroll).
 *
 * 手机卡片不再是「每一列都摊一行」——设备列表 11 列会变成 11 行键值对，
 * 一屏看不完一条数据。现在按 `mobile` 优先级只显示主字段 + 最多 2 个副字段，
 * 其余收进「展开全部字段」，操作列固定在卡片底部。
 */

/** White tick used inside the checked checkbox (the indicator frame is brand colored). */
function CheckMark({ size = 12 }: { size?: number }) {
  return <Check color="#ffffff" size={size} strokeWidth={3} />
}

/** 手机卡片上的列角色。未标注时自动取「第一列主字段 + 随后两列副字段」。 */
export type MobileColumnRole = 'primary' | 'secondary' | 'status' | 'hidden'

export type DataTableColumn<T> = {
  key: string
  title: string
  width?: number
  /** `fill` 时这一列最窄压到多少；不写按声明宽度的 72% 兜底。 */
  minWidth?: number
  align?: 'left' | 'center' | 'right'
  /**
   * AntD `fixed: 'right'`: keeps the column visible on the right edge while the
   * table scrolls horizontally. The operation column is always fixed.
   */
  fixed?: 'right'
  /** 手机卡片里的位置；不写就按列顺序自动安排。 */
  mobile?: MobileColumnRole
  /** 手机卡片里的短标题（列设置里可能叫「设备SN号」，卡片上只需要「SN」）。 */
  mobileTitle?: string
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
  /** 手机卡片整卡点击（一般用来进详情页）。 */
  onRowPress?: (row: T, index: number) => void
  /** 加载骨架的行数。 */
  skeletonRows?: number
  /** 空态里的「下一步」操作（重新加载 / 新建 / 清空筛选） */
  emptyAction?: ReactNode
  /**
   * 宽屏表格铺满容器：把卡片可用宽度按比例分给每一列（列宽只作为比例基准），
   * 容器变宽时等比例拉开、变窄时等比例压缩，右侧不留空、也不出现横向滚动。
   * 压缩有下限（`MIN_FILL_SCALE`），实在放不下才退回横向滚动。
   */
  fill?: boolean
}

const DESKTOP_BREAKPOINT = 900
const DEFAULT_COLUMN_WIDTH = 140
const SELECT_COLUMN_WIDTH = 44
/** `fill` 时单列最多压缩到原宽的 72%，再窄就保留横向滚动，避免文字挤成一两个字。 */
const MIN_FILL_SCALE = 0.72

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
  onRowPress,
  skeletonRows = 3,
     emptyAction,
  fill = false,
}: DataTableProps<T>) {
  const { isDesktop } = useBreakpoints()
  const { brandColor } = useTemplateConfig()
  const wide = isDesktop
  const cellPy = size === 'middle' ? 16 : 12
  const selected = selectedKeys ?? []

  const [viewportWidth, setViewportWidth] = useState(0)
  const [hoveredRow, setHoveredRow] = useState<null | string>(null)
  const [expandedRows, setExpandedRows] = useState<Record<string, boolean>>({})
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

  /** 手机卡片的分区：主字段 / 状态 / 副字段（≤2）/ 其余折叠。 */
  const mobilePlan = useMemo(() => {
    const dataColumns = columns.filter((column) => !isOperationColumn(column))
    const operationColumn = columns.find((column) => isOperationColumn(column))
    const explicit = (role: MobileColumnRole) =>
      dataColumns.filter((column) => column.mobile === role)

    // 没有显式标注时，优先拿「名称 / 姓名 / 电站」当卡片标题，拿「状态」当右上角标签，
    // 这样五十多个列表页不改一行代码也能得到合理的手机卡片。
    const preferredPrimary = dataColumns.find((column) =>
      /(名称|姓名|电站|标题|主题)$/.test(column.title.trim())
    )
    const primary = explicit('primary')[0] ?? preferredPrimary ?? dataColumns[0]
    const status =
      explicit('status')[0] ??
      dataColumns.find(
        (column) =>
          column !== primary &&
          column.mobile !== 'hidden' &&
          // 已显式指定 secondary / primary 的列不再当状态角标，否则同一列会渲染两次
          column.mobile !== 'secondary' &&
          column.mobile !== 'primary' &&
          /状态/.test(column.title)
      )
    const secondary = explicit('secondary').slice(0, 2)

    for (const column of dataColumns) {
      if (secondary.length >= 2) break
      if (column === primary || column === status) continue
      if (column.mobile) continue
      secondary.push(column)
    }

    const shown = new Set<string>(
      [primary?.key, status?.key, ...secondary.map((column) => column.key)].filter(
        (key): key is string => Boolean(key)
      )
    )
    const extra = dataColumns.filter(
      (column) => !shown.has(column.key) && column.mobile !== 'hidden'
    )

    return { primary, status, secondary, extra, operationColumn }
  }, [columns])

  /**
   * `fill` 时按容器宽度分配列宽：声明的 `width` 只当作基准，
   * 容器更宽就整体拉开（右侧不留空），更窄就从各列的余量里扣（紧的列少扣）。
   */
  const columnWidths = useMemo(() => {
    const base = columns.map((column) => column.width ?? DEFAULT_COLUMN_WIDTH)
    const mins = columns.map((column, index) =>
      Math.min(base[index], column.minWidth ?? Math.round(base[index] * MIN_FILL_SCALE))
    )
    const baseSum = base.reduce((sum, width) => sum + width, 0)
    const minSum = mins.reduce((sum, width) => sum + width, 0)
    const available = viewportWidth - (selectable ? SELECT_COLUMN_WIDTH : 0)

    if (!fill || viewportWidth <= 0 || baseSum <= 0 || available <= 0) return base

    // 连最小宽度都放不下：保持最小宽度横向滚动，不在这一屏硬压。
    if (available < minSum) return mins

    const target =
      available >= baseSum
        ? base.map((width) => (width * available) / baseSum)
        : base.map((width, index) => {
            const scale = (baseSum - available) / Math.max(1, baseSum - minSum)
            return width - (width - mins[index]) * scale
          })

    // 取整后把剩下的像素按小数部分从大到小补回去，总宽正好等于容器宽度。
    const widths = target.map((width) => Math.max(1, Math.floor(width)))
    const leftover = Math.round(available - widths.reduce((sum, width) => sum + width, 0))
    const byFraction = target
      .map((width, index) => ({ fraction: width - Math.floor(width), index }))
      .sort((a, b) => b.fraction - a.fraction)
    for (let step = 0; step < leftover && byFraction.length > 0; step += 1) {
      widths[byFraction[step % byFraction.length].index] += 1
    }
    return widths
  }, [columns, fill, selectable, viewportWidth])

  const tableWidth =
    columnWidths.reduce((sum, width) => sum + width, 0) +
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
    hovered: boolean,
    width: number
  ) => {
    const align: Align = isOperationColumn(column) ? 'left' : (column.align ?? 'left')
    const pinned = pinnedKeys.has(column.key)
    const cell = (
      <XStack
        key={column.key}
        width={width}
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
    if (loading && rows.length === 0) {
      return <ListCardSkeleton rows={skeletonRows} />
    }

    return (
      <YStack width="100%" gap={10}>
        {rows.length === 0 ? (
          <EmptyState text={emptyText} action={emptyAction} />
        ) : (
          rows.map((row, index) => {
            const key = keyOf(row, index)
            const expanded = Boolean(expandedRows[key])
            const body = (
              <YStack flex={1} minW={0} gap={8}>
                <XStack items="center" gap={10} width="100%">
                  {mobilePlan.primary ? (
                    <YStack flex={1} minW={0}>
                      {mobilePlan.primary.render(row, index)}
                    </YStack>
                  ) : null}
                  {mobilePlan.status ? (
                    <XStack shrink={0}>{mobilePlan.status.render(row, index)}</XStack>
                  ) : null}
                </XStack>

                {mobilePlan.secondary.length > 0 ? (
                  <XStack width="100%" gap={14} flexWrap="wrap">
                    {mobilePlan.secondary.map((column) => (
                      <YStack
                        key={column.key}
                        minW={0}
                        gap={2}
                        style={{ flexGrow: 1, flexBasis: 132 }}
                      >
                        <Text fontSize={12} lineHeight={16} maxFontSizeMultiplier={1.3} color="$gray10" numberOfLines={1}>
                          {column.mobileTitle ?? column.title}
                        </Text>
                        <YStack minW={0}>{column.render(row, index)}</YStack>
                      </YStack>
                    ))}
                  </XStack>
                ) : null}

                {mobilePlan.extra.length > 0 ? (
                  <YStack width="100%" gap={6}>
                    <XStack
                      items="center"
                      gap={4}
                      minH={TOUCH_MIN - 12}
                      onPress={() =>
                        setExpandedRows((current) => ({ ...current, [key]: !current[key] }))
                      }
                      pressStyle={{ opacity: 0.6 }}
                      aria-label={expanded ? '收起字段' : '展开全部字段'}
                    >
                      <Text fontSize={13} color={brandColor as never}>
                        {expanded
                          ? '收起字段'
                          : `展开全部字段（${mobilePlan.extra.length}）`}
                      </Text>
                    </XStack>

                    {expanded ? (
                      <YStack width="100%" gap={6} pt={2}>
                        {mobilePlan.extra.map((column) => (
                          <XStack key={column.key} width="100%" gap={10} items="flex-start">
                            <Text
                              width={96}
                              shrink={0}
                              fontSize={12}
                              lineHeight={18}
                              color="$gray10"
                            >
                              {column.mobileTitle ?? column.title}
                            </Text>
                            <YStack flex={1} minW={0} items="flex-end">
                              {column.render(row, index)}
                            </YStack>
                          </XStack>
                        ))}
                      </YStack>
                    ) : null}
                  </YStack>
                ) : null}
              </YStack>
            )

            return (
              <YStack
                key={key}
                width="100%"
                rounded={12}
                borderWidth={1}
                borderColor="$borderColor"
                bg="$backgroundStrong"
                overflow="hidden"
              >
                <XStack
                  width="100%"
                  gap={10}
                  items="flex-start"
                  p={14}
                  minH={64}
                  {...(onRowPress
                    ? {
                        onPress: () => onRowPress(row, index),
                        pressStyle: { opacity: 0.7 },
                        cursor: 'pointer',
                        accessibilityRole: 'button' as const,
                      }
                    : null)}
                >
                  {selectable ? (
                    <XStack pt={2}>{rowCheckbox(key, index)}</XStack>
                  ) : null}
                  {body}
                </XStack>

                {mobilePlan.operationColumn ? (
                  <XStack
                    width="100%"
                    px={14}
                    py={8}
                    gap={8}
                    items="center"
                    justify="flex-end"
                    flexWrap="wrap"
                    borderTopWidth={1}
                    borderColor="$borderColor"
                    bg="$background"
                  >
                    {mobilePlan.operationColumn.render(row, index)}
                  </XStack>
                ) : null}
              </YStack>
            )
          })
        )}

        {/* 已有数据时刷新：保留旧数据、底部显示加载条，避免整屏闪成骨架 */}
        {loading ? (
          <XStack width="100%" items="center" justify="center" py={10} gap={8}>
            <Spinner size="small" color="$gray9" />
            <Text fontSize={12} color="$gray10">
              正在刷新…
            </Text>
          </XStack>
        ) : null}
      </YStack>
    )
  }

  return (
    <YStack
      width="100%"
      onLayout={(event) => setViewportWidth(event.nativeEvent.layout.width)}
    >
      {loading && rows.length === 0 ? (
        <TableSkeleton rows={skeletonRows + 2} columns={Math.min(columns.length, 6)} />
      ) : (
        <>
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
                {columns.map((column, index) =>
                  renderCell(
                    column,
                    <Text
                      fontSize={14}
                      fontWeight="600"
                      color="$color"
                      numberOfLines={fill ? 2 : 1}
                    >
                      {column.title}
                    </Text>,
                    12,
                    true,
                    false,
                    columnWidths[index]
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
                    {...(onRowPress
                      ? {
                          onPress: () => onRowPress(row, index),
                          cursor: 'pointer',
                        }
                      : null)}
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
                    {columns.map((column, index) =>
                      renderCell(
                        column,
                        column.render(row, index),
                        cellPy,
                        false,
                        hovered,
                        columnWidths[index]
                      )
                    )}
                  </XStack>
                )
              })}
            </YStack>
          </ScrollView>

          {rows.length === 0 ? <EmptyState text={emptyText} action={emptyAction} /> : null}

          {/* 刷新时保留旧行，只在底部提示，避免整张表闪成骨架 */}
          {loading && rows.length > 0 ? (
            <XStack width="100%" items="center" justify="center" py={10} gap={8}>
              <Spinner size="small" color="$gray9" />
              <Text fontSize={12} color="$gray10">
                正在刷新…
              </Text>
            </XStack>
          ) : null}
        </>
      )}
    </YStack>
  )
}
