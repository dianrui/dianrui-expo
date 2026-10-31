export type NavSubItem = {
  name: string
  href: string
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

export const mainNav: NavItem[] = [
  {
    name: 'Dashboard',
    icon: 'grid',
    subItems: [{ name: 'Ecommerce', href: '/' }],
  },
  {
    name: 'OAM',
    icon: 'plug',
    platform: 'oam',
    subItems: [
      { name: '电站管理', href: '/oam/station' },
      { name: '设备列表', href: '/oam/device' },
      { name: '清洗分析', href: '/analysis/cleaning' },
    ],
  },
  {
    name: '告警管理',
    icon: 'list',
    platform: 'oam',
    subItems: [
      { name: '告警分类', href: '/oam/alarm/classification' },
      { name: '分类映射', href: '/oam/alarm/mapping' },
    ],
  },
  {
    name: '统计分析',
    icon: 'chart',
    platform: 'oam',
    subItems: [{ name: '减排统计', href: '/oam/statistics/emission' }],
  },
  {
    name: '系统管理',
    icon: 'page',
    platform: 'oam',
    subItems: [
      { name: '字典管理', href: '/oam/system/dictionary' },
      { name: '登录日志', href: '/oam/system/login-log' },
      { name: '角色管理', href: '/oam/system/role' },
      { name: '结算组织', href: '/oam/system/settlement-organ' },
    ],
  },
  {
    name: '营账',
    icon: 'table',
    platform: 'charging',
    subItems: [
      { name: '电站列表', href: '/charging/stations' },
      { name: '设备列表', href: '/charging/devices' },
      { name: '账单管理', href: '/charging/billing' },
      { name: '电量确认单', href: '/charging/energy' },
      { name: '购电方信息', href: '/charging/grid-connection' },
    ],
  },
  {
    name: '营账系统',
    icon: 'page',
    platform: 'charging',
    subItems: [
      { name: '角色管理', href: '/charging/role' },
      { name: '结算组织', href: '/charging/settlement-organ' },
      { name: '登录日志', href: '/charging/login-log' },
      { name: '操作日志', href: '/charging/action-log' },
    ],
  },
  { name: 'Calendar', icon: 'calendar', href: '/calendar' },
  { name: 'User Profile', icon: 'user', href: '/profile' },
  {
    name: 'Forms',
    icon: 'list',
    subItems: [{ name: 'Form Elements', href: '/form-elements' }],
  },
  {
    name: 'Tables',
    icon: 'table',
    subItems: [
      { name: 'Basic Tables', href: '/basic-tables' },
      { name: 'Documents', href: '/documents' },
    ],
  },
  {
    name: 'Pages',
    icon: 'page',
    subItems: [
      { name: 'Landing', href: '/landing' },
      { name: 'Blank Page', href: '/blank' },
      { name: '404 Error', href: '/error-404' },
    ],
  },
]

export const othersNav: NavItem[] = [
  {
    name: 'Charts',
    icon: 'chart',
    subItems: [
      { name: 'Line Chart', href: '/line-chart' },
      { name: 'Bar Chart', href: '/bar-chart' },
    ],
  },
  {
    name: 'UI Elements',
    icon: 'box',
    subItems: [
      { name: 'Alerts', href: '/alerts' },
      { name: 'Avatar', href: '/avatars' },
      { name: 'Badge', href: '/badge' },
      { name: 'Buttons', href: '/buttons' },
      { name: 'Cards', href: '/cards' },
      { name: 'Images', href: '/images' },
      { name: 'Videos', href: '/videos' },
      { name: 'Progress', href: '/progress' },
    ],
  },
  {
    name: 'Authentication',
    icon: 'plug',
    subItems: [
      { name: 'Sign In', href: '/signin' },
      { name: 'Sign Up', href: '/signup' },
    ],
  },
]
