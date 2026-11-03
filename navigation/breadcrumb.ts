import { chargingNav, mainNav, type NavItem } from '@/navigation/navItems'

/** 面包屑分组规则：路径前缀 → 菜单分组名 */
export type BreadcrumbGroupRule = { group: string; prefix: string }

function rulesFromNav(items: NavItem[]): BreadcrumbGroupRule[] {
  return items.flatMap((group) =>
    (group.subItems ?? []).map((sub) => ({ group: group.name, prefix: sub.href }))
  )
}

/**
 * 菜单里隐藏（`hideInMenu`）、但依然可达的页面：编辑页 / 详情页 / 只在 URL
 * 上开放的分析与统计页。它们归到所属菜单分组，避免面包屑只剩页面标题。
 */
const HIDDEN_RULES: BreadcrumbGroupRule[] = [
  { group: '电站管理', prefix: '/oam/boards' },
  { group: '电站管理', prefix: '/oam/station' },
  { group: '电站管理', prefix: '/oam/device' },
  { group: '电站管理', prefix: '/oam/string' },
  { group: '电站管理', prefix: '/oam/realtime' },
  { group: '电站管理', prefix: '/oam/huawei' },
  { group: '电站管理', prefix: '/charging/string' },
  { group: '电站管理', prefix: '/charging/realtime' },
  { group: '电站管理', prefix: '/charging/device-edit' },
  { group: '运维管理', prefix: '/oam/work-orders' },
  { group: '诊断分析', prefix: '/oam/analysis' },
  { group: '诊断分析', prefix: '/analysis/cleaning' },
  { group: '统计报表', prefix: '/oam/statistics' },
  { group: '统计报表', prefix: '/charging/power-generation' },
  { group: '告警管理', prefix: '/oam/alarm' },
  { group: '系统管理', prefix: '/oam/system' },
  { group: '系统管理', prefix: '/charging/login-log' },
  { group: '系统管理', prefix: '/charging/action-log' },
  { group: '电费管理', prefix: '/charging/energy' },
  { group: '电费管理', prefix: '/charging/billing' },
  { group: '电费管理', prefix: '/charging/aging' },
  { group: '电费管理', prefix: '/charging/liquidated' },
  { group: '电费管理', prefix: '/charging/setting' },
  { group: '电费管理', prefix: '/charging/ongrid' },
  { group: '系统配置', prefix: '/charging/price' },
  { group: '系统配置', prefix: '/charging/grid-connection' },
]

/**
 * 菜单路由优先（分组名与侧边栏一致），再补隐藏入口；
 * 按前缀长度倒序匹配，`/oam/statistics` 不会被 `/oam/station` 抢走。
 */
const RULES: BreadcrumbGroupRule[] = [
  ...rulesFromNav(mainNav),
  ...rulesFromNav(chargingNav),
  ...HIDDEN_RULES,
].sort((a, b) => b.prefix.length - a.prefix.length)

/** 当前路径所属的菜单分组，未命中时返回 `undefined`（面包屑只显示页面层级）。 */
export function breadcrumbGroup(pathname: string): string | undefined {
  if (!pathname) return undefined
  const path = pathname.length > 1 && pathname.endsWith('/') ? pathname.slice(0, -1) : pathname
  return RULES.find((rule) => path === rule.prefix || path.startsWith(rule.prefix))?.group
}
