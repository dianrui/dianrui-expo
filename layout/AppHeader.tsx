import { usePathname, useRouter } from 'expo-router'
import { Button, Input, Text, XStack, YStack } from 'tamagui'

import { CloseIcon, MenuIcon, UiGlyph } from '@/components/icons'
import { NotificationDropdown } from '@/components/header/NotificationDropdown'
import { UserDropdown } from '@/components/header/UserDropdown'
import { ThemeToggleButton } from '@/components/ThemeToggleButton'
import { useAuth } from '@/context/AuthContext'
import { useBreakpoints } from '@/context/BreakpointsContext'
import { useConfigPanel } from '@/context/ConfigPanelContext'
import { useThemeMode } from '@/context/ThemeContext'
import { useSidebar } from '@/context/SidebarContext'
import { fallbackTabHref, isTabRootPath } from '@/navigation/tabRoutes'
import { TOUCH_MIN } from '@/theme/layout'

/**
 * 顶栏：桌面保留搜索 + 外观设置入口，手机只留「菜单 / 主题 / 通知 / 头像」，
 * 外观设置收进头像菜单，避免 360dp 宽度下 5 个 44px 控件挤成一行。
 *
 * 手机端左上角按钮有两副面孔：
 * - 停在底部导航的根页面（首页/电站/工单/我的/更多）→ 菜单，打开抽屉；
 * - 进到详情页 / 次级页（如设备详情、省份达成明细）→ 返回，回到上一页。
 */
export function AppHeader() {
  const { isDesktop, isPhone } = useBreakpoints()
  const { isMobileOpen, toggleSidebar, toggleMobileSidebar } = useSidebar()
  const { toggle: toggleConfig } = useConfigPanel()
  const { platform } = useAuth()
  const pathname = usePathname()
  const router = useRouter()
  const { resolvedTheme } = useThemeMode()
  // 暗色主题下图标要用更亮的灰，写死 #667085 在深色背景上几乎看不见
  const iconColor = resolvedTheme === 'dark' ? '#98a2b3' : '#667085'

  const onToggle = () => {
    if (isDesktop) toggleSidebar()
    else toggleMobileSidebar()
  }

  const showBack = isPhone && !isTabRootPath(pathname, platform)

  const onBack = () => {
    if (router.canGoBack()) {
      router.back()
      return
    }
    // 深链直接打开详情页时没有历史栈，退回当前平台的首页 tab
    router.replace(fallbackTabHref(platform) as never)
  }

  return (
    <YStack
      width="100%"
      bg="$backgroundStrong"
      borderBottomWidth={1}
      borderColor="$borderColor"
      z={40}
    >
      <XStack
        items="center"
        justify="space-between"
        px={isDesktop ? '$5' : '$3'}
        py={isDesktop ? '$3.5' : '$2'}
        gap={isPhone ? 8 : 12}
      >
        <XStack items="center" gap={isPhone ? 8 : 12} flex={1} minW={0}>
          <Button
            unstyled
            width={TOUCH_MIN}
            height={TOUCH_MIN}
            minH={TOUCH_MIN}
            items="center"
            justify="center"
            rounded={8}
            borderWidth={isDesktop ? 1 : 0}
            borderColor="$borderColor"
            onPress={showBack ? onBack : onToggle}
            aria-label={showBack ? '返回上一页' : '切换侧边栏'}
            hoverStyle={{ bg: '$backgroundHover' }}
            pressStyle={{ opacity: 0.6 }}
          >
            {showBack ? (
              <UiGlyph name="chevron-left" color={iconColor} size={22} />
            ) : isMobileOpen && !isDesktop ? (
              <CloseIcon color={iconColor} />
            ) : (
              <MenuIcon color={iconColor} size={isPhone ? 20 : 16} />
            )}
          </Button>

          {isDesktop ? (
            <XStack
              flex={1}
              maxW={420}
              items="center"
              borderWidth={1}
              borderColor="$borderColor"
              rounded={8}
              px="$3"
              height={44}
              bg="$background"
            >
              <Text color="$gray8" fontSize={14} mr="$2">
                ⌕
              </Text>
              <Input
                flex={1}
                unstyled
                placeholder="搜索或输入命令…"
                placeholderTextColor="$placeholderColor"
                fontSize={14}
                color="$color"
              />
              <XStack
                borderWidth={1}
                borderColor="$borderColor"
                rounded={6}
                px="$2"
                py={2}
                bg="$backgroundStrong"
              >
                <Text fontSize={12} color="$gray10">
                  ⌘K
                </Text>
              </XStack>
            </XStack>
          ) : null}
        </XStack>

        <XStack items="center" gap={isPhone ? 4 : 8} shrink={0}>
          {isPhone ? null : (
            <Button
              unstyled
              width={TOUCH_MIN}
              height={TOUCH_MIN}
              minH={TOUCH_MIN}
              items="center"
              justify="center"
              rounded={8}
              borderWidth={1}
              borderColor="$borderColor"
              bg="$backgroundStrong"
              onPress={toggleConfig}
              aria-label="打开外观设置"
              hoverStyle={{ bg: '$backgroundHover' }}
              pressStyle={{ opacity: 0.6 }}
            >
              <Text fontSize={16} color="$gray11">
                ⚙
              </Text>
            </Button>
          )}
          <ThemeToggleButton />
          <NotificationDropdown />
          <UserDropdown />
        </XStack>
      </XStack>
    </YStack>
  )
}
