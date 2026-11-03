import Head from 'expo-router/head'

import { useSiteBrand } from '@/lib/brand'

/**
 * 浏览器标签页 / 静态导出的 `<title>`：跟随当前平台的站点名称
 * （营账 →「电睿营账平台」，运维 →「电睿运维平台」）。
 * 原生端 `Head` 是空实现，不影响运行。
 */
export function SiteTitle() {
  const { siteName } = useSiteBrand()

  return (
    <Head>
      <title>{siteName}</title>
    </Head>
  )
}
