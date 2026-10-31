import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useLocalSearchParams, useRouter } from 'expo-router'
import { Pressable, ScrollView } from 'react-native'
import { Text, XStack, YStack } from 'tamagui'

import { PageBreadcrumb } from '@/components/PageBreadcrumb'
import { AppInput } from '@/components/form/Input'
import { AppTextArea } from '@/components/form/TextArea'
import { AppButton } from '@/components/ui/Button'
import {
  getAccountDetail,
  getAccountRoles,
  getAccountStationOptions,
  saveAccount,
  type AccountDetail,
  type AccountRoleOption,
  type AccountSavePayload,
  type AccountStationOption,
} from '@/lib/api/account-edit'

/** 与 Vue 源页面保持一致的省级区域选项 */
const PROVINCES = [
  '北京市',
  '天津市',
  '河北省',
  '山西省',
  '内蒙古自治区',
  '辽宁省',
  '吉林省',
  '黑龙江省',
  '上海市',
  '江苏省',
  '浙江省',
  '安徽省',
  '福建省',
  '江西省',
  '山东省',
  '河南省',
  '湖北省',
  '湖南省',
  '广东省',
  '广西壮族自治区',
  '海南省',
  '重庆市',
  '四川省',
  '贵州省',
  '云南省',
  '西藏自治区',
  '陕西省',
  '甘肃省',
  '青海省',
  '宁夏回族自治区',
  '新疆维吾尔自治区',
  '其他',
]

const GENDER_OPTIONS = [
  { label: '男', value: 'male' },
  { label: '女', value: 'female' },
]

const STATE_OPTIONS = [
  { label: '启用', value: '0' },
  { label: '停用', value: '1' },
]

const EXPIRE_OPTIONS = [
  { label: '长期', value: 'longTerm' },
  { label: '临时', value: 'temporary' },
]

const MAX_DESCRIPTION = 255
const MAX_STATION_ROWS = 200

type AccountFormState = {
  areaPermissions: string[]
  blockedStations: string[]
  description: string
  fullName: string
  gender: string
  jobNumber: string
  outsideStations: string[]
  password: string
  phone: string
  position: string
  roleNames: string[]
  serviceExpireDate: string
  serviceExpireType: string
  state: string
}

const EMPTY_FORM: AccountFormState = {
  areaPermissions: [],
  blockedStations: [],
  description: '',
  fullName: '',
  gender: 'male',
  jobNumber: '',
  outsideStations: [],
  password: '',
  phone: '',
  position: '',
  roleNames: [],
  serviceExpireDate: '',
  serviceExpireType: 'temporary',
  state: '0',
}

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : '请求失败，请稍后重试'
}

function asStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  return value.filter((item): item is string => typeof item === 'string' && item.length > 0)
}

function textValue(value: unknown) {
  return typeof value === 'string' ? value : ''
}

function fromDetail(detail: AccountDetail): AccountFormState {
  const explicitRoles = asStringArray(detail.roleNames)
  const fallbackRoles = textValue(detail.roleName)
    .split(',')
    .map((item) => item.trim())
    .filter((item) => item.length > 0)
  const roleNames = Array.from(new Set(explicitRoles.length > 0 ? explicitRoles : fallbackRoles))
  const rawDate = textValue(detail.serviceExpireDate)
  const state = detail.state === '1' || detail.state === 'disable' ? '1' : '0'
  const phone = textValue(detail.phone) || textValue(detail.username)
  return {
    areaPermissions: asStringArray(detail.areaPermissions),
    blockedStations: asStringArray(detail.blockedStations),
    description: textValue(detail.description),
    fullName: textValue(detail.fullName),
    gender: detail.gender === 'female' ? 'female' : 'male',
    jobNumber: textValue(detail.jobNumber),
    outsideStations: asStringArray(detail.outsideStations),
    password: '',
    phone,
    position: textValue(detail.position),
    roleNames,
    serviceExpireDate: rawDate ? rawDate.slice(0, 10) : '',
    serviceExpireType: detail.serviceExpireType === 'longTerm' ? 'longTerm' : 'temporary',
    state,
  }
}

function isDateText(value: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  if (!match) return false
  const year = Number(match[1] ?? 0)
  const month = Number(match[2] ?? 0)
  const day = Number(match[3] ?? 0)
  const date = new Date(year, month - 1, day)
  return (
    date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day
  )
}

function validateForm(form: AccountFormState) {
  const errors: Record<string, string> = {}
  if (!form.fullName.trim()) errors.fullName = '请输入姓名'
  const phone = form.phone.trim()
  if (!phone) errors.phone = '请输入登录手机号'
  else if (!/^1\d{10}$/.test(phone)) errors.phone = '请输入正确的手机号'
  if (form.roleNames.length === 0) errors.roleNames = '请选择角色'
  if (form.serviceExpireType === 'temporary') {
    const date = form.serviceExpireDate.trim()
    if (date && !isDateText(date)) errors.serviceExpireDate = '请填写有效日期，格式 YYYY-MM-DD'
  }
  return errors
}

function buildPayload(
  form: AccountFormState,
  id?: string,
  includePassword = false
): AccountSavePayload {
  const phone = form.phone.trim()
  const expireDate = form.serviceExpireDate.trim()
  const payload: AccountSavePayload = {
    areaPermissions: form.areaPermissions,
    blockedStations: form.blockedStations,
    description: form.description.trim() || undefined,
    fullName: form.fullName.trim(),
    gender: form.gender,
    jobNumber: form.jobNumber.trim() || undefined,
    outsideStations: form.outsideStations,
    phone,
    position: form.position.trim() || undefined,
    roleName: form.roleNames.join(','),
    roleNames: form.roleNames,
    serviceExpireDate:
      form.serviceExpireType === 'temporary' && expireDate ? expireDate : undefined,
    serviceExpireType: form.serviceExpireType,
    state: form.state,
    username: phone,
    validityPeriod:
      form.serviceExpireType === 'temporary' ? expireDate || '临时' : '长期',
  }
  if (id) payload.id = id
  if (includePassword && form.password) payload.password = form.password
  return payload
}

function stationLocation(station: AccountStationOption) {
  return [station.province, station.city, station.district]
    .filter((item): item is string => typeof item === 'string' && item.length > 0)
    .join(' · ')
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

function StationPicker({
  options,
  selected,
  onChange,
  title,
  tip,
}: {
  onChange: (next: string[]) => void
  options: AccountStationOption[]
  selected: string[]
  tip: string
  title: string
}) {
  const [keyword, setKeyword] = useState('')

  const filtered = useMemo(() => {
    const search = keyword.trim()
    if (!search) return options
    return options.filter((station) =>
      [station.name, station.province, station.city, station.district].some(
        (value) => typeof value === 'string' && value.includes(search)
      )
    )
  }, [keyword, options])

  const visible = filtered.slice(0, MAX_STATION_ROWS)

  const toggle = (name: string) => {
    if (selected.includes(name)) onChange(selected.filter((item) => item !== name))
    else onChange([...selected, name])
  }

  return (
    <YStack gap={10}>
      <XStack justify="space-between" items="center" gap={12} flexWrap="wrap">
        <Text fontSize={16} fontWeight="600" color="$color">
          {title}
        </Text>
        <XStack gap={10} items="center">
          <Text fontSize={12} color="$gray10">
            已选 {selected.length} 个
          </Text>
          {selected.length > 0 ? (
            <Pressable onPress={() => onChange([])}>
              <Text fontSize={12} color="$red10">
                清空
              </Text>
            </Pressable>
          ) : null}
        </XStack>
      </XStack>
      <Text fontSize={12} color="$gray10">
        {tip}
      </Text>

      {selected.length > 0 ? (
        <XStack gap={6} flexWrap="wrap">
          {selected.map((name) => (
            <Chip key={name} active label={name} onPress={() => toggle(name)} />
          ))}
        </XStack>
      ) : null}

      <AppInput
        value={keyword}
        onChangeText={setKeyword}
        placeholder="搜索电站名称 / 省份 / 城市"
      />

      <ScrollView style={{ maxHeight: 260 }} nestedScrollEnabled>
        <YStack gap={2}>
          {visible.length > 0 ? (
            visible.map((station, index) => {
              const active = selected.includes(station.name)
              const location = stationLocation(station)
              return (
                <Pressable
                  key={station.uuid ?? `${station.name}-${index}`}
                  onPress={() => toggle(station.name)}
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
                      {location ? (
                        <Text fontSize={11} color="$gray10" numberOfLines={1}>
                          {location}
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
  )
}

export default function AccountEditPage() {
  const router = useRouter()
  const params = useLocalSearchParams<{ id?: string | string[] }>()
  const rawId = Array.isArray(params.id) ? params.id[0] : params.id
  const routeId = String(rawId ?? '0')
  const editing = routeId !== '0'
  const title = editing ? '编辑账号' : '新增账号'

  const [form, setForm] = useState<AccountFormState>(EMPTY_FORM)
  const [roles, setRoles] = useState<AccountRoleOption[]>([])
  const [stations, setStations] = useState<AccountStationOption[]>([])
  const [roleKeyword, setRoleKeyword] = useState('')
  const [areaKeyword, setAreaKeyword] = useState('')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [detailLoaded, setDetailLoaded] = useState(!editing)
  const [reloadKey, setReloadKey] = useState(0)
  const [loadError, setLoadError] = useState<null | string>(null)
  const [optionsError, setOptionsError] = useState<null | string>(null)
  const [formError, setFormError] = useState<null | string>(null)
  const [notice, setNotice] = useState<null | string>(null)
  const redirectTimer = useRef<null | ReturnType<typeof setTimeout>>(null)

  useEffect(() => {
    return () => {
      if (redirectTimer.current) clearTimeout(redirectTimer.current)
    }
  }, [])

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      setLoading(true)
      setLoadError(null)
      setOptionsError(null)
      setFormError(null)
      setNotice(null)
      setSaved(false)
      setDetailLoaded(!editing)

      const [roleResult, stationResult] = await Promise.allSettled([
        getAccountRoles(),
        getAccountStationOptions(),
      ])
      if (cancelled) return

      const failures: string[] = []
      if (roleResult.status === 'fulfilled') setRoles(roleResult.value ?? [])
      else failures.push('角色列表')
      if (stationResult.status === 'fulfilled') setStations(stationResult.value ?? [])
      else failures.push('电站选项')
      if (failures.length > 0) setOptionsError(`${failures.join('、')}加载失败，请重试`)

      if (!editing) {
        setForm({ ...EMPTY_FORM })
        setDetailLoaded(true)
        setLoading(false)
        return
      }

      try {
        const detail = await getAccountDetail(routeId)
        if (cancelled) return
        setForm(fromDetail(detail))
        setDetailLoaded(true)
      } catch (err) {
        if (!cancelled) {
          setLoadError(errorMessage(err))
          setDetailLoaded(false)
        }
      } finally {
        if (!cancelled) setLoading(false)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [editing, reloadKey, routeId])

  const filteredRoles = useMemo(() => {
    const search = roleKeyword.trim()
    if (!search) return roles
    return roles.filter((role) => role.name.includes(search))
  }, [roleKeyword, roles])

  const filteredProvinces = useMemo(() => {
    const search = areaKeyword.trim()
    if (!search) return PROVINCES
    return PROVINCES.filter((province) => province.includes(search))
  }, [areaKeyword])

  const selectedProvinceKeys = useMemo(
    () => form.areaPermissions.filter((key) => key.startsWith('province:')),
    [form.areaPermissions]
  )

  const preservedAreaCount = form.areaPermissions.length - selectedProvinceKeys.length

  function update<K extends keyof AccountFormState>(
    key: K,
    value: AccountFormState[K]
  ) {
    setForm((prev) => ({ ...prev, [key]: value }))
    setErrors((prev) => {
      if (!prev[key]) return prev
      const next = { ...prev }
      delete next[key]
      return next
    })
  }

  const toggleRole = (name: string) => {
    setForm((prev) => ({
      ...prev,
      roleNames: prev.roleNames.includes(name)
        ? prev.roleNames.filter((item) => item !== name)
        : [...prev.roleNames, name],
    }))
    setErrors((prev) => {
      if (!prev.roleNames) return prev
      const next = { ...prev }
      delete next.roleNames
      return next
    })
  }

  const toggleProvince = (name: string) => {
    const key = `province:${name}`
    setForm((prev) => {
      const selected = prev.areaPermissions.filter((item) => item.startsWith('province:'))
      const preserved = prev.areaPermissions.filter((item) => !item.startsWith('province:'))
      const next = selected.includes(key)
        ? selected.filter((item) => item !== key)
        : [...selected, key]
      return { ...prev, areaPermissions: [...preserved, ...next] }
    })
  }

  const reload = useCallback(() => {
    setReloadKey((key) => key + 1)
  }, [])

  const goBack = useCallback(() => {
    if (router.canGoBack()) router.back()
    else router.replace('/oam/system/account' as any)
  }, [router])

  const reset = useCallback(() => {
    if (redirectTimer.current) clearTimeout(redirectTimer.current)
    setErrors({})
    setFormError(null)
    setNotice(null)
    setSaved(false)
    if (editing) {
      setReloadKey((key) => key + 1)
      return
    }
    setForm({ ...EMPTY_FORM })
    setRoleKeyword('')
    setAreaKeyword('')
  }, [editing])

  const submit = useCallback(async () => {
    if (!detailLoaded || saving || saved) return
    const nextErrors = validateForm(form)
    setErrors(nextErrors)
    setFormError(null)
    setNotice(null)
    if (Object.keys(nextErrors).length > 0) {
      setFormError('请检查标红的必填项后再提交')
      return
    }

    setSaving(true)
    try {
      await saveAccount(buildPayload(form, editing ? routeId : undefined, !editing))
      setSaved(true)
      setNotice(editing ? '保存成功，正在返回账号列表…' : '账号创建成功，正在返回账号列表…')
      if (redirectTimer.current) clearTimeout(redirectTimer.current)
      redirectTimer.current = setTimeout(() => {
        router.replace('/oam/system/account' as any)
      }, 900)
    } catch (err) {
      setFormError(errorMessage(err))
    } finally {
      setSaving(false)
    }
  }, [detailLoaded, editing, form, routeId, router, saved, saving])

  const submitDisabled = saving || saved || loading || !detailLoaded
  const subtitle = editing
    ? `账号 ID ${routeId} · 保存后返回账号列表`
    : '填写账号基本信息，保存后返回账号列表'

  return (
    <YStack gap={20} width="100%">
      <PageBreadcrumb pageTitle={title}  hideTitle />

      <XStack justify="space-between" items="flex-end" gap={12} flexWrap="wrap">
        <YStack gap={4}>
          <Text fontSize={24} fontWeight="700" color="$color" letterSpacing={-0.4}>
            {title}
          </Text>
          <Text fontSize={13} color="$gray10">
            {subtitle}
          </Text>
        </YStack>
        <XStack gap={8}>
          <AppButton size="sm" variant="outline" onPress={goBack}>
            返回
          </AppButton>
          <AppButton size="sm" disabled={submitDisabled} onPress={() => void submit()}>
            {saving ? '保存中…' : saved ? '已保存' : '保存'}
          </AppButton>
        </XStack>
      </XStack>

      {loadError ? (
        <XStack
          rounded={10}
          borderWidth={1}
          borderColor="$red7"
          bg="$red2"
          px={14}
          py={10}
          gap={12}
          items="center"
          flexWrap="wrap"
        >
          <Text flex={1} minW={0} fontSize={13} color="$red10">
            账号详情加载失败：{loadError}
          </Text>
          <AppButton size="sm" variant="outline" disabled={loading} onPress={reload}>
            重试
          </AppButton>
        </XStack>
      ) : null}

      {optionsError ? (
        <XStack
          rounded={10}
          borderWidth={1}
          borderColor="$yellow7"
          bg="$yellow2"
          px={14}
          py={10}
          gap={12}
          items="center"
          flexWrap="wrap"
        >
          <Text flex={1} minW={0} fontSize={13} color="$yellow11">
            {optionsError}，角色或电站选项可能不完整
          </Text>
          <AppButton size="sm" variant="outline" disabled={loading} onPress={reload}>
            重新加载
          </AppButton>
        </XStack>
      ) : null}

      {formError ? (
        <YStack rounded={10} borderWidth={1} borderColor="$red7" bg="$red2" px={14} py={10}>
          <Text fontSize={13} color="$red10">
            {formError}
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
      ) : !detailLoaded ? (
        <YStack
          rounded={14}
          borderWidth={1}
          borderColor="$borderColor"
          bg="$backgroundStrong"
          p={28}
          items="center"
          gap={12}
        >
          <Text fontSize={14} color="$gray10">
            暂时无法读取账号详情，请重试
          </Text>
          <AppButton size="sm" onPress={reload}>
            重试
          </AppButton>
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
              基本信息
            </Text>

            <XStack flexWrap="wrap" gap={14}>
              <Field label="姓名" required>
                <AppInput
                  value={form.fullName}
                  onChangeText={(value) => update('fullName', value)}
                  placeholder="请输入"
                  error={Boolean(errors.fullName)}
                  hint={errors.fullName}
                />
              </Field>

              <Field label="登录手机号" required>
                <AppInput
                  value={form.phone}
                  onChangeText={(value) =>
                    update('phone', value.replace(/\D/g, '').slice(0, 11))
                  }
                  placeholder="请输入"
                  keyboardType="phone-pad"
                  error={Boolean(errors.phone)}
                  hint={errors.phone}
                />
              </Field>

              <Field label="登录账号">
                <AppInput
                  value={form.phone}
                  disabled
                  placeholder="与登录手机号一致"
                  hint="保存时登录账号取登录手机号"
                />
              </Field>

              <Field label="用户工号">
                <AppInput
                  value={form.jobNumber}
                  onChangeText={(value) => update('jobNumber', value)}
                  placeholder="请输入"
                />
              </Field>

              <Field label="职位">
                <AppInput
                  value={form.position}
                  onChangeText={(value) => update('position', value)}
                  placeholder="请输入"
                />
              </Field>

              {!editing ? (
                <Field label="登录密码">
                  <AppInput
                    value={form.password}
                    onChangeText={(value) => update('password', value)}
                    placeholder="新增账号时可设置登录密码"
                    secureTextEntry
                  />
                </Field>
              ) : null}
            </XStack>

            <XStack flexWrap="wrap" gap={14}>
              <Field label="性别">
                <XStack gap={8} flexWrap="wrap">
                  {GENDER_OPTIONS.map((option) => (
                    <Chip
                      key={option.value}
                      active={form.gender === option.value}
                      label={option.label}
                      onPress={() => update('gender', option.value)}
                    />
                  ))}
                </XStack>
              </Field>

              <Field label="状态">
                <XStack gap={8} flexWrap="wrap">
                  {STATE_OPTIONS.map((option) => (
                    <Chip
                      key={option.value}
                      active={form.state === option.value}
                      label={option.label}
                      onPress={() => update('state', option.value)}
                    />
                  ))}
                </XStack>
              </Field>

              <Field label="服务到期时间">
                <YStack gap={8}>
                  <XStack gap={8} flexWrap="wrap">
                    {EXPIRE_OPTIONS.map((option) => (
                      <Chip
                        key={option.value}
                        active={form.serviceExpireType === option.value}
                        label={option.label}
                        onPress={() => update('serviceExpireType', option.value)}
                      />
                    ))}
                  </XStack>
                  {form.serviceExpireType === 'temporary' ? (
                    <AppInput
                      value={form.serviceExpireDate}
                      onChangeText={(value) => update('serviceExpireDate', value)}
                      placeholder="YYYY-MM-DD"
                      error={Boolean(errors.serviceExpireDate)}
                      hint={errors.serviceExpireDate}
                    />
                  ) : null}
                </YStack>
              </Field>
            </XStack>

            <YStack gap={6}>
              <XStack justify="space-between" items="center">
                <Text fontSize={12} color="$gray10">
                  描述
                </Text>
                <Text fontSize={11} color="$gray10">
                  {form.description.length}/{MAX_DESCRIPTION}
                </Text>
              </XStack>
              <AppTextArea
                value={form.description}
                onChangeText={(value) =>
                  update('description', value.slice(0, MAX_DESCRIPTION))
                }
                placeholder="请输入账号描述"
                numberOfLines={4}
              />
            </YStack>

            <XStack gap={8} justify="flex-end" width="100%">
              <AppButton variant="outline" size="md" disabled={saving} onPress={reset}>
                重置
              </AppButton>
              <AppButton size="md" disabled={submitDisabled} onPress={() => void submit()}>
                {saving ? '提交中…' : saved ? '已保存' : '提交'}
              </AppButton>
            </XStack>
          </YStack>

          <YStack
            rounded={14}
            borderWidth={1}
            borderColor="$borderColor"
            bg="$backgroundStrong"
            p={18}
            gap={12}
          >
            <XStack justify="space-between" items="center" gap={12} flexWrap="wrap">
              <Text fontSize={16} fontWeight="600" color="$color">
                角色
              </Text>
              <Text fontSize={12} color="$gray10">
                已选 {form.roleNames.length} 个
              </Text>
            </XStack>
            <Text fontSize={12} color="$gray10">
              可多选，保存时按角色名称提交
            </Text>

            {errors.roleNames ? (
              <Text fontSize={12} color="$red10">
                {errors.roleNames}
              </Text>
            ) : null}

            {form.roleNames.length > 0 ? (
              <XStack gap={6} flexWrap="wrap">
                {form.roleNames.map((name) => (
                  <Chip
                    key={name}
                    active
                    label={`${name} ×`}
                    onPress={() => toggleRole(name)}
                  />
                ))}
              </XStack>
            ) : null}

            <AppInput
              value={roleKeyword}
              onChangeText={setRoleKeyword}
              placeholder="搜索角色名称"
            />

            <XStack gap={8} flexWrap="wrap">
              {filteredRoles.map((role) => (
                <Chip
                  key={role.id}
                  active={form.roleNames.includes(role.name)}
                  label={role.name}
                  onPress={() => toggleRole(role.name)}
                />
              ))}
            </XStack>

            {roles.length === 0 ? (
              <Text fontSize={13} color="$gray10">
                暂无可选角色
              </Text>
            ) : filteredRoles.length === 0 ? (
              <Text fontSize={13} color="$gray10">
                没有匹配的角色
              </Text>
            ) : null}
          </YStack>

          <YStack
            rounded={14}
            borderWidth={1}
            borderColor="$borderColor"
            bg="$backgroundStrong"
            p={18}
            gap={12}
          >
            <XStack justify="space-between" items="center" gap={12} flexWrap="wrap">
              <Text fontSize={16} fontWeight="600" color="$color">
                区域权限分配
              </Text>
              <Text fontSize={12} color="$gray10">
                已选 {selectedProvinceKeys.length} 个省份
              </Text>
            </XStack>
            <Text fontSize={12} color="$gray10">
              按省级快速授权；已有区域树授权项保存时保持不变。
            </Text>
            {preservedAreaCount > 0 ? (
              <Text fontSize={12} color="$gray10">
                另有 {preservedAreaCount} 项区域树授权将原样保留
              </Text>
            ) : null}

            <AppInput
              value={areaKeyword}
              onChangeText={setAreaKeyword}
              placeholder="搜索省份"
            />

            <XStack gap={8} flexWrap="wrap">
              {filteredProvinces.map((province) => (
                <Chip
                  key={province}
                  active={selectedProvinceKeys.includes(`province:${province}`)}
                  label={province}
                  onPress={() => toggleProvince(province)}
                />
              ))}
            </XStack>

            {filteredProvinces.length === 0 ? (
              <Text fontSize={13} color="$gray10">
                没有匹配的省份
              </Text>
            ) : null}
          </YStack>

          <YStack
            rounded={14}
            borderWidth={1}
            borderColor="$borderColor"
            bg="$backgroundStrong"
            p={18}
          >
            <StationPicker
              title="区域权限外授权单个电站"
              tip="在区域权限之外，额外授权所选电站。"
              options={stations}
              selected={form.outsideStations}
              onChange={(next) => update('outsideStations', next)}
            />
          </YStack>

          <YStack
            rounded={14}
            borderWidth={1}
            borderColor="$borderColor"
            bg="$backgroundStrong"
            p={18}
          >
            <StationPicker
              title="区域权限内屏蔽单个电站"
              tip="在已授权区域中，屏蔽所选电站。"
              options={stations}
              selected={form.blockedStations}
              onChange={(next) => update('blockedStations', next)}
            />
          </YStack>
        </>
      )}
    </YStack>
  )
}
