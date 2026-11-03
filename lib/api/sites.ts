import { requestBody } from '@/lib/api/client'
import { getStationPage } from '@/lib/api/station'

/**
 * 账号可见的全部电站。
 *
 * 原站「设备信息 · 所属电站」的候选列表来自
 * `GET /aofei-system/accountManager/selectAllSite`（一次返回全部站点，
 * 顺序就是账号里的电站顺序）；这里保持同一数据源，弹窗里的排序和原站一致，
 * 搜索 / 翻页也都在本地完成，不再每查一次打一次接口。
 */

export type SiteOption = {
  address: string
  /** 省市县，例如「山西省-太原市-小店区」 */
  area?: string
  name: string
  uuid: string
}

const SITE_LIST_URL = '/api/aofei-system/accountManager/selectAllSite'

function text(value: unknown) {
  if (value === null || value === undefined) return ''
  return String(value).trim()
}

export async function getAllSites(): Promise<SiteOption[]> {
  try {
    const body = await requestBody<Array<Record<string, unknown>>>(SITE_LIST_URL, {
      params: { current: 1, pageSize: 99_999 },
    })
    const list = (Array.isArray(body.data) ? body.data : [])
      .map((raw) => ({
        address: text(raw.address),
        area: text(raw.area) || undefined,
        name: text(raw.siteName),
        uuid: text(raw.siteUuid),
      }))
      .filter((site) => site.uuid !== '')
    if (list.length > 0) return list
  } catch {
    // 少数租户 / 平台没有这个端点，回落到电站分页接口（顺序由后端决定）
  }

  const body = await getStationPage({ current: 1, pageSize: 500 })
  return (Array.isArray(body.data) ? body.data : [])
    .map((row) => ({
      address: text(row.address),
      area: text(row.provincecitydistrict) || undefined,
      name: text(row.name),
      uuid: text(row.uuid),
    }))
    .filter((site) => site.uuid !== '')
}
