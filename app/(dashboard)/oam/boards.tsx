import { useLocalSearchParams } from 'expo-router'

import { OamHomeScreen } from './home'

/**
 * 手机端看板次级页：`/oam/boards?tab=province` / `?tab=manager`。
 *
 * 首页在手机上只保留两块看板的入口卡，筛选、省份/经理列表以及省份下钻
 * 都放在这里；PC 端首页仍然是原来的并排看板，不会走到这个路由。
 */
export default function OamBoardsScreen() {
  const { tab } = useLocalSearchParams<{ tab?: string }>()

  return <OamHomeScreen view={tab === 'manager' ? 'manager' : 'province'} />
}
