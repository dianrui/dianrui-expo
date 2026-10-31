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
      pending('国内首页', '/PowerStation/platformHomepage'),
      { name: '电站列表', href: '/oam/station' },
      { name: '设备列表', href: '/oam/device' },
      pending('组串信息', '/PowerStation/string'),
      pending('实时监测', '/PowerStation/RealTimeMonitoring'),
      pending('设备监测', '/PowerStation/deviceMonitor'),
    ],
  },
  {
    name: '运维管理',
    icon: 'list',
    platform: 'oam',
    subItems: [
      pending('告警消缺工单', '/DevOps/workOrder/ALARM_LOSS_ORDER'),
      pending('巡检工单', '/DevOps/workOrder/INSPECTION_ORDER'),
      pending('组串维护工单', '/DevOps/workOrder/STRING_UPHOLD_ORDER'),
      pending('工单时间线', '/DevOps/workOrderTimeline'),
    ],
  },
  {
    name: '诊断分析',
    icon: 'chart',
    platform: 'oam',
    subItems: [
      { name: '电站清洗分析', href: '/analysis/cleaning' },
      pending('电站组串分析', '/Analysis/StringInverterAnalysis'),
      pending('异常组串派单', '/Analysis/StringHealth'),
    ],
  },
  {
    name: '统计报表',
    icon: 'table',
    platform: 'oam',
    subItems: [
      pending('发电量统计', '/Statistical/powerGeneration'),
      pending('发电曲线', '/Statistical/curve'),
      pending('运维目标报表', '/Statistical/operationsObjectivesReport'),
      pending('运维目标看板', '/Statistical/operationAndMaintenanceTargetPanel'),
      { name: '减排统计', href: '/oam/statistics/emission' },
    ],
  },
  {
    name: '系统管理',
    icon: 'page',
    platform: 'oam',
    subItems: [
      { name: '结算组织', href: '/oam/system/settlement-organ' },
      pending('账号管理', '/System/account'),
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
