import type { NavIconName } from '@/navigation/navItems'

/**
 * 手机端底部导航的路由定义。
 *
 * 顶栏左上角按钮靠 `isTabRootPath` 判断当前是不是 tab 根页面：
 * 是 → 菜单（抽屉）；不是（详情页 / 次级页）→ 返回上一页。
 * 两边共用同一份定义，避免在顶栏里再抄一遍路由。
 */

export type TabPlatform = 'charging' | 'oam' | null | undefined

export type MobileTabItem = {
  label: string
  href: string
  icon: NavIconName
}

export function mobileTabs(platform: TabPlatform): MobileTabItem[] {
  const menuTab: MobileTabItem = { label: '更多', href: '/menu', icon: 'dots' }
  const profileTab: MobileTabItem = { label: '我的', href: '/profile', icon: 'user' }

  if (platform === 'charging') {
    return [
      { label: '电站', href: '/charging/stations', icon: 'grid' },
      { label: '设备', href: '/charging/devices', icon: 'plug' },
      { label: '账单', href: '/charging/billing', icon: 'table' },
      profileTab,
      menuTab,
    ]
  }

  return [
    { label: '首页', href: '/oam/home', icon: 'chart' },
    { label: '电站', href: '/oam/station-dashboard', icon: 'grid' },
    { label: '工单', href: '/oam/work-orders', icon: 'list' },
    profileTab,
    menuTab,
  ]
}

/** 去掉结尾斜杠，方便和 tab 的 href 直接比较 */
function normalize(pathname: string) {
  if (!pathname) return '/'
  return pathname.length > 1 && pathname.endsWith('/') ? pathname.slice(0, -1) : pathname
}

/**
 * 是否停在某个 tab 的**根**页面。
 *
 * 只做精确匹配：`/oam/work-orders/detail`、`/oam/boards` 这类子页面/次级页
 * 都算「非 tab 页」，顶栏应当显示返回键，而不是菜单键。
 */
export function isTabRootPath(pathname: string, platform: TabPlatform) {
  const path = normalize(pathname)
  if (path === '/') return true
  return mobileTabs(platform).some((tab) => tab.href === path)
}

/** 没有历史可返回时的兜底目标：当前平台的首页 tab */
export function fallbackTabHref(platform: TabPlatform) {
  return platform === 'charging' ? '/charging/stations' : '/oam/home'
}
