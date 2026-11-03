import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useLocalSearchParams, useRouter } from 'expo-router'
import { Spinner, Text, XStack, YStack } from 'tamagui'

import { DataTable, type DataTableColumn } from '@/components/DataTable'
import { PlatformGate } from '@/components/PlatformGate'
import { AppInput } from '@/components/form/Input'
import { RadioGroupField } from '@/components/form/Radio'
import { AppSelect } from '@/components/form/Select'
import { AppTextArea } from '@/components/form/TextArea'
import { DateField } from '@/components/kit/DateField'
import { FormItem } from '@/components/kit/FormItem'
import { AppModal } from '@/components/kit/Modal'
import { CardBox, PageShell } from '@/components/kit/TableShell'
import { Alert } from '@/components/ui/Alert'
import { AppButton } from '@/components/ui/Button'
import { useBreakpoints } from '@/context/BreakpointsContext'
import {
  CHARGE_MODE_OPTIONS,
  DISCOUNT_OPTIONS,
  EMPTY_CHARGE_SETTING_FORM,
  SETTLEMENT_TYPE_OPTIONS,
  YES_NO_OPTIONS,
  type ChargeSettingForm,
} from '@/lib/charging/chargeSetting'
import {
  chargeBoolOf,
  chargeTriStateOf,
  fetchChargeChannels,
  fetchChargeSettingDetail,
  fetchElectricityTypeOptions,
  fetchUniquePriceConfig,
  saveChargeSetting,
  saveUniquePriceConfig,
  type ChargeOption,
  type ChargePriceConfig,
} from '@/lib/api/charging'
import {
  querySettlementOrganizations,
  type AgingOption,
} from '@/lib/api/charging-aging'

/**
 * 营账 · 计费设置（独立页面）
 *
 * 结构对齐原站 `/Charge/setting/edit/:id`（`power-station/pages/charge-setting/edit`）：
 *
 * PageShell(计费设置) + 电站名称
 * ├─ 基本信息：电站ID / 结算组织 / 开发渠道 / 合同编号 / 客户编码 /
 * │            开票客户名称 / 项目编码 / 项目名称 / 纳税人识别号
 * ├─ 详细信息：电费计价方式（含统一电价 / 电价类型 / 电价配置）/
 * │            补贴电价 / 银行转账手续费 / 政府性基金及附加费用 /
 * │            结算方式 / 账单推送超时自动确认 / 电费缴付说明 /
 * │            结算优惠方式（年限折扣 / 消纳折扣表格）+ 注意
 * └─ 底部操作条：提交（primary）+ 返回（default）
 * 弹窗：独立分时电价配置（按电站 + 月份读写唯一配置）
 *
 * 与源站的差异：源站把「提交」做成固定在视口底部的操作条；本项目外壳是单一
 * 滚动容器（底部还有手机底部导航），固定条会压住内容，因此按站内既有编辑页
 * （电站编辑 / 工单编辑）的做法放在表单末尾。
 */

const ROW_WIDTH_4_COLUMNS = 1000
const GRID_GAP = 16

type Notice = {
  text: string
  tone: 'error' | 'success' | 'warning'
}

type EditableAgeRow = {
  disCount: string
  endMonth: string
  id: string
  startMonth: string
}

type EditableAbsorptionRow = {
  disCount: string
  id: string
  maxValue: string
  minValue: string
}

/** 独立分时电价配置表单（输入框一律用字符串，提交前再转数字） */
type PriceDraft = {
  additionalFees: string
  flatConfig: string
  id?: string
  month: string
  peakConfig: string
  tipConfig: string
  valleyConfig: string
  whetherToExecute: string
}

let rowSequence = 0
/** 新增折扣行的临时主键：与源站一样用数字串，提交时原样回传 */
function newRowId(prefix: string) {
  rowSequence += 1
  return `${Date.now()}${rowSequence}${prefix === 'age' ? '1' : '2'}`
}

function textOf(value: unknown) {
  if (value === null || value === undefined) return ''
  return String(value).trim()
}

function numberText(value: unknown) {
  if (value === null || value === undefined || value === '') return ''
  const num = Number(value)
  return Number.isFinite(num) ? String(num) : String(value)
}

function yesNoText(value: unknown) {
  const state = chargeTriStateOf(value)
  return state === '-' ? '' : state
}

function parseNum(value: string): number | undefined {
  if (value.trim() === '') return undefined
  const num = Number(value)
  return Number.isFinite(num) ? num : undefined
}

function currentMonth() {
  const now = new Date()
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`
}

/** 把接口详情映射成表单字段（对齐源站 setFieldsValue 的回填规则） */
function formFromDetail(raw: Record<string, any>): ChargeSettingForm {
  return {
    billServiceCharge: yesNoText(raw.billServiceCharge),
    channelUuId: textOf(raw.channelUuId),
    concatno: textOf(raw.concatno),
    contact: textOf(raw.contact),
    contractNo: textOf(raw.contractNo),
    disCountMethod: textOf(raw.disCountMethod),
    electricityPriceChargeMode: textOf(raw.electricityPriceChargeMode),
    electricityType: textOf(raw.electricityType),
    hasAdditionalSubsidies: yesNoText(raw.hasAdditionalSubsidies),
    hasStipulation7DayConfirmation: yesNoText(
      raw.hasStipulation7DayConfirmation
    ),
    localSubsidies: numberText(raw.localSubsidies),
    organUuid: textOf(raw.organUuid),
    paymentStatement: textOf(raw.paymentStatement),
    powerStationId: textOf(raw.powerStationId),
    projectcode: textOf(raw.projectcode),
    projectname: textOf(raw.projectname),
    settlementType: textOf(raw.settlementType),
    taxpayerNum: textOf(raw.taxpayerNum),
    unifiedPrice: numberText(raw.unifiedPrice),
  }
}

function priceDraftOf(config: ChargePriceConfig | null, month: string): PriceDraft {
  return {
    additionalFees: numberText(config?.additionalFees),
    flatConfig: numberText(config?.flatConfig),
    id: config?.id,
    month: config?.month || month,
    peakConfig: numberText(config?.peakConfig),
    tipConfig: numberText(config?.tipConfig),
    valleyConfig: numberText(config?.valleyConfig),
    whetherToExecute: config?.whetherToExecute ?? '是',
  }
}

/**
 * 表单栅格：按当前列数把字段排成等宽行（源站 `colProps={{ xl: 6, lg: 8 }}`，
 * 即 4 列 / 3 列），超出的格子用空白占位，保证同一行控件等宽。
 */
function FormRows({ columns, items }: { columns: number; items: ReactNode[] }) {
  const rows: ReactNode[][] = []
  for (let index = 0; index < items.length; index += columns) {
    rows.push(items.slice(index, index + columns))
  }

  return (
    <YStack width="100%" gap={18}>
      {rows.map((row, rowIndex) => (
        <XStack key={rowIndex} width="100%" gap={GRID_GAP} items="flex-start">
          {row.map((node, index) => (
            <YStack key={index} flex={1} minW={0}>
              {node}
            </YStack>
          ))}
          {Array.from({ length: columns - row.length }).map((_, index) => (
            <YStack key={`filler-${index}`} flex={1} minW={0} />
          ))}
        </XStack>
      ))}
    </YStack>
  )
}

function SectionCard({
  children,
  title,
}: {
  children: ReactNode
  title: string
}) {
  return (
    <CardBox p={24} gap={16}>
      <Text fontSize={16} fontWeight="600" color="$color">
        {title}
      </Text>
      {children}
    </CardBox>
  )
}

function ChargeSettingContent() {
  const router = useRouter()
  const params = useLocalSearchParams<{ id?: string }>()
  const id = Array.isArray(params.id) ? (params.id[0] ?? '') : (params.id ?? '')
  const { isPhone, isTablet } = useBreakpoints()

  const [detail, setDetail] = useState<null | Record<string, any>>(null)
  const [stationName, setStationName] = useState('')
  const [siteUuid, setSiteUuid] = useState('')
  const [organizations, setOrganizations] = useState<AgingOption[]>([])
  const [channels, setChannels] = useState<ChargeOption[]>([])
  const [priceTypes, setPriceTypes] = useState<ChargeOption[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<null | string>(null)
  const [notice, setNotice] = useState<null | Notice>(null)
  const [saving, setSaving] = useState(false)

  const [form, setForm] = useState<ChargeSettingForm>(EMPTY_CHARGE_SETTING_FORM)
  const [formErrors, setFormErrors] = useState<Record<string, string>>({})
  const [ageRows, setAgeRows] = useState<EditableAgeRow[]>([])
  const [absorptionRows, setAbsorptionRows] = useState<EditableAbsorptionRow[]>(
    []
  )

  const [cardWidth, setCardWidth] = useState(0)

  // 独立分时电价配置
  const [priceOpen, setPriceOpen] = useState(false)
  const [priceLoading, setPriceLoading] = useState(false)
  const [priceSaving, setPriceSaving] = useState(false)
  const [priceError, setPriceError] = useState<null | string>(null)
  const [priceFormErrors, setPriceFormErrors] = useState<Record<string, string>>(
    {}
  )
  const [priceDraft, setPriceDraft] = useState<PriceDraft>({
    additionalFees: '',
    flatConfig: '',
    month: currentMonth(),
    peakConfig: '',
    tipConfig: '',
    valleyConfig: '',
    whetherToExecute: '是',
  })

  const redirectTimer = useRef<null | ReturnType<typeof setTimeout>>(null)

  const loadDetail = useCallback(async () => {
    if (!id) {
      setLoadError('缺少计费设置 ID')
      setDetail(null)
      setLoading(false)
      return
    }
    setLoading(true)
    setLoadError(null)
    try {
      const data = await fetchChargeSettingDetail(id)
      if (!data) {
        setDetail(null)
        setLoadError('未找到该电站的计费设置')
        return
      }
      setDetail(data)
      setStationName(textOf(data.powerStationName))
      setSiteUuid(textOf(data.siteUuid))
      setForm(formFromDetail(data))
      setAgeRows(
        (Array.isArray(data.ageDiscountsVOS) ? data.ageDiscountsVOS : []).map(
          (item: Record<string, any>) => ({
            disCount: numberText(item?.disCount),
            endMonth: textOf(item?.endMonth),
            id: textOf(item?.id) || newRowId('age'),
            startMonth: textOf(item?.startMonth),
          })
        )
      )
      setAbsorptionRows(
        (Array.isArray(data.absorptionDiscountVOS)
          ? data.absorptionDiscountVOS
          : []
        ).map((item: Record<string, any>) => ({
          disCount: numberText(item?.disCount),
          id: textOf(item?.id) || newRowId('absorption'),
          maxValue: numberText(item?.maxValue),
          minValue: numberText(item?.minValue),
        }))
      )
      setFormErrors({})
    } catch (err) {
      setDetail(null)
      setLoadError(err instanceof Error ? err.message : '加载失败')
    } finally {
      setLoading(false)
    }
  }, [id])

  useEffect(() => {
    void loadDetail()
  }, [loadDetail])

  useEffect(() => {
    let cancelled = false
    void (async () => {
      const [organizationOptions, channelOptions, typeOptions] =
        await Promise.all([
          querySettlementOrganizations().catch(() => [] as AgingOption[]),
          fetchChargeChannels().catch(() => [] as ChargeOption[]),
          fetchElectricityTypeOptions().catch(() => [] as ChargeOption[]),
        ])
      if (cancelled) return
      setOrganizations(organizationOptions)
      setChannels(channelOptions)
      setPriceTypes(typeOptions)
    })()
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    if (!notice) return
    const timer = setTimeout(() => setNotice(null), 4000)
    return () => clearTimeout(timer)
  }, [notice])

  useEffect(
    () => () => {
      if (redirectTimer.current) clearTimeout(redirectTimer.current)
    },
    []
  )

  /** 列数：手机 1 列 / 平板 2 列 / 桌面 3~4 列（源站 lg:8 → xl:6） */
  const columns = isPhone ? 1 : isTablet ? 2 : cardWidth >= ROW_WIDTH_4_COLUMNS ? 4 : 3

  function setField(key: keyof ChargeSettingForm, value: string) {
    setForm((prev) => ({ ...prev, [key]: value }))
    setFormErrors((prev) => {
      if (!(key in prev)) return prev
      const next = { ...prev }
      delete next[key]
      return next
    })
    setNotice(null)
  }

  /* ------------------------------ 折扣表格 ------------------------------ */

  function addAgeRow() {
    setAgeRows((prev) => [
      ...prev,
      { disCount: '', endMonth: '', id: newRowId('age'), startMonth: '' },
    ])
  }

  function removeAgeRow(rowId: string) {
    setAgeRows((prev) => prev.filter((item) => item.id !== rowId))
  }

  function updateAgeRow(rowId: string, patch: Partial<EditableAgeRow>) {
    setAgeRows((prev) =>
      prev.map((item) => (item.id === rowId ? { ...item, ...patch } : item))
    )
  }

  function addAbsorptionRow() {
    setAbsorptionRows((prev) => [
      ...prev,
      {
        disCount: '',
        id: newRowId('absorption'),
        maxValue: '',
        minValue: '',
      },
    ])
  }

  function removeAbsorptionRow(rowId: string) {
    setAbsorptionRows((prev) => prev.filter((item) => item.id !== rowId))
  }

  function updateAbsorptionRow(
    rowId: string,
    patch: Partial<EditableAbsorptionRow>
  ) {
    setAbsorptionRows((prev) =>
      prev.map((item) => (item.id === rowId ? { ...item, ...patch } : item))
    )
  }

  const ageColumns = useMemo<DataTableColumn<EditableAgeRow>[]>(
    () => [
      {
        key: 'date',
        title: '执行时间段',
        width: 280,
        render: (row) => (
          <XStack width="100%" items="center" gap={6}>
            <YStack flex={1} minW={0}>
              <DateField
                size="sm"
                mode="month"
                value={row.startMonth}
                placeholder="开始月份"
                onChange={(value) => updateAgeRow(row.id, { startMonth: value })}
              />
            </YStack>
            <Text fontSize={12} color="$gray10">
              至
            </Text>
            <YStack flex={1} minW={0}>
              <DateField
                size="sm"
                mode="month"
                value={row.endMonth}
                placeholder="结束月份"
                onChange={(value) => updateAgeRow(row.id, { endMonth: value })}
              />
            </YStack>
          </XStack>
        ),
      },
      {
        key: 'disCount',
        title: '优惠折扣',
        width: 150,
        render: (row) => (
          <AppInput
            size="sm"
            value={row.disCount}
            placeholder="请输入优惠折扣"
            keyboardType="decimal-pad"
            suffix={
              <Text fontSize={12} color="$gray10">
                %
              </Text>
            }
            onChangeText={(text) => updateAgeRow(row.id, { disCount: text })}
          />
        ),
      },
      {
        key: 'action',
        title: '操作',
        width: 80,
        render: (row) => (
          <AppButton
            size="sm"
            variant="link"
            danger
            onPress={() => removeAgeRow(row.id)}
          >
            删除
          </AppButton>
        ),
      },
    ],
    []
  )

  const absorptionColumns = useMemo<DataTableColumn<EditableAbsorptionRow>[]>(
    () => [
      {
        key: 'minValue',
        title: '消纳率（%）',
        width: 130,
        render: (row) => (
          <AppInput
            size="sm"
            value={row.minValue}
            placeholder="最小值"
            keyboardType="decimal-pad"
            onChangeText={(text) => updateAbsorptionRow(row.id, { minValue: text })}
          />
        ),
      },
      {
        key: 'tilde',
        title: '',
        width: 40,
        render: () => (
          <Text fontSize={14} color="$gray10">
            ~
          </Text>
        ),
      },
      {
        key: 'maxValue',
        title: '',
        width: 130,
        render: (row) => (
          <AppInput
            size="sm"
            value={row.maxValue}
            placeholder="最大值"
            keyboardType="decimal-pad"
            onChangeText={(text) => updateAbsorptionRow(row.id, { maxValue: text })}
          />
        ),
      },
      {
        key: 'disCount',
        title: '优惠折扣',
        width: 150,
        render: (row) => (
          <AppInput
            size="sm"
            value={row.disCount}
            placeholder="请输入优惠折扣"
            keyboardType="decimal-pad"
            suffix={
              <Text fontSize={12} color="$gray10">
                %
              </Text>
            }
            onChangeText={(text) => updateAbsorptionRow(row.id, { disCount: text })}
          />
        ),
      },
      {
        key: 'action',
        title: '操作',
        width: 80,
        render: (row) => (
          <AppButton
            size="sm"
            variant="link"
            danger
            onPress={() => removeAbsorptionRow(row.id)}
          >
            删除
          </AppButton>
        ),
      },
    ],
    []
  )

  /* ---------------------------- 独立分时电价配置 ---------------------------- */

  const loadPriceConfig = useCallback(
    async (month: string) => {
      if (!siteUuid) {
        setPriceDraft(priceDraftOf(null, month))
        return
      }
      setPriceLoading(true)
      setPriceError(null)
      try {
        const config = await fetchUniquePriceConfig(siteUuid, month)
        setPriceDraft(priceDraftOf(config, month))
        setPriceFormErrors({})
      } catch (err) {
        setPriceError(err instanceof Error ? err.message : '电价配置加载失败')
        setPriceDraft(priceDraftOf(null, month))
      } finally {
        setPriceLoading(false)
      }
    },
    [siteUuid]
  )

  function openPriceConfig() {
    setPriceOpen(true)
    setPriceError(null)
    setPriceFormErrors({})
    void loadPriceConfig(currentMonth())
  }

  async function savePriceConfig() {
    const nextErrors: Record<string, string> = {}
    if (!priceDraft.month) nextErrors.month = '请选择月份'
    if (priceDraft.additionalFees.trim() === '') {
      nextErrors.additionalFees = '请输入政府性基金及附加费用'
    }
    if (Object.keys(nextErrors).length > 0) {
      setPriceFormErrors(nextErrors)
      return
    }
    if (!siteUuid) {
      setPriceError('缺少电站信息，无法保存电价配置')
      return
    }

    setPriceSaving(true)
    setPriceError(null)
    try {
      await saveUniquePriceConfig({
        config: {
          additionalFees: parseNum(priceDraft.additionalFees),
          flatConfig: parseNum(priceDraft.flatConfig),
          id: priceDraft.id,
          month: priceDraft.month,
          peakConfig: parseNum(priceDraft.peakConfig),
          tipConfig: parseNum(priceDraft.tipConfig),
          valleyConfig: parseNum(priceDraft.valleyConfig),
          whetherToExecute: priceDraft.whetherToExecute === '否' ? '否' : '是',
        },
        siteUuid,
      })
      setPriceOpen(false)
      setNotice({ text: '电价配置已保存', tone: 'success' })
    } catch (err) {
      setPriceError(err instanceof Error ? err.message : '电价配置保存失败')
    } finally {
      setPriceSaving(false)
    }
  }

  /* -------------------------------- 提交 -------------------------------- */

  function validateDiscountTables() {
    if (form.disCountMethod === 'Age') {
      if (ageRows.length === 0) {
        setNotice({ text: '请至少添加一条年限折扣', tone: 'warning' })
        return false
      }
      for (const row of ageRows) {
        if (!row.startMonth || !row.endMonth) {
          setNotice({ text: '请选择年限折扣的执行时间段', tone: 'warning' })
          return false
        }
        const discount = parseNum(row.disCount)
        if (discount === undefined) {
          setNotice({ text: '请输入年限折扣的优惠折扣', tone: 'warning' })
          return false
        }
        if (discount < 0 || discount > 100) {
          setNotice({ text: '优惠折扣需在 0 ~ 100 之间', tone: 'warning' })
          return false
        }
      }
    }

    if (form.disCountMethod === 'Absorption') {
      if (absorptionRows.length === 0) {
        setNotice({ text: '请至少添加一条消纳折扣', tone: 'warning' })
        return false
      }
      for (const row of absorptionRows) {
        const minValue = parseNum(row.minValue)
        if (minValue === undefined) {
          setNotice({ text: '请输入消纳折扣的消纳率', tone: 'warning' })
          return false
        }
        if (minValue < 0 || minValue > 100) {
          setNotice({ text: '消纳率需在 0 ~ 100 之间', tone: 'warning' })
          return false
        }
        const maxValue = parseNum(row.maxValue)
        if (maxValue !== undefined && (maxValue < 0 || maxValue > 100)) {
          setNotice({ text: '消纳率需在 0 ~ 100 之间', tone: 'warning' })
          return false
        }
        const discount = parseNum(row.disCount)
        if (discount === undefined) {
          setNotice({ text: '请输入消纳折扣的优惠折扣', tone: 'warning' })
          return false
        }
        if (discount < 0 || discount > 100) {
          setNotice({ text: '优惠折扣需在 0 ~ 100 之间', tone: 'warning' })
          return false
        }
      }
    }

    return true
  }

  function buildPayload() {
    const payload: Record<string, any> = {
      ...(detail ?? {}),
      absorptionDiscountVOS: [],
      ageDiscountsVOS: [],
      billServiceCharge: chargeBoolOf(form.billServiceCharge),
      concatno: form.concatno.trim(),
      contact: form.contact.trim(),
      contractNo: form.contractNo.trim(),
      disCountMethod: form.disCountMethod,
      electricityPriceChargeMode: form.electricityPriceChargeMode,
      hasAdditionalSubsidies: chargeBoolOf(form.hasAdditionalSubsidies),
      id,
      localSubsidies: parseNum(form.localSubsidies),
      organUuid: form.organUuid,
      paymentStatement: form.paymentStatement.trim(),
      powerStationId: form.powerStationId.trim(),
      projectcode: form.projectcode.trim(),
      projectname: form.projectname.trim(),
      settlementType: form.settlementType,
      taxpayerNum: form.taxpayerNum.trim(),
    }

    if (form.channelUuId) payload.channelUuId = form.channelUuId
    if (form.hasStipulation7DayConfirmation) {
      payload.hasStipulation7DayConfirmation = chargeBoolOf(
        form.hasStipulation7DayConfirmation
      )
    }

    if (form.electricityPriceChargeMode === 'UnifiedPrice') {
      payload.unifiedPrice = parseNum(form.unifiedPrice)
    }
    if (form.electricityPriceChargeMode === 'TouPrice') {
      payload.electricityType = form.electricityType
    }
    if (form.electricityPriceChargeMode === 'UNIQUE_TIME_DIVISION') {
      // 源站提交时把电价类型固定成「独立分时」，配置本身在弹窗里单独保存
      payload.electricityType = 'UNIQUE_TIME_DIVISION_ELECTRICITY_PRICE'
    }

    if (form.disCountMethod === 'Age') {
      payload.ageDiscountsVOS = ageRows.map((row) => ({
        disCount: parseNum(row.disCount),
        endMonth: row.endMonth || undefined,
        id: row.id,
        startMonth: row.startMonth || undefined,
      }))
    }
    if (form.disCountMethod === 'Absorption') {
      payload.absorptionDiscountVOS = absorptionRows.map((row) => ({
        disCount: parseNum(row.disCount),
        id: row.id,
        maxValue: parseNum(row.maxValue),
        minValue: parseNum(row.minValue),
      }))
    }

    return payload
  }

  async function submit() {
    if (saving || loading || !detail) return

    const nextErrors: Record<string, string> = {}
    if (!form.organUuid) nextErrors.organUuid = '请选择结算组织'
    if (!form.contractNo.trim()) nextErrors.contractNo = '请输入合同编号'
    if (!form.contact.trim()) nextErrors.contact = '请输入开票客户名称'
    if (!form.electricityPriceChargeMode) {
      nextErrors.electricityPriceChargeMode = '请选择电费计价方式'
    }
    if (
      form.electricityPriceChargeMode === 'UnifiedPrice' &&
      form.unifiedPrice.trim() === ''
    ) {
      nextErrors.unifiedPrice = '请输入统一电价'
    }
    if (form.localSubsidies.trim() === '') {
      nextErrors.localSubsidies = '请输入补贴电价'
    }
    if (!form.billServiceCharge) {
      nextErrors.billServiceCharge = '请选择是否包含银行转账手续费'
    }
    if (!form.hasAdditionalSubsidies) {
      nextErrors.hasAdditionalSubsidies = '请选择是否去除政府性基金及附加费用'
    }
    if (!form.settlementType) nextErrors.settlementType = '请选择结算方式'
    if (!form.disCountMethod) nextErrors.disCountMethod = '请选择结算优惠方式'

    if (Object.keys(nextErrors).length > 0) {
      setFormErrors(nextErrors)
      setNotice({ text: '请检查标红的必填项后再提交', tone: 'warning' })
      return
    }

    setFormErrors({})
    if (!validateDiscountTables()) return

    setSaving(true)
    setNotice(null)
    try {
      await saveChargeSetting(buildPayload())
      setNotice({ text: '保存成功！正在返回计费管理…', tone: 'success' })
      if (redirectTimer.current) clearTimeout(redirectTimer.current)
      redirectTimer.current = setTimeout(() => {
        router.replace('/charging/setting' as never)
      }, 900)
    } catch (err) {
      setNotice({
        text: err instanceof Error ? err.message : '保存失败',
        tone: 'error',
      })
    } finally {
      setSaving(false)
    }
  }

  /* -------------------------------- 布局 -------------------------------- */

  const mode = form.electricityPriceChargeMode

  const basicItems: ReactNode[] = [
    <FormItem key="powerStationId" label="电站ID">
      <AppInput
        value={form.powerStationId}
        placeholder="请输入"
        maxLength={40}
        allowClear
        onChangeText={(text) => setField('powerStationId', text)}
      />
    </FormItem>,
    <FormItem
      key="organUuid"
      label="结算组织"
      required
      error={formErrors.organUuid}
    >
      <AppSelect
        options={organizations.map((item) => ({
          label: item.label,
          value: item.value,
        }))}
        value={form.organUuid}
        placeholder="请选择"
        allowClear
        onChange={(value) => setField('organUuid', value)}
      />
    </FormItem>,
    <FormItem key="channelUuId" label="开发渠道">
      <AppSelect
        options={channels}
        value={form.channelUuId}
        placeholder="请选择"
        allowClear
        onChange={(value) => setField('channelUuId', value)}
      />
    </FormItem>,
    <FormItem
      key="contractNo"
      label="合同编号"
      required
      error={formErrors.contractNo}
    >
      <AppInput
        value={form.contractNo}
        placeholder="请输入"
        maxLength={40}
        allowClear
        onChangeText={(text) => setField('contractNo', text)}
      />
    </FormItem>,
    <FormItem key="concatno" label="客户编码">
      <AppInput
        value={form.concatno}
        placeholder="请输入"
        maxLength={40}
        allowClear
        onChangeText={(text) => setField('concatno', text)}
      />
    </FormItem>,
    <FormItem
      key="contact"
      label="开票客户名称"
      required
      error={formErrors.contact}
    >
      <AppInput
        value={form.contact}
        placeholder="请输入"
        maxLength={50}
        allowClear
        onChangeText={(text) => setField('contact', text)}
      />
    </FormItem>,
    <FormItem key="projectcode" label="项目编码">
      <AppInput
        value={form.projectcode}
        placeholder="请输入"
        maxLength={40}
        allowClear
        onChangeText={(text) => setField('projectcode', text)}
      />
    </FormItem>,
    <FormItem key="projectname" label="项目名称">
      <AppInput
        value={form.projectname}
        placeholder="请输入"
        maxLength={60}
        allowClear
        onChangeText={(text) => setField('projectname', text)}
      />
    </FormItem>,
    <FormItem key="taxpayerNum" label="纳税人识别号">
      <AppInput
        value={form.taxpayerNum}
        placeholder="请输入"
        maxLength={30}
        allowClear
        onChangeText={(text) => setField('taxpayerNum', text)}
      />
    </FormItem>,
  ]

  const detailItems: ReactNode[] = [
    <FormItem
      key="mode"
      label="电费计价方式"
      required
      error={formErrors.electricityPriceChargeMode}
    >
      <RadioGroupField
        options={CHARGE_MODE_OPTIONS}
        value={mode}
        orientation="horizontal"
        onChange={(value) => setField('electricityPriceChargeMode', value)}
      />
    </FormItem>,
  ]

  if (mode === 'UnifiedPrice') {
    detailItems.push(
      <FormItem
        key="unifiedPrice"
        label="统一电价"
        required
        error={formErrors.unifiedPrice}
      >
        <AppInput
          value={form.unifiedPrice}
          placeholder="请输入"
          keyboardType="decimal-pad"
          suffix={
            <Text fontSize={13} color="$gray10">
              元/kWh
            </Text>
          }
          onChangeText={(text) => setField('unifiedPrice', text)}
        />
      </FormItem>
    )
  }

  if (mode === 'TouPrice') {
    detailItems.push(
      <FormItem key="electricityType" label="电价类型">
        <AppSelect
          options={priceTypes}
          value={form.electricityType}
          placeholder="请选择"
          allowClear
          onChange={(value) => setField('electricityType', value)}
        />
      </FormItem>
    )
  }

  if (mode === 'UNIQUE_TIME_DIVISION') {
    detailItems.push(
      <FormItem key="priceConfig" label="电价配置">
        <AppButton variant="default" onPress={openPriceConfig}>
          独立分时电价配置
        </AppButton>
      </FormItem>
    )
  }

  detailItems.push(
    <FormItem
      key="localSubsidies"
      label="补贴电价"
      required
      error={formErrors.localSubsidies}
    >
      <AppInput
        value={form.localSubsidies}
        placeholder="请输入"
        keyboardType="decimal-pad"
        suffix={
          <Text fontSize={13} color="$gray10">
            元/kWh
          </Text>
        }
        onChangeText={(text) => setField('localSubsidies', text)}
      />
    </FormItem>,
    <FormItem
      key="billServiceCharge"
      label="是否包含银行转账手续费"
      required
      error={formErrors.billServiceCharge}
    >
      <RadioGroupField
        options={YES_NO_OPTIONS}
        value={form.billServiceCharge}
        orientation="horizontal"
        onChange={(value) => setField('billServiceCharge', value)}
      />
    </FormItem>,
    <FormItem
      key="hasAdditionalSubsidies"
      label="是否去除政府性基金及附加费用"
      required
      error={formErrors.hasAdditionalSubsidies}
    >
      <RadioGroupField
        options={YES_NO_OPTIONS}
        value={form.hasAdditionalSubsidies}
        orientation="horizontal"
        onChange={(value) => setField('hasAdditionalSubsidies', value)}
      />
    </FormItem>,
    <FormItem
      key="settlementType"
      label="结算方式"
      required
      error={formErrors.settlementType}
    >
      <AppSelect
        options={SETTLEMENT_TYPE_OPTIONS}
        value={form.settlementType}
        placeholder="请选择"
        allowClear
        onChange={(value) => setField('settlementType', value)}
      />
    </FormItem>,
    <FormItem key="autoConfirm" label="账单推送超时自动确认">
      <RadioGroupField
        options={YES_NO_OPTIONS}
        value={form.hasStipulation7DayConfirmation}
        orientation="horizontal"
        onChange={(value) => setField('hasStipulation7DayConfirmation', value)}
      />
    </FormItem>
  )

  const priceFields = (
    <YStack gap={16}>
      <FormItem label="月份" required error={priceFormErrors.month}>
        <DateField
          mode="month"
          value={priceDraft.month}
          placeholder="请选择月份"
          onChange={(value) => {
            setPriceDraft((prev) => ({ ...prev, month: value }))
            if (value) void loadPriceConfig(value)
          }}
        />
      </FormItem>

      <FormItem label="尖峰电价">
        <RadioGroupField
          options={YES_NO_OPTIONS}
          value={priceDraft.whetherToExecute}
          orientation="horizontal"
          onChange={(value) =>
            setPriceDraft((prev) => ({ ...prev, whetherToExecute: value }))
          }
        />
      </FormItem>

      <FormItem
        label="政府性基金及附加费用"
        required
        error={priceFormErrors.additionalFees}
      >
        <AppInput
          value={priceDraft.additionalFees}
          placeholder="请输入"
          keyboardType="decimal-pad"
          suffix={
            <Text fontSize={13} color="$gray10">
              元/kWh
            </Text>
          }
          onChangeText={(text) =>
            setPriceDraft((prev) => ({ ...prev, additionalFees: text }))
          }
        />
      </FormItem>

      <XStack width="100%" flexWrap="wrap" columnGap={16} rowGap={16}>
        {(
          [
            { key: 'tipConfig', label: '尖值电价' },
            { key: 'peakConfig', label: '峰值电价' },
            { key: 'flatConfig', label: '平值电价' },
            { key: 'valleyConfig', label: '谷值电价' },
          ] as const
        ).map((item) => (
          <YStack key={item.key} width={isPhone ? '100%' : '47.5%'} minW={0}>
            <FormItem label={item.label}>
              <AppInput
                value={priceDraft[item.key]}
                placeholder="请输入"
                keyboardType="decimal-pad"
                suffix={
                  <Text fontSize={13} color="$gray10">
                    元/kWh
                  </Text>
                }
                onChangeText={(text) =>
                  setPriceDraft((prev) => ({ ...prev, [item.key]: text }))
                }
              />
            </FormItem>
          </YStack>
        ))}
      </XStack>

      {priceError ? (
        <Text fontSize={12} color="$red10">
          {priceError}
        </Text>
      ) : null}
    </YStack>
  )

  return (
    <PageShell title="计费设置">
      {/* 源站页面标题就是电站名称（面包屑之外的大标题） */}
      {stationName ? (
        <YStack width="100%">
          <Text fontSize={18} fontWeight="600" color="$color" numberOfLines={2}>
            {stationName}
          </Text>
        </YStack>
      ) : null}

      {notice ? (
        <Alert
          variant={notice.tone}
          title={notice.tone === 'success' ? '操作成功' : '提示'}
          message={notice.text}
        />
      ) : null}

      {loadError ? (
        <Alert variant="error" title="加载失败" message={loadError} />
      ) : null}

      {loading ? (
        <CardBox p={28} items="center">
          <Spinner size="large" color="$gray9" />
        </CardBox>
      ) : !detail ? (
        <CardBox p={24} gap={16} items="flex-end">
          <Text fontSize={14} color="$gray10" width="100%">
            没有可编辑的计费设置。
          </Text>
          <AppButton variant="default" onPress={() => router.back()}>
            返回
          </AppButton>
        </CardBox>
      ) : (
        <>
          <SectionCard title="基本信息">
            <YStack
              width="100%"
              onLayout={(event) =>
                setCardWidth(event.nativeEvent.layout.width)
              }
            >
              <FormRows columns={columns} items={basicItems} />
            </YStack>
          </SectionCard>

          <SectionCard title="详细信息">
            <FormRows columns={columns} items={detailItems} />

            <FormItem label="电费缴付说明">
              <AppTextArea
                value={form.paymentStatement}
                placeholder="请输入"
                numberOfLines={3}
                minH={72}
                onChangeText={(text) => setField('paymentStatement', text)}
              />
            </FormItem>

            <FormItem
              label="结算优惠方式"
              required
              error={formErrors.disCountMethod}
            >
              <RadioGroupField
                options={DISCOUNT_OPTIONS}
                value={form.disCountMethod}
                orientation="horizontal"
                onChange={(value) => setField('disCountMethod', value)}
              />
            </FormItem>

            {form.disCountMethod === 'Age' ? (
              <YStack width="100%" gap={8}>
                <DataTable
                  columns={ageColumns}
                  rows={ageRows}
                  rowKey={(row) => row.id}
                  size="small"
                  fill
                  emptyText="暂无数据"
                />
                <AppButton variant="default" block onPress={addAgeRow}>
                  添加一行数据
                </AppButton>
              </YStack>
            ) : null}

            {form.disCountMethod === 'Absorption' ? (
              <YStack width="100%" gap={8}>
                <DataTable
                  columns={absorptionColumns}
                  rows={absorptionRows}
                  rowKey={(row) => row.id}
                  size="small"
                  fill
                  emptyText="暂无数据"
                />
                <AppButton variant="default" block onPress={addAbsorptionRow}>
                  添加一行数据
                </AppButton>
              </YStack>
            ) : null}

            {/* 源站「注意」：固定在详细信息卡片底部 */}
            <YStack width="100%" gap={4}>
              <Text fontSize={14} fontWeight="600" color="$color">
                注意
              </Text>
              <Text fontSize={12} lineHeight={22} color="$gray10">
                1、对电站进行计费设置是平台进行电量和电费统计的前提，请及时完成相关计费设置；
              </Text>
              <Text fontSize={12} lineHeight={22} color="$gray10">
                2、当电站计费设置修改后，仅会作用于未来下一周期的数据，对历史数据无影响，
              </Text>
              <Text fontSize={12} lineHeight={22} color="$gray10">
                比如当月修改的计费设置，如果当月已经产生了账单，那么当月的账单不受影响，次月开始使用新设置的计费参数，如当月账单需要使用新的计费方式，则需要将账单删除，重新生成即可
              </Text>
            </YStack>
          </SectionCard>

          {/* 底部操作条：提交在前、返回在后（源站同样只有提交） */}
          <XStack width="100%" items="center" justify="flex-end" gap={10}>
            <AppButton
              variant="primary"
              loading={saving}
              disabled={loading}
              onPress={() => void submit()}
            >
              提交
            </AppButton>
            <AppButton variant="default" onPress={() => router.back()}>
              返回
            </AppButton>
          </XStack>
        </>
      )}

      {/* 独立分时电价配置 */}
      <AppModal
        open={priceOpen}
        onClose={() => {
          if (!priceSaving) setPriceOpen(false)
        }}
        title={`${stationName} 电价配置`}
        width={560}
        footer={
          <XStack gap={8} justify="flex-end">
            <AppButton
              variant="default"
              disabled={priceSaving}
              onPress={() => setPriceOpen(false)}
            >
              取消
            </AppButton>
            <AppButton
              variant="primary"
              loading={priceSaving}
              onPress={() => void savePriceConfig()}
            >
              确定
            </AppButton>
          </XStack>
        }
      >
        {priceLoading ? (
          <XStack width="100%" items="center" gap={8}>
            <Spinner size="small" color="$gray9" />
            <Text fontSize={13} color="$gray10">
              正在加载电价配置…
            </Text>
          </XStack>
        ) : null}
        {priceFields}
      </AppModal>
    </PageShell>
  )
}

export default function ChargingSettingEditPage() {
  return (
    <PlatformGate platform="charging" title="营账 · 计费设置">
      <ChargeSettingContent />
    </PlatformGate>
  )
}
