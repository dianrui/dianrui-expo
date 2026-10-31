import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { useLocalSearchParams, useRouter } from 'expo-router'
import { Platform, Pressable } from 'react-native'
import { Text, XStack, YStack } from 'tamagui'

import { PageBreadcrumb } from '@/components/PageBreadcrumb'
import { AppInput } from '@/components/form/Input'
import { AppButton } from '@/components/ui/Button'
import {
  addStation,
  getStationCategories,
  getStationDetail,
  updateStation,
  type StationCategory,
  type StationPayload,
} from '@/lib/api/station'

const TYPE_OPTIONS = [
  { label: '集中式', value: 'Centralization' },
  { label: '分布式', value: 'Distributed' },
]

const MODE_OPTIONS = [
  { label: '自发自用余电上网', value: 'UserInternet' },
  { label: '自发自用', value: 'Use' },
  { label: '全额上网', value: 'Internet' },
]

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
    <Pressable disabled={disabled} onPress={disabled ? undefined : onPress}>
      <YStack
        px={12}
        py={8}
        rounded={8}
        borderWidth={1}
        borderColor={(active ? '$blue9' : '$borderColor') as any}
        bg={(active ? '$blue3' : '$background') as any}
        opacity={disabled ? 0.55 : 1}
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

export default function StationEditPage() {
  const router = useRouter()
  const { id, mode } = useLocalSearchParams<{ id?: string; mode?: string }>()
  const editing = Boolean(id && id !== '0')
  /** 源站「查看」进入本页时带 mode=look：字段只读、隐藏保存 */
  const look = mode === 'look' && editing
  const [form, setForm] = useState<FormState>(EMPTY)
  const [categories, setCategories] = useState<StationCategory[]>([])
  const [loading, setLoading] = useState(editing)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<null | string>(null)

  const update = (key: keyof FormState, value: string) =>
    setForm((prev) => ({ ...prev, [key]: value }))

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      try {
        const list = await getStationCategories()
        if (!cancelled) setCategories(list ?? [])
      } catch {
        // categories are optional in the form
      }
      if (!editing || !id) {
        if (!cancelled) setLoading(false)
        return
      }
      try {
        const detail = await getStationDetail(String(id))
        if (cancelled) return
        setForm({
          address: detail.address ?? '',
          builddate: detail.builddate ?? '',
          chargeperson: detail.chargeperson ?? '',
          contactOwner: detail.contactOwner ?? '',
          contactPhone: detail.contactPhone ?? '',
          gridsupplypointvoltage: normalizeVoltage(detail.gridsupplypointvoltage),
          installcapacity: detail.installcapacity ? String(detail.installcapacity) : '',
          investmentTotal: detail.investmentTotal ? String(detail.investmentTotal) : '',
          latitude: detail.latitude ? String(detail.latitude) : '',
          longitude: detail.longitude ? String(detail.longitude) : '',
          name: detail.name ?? '',
          phone: detail.phone ?? '',
          powergenerationmode: detail.powergenerationmode ?? 'Internet',
          powerstationcategory: detail.powerstationcategory ?? '',
          powerstationtype: detail.powerstationtype ?? 'Centralization',
          provincecitydistrict: detail.provincecitydistrict ?? '',
          settlementorganizationname: detail.settlementorganizationname ?? '',
        })
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : '加载电站详情失败')
      } finally {
        if (!cancelled) setLoading(false)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [editing, id])

  const save = useCallback(async () => {
    if (look) return
    if (!form.name.trim()) {
      setError('请填写电站名称')
      return
    }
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
    if (editing && id) {
      payload.uuid = String(id)
      payload.settlementorganizationname = form.settlementorganizationname || undefined
    }
    try {
      const result = editing
        ? await updateStation(payload)
        : await addStation(payload)
      if (result.code !== 200) {
        setError(result.msg || '保存失败')
        return
      }
      if (Platform.OS === 'web') {
        router.push('/oam/station' as any)
      } else {
        router.back()
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : '保存失败')
    } finally {
      setSaving(false)
    }
  }, [editing, form, id, look, router])

  return (
    <YStack gap={20} width="100%">
      <PageBreadcrumb pageTitle={look ? '电站详情' : editing ? '编辑电站' : '新增电站'} hideTitle />

      <XStack justify="space-between" items="flex-end" gap={12} flexWrap="wrap">
        <YStack gap={4}>
          <Text fontSize={24} fontWeight="700" color="$color" letterSpacing={-0.4}>
            {look ? form.name || '电站详情' : editing ? '编辑电站' : '新增电站'}
          </Text>
          <Text fontSize={13} color="$gray10">
            {editing ? `ID ${id}` : '填写电站基础信息，保存后回到电站列表'}
          </Text>
        </YStack>
        <XStack gap={8}>
          <AppButton size="sm" variant="outline" onPress={() => router.back()}>
            返回
          </AppButton>
          {look ? null : (
            <AppButton size="sm" disabled={saving || loading} onPress={() => void save()}>
              {saving ? '保存中…' : '保存'}
            </AppButton>
          )}
        </XStack>
      </XStack>

      {error ? (
        <YStack rounded={10} borderWidth={1} borderColor="$red7" bg="$red2" px={14} py={10}>
          <Text fontSize={13} color="$red10">
            {error}
          </Text>
        </YStack>
      ) : null}

      {loading ? (
        <Text fontSize={13} color="$gray10">
          加载中…
        </Text>
      ) : (
        <YStack
          rounded={14}
          borderWidth={1}
          borderColor="$borderColor"
          bg="$backgroundStrong"
          p={18}
          gap={16}
        >
          <XStack flexWrap="wrap" gap={14}>
            <Field label="电站名称" required>
              <AppInput
                value={form.name}
                onChangeText={(value) => update('name', value)}
                disabled={look}
              />
            </Field>
            {editing ? (
              <Field label="能源公司">
                <AppInput
                  value={form.settlementorganizationname}
                  onChangeText={(value) => update('settlementorganizationname', value)}
                  disabled
                />
              </Field>
            ) : null}
            <Field label="所在地区">
              <AppInput
                value={form.provincecitydistrict}
                onChangeText={(value) => update('provincecitydistrict', value)}
                placeholder="省-市-区"
                disabled={look}
              />
            </Field>
            <Field label="负责人">
              <AppInput
                value={form.chargeperson}
                onChangeText={(value) => update('chargeperson', value)}
                disabled={look}
              />
            </Field>
            <Field label="负责人电话">
              <AppInput
                value={form.phone}
                onChangeText={(value) => update('phone', value)}
                disabled={look}
              />
            </Field>
            <Field label="业主">
              <AppInput
                value={form.contactOwner}
                onChangeText={(value) => update('contactOwner', value)}
                disabled={look}
              />
            </Field>
            <Field label="业主电话">
              <AppInput
                value={form.contactPhone}
                onChangeText={(value) => update('contactPhone', value)}
                disabled={look}
              />
            </Field>
            <Field label="装机容量 (kWp)">
              <AppInput
                value={form.installcapacity}
                onChangeText={(value) => update('installcapacity', value)}
                keyboardType="numeric"
                disabled={look}
              />
            </Field>
            <Field label="投资总额 (元)">
              <AppInput
                value={form.investmentTotal}
                onChangeText={(value) => update('investmentTotal', value)}
                keyboardType="numeric"
                disabled={look}
              />
            </Field>
            <Field label="建站日期">
              <AppInput
                value={form.builddate}
                onChangeText={(value) => update('builddate', value)}
                placeholder="YYYY-MM-DD"
                disabled={look}
              />
            </Field>
            <Field label="经度">
              <AppInput
                value={form.longitude}
                onChangeText={(value) => update('longitude', value)}
                keyboardType="numeric"
                disabled={look}
              />
            </Field>
            <Field label="纬度">
              <AppInput
                value={form.latitude}
                onChangeText={(value) => update('latitude', value)}
                keyboardType="numeric"
                disabled={look}
              />
            </Field>
          </XStack>

          <YStack gap={6}>
            <Text fontSize={12} color="$gray10">
              电站类型
            </Text>
            <XStack gap={8} flexWrap="wrap">
              {TYPE_OPTIONS.map((item) => (
                <Chip
                  key={item.value}
                  active={form.powerstationtype === item.value}
                  disabled={look}
                  label={item.label}
                  onPress={() => update('powerstationtype', item.value)}
                />
              ))}
            </XStack>
          </YStack>

          <YStack gap={6}>
            <Text fontSize={12} color="$gray10">
              上网模式
            </Text>
            <XStack gap={8} flexWrap="wrap">
              {MODE_OPTIONS.map((item) => (
                <Chip
                  key={item.value}
                  active={form.powergenerationmode === item.value}
                  disabled={look}
                  label={item.label}
                  onPress={() => update('powergenerationmode', item.value)}
                />
              ))}
            </XStack>
          </YStack>

          <YStack gap={6}>
            <Text fontSize={12} color="$gray10">
              并网点电压
            </Text>
            <XStack gap={8} flexWrap="wrap">
              {VOLTAGE_OPTIONS.map((item) => (
                <Chip
                  key={item.value}
                  active={form.gridsupplypointvoltage === item.value}
                  disabled={look}
                  label={item.label}
                  onPress={() => update('gridsupplypointvoltage', item.value)}
                />
              ))}
            </XStack>
          </YStack>

          <YStack gap={6}>
            <Text fontSize={12} color="$gray10">
              电站类别
            </Text>
            <XStack gap={8} flexWrap="wrap">
              {categories.map((item) => (
                <Chip
                  key={item.uuid}
                  active={form.powerstationcategory === item.uuid}
                  disabled={look}
                  label={item.name}
                  onPress={() => update('powerstationcategory', item.uuid)}
                />
              ))}
            </XStack>
          </YStack>

          <Field label="地址">
            <AppInput
              value={form.address}
              onChangeText={(value) => update('address', value)}
              placeholder="详细地址"
              disabled={look}
            />
          </Field>

          <XStack gap={8} justify="flex-end" width="100%">
            {look ? (
              <AppButton variant="outline" size="md" onPress={() => router.back()}>
                返回
              </AppButton>
            ) : (
              <>
                <AppButton variant="outline" size="md" onPress={() => router.back()}>
                  取消
                </AppButton>
                <AppButton size="md" disabled={saving || loading} onPress={() => void save()}>
                  {saving ? '保存中…' : '保存'}
                </AppButton>
              </>
            )}
          </XStack>
        </YStack>
      )}
    </YStack>
  )
}
