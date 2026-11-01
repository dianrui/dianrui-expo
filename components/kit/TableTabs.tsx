import { useCallback, useEffect, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react-native'
import { Platform } from 'react-native'
import { Button, ScrollView, Tabs, Text, XStack, useTheme } from 'tamagui'

import { useTemplateConfig } from '@/context/TemplateConfigContext'
import { gray } from '@/theme/colors'

export type TableTab = {
  value: string
  label: string
}

export type TableTabsProps = {
  tabs: TableTab[]
  value: string
  onChange: (value: string) => void
}

/** 箭头按钮翻页的最小步长，避免窄容器里一次只挪动几十像素。 */
const MIN_SCROLL_STEP = 160
const SCROLL_VIEWPORT_RATIO = 0.7
const EDGE_TOLERANCE = 1

type ScrollableHandle = {
  scrollTo?: (options: { animated?: boolean; x: number; y: number }) => void
}

/**
 * Underline tabs without an outer border (Ant Design `a-tabs` in the reference
 * list pages). Horizontally scrollable on narrow screens.
 *
 * Ant Design hides the native nav scrollbar and exposes left/right arrows
 * instead; we do the same so a long tab strip (e.g. the 40 历史监控 metrics)
 * never gets clipped without a way to reach the remaining tabs. On web the
 * wheel is translated to horizontal scrolling because a mouse wheel otherwise
 * leaves the strip stuck.
 */
export function TableTabs({ tabs, value, onChange }: TableTabsProps) {
  const { brandColor } = useTemplateConfig()
  const theme = useTheme()
  const iconColor = theme.gray9?.get?.() ?? gray[600]

  const scrollRef = useRef<ScrollableHandle | null>(null)
  const [viewportWidth, setViewportWidth] = useState(0)
  const [contentWidth, setContentWidth] = useState(0)
  const [offset, setOffset] = useState(0)

  const setScrollNode = useCallback((node: unknown) => {
    scrollRef.current = (node as ScrollableHandle | null) ?? null
  }, [])

  const overflows = contentWidth > viewportWidth + EDGE_TOLERANCE
  const canScrollLeft = offset > EDGE_TOLERANCE
  const canScrollRight = offset + viewportWidth < contentWidth - EDGE_TOLERANCE

  const scrollToOffset = useCallback(
    (next: number) => {
      const max = Math.max(0, contentWidth - viewportWidth)
      const target = Math.min(max, Math.max(0, next))
      scrollRef.current?.scrollTo?.({ animated: true, x: target, y: 0 })
      // 乐观更新，保证按钮状态在平滑滚动结束前就能响应
      setOffset(target)
    },
    [contentWidth, viewportWidth]
  )

  const scrollBy = useCallback(
    (direction: -1 | 1) => {
      const step = Math.max(
        MIN_SCROLL_STEP,
        Math.round(viewportWidth * SCROLL_VIEWPORT_RATIO)
      )
      scrollToOffset(offset + direction * step)
    },
    [offset, scrollToOffset, viewportWidth]
  )

  const handleContentSizeChange = useCallback((width: number) => {
    setContentWidth(width)
  }, [])

  const handleLayout = useCallback((width: number) => {
    setViewportWidth(width)
  }, [])

  // Web: a plain mouse wheel has no horizontal component, so map it onto the
  // strip. Stop at the edges and let the page take over from there.
  useEffect(() => {
    if (Platform.OS !== 'web') return
    const node = scrollRef.current as unknown as HTMLElement | null
    if (!node || typeof node.addEventListener !== 'function') return

    const handleWheel = (event: WheelEvent) => {
      const rawDelta =
        Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY
      if (!rawDelta) return
      // deltaMode 1 = lines, 2 = pages; normalize so Firefox wheels move too.
      const unit =
        event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? node.clientWidth : 1
      const delta = rawDelta * unit
      const max = Math.max(0, node.scrollWidth - node.clientWidth)
      if (max <= 0) return
      const atStart = node.scrollLeft <= 0
      const atEnd = node.scrollLeft >= max - EDGE_TOLERANCE
      if ((delta < 0 && atStart) || (delta > 0 && atEnd)) return
      event.preventDefault()
      node.scrollLeft = Math.min(max, Math.max(0, node.scrollLeft + delta))
    }

    node.addEventListener('wheel', handleWheel, { passive: false })
    return () => node.removeEventListener('wheel', handleWheel)
  }, [contentWidth, viewportWidth])

  return (
    <XStack width="100%" items="center" gap={4}>
      {overflows ? (
        <ScrollArrow
          color={iconColor}
          direction="left"
          disabled={!canScrollLeft}
          onPress={() => scrollBy(-1)}
        />
      ) : null}

      <Tabs value={value} onValueChange={onChange} flex={1} minW={0}>
        <ScrollView
          horizontal
          ref={setScrollNode}
          showsHorizontalScrollIndicator={false}
          scrollEventThrottle={16}
          width="100%"
          onContentSizeChange={handleContentSizeChange}
          onLayout={(event) => handleLayout(event.nativeEvent.layout.width)}
          onScroll={(event) => setOffset(event.nativeEvent.contentOffset.x)}
        >
          <Tabs.List bg="transparent" borderWidth={0} rounded={0} p={0} gap={4} flexShrink={0}>
            {tabs.map((tab) => {
              const active = tab.value === value
              return (
                <Tabs.Trigger
                  key={tab.value}
                  value={tab.value}
                  px={12}
                  py={10}
                  borderBottomWidth={2}
                  borderColor={(active ? brandColor : 'transparent') as any}
                  bg="transparent"
                  hoverStyle={{ bg: '$backgroundHover' }}
                  pressStyle={{ bg: '$backgroundPress' }}
                >
                  <Text
                    fontSize={14}
                    fontWeight={active ? '600' : '500'}
                    color={active ? '$color' : '$gray9'}
                  >
                    {tab.label}
                  </Text>
                </Tabs.Trigger>
              )
            })}
          </Tabs.List>
        </ScrollView>
      </Tabs>

      {overflows ? (
        <ScrollArrow
          color={iconColor}
          direction="right"
          disabled={!canScrollRight}
          onPress={() => scrollBy(1)}
        />
      ) : null}
    </XStack>
  )
}

function ScrollArrow({
  color,
  direction,
  disabled,
  onPress,
}: {
  color: string
  direction: 'left' | 'right'
  disabled: boolean
  onPress: () => void
}) {
  const isLeft = direction === 'left'

  return (
    <Button
      unstyled
      aria-label={isLeft ? '向前滚动页签' : '向后滚动页签'}
      aria-disabled={disabled}
      width={24}
      height={30}
      shrink={0}
      rounded={6}
      items="center"
      justify="center"
      cursor={disabled ? 'default' : 'pointer'}
      opacity={disabled ? 0.35 : 1}
      bg="$backgroundStrong"
      borderWidth={1}
      borderColor="$borderColor"
      shadowColor="$shadowColor"
      shadowOpacity={0.16}
      shadowRadius={6}
      shadowOffset={{ width: 0, height: 1 }}
      hoverStyle={disabled ? undefined : { bg: '$backgroundHover' }}
      pressStyle={disabled ? undefined : { bg: '$backgroundPress' }}
      onPress={disabled ? undefined : onPress}
    >
      {isLeft ? (
        <ChevronLeft color={color} size={16} strokeWidth={2} />
      ) : (
        <ChevronRight color={color} size={16} strokeWidth={2} />
      )}
    </Button>
  )
}
