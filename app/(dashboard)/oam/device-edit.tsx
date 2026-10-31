import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useLocalSearchParams, useRouter } from 'expo-router'
import { Modal, Platform, Pressable, ScrollView } from 'react-native'
import { Text, XStack, YStack } from 'tamagui'

import { PageBreadcrumb } from '@/components/PageBreadcrumb'
import { AppInput } from '@/components/form/Input'
import { AppButton } from '@/components/ui/Button'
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

const GAUGE_TYPE = 'GaugeTable'
const INVERTER_TYPE = 'Inverter'

type Option = {
  label: string
  value: string
}

const GAUGE_CATEGORY_OPTIONS: Option[] = [
  { label: '发电表', value: 'GenerateElectricity' },
  { label: '上网表', value: 'OnGrid' },
]

const ACQUISITION_FREQUENCY_OPTIONS: Option[] = [
  { label: '实时', value: 'RealTime' },
  { label: '按日', value: 'Day' },
]

const PHASE_OPTIONS: Option[] = [
  { label: '三相', value: 'ThreePhase' },
  { label: '单相', value: 'SinglePhase' },
]

const GENERATION_TYPE_OPTIONS: Option[] = [
  { label: '光伏', value: 'Photovoltaic' },
  { label: '风电', value: 'Windpower' },
]

const BOOLEAN_OPTIONS: Option[] = [
  { label: '是', value: 'true' },
  { label: '否', value: 'false' },
]

const USAGE_OPTIONS: Option[] = [
  { label: '使用中', value: 'InUse' },
  { label: '已废弃', value: 'Discard' },
]

const ALARM_OPTIONS: Option[] = [
  { label: '正常', value: 'Normal' },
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

function Chip({
  active,
  disabled,
  label,
  onPress,
}: {
  active: boolean
  disabled?: boolean
  label: string
  onPress: () => void
}) {
  return (
    <Pressable onPress={disabled ? undefined : onPress} disabled={disabled}>
      <YStack
        px={12}
        py={8}
        rounded={8}
        borderWidth={1}
        borderColor={(active ? '$blue9' : '$borderColor') as any}
        bg={(active ? '$blue3' : '$background') as any}
        opacity={disabled ? 0.7 : 1}
      >
        <Text fontSize={12} color="$color">
          {label}
        </Text>
      </YStack>
    </Pressable>
  )
}

function Field({
  children,
  label,
  required,
}: {
  children: ReactNode
  label: string
  required?: boolean
}) {
  return (
    <YStack gap={5} flex={1} minW={220}>
      <Text fontSize={12} color="$gray10">
        {label}
        {required ? <Text color="$red10"> *</Text> : null}
      </Text>
      {children}
    </YStack>
  )
}

function OptionRow({
  onChange,
  options,
  value,
}: {
  onChange: (value: string) => void
  options: Option[]
  value: string
}) {
  return (
    <XStack gap={8} flexWrap="wrap">
      {options.map((option) => (
        <Chip
          key={option.value}
          active={value === option.value}
          label={option.label}
          onPress={() => onChange(option.value)}
        />
      ))}
    </XStack>
  )
}

function Banner({
  message,
  tone,
}: {
  message: string
  tone: 'error' | 'notice' | 'warning'
}) {
  const palette =
    tone === 'error'
      ? { bg: '$red2', border: '$red7', color: '$red10' }
      : tone === 'notice'
        ? { bg: '$green2', border: '$green7', color: '$green10' }
        : { bg: '$orange2', border: '$orange7', color: '$orange10' }
  return (
    <YStack
      rounded={10}
      borderWidth={1}
      borderColor={palette.border as any}
      bg={palette.bg as any}
      px={14}
      py={10}
    >
      <Text fontSize={13} color={palette.color as any}>
        {message}
      </Text>
    </YStack>
  )
}

function StationPicker({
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
    <Modal animationType="fade" onRequestClose={onClose} transparent visible={open}>
      <YStack flex={1} bg={'rgba(0, 0, 0, 0.45)' as any} items="center" justify="center" p={16}>
        <YStack
          width="100%"
          maxW={520}
          maxH={'90%' as any}
          rounded={14}
          borderWidth={1}
          borderColor="$borderColor"
          bg="$backgroundStrong"
          overflow="hidden"
        >
          <XStack
            px={18}
            py={14}
            justify="space-between"
            items="center"
            borderBottomWidth={1}
            borderColor="$borderColor"
          >
            <Text fontSize={16} fontWeight="700" color="$color">
              选择所属电站
            </Text>
            <Pressable hitSlop={8} onPress={onClose}>
              <Text fontSize={20} color="$gray10">
                ×
              </Text>
            </Pressable>
          </XStack>

          <YStack p={14} gap={10}>
            <AppInput value={query} onChangeText={setQuery} placeholder="搜索电站名称或省份" />
            <ScrollView style={{ maxHeight: 360 }}>
              <YStack gap={6}>
                {filtered.length === 0 ? (
                  <Text fontSize={13} color="$gray10" py={12}>
                    没有匹配的电站
                  </Text>
                ) : (
                  filtered.map((option) => {
                    const active = draft.includes(option.uuid)
                    return (
                      <Pressable key={option.uuid} onPress={() => toggle(option.uuid)}>
                        <XStack
                          items="center"
                          gap={10}
                          px={10}
                          py={10}
                          rounded={8}
                          bg={(active ? '$blue2' : 'transparent') as any}
                          hoverStyle={{ bg: '$backgroundHover' }}
                        >
                          <YStack
                            width={18}
                            height={18}
                            rounded={4}
                            borderWidth={1}
                            borderColor={(active ? '$blue9' : '$borderColor') as any}
                            bg={(active ? '$blue9' : 'transparent') as any}
                            items="center"
                            justify="center"
                          >
                            {active ? (
                              <Text fontSize={11} color="#fff">
                                ✓
                              </Text>
                            ) : null}
                          </YStack>
                          <YStack flex={1} minW={0}>
                            <Text fontSize={13} color="$color" numberOfLines={1}>
                              {option.name}
                            </Text>
                            {option.province ? (
                              <Text fontSize={11} color="$gray10" numberOfLines={1}>
                                {option.province}
                              </Text>
                            ) : null}
                          </YStack>
                        </XStack>
                      </Pressable>
                    )
                  })
                )}
              </YStack>
            </ScrollView>
          </YStack>

          <XStack
            px={18}
            py={12}
            justify="space-between"
            items="center"
            gap={8}
            borderTopWidth={1}
            borderColor="$borderColor"
          >
            <Text fontSize={12} color="$gray10">
              已选 {draft.length} 座
            </Text>
            <XStack gap={8}>
              <AppButton size="sm" variant="outline" onPress={onClose}>
                取消
              </AppButton>
              <AppButton size="sm" onPress={() => onConfirm(draft)}>
                确定
              </AppButton>
            </XStack>
          </XStack>
        </YStack>
      </YStack>
    </Modal>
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

  const typeTitle = useMemo(
    () => deviceTypes.find((item) => item.name === basic.dynamictype)?.title ?? basic.dynamictype,
    [basic.dynamictype, deviceTypes]
  )

  const selectedStations = useMemo(
    () => stations.filter((station) => basic.powerstationuuids.includes(station.uuid)),
    [basic.powerstationuuids, stations]
  )

  const pageTitle = editing ? '编辑设备' : '新增设备'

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

  const toggleStation = (uuid: string) => {
    setBasic((prev) => ({
      ...prev,
      powerstationuuids: prev.powerstationuuids.includes(uuid)
        ? prev.powerstationuuids.filter((item) => item !== uuid)
        : [...prev.powerstationuuids, uuid],
    }))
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

      setNotice(editing ? '保存成功，正在返回设备列表…' : '保存成功，可继续新增设备。')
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

  return (
    <YStack gap={20} width="100%">
      <PageBreadcrumb pageTitle={pageTitle}  hideTitle />

      <XStack justify="space-between" items="flex-end" gap={12} flexWrap="wrap">
        <YStack gap={4}>
          <Text fontSize={24} fontWeight="700" color="$color" letterSpacing={-0.4}>
            {pageTitle}
          </Text>
          <Text fontSize={13} color="$gray10">
            {editing
              ? `${basic.name || '设备'} · ${basic.sn || '暂无 SN'}`
              : '填写设备基础信息与扩展参数，保存后回到设备列表'}
          </Text>
        </YStack>
        <XStack gap={8}>
          <AppButton size="sm" variant="outline" onPress={() => router.back()}>
            返回
          </AppButton>
          <AppButton
            size="sm"
            disabled={saving || loading || hardwareLoading || Boolean(detailError)}
            onPress={() => void save()}
          >
            {saving ? '保存中…' : '保存'}
          </AppButton>
        </XStack>
      </XStack>

      {typesError ? <Banner message={typesError} tone="warning" /> : null}
      {stationsError ? <Banner message={stationsError} tone="warning" /> : null}
      {error ? <Banner message={error} tone="error" /> : null}
      {notice ? <Banner message={notice} tone="notice" /> : null}

      {loading ? (
        <Text fontSize={13} color="$gray10">
          加载中…
        </Text>
      ) : detailError ? (
        <YStack
          rounded={14}
          borderWidth={1}
          borderColor="$borderColor"
          bg="$backgroundStrong"
          p={28}
          gap={14}
          items="center"
        >
          <Text fontSize={14} color="$red10">
            {detailError}
          </Text>
          <XStack gap={8}>
            <AppButton size="sm" variant="outline" onPress={backToList}>
              返回列表
            </AppButton>
            <AppButton size="sm" onPress={() => setReloadToken((token) => token + 1)}>
              重新加载
            </AppButton>
          </XStack>
        </YStack>
      ) : (
        <>
          <YStack
            rounded={14}
            borderWidth={1}
            borderColor="$borderColor"
            bg="$backgroundStrong"
            p={18}
            gap={16}
          >
            <Text fontSize={16} fontWeight="600" color="$color">
              基础信息
            </Text>

            <YStack gap={6}>
              <Text fontSize={12} color="$gray10">
                设备类型
                <Text color="$red10"> *</Text>
              </Text>
              {deviceTypes.length === 0 ? (
                <Text fontSize={12} color="$gray10">
                  暂无可选设备类型
                </Text>
              ) : (
                <XStack gap={8} flexWrap="wrap">
                  {deviceTypes.map((item) => (
                    <Chip
                      key={item.name}
                      active={basic.dynamictype === item.name}
                      disabled={editing}
                      label={item.title}
                      onPress={() => handleTypeChange(item.name)}
                    />
                  ))}
                </XStack>
              )}
              {editing ? (
                <Text fontSize={11} color="$gray10">
                  编辑时不可修改设备类型
                </Text>
              ) : null}
            </YStack>

            <XStack flexWrap="wrap" gap={14}>
              <Field label="设备名称" required>
                <AppInput
                  value={basic.name}
                  onChangeText={(value) => updateBasic({ name: value.slice(0, 20) })}
                  placeholder="最多 20 个字符"
                />
              </Field>
              <Field label="设备 SN" required>
                <AppInput
                  value={basic.sn}
                  onChangeText={(value) => updateBasic({ sn: value })}
                  placeholder="请输入设备 SN"
                  disabled={editing}
                />
              </Field>
              <Field label="区域">
                <AppInput
                  value={basic.area}
                  onChangeText={(value) => updateBasic({ area: value })}
                  placeholder="区域（选填）"
                />
              </Field>
            </XStack>

            <YStack gap={6}>
              <Text fontSize={12} color="$gray10">
                所属电站
              </Text>
              <XStack gap={8} flexWrap="wrap" items="center">
                {selectedStations.map((station) => (
                  <XStack
                    key={station.uuid}
                    gap={6}
                    items="center"
                    px={10}
                    py={7}
                    rounded={8}
                    borderWidth={1}
                    borderColor="$borderColor"
                    bg="$background"
                  >
                    <Text fontSize={12} color="$color">
                      {station.name}
                    </Text>
                    {editing ? null : (
                      <Pressable hitSlop={6} onPress={() => toggleStation(station.uuid)}>
                        <Text fontSize={14} color="$gray10">
                          ×
                        </Text>
                      </Pressable>
                    )}
                  </XStack>
                ))}
                {selectedStations.length === 0 && stationName ? (
                  <XStack
                    gap={6}
                    items="center"
                    px={10}
                    py={7}
                    rounded={8}
                    borderWidth={1}
                    borderColor="$borderColor"
                    bg="$background"
                  >
                    <Text fontSize={12} color="$color">
                      {stationName}
                    </Text>
                  </XStack>
                ) : null}
                {basic.powerstationuuids.length === 0 && !stationName ? (
                  <Text fontSize={12} color="$gray10">
                    未选择电站
                  </Text>
                ) : null}
                {editing ? null : (
                  <AppButton
                    size="sm"
                    variant="outline"
                    disabled={stations.length === 0}
                    onPress={() => setStationPickerOpen(true)}
                  >
                    选择电站
                  </AppButton>
                )}
              </XStack>
              {editing ? (
                <Text fontSize={11} color="$gray10">
                  编辑时不可修改所属电站
                </Text>
              ) : null}
            </YStack>

            <YStack gap={6}>
              <Text fontSize={12} color="$gray10">
                设备型号
                <Text color="$red10"> *</Text>
              </Text>
              {hardwareLoading ? (
                <Text fontSize={12} color="$gray10">
                  正在加载型号…
                </Text>
              ) : modelOptions.length === 0 ? (
                <Text fontSize={12} color="$gray10">
                  {hardwareError ? '型号加载失败，暂不可选择' : '该设备类型暂无可选型号'}
                </Text>
              ) : (
                <XStack gap={8} flexWrap="wrap">
                  {modelOptions.map((model) => (
                    <Chip
                      key={model.uuid}
                      active={basic.modeluuid === model.uuid}
                      label={model.modelname}
                      onPress={() => updateBasic({ modeluuid: model.uuid })}
                    />
                  ))}
                </XStack>
              )}
            </YStack>

            {isGauge ? (
              <YStack gap={12}>
                <Text fontSize={14} fontWeight="600" color="$color">
                  计量表参数
                </Text>
                <YStack gap={6}>
                  <Text fontSize={12} color="$gray10">
                    计量表类别
                    <Text color="$red10"> *</Text>
                  </Text>
                  <OptionRow
                    options={GAUGE_CATEGORY_OPTIONS}
                    value={basic.gaugetablecategory}
                    onChange={(value) => updateBasic({ gaugetablecategory: value })}
                  />
                </YStack>
                <YStack gap={6}>
                  <Text fontSize={12} color="$gray10">
                    采集频率
                    <Text color="$red10"> *</Text>
                  </Text>
                  <OptionRow
                    options={ACQUISITION_FREQUENCY_OPTIONS}
                    value={basic.acquisitionfrequency}
                    onChange={(value) => updateBasic({ acquisitionfrequency: value })}
                  />
                </YStack>
              </YStack>
            ) : null}

            {isInverter ? (
              <YStack gap={12}>
                <Text fontSize={14} fontWeight="600" color="$color">
                  逆变器参数
                </Text>
                <YStack gap={6}>
                  <Text fontSize={12} color="$gray10">
                    相数
                  </Text>
                  <OptionRow
                    options={PHASE_OPTIONS}
                    value={basic.photovoltaicdevicetype}
                    onChange={(value) => updateBasic({ photovoltaicdevicetype: value })}
                  />
                </YStack>
                <YStack gap={6}>
                  <Text fontSize={12} color="$gray10">
                    发电类型
                  </Text>
                  <OptionRow
                    options={GENERATION_TYPE_OPTIONS}
                    value={basic.generateelectricitytype}
                    onChange={(value) => updateBasic({ generateelectricitytype: value })}
                  />
                </YStack>
                <YStack gap={6}>
                  <Text fontSize={12} color="$gray10">
                    直流
                  </Text>
                  <OptionRow
                    options={BOOLEAN_OPTIONS}
                    value={basic.isdirectcurrent}
                    onChange={(value) => updateBasic({ isdirectcurrent: value })}
                  />
                </YStack>
              </YStack>
            ) : null}
          </YStack>

          <YStack
            rounded={14}
            borderWidth={1}
            borderColor="$borderColor"
            bg="$backgroundStrong"
            p={18}
            gap={14}
          >
            <Text fontSize={16} fontWeight="600" color="$color">
              运行状态
            </Text>
            <YStack gap={6}>
              <Text fontSize={12} color="$gray10">
                通信状态
              </Text>
              <OptionRow
                options={BOOLEAN_OPTIONS}
                value={basic.iscommunication}
                onChange={(value) => updateBasic({ iscommunication: value })}
              />
            </YStack>
            <YStack gap={6}>
              <Text fontSize={12} color="$gray10">
                使用状态
              </Text>
              <OptionRow
                options={USAGE_OPTIONS}
                value={basic.usagestatus}
                onChange={(value) => updateBasic({ usagestatus: value })}
              />
            </YStack>
            <YStack gap={6}>
              <Text fontSize={12} color="$gray10">
                告警状态
              </Text>
              <OptionRow
                options={ALARM_OPTIONS}
                value={basic.alarmstate}
                onChange={(value) => updateBasic({ alarmstate: value })}
              />
            </YStack>
          </YStack>

          <YStack
            rounded={14}
            borderWidth={1}
            borderColor="$borderColor"
            bg="$backgroundStrong"
            p={18}
            gap={14}
          >
            <XStack justify="space-between" items="center" gap={8} flexWrap="wrap">
              <Text fontSize={16} fontWeight="600" color="$color">
                设备参数
              </Text>
              {typeTitle ? (
                <Text fontSize={12} color="$gray10">
                  {typeTitle}
                </Text>
              ) : null}
            </XStack>

            {hardwareError ? <Banner message={hardwareError} tone="warning" /> : null}

            {hardwareLoading ? (
              <Text fontSize={12} color="$gray10">
                正在加载设备参数…
              </Text>
            ) : textboxFields.length === 0 ? (
              <Text fontSize={13} color="$gray10">
                该设备类型未配置扩展参数
              </Text>
            ) : (
              <XStack flexWrap="wrap" gap={14}>
                {textboxFields.map((field) => (
                  <Field
                    key={field.fieldId}
                    label={field.title}
                    required={field.validationtype === 'Required'}
                  >
                    <AppInput
                      value={paramValues[field.fieldId] ?? ''}
                      onChangeText={(value) => updateParam(field.fieldId, value)}
                      placeholder="请输入"
                    />
                  </Field>
                ))}
              </XStack>
            )}
          </YStack>

          <XStack gap={8} justify="flex-end" width="100%">
            <AppButton variant="outline" size="md" onPress={() => router.back()}>
              取消
            </AppButton>
            <AppButton size="md" disabled={saving || hardwareLoading} onPress={() => void save()}>
              {saving ? '保存中…' : '保存'}
            </AppButton>
          </XStack>
        </>
      )}

      <StationPicker
        open={stationPickerOpen}
        options={stations}
        selected={basic.powerstationuuids}
        onClose={() => setStationPickerOpen(false)}
        onConfirm={(uuids) => {
          updateBasic({ powerstationuuids: uuids })
          setStationPickerOpen(false)
        }}
      />
    </YStack>
  )
}
