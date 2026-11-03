import { useMemo } from 'react'

import { useAuth } from '@/context/AuthContext'
import type { AppPlatform } from '@/lib/api/client'

/**
 * 站点名称按登录平台区分：营账平台 →「电睿营账平台」，运维平台 →「电睿运维平台」。
 *
 * 登录页、侧栏品牌、浏览器标签页与 404 页脚都从这里取名字，
 * 避免各处手写导致同一个应用出现两个站名。
 */
export const SITE_NAMES: Record<AppPlatform, string> = {
  charging: '电睿营账平台',
  oam: '电睿运维平台',
}

/** 品牌副标题：一句话说明该平台负责的业务。 */
export const SITE_TAGLINES: Record<AppPlatform, string> = {
  charging: '光伏电站营账结算',
  oam: '光伏电站运维管理',
}

/** 登录平台下拉、跨平台拦截提示里的平台全称。 */
export const PLATFORM_LABELS: Record<AppPlatform, string> = {
  charging: '光伏营账平台',
  oam: '光伏运维平台',
}

export function siteNameFor(platform: AppPlatform) {
  return SITE_NAMES[platform]
}

/**
 * 当前平台对应的品牌文案。登录页在用户切换「登录平台」时即更新，
 * 登录之后跟随已登录平台（两者都由 `AuthContext.platform` 提供）。
 */
export function useSiteBrand() {
  const { platform } = useAuth()

  return useMemo(
    () => ({
      platform,
      platformLabel: PLATFORM_LABELS[platform],
      siteName: SITE_NAMES[platform],
      tagline: SITE_TAGLINES[platform],
    }),
    [platform]
  )
}
