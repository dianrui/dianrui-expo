import {
  Children,
  Fragment,
  isValidElement,
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { useLocalSearchParams, useRouter } from 'expo-router'
import { useWindowDimensions } from 'react-native'
import { Spinner, Text, XStack, YStack } from 'tamagui'

import { PageShell } from '@/components/PageShell'
import { toast, useNotice } from '@/context/ToastContext'
import { PlatformGate } from '@/components/PlatformGate'
import { CardBox } from '@/components/kit/TableShell'
import { FormItem } from '@/components/kit/FormItem'
import { StationSelectField, type StationChoice } from '@/components/StationSelectModal'
import { AppInput } from '@/components/form/Input'
import { AppSelect } from '@/components/form/Select'
import { RadioGroupField } from '@/components/form/Radio'
import { ErrorState } from '@/components/kit/ErrorState'
import { Alert } from '@/components/ui/Alert'
import { AppButton } from '@/components/ui/Button'
import {
  addChargingDevice,
  addDeviceValue,
  getDeviceDetail,
  getDeviceTypes,
  getHardwareModel,
  updateChargingDevice,
  updateDeviceValue,
  type ChargingDevicePayload,
  type DeviceTypeOption,
  type HardwareModelOption,
} from '@/lib/api/device-edit'
import { getAllSites } from '@/lib/api/sites'

/**
 * 营账 · 设备信息（新增 / 编辑）—— 结构对齐 aofeine-yz
 * `power-station/device/edit.vue`：
 *
 * `Page(title=设备信息)` + 「基本信息」卡（设备类型 / 设备名称 / 所属电站 /
 * 设备SN号（生成SN号）/ 设备型号 / 所属区域 / 计量表类型 / 数据采集频率 /
 * 设备是否通讯 / 使用状态 / 状态 / 变比）+ 卡内底部「返回 · 重置 · 提交」。
 * 接口沿用 `@/lib/api/device-edit`（新增 `addChargingDevice` / `updateChargingDevice`
 * / `addDeviceValue` / `updateDeviceValue`，路径与源站一致）。
 */

type Option = { label: string; value: string }

/** 源站 `typeOptions`（固定三项，与接口 `dynamictype` 的 title 对应） */
const TYPE_OPTIONS: Option[] = ['计量表', '逆变器', '环境监测仪'].map((value) => ({
  label: value,
  value,
}))

/** 源站「计量表类型」 */
const METER_TYPE_OPTIONS: Option[] = [
  { label: '发电电表', value: '发电电表' },
  { label: '上网电表', value: '上网电表' },
]

/** 源站「数据采集频率」 */
const FREQUENCY_OPTIONS: Option[] = [
  { label: '按天采集', value: '按天采集' },
  { label: '按小时采集', value: '按小时采集' },
]

/** 源站「状态」 */
const STATUS_OPTIONS: Option[] = [
  { label: '在线', value: '在线' },
  { label: '离线', value: '离线' },
  { label: '告警', value: '告警' },
]

/** 源站「设备是否通讯」 */
const COMMUNICATE_OPTIONS: Option[] = [
  { label: '否', value: '否' },
  { label: '是', value: '是' },
]

/** 源站「使用状态」 */
const USAGE_STATUS_OPTIONS: Option[] = [
  { label: '使用中', value: '使用中' },
  { label: '已弃用', value: '已弃用' },
]

/** 源站 `ALARM_LABEL`：接口枚举 -> 页面文案 */
const ALARM_LABEL: Record<string, string> = {
  Alarm: '告警',
  Normal: '在线',
  Offline: '离线',
}

/** 源站 `ALARM_VALUE`：页面文案 -> 接口枚举 */
const ALARM_VALUE: Record<string, string> = {
  告警: 'Alarm',
  在线: 'Normal',
  离线: 'Offline',
}

/** 源站 `ACQUISITION_LABEL`：接口枚举 -> 页面文案 */
const ACQUISITION_LABEL: Record<string, string> = {
  Day: '按天采集',
  Hour: '按小时采集',
}

/** 源站 `ACQUISITION_VALUE`：页面文案 -> 接口枚举 */
const ACQUISITION_VALUE: Record<string, string> = {
  按小时采集: 'Hour',
  按天采集: 'Day',
}

/** 源站 `gaugetablecategory` 枚举 <-> 页面文案 */
const METER_TYPE_VALUE: Record<string, string> = {
  上网电表: 'OnGrid',
  发电电表: 'GenerateElectricity',
}

const METER_TYPE_LABEL: Record<string, string> = {
  GenerateElectricity: '发电电表',
  OnGrid: '上网电表',
}

/** 源站 `form` 初始值 */
type EditForm = {
  area: string
  communicate: string
  frequency: string
  meterType: string
  model: string
  modelName: string
  name: string
  ratio: string
  sn: string
  /** 所属电站名称（只用于展示） */
  station: string
  /** 所属电站 uuid（提交用） */
  stationUuid: string
  status: string
  type: string
  usageStatus: string
}

const EMPTY_FORM: EditForm = {
  area: '',
  communicate: '否',
  frequency: '按天采集',
  meterType: '发电电表',
  model: '',
  modelName: '',
  name: '',
  ratio: '',
  sn: '',
  station: '',
  stationUuid: '',
  status: '在线',
  type: '计量表',
  usageStatus: '使用中',
}

type FieldErrors = Partial<Record<'name' | 'ratio' | 'sn' | 'station' | 'type', string>>

/** 设备详情里的 `powerstationuuid`：可能是数组，也可能是逗号分隔字符串 */
function normalizeStationIds(value: unknown): string[] {
  const list = Array.isArray(value)
    ? value.map((item) => toText(item).trim())
    : toText(value).split(',').map((item) => item.trim())
  return list.filter((item) => item !== '')
}

/** 单选取第一个：本页「所属电站」只提交一个 uuid */
function normalizeStationId(value: unknown): string {
  return normalizeStationIds(value)[0] ?? ''
}

/** 设备详情里的动态属性（源站 `dynamicValueVOs`，含「变比」） */
type DetailValue = {
  changevalue?: string
  fieldId?: string
  id?: string
  objectId?: string
  title?: string
  value?: string
}

function toText(value: unknown): string {
  if (value === null || value === undefined) return ''
  return String(value)
}

function errorText(error: unknown) {
  return error instanceof Error ? error.message : '请求失败，请稍后重试'
}

/* -------------------------------------------------------------------------- */
/* 表单栅格（1 / 2 / 3 列，与 ui-structure-spec §3 一致）                       */
/* -------------------------------------------------------------------------- */

function flattenChildren(children: ReactNode): ReactNode[] {
  const out: ReactNode[] = []
  Children.forEach(children, (child) => {
    if (child === null || child === undefined || typeof child === 'boolean') return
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

/* -------------------------------------------------------------------------- */
/* 页面                                                                       */
/* -------------------------------------------------------------------------- */

function DeviceEditView() {
  const router = useRouter()
  const params = useLocalSearchParams<{
    id?: string
    stationName?: string
    stationUuid?: string
  }>()
  const routeId = typeof params.id === 'string' && params.id.length > 0 ? params.id : '0'
  const editing = routeId !== '0'
  const paramStationName =
    typeof params.stationName === 'string' ? params.stationName : ''
  const paramStationUuid =
    typeof params.stationUuid === 'string' ? params.stationUuid : ''

  const [form, setForm] = useState<EditForm>(EMPTY_FORM)
  const [errors, setErrors] = useState<FieldErrors>({})
  const [modelOptions, setModelOptions] = useState<HardwareModelOption[]>([])
  /** 全部候选电站（与原站同一数据源，顺序一致；弹窗搜索 / 翻页都在本地） */
  const [sites, setSites] = useState<StationChoice[]>([])
  const [sitesLoading, setSitesLoading] = useState(false)
  const [sitesError, setSitesError] = useState<null | string>(null)
  const [loading, setLoading] = useState(true)
  const [hardwareLoading, setHardwareLoading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [typesError, setTypesError] = useState<null | string>(null)
  const [hardwareError, setHardwareError] = useState<null | string>(null)
  const [detailError, setDetailError] = useState<null | string>(null)
  const [error, setError] = useState<null | string>(null)
  const [, setNotice] = useNotice('warning')
  const [reloadToken, setReloadToken] = useState(0)

  const rawRef = useRef<null | Record<string, unknown>>(null)
  const valuesRef = useRef<DetailValue[]>([])
  const typesRef = useRef<DeviceTypeOption[]>([])
  const hardwareSeq = useRef(0)
  const leaveTimer = useRef<null | ReturnType<typeof setTimeout>>(null)

  const applyBasic = (patch: Partial<EditForm>) =>
    setForm((prev) => ({ ...prev, ...patch }))

  /** 源站 `fillForm`：详情原始记录 + 动态属性 -> 表单 */
  const fillForm = useCallback(
    (raw: Record<string, unknown>, values: DetailValue[]): EditForm => {
      const ratio = values.find((item) => item.title === '变比')
      const gaugeCategory = toText(raw.gaugetablecategory)
      return {
        area: toText(raw.area),
        communicate: Number(raw.iscommunication) === 1 ? '是' : '否',
        frequency: ACQUISITION_LABEL[toText(raw.acquisitionfrequency)] ?? '按天采集',
        meterType:
          METER_TYPE_LABEL[gaugeCategory] ?? (gaugeCategory || '发电电表'),
        model: toText(raw.modeluuid),
        modelName: toText(raw.modelname),
        name: toText(raw.name),
        ratio: ratio ? toText(ratio.changevalue ?? ratio.value) : '',
        sn: toText(raw.sn),
        station: toText(raw.powerStationName) || paramStationName,
        stationUuid: normalizeStationId(raw.powerstationuuid) || paramStationUuid,
        status: ALARM_LABEL[toText(raw.alarmstate)] ?? '在线',
        type: toText(raw.title) || '计量表',
        usageStatus: toText(raw.usagestatus) === 'InUse' ? '使用中' : '已弃用',
      }
    },
    [paramStationName]
  )

  const resolveTypeName = (title: string) =>
    typesRef.current.find((item) => item.title === title)?.name ?? ''

  /** 设备型号下拉：按设备类型查硬件型号（源站静态型号列表的真实数据来源） */
  const loadHardware = useCallback(async (title: string, fallbackName?: string) => {
    const name = resolveTypeName(title) || fallbackName || ''
    const seq = hardwareSeq.current + 1
    hardwareSeq.current = seq
    if (!name) {
      setModelOptions([])
      setHardwareError('未获取到设备类型，无法加载设备型号。')
      return
    }
    setHardwareLoading(true)
    setHardwareError(null)
    try {
      const result = await getHardwareModel(name)
      if (seq !== hardwareSeq.current) return
      setModelOptions(Array.isArray(result?.hardwareModelVO) ? result.hardwareModelVO : [])
    } catch (err) {
      if (seq !== hardwareSeq.current) return
      setModelOptions([])
      setHardwareError(`加载设备型号失败：${errorText(err)}`)
    } finally {
      if (seq === hardwareSeq.current) setHardwareLoading(false)
    }
  }, [])

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      setLoading(true)
      setTypesError(null)
      setHardwareError(null)
      setDetailError(null)
      setError(null)
      setNotice(null)
      try {
        // 电站候选与设备类型并行取：电站列表与原站「所属电站」同源，顺序一致
        setSitesLoading(true)
        setSitesError(null)
        const sitesTask = getAllSites()
          .then((list) => {
            if (!cancelled) setSites(list)
            return list
          })
          .catch((err) => {
            if (!cancelled) {
              setSites([])
              setSitesError(`电站列表加载失败：${errorText(err)}`)
            }
            return [] as StationChoice[]
          })
          .finally(() => {
            if (!cancelled) setSitesLoading(false)
          })

        let types: DeviceTypeOption[] = []
        try {
          const list = await getDeviceTypes()
          types = Array.isArray(list) ? list : []
        } catch (err) {
          if (!cancelled) setTypesError(`设备类型加载失败：${errorText(err)}`)
        }
        if (cancelled) return
        typesRef.current = types

        const siteList = await sitesTask
        if (cancelled) return

        if (editing) {
          const detail = await getDeviceDetail(routeId)
          if (cancelled) return
          const raw = (detail?.photovoltaicDeviceVO ?? null) as null | Record<string, unknown>
          if (!raw) {
            setDetailError('未找到该设备，无法编辑。')
            return
          }
          const values = (detail?.dynamicValueVOs ?? []) as DetailValue[]
          rawRef.current = raw
          valuesRef.current = values
          setForm(fillForm(raw, values))
          await loadHardware(toText(raw.title) || '计量表', toText(raw.dynamictype))
          return
        }

        // 新增：原站默认带出第一个电站，这里保持一致（路由已指定电站时优先用它）
        const defaultSite = siteList[0]
        const firstType = TYPE_OPTIONS[0]?.value ?? '计量表'
        setForm({
          ...EMPTY_FORM,
          station: paramStationName || defaultSite?.name || '',
          stationUuid: paramStationUuid || defaultSite?.uuid || '',
          type: firstType,
        })
        await loadHardware(firstType, types[0]?.name)
      } catch (err) {
        if (!cancelled) setDetailError(`加载设备详情失败：${errorText(err)}`)
      } finally {
        if (!cancelled) setLoading(false)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [editing, fillForm, loadHardware, paramStationName, paramStationUuid, reloadToken, routeId])

  // 详情只有型号名称时，用型号下拉反查 uuid
  useEffect(() => {
    if (modelOptions.length === 0) return
    setForm((prev) => {
      if (prev.model) return prev
      if (!prev.modelName) return prev
      const matched = modelOptions.find((item) => item.modelname === prev.modelName)
      return matched ? { ...prev, model: matched.uuid } : prev
    })
  }, [modelOptions])

  useEffect(
    () => () => {
      if (leaveTimer.current) clearTimeout(leaveTimer.current)
    },
    []
  )

  /** 源站「生成SN号」：`2523` + 时间戳后 8 位 */
  const generateSn = () => {
    applyBasic({ sn: `2523${String(Date.now()).slice(-8)}` })
    setErrors((prev) => ({ ...prev, sn: undefined }))
    setNotice('SN号生成成功')
    setError(null)
  }

  const handleTypeChange = (title: string) => {
    if (title === form.type) return
    applyBasic({ type: title, model: '', modelName: '' })
    setModelOptions([])
    setHardwareError(null)
    void loadHardware(title)
  }

  const handleReset = () => {
    setErrors({})
    setError(null)
    setNotice(null)
    if (rawRef.current) {
      setForm(fillForm(rawRef.current, valuesRef.current))
      return
    }
    const defaultSite = sites[0]
    setForm({
      ...EMPTY_FORM,
      station: paramStationName || defaultSite?.name || '',
      stationUuid: paramStationUuid || defaultSite?.uuid || '',
      type: form.type,
    })
  }

  const backToList = () => {
    router.push('/charging/devices' as never)
  }

  const validate = () => {
    const next: FieldErrors = {}
    if (!form.type) next.type = '请选择设备类型'
    if (!form.name.trim()) next.name = '请输入设备名称'
    if (!form.sn.trim()) next.sn = '请输入设备SN号'
    if (!form.ratio.trim()) next.ratio = '请输入变比'
    if (!editing && !form.stationUuid) next.station = '请选择所属电站'
    setErrors(next)
    return Object.keys(next).length === 0
  }

  const handleSubmit = async () => {
    if (saving || hardwareLoading || leaveTimer.current) return
    setError(null)
    setNotice(null)
    if (!validate()) {
      setError('请填写完整必填项')
      return
    }

    setSaving(true)
    try {
      const raw = rawRef.current ?? {}
      const payload: ChargingDevicePayload = {
        ...raw,
        acquisitionfrequency: ACQUISITION_VALUE[form.frequency] ?? 'Day',
        alarmstate: ALARM_VALUE[form.status] ?? 'Normal',
        area: form.area,
        gaugetablecategory: METER_TYPE_VALUE[form.meterType] ?? form.meterType,
        iscommunication: form.communicate === '是' ? 1 : 0,
        name: form.name.trim(),
        sn: form.sn.trim(),
        title: form.type,
        usagestatus: form.usageStatus === '使用中' ? 'InUse' : 'Discard',
      }
      if (form.modelName) payload.modelname = form.modelName
      if (form.model) payload.modeluuid = form.model
      if (editing) payload.id = toText(raw.id) || routeId
      if (form.stationUuid) {
        // 编辑时若没换电站，保留详情里的多电站配置；换过就按新选的单个提交
        const savedStations = normalizeStationIds(raw.powerstationuuid)
        payload.powerstationuuid = savedStations.includes(form.stationUuid)
          ? savedStations
          : [form.stationUuid]
      }

      const result = editing
        ? await updateChargingDevice(payload)
        : await addChargingDevice(payload)
      if (result.code !== 200) {
        setError(result.msg || '保存失败')
        return
      }

      // 变比等动态属性单独提交：新增 add/value，编辑 update/value（与源站一致）
      const ratioText = form.ratio.trim()
      const ratioField = valuesRef.current.find((item) => item?.title === '变比')
      if (ratioText && ratioField?.fieldId) {
        const valuePayload = {
          ...(editing ? { id: ratioField.id, objectId: ratioField.objectId } : {}),
          changevalue: ratioText,
          fieldId: ratioField.fieldId,
          title: '变比',
          value: ratioText,
        }
        const valueResult = editing
          ? await updateDeviceValue(valuePayload)
          : await addDeviceValue(valuePayload)
        if (valueResult.code !== 200) {
          setError(valueResult.msg || '变比保存失败')
          return
        }
      }

      setNotice(editing ? '设备信息修改成功' : '设备新建成功')
      if (leaveTimer.current) clearTimeout(leaveTimer.current)
      leaveTimer.current = setTimeout(() => {
        leaveTimer.current = null
        backToList()
      }, 900)
    } catch (err) {
      setError(errorText(err))
    } finally {
      setSaving(false)
    }
  }

  const modelSelectOptions = modelOptions.map((item) => ({
    label: item.modelname,
    value: item.uuid,
  }))

  const modelHint = hardwareLoading
    ? '正在加载型号…'
    : modelSelectOptions.length === 0
      ? (hardwareError ?? '该设备类型暂无可选型号')
      : undefined

  return (
    <PageShell title="设备信息">
      {typesError ? (
        <YStack width="100%" gap={8}>
          <Alert variant="warning" title="设备类型" message={typesError} />
          <XStack justify="flex-end">
            <AppButton
              size="sm"
              variant="outline"
              onPress={() => setReloadToken((token) => token + 1)}
            >
              重新加载
            </AppButton>
          </XStack>
        </YStack>
      ) : null}
      { error ? <ErrorState title="操作失败" message={error} /> : null }
      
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
            <AppButton
              variant="primary"
              onPress={() => setReloadToken((token) => token + 1)}
            >
              重新加载
            </AppButton>
          </XStack>
        </CardBox>
      ) : (
        <CardBox p={24} gap={16}>
          <Text fontSize={16} fontWeight="600" color="$color">
            基本信息
          </Text>

          <FormGrid>
            <FormItem label="设备类型" required horizontal error={errors.type}>
              <AppSelect
                options={TYPE_OPTIONS}
                value={form.type}
                placeholder="请选择"
                onChange={handleTypeChange}
              />
            </FormItem>

            <FormItem label="设备名称" required horizontal error={errors.name}>
              <AppInput
                value={form.name}
                onChangeText={(value) => applyBasic({ name: value })}
                placeholder="请输入"
                allowClear
              />
            </FormItem>

            <FormItem
              label="所属电站"
              required
              horizontal
              error={errors.station}
              hint={sitesError ?? undefined}
            >
              <StationSelectField
                value={
                  form.stationUuid
                    ? { address: '', name: form.station, uuid: form.stationUuid }
                    : null
                }
                ariaLabel="选择所属电站"
                error={Boolean(errors.station)}
                loading={sitesLoading}
                listError={sitesError}
                placeholder="请选择"
                stations={sites}
                onChange={(next) => {
                  applyBasic({ station: next?.name ?? '', stationUuid: next?.uuid ?? '' })
                  setErrors((prev) => ({ ...prev, station: undefined }))
                }}
              />
            </FormItem>

            <FormItem label="设备SN号" required horizontal error={errors.sn}>
              <XStack width="100%" items="center" gap={8}>
                <YStack flex={1} minW={0}>
                  <AppInput
                    value={form.sn}
                    onChangeText={(value) => applyBasic({ sn: value })}
                    placeholder="请输入"
                    allowClear
                  />
                </YStack>
                <AppButton size="xs" variant="default" onPress={generateSn}>
                  生成SN号
                </AppButton>
              </XStack>
            </FormItem>

            <FormItem label="设备型号" horizontal hint={modelHint}>
              <AppSelect
                options={modelSelectOptions}
                value={form.model}
                placeholder="请选择"
                allowClear
                disabled={hardwareLoading || modelSelectOptions.length === 0}
                onChange={(value) => {
                  const matched = modelOptions.find((item) => item.uuid === value)
                  applyBasic({ model: value, modelName: matched?.modelname ?? '' })
                }}
              />
            </FormItem>

            <FormItem label="所属区域" horizontal>
              <AppInput
                value={form.area}
                onChangeText={(value) => applyBasic({ area: value })}
                placeholder="请输入"
                allowClear
              />
            </FormItem>

            <FormItem label="计量表类型" horizontal>
              <AppSelect
                options={METER_TYPE_OPTIONS}
                value={form.meterType}
                placeholder="请选择"
                onChange={(value) => applyBasic({ meterType: value })}
              />
            </FormItem>

            <FormItem label="数据采集频率" horizontal>
              <AppSelect
                options={FREQUENCY_OPTIONS}
                value={form.frequency}
                onChange={(value) => applyBasic({ frequency: value })}
              />
            </FormItem>

            <FormItem label="设备是否通讯" horizontal>
              <RadioGroupField
                value={form.communicate}
                onChange={(value) => applyBasic({ communicate: value })}
                orientation="horizontal"
                options={COMMUNICATE_OPTIONS}
              />
            </FormItem>

            <FormItem label="使用状态" horizontal>
              <RadioGroupField
                value={form.usageStatus}
                onChange={(value) => applyBasic({ usageStatus: value })}
                orientation="horizontal"
                options={USAGE_STATUS_OPTIONS}
              />
            </FormItem>

            <FormItem label="状态" horizontal>
              <AppSelect
                options={STATUS_OPTIONS}
                value={form.status}
                placeholder="请选择"
                onChange={(value) => applyBasic({ status: value })}
              />
            </FormItem>

            <FormItem label="变比" required horizontal error={errors.ratio}>
              <AppInput
                value={form.ratio}
                onChangeText={(value) => applyBasic({ ratio: value })}
                placeholder="请输入"
                allowClear
              />
            </FormItem>
          </FormGrid>

          <XStack width="100%" items="center" justify="flex-end" gap={12} mt={8}>
            <AppButton variant="default" onPress={backToList}>
              返回
            </AppButton>
            <AppButton variant="default" onPress={handleReset}>
              重置
            </AppButton>
            <AppButton
              variant="primary"
              loading={saving}
              disabled={hardwareLoading}
              onPress={() => void handleSubmit()}
            >
              提交
            </AppButton>
          </XStack>
        </CardBox>
      )}
    </PageShell>
  )
}

export default function ChargingDeviceEditPage() {
  return (
    <PlatformGate platform="charging" title="营账 · 设备信息">
      <DeviceEditView />
    </PlatformGate>
  )
}
