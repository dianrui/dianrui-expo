export type NavSubItem = {
  name: string
  href: string
  /** Extra query params for routes that reuse a shared page (e.g. /migration). */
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

function pending(title: string, source: string): NavSubItem {
  return { name: title, href: '/migration', params: { source, title } }
}

/**
 * OAM (光伏运维平台) menu, mirroring aofeine's router modules and order.
 * Migrated pages link to their Expo Router equivalent; the rest open the
 * shared migration placeholder until they are ported.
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
      { name: '设备监测', href: '/oam/device-monitor' },
      { name: '获取电站', href: '/oam/huawei/powerstation' },
      { name: '获取设备', href: '/oam/huawei/device' },
    ],
  },
  {
    name: '运维管理',
    icon: 'list',
    platform: 'oam',
    subItems: [
      { name: '告警消缺工单', href: '/oam/work-orders', params: { type: 'ALARM_LOSS_ORDER' } },
      { name: '巡检工单', href: '/oam/work-orders', params: { type: 'INSPECTION_ORDER' } },
      { name: '组串维护工单', href: '/oam/work-orders', params: { type: 'STRING_UPHOLD_ORDER' } },
      { name: '工单时间线', href: '/oam/work-orders/timeline' },
      { name: '巡检记录', href: '/oam/work-orders/maintenance' },
      {
        name: '新建巡检单',
        href: '/oam/work-orders/edit',
        params: { type: 'INSPECTION_ORDER', mode: 'create' },
      },
    ],
  },
  {
    name: '诊断分析',
    icon: 'chart',
    platform: 'oam',
    subItems: [
      { name: '电站清洗分析', href: '/analysis/cleaning' },
      { name: '电站分析', href: '/oam/analysis/power-station' },
      { name: '电站组串分析', href: '/oam/analysis/string-analysis' },
      { name: '异常组串派单', href: '/oam/analysis/string-health' },
      { name: '区域分析', href: '/oam/analysis/area' },
      { name: '逆变器分析', href: '/oam/analysis/inverter' },
      { name: '异常组串分析', href: '/oam/analysis/unusual-string' },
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
      { name: '减排统计', href: '/oam/statistics/emission' },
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
      { name: '字典管理', href: '/oam/system/dictionary' },
      { name: '登录日志', href: '/oam/system/login-log' },
    ],
  },
  {
    name: '告警管理',
    icon: 'plug',
    platform: 'oam',
    subItems: [
      { name: '告警分类', href: '/oam/alarm/classification' },
      { name: '分类映射', href: '/oam/alarm/mapping' },
    ],
  },
]

/** The template's secondary demo menu was removed; OAM is the only menu now. */
export const othersNav: NavItem[] = []
