import {
  Children,
  Fragment,
  isValidElement,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { Platform, useWindowDimensions } from 'react-native'
import { useLocalSearchParams, useRouter } from 'expo-router'
import { Spinner, Text, XStack, YStack } from 'tamagui'

import { PageShell } from '@/components/PageShell'
import { CardBox } from '@/components/kit/TableShell'
import { FormItem } from '@/components/kit/FormItem'
import { EmptyState } from '@/components/kit/EmptyState'
import { AppModal } from '@/components/kit/Modal'
import { AppInput } from '@/components/form/Input'
import { AppSelect } from '@/components/form/Select'
import { RadioGroupField } from '@/components/form/Radio'
import { Checkbox } from '@/components/form/Checkbox'
import { AppButton } from '@/components/ui/Button'
import { Alert } from '@/components/ui/Alert'
import { request } from '@/lib/api/client'
import {
  addDevice,
  addDeviceValues,
  getDeviceDetail,
  getDeviceTypes,
  getHardwareModel,
  getPowerstationList,
  updateDevice,
  updateDeviceValues,
  type DeviceDynamicField,
  type DevicePayload,
  type DeviceStationOption,
  type DeviceTypeOption,
  type HardwareModelOption,
} from '@/lib/api/device-edit'

/**
 * 设备新增 / 编辑 —— 对照 aofeine-yz `oam/powerstation/device/edit.vue`：
 * `Page(title)` + 「基本信息」卡（设备类型 / 设备名称 / 所属电站 / 设备SN号 / 设备型号 /
 * 所属区域 + 按类型追加的字段 + 通讯/使用/告警状态）+「参数信息」卡（型号动态字段）
 * + 底部取消/保存。接口、校验与保存逻辑保持原实现（`@/lib/api/device-edit`）。
 */

const GAUGE_TYPE = 'GaugeTable'
const INVERTER_TYPE = 'Inverter'

type Option = {
  label: string
  value: string
}

/** 源站 `enum.gaugetablecategory` */
const GAUGE_CATEGORY_OPTIONS: Option[] = [
  { label: '发电电表', value: 'GenerateElectricity' },
  { label: '上网电表', value: 'OnGrid' },
]

/** 源站 `enum.acquisitionfrequency` */
const ACQUISITION_FREQUENCY_OPTIONS: Option[] = [
  { label: '实时采集', value: 'RealTime' },
  { label: '按天采集', value: 'Day' },
]

/** 源站 `enum.photovoltaicdevicetype` */
const PHASE_OPTIONS: Option[] = [
  { label: '三相', value: 'ThreePhase' },
  { label: '单相', value: 'SinglePhase' },
]

/** 源站 `enum.generateelectricitytype` */
const GENERATION_TYPE_OPTIONS: Option[] = [
  { label: '光伏', value: 'Photovoltaic' },
  { label: '风电', value: 'Windpower' },
]

/** 源站 `enum.is` */
const BOOLEAN_OPTIONS: Option[] = [
  { label: '是', value: 'true' },
  { label: '否', value: 'false' },
]

/** 源站 `enum.usagestatus` */
const USAGE_OPTIONS: Option[] = [
  { label: '使用中', value: 'InUse' },
  { label: '已弃用', value: 'Discard' },
]

/** 源站 `enum.alarmstate` */
const ALARM_OPTIONS: Option[] = [
  { label: '在线', value: 'Normal' },
  { label: '离线', value: 'Offline' },
  { label: '告警', value: 'Alarm' },
]

type BasicForm = {
  acquisitionfrequency: string
  alarmstate: string
  area: string
  dynamictype: string
  gaugetablecategory: string
  generateelectricitytype: string
  iscommunication: string
  isdirectcurrent: string
  modeluuid: string
  name: string
  photovoltaicdevicetype: string
  powerstationuuids: string[]
  sn: string
  usagestatus: string
}

/** 与源站 `defaultBasicValues` 保持一致，仅用于新增时的初始值 */
const DEFAULT_BASIC: BasicForm = {
  acquisitionfrequency: 'Day',
  alarmstate: 'Normal',
  area: '',
  dynamictype: '',
  gaugetablecategory: 'GenerateElectricity',
  generateelectricitytype: '',
  iscommunication: 'true',
  isdirectcurrent: 'true',
  modeluuid: '',
  name: '',
  photovoltaicdevicetype: '',
  powerstationuuids: [],
  sn: '',
  usagestatus: 'InUse',
}

/* 源站「生成SN号」使用 `/aofei-online-monitor/app/power_device/getDeviceByIot` */
function getDeviceByIot(id: string) {
  return request<null | Record<string, unknown>>(
    `/api/aofei-online-monitor/app/power_device/getDeviceByIot/${encodeURIComponent(id)}`
  )
}

function toText(value: unknown): string {
  if (value === null || value === undefined) return ''
  return String(value)
}

function normalizeStationIds(value: string[] | string | null | undefined): string[] {
  if (Array.isArray(value)) {
    return value.map((item) => String(item ?? '').trim()).filter((item) => item !== '')
  }
  if (typeof value === 'string') {
    return value
      .split(',')
      .map((item) => item.trim())
      .filter((item) => item !== '')
  }
  return []
}

function errorText(error: unknown) {
  return error instanceof Error ? error.message : '请求失败，请稍后重试'
}

/**
 * 表单栅格（§3）：1 列（<768）、2 列（≥768）、3 列（≥1280），
 * 间距用单元格 padding 实现（gap-x 24 / gap-y 20），避免百分宽 + gap 溢出。
 */
function flattenChildren(children: ReactNode): ReactNode[] {
  const out: ReactNode[] = []
  Children.forEach(children, (child) => {
    if (child === null || child === undefined || typeof child === 'boolean') return
    // `Children.forEach` 展开数组但不展开 Fragment，这里手动展开一次
    if (isValidElement(child) && child.type === Fragment) {
      out.push(...flattenChildren((child.props as { children?: ReactNode }).children))
      return
    }
    out.push(child)
  })
  return out
}

function FormGrid({ children }: { children: ReactNode }) {
  const { width } = useWindowDimensions()
  const columns = width >= 1280 ? 3 : width >= 768 ? 2 : 1
  const items = flattenChildren(children)

  return (
    <XStack width="100%" flexWrap="wrap" mx={-12} my={-10}>
      {items.map((child, index) => (
        <YStack key={index} width={`${100 / columns}%`} px={12} py={10}>
          {child}
        </YStack>
      ))}
    </XStack>
  )
}

/** 所属电站多选（AntD `Select mode="tags"` 的 kit 替代：弹窗 + Checkbox 列表） */
function StationPickerModal({
  onClose,
  onConfirm,
  open,
  options,
  selected,
}: {
  onClose: () => void
  onConfirm: (uuids: string[]) => void
  open: boolean
  options: DeviceStationOption[]
  selected: string[]
}) {
  const [query, setQuery] = useState('')
  const [draft, setDraft] = useState<string[]>(selected)

  useEffect(() => {
    if (open) {
      setDraft(selected)
      setQuery('')
    }
  }, [open, selected])

  const keyword = query.trim().toLowerCase()
  const filtered = keyword
    ? options.filter((option) => {
        const name = option.name.toLowerCase()
        const province = (option.province ?? '').toLowerCase()
        return name.includes(keyword) || province.includes(keyword)
      })
    : options

  const toggle = (uuid: string) =>
    setDraft((prev) =>
      prev.includes(uuid) ? prev.filter((item) => item !== uuid) : [...prev, uuid]
    )

  return (
    <AppModal
      open={open}
      onClose={onClose}
      title="选择所属电站"
      width={520}
      footer={
        <>
          <AppButton variant="default" onPress={onClose}>
            取消
          </AppButton>
          <AppButton variant="primary" onPress={() => onConfirm(draft)}>
            确定
          </AppButton>
        </>
      }
    >
      <AppInput
        value={query}
        onChangeText={setQuery}
        placeholder="搜索电站名称或省份"
        allowClear
      />
      <YStack gap={10} maxH={360} overflow="scroll" width="100%">
        {filtered.length === 0 ? (
          <EmptyState text="没有匹配的电站" compact />
        ) : (
          filtered.map((option) => (
            <Checkbox
              key={option.uuid}
              label={option.province ? `${option.name}（${option.province}）` : option.name}
              checked={draft.includes(option.uuid)}
              onChange={() => toggle(option.uuid)}
            />
          ))
        )}
      </YStack>
    </AppModal>
  )
}

export default function DeviceEditPage() {
  const router = useRouter()
  const params = useLocalSearchParams<{ id?: string }>()
  const routeId = typeof params.id === 'string' && params.id.length > 0 ? params.id : '0'
  const editing = routeId !== '0'

  const [basic, setBasic] = useState<BasicForm>(DEFAULT_BASIC)
  const [deviceTypes, setDeviceTypes] = useState<DeviceTypeOption[]>([])
  const [stations, setStations] = useState<DeviceStationOption[]>([])
  const [modelOptions, setModelOptions] = useState<HardwareModelOption[]>([])
  const [dynamicFields, setDynamicFields] = useState<DeviceDynamicField[]>([])
  const [paramValues, setParamValues] = useState<Record<string, string>>({})
  const [existingValues, setExistingValues] = useState<Record<string, { id: string }>>({})
  const [stationName, setStationName] = useState('')
  const [loading, setLoading] = useState(true)
  const [hardwareLoading, setHardwareLoading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [typesError, setTypesError] = useState<null | string>(null)
  const [stationsError, setStationsError] = useState<null | string>(null)
  const [detailError, setDetailError] = useState<null | string>(null)
  const [hardwareError, setHardwareError] = useState<null | string>(null)
  const [error, setError] = useState<null | string>(null)
  const [notice, setNotice] = useState<null | string>(null)
  const [reloadToken, setReloadToken] = useState(0)
  const [stationPickerOpen, setStationPickerOpen] = useState(false)
  const hardwareSeq = useRef(0)

  const loadHardware = useCallback(async (type: string) => {
    const seq = hardwareSeq.current + 1
    hardwareSeq.current = seq
    setHardwareLoading(true)
    setHardwareError(null)
    try {
      const result = await getHardwareModel(type)
      if (seq !== hardwareSeq.current) return
      setModelOptions(Array.isArray(result?.hardwareModelVO) ? result.hardwareModelVO : [])
      setDynamicFields(Array.isArray(result?.dynamicFieldVO) ? result.dynamicFieldVO : [])
    } catch (err) {
      if (seq !== hardwareSeq.current) return
      setModelOptions([])
      setDynamicFields([])
      setHardwareError(`加载设备型号与扩展参数失败：${errorText(err)}`)
    } finally {
      if (seq === hardwareSeq.current) setHardwareLoading(false)
    }
  }, [])

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      setLoading(true)
      setTypesError(null)
      setStationsError(null)
      setDetailError(null)
      setError(null)
      setNotice(null)
      try {
        const [typesResult, stationsResult] = await Promise.allSettled([
          getDeviceTypes(),
          getPowerstationList(),
        ])
        if (cancelled) return

        let types: DeviceTypeOption[] = []
        if (typesResult.status === 'fulfilled') {
          types = Array.isArray(typesResult.value) ? typesResult.value : []
          setDeviceTypes(types)
          if (types.length === 0) setTypesError('设备类型列表为空，暂时无法新增设备。')
        } else {
          setTypesError(`设备类型加载失败：${errorText(typesResult.reason)}`)
        }

        if (stationsResult.status === 'fulfilled') {
          const list = Array.isArray(stationsResult.value) ? stationsResult.value : []
          setStations(list)
          if (list.length === 0) setStationsError('电站列表为空，暂时无法选择所属电站。')
        } else {
          setStations([])
          setStationsError(`电站列表加载失败：${errorText(stationsResult.reason)}`)
        }

        if (editing) {
          try {
            const detail = await getDeviceDetail(routeId)
            if (cancelled) return
            const device = detail?.photovoltaicDeviceVO
            if (!device) {
              setDetailError('未找到该设备，无法编辑。')
              return
            }
            setBasic({
              acquisitionfrequency: toText(device.acquisitionfrequency),
              alarmstate: toText(device.alarmstate),
              area: toText(device.area),
              dynamictype: toText(device.dynamictype),
              gaugetablecategory: toText(device.gaugetablecategory),
              generateelectricitytype: toText(device.generateelectricitytype),
              iscommunication: toText(device.iscommunication),
              isdirectcurrent: toText(device.isdirectcurrent),
              modeluuid: toText(device.modeluuid),
              name: toText(device.name),
              photovoltaicdevicetype: toText(device.photovoltaicdevicetype),
              powerstationuuids: normalizeStationIds(device.powerstationuuid),
              sn: toText(device.sn),
              usagestatus: toText(device.usagestatus),
            })
            setStationName(toText(device.powerStationName))

            const savedIds: Record<string, { id: string }> = {}
            const savedParams: Record<string, string> = {}
            for (const item of detail?.dynamicValueVOs ?? []) {
              savedIds[item.fieldId] = { id: item.id }
              savedParams[item.fieldId] = item.changevalue ?? item.value ?? ''
            }
            setExistingValues(savedIds)
            setParamValues(savedParams)

            const type = toText(device.dynamictype)
            if (!type) {
              setDetailError('设备详情缺少设备类型，无法加载型号与扩展参数。')
              return
            }
            await loadHardware(type)
          } catch (err) {
            if (!cancelled) setDetailError(`加载设备详情失败：${errorText(err)}`)
            return
          }
        } else {
          const firstType = types[0]?.name ?? ''
          setBasic({ ...DEFAULT_BASIC, dynamictype: firstType })
          if (!firstType) {
            setDetailError('未获取到设备类型，无法新增设备。')
            return
          }
          await loadHardware(firstType)
        }
      } finally {
        if (!cancelled) setLoading(false)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [editing, loadHardware, reloadToken, routeId])

  const updateBasic = (patch: Partial<BasicForm>) =>
    setBasic((prev) => ({ ...prev, ...patch }))

  const updateParam = (fieldId: string, value: string) =>
    setParamValues((prev) => ({ ...prev, [fieldId]: value }))

  const textboxFields = useMemo(
    () => dynamicFields.filter((field) => field.type === 'Textbox'),
    [dynamicFields]
  )

  const isGauge = basic.dynamictype === GAUGE_TYPE
  const isInverter = basic.dynamictype === INVERTER_TYPE

  const typeOptions = useMemo(
    () => deviceTypes.map((item) => ({ label: item.title, value: item.name })),
    [deviceTypes]
  )

  const hardwareModelOptions = useMemo(
    () => modelOptions.map((item) => ({ label: item.modelname, value: item.uuid })),
    [modelOptions]
  )

  const selectedStationNames = useMemo(
    () =>
      stations
        .filter((station) => basic.powerstationuuids.includes(station.uuid))
        .map((station) => station.name),
    [basic.powerstationuuids, stations]
  )

  /** 源站 `pageTitle`：编辑时优先展示设备名称，新增为「新建设备」 */
  const pageTitle = editing ? basic.name || '基本信息' : '新建设备'

  const handleTypeChange = (type: string) => {
    if (editing || type === basic.dynamictype) return
    setBasic({ ...DEFAULT_BASIC, dynamictype: type })
    setModelOptions([])
    setDynamicFields([])
    setParamValues({})
    setExistingValues({})
    setHardwareError(null)
    setError(null)
    setNotice(null)
    void loadHardware(type)
  }

  /** 源站「生成SN号」：按设备类型 + 时间戳生成，已存在则提示 */
  const handleGetSn = async () => {
    const type = basic.dynamictype
    if (!type) return
    const meterNumber = `${type}${Date.now()}`
    try {
      const res = await getDeviceByIot(meterNumber)
      if (res && Object.keys(res).length > 0) {
        setError('该设备已存在')
        setNotice(null)
        return
      }
    } catch {
      // 查询异常时按不存在处理
    }
    updateBasic({ sn: meterNumber })
    setError(null)
    setNotice('获取SN号成功')
  }

  const save = useCallback(async () => {
    if (saving || hardwareLoading) return
    const missing: string[] = []
    if (!basic.dynamictype) missing.push('设备类型')
    if (!basic.name.trim()) missing.push('设备名称')
    if (!basic.sn.trim()) missing.push('设备 SN')
    if (!basic.modeluuid) missing.push('设备型号')
    if (isGauge) {
      if (!basic.gaugetablecategory) missing.push('计量表类别')
      if (!basic.acquisitionfrequency) missing.push('采集频率')
    }
    for (const field of textboxFields) {
      if (field.validationtype === 'Required' && !(paramValues[field.fieldId] ?? '').trim()) {
        missing.push(field.title)
      }
    }
    if (missing.length > 0) {
      setError(`请填写：${missing.join('、')}`)
      setNotice(null)
      return
    }

    setSaving(true)
    setError(null)
    setNotice(null)
    try {
      const payload: DevicePayload = {
        acquisitionfrequency: basic.acquisitionfrequency || undefined,
        alarmstate: basic.alarmstate || undefined,
        area: basic.area.trim() || undefined,
        dynamictype: basic.dynamictype,
        gaugetablecategory: isGauge ? basic.gaugetablecategory || undefined : undefined,
        generateelectricitytype: isInverter
          ? basic.generateelectricitytype || undefined
          : undefined,
        iscommunication: basic.iscommunication || undefined,
        isdirectcurrent: isInverter ? basic.isdirectcurrent || undefined : undefined,
        isVirtually: false,
        modeluuid: basic.modeluuid,
        name: basic.name.trim(),
        photovoltaicdevicetype: isInverter
          ? basic.photovoltaicdevicetype || undefined
          : undefined,
        powerstationuuid:
          basic.powerstationuuids.length > 0 ? basic.powerstationuuids : undefined,
        sn: basic.sn.trim(),
        usagestatus: basic.usagestatus || undefined,
      }
      if (editing) payload.id = routeId

      const result = editing ? await updateDevice(payload) : await addDevice(payload)
      if (result.code !== 200) {
        setError(result.msg || '保存失败')
        return
      }

      const objectId = editing
        ? routeId
        : result.data === null || result.data === undefined
          ? ''
          : String(result.data)
      if (textboxFields.length > 0 && objectId) {
        const values = textboxFields.map((field) => ({
          dynamicobjectid: objectId,
          fieldId: field.fieldId,
          id: existingValues[field.fieldId]?.id ?? '0',
          value: paramValues[field.fieldId] ?? '',
        }))
        const valueResult = editing
          ? await updateDeviceValues(values)
          : await addDeviceValues(values)
        if (valueResult.code !== 200) {
          setError(valueResult.msg || '设备参数保存失败')
          return
        }
      } else if (textboxFields.length > 0 && !objectId) {
        setError('设备已保存，但未获取到设备 ID，扩展参数未写入，请在设备列表中重新编辑。')
        return
      }

      setNotice('保存成功！')
      if (editing) {
        if (Platform.OS === 'web') router.push('/oam/device' as any)
        else router.back()
        return
      }
      setBasic((prev) => ({ ...DEFAULT_BASIC, dynamictype: prev.dynamictype }))
      setParamValues({})
      setExistingValues({})
      setStationName('')
    } catch (err) {
      setError(errorText(err))
    } finally {
      setSaving(false)
    }
  }, [
    basic,
    editing,
    existingValues,
    hardwareLoading,
    isGauge,
    isInverter,
    paramValues,
    routeId,
    router,
    saving,
    textboxFields,
  ])

  const backToList = () => {
    if (Platform.OS === 'web') router.push('/oam/device' as any)
    else router.back()
  }

  const typeHint =
    hardwareLoading
      ? '正在加载型号…'
      : modelOptions.length === 0
        ? (hardwareError ?? '该设备类型暂无可选型号')
        : undefined

  const stationLabel =
    selectedStationNames.length > 0
      ? selectedStationNames.join('、')
      : editing && stationName
        ? stationName
        : ''

  return (
    <PageShell title={pageTitle}>
      {typesError ? <Alert variant="warning" title="设备类型" message={typesError} /> : null}
      {stationsError ? <Alert variant="warning" title="电站列表" message={stationsError} /> : null}
      {error ? <Alert variant="error" title="操作失败" message={error} /> : null}
      {notice ? <Alert variant="success" title="提示" message={notice} /> : null}

      {loading ? (
        <XStack width="100%" justify="center" py={60}>
          <Spinner size="large" color="$gray9" />
        </XStack>
      ) : detailError ? (
        <CardBox p={24} gap={14} items="center">
          <Text fontSize={14} color="$red10">
            {detailError}
          </Text>
          <XStack gap={8}>
            <AppButton variant="default" onPress={backToList}>
              返回列表
            </AppButton>
            <AppButton variant="primary" onPress={() => setReloadToken((token) => token + 1)}>
              重新加载
            </AppButton>
          </XStack>
        </CardBox>
      ) : (
        <>
          {/* 基本信息 */}
          <CardBox p={24} gap={16}>
            <Text fontSize={16} fontWeight="600" color="$color">
              基本信息
            </Text>
            <FormGrid>
              <FormItem label="设备类型" required horizontal>
                <AppSelect
                  options={typeOptions}
                  value={basic.dynamictype}
                  placeholder="请选择"
                  disabled={editing}
                  onChange={handleTypeChange}
                />
              </FormItem>

              <FormItem label="设备名称" required horizontal>
                <AppInput
                  value={basic.name}
                  onChangeText={(value) => updateBasic({ name: value.slice(0, 20) })}
                  placeholder="请输入"
                  maxLength={20}
                />
              </FormItem>

              <FormItem label="所属电站" horizontal>
                <XStack
                  height={32}
                  minH={32}
                  width="100%"
                  items="center"
                  gap={8}
                  px={11}
                  rounded={6}
                  borderWidth={1}
                  borderColor="$borderColor"
                  bg="$backgroundStrong"
                  cursor="pointer"
                  onPress={() => setStationPickerOpen(true)}
                  hoverStyle={{ borderColor: '$borderColorHover' }}
                >
                  <Text
                    flex={1}
                    minW={0}
                    fontSize={14}
                    color={stationLabel ? '$color' : '$gray9'}
                    numberOfLines={1}
                  >
                    {stationLabel || '所属电站'}
                  </Text>
                  <Text fontSize={10} color="$gray10">
                    ▾
                  </Text>
                </XStack>
              </FormItem>

              <FormItem label="设备SN号" required horizontal>
                <AppInput
                  value={basic.sn}
                  onChangeText={(value) => updateBasic({ sn: value })}
                  placeholder="请输入"
                  disabled={editing}
                  suffix={
                    editing ? undefined : (
                      <AppButton size="xs" variant="link" onPress={() => void handleGetSn()}>
                        生成SN号
                      </AppButton>
                    )
                  }
                />
              </FormItem>

              <FormItem label="设备型号" required horizontal hint={typeHint}>
                <AppSelect
                  options={hardwareModelOptions}
                  value={basic.modeluuid}
                  placeholder="请选择"
                  disabled={hardwareLoading || hardwareModelOptions.length === 0}
                  onChange={(value) => updateBasic({ modeluuid: value })}
                />
              </FormItem>

              <FormItem label="所属区域" horizontal>
                <AppInput
                  value={basic.area}
                  onChangeText={(value) => updateBasic({ area: value })}
                  placeholder="请输入"
                />
              </FormItem>

              {isGauge ? (
                <>
                  <FormItem label="计量表类型" required horizontal>
                    <AppSelect
                      options={GAUGE_CATEGORY_OPTIONS}
                      value={basic.gaugetablecategory}
                      placeholder="请选择"
                      onChange={(value) => updateBasic({ gaugetablecategory: value })}
                    />
                  </FormItem>
                  <FormItem label="数据采集频率" required horizontal>
                    <AppSelect
                      options={ACQUISITION_FREQUENCY_OPTIONS}
                      value={basic.acquisitionfrequency}
                      placeholder="请选择"
                      onChange={(value) => updateBasic({ acquisitionfrequency: value })}
                    />
                  </FormItem>
                </>
              ) : null}

              {isInverter ? (
                <>
                  <FormItem label="类型" horizontal>
                    <AppSelect
                      options={PHASE_OPTIONS}
                      value={basic.photovoltaicdevicetype}
                      placeholder="请选择"
                      onChange={(value) => updateBasic({ photovoltaicdevicetype: value })}
                    />
                  </FormItem>
                  <FormItem label="发电类型" horizontal>
                    <AppSelect
                      options={GENERATION_TYPE_OPTIONS}
                      value={basic.generateelectricitytype}
                      placeholder="请选择"
                      onChange={(value) => updateBasic({ generateelectricitytype: value })}
                    />
                  </FormItem>
                  <FormItem label="设备是否直流" horizontal>
                    <RadioGroupField
                      value={basic.isdirectcurrent}
                      onChange={(value) => updateBasic({ isdirectcurrent: value })}
                      orientation="horizontal"
                      options={BOOLEAN_OPTIONS}
                    />
                  </FormItem>
                </>
              ) : null}

              <FormItem label="设备是否通讯" horizontal>
                <RadioGroupField
                  value={basic.iscommunication}
                  onChange={(value) => updateBasic({ iscommunication: value })}
                  orientation="horizontal"
                  options={BOOLEAN_OPTIONS}
                />
              </FormItem>

              <FormItem label="使用状态" horizontal>
                <RadioGroupField
                  value={basic.usagestatus}
                  onChange={(value) => updateBasic({ usagestatus: value })}
                  orientation="horizontal"
                  options={USAGE_OPTIONS}
                />
              </FormItem>

              <FormItem label="状态" horizontal>
                <RadioGroupField
                  value={basic.alarmstate}
                  onChange={(value) => updateBasic({ alarmstate: value })}
                  orientation="horizontal"
                  options={ALARM_OPTIONS}
                />
              </FormItem>
            </FormGrid>
          </CardBox>

          {/* 参数信息 */}
          <CardBox p={24} gap={16}>
            <Text fontSize={16} fontWeight="600" color="$color">
              参数信息
            </Text>
            {hardwareLoading ? (
              <Spinner size="small" color="$gray9" />
            ) : textboxFields.length === 0 ? (
              <EmptyState text="该设备类型未配置扩展参数" compact />
            ) : (
              <FormGrid>
                {textboxFields.map((field) => (
                  <FormItem
                    key={field.fieldId}
                    label={field.title}
                    required={field.validationtype === 'Required'}
                    horizontal
                  >
                    <AppInput
                      value={paramValues[field.fieldId] ?? ''}
                      onChangeText={(value) => updateParam(field.fieldId, value)}
                      placeholder="请输入"
                    />
                  </FormItem>
                ))}
              </FormGrid>
            )}
          </CardBox>

          {/* 底部操作条 */}
          <XStack width="100%" justify="flex-end" gap={8}>
            <AppButton variant="default" onPress={backToList}>
              取消
            </AppButton>
            <AppButton
              variant="primary"
              loading={saving}
              disabled={loading || hardwareLoading || Boolean(detailError)}
              onPress={() => void save()}
            >
              保存
            </AppButton>
          </XStack>
        </>
      )}

      <StationPickerModal
        open={stationPickerOpen}
        options={stations}
        selected={basic.powerstationuuids}
        onClose={() => setStationPickerOpen(false)}
        onConfirm={(uuids) => {
          updateBasic({ powerstationuuids: uuids })
          setStationPickerOpen(false)
        }}
      />
    </PageShell>
  )
}
