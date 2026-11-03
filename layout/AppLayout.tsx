import { Slot, usePathname } from 'expo-router'
import { useEffect, useRef, useMemo } from 'react'
import { Platform, RefreshControl, ScrollView } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { YStack } from 'tamagui'

import { ConfigPanel } from '@/components/ConfigPanel'
import { SiteTitle } from '@/components/SiteTitle'
import { ConfigPanelProvider } from '@/context/ConfigPanelContext'
import { useBreakpoints } from '@/context/BreakpointsContext'
import { FilterSessionProvider } from '@/context/FilterSessionContext'
import { PageActionsProvider } from '@/context/PageActionsContext'
import { PageRefreshProvider, usePageRefreshState } from '@/context/PageRefreshContext'
import { SidebarProvider, useSidebar } from '@/context/SidebarContext'
import { useTemplateConfig } from '@/context/TemplateConfigContext'
import { AppHeader } from '@/layout/AppHeader'
import { AppSidebar } from '@/layout/AppSidebar'
import { Backdrop } from '@/layout/Backdrop'
import { MobileTabBar } from '@/layout/MobileTabBar'
import { OfflineBanner } from '@/components/kit/OfflineBanner'
import { ScrollControlProvider } from '@/context/ScrollControlContext'
import { StationSelectProvider } from '@/context/StationSelectContext'
import { ToastHost } from '@/context/ToastContext'
import { PageActionsBar } from '@/layout/PageActionsBar'
import { PHONE_PAGE_PADDING, TAB_BAR_HEIGHT } from '@/theme/layout'

/** 每个路由上次的滚动位置，返回列表时恢复（只在本次会话内有效） */
const scrollMemory = new Map<string, number>()

function LayoutContent() {
  const { contentOffset } = useSidebar()
  const { isPhone } = useBreakpoints()
  const insets = useSafeAreaInsets()
  const { config, brandColor } = useTemplateConfig()
  const { enabled, refreshing, reload } = usePageRefreshState()
  const pathname = usePathname()
  const scrollRef = useRef<ScrollView>(null)
  const currentOffset = useRef(0)
  const pad = config.density === 'compact' ? 12 : isPhone ? PHONE_PAGE_PADDING : 20
  // 底部导航固定在滚动区域外，内容要预留等高的空白，否则最后一行被盖住。
  const bottomGap = isPhone ? TAB_BAR_HEIGHT + insets.bottom + 16 : Math.max(insets.bottom, 0) + 16

  // 切页时：先记住上一页的位置，再把新页面恢复到上次的位置
  const previousPath = useRef(pathname)
  useEffect(() => {
    if (previousPath.current !== pathname) {
      scrollMemory.set(previousPath.current, currentOffset.current)
      previousPath.current = pathname
      currentOffset.current = 0
    }
    const target = scrollMemory.get(pathname) ?? 0
    // 等一帧再滚：新页面的内容高度这时才量好，否则 scrollTo 会被夹到 0
    const timer = setTimeout(() => {
      scrollRef.current?.scrollTo({ y: target, animated: false })
    }, 60)
    return () => clearTimeout(timer)
  }, [pathname])

  const page = (
    <YStack
      p={pad}
      maxW={config.contentMaxWidth}
      width="100%"
      self="center"
      flex={1}
      minW={0}
    >
      <Slot />
    </YStack>
  )

  const scrollControl = useMemo(
    () => ({
      scrollToTop: (animated = true) =>
        scrollRef.current?.scrollTo({ y: 0, animated }),
    }),
    []
  )

  const scroller = (
    <ScrollControlProvider value={scrollControl}>
      <ScrollView
      ref={scrollRef}
      style={{ flex: 1 }}
      contentContainerStyle={{ padding: 0, flexGrow: 1, width: '100%', paddingBottom: bottomGap }}
      showsVerticalScrollIndicator={false}
      onScroll={(event) => {
        currentOffset.current = event.nativeEvent.contentOffset.y
      }}
      scrollEventThrottle={64}
      // iOS 键盘弹出时自动给滚动内容加 inset，并把聚焦的输入框滚进可视区。
      // 这是本次改造里替代 KeyboardAvoidingView 的全站方案。
      automaticallyAdjustKeyboardInsets={Platform.OS === 'ios'}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
      refreshControl={
        enabled ? (
          <RefreshControl
            refreshing={refreshing}
            onRefresh={reload}
            tintColor={brandColor}
            colors={[brandColor]}
            progressBackgroundColor="#ffffff"
            progressViewOffset={insets.top + 8}
          />
        ) : undefined
      }
    >
      {config.stickyHeader ? null : <AppHeader />}
      <OfflineBanner />
      {page}
    </ScrollView>
      </ScrollControlProvider>
  )

  return (
    <YStack flex={1} bg="$background" minH="100%">
      <AppSidebar />
      <Backdrop />
      <ConfigPanel />
      <YStack
        flex={1}
        pl={contentOffset}
        style={
          {
            paddingTop: insets.top,
            minHeight: '100%',
            ...(Platform.OS === 'web' ? { transition: 'padding-left 0.3s ease' } : {}),
          } as any
        }
      >
        {config.stickyHeader ? (
          <>
            <AppHeader />
            {scroller}
          </>
        ) : (
          scroller
        )}
        {isPhone ? <PageActionsBar /> : null}
      <ToastHost />
        {isPhone ? <MobileTabBar /> : null}
      </YStack>
    </YStack>
  )
}

export function AppLayout() {
  return (
    <SidebarProvider>
      <ConfigPanelProvider>
        <PageRefreshProvider>
          <PageActionsProvider>
            <StationSelectProvider>
            <FilterSessionProvider>
              <SiteTitle />
              <LayoutContent />
            </FilterSessionProvider>
            </StationSelectProvider>
          </PageActionsProvider>
        </PageRefreshProvider>
      </ConfigPanelProvider>
    </SidebarProvider>
  )
}
