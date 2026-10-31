import { useCallback, useEffect, useMemo, useState } from 'react'
import { useLocalSearchParams, useRouter } from 'expo-router'
import { useWindowDimensions } from 'react-native'
import { Spinner, Text, XStack, YStack } from 'tamagui'

import { PageShell } from '@/components/PageShell'
import { CardBox } from '@/components/kit/TableShell'
import { Descriptions, type DescriptionItem } from '@/components/kit/Descriptions'
import { FormItem } from '@/components/kit/FormItem'
import { DateField } from '@/components/kit/DateField'
import { Alert } from '@/components/ui/Alert'
import { AppButton } from '@/components/ui/Button'
import { AppInput } from '@/components/form/Input'
import { AppSelect } from '@/components/form/Select'
import { ApiError } from '@/lib/api/client'
import {
  getDictByKey,
  getStringDetail,
  updateStringDetail,
  type StringDetail,
} from '@/lib/api/string-detail'

/**
 * 组串详情 —— 结构对齐 aofeine-yz `oam/powerstation/string/edit.vue`：
 * Page（标题 + 返回/编辑）→ 「组串详情」卡（字段 label / 数值单位 / 顺序同
 * 参考页，视图态用 Descriptions 分组，编辑态换 FormItem）→ 底部 重置 / 提交。
 */

/** 与原站 edit.vue 的 MODULE_TYPE_OPTIONS 一致。 */
const MODULE_TYPE_OPTIONS = [
  { label: '多晶', value: '多晶' },
  { label: '单晶', value: '单晶' },
  { label: '叠瓦', value: '叠瓦' },
  { label: 'P型双面', value: 'P型双面' },
  { label: 'N型双面', value: 'N型双面' },
]

type NumericKey =
  | 'cellQuantity'
  | 'fillFactor'
  | 'maxModulePower'
  | 'maxPowerTemperatureCoefficient'
  | 'moduleDegradationRateFromSecondYear'
  | 'moduleDegradationRateInFirstYear'
  | 'moduleOpenCircuitVoltage'
  | 'moduleQuantity'
  | 'moduleShortCircuitCurrent'
  | 'nominalModuleEfficiency'
  | 'openCircuitVoltageTemperatureCoefficient'
  | 'optimalModuleOperatingCurrent'
  | 'optimalModuleOperatingVoltage'
  | 'shortCircuitCurrentTemperatureCoefficient'
  | 'stringCapacity'

type TextKey =
  | 'gridConnectionDate'
  | 'groupStringOrientation'
  | 'moduleManufacturer'
  | 'moduleModel'
  | 'moduleType'
  | 'northSouthSlope'
  | 'remark'

type FormKey = NumericKey | TextKey

type FormState = Record<FormKey, string>

const EMPTY_FORM: FormState = {
  cellQuantity: '',
  fillFactor: '',
  gridConnectionDate: '',
  groupStringOrientation: '',
  maxModulePower: '',
  maxPowerTemperatureCoefficient: '',
  moduleDegradationRateFromSecondYear: '',
  moduleDegradationRateInFirstYear: '',
  moduleManufacturer: '',
  moduleModel: '',
  moduleOpenCircuitVoltage: '',
  moduleQuantity: '',
  moduleShortCircuitCurrent: '',
  moduleType: '',
  nominalModuleEfficiency: '',
  northSouthSlope: '',
  openCircuitVoltageTemperatureCoefficient: '',
  optimalModuleOperatingCurrent: '',
  optimalModuleOperatingVoltage: '',
  remark: '',
  shortCircuitCurrentTemperatureCoefficient: '',
  stringCapacity: '',
}

const FORM_KEYS = Object.keys(EMPTY_FORM) as FormKey[]

type FieldKind = 'date' | 'numeric' | 'select' | 'text'

type FieldConfig = {
  key: FormKey
  label: string
  kind: FieldKind
  /** 温度系数允许负号，用普通键盘。 */
  signed?: boolean
}

/**
 * 字段顺序与 edit.vue 的 `string-edit-grid` 完全一致；`组件数量(块)` / `备注`
 * 为目标页原有可编辑项（参考页表单未列出），保留在末尾以不丢能力。
 */
const EDIT_FIELDS: FieldConfig[] = [
  { key: 'stringCapacity', label: '组串容量(Wp)', kind: 'numeric' },
  { key: 'maxModulePower', label: '组件最大功率(W)', kind: 'numeric' },
  { key: 'optimalModuleOperatingCurrent', label: '最大电流(A)', kind: 'numeric' },
  { key: 'optimalModuleOperatingVoltage', label: '最大电压(V)', kind: 'numeric' },
  { key: 'moduleOpenCircuitVoltage', label: '开路电压(V)', kind: 'numeric' },
  { key: 'moduleShortCircuitCurrent', label: '短路电流(A)', kind: 'numeric' },
  {
    key: 'maxPowerTemperatureCoefficient',
    label: '最大功率的温度系数 (%)',
    kind: 'numeric',
    signed: true,
  },
  {
    key: 'openCircuitVoltageTemperatureCoefficient',
    label: '开路电压的温度系数 (%)',
    kind: 'numeric',
    signed: true,
  },
  {
    key: 'shortCircuitCurrentTemperatureCoefficient',
    label: '短路电流(Isc)的温度系数 (%)',
    kind: 'numeric',
    signed: true,
  },
  { key: 'moduleType', label: '组件类型', kind: 'select' },
  { key: 'moduleManufacturer', label: '组件厂家', kind: 'text' },
  { key: 'moduleModel', label: '组件型号', kind: 'text' },
  { key: 'cellQuantity', label: '组件电池片数(片)', kind: 'numeric' },
  { key: 'gridConnectionDate', label: '组件并网日期', kind: 'date' },
  { key: 'moduleDegradationRateInFirstYear', label: '组件首年衰减率(%)', kind: 'numeric' },
  { key: 'moduleDegradationRateFromSecondYear', label: '组件逐年衰减率(%)', kind: 'numeric' },
  { key: 'fillFactor', label: '填充因子(%)', kind: 'numeric' },
  { key: 'nominalModuleEfficiency', label: '标称组件转换效率(%)', kind: 'numeric' },
  { key: 'groupStringOrientation', label: '组串朝向', kind: 'text' },
  { key: 'northSouthSlope', label: '南北坡', kind: 'text' },
  { key: 'moduleQuantity', label: '组件数量(块)', kind: 'numeric' },
  { key: 'remark', label: '备注', kind: 'text' },
]

const NUMERIC_FIELDS = EDIT_FIELDS.filter(
  (field): field is FieldConfig & { key: NumericKey } => field.kind === 'numeric'
)

/** 文本/下拉字段（日期单独校验，不在此列）。 */
const TEXT_FIELDS = EDIT_FIELDS.filter(
  (field): field is FieldConfig & { key: TextKey } =>
    field.kind !== 'numeric' && field.kind !== 'date'
)

const labelOf = (key: FormKey) => EDIT_FIELDS.find((field) => field.key === key)?.label ?? key

/** 参考页基础信息区（只读）。 */
const READONLY_FIELDS: Array<{ key: 'deviceName' | 'pvIndex' | 'siteName' | 'sn'; label: string }> = [
  { key: 'deviceName', label: '设备名' },
  { key: 'siteName', label: '电站' },
  { key: 'sn', label: 'sn' },
  { key: 'pvIndex', label: '组串' },
]

/** 视图态 Descriptions 分组（label 与参考页表单一致）。 */
const VIEW_GROUPS: Array<{ title: string; keys: FormKey[] }> = [
  {
    title: '组串与组件参数',
    keys: [
      'stringCapacity',
      'maxModulePower',
      'optimalModuleOperatingCurrent',
      'optimalModuleOperatingVoltage',
      'moduleOpenCircuitVoltage',
      'moduleShortCircuitCurrent',
      'moduleQuantity',
    ],
  },
  {
    title: '温度系数',
    keys: [
      'maxPowerTemperatureCoefficient',
      'openCircuitVoltageTemperatureCoefficient',
      'shortCircuitCurrentTemperatureCoefficient',
    ],
  },
  {
    title: '组件信息',
    keys: [
      'moduleType',
      'moduleManufacturer',
      'moduleModel',
      'cellQuantity',
      'gridConnectionDate',
      'groupStringOrientation',
      'northSouthSlope',
    ],
  },
  {
    title: '效率与衰减',
    keys: [
      'moduleDegradationRateInFirstYear',
      'moduleDegradationRateFromSecondYear',
      'fillFactor',
      'nominalModuleEfficiency',
    ],
  },
  { title: '备注', keys: ['remark'] },
]

/** 表单字段之外、接口仍会返回的字段：只读展示，保存时随详情原样回传。 */
const KNOWN_KEYS = new Set<string>([
  ...FORM_KEYS,
  'deviceName',
  'id',
  'id2',
  'pvIndex',
  'pvType',
  'siteName',
  'sn',
])

const EXTRA_LABELS: Record<string, string> = {
  coefficient: '系数',
  maxWorkTemperature: '最高工作温度',
  minWorkTemperature: '最低工作温度',
}

type EditItem = FieldConfig | { key: (typeof READONLY_FIELDS)[number]['key']; kind: 'readonly'; label: string }

function isNil(value: unknown) {
  return value === '' || value === null || value === undefined
}

function display(value: unknown, fallback = '-') {
  return isNil(value) ? fallback : String(value)
}

function chunk<T>(list: T[], size: number): T[][] {
  const rows: T[][] = []
  for (let index = 0; index < list.length; index += size) {
    rows.push(list.slice(index, index + size))
  }
  return rows
}

function normalizeDateText(value: unknown) {
  if (value === null || value === undefined) return ''
  const text = String(value).trim()
  const match = /^(\d{4}-\d{2}-\d{2})/.exec(text)
  return match?.[1] ?? text
}

function isValidDateText(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const date = new Date(`${value}T00:00:00Z`)
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value
}

function parseNumberValue(text: string): { ok: false } | { ok: true; value: null | number } {
  const trimmed = text.trim()
  if (!trimmed) return { ok: true, value: null }
  const parsed = Number(trimmed)
  if (!Number.isFinite(parsed)) return { ok: false }
  return { ok: true, value: parsed }
}

function formFromDetail(detail: StringDetail): FormState {
  const next = { ...EMPTY_FORM }
  for (const key of FORM_KEYS) {
    const value = detail[key]
    next[key] = value === null || value === undefined ? '' : String(value)
  }
  next.gridConnectionDate = normalizeDateText(detail.gridConnectionDate)
  return next
}

function isDisplayValue(value: unknown) {
  if (typeof value === 'string') return value.trim() !== ''
  if (typeof value === 'number') return Number.isFinite(value)
  return typeof value === 'boolean'
}

function describeError(err: unknown, fallback: string) {
  if (err instanceof ApiError) {
    if (err.code === 401 || err.status === 401) return '登录已过期，请重新登录'
    if (err.code === 500 || err.status >= 500) {
      return `服务异常（${err.status || err.code}）：${err.message}`
    }
    return err.message || fallback
  }
  return err instanceof Error ? err.message : fallback
}

export default function StringDetailPage() {
  const router = useRouter()
  const params = useLocalSearchParams<{ id?: string | string[] }>()
  const routeId = Array.isArray(params.id) ? (params.id[0] ?? '') : (params.id ?? '')
  const { width } = useWindowDimensions()
  const wide = width >= 1100

  const [detail, setDetail] = useState<null | StringDetail>(null)
  const [form, setForm] = useState<FormState>(EMPTY_FORM)
  const [editing, setEditing] = useState(false)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<null | string>(null)
  const [notice, setNotice] = useState<null | string>(null)
  const [reloadToken, setReloadToken] = useState(0)
  const [pvTypeLabels, setPvTypeLabels] = useState<Record<string, string>>({})

  const update = (key: FormKey, value: string) =>
    setForm((prev) => {
      const next = { ...prev }
      next[key] = value
      return next
    })

  useEffect(() => {
    if (!routeId) {
      setDetail(null)
      setError('缺少组串 ID（请从组串信息页进入）')
      setLoading(false)
      return
    }

    let cancelled = false
    setLoading(true)
    setError(null)
    setNotice(null)
    setEditing(false)

    void (async () => {
      try {
        const data = await getStringDetail(routeId)
        if (cancelled) return
        if (!data || !data.id) {
          setDetail(null)
          setError('未找到组串详情')
          return
        }
        setDetail(data)
        setForm(formFromDetail(data))
        if (typeof data.pvType === 'string' && data.pvType.trim()) {
          void (async () => {
            try {
              const dict = await getDictByKey('pv_type')
              if (cancelled) return
              const labels: Record<string, string> = {}
              for (const item of dict?.valueList ?? []) {
                if (item?.code && item?.desc) labels[item.code] = item.desc
              }
              setPvTypeLabels(labels)
            } catch {
              // 字典不可用时回退展示 pvType 原始 code
            }
          })()
        }
      } catch (err) {
        if (!cancelled) {
          setDetail(null)
          setError(describeError(err, '加载组串详情失败'))
        }
      } finally {
        if (!cancelled) setLoading(false)
      }
    })()

    return () => {
      cancelled = true
    }
  }, [reloadToken, routeId])

  const extraEntries = useMemo(() => {
    if (!detail) return []
    return Object.entries(detail)
      .filter(([key, value]) => !KNOWN_KEYS.has(key) && isDisplayValue(value))
      .map(([key, value]) => ({
        key,
        label: EXTRA_LABELS[key] ?? key,
        value: String(value),
      }))
  }, [detail])

  const save = useCallback(async () => {
    if (!detail) {
      setError('组串详情尚未加载，无法保存')
      return
    }

    setError(null)
    setNotice(null)

    const numericEdits: Partial<Record<NumericKey, null | number>> = {}
    for (const field of NUMERIC_FIELDS) {
      const parsed = parseNumberValue(form[field.key])
      if (!parsed.ok) {
        setError(`${field.label}需填写数字`)
        return
      }
      numericEdits[field.key] = parsed.value
    }

    const dateText = form.gridConnectionDate.trim()
    if (dateText && !isValidDateText(dateText)) {
      setError('组件并网日期格式应为 YYYY-MM-DD，例如 2024-06-01')
      return
    }

    const textEdits: Partial<Record<TextKey, null | string>> = {}
    for (const field of TEXT_FIELDS) {
      textEdits[field.key] = form[field.key].trim()
    }
    textEdits.gridConnectionDate = dateText || null

    setSaving(true)
    try {
      const payload: StringDetail = { ...detail, ...numericEdits, ...textEdits }
      const result = await updateStringDetail(payload)
      const message = typeof result === 'string' && result.trim() ? result.trim() : '保存成功'
      setDetail(payload)
      setNotice(message)
      setEditing(false)
    } catch (err) {
      setError(describeError(err, '保存失败'))
    } finally {
      setSaving(false)
    }
  }, [detail, form])

  const goBack = useCallback(() => {
    if (router.canGoBack()) router.back()
    else router.replace('/oam/string')
  }, [router])

  const startEdit = () => {
    if (!detail) return
    setError(null)
    setNotice(null)
    setForm(formFromDetail(detail))
    setEditing(true)
  }

  const cancelEdit = () => {
    if (detail) setForm(formFromDetail(detail))
    setError(null)
    setEditing(false)
  }

  const resetEdit = () => {
    if (detail) setForm(formFromDetail(detail))
    setError(null)
    setNotice(null)
  }

  const headerExtra = (
    <>
      <AppButton size="sm" variant="default" onPress={goBack}>
        返回
      </AppButton>
      {editing ? (
        <AppButton size="sm" variant="default" onPress={cancelEdit} disabled={saving}>
          取消
        </AppButton>
      ) : (
        <AppButton
          size="sm"
          variant="primary"
          onPress={startEdit}
          disabled={!detail || loading || saving}
        >
          编辑
        </AppButton>
      )}
    </>
  )

  const basicItems: DescriptionItem[] = detail
    ? [
        ...READONLY_FIELDS.map((field) => ({
          label: field.label,
          value: display(detail[field.key]),
        })),
        ...(isDisplayValue(detail.pvType)
          ? [
              {
                label: '运维可行性',
                value: pvTypeLabels[String(detail.pvType)] ?? String(detail.pvType),
              },
            ]
          : []),
      ]
    : []

  const groupItems = (keys: FormKey[]): DescriptionItem[] =>
    detail
      ? keys.map((key) => ({
          label: labelOf(key),
          value: display(detail[key]),
        }))
      : []

  const editItems: EditItem[] = [
    ...READONLY_FIELDS.map((field) => ({ ...field, kind: 'readonly' as const })),
    ...EDIT_FIELDS,
  ]

  const renderControl = (item: EditItem) => {
    if (item.kind === 'readonly') {
      return <AppInput value={detail ? display(detail[item.key], '') : ''} disabled />
    }

    if (item.kind === 'select') {
      return (
        <AppSelect
          options={MODULE_TYPE_OPTIONS}
          value={form[item.key]}
          onChange={(value) => update(item.key, value)}
          placeholder="请选择"
          allowClear
        />
      )
    }

    if (item.kind === 'date') {
      return (
        <DateField
          value={form.gridConnectionDate}
          onChange={(value) => update('gridConnectionDate', value)}
          mode="date"
          placeholder="请选择日期"
        />
      )
    }

    return (
      <AppInput
        value={form[item.key]}
        onChangeText={(value) => update(item.key, value)}
        keyboardType={item.kind === 'numeric' && !item.signed ? 'numeric' : 'default'}
      />
    )
  }

  return (
    <PageShell
      title="组串详情"
      description={
        detail
          ? `${display(detail.deviceName, '未知设备')} · SN ${display(detail.sn)} · 组串 ${display(detail.pvIndex)}`
          : routeId
            ? `ID ${routeId}`
            : '缺少组串 ID'
      }
      extra={headerExtra}
    >
      {error ? (
        <Alert variant="error" title={editing ? '保存失败' : '加载失败'} message={error} />
      ) : null}

      {notice ? <Alert variant="success" title="提示" message={notice} /> : null}

      {loading ? (
        <YStack width="100%" items="center" py={40}>
          <Spinner size="large" color="$gray9" />
        </YStack>
      ) : !detail ? (
        <CardBox p={28} gap={10} items="center">
          <Text fontSize={14} color="$gray10">
            {error ? '组串详情暂不可用' : '未找到组串详情'}
          </Text>
          <Text fontSize={12} color="$gray10">
            {error
              ? '可稍后重试，或返回组串信息页重新进入。'
              : '请确认链接中的 id 是否正确，或返回组串信息页重新进入。'}
          </Text>
          <XStack gap={8}>
            {routeId ? (
              <AppButton size="sm" variant="default" onPress={() => setReloadToken((t) => t + 1)}>
                重试
              </AppButton>
            ) : null}
            <AppButton size="sm" variant="default" onPress={goBack}>
              返回组串信息
            </AppButton>
          </XStack>
        </CardBox>
      ) : editing ? (
        <>
          <CardBox p={24} gap={20}>
            <Text fontSize={16} fontWeight="600" color="$color">
              组串详情
            </Text>

            <YStack width="100%" gap={16}>
              {chunk(editItems, wide ? 2 : 1).map((row, rowIndex) => (
                <XStack
                  key={`edit-row-${rowIndex}`}
                  width="100%"
                  gap={wide ? 48 : 16}
                  items="flex-start"
                >
                  {row.map((item) => (
                    <YStack key={item.key} flex={1} minW={0}>
                      <FormItem label={item.label} horizontal={wide} labelWidth={200}>
                        {renderControl(item)}
                      </FormItem>
                    </YStack>
                  ))}
                  {wide && row.length === 1 ? <YStack flex={1} /> : null}
                </XStack>
              ))}
            </YStack>
          </CardBox>

          <XStack width="100%" justify="center" items="center" gap={12}>
            <AppButton variant="default" onPress={resetEdit} disabled={saving}>
              重置
            </AppButton>
            <AppButton
              variant="primary"
              onPress={() => void save()}
              loading={saving}
              disabled={saving || loading}
            >
              提交
            </AppButton>
          </XStack>
        </>
      ) : (
        <>
          <CardBox p={24} gap={16}>
            <Text fontSize={16} fontWeight="600" color="$color">
              基础信息
            </Text>
            <Descriptions items={basicItems} columns={2} />
          </CardBox>

          {VIEW_GROUPS.map((group) => (
            <CardBox key={group.title} p={24} gap={16}>
              <Text fontSize={16} fontWeight="600" color="$color">
                {group.title}
              </Text>
              <Descriptions items={groupItems(group.keys)} columns={2} />
            </CardBox>
          ))}

          {extraEntries.length > 0 ? (
            <CardBox p={24} gap={16}>
              <Text fontSize={16} fontWeight="600" color="$color">
                其他字段
              </Text>
              <Descriptions
                items={extraEntries.map((entry) => ({
                  label: entry.label,
                  value: entry.value,
                }))}
                columns={2}
              />
            </CardBox>
          ) : null}
        </>
      )}
    </PageShell>
  )
}
