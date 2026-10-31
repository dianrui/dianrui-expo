import { useLocalSearchParams, useRouter } from 'expo-router'
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { Pressable, ScrollView, useWindowDimensions } from 'react-native'
import { Text, XStack, YStack } from 'tamagui'

import { PageBreadcrumb } from '@/components/PageBreadcrumb'
import { AppInput } from '@/components/form/Input'
import { AppTextArea } from '@/components/form/TextArea'
import { AppButton } from '@/components/ui/Button'
import { ApiError } from '@/lib/api/client'
import {
  getPowerstationList,
  getWorkOrderDetail,
  saveWorkOrder,
  type WorkOrderDetail,
  type WorkOrderPayload,
  type WorkOrderState,
  type WorkOrderStationOption,
  type WorkOrderType,
} from '@/lib/api/work-order-edit'

/**
 * OAM 工单新建 / 编辑页
 *
 * 对应源站 `src/views/oam/devops/work-order/edit.vue`：
 *  - 页面标题：新建工单 / 编辑工单
 *  - 白底卡片内是 vertical 表单（工单名称 → 电站名称 → 工单类型 → 工单状态 →
 *    负责人 → 操作人 → 处理开始时间 → 处理结束时间 → 工单说明），字段顺序与
 *    源站 schema 数组一致
 *  - 卡片底部（原 mt-4）是「保存」主按钮 + 「返回」次按钮
 *  - 详情按工单类型走对应接口，保存统一走 saveWorkOrder
 *
 * 页面参数（源站由路由 name / query 承载，这里用 query）：
 *  - id    工单 id；为空或 0 时是新建
 *  - type  ALARM_LOSS_ORDER / INSPECTION_ORDER / STRING_UPHOLD_ORDER
 *  - mode  create / edit（缺省时按 id 判断）
 */

type WorkOrderFormState = {
  actualProcessingEndTime: string
  actualProcessingStartTime: string
  description: string
  operationMan: string
  responsiblePerson: string
  siteName: string
  workOrderName: string
  workOrderState: string
  workOrderType: string
}

type FormErrors = Partial<Record<keyof WorkOrderFormState, string>>

type NoticeTone = 'error' | 'success' | 'warning'

/** 源站 devops.workOrderForm 的中文文案（zh-CN/devops.json） */
const LABELS = {
  description: '工单说明',
  endTime: '处理结束时间',
  operationMan: '操作人',
  responsiblePerson: '负责人',
  siteName: '电站名称',
  startTime: '处理开始时间',
  workOrderName: '工单名称',
  workOrderState: '工单状态',
  workOrderType: '工单类型',
} as const

/** 源站 devops.enum.type */
const TYPE_OPTIONS: { label: string; value: WorkOrderType }[] = [
  { label: '告警消缺单', value: 'ALARM_LOSS_ORDER' },
  { label: '巡检工单', value: 'INSPECTION_ORDER' },
  { label: '组串维护工单', value: 'STRING_UPHOLD_ORDER' },
]

/** 源站 devops.enum.state（含 PendingAudit：待审核） */
const STATE_OPTIONS: { label: string; value: WorkOrderState }[] = [
  { label: '未开始', value: 'Unstarted' },
  { label: '处理中', value: 'Processing' },
  { label: '待审核', value: 'PendingAudit' },
  { label: '已完成', value: 'Complete' },
]

const EMPTY_FORM: WorkOrderFormState = {
  actualProcessingEndTime: '',
  actualProcessingStartTime: '',
  description: '',
  operationMan: '',
  responsiblePerson: '',
  siteName: '',
  workOrderName: '',
  workOrderState: '',
  workOrderType: '',
}

/** 源站列表 / 详情页的跳转目标；保存成功与返回都回到工单列表 */
const LIST_PATH = '/oam/work-orders'

const TONE_META: Record<
  NoticeTone,
  { bg: string; border: string; color: string }
> = {
  error: { bg: '$red2', border: '$red7', color: '$red10' },
  success: { bg: '$green2', border: '$green7', color: '$green10' },
  warning: { bg: '$yellow2', border: '$yellow7', color: '$yellow11' },
}

const MAX_STATION_ROWS = 200

function textValue(value: unknown) {
  if (value === null || value === undefined) return ''
  return typeof value === 'string' ? value : String(value)
}

function firstParam(value: string | string[] | undefined) {
  return Array.isArray(value) ? String(value[0] ?? '') : textValue(value)
}

function isWorkOrderType(value: string): value is WorkOrderType {
  return (
    value === 'ALARM_LOSS_ORDER' ||
    value === 'INSPECTION_ORDER' ||
    value === 'STRING_UPHOLD_ORDER'
  )
}

function typeLabel(code?: null | string) {
  return TYPE_OPTIONS.find((option) => option.value === code)?.label ?? code ?? ''
}

/** 后端可能返回 ISO 时间，统一成源站 DatePicker 的 valueFormat（YYYY-MM-DD HH:mm:ss） */
function normalizeDateTime(value: string) {
  const text = value.trim()
  if (!text) return ''
  const matched = /^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2}:\d{2})/.exec(text)
  if (matched) return `${matched[1]} ${matched[2]}`
  return text
}

/** 源站 showTime + valueFormat='YYYY-MM-DD HH:mm:ss'；这里同样接受纯日期 */
function isDateTimeText(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}( \d{2}:\d{2}:\d{2})?$/.test(value)) return false
  return !Number.isNaN(Date.parse(value.replace(' ', 'T')))
}

function errorText(error: unknown) {
  if (error instanceof ApiError) {
    if (error.code === 401) return '登录已过期，请重新登录后再试。'
    if (error.status >= 500 || error.code === 500) {
      return error.message
        ? `服务端异常：${error.message}`
        : '服务端异常（HTTP 500），请稍后重试。'
    }
    return error.message || '请求失败，请稍后重试。'
  }
  if (error instanceof Error) {
    return error.message || '请求失败，请稍后重试。'
  }
  return '请求失败，请稍后重试。'
}

function validateForm(
  form: WorkOrderFormState,
  fallbackType: WorkOrderType | ''
): FormErrors {
  const errors: FormErrors = {}
  if (!form.workOrderName.trim()) errors.workOrderName = '请输入工单名称'
  if (!form.siteName.trim()) errors.siteName = '请选择电站'
  if (!fallbackType && !form.workOrderType) errors.workOrderType = '请选择工单类型'
  const start = form.actualProcessingStartTime.trim()
  if (start && !isDateTimeText(start)) {
    errors.actualProcessingStartTime = '请填写有效时间，格式 YYYY-MM-DD HH:mm:ss'
  }
  const end = form.actualProcessingEndTime.trim()
  if (end && !isDateTimeText(end)) {
    errors.actualProcessingEndTime = '请填写有效时间，格式 YYYY-MM-DD HH:mm:ss'
  }
  return errors
}

function fromDetail(row: WorkOrderDetail): WorkOrderFormState {
  return {
    actualProcessingEndTime: normalizeDateTime(
      textValue(row.actualProcessingEndTime)
    ),
    actualProcessingStartTime: normalizeDateTime(
      textValue(row.actualProcessingStartTime)
    ),
    description: textValue(row.description),
    operationMan: textValue(row.operationMan),
    responsiblePerson: textValue(row.responsiblePerson),
    siteName: textValue(row.siteName),
    workOrderName: textValue(row.workOrderName),
    workOrderState: textValue(row.workOrderState),
    workOrderType: textValue(row.workOrderType),
  }
}

function Banner({
  action,
  children,
  tone,
}: {
  action?: ReactNode
  children: ReactNode
  tone: NoticeTone
}) {
  const meta = TONE_META[tone]
  return (
    <XStack
      width="100%"
      rounded={10}
      borderWidth={1}
      borderColor={meta.border as any}
      bg={meta.bg as any}
      px={14}
      py={10}
      gap={12}
      items="center"
      flexWrap="wrap"
    >
      <Text flex={1} minW={0} fontSize={13} color={meta.color as any}>
        {children}
      </Text>
      {action}
    </XStack>
  )
}

/** 源站 antd form layout="vertical"：标签在上、必填星号在标签前 */
function Field({
  children,
  error,
  label,
  required,
}: {
  children: ReactNode
  error?: string
  label: string
  required?: boolean
}) {
  return (
    <YStack gap={6} flex={1} minW={0}>
      <XStack gap={2} items="center" flexWrap="wrap">
        {required ? (
          <Text fontSize={12} color="$red10">
            *
          </Text>
        ) : null}
        <Text fontSize={12} color="$gray10">
          {label}
        </Text>
      </XStack>
      {children}
      {error ? (
        <Text fontSize={12} color="$red10">
          {error}
        </Text>
      ) : null}
    </YStack>
  )
}

/** 单选 chips：源站 Select 在 RN 端的等价形态（3 个工单类型 / 4 个状态） */
function Chips<T extends string>({
  disabled,
  onChange,
  options,
  value,
}: {
  disabled?: boolean
  onChange: (value: T) => void
  options: { label: string; value: T }[]
  value: string
}) {
  return (
    <XStack gap={8} flexWrap="wrap">
      {options.map((option) => {
        const active = option.value === value
        return (
          <Pressable
            key={option.value}
            accessibilityRole="button"
            disabled={disabled}
            onPress={disabled ? undefined : () => onChange(option.value)}
          >
            <YStack
              px={12}
              py={7}
              rounded={8}
              borderWidth={1}
              borderColor={
                (active ? '$blue7' : '$borderColor') as any
              }
              bg={(active ? '$blue2' : '$background') as any}
              opacity={disabled ? 0.55 : 1}
            >
              <Text
                fontSize={12}
                fontWeight={active ? '600' : '400'}
                color={active ? '$blue10' : '$gray11'}
              >
                {option.label}
              </Text>
            </YStack>
          </Pressable>
        )
      })}
    </XStack>
  )
}

/**
 * 电站选择：源站是 antd Select（options = 电站名称）。
 * 电站最多 500 条，这里做成「触发器 + 内联可搜索列表」，保持原字段位置不变。
 */
function StationSelect({
  disabled,
  error,
  onChange,
  options,
  value,
}: {
  disabled?: boolean
  error?: boolean
  onChange: (name: string) => void
  options: WorkOrderStationOption[]
  value: string
}) {
  const [open, setOpen] = useState(false)
  const [keyword, setKeyword] = useState('')

  const filtered = useMemo(() => {
    const search = keyword.trim()
    if (!search) return options
    return options.filter((station) =>
      [station.name, station.province].some(
        (item) => typeof item === 'string' && item.includes(search)
      )
    )
  }, [keyword, options])

  const visible = filtered.slice(0, MAX_STATION_ROWS)

  const select = (name: string) => {
    onChange(name)
    setOpen(false)
    setKeyword('')
  }

  return (
    <YStack gap={8} width="100%">
      <Pressable
        accessibilityRole="button"
        disabled={disabled}
        onPress={disabled ? undefined : () => setOpen((prev) => !prev)}
        style={{ width: '100%' }}
      >
        <XStack
          height={44}
          width="100%"
          px={16}
          rounded={8}
          borderWidth={1}
          borderColor={(error ? '$red7' : '$borderColor') as any}
          bg="$background"
          justify="space-between"
          items="center"
          gap={8}
          opacity={disabled ? 0.55 : 1}
        >
          <Text
            flex={1}
            minW={0}
            fontSize={14}
            numberOfLines={1}
            color={value ? '$color' : '$gray10'}
          >
            {value || '请选择电站'}
          </Text>
          <Text fontSize={11} color="$gray10">
            {open ? '▴' : '▾'}
          </Text>
        </XStack>
      </Pressable>

      {open ? (
        <YStack gap={8} width="100%">
          <AppInput
            value={keyword}
            onChangeText={setKeyword}
            placeholder="搜索电站名称 / 省市区"
          />
          <ScrollView style={{ maxHeight: 240 }} nestedScrollEnabled>
            <YStack gap={2}>
              {visible.length > 0 ? (
                visible.map((station, index) => {
                  const active = station.name === value
                  return (
                    <Pressable
                      key={station.uuid || `${station.name}-${index}`}
                      accessibilityRole="button"
                      onPress={() => select(station.name)}
                    >
                      <XStack
                        items="center"
                        gap={10}
                        px={10}
                        py={9}
                        rounded={8}
                        bg={(active ? '$blue2' : 'transparent') as any}
                      >
                        <YStack
                          width={16}
                          height={16}
                          rounded={4}
                          borderWidth={1}
                          borderColor={(active ? '$blue9' : '$borderColor') as any}
                          bg={(active ? '$blue9' : '$background') as any}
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
                            {station.name}
                          </Text>
                          {station.province ? (
                            <Text fontSize={11} color="$gray10" numberOfLines={1}>
                              {station.province}
                            </Text>
                          ) : null}
                        </YStack>
                      </XStack>
                    </Pressable>
                  )
                })
              ) : (
                <Text fontSize={13} color="$gray10" py={10}>
                  {options.length === 0 ? '暂无可选电站' : '没有匹配的电站'}
                </Text>
              )}
            </YStack>
          </ScrollView>
          {filtered.length > visible.length ? (
            <Text fontSize={11} color="$gray10">
              匹配 {filtered.length} 个电站，仅显示前 {MAX_STATION_ROWS} 个，请输入关键字缩小范围
            </Text>
          ) : null}
        </YStack>
      ) : null}
    </YStack>
  )
}

export default function WorkOrderEditPage() {
  const router = useRouter()
  const params = useLocalSearchParams<{
    id?: string | string[]
    mode?: string | string[]
    type?: string | string[]
    workOrderType?: string | string[]
  }>()

  const { width } = useWindowDimensions()
  const columns = width >= 900 ? 2 : 1

  const idParam = firstParam(params.id).trim()
  const routeId = idParam === '' ? '0' : idParam
  const hasId = routeId !== '0'
  const modeParam = firstParam(params.mode).trim()
  const typeParam = (firstParam(params.type) || firstParam(params.workOrderType)).trim()

  /** 固定类型：源站由路由 name 决定，Expo 端由 type 参数承载 */
  const fixedType: WorkOrderType | '' = isWorkOrderType(typeParam)
    ? typeParam
    : ''
  /** 详情类型：源站 detailType = query.workOrderType || fixedType || 'INSPECTION_ORDER' */
  const detailType: WorkOrderType = fixedType || 'INSPECTION_ORDER'
  const editing = hasId && modeParam !== 'create'
  const invalidEditParam = modeParam === 'edit' && !hasId
  const invalidTypeParam = typeParam !== '' && fixedType === ''

  const title = editing ? '编辑工单' : '新建工单'

  const [form, setForm] = useState<WorkOrderFormState>(EMPTY_FORM)
  const [detail, setDetail] = useState<WorkOrderDetail | null>(null)
  const [errors, setErrors] = useState<FormErrors>({})
  const [stations, setStations] = useState<WorkOrderStationOption[]>([])
  const [stationError, setStationError] = useState<null | string>(null)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<null | string>(null)
  const [formError, setFormError] = useState<null | string>(null)
  const [notice, setNotice] = useState<null | string>(null)
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [reloadKey, setReloadKey] = useState(0)
  const redirectTimer = useRef<null | ReturnType<typeof setTimeout>>(null)

  useEffect(() => {
    return () => {
      if (redirectTimer.current) clearTimeout(redirectTimer.current)
    }
  }, [])

  // 电站选项（源站 onMounted 先取电站，失败不影响表单其余字段）
  const loadStations = useCallback(async () => {
    setStationError(null)
    try {
      const list = await getPowerstationList()
      setStations(list)
    } catch (error) {
      setStations([])
      setStationError(errorText(error))
    }
  }, [])

  useEffect(() => {
    void loadStations()
  }, [loadStations])

  // 新建：与源站一致，默认「未开始」+ 入口类型 / 巡检工单
  // 编辑：按工单类型读取详情并回填
  useEffect(() => {
    if (invalidEditParam) {
      setDetail(null)
      setLoadError(null)
      setFormError(null)
      setNotice(null)
      setLoading(false)
      return
    }

    if (!editing) {
      setDetail(null)
      setLoadError(null)
      setFormError(null)
      setNotice(null)
      setSaved(false)
      setForm({
        ...EMPTY_FORM,
        workOrderState: 'Unstarted',
        workOrderType: fixedType || 'INSPECTION_ORDER',
      })
      setLoading(false)
      return
    }

    let cancelled = false
    setLoading(true)
    setLoadError(null)
    setFormError(null)
    setNotice(null)
    setSaved(false)

    void (async () => {
      try {
        const row = await getWorkOrderDetail(routeId, detailType)
        if (cancelled) return
        if (!row || row.id === undefined || row.id === null) {
          setDetail(null)
          setLoadError('工单不存在（详情接口未返回数据）')
          return
        }
        setDetail(row)
        setForm(fromDetail(row))
      } catch (error) {
        if (!cancelled) {
          setDetail(null)
          setLoadError(errorText(error))
        }
      } finally {
        if (!cancelled) setLoading(false)
      }
    })()

    return () => {
      cancelled = true
    }
  }, [detailType, editing, fixedType, invalidEditParam, reloadKey, routeId])

  const listHref = useMemo(
    () =>
      fixedType
        ? { pathname: LIST_PATH, params: { type: fixedType } }
        : LIST_PATH,
    [fixedType]
  )

  const goBack = useCallback(() => {
    if (router.canGoBack()) router.back()
    else router.replace(listHref as any)
  }, [listHref, router])

  const reload = useCallback(() => {
    setReloadKey((key) => key + 1)
  }, [])

  const update = useCallback(
    <K extends keyof WorkOrderFormState>(
      key: K,
      value: WorkOrderFormState[K]
    ) => {
      setForm((prev) => ({ ...prev, [key]: value }))
      setErrors((prev) => {
        if (!prev[key]) return prev
        const next = { ...prev }
        delete next[key]
        return next
      })
    },
    []
  )

  const submit = useCallback(async () => {
    if (saving || saved || loading || loadError || invalidEditParam) return
    setFormError(null)
    setNotice(null)
    const nextErrors = validateForm(form, fixedType)
    setErrors(nextErrors)
    if (Object.keys(nextErrors).length > 0) {
      // 源站 devops.workOrderForm.tips
      setFormError('请填写必填字段')
      return
    }

    const payload: WorkOrderPayload = {
      actualProcessingEndTime: form.actualProcessingEndTime.trim() || undefined,
      actualProcessingStartTime:
        form.actualProcessingStartTime.trim() || undefined,
      description: form.description.trim() || undefined,
      operationMan: form.operationMan.trim() || undefined,
      responsiblePerson: form.responsiblePerson.trim() || undefined,
      siteName: form.siteName.trim(),
      workOrderName: form.workOrderName.trim(),
      workOrderState: form.workOrderState || undefined,
      // 源站：fixedType || values.workOrderType
      workOrderType: fixedType || form.workOrderType || undefined,
    }
    if (editing) payload.id = routeId

    setSaving(true)
    try {
      await saveWorkOrder(payload)
      setSaved(true)
      setNotice('保存成功，正在返回工单列表…')
      if (redirectTimer.current) clearTimeout(redirectTimer.current)
      redirectTimer.current = setTimeout(() => {
        router.replace(listHref as any)
      }, 900)
    } catch (error) {
      setFormError(`保存失败：${errorText(error)}`)
    } finally {
      setSaving(false)
    }
  }, [
    editing,
    fixedType,
    form,
    invalidEditParam,
    listHref,
    loadError,
    loading,
    routeId,
    router,
    saved,
    saving,
  ])

  const typeValue = form.workOrderType || fixedType
  const typeMismatch =
    editing &&
    Boolean(fixedType) &&
    Boolean(detail?.workOrderType) &&
    detail?.workOrderType !== fixedType
  const blocked = invalidEditParam || Boolean(loadError)
  const submitDisabled = saving || saved || loading || blocked

  const subtitle = editing
    ? `工单 ID ${routeId}${detail?.workOrderName ? ` · ${detail.workOrderName}` : ''} · 保存后返回工单列表`
    : '填写工单基本信息，保存后返回工单列表'

  const fieldNodes: ReactNode[] = [
    <Field
      key="workOrderName"
      label={LABELS.workOrderName}
      required
      error={errors.workOrderName}
    >
      <AppInput
        value={form.workOrderName}
        onChangeText={(value) => update('workOrderName', value)}
        placeholder="请输入"
        error={Boolean(errors.workOrderName)}
      />
    </Field>,
    <Field
      key="siteName"
      label={LABELS.siteName}
      required
      error={errors.siteName}
    >
      <StationSelect
        options={stations}
        value={form.siteName}
        onChange={(value) => update('siteName', value)}
        error={Boolean(errors.siteName)}
      />
    </Field>,
    <Field
      key="workOrderType"
      label={LABELS.workOrderType}
      required
      error={errors.workOrderType}
    >
      <Chips
        options={TYPE_OPTIONS}
        value={typeValue}
        disabled={Boolean(fixedType)}
        onChange={(value) => update('workOrderType', value)}
      />
      {fixedType ? (
        <Text fontSize={11} color="$gray10">
          类型由入口固定，不可修改
        </Text>
      ) : null}
      {typeMismatch ? (
        <Text fontSize={11} color="$yellow11">
          {`详情返回类型为「${typeLabel(detail?.workOrderType)}」，保存仍按入口类型提交`}
        </Text>
      ) : null}
    </Field>,
    <Field key="workOrderState" label={LABELS.workOrderState}>
      <Chips
        options={STATE_OPTIONS}
        value={form.workOrderState}
        onChange={(value) => update('workOrderState', value)}
      />
    </Field>,
    <Field key="responsiblePerson" label={LABELS.responsiblePerson}>
      <AppInput
        value={form.responsiblePerson}
        onChangeText={(value) => update('responsiblePerson', value)}
        placeholder="请输入"
      />
    </Field>,
    <Field key="operationMan" label={LABELS.operationMan}>
      <AppInput
        value={form.operationMan}
        onChangeText={(value) => update('operationMan', value)}
        placeholder="请输入"
      />
    </Field>,
    <Field
      key="actualProcessingStartTime"
      label={LABELS.startTime}
      error={errors.actualProcessingStartTime}
    >
      <AppInput
        value={form.actualProcessingStartTime}
        onChangeText={(value) => update('actualProcessingStartTime', value)}
        placeholder="YYYY-MM-DD HH:mm:ss"
        error={Boolean(errors.actualProcessingStartTime)}
      />
    </Field>,
    <Field
      key="actualProcessingEndTime"
      label={LABELS.endTime}
      error={errors.actualProcessingEndTime}
    >
      <AppInput
        value={form.actualProcessingEndTime}
        onChangeText={(value) => update('actualProcessingEndTime', value)}
        placeholder="YYYY-MM-DD HH:mm:ss"
        error={Boolean(errors.actualProcessingEndTime)}
      />
    </Field>,
    <Field key="description" label={LABELS.description}>
      <AppTextArea
        value={form.description}
        onChangeText={(value) => update('description', value)}
        placeholder="请输入"
        numberOfLines={4}
      />
    </Field>,
  ]

  const rows: ReactNode[][] = []
  for (let index = 0; index < fieldNodes.length; index += columns) {
    rows.push(fieldNodes.slice(index, index + columns))
  }

  return (
    <YStack gap={20} width="100%">
      <PageBreadcrumb
        pageTitle={title}
        items={[{ label: '工单列表' }, { label: title }]}
       hideTitle />

      <YStack gap={4}>
        <Text fontSize={24} fontWeight="700" color="$color" letterSpacing={-0.4}>
          {title}
        </Text>
        <Text fontSize={13} color="$gray10">
          {subtitle}
        </Text>
      </YStack>

      {invalidEditParam ? (
        <Banner
          tone="error"
          action={
            <AppButton size="sm" variant="outline" onPress={goBack}>
              返回工单列表
            </AppButton>
          }
        >
          编辑模式缺少工单 id，请从工单列表进入，或在地址中带上 ?id=工单id&amp;mode=edit。
        </Banner>
      ) : null}

      {invalidTypeParam ? (
        <Banner tone="warning">
          {`工单类型参数「${typeParam}」无效，已忽略该参数。`}
        </Banner>
      ) : null}

      {loadError ? (
        <Banner
          tone="error"
          action={
            <XStack gap={8}>
              <AppButton size="sm" variant="outline" onPress={reload}>
                重试
              </AppButton>
              <AppButton size="sm" variant="outline" onPress={goBack}>
                返回工单列表
              </AppButton>
            </XStack>
          }
        >
          {`无法加载工单详情：${loadError}`}
        </Banner>
      ) : null}

      {stationError ? (
        <Banner
          tone="warning"
          action={
            <AppButton
              size="sm"
              variant="outline"
              onPress={() => void loadStations()}
            >
              重新加载
            </AppButton>
          }
        >
          {`电站选项加载失败：${stationError}，电站下拉可能为空。`}
        </Banner>
      ) : null}

      {formError ? <Banner tone="error">{formError}</Banner> : null}
      {notice ? <Banner tone="success">{notice}</Banner> : null}

      {loading ? (
        <Text fontSize={13} color="$gray10">
          加载中…
        </Text>
      ) : blocked ? null : (
        <YStack
          width="100%"
          bg="$backgroundStrong"
          borderWidth={1}
          borderColor="$borderColor"
          rounded={8}
          p={16}
          gap={16}
        >
          {rows.map((row, rowIndex) => (
            <XStack
              key={`form-row-${rowIndex}`}
              gap={16}
              items="flex-start"
              width="100%"
            >
              {row.map((field, fieldIndex) => (
                <YStack key={`form-cell-${rowIndex}-${fieldIndex}`} flex={1} minW={0}>
                  {field}
                </YStack>
              ))}
              {Array.from({ length: columns - row.length }).map(
                (_, fillerIndex) => (
                  <YStack key={`form-filler-${rowIndex}-${fillerIndex}`} flex={1} />
                )
              )}
            </XStack>
          ))}

          {/* 源站：卡片底部 mt-4 的保存 / 返回按钮 */}
          <XStack gap={8} flexWrap="wrap" items="center">
            <AppButton disabled={submitDisabled} onPress={() => void submit()}>
              {saving ? '保存中…' : saved ? '已保存' : '保存'}
            </AppButton>
            <AppButton variant="outline" disabled={saving} onPress={goBack}>
              返回
            </AppButton>
            {saving ? (
              <Text fontSize={12} color="$gray10">
                正在提交工单…
              </Text>
            ) : null}
          </XStack>
        </YStack>
      )}

      <Text fontSize={12} color="$gray10">
        详情按工单类型读取（orderInspection / orderInverterAlarm / orderStringUphold），保存调用源站
        saveWorkOrder（POST /v2/workOrder/save）；页面数据均来自接口，不做本地假数据兜底。
      </Text>
    </YStack>
  )
}
