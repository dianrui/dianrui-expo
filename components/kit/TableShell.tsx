import { createContext, useContext, useMemo, useState, type ReactNode } from 'react'
import { useWindowDimensions } from 'react-native'
import { Text, XStack, YStack, type YStackProps } from 'tamagui'

/**
 * Layout kit for the list/detail page skeletons described in
 * docs/ui-structure-spec.md (§2, §3). Every primitive maps 1:1 onto the
 * Ant Design / Vben blocks used by the Vue reference pages.
 */

const CARD_RADIUS = 12
const PAGE_BREAKPOINT = 768
const FILTER_ACTIONS_BREAKPOINT = 1024
export const FILTER_GRID_GAP_X = 24
export const FILTER_GRID_GAP_Y = 20
const FILTER_ROW_LABEL_WIDTH = 92
const FILTER_ROW_LABEL_WIDTH_MOBILE = 84

export type CardBoxProps = Omit<YStackProps, 'p'> & {
  children?: ReactNode
  /** Padding in px. Cards default to no padding so callers decide the inner rhythm. */
  p?: number
}

/** White rounded card: `$backgroundStrong`, radius 12, 1px border, soft shadow. */
export function CardBox({ children, p, ...stackProps }: CardBoxProps) {
  return (
    <YStack
      bg="$backgroundStrong"
      borderWidth={1}
      borderColor="$borderColor"
      rounded={CARD_RADIUS}
      shadowColor="$shadowColor"
      shadowOpacity={0.08}
      shadowRadius={12}
      shadowOffset={{ width: 0, height: 2 }}
      elevation={1}
      {...(p != null ? { p } : null)}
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
  children?: ReactNode
}

function Breadcrumb({ title }: { title: string }) {
  return (
    <XStack items="center" gap={6} flexWrap="wrap">
      <Text fontSize={12} color="$gray9">
        Home
      </Text>
      <Text fontSize={12} color="$gray8">
        /
      </Text>
      <Text fontSize={12} color="$gray9" numberOfLines={1}>
        {title}
      </Text>
    </XStack>
  )
}

const PageContentContext = createContext(false)

/**
 * Vben `Page` equivalent: 24/600 title, optional description, breadcrumb on the
 * right, `extra` header actions below it, and a 24px content stack.
 */
export function PageShell({ title, description, extra, children }: PageShellProps) {
  // Page padding is owned by `layout/AppLayout.tsx` (16 / 20 like Vben `Page`);
  // adding it here too would double the gutter to 32–44px.
  return (
    <YStack width="100%" gap={24}>
      <XStack
        width="100%"
        items="flex-start"
        justify="space-between"
        gap={16}
        flexWrap="wrap"
      >
        <YStack flex={1} minW={0} gap={4}>
          <Text fontSize={24} fontWeight="600" color="$color" letterSpacing={-0.3}>
            {title}
          </Text>
          {description ? (
            <Text fontSize={14} color="$gray10">
              {description}
            </Text>
          ) : null}
        </YStack>

        <YStack items="flex-end" gap={8} shrink={0}>
          <Breadcrumb title={title} />
          {extra ? (
            <XStack items="center" gap={8} flexWrap="wrap" justify="flex-end">
              {extra}
            </XStack>
          ) : null}
        </YStack>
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

/** Filter card: white card, 24 (16 mobile) padding, 24 (20 mobile) bottom gap. */
export function FilterCard({ children, actions }: FilterCardProps) {
  const { width } = useWindowDimensions()
  const mobile = width < PAGE_BREAKPOINT
  const wide = width >= FILTER_ACTIONS_BREAKPOINT
  const pad = mobile ? 16 : 24
  // PageShell already owns the 24px vertical rhythm between cards; only add the
  // reference margin when the card is used outside a PageShell.
  const inPageContent = useContext(PageContentContext)
  const mb = inPageContent ? 0 : mobile ? 20 : 24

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
 * Responsive filter grid: 1 column (<768), 2 columns (>=768), 3 columns
 * (>=1280). The measured width is shared with `FilterRow` so `span={2}` can
 * occupy two real columns instead of a percentage guess.
 */
export function FilterGrid({ children }: { children?: ReactNode }) {
  const { width } = useWindowDimensions()
  const columns = width >= 1280 ? 3 : width >= PAGE_BREAKPOINT ? 2 : 1
  const [measuredWidth, setMeasuredWidth] = useState(0)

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
        rowGap={FILTER_GRID_GAP_Y}
        onLayout={(event) => setMeasuredWidth(event.nativeEvent.layout.width)}
      >
        {children}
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
  const { width } = useWindowDimensions()
  const mobile = width < PAGE_BREAKPOINT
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

/** Table card: no outer padding, 48px head rows, `8 / 16 / 16` body padding. */
export function TableCard({ tabs, toolbar, children }: TableCardProps) {
  const { width } = useWindowDimensions()
  const mobile = width < PAGE_BREAKPOINT
  const padX = mobile ? 12 : 16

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
      <YStack width="100%" px={padX} pt={8} pb={mobile ? 12 : 16}>
        {children}
      </YStack>
    </CardBox>
  )
}
