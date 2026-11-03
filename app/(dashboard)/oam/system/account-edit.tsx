import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useLocalSearchParams, useRouter } from 'expo-router'
import { ScrollView, Spinner, Text, XStack, YStack } from 'tamagui'

import { PageShell } from '@/components/PageShell'
import { useNotice } from '@/context/ToastContext'
import { useScrollControl } from '@/context/ScrollControlContext'
import { CardsSkeleton } from '@/components/kit/Skeleton'
import { FormActions } from '@/components/kit/FormActions'
import { CardBox } from '@/components/kit/TableShell'
import { FormItem } from '@/components/kit/FormItem'
import { DateField } from '@/components/kit/DateField'
import { AppInput } from '@/components/form/Input'
import { AppTextArea } from '@/components/form/TextArea'
import { Checkbox } from '@/components/form/Checkbox'
import { RadioGroupField } from '@/components/form/Radio'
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

/**
 * 账号新增 / 编辑页 —— 结构对齐 aofeine-yz `oam/system/account/edit.vue`：
 * Page → 基本信息卡（FormItem 横排）+ 区域权限分配卡 → 区域外授权 / 区域内屏蔽
 * 两张折叠卡（双栏电站穿梭）→ 底部 重置 / 提交 操作条。
 */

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
/** 参考页 Transfer 每页 10 条 */
const TRANSFER_PAGE_SIZE = 10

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
  return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day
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

function buildPayload(form: AccountFormState, id?: string): AccountSavePayload {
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
    validityPeriod: form.serviceExpireType === 'temporary' ? expireDate || '临时' : '长期',
  }
  if (id) payload.id = id
  if (form.password) payload.password = form.password
  return payload
}

function matchesKeyword(station: AccountStationOption, keyword: string) {
  const search = keyword.trim()
  if (!search) return true
  return [station.name, station.province, station.city, station.district].some(
    (value) => typeof value === 'string' && value.includes(search)
  )
}

function pageSlice<T>(items: T[], page: number) {
  const pages = Math.max(1, Math.ceil(items.length / TRANSFER_PAGE_SIZE))
  const current = Math.min(Math.max(page, 1), pages)
  const start = (current - 1) * TRANSFER_PAGE_SIZE
  return {
    current,
    items: items.slice(start, start + TRANSFER_PAGE_SIZE),
    pages,
  }
}

/** 折叠卡：标题行点击展开 / 收起（参考页 `account-collapse-head`）。 */
function CollapseCard({
  title,
  open,
  onToggle,
  children,
}: {
  children: ReactNode
  onToggle: () => void
  open: boolean
  title: string
}) {
  return (
    <CardBox flex={1} minW={320} p={24} gap={12}>
      <XStack
        items="center"
        justify="space-between"
        gap={12}
        cursor="pointer"
        onPress={onToggle}
        aria-label={open ? `收起${title}` : `展开${title}`}
        hoverStyle={{ opacity: 0.85 }}
      >
        <Text fontSize={16} fontWeight="600" color="$color">
          {title}
        </Text>
        <Text fontSize={12} color="$gray10">
          {open ? '▾' : '▸'}
        </Text>
      </XStack>
      {open ? <YStack gap={12}>{children}</YStack> : null}
    </CardBox>
  )
}

/** 参考页 `a-transfer` 的左右双栏电站选择（未选择 / 已选择，每页 10 条）。 */
function StationPanel({
  title,
  keyword,
  onKeywordChange,
  items,
  page,
  onPageChange,
  checked,
  onToggle,
}: {
  checked: string[]
  items: AccountStationOption[]
  keyword: string
  onKeywordChange: (value: string) => void
  onPageChange: (page: number) => void
  onToggle: (name: string) => void
  page: number
  title: string
}) {
  const { current, items: visible, pages } = pageSlice(items, page)

  return (
    <YStack flex={1} minW={240} gap={8}>
      <Text fontSize={14} fontWeight="600" color="$color">
        {title}
      </Text>
      <AppInput
        size="sm"
        value={keyword}
        onChangeText={onKeywordChange}
        placeholder="请输入搜索内容"
        allowClear
      />
      <YStack
        borderWidth={1}
        borderColor="$borderColor"
        rounded={6}
        p={10}
        minH={280}
        overflow="hidden"
      >
        {visible.length === 0 ? (
          <Text fontSize={13} color="$gray10">
            暂无数据
          </Text>
        ) : (
          <ScrollView maxH={256} showsVerticalScrollIndicator>
            <YStack gap={8}>
              {visible.map((station) => (
                <Checkbox
                  key={station.name}
                  label={station.name}
                  checked={checked.includes(station.name)}
                  onChange={() => onToggle(station.name)}
                />
              ))}
            </YStack>
          </ScrollView>
        )}
      </YStack>
      <XStack items="center" justify="space-between" gap={8} flexWrap="wrap">
        <Text fontSize={12} color="$gray10">
          第 {items.length === 0 ? 0 : (current - 1) * TRANSFER_PAGE_SIZE + 1}-
          {Math.min(current * TRANSFER_PAGE_SIZE, items.length)} 条/总共 {items.length} 条
        </Text>
        <XStack gap={6}>
          <AppButton
            size="xs"
            variant="default"
            disabled={current <= 1}
            onPress={() => onPageChange(current - 1)}
          >
            上一页
          </AppButton>
          <AppButton
            size="xs"
            variant="default"
            disabled={current >= pages}
            onPress={() => onPageChange(current + 1)}
          >
            下一页
          </AppButton>
        </XStack>
      </XStack>
    </YStack>
  )
}

function StationTransfer({
  options,
  selected,
  onChange,
}: {
  onChange: (next: string[]) => void
  options: AccountStationOption[]
  selected: string[]
}) {
  const [leftKeyword, setLeftKeyword] = useState('')
  const [rightKeyword, setRightKeyword] = useState('')
  const [leftPage, setLeftPage] = useState(1)
  const [rightPage, setRightPage] = useState(1)

  const leftItems = useMemo(
    () =>
      options.filter(
        (station) => !selected.includes(station.name) && matchesKeyword(station, leftKeyword)
      ),
    [leftKeyword, options, selected]
  )

  const rightItems = useMemo<AccountStationOption[]>(
    () =>
      selected
        .map((name) => options.find((station) => station.name === name) ?? { name })
        .filter((station) => matchesKeyword(station, rightKeyword)),
    [options, rightKeyword, selected]
  )

  const add = (name: string) => {
    if (selected.includes(name)) return
    onChange([...selected, name])
  }

  const remove = (name: string) => {
    onChange(selected.filter((item) => item !== name))
  }

  return (
    <XStack gap={16} flexWrap="wrap" items="flex-start">
      <StationPanel
        title="未选择电站"
        keyword={leftKeyword}
        onKeywordChange={(value) => {
          setLeftKeyword(value)
          setLeftPage(1)
        }}
        items={leftItems}
        page={leftPage}
        onPageChange={setLeftPage}
        checked={[]}
        onToggle={add}
      />
      <StationPanel
        title="已选择电站"
        keyword={rightKeyword}
        onKeywordChange={(value) => {
          setRightKeyword(value)
          setRightPage(1)
        }}
        items={rightItems}
        page={rightPage}
        onPageChange={setRightPage}
        checked={selected}
        onToggle={remove}
      />
    </XStack>
  )
}

export default function AccountEditPage() {
  const router = useRouter()
  const params = useLocalSearchParams<{ id?: string | string[] }>()
  const rawId = Array.isArray(params.id) ? params.id[0] : params.id
  const routeId = String(rawId ?? '0')
  const editing = routeId !== '0'
  const title = editing ? '编辑账号' : '新增账号'

  const scrollControl = useScrollControl()
  const fullNameRef = useRef<{ focus: () => void }>(null)
  const phoneRef = useRef<{ focus: () => void }>(null)
  const passwordRef = useRef<{ focus: () => void }>(null)
  const [form, setForm] = useState<AccountFormState>(EMPTY_FORM)
  const [roles, setRoles] = useState<AccountRoleOption[]>([])
  const [stations, setStations] = useState<AccountStationOption[]>([])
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
  const [, setNotice] = useNotice()
  const [outsideOpen, setOutsideOpen] = useState(false)
  const [blockedOpen, setBlockedOpen] = useState(false)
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

  function update<K extends keyof AccountFormState>(key: K, value: AccountFormState[K]) {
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
      scrollControl?.scrollToTop()
      return
    }

    setSaving(true)
    try {
      await saveAccount(buildPayload(form, editing ? routeId : undefined))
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

  return (
    <PageShell title={title}>
      {loadError ? (
        <XStack gap={12} items="center" flexWrap="wrap">
          <Text flex={1} minW={0} fontSize={13} color="$red10">
            账号详情加载失败：{loadError}
          </Text>
          <AppButton size="xs" variant="link" disabled={loading} onPress={reload}>
            重试
          </AppButton>
        </XStack>
      ) : null}

      {optionsError ? (
        <XStack gap={12} items="center" flexWrap="wrap">
          <Text flex={1} minW={0} fontSize={13} color="$yellow11">
            {optionsError}，角色或电站选项可能不完整
          </Text>
          <AppButton size="xs" variant="link" disabled={loading} onPress={reload}>
            重新加载
          </AppButton>
        </XStack>
      ) : null}

      {formError ? (
        <Text fontSize={13} color="$red10">
          {formError}
        </Text>
      ) : null}

      

      {loading ? (
        <CardsSkeleton rows={2} />
      ) : !detailLoaded ? (
        <CardBox p={28} gap={12} items="center">
          <Text fontSize={14} color="$gray10">
            暂时无法读取账号详情，请重试
          </Text>
          <AppButton size="sm" onPress={reload}>
            重试
          </AppButton>
        </CardBox>
      ) : (
        <>
          <XStack gap={16} flexWrap="wrap" items="stretch">
            {/* 基本信息 */}
            <CardBox flex={1} minW={320} p={24} gap={16}>
              <Text fontSize={16} fontWeight="600" color="$color">
                基本信息
              </Text>

              <YStack gap={16}>
                <FormItem
                  label="姓名"
                  required
                  error={errors.fullName}
                  horizontal
                  labelWidth={120}
                >
                  <AppInput
                    value={form.fullName}
                    onChangeText={(value) => update('fullName', value)}
                    placeholder="请输入"
                    inputRef={fullNameRef}
                    returnKeyType="next"
                    onSubmitEditing={() => phoneRef.current?.focus()}
                    error={Boolean(errors.fullName)}
                  />
                </FormItem>

                <FormItem
                  label="角色"
                  required
                  error={errors.roleNames}
                  horizontal
                  labelWidth={120}
                >
                  <YStack
                    width="100%"
                    gap={8}
                    borderWidth={1}
                    borderColor={(errors.roleNames ? '$red9' : '$borderColor') as any}
                    rounded={6}
                    p={10}
                  >
                    {roles.length === 0 ? (
                      <Text fontSize={13} color="$gray10">
                        暂无可选角色
                      </Text>
                    ) : (
                      <ScrollView maxH={150} showsVerticalScrollIndicator>
                        <YStack gap={8}>
                          {roles.map((role) => (
                            <Checkbox
                              key={role.id}
                              label={role.name}
                              checked={form.roleNames.includes(role.name)}
                              onChange={() => toggleRole(role.name)}
                            />
                          ))}
                        </YStack>
                      </ScrollView>
                    )}
                  </YStack>
                </FormItem>

                <FormItem
                  label="登录手机号"
                  required
                  error={errors.phone}
                  horizontal
                  labelWidth={120}
                >
                  <AppInput
                    value={form.phone}
                    onChangeText={(value) =>
                      update('phone', value.replace(/\D/g, '').slice(0, 11))
                    }
                    placeholder="请输入"
                    inputRef={phoneRef}
                    returnKeyType="next"
                    onSubmitEditing={() => passwordRef.current?.focus()}
                    keyboardType="phone-pad"
                    error={Boolean(errors.phone)}
                  />
                </FormItem>

                <FormItem label="登陆密码" horizontal labelWidth={120}>
                  <AppInput
                    value={form.password}
                    onChangeText={(value) => update('password', value)}
                    placeholder="请输入"
                    inputRef={passwordRef}
                    returnKeyType="done"
                    secureTextEntry
                  />
                </FormItem>

                <FormItem label="用户工号" horizontal labelWidth={120}>
                  <AppInput
                    value={form.jobNumber}
                    onChangeText={(value) => update('jobNumber', value)}
                    placeholder="请输入"
                  />
                </FormItem>

                <FormItem label="职位" horizontal labelWidth={120}>
                  <AppInput
                    value={form.position}
                    onChangeText={(value) => update('position', value)}
                    placeholder="请输入"
                  />
                </FormItem>

                <FormItem label="性别" horizontal labelWidth={120}>
                  <RadioGroupField
                    value={form.gender}
                    onChange={(value) => update('gender', value)}
                    orientation="horizontal"
                    options={GENDER_OPTIONS}
                  />
                </FormItem>

                <FormItem label="状态" horizontal labelWidth={120}>
                  <RadioGroupField
                    value={form.state}
                    onChange={(value) => update('state', value)}
                    orientation="horizontal"
                    options={STATE_OPTIONS}
                  />
                </FormItem>

                <FormItem
                  label="服务到期时间"
                  error={errors.serviceExpireDate}
                  horizontal
                  labelWidth={120}
                >
                  <YStack gap={10} width="100%">
                    <RadioGroupField
                      value={form.serviceExpireType}
                      onChange={(value) => update('serviceExpireType', value)}
                      orientation="horizontal"
                      options={EXPIRE_OPTIONS}
                    />
                    {form.serviceExpireType === 'temporary' ? (
                      <YStack maxW={260} width="100%">
                        <DateField
                          value={form.serviceExpireDate}
                          onChange={(value) => update('serviceExpireDate', value)}
                          mode="date"
                          placeholder="请选择日期"
                        />
                      </YStack>
                    ) : null}
                  </YStack>
                </FormItem>

                <FormItem label="描述" horizontal labelWidth={120}>
                  <YStack gap={4} width="100%">
                    <AppTextArea
                      value={form.description}
                      onChangeText={(value) =>
                        update('description', value.slice(0, MAX_DESCRIPTION))
                      }
                      placeholder="请输入"
                      numberOfLines={4}
                    />
                    <Text fontSize={12} color="$gray10" self="flex-end">
                      {form.description.length}/{MAX_DESCRIPTION}
                    </Text>
                  </YStack>
                </FormItem>
              </YStack>
            </CardBox>

            {/* 区域权限分配 */}
            <CardBox flex={1} minW={320} p={24} gap={12}>
              <XStack justify="space-between" items="baseline" gap={8} flexWrap="wrap">
                <Text fontSize={16} fontWeight="600" color="$color">
                  区域权限分配
                </Text>
                <Text fontSize={13} color="$gray10">
                  （默认自动分配已勾选区域下的全部电站）
                </Text>
              </XStack>

              <YStack maxW={508} width="100%">
                <AppInput
                  value={areaKeyword}
                  onChangeText={setAreaKeyword}
                  placeholder="请输入查询"
                  allowClear
                />
              </YStack>

              <YStack
                borderWidth={1}
                borderColor="$borderColor"
                rounded={6}
                p={12}
                minH={360}
                overflow="hidden"
              >
                {filteredProvinces.length === 0 ? (
                  <Text fontSize={13} color="$gray10">
                    没有匹配的区域
                  </Text>
                ) : (
                  <ScrollView maxH={496} showsVerticalScrollIndicator>
                    <YStack gap={8}>
                      {filteredProvinces.map((province) => (
                        <Checkbox
                          key={province}
                          label={province}
                          checked={selectedProvinceKeys.includes(`province:${province}`)}
                          onChange={() => toggleProvince(province)}
                        />
                      ))}
                    </YStack>
                  </ScrollView>
                )}
              </YStack>

              {preservedAreaCount > 0 ? (
                <Text fontSize={12} color="$gray10">
                  另有 {preservedAreaCount} 项区域树授权将原样保留
                </Text>
              ) : null}
            </CardBox>
          </XStack>

          {/* 区域权限外授权 / 内屏蔽单个电站（参考页底部两列栅格） */}
          <XStack gap={16} flexWrap="wrap" items="flex-start">
            <CollapseCard
              title="区域权限外授权单个电站"
              open={outsideOpen}
              onToggle={() => setOutsideOpen((prev) => !prev)}
            >
              <StationTransfer
                options={stations}
                selected={form.outsideStations}
                onChange={(next) => update('outsideStations', next)}
              />
            </CollapseCard>

            <CollapseCard
              title="区域权限内屏蔽单个电站"
              open={blockedOpen}
              onToggle={() => setBlockedOpen((prev) => !prev)}
            >
              <StationTransfer
                options={stations}
                selected={form.blockedStations}
                onChange={(next) => update('blockedStations', next)}
              />
            </CollapseCard>
          </XStack>

          {/* 底部操作条：手机上吸底，桌面保持行内右对齐 */}
          <FormActions>
            <AppButton variant="default" onPress={reset} disabled={saving}>
              重置
            </AppButton>
            <AppButton
              variant="primary"
              onPress={() => void submit()}
              loading={saving}
              disabled={submitDisabled}
            >
              提交
            </AppButton>
          </FormActions>
        </>
      )}
    </PageShell>
  )
}
