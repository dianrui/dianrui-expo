import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useLocalSearchParams, useRouter } from 'expo-router'
import { Platform, useWindowDimensions } from 'react-native'
import { Spinner, Text, XStack, YStack } from 'tamagui'

import { PageShell } from '@/components/PageShell'
import { FormActions } from '@/components/kit/FormActions'
import { useUnsavedGuard } from '@/components/kit/useUnsavedGuard'
import { useScrollControl } from '@/context/ScrollControlContext'
import { CardBox } from '@/components/kit/TableShell'
import { FormItem } from '@/components/kit/FormItem'
import { DateField } from '@/components/kit/DateField'
import { AppInput } from '@/components/form/Input'
import { AppSelect } from '@/components/form/Select'
import { AppTextArea } from '@/components/form/TextArea'
import { RadioGroupField } from '@/components/form/Radio'
import { AppButton } from '@/components/ui/Button'
import {
  addStation,
  getStationCategories,
  getStationDetail,
  updateStation,
  type StationCategory,
  type StationPayload,
} from '@/lib/api/station'

/**
 * 电站新增 / 编辑页 —— 结构对齐 aofeine-yz `oam/powerstation/station/edit.vue`：
 * Page(标题) → 单张表单卡（参考页无分组标题、零新增，layout="horizontal" label-col 92）
 * → 底部操作条（保存 primary / 返回 default，参考页在卡片底部）。
 *
 * 字段顺序与参考页 schema 完全一致：
 * 能源公司（仅编辑，只读）· 电站名称* · 电站类型 · 所在地区 · 负责人 · 手机号码
 * · 业主名 · 业主电话 · 装机容量 · 投资总额 · 建站时间 · 发电模式 · 电站类别
 * · 并网点电压 · 经度 · 纬度 · 详细地址（整行 Textarea）。
 *
 * 有意偏差：参考页表单为 vertical + 1/2/4 列，本页按作业书要求改为横排
 * label（92px）+ 1/2/3 列，避免 4 列时控件被 label 挤压。
 *
 * 只读态（`mode=look`）不显示保存，改为页头右上角「编辑」按钮，点击即切回编辑态。
 */

/** AntD 默认 label-col，与参考项 labelWidth 一致 */
const LABEL_WIDTH = 92
/** 卡片内响应式列间距 / 行间距，同 §3 表单栅格 */
const GRID_GAP_X = 24
const GRID_GAP_Y = 16
/** CardBox 内边距，参考页 `p-4`（桌面 24） */
const CARD_PADDING = 24

const TYPE_OPTIONS = [
  { label: '集中式', value: 'Centralization' },
  { label: '分布式', value: 'Distributed' },
]

/** 对齐参考页 `station.enum.powergenerationmode` */
const MODE_OPTIONS = [
  { label: '自发自用余电上网', value: 'UserInternet' },
  { label: '自用', value: 'Use' },
  { label: '全额上网', value: 'Internet' },
]

/** 参考页并网点电压：接口存 `_380V`，页面展示 `380V` */
const VOLTAGE_OPTIONS = ['220V', '380V', '10kV', '35kV', '100kV'].map((value) => ({
  label: value,
  value: `_${value}`,
}))

type FormState = {
  address: string
  builddate: string
  chargeperson: string
  contactOwner: string
  contactPhone: string
  gridsupplypointvoltage: string
  installcapacity: string
  investmentTotal: string
  latitude: string
  longitude: string
  name: string
  phone: string
  powergenerationmode: string
  powerstationcategory: string
  powerstationtype: string
  provincecitydistrict: string
  settlementorganizationname: string
}

const EMPTY: FormState = {
  address: '',
  builddate: '',
  chargeperson: '',
  contactOwner: '',
  contactPhone: '',
  gridsupplypointvoltage: '_380V',
  installcapacity: '',
  investmentTotal: '',
  latitude: '',
  longitude: '',
  name: '',
  phone: '',
  powergenerationmode: 'Internet',
  powerstationcategory: '',
  powerstationtype: 'Centralization',
  provincecitydistrict: '',
  settlementorganizationname: '',
}

function normalizeVoltage(value?: null | string) {
  if (!value) return '_380V'
  if (VOLTAGE_OPTIONS.some((item) => item.value === value)) return value
  const prefixed = `_${value}`
  return VOLTAGE_OPTIONS.some((item) => item.value === prefixed) ? prefixed : value
}

/**
 * AntD `InputNumber` 行为的轻量替代：过滤非法字符，`precision` 限制小数位。
 * 参考页仅对经度/纬度设置 precision 6。
 */
function numericText(text: string, precision?: number) {
  const cleaned = text.replace(/[^0-9.]/g, '')
  if (!/\d/.test(cleaned)) return ''
  const [head, ...tail] = cleaned.split('.')
  if (tail.length === 0) return head
  const decimals = tail.join('')
  return `${head}.${precision == null ? decimals : decimals.slice(0, precision)}`
}

/** 详情里的数字/字符串数值 → 表单文本，保留 0 值 */
function textOf(value?: null | number | string) {
  return value === null || value === undefined ? '' : String(value)
}

/** 参考页 `grid-cols-1 md:grid-cols-2 xl:grid-cols-4`，横排 label 下取 1 / 2 / 3 列 */
function useGridColumns() {
  const { width } = useWindowDimensions()
  return width >= 1280 ? 3 : width >= 768 ? 2 : 1
}

function chunkFields(
  fields: { key: string; node: ReactNode }[],
  columns: number
): { key: string; node: ReactNode }[][] {
  const rows: { key: string; node: ReactNode }[][] = []
  for (let index = 0; index < fields.length; index += columns) {
    rows.push(fields.slice(index, index + columns))
  }
  return rows
}

export default function StationEditPage() {
  const router = useRouter()
  const { id, mode } = useLocalSearchParams<{ id?: string; mode?: string }>()
  const routeId = String(id ?? '0')
  const editing = routeId !== '0'
  /** 源站「查看」进入本页时带 mode=look：字段只读、隐藏保存 */
  const look = mode === 'look' && editing

  const scroll = useScrollControl()
  const nameRef = useRef<{ focus: () => void }>(null)
  const chargeRef = useRef<{ focus: () => void }>(null)
  const phoneRef = useRef<{ focus: () => void }>(null)
  const contactPhoneRef = useRef<{ focus: () => void }>(null)
  const [form, setForm] = useState<FormState>(EMPTY)
  const [categories, setCategories] = useState<StationCategory[]>([])
  const [loading, setLoading] = useState(editing)
  const [saving, setSaving] = useState(false)
  const bypassLeaveRef = useRef(false)
  const snapshotRef = useRef('')
  const [error, setError] = useState<null | string>(null)
  const [nameError, setNameError] = useState<null | string>(null)
  const columns = useGridColumns()

  const update = (key: keyof FormState, value: string) => {
    setForm((prev) => ({ ...prev, [key]: value }))
  }

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      try {
        const list = await getStationCategories()
        if (!cancelled) setCategories(list ?? [])
      } catch {
        // 电站类别选项加载失败时保留空下拉，不阻塞信息回显（同参考页）
      }
      if (!editing) {
        if (!cancelled) setLoading(false)
        return
      }
      try {
        const detail = await getStationDetail(routeId)
        if (cancelled) return
        if (!detail || !detail.uuid) {
          setError('加载电站信息失败！')
          return
        }
        setForm({
          address: detail.address ?? '',
          builddate: detail.builddate ?? '',
          chargeperson: detail.chargeperson ?? '',
          contactOwner: detail.contactOwner ?? '',
          contactPhone: detail.contactPhone ?? '',
          gridsupplypointvoltage: normalizeVoltage(detail.gridsupplypointvoltage),
          installcapacity: textOf(detail.installcapacity),
          investmentTotal: textOf(detail.investmentTotal),
          latitude: textOf(detail.latitude),
          longitude: textOf(detail.longitude),
          name: detail.name ?? '',
          phone: detail.phone ?? '',
          powergenerationmode: detail.powergenerationmode ?? 'Internet',
          powerstationcategory: detail.powerstationcategory ?? '',
          powerstationtype: detail.powerstationtype ?? 'Centralization',
          provincecitydistrict: detail.provincecitydistrict ?? '',
          settlementorganizationname: detail.settlementorganizationname ?? '',
        })
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : '加载电站信息失败！')
        }
      } finally {
        if (!cancelled) setLoading(false)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [editing, routeId])

  const categoryOptions = useMemo(
    () => categories.map((item) => ({ label: item.name, value: item.uuid })),
    [categories]
  )

  /** 参考页只对「电站名称」设 rules: 'required'，失败文案 `station.edit.tips` */
  const validate = () => {
    if (!form.name.trim()) {
      setNameError('请填写必填字段')
      scroll?.scrollToTop()
      return false
    }
    setNameError(null)
    return true
  }

  // 首屏加载完成后记录快照，用于「未保存」拦截
  useEffect(() => {
    if (snapshotRef.current || loading) return
    snapshotRef.current = JSON.stringify(form)
  }, [form, loading])

  const dirty = useMemo(
    () =>
      !bypassLeaveRef.current &&
      snapshotRef.current !== '' &&
      JSON.stringify(form) !== snapshotRef.current,
    [form]
  )
  const { dialog: unsavedDialog } = useUnsavedGuard(dirty, bypassLeaveRef)

  const save = async () => {
    if (look || saving) return
    if (!validate()) return
    setSaving(true)
    setError(null)
    const payload: StationPayload = {
      address: form.address || undefined,
      builddate: form.builddate || undefined,
      chargeperson: form.chargeperson || undefined,
      contactOwner: form.contactOwner || undefined,
      contactPhone: form.contactPhone || undefined,
      gridsupplypointvoltage: form.gridsupplypointvoltage || undefined,
      installcapacity: form.installcapacity ? Number(form.installcapacity) : undefined,
      investmentTotal: form.investmentTotal ? Number(form.investmentTotal) : undefined,
      latitude: form.latitude || undefined,
      longitude: form.longitude || undefined,
      name: form.name.trim(),
      phone: form.phone || undefined,
      powerstationcategory: form.powerstationcategory || undefined,
      powergenerationmode: form.powergenerationmode || undefined,
      powerstationtype: form.powerstationtype || undefined,
      provincecitydistrict: form.provincecitydistrict || undefined,
    }
    if (editing) {
      payload.uuid = routeId
      payload.settlementorganizationname = form.settlementorganizationname || undefined
    }
    try {
      const result = editing ? await updateStation(payload) : await addStation(payload)
      if (result.code !== 200) {
        setError(result.msg || '保存失败！')
        return
      }
      bypassLeaveRef.current = true
      if (Platform.OS === 'web') {
        router.push('/oam/station' as any)
      } else {
        router.back()
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : '保存失败！')
    } finally {
      setSaving(false)
    }
  }

  const fields: { key: string; node: ReactNode }[] = []

  // 源站仅在编辑时展示「能源公司」，取结算组织名称，只读
  if (editing) {
    fields.push({
      key: 'settlementorganizationname',
      node: (
        <FormItem label="能源公司" horizontal labelWidth={LABEL_WIDTH}>
          <AppInput value={form.settlementorganizationname} disabled />
        </FormItem>
      ),
    })
  }

  fields.push(
    {
      key: 'name',
      node: (
        <FormItem
          label="电站名称"
          required
          horizontal
          labelWidth={LABEL_WIDTH}
          error={nameError ?? undefined}
        >
          <AppInput
            value={form.name}
            onChangeText={(value) => {
              update('name', value)
              if (nameError) setNameError(null)
            }}
            placeholder="请输入电站名称"
            inputRef={nameRef}
            returnKeyType="next"
            onSubmitEditing={() => chargeRef.current?.focus()}
            disabled={look}
            error={Boolean(nameError)}
          />
        </FormItem>
      ),
    },
    {
      key: 'powerstationtype',
      node: (
        <FormItem label="电站类型" horizontal labelWidth={LABEL_WIDTH}>
          <RadioGroupField
            value={form.powerstationtype}
            onChange={(value) => update('powerstationtype', value)}
            orientation="horizontal"
            options={TYPE_OPTIONS}
            disabled={look}
          />
        </FormItem>
      ),
    },
    {
      key: 'provincecitydistrict',
      node: (
        <FormItem label="所在地区" horizontal labelWidth={LABEL_WIDTH}>
          <AppInput
            value={form.provincecitydistrict}
            onChangeText={(value) => update('provincecitydistrict', value)}
            placeholder="省-市-区"
            disabled={look}
          />
        </FormItem>
      ),
    },
    {
      key: 'chargeperson',
      node: (
        <FormItem label="负责人" horizontal labelWidth={LABEL_WIDTH}>
          <AppInput
            value={form.chargeperson}
            onChangeText={(value) => update('chargeperson', value)}
            placeholder="请输入负责人"
            inputRef={chargeRef}
            returnKeyType="next"
            onSubmitEditing={() => phoneRef.current?.focus()}
            disabled={look}
          />
        </FormItem>
      ),
    },
    {
      key: 'phone',
      node: (
        <FormItem label="手机号码" horizontal labelWidth={LABEL_WIDTH}>
          <AppInput
            value={form.phone}
            onChangeText={(value) => update('phone', value)}
            placeholder="请输入手机号码"
            inputRef={phoneRef}
            returnKeyType="next"
            onSubmitEditing={() => contactPhoneRef.current?.focus()}
            keyboardType="phone-pad"
            disabled={look}
          />
        </FormItem>
      ),
    },
    {
      key: 'contactOwner',
      node: (
        <FormItem label="业主名" horizontal labelWidth={LABEL_WIDTH}>
          <AppInput
            value={form.contactOwner}
            onChangeText={(value) => update('contactOwner', value)}
            placeholder="请输入业主名"
            disabled={look}
          />
        </FormItem>
      ),
    },
    {
      key: 'contactPhone',
      node: (
        <FormItem label="业主电话" horizontal labelWidth={LABEL_WIDTH}>
          <AppInput
            value={form.contactPhone}
            onChangeText={(value) => update('contactPhone', value)}
            placeholder="请输入业主电话"
            inputRef={contactPhoneRef}
            returnKeyType="done"
            keyboardType="phone-pad"
            disabled={look}
          />
        </FormItem>
      ),
    },
    {
      key: 'installcapacity',
      node: (
        <FormItem label="装机容量" horizontal labelWidth={LABEL_WIDTH}>
          <AppInput
            value={form.installcapacity}
            onChangeText={(value) => update('installcapacity', numericText(value))}
            placeholder="请输入装机容量"
            keyboardType="decimal-pad"
            suffix={
              <Text fontSize={13} lineHeight={18} color="$gray10">
                kwp
              </Text>
            }
            disabled={look}
          />
        </FormItem>
      ),
    },
    {
      key: 'investmentTotal',
      node: (
        <FormItem label="投资总额" horizontal labelWidth={LABEL_WIDTH}>
          <AppInput
            value={form.investmentTotal}
            onChangeText={(value) => update('investmentTotal', numericText(value))}
            placeholder="请输入投资总额"
            keyboardType="decimal-pad"
            suffix={
              <Text fontSize={13} lineHeight={18} color="$gray10">
                元
              </Text>
            }
            disabled={look}
          />
        </FormItem>
      ),
    },
    {
      key: 'builddate',
      node: (
        <FormItem label="建站时间" horizontal labelWidth={LABEL_WIDTH}>
          <DateField
            value={form.builddate}
            onChange={(value) => update('builddate', value)}
            mode="date"
            placeholder="请选择日期"
            disabled={look}
          />
        </FormItem>
      ),
    },
    {
      key: 'powergenerationmode',
      node: (
        <FormItem label="发电模式" horizontal labelWidth={LABEL_WIDTH}>
          <AppSelect
            value={form.powergenerationmode}
            onChange={(value) => update('powergenerationmode', value)}
            options={MODE_OPTIONS}
            placeholder="请选择"
            allowClear
            disabled={look}
          />
        </FormItem>
      ),
    },
    {
      key: 'powerstationcategory',
      node: (
        <FormItem label="电站类别" horizontal labelWidth={LABEL_WIDTH}>
          <AppSelect
            value={form.powerstationcategory}
            onChange={(value) => update('powerstationcategory', value)}
            options={categoryOptions}
            placeholder="请选择"
            allowClear
            disabled={look}
          />
        </FormItem>
      ),
    },
    {
      key: 'gridsupplypointvoltage',
      node: (
        <FormItem label="并网点电压" horizontal labelWidth={LABEL_WIDTH}>
          <AppSelect
            value={form.gridsupplypointvoltage}
            onChange={(value) => update('gridsupplypointvoltage', value)}
            options={VOLTAGE_OPTIONS}
            placeholder="请选择"
            allowClear
            disabled={look}
          />
        </FormItem>
      ),
    },
    {
      key: 'longitude',
      node: (
        <FormItem label="经度" horizontal labelWidth={LABEL_WIDTH}>
          <AppInput
            value={form.longitude}
            onChangeText={(value) => update('longitude', numericText(value, 6))}
            placeholder="请输入经度"
            keyboardType="decimal-pad"
            disabled={look}
          />
        </FormItem>
      ),
    },
    {
      key: 'latitude',
      node: (
        <FormItem label="纬度" horizontal labelWidth={LABEL_WIDTH}>
          <AppInput
            value={form.latitude}
            onChangeText={(value) => update('latitude', numericText(value, 6))}
            placeholder="请输入纬度"
            keyboardType="decimal-pad"
            disabled={look}
          />
        </FormItem>
      ),
    }
  )

  const title = look
    ? form.name || '编辑电站'
    : editing
      ? '编辑电站'
      : '新建电站'

  /** 只读态右上角「编辑」：去掉 mode=look 切到编辑态（表单已回显，无需重拉详情） */
  const startEditing = () => {
    router.replace(`/oam/station-edit?id=${routeId}` as never)
  }

  return (
    <PageShell
      title={title}
      extra={
        look ? (
          <AppButton variant="primary" onPress={startEditing}>
            编辑
          </AppButton>
        ) : null
      }
    >
      {unsavedDialog}

      {error ? (
        <Text fontSize={13} color="$red10">
          {error}
        </Text>
      ) : null}

      {loading ? (
        <CardBox p={28} items="center">
          <Spinner size="large" color="$gray9" />
        </CardBox>
      ) : (
        <CardBox p={CARD_PADDING} gap={20}>
          <YStack width="100%" gap={GRID_GAP_Y}>
            {chunkFields(fields, columns).map((row) => (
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

          {/* 参考页：地址占满整行（md:col-span-2 xl:col-span-4），rows 3 */}
          <FormItem label="详细地址" horizontal labelWidth={LABEL_WIDTH}>
            <AppTextArea
              value={form.address}
              onChangeText={(value) => update('address', value)}
              placeholder="请输入详细地址"
              numberOfLines={3}
              disabled={look}
            />
          </FormItem>

          {/* 底部操作条：手机上吸底，桌面保持行内右对齐 */}
          <FormActions>
            {look ? null : (
              <AppButton
                variant="primary"
                onPress={() => void save()}
                loading={saving}
                disabled={loading}
              >
                保存
              </AppButton>
            )}
            <AppButton variant="default" onPress={() => router.back()}>
              返回
            </AppButton>
          </FormActions>
        </CardBox>
      )}
    </PageShell>
  )
}
