import { Redirect } from 'expo-router'

import { useAuth } from '@/context/AuthContext'

/**
 * `/` 不再渲染模板自带的电商仪表盘（纯演示数据，aofeine-yz 里没有对应页面）。
 * 按当前登录平台进入其首页：
 * - oam      → 国内首页（对照 `oam/powerstation/platform-homepage`）
 * - charging → 电站列表（对照 `power-station/list/index.vue`）
 */
export default function HomeScreen() {
  const { platform } = useAuth()
  const href = platform === 'charging' ? '/charging/stations' : '/oam/home'
  return <Redirect href={href as never} />
}
