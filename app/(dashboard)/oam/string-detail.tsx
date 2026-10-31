import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { useLocalSearchParams, useRouter } from 'expo-router'
import { Pressable } from 'react-native'
import { Text, XStack, YStack } from 'tamagui'

import { PageBreadcrumb } from '@/components/PageBreadcrumb'
import { AppInput } from '@/components/form/Input'
import { AppButton } from '@/components/ui/Button'
import { ApiError } from '@/lib/api/client'
import {
  getDictByKey,
  getStringDetail,
  updateStringDetail,
  type StringDetail,
} from '@/lib/api/string-detail'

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

type BaseFieldConfig = {
  key: FormKey
  label: string
  placeholder?: string
}

type NumericFieldConfig = BaseFieldConfig & {
  key: NumericKey
  keyboardType?: 'default' | 'numeric'
  numeric: true
}

type TextFieldConfig = BaseFieldConfig & {
  key: TextKey
  numeric?: false
}

type FieldConfig = NumericFieldConfig | TextFieldConfig

const CAPACITY_FIELDS: FieldConfig[] = [
  { key: 'moduleQuantity', label: '组件数量 (块)', numeric: true },
  { key: 'maxModulePower', label: '组件最大功率 (W)', numeric: true },
  { key: 'stringCapacity', label: '组串容量 (Wp)', numeric: true },
  { key: 'moduleOpenCircuitVoltage', label: '开路电压 (V)', numeric: true },
  { key: 'moduleShortCircuitCurrent', label: '短路电流 (A)', numeric: true },
  { key: 'optimalModuleOperatingVoltage', label: '工作电压 (V)', numeric: true },
  { key: 'optimalModuleOperatingCurrent', label: '工作电流 (A)', numeric: true },
]

const MODULE_FIELDS: FieldConfig[] = [
  { key: 'moduleManufacturer', label: '组件厂家', placeholder: '选填', numeric: false },
  { key: 'moduleModel', label: '组件型号', placeholder: '选填', numeric: false },
  { key: 'cellQuantity', label: '组件电池片数 (片)', numeric: true },
  {
    key: 'gridConnectionDate',
    label: '组件并网日期',
    placeholder: 'YYYY-MM-DD',
    numeric: false,
  },
  { key: 'groupStringOrientation', label: '组串朝向', placeholder: '如 正南', numeric: false },
  { key: 'northSouthSlope', label: '南北坡', placeholder: '选填', numeric: false },
]

const EFFICIENCY_FIELDS: FieldConfig[] = [
  { key: 'fillFactor', label: '填充因子 (%)', numeric: true },
  { key: 'nominalModuleEfficiency', label: '标称组件转换效率 (%)', numeric: true },
  { key: 'moduleDegradationRateInFirstYear', label: '组件首年衰减率 (%)', numeric: true },
  { key: 'moduleDegradationRateFromSecondYear', label: '组件逐年衰减率 (%)', numeric: true },
  {
    key: 'maxPowerTemperatureCoefficient',
    label: '最大功率温度系数 (%)',
    keyboardType: 'default',
    numeric: true,
  },
  {
    key: 'openCircuitVoltageTemperatureCoefficient',
    label: '开路电压温度系数 (%)',
    keyboardType: 'default',
    numeric: true,
  },
  {
    key: 'shortCircuitCurrentTemperatureCoefficient',
    label: '短路电流温度系数 (%)',
    keyboardType: 'default',
    numeric: true,
  },
]

const ALL_FIELDS: FieldConfig[] = [...CAPACITY_FIELDS, ...MODULE_FIELDS, ...EFFICIENCY_FIELDS]

const NUMERIC_FIELDS = ALL_FIELDS.filter(
  (field): field is NumericFieldConfig => field.numeric === true
)

const TEXT_FIELDS = ALL_FIELDS.filter(
  (field): field is TextFieldConfig => field.numeric !== true
)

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

function display(value: unknown, fallback = '-') {
  if (value === null || value === undefined || value === '') return fallback
  return String(value)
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

function Chip({
  active,
  label,
  onPress,
}: {
  active: boolean
  label: string
  onPress: () => void
}) {
  return (
    <Pressable onPress={onPress}>
      <YStack
        px={12}
        py={8}
        rounded={8}
        borderWidth={1}
        borderColor={(active ? '$blue9' : '$borderColor') as any}
        bg={(active ? '$blue3' : '$background') as any}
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

function FormField({
  field,
  onChangeText,
  value,
}: {
  field: FieldConfig
  onChangeText: (text: string) => void
  value: string
}) {
  return (
    <Field label={field.label}>
      <AppInput
        value={value}
        onChangeText={onChangeText}
        placeholder={field.placeholder}
        keyboardType={field.numeric ? (field.keyboardType ?? 'numeric') : 'default'}
      />
    </Field>
  )
}

function Section({
  children,
  subtitle,
  title,
}: {
  children: ReactNode
  subtitle?: string
  title: string
}) {
  return (
    <YStack
      rounded={14}
      borderWidth={1}
      borderColor="$borderColor"
      bg="$backgroundStrong"
      p={18}
      gap={14}
    >
      <YStack gap={2}>
        <Text fontSize={16} fontWeight="600" color="$color">
          {title}
        </Text>
        {subtitle ? (
          <Text fontSize={12} color="$gray10">
            {subtitle}
          </Text>
        ) : null}
      </YStack>
      {children}
    </YStack>
  )
}

function InfoRow({ label, value }: { label: string; value: string }) {
  return (
    <XStack gap={12} py={6} borderBottomWidth={1} borderColor="$borderColor">
      <Text width={180} fontSize={13} color="$gray10">
        {label}
      </Text>
      <Text flex={1} minW={0} fontSize={13} color="$color">
        {value}
      </Text>
    </XStack>
  )
}

export default function StringDetailPage() {
  const router = useRouter()
  const params = useLocalSearchParams<{ id?: string | string[] }>()
  const routeId = Array.isArray(params.id) ? (params.id[0] ?? '') : (params.id ?? '')

  const [detail, setDetail] = useState<null | StringDetail>(null)
  const [form, setForm] = useState<FormState>(EMPTY_FORM)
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
        if (!cancelled) setError(describeError(err, '加载组串详情失败'))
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
    textEdits.moduleType = form.moduleType.trim()
    textEdits.remark = form.remark.trim()

    setSaving(true)
    try {
      const payload: StringDetail = { ...detail, ...numericEdits, ...textEdits }
      const result = await updateStringDetail(payload)
      const message =
        typeof result === 'string' && result.trim() ? result.trim() : '保存成功'
      setDetail(payload)
      setNotice(message)
    } catch (err) {
      setError(describeError(err, '保存失败'))
    } finally {
      setSaving(false)
    }
  }, [detail, form])

  const renderField = (field: FieldConfig) => (
    <FormField
      key={field.key}
      field={field}
      value={form[field.key]}
      onChangeText={(value) => update(field.key, value)}
    />
  )

  return (
    <YStack gap={20} width="100%">
      <PageBreadcrumb pageTitle="组串详情"  hideTitle />

      <XStack justify="space-between" items="flex-end" gap={12} flexWrap="wrap">
        <YStack gap={4}>
          <Text fontSize={24} fontWeight="700" color="$color" letterSpacing={-0.4}>
            组串详情
          </Text>
          <Text fontSize={13} color="$gray10">
            {detail
              ? `${display(detail.deviceName, '未知设备')} · SN ${display(detail.sn)} · 组串 ${display(detail.pvIndex)}`
              : routeId
                ? `ID ${routeId}`
                : '缺少组串 ID'}
          </Text>
        </YStack>
        <XStack gap={8} flexWrap="wrap">
          <AppButton size="sm" variant="outline" onPress={() => router.back()}>
            返回
          </AppButton>
          <AppButton
            size="sm"
            variant="outline"
            disabled={!detail || loading || saving}
            onPress={() => setReloadToken((token) => token + 1)}
          >
            重置
          </AppButton>
          <AppButton
            size="sm"
            disabled={!detail || loading || saving}
            onPress={() => void save()}
          >
            {saving ? '保存中…' : '保存'}
          </AppButton>
        </XStack>
      </XStack>

      {error ? (
        <YStack rounded={10} borderWidth={1} borderColor="$red7" bg="$red2" px={14} py={10}>
          <Text fontSize={13} color="$red10">
            {error}
          </Text>
        </YStack>
      ) : null}

      {notice ? (
        <YStack rounded={10} borderWidth={1} borderColor="$green7" bg="$green2" px={14} py={10}>
          <Text fontSize={13} color="$green10">
            {notice}
          </Text>
        </YStack>
      ) : null}

      {loading ? (
        <Text fontSize={13} color="$gray10">
          加载中…
        </Text>
      ) : !detail ? (
        <YStack
          rounded={14}
          borderWidth={1}
          borderColor="$borderColor"
          bg="$backgroundStrong"
          p={28}
          items="center"
          gap={10}
        >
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
              <AppButton
                size="sm"
                variant="outline"
                onPress={() => setReloadToken((token) => token + 1)}
              >
                重试
              </AppButton>
            ) : null}
            <AppButton size="sm" variant="outline" onPress={() => router.back()}>
              返回组串信息
            </AppButton>
          </XStack>
        </YStack>
      ) : (
        <>
          <Section title="基础信息" subtitle="设备标识来自接口，不可修改">
            <XStack flexWrap="wrap" gap={14}>
              <Field label="设备名">
                <AppInput value={display(detail.deviceName, '')} disabled />
              </Field>
              <Field label="电站">
                <AppInput value={display(detail.siteName, '')} disabled />
              </Field>
              <Field label="SN">
                <AppInput value={display(detail.sn, '')} disabled />
              </Field>
              <Field label="组串">
                <AppInput value={display(detail.pvIndex, '')} disabled />
              </Field>
              {isDisplayValue(detail.pvType) ? (
                <Field label="运维可行性">
                  <AppInput
                    value={
                      pvTypeLabels[String(detail.pvType)] ?? String(detail.pvType ?? '')
                    }
                    disabled
                  />
                </Field>
              ) : null}
            </XStack>
          </Section>

          <Section title="组串与组件参数" subtitle="数值项留空时保存为 null">
            <XStack flexWrap="wrap" gap={14}>
              {CAPACITY_FIELDS.map(renderField)}
            </XStack>
          </Section>

          <Section title="组件信息">
            <YStack gap={14}>
              <XStack flexWrap="wrap" gap={14}>
                {MODULE_FIELDS.map(renderField)}
              </XStack>
              <YStack gap={6}>
                <Text fontSize={12} color="$gray10">
                  组件类型
                </Text>
                <XStack gap={8} flexWrap="wrap">
                  <Chip
                    active={form.moduleType === ''}
                    label="未设置"
                    onPress={() => update('moduleType', '')}
                  />
                  {MODULE_TYPE_OPTIONS.map((option) => (
                    <Chip
                      key={option.value}
                      active={form.moduleType === option.value}
                      label={option.label}
                      onPress={() => update('moduleType', option.value)}
                    />
                  ))}
                </XStack>
              </YStack>
            </YStack>
          </Section>

          <Section title="效率与衰减">
            <XStack flexWrap="wrap" gap={14}>
              {EFFICIENCY_FIELDS.map(renderField)}
            </XStack>
          </Section>

          <Section title="备注">
            <Field label="备注">
              <AppInput
                value={form.remark}
                onChangeText={(value) => update('remark', value)}
                placeholder="选填"
              />
            </Field>
          </Section>

          {extraEntries.length > 0 ? (
            <Section
              title="其他返回字段"
              subtitle="接口返回但本页无专用输入项，仅展示；保存时随详情原样回传。"
            >
              <YStack>
                {extraEntries.map((entry) => (
                  <InfoRow key={entry.key} label={entry.label} value={entry.value} />
                ))}
              </YStack>
            </Section>
          ) : null}

          <XStack gap={8} justify="flex-end" width="100%">
            <AppButton variant="outline" size="md" onPress={() => router.back()}>
              取消
            </AppButton>
            <AppButton
              size="md"
              disabled={saving || loading}
              onPress={() => void save()}
            >
              {saving ? '保存中…' : '保存'}
            </AppButton>
          </XStack>
        </>
      )}
    </YStack>
  )
}
