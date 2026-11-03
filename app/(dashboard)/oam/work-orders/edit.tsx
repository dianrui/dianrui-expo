import { useLocalSearchParams, useRouter } from 'expo-router'
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { useWindowDimensions } from 'react-native'
import { Spinner, XStack, YStack } from 'tamagui'

import { PageShell } from '@/components/PageShell'
import { FormActions } from '@/components/kit/FormActions'
import { InspectionOrderCreateScreen } from '@/components/oam/InspectionOrderCreateScreen'
import { FormItem } from '@/components/kit/FormItem'
import { DateField } from '@/components/kit/DateField'
import { CardBox } from '@/components/kit/TableShell'
import { AppInput } from '@/components/form/Input'
import { AppSelect } from '@/components/form/Select'
import { AppTextArea } from '@/components/form/TextArea'
import { Alert } from '@/components/ui/Alert'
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
 * OAM 工单新建 / 编辑
 *
 * 对照 aofeine-yz `src/views/oam/devops/work-order/edit.vue`：
 * `Page(新建工单 | 编辑工单)` → 单张表单卡（参考页 `bg-card rounded-md p-4`，
 * `layout="vertical"` 的 1 / 2 / 3 列栅格）
 * → 卡片底部「保存(primary)」+「返回(default)」。
 *
 * 字段顺序与参考页 schema 完全一致：
 * 工单名称* · 电站名称* · 工单类型* · 工单状态 · 负责人 · 操作人
 * · 处理开始时间 · 处理结束时间 · 工单说明。
 * 控件：Input → AppInput，Select → AppSelect，DatePicker(showTime) → DateField(datetime)，
 * Textarea(rows=4) → AppTextArea。
 *
 * 接口、校验、payload 与 `@/lib/api/work-order-edit` 保持一致：
 * 详情按工单类型读取，保存统一走 saveWorkOrder。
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

/** 源站 devops.enum.state（含 PendingAudit：待审核，参考页 stateOptions 同） */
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

/** 卡片内边距：参考页 `p-4`（桌面 24，移动 16） */
const CARD_PADDING_MOBILE = 16
const CARD_PADDING_DESKTOP = 24
/** 表单栅格间距，同 §3：x 24 / y 20 */
const GRID_GAP_X = 24
const GRID_GAP_Y = 20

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

/**
 * 路由入口
 *
 * 源站把「新建巡检单」做成独立抽屉（`/DevOps/workOrder/INSPECTION_ORDER`
 * 工具栏入口），入参与通用工单表单完全不同（电站 uuid / 省份 regionId /
 * 人员 uuid / 巡检类型与巡检项目字典），因此新建巡检单单独渲染
 * `InspectionOrderCreateScreen`；其余类型的新建 / 编辑继续走通用表单。
 */
export default function WorkOrderEditPage() {
  const params = useLocalSearchParams<{
    id?: string | string[]
    mode?: string | string[]
    type?: string | string[]
    workOrderType?: string | string[]
  }>()

  const idParam = firstParam(params.id).trim()
  const modeParam = firstParam(params.mode).trim()
  const typeParam = (
    firstParam(params.type) || firstParam(params.workOrderType)
  ).trim()

  const isCreate =
    (idParam === '' || idParam === '0') && modeParam !== 'edit'

  if (isCreate && typeParam === 'INSPECTION_ORDER') {
    return <InspectionOrderCreateScreen />
  }

  return <WorkOrderFormScreen />
}

function WorkOrderFormScreen() {
  const router = useRouter()
  const params = useLocalSearchParams<{
    id?: string | string[]
    mode?: string | string[]
    type?: string | string[]
    workOrderType?: string | string[]
  }>()

  const { width } = useWindowDimensions()
  /** 参考页 `grid-cols-1 md:grid-cols-2 xl:grid-cols-3` */
  const columns = width >= 1280 ? 3 : width >= 768 ? 2 : 1
  const cardPadding = width < 768 ? CARD_PADDING_MOBILE : CARD_PADDING_DESKTOP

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

  /** 源站 Select options 只有电站名称（label / value 都是 name） */
  const stationOptions = useMemo(() => {
    const seen = new Set<string>()
    const options: { label: string; value: string }[] = []
    for (const station of stations) {
      const name = station.name.trim()
      if (!name || seen.has(name)) continue
      seen.add(name)
      options.push({ label: name, value: name })
    }
    return options
  }, [stations])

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

  const fieldNodes: { key: string; node: ReactNode }[] = [
    {
      key: 'workOrderName',
      node: (
        <FormItem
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
        </FormItem>
      ),
    },
    {
      key: 'siteName',
      node: (
        <FormItem label={LABELS.siteName} required error={errors.siteName}>
          <AppSelect
            value={form.siteName}
            onChange={(value) => update('siteName', value)}
            options={stationOptions}
            placeholder="请选择"
            allowClear
          />
        </FormItem>
      ),
    },
    {
      key: 'workOrderType',
      node: (
        <FormItem
          label={LABELS.workOrderType}
          required
          error={errors.workOrderType}
          hint={
            fixedType
              ? typeMismatch
                ? `详情返回类型为「${typeLabel(detail?.workOrderType)}」，保存仍按入口类型提交`
                : '类型由入口固定，不可修改'
              : undefined
          }
        >
          <AppSelect
            value={typeValue}
            onChange={(value) => update('workOrderType', value)}
            options={TYPE_OPTIONS}
            placeholder="请选择"
            disabled={Boolean(fixedType)}
          />
        </FormItem>
      ),
    },
    {
      key: 'workOrderState',
      node: (
        <FormItem label={LABELS.workOrderState}>
          <AppSelect
            value={form.workOrderState}
            onChange={(value) => update('workOrderState', value)}
            options={STATE_OPTIONS}
            placeholder="请选择"
          />
        </FormItem>
      ),
    },
    {
      key: 'responsiblePerson',
      node: (
        <FormItem label={LABELS.responsiblePerson}>
          <AppInput
            value={form.responsiblePerson}
            onChangeText={(value) => update('responsiblePerson', value)}
            placeholder="请输入"
          />
        </FormItem>
      ),
    },
    {
      key: 'operationMan',
      node: (
        <FormItem label={LABELS.operationMan}>
          <AppInput
            value={form.operationMan}
            onChangeText={(value) => update('operationMan', value)}
            placeholder="请输入"
          />
        </FormItem>
      ),
    },
    {
      key: 'actualProcessingStartTime',
      node: (
        <FormItem
          label={LABELS.startTime}
          error={errors.actualProcessingStartTime}
        >
          <DateField
            value={form.actualProcessingStartTime}
            onChange={(value) => update('actualProcessingStartTime', value)}
            mode="datetime"
          />
        </FormItem>
      ),
    },
    {
      key: 'actualProcessingEndTime',
      node: (
        <FormItem label={LABELS.endTime} error={errors.actualProcessingEndTime}>
          <DateField
            value={form.actualProcessingEndTime}
            onChange={(value) => update('actualProcessingEndTime', value)}
            mode="datetime"
          />
        </FormItem>
      ),
    },
    {
      key: 'description',
      node: (
        <FormItem label={LABELS.description}>
          <AppTextArea
            value={form.description}
            onChangeText={(value) => update('description', value)}
            placeholder="请输入"
            numberOfLines={4}
          />
        </FormItem>
      ),
    },
  ]

  const rows: { key: string; node: ReactNode }[][] = []
  for (let index = 0; index < fieldNodes.length; index += columns) {
    rows.push(fieldNodes.slice(index, index + columns))
  }

  const formErrorTitle = formError?.startsWith('保存失败')
    ? '保存失败'
    : '请检查表单'

  return (
    <PageShell title={title}>
      {invalidEditParam ? (
        <YStack width="100%" gap={10}>
          <Alert
            variant="error"
            title="无法编辑"
            message="编辑模式缺少工单 id，请从工单列表进入，或在地址中带上 ?id=工单id&mode=edit。"
          />
          <XStack gap={8} flexWrap="wrap" justify="flex-end">
            <AppButton size="sm" variant="default" onPress={goBack}>
              返回工单列表
            </AppButton>
          </XStack>
        </YStack>
      ) : null}

      {invalidTypeParam ? (
        <Alert
          variant="warning"
          title="参数已忽略"
          message={`工单类型参数「${typeParam}」无效，已忽略该参数。`}
        />
      ) : null}

      {loadError ? (
        <YStack width="100%" gap={10}>
          <Alert
            variant="error"
            title="加载失败"
            message={`无法加载工单详情：${loadError}`}
          />
          <XStack gap={8} flexWrap="wrap" justify="flex-end">
            <AppButton size="sm" variant="default" onPress={reload}>
              重试
            </AppButton>
            <AppButton size="sm" variant="default" onPress={goBack}>
              返回工单列表
            </AppButton>
          </XStack>
        </YStack>
      ) : null}

      {stationError ? (
        <YStack width="100%" gap={10}>
          <Alert
            variant="warning"
            title="电站选项加载失败"
            message={`${stationError}，电站下拉可能为空。`}
          />
          <XStack gap={8} flexWrap="wrap" justify="flex-end">
            <AppButton
              size="sm"
              variant="default"
              onPress={() => void loadStations()}
            >
              重新加载
            </AppButton>
          </XStack>
        </YStack>
      ) : null}

      {formError ? (
        <Alert variant="error" title={formErrorTitle} message={formError} />
      ) : null}

      {notice ? (
        <Alert variant="success" title="保存成功" message={notice} />
      ) : null}

      {loading ? (
        <CardBox p={28} items="center">
          <Spinner size="large" color="$gray9" />
        </CardBox>
      ) : blocked ? null : (
        <CardBox p={cardPadding} gap={20}>
          <YStack width="100%" gap={GRID_GAP_Y}>
            {rows.map((row) => (
              <XStack
                key={row.map((field) => field.key).join('-')}
                width="100%"
                gap={GRID_GAP_X}
                items="flex-start"
              >
                {row.map((field) => (
                  <YStack key={field.key} flex={1} minW={0}>
                    {field.node}
                  </YStack>
                ))}
                {Array.from({ length: columns - row.length }).map((_, index) => (
                  <YStack
                    key={`${row[0]?.key ?? 'row'}-filler-${index}`}
                    flex={1}
                    minW={0}
                  />
                ))}
              </XStack>
            ))}
          </YStack>

          {/* 手机吸底、桌面行内：保存(primary) 在前、返回(default) 在后 */}
          <FormActions>
            <AppButton
              variant="primary"
              onPress={() => void submit()}
              loading={saving}
              disabled={submitDisabled}
            >
              保存
            </AppButton>
            <AppButton variant="default" onPress={goBack} disabled={saving}>
              返回
            </AppButton>
          </FormActions>
        </CardBox>
      )}
    </PageShell>
  )
}
