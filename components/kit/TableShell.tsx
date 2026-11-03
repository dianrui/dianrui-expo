import { SlidersHorizontal, X } from 'lucide-react-native'
import { useRouter } from 'expo-router'
import {
  Children,
  useEffect,
  createContext,
  isValidElement,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import { Text, XStack, YStack, type YStackProps } from 'tamagui'

import { BreadcrumbTrail } from '@/components/PageBreadcrumb'
import { AppButton } from '@/components/ui/Button'
import { useBreakpoints } from '@/context/BreakpointsContext'
import { useFilterSession, useInFilterPage } from '@/context/FilterSessionContext'
import { useTemplateConfig } from '@/context/TemplateConfigContext'
import { gray } from '@/theme/colors'
import { PHONE_BUTTON_HEIGHT, TOUCH_MIN } from '@/theme/layout'

/**
 * Layout kit for the list/detail page skeletons described in
 * docs/ui-structure-spec.md (§2, §3). Every primitive maps 1:1 onto the
 * Ant Design / Vben blocks used by the Vue reference pages.
 */

const CARD_RADIUS = 12
export const FILTER_GRID_GAP_X = 24
export const FILTER_GRID_GAP_Y = 20
/** 三列筛选需要的最小栅格宽度：每列 240 + 两处 24 间距。 */
const FILTER_GRID_THREE_COLUMN_MIN = 768
const FILTER_ROW_LABEL_WIDTH = 92
const FILTER_ROW_LABEL_WIDTH_MOBILE = 84

export type CardBoxProps = Omit<YStackProps, 'p'> & {
  children?: ReactNode
  /** Padding in px. Cards default to no padding so callers decide the inner rhythm. */
  p?: number
  /**
   * 手机端去掉卡片外观（白底 / 描边 / 圆角 / 阴影 / 内边距）。
   *
   * 用于「列表容器」：手机上行本身就是一张卡片，外层再包一层就是卡片套卡片。
   * 桌面端不受影响，仍按原样式渲染。
   */
  flatOnPhone?: boolean
}

/** White rounded card: `$backgroundStrong`, radius 12, 1px border, soft shadow. */
export function CardBox({ children, p, flatOnPhone = false, ...stackProps }: CardBoxProps) {
  const { isPhone } = useBreakpoints()
  const flat = flatOnPhone && isPhone

  return (
    <YStack
      {...(flat
        ? null
        : {
            bg: '$backgroundStrong' as const,
            borderWidth: 1,
            borderColor: '$borderColor' as const,
            rounded: CARD_RADIUS,
            shadowColor: '$shadowColor' as const,
            shadowOpacity: 0.08,
            shadowRadius: 12,
            shadowOffset: { width: 0, height: 2 },
            elevation: 1,
          })}
      {...(!flat && p != null ? { p } : null)}
      {...stackProps}
    >
      {children}
    </YStack>
  )
}

/* -------------------------------------------------------------------------- */
/* Page                                                                       */
/* -------------------------------------------------------------------------- */

export type PageShellProps = {
  title: string
  description?: string
  /** Header actions, right aligned (Vben `Page` `#extra` slot). */
  extra?: ReactNode
  /**
   * 不渲染面包屑，改为渲染 24/600 的大标题。
   *
   * 用于「作为根页面」的次级页；手机端也整体走这个形态 —— 面包屑在窄屏上
   * 既占一行又只有 12px，去掉后直接用页面标题当 H1 更清楚。
   */
  hideBreadcrumb?: boolean
  children?: ReactNode
}

function Breadcrumb({ title }: { title: string }) {
  return <BreadcrumbTrail title={title} />
}

const PageContentContext = createContext(false)

/**
 * Vben `Page` equivalent: breadcrumb on the left (the crumb trail replaces the
 * former 24/600 page title), optional description under it, `extra` header
 * actions right aligned, and a 24px content stack.
 */
export function PageShell({
  title,
  description,
  extra,
  hideBreadcrumb = false,
  children,
}: PageShellProps) {
  const { isPhone } = useBreakpoints()
  // Page padding is owned by `layout/AppLayout.tsx` (16 / 20 like Vben `Page`);
  // adding it here too would double the gutter to 32–44px.
  return (
    <YStack width="100%" gap={isPhone ? 16 : 24}>
      <XStack
        width="100%"
        items="center"
        justify="space-between"
        gap={16}
        flexWrap="wrap"
      >
        <YStack flex={1} minW={0} gap={4}>
          {hideBreadcrumb || isPhone ? (
            <Text
              maxFontSizeMultiplier={1.3}
              fontSize={isPhone ? 20 : 24}
              fontWeight="600"
              color="$color"
              letterSpacing={-0.3}
              numberOfLines={2}
            >
              {title}
            </Text>
          ) : (
            <Breadcrumb title={title} />
          )}
          {description ? (
            <Text fontSize={isPhone ? 13 : 14} color="$gray10">
              {description}
            </Text>
          ) : null}
        </YStack>

        {extra ? (
          <XStack
            items="center"
            gap={8}
            flexWrap="wrap"
            justify="flex-end"
            shrink={0}
          >
            {extra}
          </XStack>
        ) : null}
      </XStack>

      <PageContentContext.Provider value={true}>
        <YStack width="100%" gap={24}>
          {children}
        </YStack>
      </PageContentContext.Provider>
    </YStack>
  )
}

/* -------------------------------------------------------------------------- */
/* Filter                                                                     */
/* -------------------------------------------------------------------------- */

export type FilterCardProps = {
  children?: ReactNode
  /** 重置 / 查询 buttons. Absolutely placed top-right on wide screens. */
  actions?: ReactNode
}

/** 从页面传入的 actions（重置 / 查询按钮）里解析出回调，供次级筛选页使用。 */
function readFilterActions(actions: ReactNode) {
  const result: { query?: () => void; reset?: () => void } = {}

  const walk = (node: ReactNode) => {
    if (!isValidElement(node)) return
    const props = node.props as { children?: ReactNode; onPress?: unknown }
    const label = typeof props.children === 'string' ? props.children.trim() : ''
    if (typeof props.onPress === 'function') {
      if (label.includes('查询')) result.query = props.onPress as () => void
      else if (label.includes('重置')) result.reset = props.onPress as () => void
    }
    Children.forEach(props.children, walk)
  }

  Children.forEach(actions, walk)
  return result
}

/** 把 FilterCard 的 children（通常是 FilterGrid）展开成筛选行数组。 */
function filterRowsOf(children: ReactNode) {
  const list = Children.toArray(children)
  const rows: ReactNode[] = []
  for (const node of list) {
    if (isValidElement(node) && node.type === FilterGrid) {
      rows.push(...Children.toArray((node.props as { children?: ReactNode }).children))
    } else {
      rows.push(node)
    }
  }
  return rows
}

/**
 * Filter card: white card, 24 (16 mobile) padding, 24 (20 mobile) bottom gap.
 *
 * 手机端筛选不再内联：卡片收敛成「筛选（n）+ 已选条件 + 查询」一条，点「筛选」
 * 跳到 `/filters` 次级页填写，查询后返回列表。桌面端保持原样。
 */
export function FilterCard({ children, actions }: FilterCardProps) {
  const { isPhone, isDesktop } = useBreakpoints()
  const router = useRouter()
  const filterSession = useFilterSession()
  const mobile = isPhone
  const wide = isDesktop
  const pad = mobile ? 16 : 24
  // PageShell already owns the 24px vertical rhythm between cards; only add the
  // reference margin when the card is used outside a PageShell.
  const inPageContent = useContext(PageContentContext)
  const mb = inPageContent ? 0 : mobile ? 20 : 24
  const handlers = useMemo(() => readFilterActions(actions), [actions])
  const activeChips = useMemo(
    () => (mobile ? collectActiveFilters(filterRowsOf(children)) : []),
    [children, mobile]
  )

  // 手机：把筛选表单注册给 /filters 次级页（页面仍挂载，状态不回丢）
  // 手机：把筛选表单注册给 /filters 次级页（页面仍挂载，状态不回丢）
  // 注意依赖只取稳定的 setSession：把整个 context 当依赖会因 session 变化 -> 重注册 -> 死循环
  const setFilterSession = filterSession?.setSession
  useEffect(() => {
    if (!mobile || !setFilterSession) return
    setFilterSession({
      content: children,
      query: handlers.query,
      reset: handlers.reset,
    })
  }, [children, handlers.query, handlers.reset, mobile, setFilterSession])

  if (mobile) {
    return (
      <CardBox p={12} mb={mb}>
        <XStack width="100%" items="center" gap={8} flexWrap="wrap">
          <XStack
            items="center"
            gap={6}
            px={12}
            minH={PHONE_BUTTON_HEIGHT}
            rounded={8}
            borderWidth={1}
            borderColor="$borderColor"
            bg="$backgroundStrong"
            cursor="pointer"
            pressStyle={{ opacity: 0.7 }}
            hitSlop={{ top: 4, bottom: 4, left: 2, right: 2 }}
            onPress={() => router.push('/filters' as never)}
            aria-label="打开筛选"
          >
            <SlidersHorizontal size={15} color={gray[600]} strokeWidth={1.8} />
            <Text fontSize={14} fontWeight="500" color="$color">
              {activeChips.length > 0 ? `筛选（${activeChips.length}）` : '筛选'}
            </Text>
          </XStack>

          <XStack flex={1} minW={0} gap={6} flexWrap="wrap">
            {activeChips.map((item) => (
              <XStack key={item.key} px={8} py={3} rounded={999} bg="$gray3" maxW="100%">
                <Text fontSize={12} lineHeight={16} color="$gray11" numberOfLines={1}>
                  {item.text}
                </Text>
              </XStack>
            ))}
          </XStack>

          {handlers.query ? (
            <AppButton size="sm" variant="primary" onPress={handlers.query}>
              查询
            </AppButton>
          ) : null}
        </XStack>
      </CardBox>
    )
  }

  return (
    <CardBox p={pad} mb={mb} position="relative">
      <YStack
        width="100%"
        gap={mobile ? 14 : FILTER_GRID_GAP_Y}
        pr={wide && actions ? 168 : 0}
      >
        {children}
      </YStack>

      {actions ? (
        <XStack
          position={wide ? 'absolute' : 'relative'}
          t={wide ? pad : 0}
          r={wide ? pad : 0}
          mt={wide ? 0 : 16}
          width={wide ? undefined : '100%'}
          items="center"
          justify="flex-end"
          flexWrap="wrap"
          gap={10}
        >
          {actions}
        </XStack>
      ) : null}
    </CardBox>
  )
}

type FilterGridContextValue = {
  columns: number
  cellWidth?: number
}

const FilterGridContext = createContext<FilterGridContextValue | null>(null)

/**
 * 从折叠起来的筛选行里读出已填写的值。
 *
 * 筛选行本身不持有状态（值都在页面里），这里通过读取子元素 props 的 `value`
 * 还原「当前生效的筛选条件」，折叠态也能看到列表为什么被过滤。
 */
function collectActiveFilters(rows: ReactNode[]) {
  const chips: Array<{ key: string; onClear?: () => void; text: string }> = []

  rows.forEach((row, index) => {
    if (!isValidElement(row)) return
    const rowProps = row.props as { label?: ReactNode; children?: ReactNode }
    let value = ''
    let onClear: undefined | (() => void)

    const walk = (node: ReactNode) => {
      if (value || !isValidElement(node)) return
      const props = node.props as {
        value?: unknown
        options?: ReadonlyArray<{ label: string; value: string }>
        children?: ReactNode
        onChange?: (value: string) => void
        onChangeText?: (value: string) => void
      }
      if (typeof props.value === 'string' && props.value.length > 0) {
        const option = props.options?.find((item) => item.value === props.value)
        value = option?.label ?? props.value
        // 点 chip 直接清空这一项：控件自己的回调就是页面的 setter
        const reset = props.onChangeText ?? props.onChange
        if (typeof reset === 'function') onClear = () => reset('')
        return
      }
      Children.forEach(props.children, walk)
    }

    Children.forEach(rowProps.children, walk)
    if (!value) return

    const label = typeof rowProps.label === 'string' ? rowProps.label : ''
    chips.push({
      key: `${label || 'filter'}-${index}`,
      onClear,
      text: label ? `${label}：${value}` : value,
    })
  })

  return chips
}

/**
 * Responsive filter grid: 1 column (phone), 2 columns (tablet), 3 columns
 * (desktop). The measured width is shared with `FilterRow` so `span={2}` can
 * occupy two real columns instead of a percentage guess.
 *
 * 手机端默认只露前 2 行筛选，其余收进「展开更多筛选」——6 个筛选项会把首屏
 * 全部吃掉，用户要先滚过整个筛选卡才能看到数据。
 */
export function FilterGrid({
  children,
  collapsible = true,
  primaryRows = 2,
}: {
  children?: ReactNode
  collapsible?: boolean
  primaryRows?: number
}) {
  const { isPhone, isTablet } = useBreakpoints()
  const inFilterPage = useInFilterPage()
  const { brandColor } = useTemplateConfig()
  const [measuredWidth, setMeasuredWidth] = useState(0)
  const [expanded, setExpanded] = useState(false)

  // 三列要求每列至少 ~240px；1024 宽的桌面窗口里筛选卡被右侧按钮让位后只剩
  // ~440px，硬排三列会把下拉压成只剩一个箭头，这里回落到两列。
  const columns = isPhone
    ? 1
    : isTablet
      ? 2
      : measuredWidth > 0 && measuredWidth < FILTER_GRID_THREE_COLUMN_MIN
        ? 2
        : 3

  const rows = Children.toArray(children)
  const canCollapse = collapsible && isPhone && !inFilterPage && rows.length > primaryRows
  const visibleRows = canCollapse && !expanded ? rows.slice(0, primaryRows) : rows
  const hiddenCount = rows.length - primaryRows
  // 折叠后看不到被隐藏的筛选条件，这里把它们读出来做成 chips 展示
  const activeFilters = canCollapse ? collectActiveFilters(rows) : []

  const cellWidth =
    measuredWidth > 0
      ? Math.max(0, (measuredWidth - FILTER_GRID_GAP_X * (columns - 1)) / columns)
      : undefined

  const value = useMemo<FilterGridContextValue>(
    () => ({ columns, cellWidth }),
    [columns, cellWidth]
  )

  return (
    <FilterGridContext.Provider value={value}>
      <YStack
        width="100%"
        flexDirection="row"
        flexWrap="wrap"
        columnGap={FILTER_GRID_GAP_X}
        rowGap={isPhone ? 14 : FILTER_GRID_GAP_Y}
        onLayout={(event) => setMeasuredWidth(event.nativeEvent.layout.width)}
      >
        {visibleRows}

        {activeFilters.length > 0 ? (
          <XStack width="100%" gap={6} flexWrap="wrap">
            {activeFilters.map((item) => (
              <XStack
                key={item.key}
                px={8}
                py={4}
                gap={4}
                items="center"
                rounded={999}
                bg="$gray3"
                maxW="100%"
                cursor={item.onClear ? 'pointer' : undefined}
                pressStyle={item.onClear ? { opacity: 0.6 } : undefined}
                onPress={item.onClear}
                aria-label={item.onClear ? `清除筛选 ${item.text}` : item.text}
              >
                <Text fontSize={12} lineHeight={16} color="$gray11" numberOfLines={1}>
                  {item.text}
                </Text>
                {item.onClear ? <X size={12} color={gray[500]} strokeWidth={2} /> : null}
              </XStack>
            ))}
          </XStack>
        ) : null}

        {canCollapse ? (
          <XStack
            width="100%"
            minH={40}
            items="center"
            justify="center"
            gap={4}
            onPress={() => setExpanded((current) => !current)}
            pressStyle={{ opacity: 0.6 }}
            aria-label={expanded ? '收起筛选' : '展开更多筛选'}
          >
            <Text fontSize={13} fontWeight="500" color={brandColor as never}>
              {expanded ? '收起筛选' : `展开更多筛选（${hiddenCount}）`}
            </Text>
          </XStack>
        ) : null}
      </YStack>
    </FilterGridContext.Provider>
  )
}

export type FilterRowProps = {
  label?: ReactNode
  children?: ReactNode
  /** `2` spans two grid columns (clamped to the current column count). */
  span?: 1 | 2
}

/**
 * One horizontal filter row: fixed-width label on the left, control filling the
 * remaining space. Never stacks vertically, even on phones.
 */
export function FilterRow({ label, children, span = 1 }: FilterRowProps) {
  const { isPhone } = useBreakpoints()
  const mobile = isPhone
  const grid = useContext(FilterGridContext)
  const columns = grid?.columns ?? 1
  const cellWidth = grid?.cellWidth
  const spanColumns = Math.min(Math.max(span, 1), columns)
  const rowWidth =
    cellWidth != null
      ? cellWidth * spanColumns + FILTER_GRID_GAP_X * (spanColumns - 1)
      : ('100%' as const)

  return (
    <XStack width={rowWidth} minW={0} items="center" gap={8} flexWrap="nowrap">
      {label != null && label !== '' ? (
        <Text
          width={mobile ? FILTER_ROW_LABEL_WIDTH_MOBILE : FILTER_ROW_LABEL_WIDTH}
          shrink={0}
          fontSize={mobile ? 13 : 14}
          lineHeight={20}
          color="$color"
        >
          {label}
        </Text>
      ) : null}
      <XStack flex={1} minW={0}>
        {children}
      </XStack>
    </XStack>
  )
}

/* -------------------------------------------------------------------------- */
/* Table card                                                                 */
/* -------------------------------------------------------------------------- */

export type TableCardProps = {
  /** Tabs row (TableTabs), rendered above the toolbar. */
  tabs?: ReactNode
  /** Toolbar row (TableToolbar). */
  toolbar?: ReactNode
  children?: ReactNode
}

/**
 * Table card: no outer padding, 48px head rows, `8 / 16 / 16` body padding.
 *
 * 手机端不再套卡片：列表本身已经是「一行一张白卡」（`DataTable` 手机卡片），
 * 外面再包一层白卡就是「卡片套卡片」，层级多、留白也多。手机上直接把
 * 页签 / 工具栏 / 列表铺在页面底色上，页面 → 列表只剩一层。
 */
export function TableCard({ tabs, toolbar, children }: TableCardProps) {
  const { isPhone } = useBreakpoints()

  if (isPhone) {
    return (
      <YStack width="100%" gap={12}>
        {tabs ? (
          <YStack width="100%" minH={40} justify="center">
            {tabs}
          </YStack>
        ) : null}
        {toolbar ? (
          <YStack width="100%" justify="center">
            {toolbar}
          </YStack>
        ) : null}
        <YStack width="100%">{children}</YStack>
      </YStack>
    )
  }

  const padX = 16

  return (
    <CardBox overflow="hidden">
      {tabs ? (
        <YStack width="100%" minH={48} px={padX} py={8} justify="center">
          {tabs}
        </YStack>
      ) : null}
      {toolbar ? (
        <YStack width="100%" minH={48} px={padX} py={8} justify="center">
          {toolbar}
        </YStack>
      ) : null}
      <YStack width="100%" px={padX} pt={8} pb={16}>
        {children}
      </YStack>
    </CardBox>
  )
}
