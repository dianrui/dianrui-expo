export type NavSubItem = {
  name: string
  href: string
  /**
   * 与该子项同属一个业务、但路径独立的页面（详情页 / 派单页等）。
   * 只影响侧边栏高亮与分组展开，不影响点击跳转（跳转仍用 `href` + `params`）。
   */
  match?: string[]
  /** Extra query params for routes that reuse a shared page (e.g. work-order tabs). */
  params?: Record<string, string>
}

export type NavItem = {
  name: string
  icon: NavIconName
  href?: string
  subItems?: NavSubItem[]
  /** Hide the group unless the signed-in backend platform matches. */
  platform?: 'charging' | 'oam'
}

export type NavIconName =
  | 'grid'
  | 'calendar'
  | 'user'
  | 'list'
  | 'table'
  | 'page'
  | 'chart'
  | 'box'
  | 'plug'
  | 'dots'
  | 'chevron'

/**
 * OAM (光伏运维平台) menu, mirroring aofeine-yz `src/router/routes/modules/oam/*`
 * and its `hideInMenu` markers.
 *
 * Only entries the source actually renders in the sidebar are listed. Routes the
 * source hides from the menu (获取电站/获取设备, 设备监测, 巡检记录, 新建巡检单,
 * 电站分析, 区域分析, 逆变器分析, 异常组串分析, 告警/工单/收益/减排统计,
 * 字典管理, 登录/操作日志 and the whole 告警管理 group) stay routable by URL but
 * are intentionally absent from the navigation, matching the reference menu.
 */
export const mainNav: NavItem[] = [
  {
    name: '电站管理',
    icon: 'grid',
    platform: 'oam',
    subItems: [
      { name: '国内首页', href: '/oam/home' },
      { name: '电站列表', href: '/oam/station-dashboard' },
      { name: '设备列表', href: '/oam/device' },
      { name: '组串信息', href: '/oam/string' },
      { name: '实时监测', href: '/oam/realtime' },
    ],
  },
  {
    name: '运维管理',
    icon: 'list',
    platform: 'oam',
    /**
     * 三张工单列表共用 `/oam/work-orders`，靠 `?type=` 区分：点击时按 `params`
     * 跳转，高亮时也只认参数一致的子项（见 `navigation/activeNav.ts`），
     * 避免三个子菜单同时被点亮。`match` 声明各自的详情 / 派单页归属。
     */
    subItems: [
      {
        name: '告警消缺工单',
        href: '/oam/work-orders',
        params: { type: 'ALARM_LOSS_ORDER' },
        match: ['/oam/work-orders/alarm-detail', '/oam/work-orders/dispatch'],
      },
      {
        name: '巡检工单',
        href: '/oam/work-orders',
        params: { type: 'INSPECTION_ORDER' },
        match: [
          '/oam/work-orders/inspection',
          '/oam/work-orders/inspection-detail',
          '/oam/work-orders/maintenance',
        ],
      },
      {
        name: '组串维护工单',
        href: '/oam/work-orders',
        params: { type: 'STRING_UPHOLD_ORDER' },
        match: ['/oam/work-orders/string-order'],
      },
      { name: '工单时间线', href: '/oam/work-orders/timeline' },
    ],
  },
  {
    name: '诊断分析',
    icon: 'chart',
    platform: 'oam',
    subItems: [
      { name: '电站清洗分析', href: '/analysis/cleaning' },
      { name: '电站组串分析', href: '/oam/analysis/string-analysis' },
      { name: '异常组串派单', href: '/oam/analysis/string-health' },
    ],
  },
  {
    name: '统计报表',
    icon: 'table',
    platform: 'oam',
    subItems: [
      { name: '发电量统计', href: '/oam/statistics/power-generation' },
      { name: '发电曲线', href: '/oam/statistics/curve' },
      { name: '运维目标报表', href: '/oam/statistics/objectives-report' },
      { name: '运维目标看板', href: '/oam/statistics/objectives-panel' },
    ],
  },
  {
    name: '系统管理',
    icon: 'page',
    platform: 'oam',
    subItems: [
      { name: '结算组织', href: '/oam/system/settlement-organ' },
      { name: '账号管理', href: '/oam/system/account' },
      { name: '角色管理', href: '/oam/system/role' },
      { name: '告警策略', href: '/oam/system/alarm-policy' },
    ],
  },
]

/**
 * 光伏营账平台菜单 —— 对照 aofeine-yz `src/router/routes/modules/power-station.ts`：
 * 电站管理 / 电费管理 / 统计报表 / 系统配置 / 系统管理，只登记源站菜单中可见的路由。
 * 源站标记 `hideInMenu` 的页面（组串信息、实时监测、设备信息、上网电价、
 * 告警/工单/收益/减排统计、登录/操作日志）不进入菜单，直接访问仍可用。
 */
export const chargingNav: NavItem[] = [
  {
    name: '电站管理',
    icon: 'grid',
    platform: 'charging',
    subItems: [
      { name: '电站列表', href: '/charging/stations' },
      { name: '设备列表', href: '/charging/devices' },
      { name: '设备监测', href: '/charging/device-monitor' },
    ],
  },
  {
    name: '电费管理',
    icon: 'table',
    platform: 'charging',
    subItems: [
      { name: '用电量确认单', href: '/charging/energy' },
      { name: '电费账单', href: '/charging/billing' },
      { name: '账龄统计', href: '/charging/aging' },
      { name: '违约金管理', href: '/charging/liquidated' },
      { name: '计费管理', href: '/charging/setting' },
      { name: '上网电量结算统计', href: '/charging/ongrid' },
    ],
  },
  {
    name: '统计报表',
    icon: 'chart',
    platform: 'charging',
    subItems: [{ name: '发电量统计', href: '/charging/power-generation' }],
  },
  {
    name: '系统配置',
    icon: 'box',
    platform: 'charging',
    subItems: [
      { name: '电价配置', href: '/charging/price' },
      { name: '购电方信息', href: '/charging/grid-connection' },
    ],
  },
  {
    name: '系统管理',
    icon: 'page',
    platform: 'charging',
    subItems: [
      { name: '结算组织', href: '/charging/settlement-organ' },
      { name: '账号管理', href: '/charging/account' },
      { name: '角色管理', href: '/charging/role' },
    ],
  },
]
