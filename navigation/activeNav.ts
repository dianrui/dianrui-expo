import type { NavItem, NavSubItem } from '@/navigation/navItems'

/** 当前路由的查询参数（`useGlobalSearchParams()` 的返回形状，值可能是数组）。 */
export type NavSearchParams = Record<string, string | string[] | undefined>

/** 路径匹配：完全相等，或位于其子路径下（`/a/b` 命中 `/a/b/c`，不命中 `/a/bc`）。 */
export function pathMatches(pathname: string, href: string) {
  if (href === '/') return pathname === '/' || pathname === ''
  return pathname === href || pathname.startsWith(`${href}/`)
}

function firstParamValue(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value
}

/**
 * 子菜单声明的查询参数是否与当前路由一致。
 *
 * 运维管理的三张工单列表共用 `/oam/work-orders`，靠 `?type=` 区分；
 * 只有参数完全一致才算命中，否则三个子项会同时高亮。
 */
export function navParamsMatch(sub: NavSubItem, params: NavSearchParams = {}) {
  if (!sub.params) return true
  return Object.entries(sub.params).every(
    ([key, expected]) => firstParamValue(params[key]) === expected
  )
}

/** 子菜单的路径归属：主 href，加上 `match` 里额外声明的详情页等子页面。 */
function subPaths(sub: NavSubItem) {
  return sub.match?.length ? [sub.href, ...sub.match] : [sub.href]
}

type NavMatch = {
  length: number
  paramsMatch: boolean
  sub: NavSubItem
}

/** 越“具体”的匹配越优先：先看查询参数是否一致，再看路径前缀谁更长。 */
function isBetterMatch(next: NavMatch, current: NavMatch) {
  if (next.paramsMatch !== current.paramsMatch) return next.paramsMatch
  return next.length > current.length
}

/**
 * 解析当前路由唯一命中的子菜单。
 *
 * 只用 `pathname` 匹配会让「告警消缺工单 / 巡检工单 / 组串维护工单」三条共用
 * `/oam/work-orders` 的入口全部高亮，因此这里把查询参数与归属路由一起参与
 * 比较，全局只返回最具体的一条（同一分组内也只会有一个子项被点亮）。
 */
export function resolveActiveSub(
  items: NavItem[],
  pathname: string,
  params: NavSearchParams = {}
): NavSubItem | undefined {
  let best: NavMatch | undefined

  for (const item of items) {
    for (const sub of item.subItems ?? []) {
      const paramsMatch = navParamsMatch(sub, params)
      for (const path of subPaths(sub)) {
        if (!pathMatches(pathname, path)) continue
        const next: NavMatch = { length: path.length, paramsMatch, sub }
        if (!best || isBetterMatch(next, best)) best = next
      }
    }
  }

  return best?.sub
}

/** 命中的子菜单所属的菜单分组名（用于自动展开分组）。 */
export function activeGroupName(items: NavItem[], activeSub?: NavSubItem) {
  if (!activeSub) return undefined
  return items.find((item) => item.subItems?.includes(activeSub))?.name
}
