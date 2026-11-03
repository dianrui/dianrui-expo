import { Link, useGlobalSearchParams, usePathname, useRouter } from 'expo-router'
import { useEffect, useRef, useState } from 'react'
import {
  Animated,
  BackHandler,
  Easing,
  Platform,
  ScrollView,
  useWindowDimensions,
} from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Button, Text, XStack, YStack } from 'tamagui'

import { BrandLogo } from '@/components/BrandLogo'
import { CloseIcon, NavIcon } from '@/components/icons'
import { useAuth } from '@/context/AuthContext'
import { useBreakpoints } from '@/context/BreakpointsContext'
import { useSidebar } from '@/context/SidebarContext'
import { useTemplateConfig } from '@/context/TemplateConfigContext'
import { useThemeMode } from '@/context/ThemeContext'
import { mainNav, chargingNav, type NavItem } from '@/navigation/navItems'
import {
  activeGroupName,
  pathMatches,
  resolveActiveSub,
} from '@/navigation/activeNav'
import { TOUCH_MIN } from '@/theme/layout'

export function AppSidebar() {
  const pathname = usePathname()
  const searchParams = useGlobalSearchParams()
  const router = useRouter()
  const { width } = useWindowDimensions()
  const { isPhone } = useBreakpoints()
  const insets = useSafeAreaInsets()
  const isLg = width >= 1024
  const { resolvedTheme } = useThemeMode()
  const { brandColor } = useTemplateConfig()
  const { platform } = useAuth()
  const visibleMain = [...mainNav, ...chargingNav].filter(
    (item) => !item.platform || item.platform === platform
  )
  const {
    isExpanded,
    isHovered,
    isMobileOpen,
    sidebarWidth,
    setIsHovered,
    closeMobileSidebar,
  } = useSidebar()

  const wide = isExpanded || isHovered || isMobileOpen
  const [openKey, setOpenKey] = useState<string | null>(null)

  /**
   * 当前路由唯一命中的子菜单。同一 `href` 的多条子项（如运维管理下共用
   * `/oam/work-orders` 的三张工单）由查询参数区分，全局只会命中一条。
   */
  const activeSub = resolveActiveSub(visibleMain, pathname, searchParams)
  const activeGroup = activeGroupName(visibleMain, activeSub)

  useEffect(() => {
    if (activeGroup) setOpenKey(activeGroup)
    // 路由变化时重新展开命中的分组；用户手动折叠后不导航就不会被打扰。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeGroup, pathname])

  const activeColor = brandColor
  const inactiveIcon = resolvedTheme === 'dark' ? '#98a2b3' : '#667085'
  const hiddenOffCanvas = !isLg && !isMobileOpen
  // 手机抽屉占屏宽 86%（最宽 300），比固定 290 在小屏上更好关。
  const drawerWidth = isPhone ? Math.min(300, Math.round(width * 0.86)) : sidebarWidth

  /** 手机抽屉的滑入/滑出动画：原生驱动，不经过 JS 线程。 */
  const translateX = useRef(new Animated.Value(hiddenOffCanvas ? -drawerWidth : 0)).current

  useEffect(() => {
    Animated.timing(translateX, {
      toValue: hiddenOffCanvas ? -drawerWidth : 0,
      duration: 220,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start()
  }, [drawerWidth, hiddenOffCanvas, translateX])

  /** 安卓实体返回键：抽屉打开时先关抽屉，而不是退出页面。 */
  useEffect(() => {
    if (Platform.OS !== 'android' || !isMobileOpen) return
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      closeMobileSidebar()
      return true
    })
    return () => subscription.remove()
  }, [closeMobileSidebar, isMobileOpen])

  /** 路由变化后自动收起抽屉（点链接、深层跳转都生效）。 */
  useEffect(() => {
    closeMobileSidebar()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname])

  const hoverHandlers =
    Platform.OS === 'web'
      ? {
          onMouseEnter: () => {
            if (!isExpanded) setIsHovered(true)
          },
          onMouseLeave: () => setIsHovered(false),
        }
      : {}

  /** 侧边栏列表：不再渲染「菜单」分组标题，第一项直接跟在品牌 Logo 下 */
  const renderNavList = (items: NavItem[]) => (
    <YStack key="nav" gap={0}>
      <YStack gap={16}>
        {items.map((item) => {
          const hasSubs = !!item.subItems?.length
          const isOpen = openKey === item.name
          const childActive = activeSub ? !!item.subItems?.includes(activeSub) : false
          const selfActive = item.href ? pathMatches(pathname, item.href) : false
          const active = selfActive || childActive

          if (!hasSubs && item.href) {
            return (
              <Link key={item.name} href={item.href as any} asChild>
                <Button
                  unstyled
                  onPress={closeMobileSidebar}
                  flexDirection="row"
                  items="center"
                  gap={12}
                  px={12}
                  py={8}
                  minH={isPhone ? TOUCH_MIN : undefined}
                  rounded={8}
                  width="100%"
                  bg={active ? '$accentBackground' : 'transparent'}
                  hoverStyle={{ bg: active ? '$accentBackground' : '$backgroundHover' }}
                  justify={wide ? 'flex-start' : 'center'}
                  aria-label={item.name}
                >
                  <NavIcon name={item.icon} color={active ? activeColor : inactiveIcon} />
                  {wide ? (
                    <Text
                      fontSize={14}
                      fontWeight="500"
                      color={(active ? activeColor : '$gray11') as any}
                    >
                      {item.name}
                    </Text>
                  ) : null}
                </Button>
              </Link>
            )
          }

          return (
            <YStack key={item.name} width="100%" position="relative">
              <Button
                unstyled
                onPress={() => {
                  if (!wide) {
                    // Collapsed icon rail: expand via hover width + open flyout
                    setIsHovered(true)
                    setOpenKey(item.name)
                    return
                  }
                  setOpenKey(isOpen ? null : item.name)
                }}
                flexDirection="row"
                items="center"
                gap={12}
                px={12}
                py={8}
                minH={isPhone ? TOUCH_MIN : undefined}
                rounded={8}
                width="100%"
                bg={active || isOpen ? '$accentBackground' : 'transparent'}
                hoverStyle={{ bg: '$backgroundHover' }}
                justify={wide ? 'flex-start' : 'center'}
                aria-label={item.name}
              >
                <NavIcon
                  name={item.icon}
                  color={active || isOpen ? activeColor : inactiveIcon}
                />
                {wide ? (
                  <>
                    <Text
                      flex={1}
                      text="left"
                      fontSize={14}
                      fontWeight="500"
                      color={(active || isOpen ? activeColor : '$gray11') as any}
                    >
                      {item.name}
                    </Text>
                    <YStack rotate={isOpen ? '180deg' : '0deg'}>
                      <NavIcon
                        name="chevron"
                        color={active || isOpen ? activeColor : inactiveIcon}
                        size={18}
                      />
                    </YStack>
                  </>
                ) : null}
              </Button>
              {wide && isOpen && item.subItems ? (
                <YStack mt={8} ml={36} gap={4}>
                  {item.subItems.map((sub) => {
                    const subActive = sub === activeSub
                    return (
                      <Button
                        key={`${sub.href}-${sub.name}`}
                        unstyled
                        onPress={() => {
                          closeMobileSidebar()
                          router.push({ pathname: sub.href, params: sub.params } as any)
                        }}
                        px={12}
                        py={10}
                        rounded={8}
                        width="100%"
                        items="flex-start"
                        bg={subActive ? '$accentBackground' : 'transparent'}
                        hoverStyle={{ bg: '$backgroundHover' }}
                      >
                        <Text
                          fontSize={14}
                          fontWeight="500"
                          color={(subActive ? activeColor : '$gray10') as any}
                        >
                          {sub.name}
                        </Text>
                      </Button>
                    )
                  })}
                </YStack>
              ) : null}
              {!wide && isOpen && item.subItems ? (
                <YStack
                  position="absolute"
                  l={64}
                  t={0}
                  width={200}
                  p={8}
                  gap={4}
                  rounded={12}
                  borderWidth={1}
                  borderColor="$borderColor"
                  bg="$backgroundStrong"
                  z={100}
                  elevation={12}
                  style={
                    Platform.OS === 'web'
                      ? ({ boxShadow: '0 8px 24px rgba(16,24,40,0.18)' } as any)
                      : undefined
                  }
                >
                  <Text
                    fontSize={11}
                    fontWeight="600"
                    color="$gray8"
                    textTransform="uppercase"
                    px={8}
                    py={4}
                  >
                    {item.name}
                  </Text>
                  {item.subItems.map((sub) => {
                    const subActive = sub === activeSub
                    return (
                      <Button
                        key={`${sub.href}-${sub.name}`}
                        unstyled
                        onPress={() => {
                          setOpenKey(null)
                          closeMobileSidebar()
                          router.push({ pathname: sub.href, params: sub.params } as any)
                        }}
                        px={12}
                        py={10}
                        rounded={8}
                        width="100%"
                        items="flex-start"
                        bg={subActive ? '$accentBackground' : 'transparent'}
                        hoverStyle={{ bg: '$backgroundHover' }}
                      >
                        <Text
                          fontSize={14}
                          fontWeight="500"
                          color={(subActive ? activeColor : '$gray10') as any}
                        >
                          {sub.name}
                        </Text>
                      </Button>
                    )
                  })}
                </YStack>
              ) : null}
            </YStack>
          )
        })}
      </YStack>
    </YStack>
  )

  return (
    <Animated.View
      style={[
        {
          position: 'absolute',
          top: 0,
          left: 0,
          bottom: 0,
          width: drawerWidth,
          zIndex: 50,
          transform: [{ translateX }],
        },
        Platform.OS === 'web' ? ({ position: 'fixed' } as any) : null,
      ]}
      {...(hoverHandlers as any)}
    >
      <YStack
        flex={1}
        width="100%"
        bg="$backgroundStrong"
        borderRightWidth={1}
        borderColor="$borderColor"
        px={20}
        style={{ paddingTop: insets.top, paddingBottom: insets.bottom }}
      >
        <XStack
          width="100%"
          py={isPhone ? 12 : 32}
          items="center"
          justify={wide ? 'space-between' : 'center'}
          gap={8}
        >
          <BrandLogo />
          {isPhone ? (
            <Button
              unstyled
              width={TOUCH_MIN}
              height={TOUCH_MIN}
              minH={TOUCH_MIN}
              items="center"
              justify="center"
              rounded={8}
              onPress={closeMobileSidebar}
              aria-label="关闭菜单"
              pressStyle={{ opacity: 0.6 }}
            >
              <CloseIcon color={inactiveIcon} size={20} />
            </Button>
          ) : null}
        </XStack>
        <ScrollView
          showsVerticalScrollIndicator={false}
          style={{ flex: 1 }}
          keyboardShouldPersistTaps="handled"
        >
          <YStack gap={24} pb={24}>
            {renderNavList(visibleMain)}
          </YStack>
        </ScrollView>
      </YStack>
    </Animated.View>
  )
}
