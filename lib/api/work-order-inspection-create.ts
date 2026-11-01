import { request } from '@/lib/api/client'
import { getPowerstationList } from '@/lib/api/work-order-edit'

/**
 * OAM 新建巡检单 API
 *
 * 对应源站：
 *  - `src/api/oam/devops/index.ts`
 *      getInspectionTypeTree / getInspectionTypeItems / getRoofStructureDict
 *      createInspectionOrder / createBatchInspectionOrder
 *  - `src/api/oam/powerstation/device.ts`（getAreaTreePowerStationList）
 *
 * 新建巡检单与通用工单表单的入参完全不同：提交的是电站 uuid、省份 regionId、
 * 人员 uuid、巡检类型 dict code、巡检项目 dict id，接口按原型区分
 * （一个电站走 create，多个电站走 create/batch）。路径与源站保持一致，
 * 仅按 Expo 端约定补上网关前缀 `/api`。
 */

const WORK_ORDER_BASE = '/api/aofei-work-order/v2/workOrder/orderInspection'
const DICT_BASE = '/api/aofei-system/system/dict'
const AREA_URL =
  '/api/aofei-power-station/PowerStation/power_station/getAreaTreePowerStationList'

/** 字典节点（getKeyTree* 的 data） */
type DictNode = {
  children?: DictNode[] | null
  code?: number | string | null
  desc?: number | string | null
  id?: number | string | null
  valueList?: DictNode[] | null
}

/** 电站区域树节点（只声明页面用到的字段） */
type AreaNode = {
  children?: AreaNode[] | null
  parentuuid?: null | string
  regionname?: null | string
  uuid?: null | string
}

/** 巡检类型（字典 order_inspection_item 的一级节点） */
export type InspectionTypeOption = {
  /** 提交给后端的 dict code */
  code: string
  desc: string
  /** 自定义检查范围（漏水 / 厂房拆装）的 addItemMap key */
  id: string
}

/** 巡检类型下可勾选的巡检项目 */
export type InspectionItemOption = {
  desc: string
  id: string
}

/** 电站节点：regionId 是省份 uuid（区域树的 parentuuid） */
export type InspectionStationOption = {
  name: string
  province: string
  /** 省份区域 id，为空表示区域树未取到，无法提交 */
  regionId: string
  uuid: string
}

/**
 * 没有预置巡检项目、需要自定义检查范围的类型（源站 addItemMap 约定）
 * 这两个类型取不到字典项时，用巡检类型名称作为唯一「自定义检查范围」。
 */
export const CUSTOM_ITEM_TYPES = new Set([
  'owner_disassembles_factory',
  'water_leakage',
])

/** 新建巡检单入参（源站 DevOpsApi.InspectionOrderCreatePayload） */
export type InspectionOrderCreatePayload = {
  /** 自定义检查范围：巡检类型 id → 检查范围名称列表 */
  addItemMap?: Record<string, string[]>
  /** 摘要附件（源站上传控件只做本地预览，新建时提交空数组） */
  attachmentUrlList?: string[]
  /** 巡检类型 dict code，如 power_station_inspection */
  inspectionType: string
  /** 巡检项目 dict id 列表 */
  itemIdList?: string[]
  /** 关联工单 */
  lnkWorkOrderId?: null | string
  /** 接单人 uuid */
  operationManUuid: string
  /** 省份区域 id（区域树里电站节点的 parentuuid） */
  regionId: string
  /** 摘要 */
  remarkPrompt?: string
  /** 工作负责人 uuid */
  responsiblePersonUuid: string
  /** 屋顶结构 dict id */
  roofStructureId?: null | string
  siteName: string
  siteUuid: string
  /** 批量新建时的其余电站 uuid */
  siteUuidList?: string[]
}

/** 巡检类型树（order_inspection_item 的一级节点） */
export async function getInspectionTypeTree(): Promise<
  InspectionTypeOption[]
> {
  const dict = await request<DictNode | null>(
    `${DICT_BASE}/getKeyTreeByLevel`,
    {
      params: {
        code: 'order_inspection_item',
        level: 2,
        needChildren: true,
        needValue: false,
      },
    }
  )
  return (dict?.children ?? [])
    .map((item) => ({
      code: String(item.code ?? ''),
      desc: String(item.desc ?? ''),
      id: String(item.id ?? ''),
    }))
    .filter((item) => item.code !== '' && item.desc !== '')
}

/**
 * 指定巡检类型下的巡检项目。
 *
 * 源站约定：电站巡检的项目在 children 里（分组），其余类型在 valueList 里；
 * 两者都为空时由页面按巡检类型名称自定义检查范围。
 */
export async function getInspectionTypeItems(
  code: string
): Promise<InspectionItemOption[]> {
  const dict = await request<DictNode | null>(
    `${DICT_BASE}/getKeyTree/${encodeURIComponent(code)}`
  )
  const raw =
    dict?.children && dict.children.length > 0
      ? dict.children
      : (dict?.valueList ?? [])
  return raw
    .map((item) => ({
      desc: String(item.desc ?? ''),
      id: String(item.id ?? ''),
    }))
    .filter((item) => item.desc !== '' && item.id !== '')
}

/** 屋顶结构字典（roof_structure，value 用字典 id） */
export async function getRoofStructureOptions(): Promise<
  { label: string; value: string }[]
> {
  const dict = await request<DictNode | null>(
    `${DICT_BASE}/getKey/roof_structure`
  )
  return (dict?.valueList ?? [])
    .map((item) => ({
      label: String(item.desc ?? ''),
      value: String(item.id ?? ''),
    }))
    .filter((item) => item.label !== '' && item.value !== '')
}

/**
 * 电站区域树（新建巡检单选择电站的接口）。
 *
 * 源站由区域树摊平出 `{ name, province, regionId, uuid }`；区域树不可用时
 * 退回电站分页列表（此时 regionId 为空，页面会在提交前给出提示）。
 */
export async function getInspectionStations(): Promise<{
  /** 是否退化为无 regionId 的电站列表 */
  degraded: boolean
  stations: InspectionStationOption[]
}> {
  try {
    const tree = await request<AreaNode[] | null>(AREA_URL, {
      params: { areaLevel: 1, stringHealthBatchId: '' },
    })
    const stations: InspectionStationOption[] = []
    for (const province of tree ?? []) {
      const provinceName = String(province.regionname ?? '其他')
      for (const station of province.children ?? []) {
        const name = String(station.regionname ?? '')
        const uuid = String(station.uuid ?? '')
        if (!name || !uuid) continue
        stations.push({
          name,
          province: provinceName,
          regionId: String(station.parentuuid ?? ''),
          uuid,
        })
      }
    }
    if (stations.length > 0) return { degraded: false, stations }
  } catch {
    // 区域树不可用时退回电站分页列表
  }

  const list = await getPowerstationList()
  return {
    degraded: true,
    stations: list.map((station) => ({
      name: station.name,
      province: station.province ?? '其他',
      regionId: '',
      uuid: station.uuid,
    })),
  }
}

/** 新建巡检单（单电站）：POST /orderInspection/create */
export function createInspectionOrder(data: InspectionOrderCreatePayload) {
  return request<unknown>(`${WORK_ORDER_BASE}/create`, {
    body: data,
    method: 'POST',
  })
}

/** 批量新建巡检单（多电站）：POST /orderInspection/create/batch */
export function createBatchInspectionOrder(
  data: InspectionOrderCreatePayload
) {
  return request<unknown>(`${WORK_ORDER_BASE}/create/batch`, {
    body: data,
    method: 'POST',
  })
}
