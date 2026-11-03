/**
 * 营账 · 计费设置字典与表单模型（`/charging/setting` 列表页与
 * `/charging/setting-edit` 设置页共用）。
 *
 * 取值对齐源站 `/Charge/setting`、`/Charge/setting/edit/:id`：
 * - `electricityPriceChargeMode`：TouPrice（分时计价）/ UnifiedPrice（统一计价）/
 *   UNIQUE_TIME_DIVISION（独立计价）
 * - `disCountMethod`：Age（年限折扣）/ Absorption（消纳折扣）
 * - `settlementType`：Normal / Type1 / Type2 / Type3 / TypePh1 / TypePh2
 */

export type ChargeModeKey = 'TouPrice' | 'UnifiedPrice' | 'UNIQUE_TIME_DIVISION'
export type DiscountKey = 'Absorption' | 'Age'
export type SettlementTypeKey =
  | 'Normal'
  | 'Type1'
  | 'Type2'
  | 'Type3'
  | 'TypePh1'
  | 'TypePh2'

export type TriState = '-' | '否' | '是'

export const CHARGE_MODE_LABELS: Record<ChargeModeKey, string> = {
  TouPrice: '分时计价',
  UnifiedPrice: '统一计价',
  UNIQUE_TIME_DIVISION: '独立计价',
}

export const DISCOUNT_LABELS: Record<DiscountKey, string> = {
  Age: '年限折扣',
  Absorption: '消纳折扣',
}

export const SETTLEMENT_TYPE_LABELS: Record<SettlementTypeKey, string> = {
  Normal: '发电正向-上网反向',
  Type1: '发电反向-上网反向',
  Type2: '发电正向-发电反向-上网反向',
  Type3: '发电反向-发电正向-上网反向',
  TypePh1: '发电正向有功总-上网反向有功总',
  TypePh2: '发电反向有功总-上网反向有功总',
}

export const YES_NO_OPTIONS = [
  { label: '是', value: '是' },
  { label: '否', value: '否' },
]

export const CHARGE_MODE_OPTIONS = (
  Object.keys(CHARGE_MODE_LABELS) as ChargeModeKey[]
).map((value) => ({ label: CHARGE_MODE_LABELS[value], value }))

export const DISCOUNT_OPTIONS = (Object.keys(DISCOUNT_LABELS) as DiscountKey[]).map(
  (value) => ({ label: DISCOUNT_LABELS[value], value })
)

export const SETTLEMENT_TYPE_OPTIONS = (
  Object.keys(SETTLEMENT_TYPE_LABELS) as SettlementTypeKey[]
).map((value) => ({ label: SETTLEMENT_TYPE_LABELS[value], value }))

/** 表格 / 详情里的枚举文案，未知值按原样展示 */
export function chargeModeText(value: string | undefined, fallback = '-') {
  if (!value) return fallback
  return CHARGE_MODE_LABELS[value as ChargeModeKey] ?? value
}

export function discountText(value: string | undefined, fallback = '-') {
  if (!value) return fallback
  return DISCOUNT_LABELS[value as DiscountKey] ?? value
}

/**
 * 计费设置表单（字段名与源站 ProForm 一致）。
 *
 * 布尔类字段用「是 / 否 / 空」三态保存，提交时再转回接口布尔值；
 * `electricityType` 分两种：分时计价时存电价类型 uuid，独立计价时由提交逻辑
 * 固定写成 `UNIQUE_TIME_DIVISION_ELECTRICITY_PRICE`。
 */
export type ChargeSettingForm = {
  /** 是否包含银行转账手续费 */
  billServiceCharge: string
  /** 开发渠道 uuid */
  channelUuId: string
  /** 客户编码 */
  concatno: string
  /** 开票客户名称 */
  contact: string
  /** 合同编号 */
  contractNo: string
  /** 结算优惠方式 Age / Absorption */
  disCountMethod: string
  /** 电费计价方式 */
  electricityPriceChargeMode: string
  /** 电价类型 */
  electricityType: string
  /** 是否去除政府性基金及附加费用 */
  hasAdditionalSubsidies: string
  /** 账单推送超时自动确认 */
  hasStipulation7DayConfirmation: string
  /** 补贴电价（元/kWh） */
  localSubsidies: string
  /** 结算组织 uuid */
  organUuid: string
  /** 电费缴付说明 */
  paymentStatement: string
  /** 电站 ID（源站可编辑字段） */
  powerStationId: string
  /** 项目编码 */
  projectcode: string
  /** 项目名称 */
  projectname: string
  /** 结算方式 */
  settlementType: string
  /** 纳税人识别号 */
  taxpayerNum: string
  /** 统一电价（元/kWh） */
  unifiedPrice: string
}

export const EMPTY_CHARGE_SETTING_FORM: ChargeSettingForm = {
  billServiceCharge: '',
  channelUuId: '',
  concatno: '',
  contact: '',
  contractNo: '',
  disCountMethod: '',
  electricityPriceChargeMode: '',
  electricityType: '',
  hasAdditionalSubsidies: '',
  hasStipulation7DayConfirmation: '',
  localSubsidies: '',
  organUuid: '',
  paymentStatement: '',
  powerStationId: '',
  projectcode: '',
  projectname: '',
  settlementType: '',
  taxpayerNum: '',
  unifiedPrice: '',
}
