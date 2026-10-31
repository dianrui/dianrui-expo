import { useRouter } from 'expo-router'
import { useCallback, useEffect, useRef, useState } from 'react'
import {
  Modal,
  Pressable,
  ScrollView,
  useWindowDimensions,
} from 'react-native'
import { Text, XStack, YStack } from 'tamagui'

import { PageBreadcrumb } from '@/components/PageBreadcrumb'
import { AppInput } from '@/components/form/Input'
import { AppSelect } from '@/components/form/Select'
import { AppButton } from '@/components/ui/Button'
import { NavIcon } from '@/components/icons'
import { ApiError } from '@/lib/api/client'
import {
  appointAlarmDispatch,
  clearAlarm,
  clearSiteAlarm,
  getAlarmDispatchPage,
  getOperationManList,
  getResponsiblePersonList,
  type AlarmDispatchItem,
  type AlarmDispatchSite,
  type AlarmDispatchStatus,
  type WorkOrderPerson,
} from '@/lib/api/work-order-dispatch'

const PAGE_SIZE = 10
const PAGE_SIZE_OPTIONS = [10, 20, 50, 100]
/** 源站 .alarm-table 的 grid 列宽（min-width: 1080px） */
const TABLE_WIDTH = 995

const STATUS_OPTIONS: { label: string; value: AlarmDispatchStatus }[] = [
  { label: '当前告警', value: 'NOT_RECOVERED' },
  { label: '历史告警', value: 'RECOVERED' },
]

const ORDERED_OPTIONS = [
  { label: '未派单', value: 'false' },
  { label: '已派单', value: 'true' },
]

const TABLE_COLUMNS = [
  { key: 'devName', title: '设备名称', width: 160 },
  { key: 'category', title: '故障类型', width: 120 },
  { key: 'alarmCause', title: '告警类型', width: 130 },
  { key: 'devSn', title: '告警SN', width: 175 },
  { key: 'raiseTime', title: '告警时间', width: 140 },
  { key: 'level', title: '级别', width: 80 },
  { key: 'actions', title: '操作', width: 190 },
] as const

type Filters = {
  keyword: string
  ordered: boolean
  status: AlarmDispatchStatus
}

type LoadQuery = Filters & {
  page: number
  pageSize: number
}

type FieldErrors = {
  operationMan?: string
  responsiblePerson?: string
}

type ConfirmState =
  | { item: AlarmDispatchItem; kind: 'alarm' }
  | { kind: 'site'; site: AlarmDispatchSite }

type PickerKey = 'operationMan' | 'responsiblePerson'

const DEFAULT_FILTERS: Filters = {
  keyword: '',
  ordered: false,
  status: 'NOT_RECOVERED',
}

function display(value: unknown, fallback = '-') {
  if (value === null || value === undefined || value === '') return fallback
  return String(value)
}

function errorText(error: unknown, fallback: string) {
  if (error instanceof ApiError) {
    if (error.code === 401) {
      return '未登录或登录已过期，请重新登录后再试。'
    }
    if (error.code === 500) {
      return `服务暂时不可用（500）：${error.message}`
    }
    return error.message
  }
  return error instanceof Error ? error.message : fallback
}

/** 源站 levelClass：按 alarmLevelDesc 的文案映射标签配色 */
function levelStyle(level: null | string | undefined) {
  if (level === '紧急') {
    return { bg: '#fff1f0', border: '#ffa39e', color: '#cf1322' }
  }
  if (level === '重要') {
    return { bg: '#fff7e6', border: '#ffd591', color: '#d46b08' }
  }
  if (level === '忽略') {
    return { bg: '#f5f5f5', border: '#d9d9d9', color: '#595959' }
  }
  return { bg: '#fffbe6', border: '#ffe58f', color: '#d89614' }
}

function LevelTag({ level }: { level: null | string | undefined }) {
  const style = levelStyle(level)
  return (
    <XStack
      minW={40}
      px={8}
      py={2}
      rounded={12}
      borderWidth={1}
      borderColor={style.border as any}
      bg={style.bg as any}
      items="center"
      justify="center"
    >
      <Text fontSize={11} color={style.color as any} numberOfLines={1}>
        {display(level)}
      </Text>
    </XStack>
  )
}

function LinkAction({
  color,
  disabled,
  label,
  onPress,
}: {
  color: string
  disabled?: boolean
  label: string
  onPress: () => void
}) {
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      hitSlop={6}
      onPress={onPress}
      style={{ opacity: disabled ? 0.45 : 1 }}
    >
      <Text fontSize={12} color={color as any}>
        {label}
      </Text>
    </Pressable>
  )
}

function OutlinePill({
  color,
  disabled,
  label,
  onPress,
}: {
  color: string
  disabled?: boolean
  label: string
  onPress: () => void
}) {
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPress}
      style={{ opacity: disabled ? 0.45 : 1 }}
    >
      <XStack
        height={30}
        px={12}
        rounded={16}
        borderWidth={1}
        borderColor={color as any}
        items="center"
        justify="center"
      >
        <Text fontSize={14} color={color as any}>
          {label}
        </Text>
      </XStack>
    </Pressable>
  )
}

function AlarmTable({
  busy,
  onClear,
  onDispatch,
  site,
}: {
  busy: boolean
  onClear: (item: AlarmDispatchItem) => void
  onDispatch: (item: AlarmDispatchItem) => void
  site: AlarmDispatchSite
}) {
  const items = Array.isArray(site.itemList) ? site.itemList : []
  const lastIndex = TABLE_COLUMNS.length - 1

  return (
    <ScrollView horizontal showsHorizontalScrollIndicator style={{ width: '100%' }}>
      <YStack
        minW={TABLE_WIDTH}
        mb={12}
        ml={18}
        mr={18}
        rounded={8}
        overflow="hidden"
      >
        <XStack bg="#dfeeff" minH={40} items="center">
          {TABLE_COLUMNS.map((column, index) => (
            <XStack
              key={column.key}
              width={column.width}
              minH={40}
              px={12}
              items="center"
              borderRightWidth={index === lastIndex ? 0 : 1}
              borderColor="rgb(255 255 255 / 80%)"
            >
              <Text fontSize={12} fontWeight="600" color="#1f2937" numberOfLines={1}>
                {column.title}
              </Text>
            </XStack>
          ))}
        </XStack>

        {items.length === 0 ? (
          <XStack
            minH={44}
            items="center"
            justify="center"
            borderBottomWidth={1}
            borderColor="$borderColor"
          >
            <Text fontSize={12} color="$gray10">
              暂无告警
            </Text>
          </XStack>
        ) : (
          items.map((item, rowIndex) => (
            <XStack
              key={`${site.siteUuid}-${String(item.id ?? rowIndex)}`}
              minH={44}
              items="center"
              borderBottomWidth={1}
              borderColor="$borderColor"
            >
              <XStack
                width={160}
                px={12}
                items="center"
                borderRightWidth={1}
                borderColor="$borderColor"
              >
                <Text fontSize={12} color="$color" numberOfLines={1}>
                  {display(item.devName)}
                </Text>
              </XStack>
              <XStack
                width={120}
                px={12}
                items="center"
                borderRightWidth={1}
                borderColor="$borderColor"
              >
                <Text fontSize={12} color="$color" numberOfLines={1}>
                  {display(item.category)}
                </Text>
              </XStack>
              <XStack
                width={130}
                px={12}
                items="center"
                borderRightWidth={1}
                borderColor="$borderColor"
              >
                <Text fontSize={12} color="$color" numberOfLines={1}>
                  {display(item.alarmCause || item.name)}
                </Text>
              </XStack>
              <XStack
                width={175}
                px={12}
                items="center"
                borderRightWidth={1}
                borderColor="$borderColor"
              >
                <Text fontSize={12} color="$color" numberOfLines={1}>
                  {display(item.devSn)}
                </Text>
              </XStack>
              <XStack
                width={140}
                px={12}
                items="center"
                borderRightWidth={1}
                borderColor="$borderColor"
              >
                <Text fontSize={12} color="$color" numberOfLines={1}>
                  {display(item.raiseTime)}
                </Text>
              </XStack>
              <XStack
                width={80}
                px={12}
                items="center"
                borderRightWidth={1}
                borderColor="$borderColor"
              >
                <LevelTag level={item.alarmLevelDesc} />
              </XStack>
              <XStack width={190} px={12} items="center" justify="center" gap={12}>
                <LinkAction
                  color="#1677ff"
                  disabled={busy}
                  label="单独派单"
                  onPress={() => onDispatch(item)}
                />
                <LinkAction
                  color="#ff4d4f"
                  disabled={busy}
                  label="消除单条"
                  onPress={() => onClear(item)}
                />
              </XStack>
            </XStack>
          ))
        )}
      </YStack>
    </ScrollView>
  )
}

function PersonPicker({
  disabled,
  error,
  label,
  loading,
  onQueryChange,
  onSelect,
  onToggle,
  open,
  people,
  query,
  value,
}: {
  disabled?: boolean
  error?: string
  label: string
  loading: boolean
  onQueryChange: (text: string) => void
  onSelect: (uuid: string) => void
  onToggle: () => void
  open: boolean
  people: WorkOrderPerson[]
  query: string
  value: string
}) {
  const selected = people.find((person) => person.uuid === value)
  const keyword = query.trim().toLowerCase()
  const filtered = keyword
    ? people.filter((person) =>
        String(person.fullName ?? '')
          .toLowerCase()
          .includes(keyword)
      )
    : people

  return (
    <YStack gap={6}>
      <XStack items="center" gap={2}>
        <Text fontSize={12} color="$red10">
          *
        </Text>
        <Text fontSize={12} color="$gray10">
          {label}
        </Text>
      </XStack>

      <Pressable
        accessibilityRole="button"
        disabled={disabled || loading}
        onPress={onToggle}
      >
        <XStack
          height={40}
          px={12}
          rounded={6}
          borderWidth={1}
          borderColor={(error ? '$red7' : '$borderColor') as any}
          bg="$background"
          items="center"
          justify="space-between"
          gap={8}
          opacity={disabled ? 0.55 : 1}
        >
          <Text
            flex={1}
            minW={0}
            fontSize={13}
            numberOfLines={1}
            color={selected ? '$color' : '$placeholderColor'}
          >
            {loading ? '加载中…' : selected ? selected.fullName : '请选择'}
          </Text>
          <Text fontSize={12} color="$gray10">
            {open ? '▴' : '▾'}
          </Text>
        </XStack>
      </Pressable>

      {!loading && open ? (
        <YStack
          rounded={6}
          borderWidth={1}
          borderColor="$borderColor"
          bg="$backgroundStrong"
          overflow="hidden"
        >
          <YStack p={8} borderBottomWidth={1} borderColor="$borderColor">
            <AppInput
              value={query}
              onChangeText={onQueryChange}
              placeholder="搜索姓名"
            />
          </YStack>
          <ScrollView
            nestedScrollEnabled
            showsVerticalScrollIndicator
            style={{ maxHeight: 180 }}
          >
            <YStack>
              {filtered.length === 0 ? (
                <Text px={12} py={10} fontSize={12} color="$gray10">
                  {people.length === 0 ? '暂无可选人员' : '无匹配人员'}
                </Text>
              ) : (
                filtered.map((person) => {
                  const active = person.uuid === value
                  return (
                    <Pressable
                      key={person.uuid}
                      accessibilityRole="button"
                      onPress={() => onSelect(person.uuid)}
                    >
                      <XStack
                        px={12}
                        py={9}
                        items="center"
                        gap={8}
                        bg={(active ? '$blue2' : 'transparent') as any}
                        hoverStyle={{ bg: '$backgroundHover' }}
                      >
                        <Text
                          flex={1}
                          minW={0}
                          fontSize={13}
                          numberOfLines={1}
                          color={(active ? '#1677ff' : '$color') as any}
                        >
                          {display(person.fullName)}
                        </Text>
                        {active ? (
                          <Text fontSize={12} color={'#1677ff' as any}>
                            ✓
                          </Text>
                        ) : null}
                      </XStack>
                    </Pressable>
                  )
                })
              )}
            </YStack>
          </ScrollView>
        </YStack>
      ) : null}

      {error ? (
        <Text fontSize={12} color="$red10">
          {error}
        </Text>
      ) : null}
    </YStack>
  )
}

export default function AlarmDispatchPage() {
  const router = useRouter()
  const { width } = useWindowDimensions()
  const narrow = width < 900

  const [keyword, setKeyword] = useState('')
  const [status, setStatus] = useState<AlarmDispatchStatus>('NOT_RECOVERED')
  const [ordered, setOrdered] = useState<'false' | 'true'>('false')

  const [filters, setFilters] = useState<Filters>(DEFAULT_FILTERS)
  const [sites, setSites] = useState<AlarmDispatchSite[]>([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(PAGE_SIZE)
  const [expanded, setExpanded] = useState<Record<string, boolean>>({})
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<null | string>(null)
  const [notice, setNotice] = useState<null | string>(null)

  const requestSeq = useRef(0)
  const navigateTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  const load = useCallback(async (query: LoadQuery) => {
    const seq = requestSeq.current + 1
    requestSeq.current = seq
    setLoading(true)
    setError(null)

    try {
      const body = await getAlarmDispatchPage({
        current: query.page,
        keyword: query.keyword.trim() || undefined,
        ordered: query.ordered,
        pageSize: query.pageSize,
        status: query.status,
      })
      if (seq !== requestSeq.current) return

      const list = Array.isArray(body.data) ? body.data : []
      setSites(list)
      setTotal(typeof body.total === 'number' ? body.total : 0)
      setPage(query.page)
      setPageSize(query.pageSize)
      setExpanded((prev) => {
        const next = { ...prev }
        for (const site of list) {
          if (next[site.siteUuid] === undefined) next[site.siteUuid] = true
        }
        return next
      })
    } catch (err) {
      if (seq !== requestSeq.current) return
      setSites([])
      setTotal(0)
      setError(errorText(err, '获取告警派单数据失败'))
    } finally {
      if (seq === requestSeq.current) setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load({ ...DEFAULT_FILTERS, page: 1, pageSize: PAGE_SIZE })
  }, [load])

  useEffect(
    () => () => {
      if (navigateTimer.current) clearTimeout(navigateTimer.current)
    },
    []
  )

  const handleQuery = () => {
    const next: Filters = {
      keyword,
      ordered: ordered === 'true',
      status,
    }
    setNotice(null)
    setFilters(next)
    void load({ ...next, page: 1, pageSize })
  }

  const handleReset = () => {
    setKeyword('')
    setStatus('NOT_RECOVERED')
    setOrdered('false')
    setNotice(null)
    setFilters(DEFAULT_FILTERS)
    void load({ ...DEFAULT_FILTERS, page: 1, pageSize: PAGE_SIZE })
  }

  const handlePage = (nextPage: number) => {
    if (nextPage < 1) return
    setNotice(null)
    void load({ ...filters, page: nextPage, pageSize })
  }

  const handlePageSize = (nextSize: number) => {
    if (nextSize === pageSize) return
    setNotice(null)
    setPageSize(nextSize)
    void load({ ...filters, page: 1, pageSize: nextSize })
  }

  const toggleSite = (siteUuid: string) =>
    setExpanded((prev) => ({ ...prev, [siteUuid]: !prev[siteUuid] }))

  /* ---------------------------------------------------------------------- */
  /* 派单弹窗                                                                */
  /* ---------------------------------------------------------------------- */

  const [dispatchOpen, setDispatchOpen] = useState(false)
  const [dispatchSite, setDispatchSite] = useState<AlarmDispatchSite | null>(null)
  const [dispatchItem, setDispatchItem] = useState<AlarmDispatchItem | null>(null)
  const [responsibleId, setResponsibleId] = useState('')
  const [operationManId, setOperationManId] = useState('')
  const [responsibleOptions, setResponsibleOptions] = useState<WorkOrderPerson[]>([])
  const [operationManOptions, setOperationManOptions] = useState<WorkOrderPerson[]>([])
  const [personLoading, setPersonLoading] = useState(false)
  const [personError, setPersonError] = useState<null | string>(null)
  const [submitting, setSubmitting] = useState(false)
  const [dispatchError, setDispatchError] = useState<null | string>(null)
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({})
  const [openPicker, setOpenPicker] = useState<null | PickerKey>(null)
  const [personQuery, setPersonQuery] = useState<Record<PickerKey, string>>({
    operationMan: '',
    responsiblePerson: '',
  })

  const personLoadSeq = useRef(0)

  const loadPeople = async (site: AlarmDispatchSite) => {
    const seq = personLoadSeq.current + 1
    personLoadSeq.current = seq
    setPersonLoading(true)
    setPersonError(null)

    const [responsible, operationMan] = await Promise.allSettled([
      getResponsiblePersonList(site.regionId ?? undefined, site.siteUuid),
      getOperationManList(),
    ])
    if (seq !== personLoadSeq.current) return

    setResponsibleOptions(
      responsible.status === 'fulfilled' && Array.isArray(responsible.value)
        ? responsible.value
        : []
    )
    setOperationManOptions(
      operationMan.status === 'fulfilled' && Array.isArray(operationMan.value)
        ? operationMan.value
        : []
    )
    if (responsible.status === 'rejected') {
      setPersonError(errorText(responsible.reason, '工作负责人列表加载失败'))
    } else if (operationMan.status === 'rejected') {
      setPersonError(errorText(operationMan.reason, '接单人列表加载失败'))
    }
    setPersonLoading(false)
  }

  const openDispatch = (site: AlarmDispatchSite, item?: AlarmDispatchItem) => {
    setDispatchSite(site)
    setDispatchItem(item ?? null)
    setResponsibleId('')
    setOperationManId('')
    setResponsibleOptions([])
    setOperationManOptions([])
    setPersonError(null)
    setFieldErrors({})
    setDispatchError(null)
    setOpenPicker(null)
    setPersonQuery({ operationMan: '', responsiblePerson: '' })
    setDispatchOpen(true)
    void loadPeople(site)
  }

  const closeDispatch = () => {
    if (submitting) return
    personLoadSeq.current += 1
    setDispatchOpen(false)
    setOpenPicker(null)
    setPersonError(null)
    setDispatchError(null)
    setFieldErrors({})
  }

  const togglePicker = (key: PickerKey) => {
    setOpenPicker((prev) => (prev === key ? null : key))
  }

  const selectPerson = (key: PickerKey, uuid: string) => {
    if (key === 'responsiblePerson') {
      setResponsibleId(uuid)
      setFieldErrors((prev) => ({ ...prev, responsiblePerson: undefined }))
    } else {
      setOperationManId(uuid)
      setFieldErrors((prev) => ({ ...prev, operationMan: undefined }))
    }
    setOpenPicker(null)
  }

  const submitDispatch = async () => {
    if (submitting) return

    const nextErrors: FieldErrors = {}
    if (!responsibleId) nextErrors.responsiblePerson = '请选择工作负责人'
    if (!operationManId) nextErrors.operationMan = '请选择接单人'
    setFieldErrors(nextErrors)
    if (nextErrors.responsiblePerson || nextErrors.operationMan) return

    const site = dispatchSite
    if (!site?.siteUuid || !site?.regionId) {
      setDispatchError('派单信息不完整')
      return
    }

    const item = dispatchItem
    const payload = {
      operationManUuid: operationManId,
      regionId: site.regionId,
      responsiblePersonUuid: responsibleId,
      siteUuid: site.siteUuid,
      ...(item
        ? {
            alarmMessageIdList: item.id ? [Number(item.id)] : undefined,
            id: String(item.id),
          }
        : {}),
    }

    setSubmitting(true)
    setDispatchError(null)
    try {
      const response = await appointAlarmDispatch(payload)
      if (response.success === false) {
        setDispatchError(response.msg || '派单失败')
        return
      }

      // 源站：message.success('派单成功') → 关闭弹窗 → 跳转告警消缺工单列表
      setNotice('派单成功')
      setDispatchOpen(false)
      if (navigateTimer.current) clearTimeout(navigateTimer.current)
      navigateTimer.current = setTimeout(() => {
        router.push('/oam/work-orders?type=ALARM_LOSS_ORDER' as any)
      }, 900)
    } catch (err) {
      setDispatchError(errorText(err, '派单失败'))
    } finally {
      setSubmitting(false)
    }
  }

  /* ---------------------------------------------------------------------- */
  /* 消除确认                                                                */
  /* ---------------------------------------------------------------------- */

  const [confirm, setConfirm] = useState<null | ConfirmState>(null)
  const [clearing, setClearing] = useState(false)
  const [confirmError, setConfirmError] = useState<null | string>(null)

  const openConfirmSite = (site: AlarmDispatchSite) => {
    setConfirm({ kind: 'site', site })
    setConfirmError(null)
  }

  const openConfirmAlarm = (item: AlarmDispatchItem) => {
    setConfirm({ item, kind: 'alarm' })
    setConfirmError(null)
  }

  const closeConfirm = () => {
    if (clearing) return
    setConfirm(null)
    setConfirmError(null)
  }

  const submitConfirm = async () => {
    if (!confirm || clearing) return
    setClearing(true)
    setConfirmError(null)
    try {
      const response =
        confirm.kind === 'site'
          ? await clearSiteAlarm(confirm.site.siteUuid)
          : await clearAlarm(String(confirm.item.id))
      if (response.success === false) {
        setConfirmError(response.msg || '消除失败')
        return
      }
      setConfirm(null)
      setNotice('消除成功')
      await load({ ...filters, page, pageSize })
    } catch (err) {
      setConfirmError(errorText(err, '消除失败'))
    } finally {
      setClearing(false)
    }
  }

  const pages = Math.max(1, Math.ceil(total / pageSize))
  const confirmTitle =
    confirm?.kind === 'site'
      ? '确认消除该电站的全部告警？'
      : '确认消除该告警？'
  const confirmContent =
    confirm?.kind === 'site'
      ? `确认消除「${display(confirm.site.siteName)}」的全部告警？`
      : confirm?.kind === 'alarm'
        ? `确认消除告警「${display(
            confirm.item.name || confirm.item.alarmCause
          )}」？`
        : ''

  return (
    <YStack gap={16} width="100%">
      <PageBreadcrumb pageTitle="一键派单" />

      {notice ? (
        <XStack
          rounded={10}
          borderWidth={1}
          borderColor="$green7"
          bg="$green2"
          px={14}
          py={10}
          justify="space-between"
          items="center"
          gap={10}
        >
          <Text fontSize={13} color="$green10" flex={1}>
            {notice}
          </Text>
          <Pressable accessibilityRole="button" hitSlop={8} onPress={() => setNotice(null)}>
            <Text fontSize={18} color="$green10">
              ×
            </Text>
          </Pressable>
        </XStack>
      ) : null}

      <YStack
        rounded={12}
        borderWidth={1}
        borderColor="$borderColor"
        bg="$backgroundStrong"
        px={narrow ? 14 : 24}
        py={narrow ? 14 : 20}
      >
        <XStack
          gap={12}
          flexWrap="wrap"
          items="flex-end"
          justify="space-between"
        >
          <XStack
            gap={8}
            flexWrap="wrap"
            items="center"
            flex={1}
            minW={0}
          >
            <Text fontSize={14} color="$color">
              搜索：
            </Text>
            <YStack width={narrow ? '100%' : 300} maxW="100%">
              <AppInput
                value={keyword}
                onChangeText={setKeyword}
                placeholder="请输入电站名称或设备SN"
              />
            </YStack>

            <Text fontSize={14} color="$color" ml={narrow ? 0 : 8}>
              告警状态：
            </Text>
            <YStack width={narrow ? '100%' : 180}>
              <AppSelect
                options={STATUS_OPTIONS}
                value={status}
                onChange={(value) => setStatus(value as AlarmDispatchStatus)}
              />
            </YStack>

            <Text fontSize={14} color="$color" ml={narrow ? 0 : 8}>
              是否已派单：
            </Text>
            <YStack width={narrow ? '100%' : 180}>
              <AppSelect
                options={ORDERED_OPTIONS}
                value={ordered}
                onChange={(value) => setOrdered(value as 'false' | 'true')}
              />
            </YStack>
          </XStack>

          <XStack
            gap={8}
            width={narrow ? '100%' : undefined}
            justify={narrow ? 'flex-end' : undefined}
          >
            <AppButton size="sm" variant="outline" onPress={handleReset}>
              重 置
            </AppButton>
            <AppButton size="sm" onPress={handleQuery}>
              查 询
            </AppButton>
          </XStack>
        </XStack>
      </YStack>

      <YStack
        rounded={12}
        borderWidth={1}
        borderColor="$borderColor"
        bg="$backgroundStrong"
        overflow="hidden"
      >
        {loading && sites.length === 0 ? (
          <YStack py={64} items="center">
            <Text fontSize={13} color="$gray10">
              加载中…
            </Text>
          </YStack>
        ) : error ? (
          <YStack px={16} py={20} gap={10} items="center">
            <Text fontSize={13} color="$red10" text="center">
              获取告警派单数据失败：{error}
            </Text>
            <AppButton
              size="sm"
              variant="outline"
              onPress={() => void load({ ...filters, page, pageSize })}
            >
              重试
            </AppButton>
          </YStack>
        ) : sites.length === 0 ? (
          <YStack py={72} items="center">
            <Text fontSize={14} color="$gray10">
              暂无数据
            </Text>
          </YStack>
        ) : (
          <YStack gap={16} p={16} opacity={loading ? 0.6 : 1}>
            {sites.map((site) => {
              const siteExpanded = expanded[site.siteUuid] !== false
              return (
                <YStack
                  key={site.siteUuid}
                  rounded={12}
                  borderWidth={1}
                  borderColor="$borderColor"
                  bg="$backgroundStrong"
                  overflow="hidden"
                >
                  <XStack
                    minH={58}
                    px={18}
                    py={8}
                    items="center"
                    justify="space-between"
                    gap={10}
                    flexWrap="wrap"
                  >
                    <XStack items="center" gap={10} minW={0} flex={1}>
                      <YStack width={4} height={18} bg="#1677ff" />
                      <Text
                        fontSize={16}
                        fontWeight="600"
                        color="$color"
                        numberOfLines={1}
                      >
                        {display(site.siteName)}
                      </Text>
                    </XStack>

                    <XStack gap={10} items="center">
                      <OutlinePill
                        color="#1677ff"
                        disabled={loading || submitting || personLoading}
                        label="一键派单"
                        onPress={() => void openDispatch(site)}
                      />
                      <OutlinePill
                        color="#ff4d4f"
                        disabled={loading || submitting || personLoading}
                        label="一键消除"
                        onPress={() => openConfirmSite(site)}
                      />
                      <Pressable
                        accessibilityLabel={siteExpanded ? '收起工单' : '展开工单'}
                        accessibilityRole="button"
                        hitSlop={6}
                        onPress={() => toggleSite(site.siteUuid)}
                      >
                        <YStack
                          width={24}
                          height={30}
                          items="center"
                          justify="center"
                          style={{
                            transform: [
                              { rotate: siteExpanded ? '180deg' : '0deg' },
                            ],
                          }}
                        >
                          <NavIcon name="chevron" color="#8c8c8c" size={16} />
                        </YStack>
                      </Pressable>
                    </XStack>
                  </XStack>

                  {siteExpanded ? (
                    <AlarmTable
                      busy={loading || submitting || personLoading}
                      site={site}
                      onClear={openConfirmAlarm}
                      onDispatch={(item) => void openDispatch(site, item)}
                    />
                  ) : null}
                </YStack>
              )
            })}
          </YStack>
        )}

        <XStack
          justify="flex-end"
          items="center"
          gap={10}
          flexWrap="wrap"
          px={16}
          pb={16}
        >
          <Text fontSize={12} color="$gray10">
            每页
          </Text>
          <XStack gap={4}>
            {PAGE_SIZE_OPTIONS.map((size) => {
              const active = size === pageSize
              return (
                <Pressable
                  key={size}
                  accessibilityRole="button"
                  onPress={() => handlePageSize(size)}
                >
                  <YStack
                    px={8}
                    py={4}
                    rounded={4}
                    borderWidth={1}
                    borderColor={active ? '#1677ff' : '$borderColor'}
                    bg={active ? 'rgba(22, 119, 255, 0.08)' : 'transparent'}
                  >
                    <Text
                      fontSize={12}
                      color={active ? '#1677ff' : '$gray10'}
                    >
                      {size}
                    </Text>
                  </YStack>
                </Pressable>
              )
            })}
          </XStack>
          <Text fontSize={12} color="$gray10">
            条/页 · 第 {page} / {pages} 页
          </Text>
          <AppButton
            size="sm"
            variant="outline"
            disabled={loading || page <= 1}
            onPress={() => handlePage(page - 1)}
          >
            上一页
          </AppButton>
          <AppButton
            size="sm"
            variant="outline"
            disabled={loading || page >= pages}
            onPress={() => handlePage(page + 1)}
          >
            下一页
          </AppButton>
        </XStack>
      </YStack>

      {/* 派单弹窗：源站 Form 只有 工作负责人 / 接单人 两个必填项 */}
      <Modal
        animationType="fade"
        transparent
        visible={dispatchOpen}
        onRequestClose={closeDispatch}
      >
        <YStack
          flex={1}
          bg={'rgba(0, 0, 0, 0.45)' as any}
          items="center"
          justify="center"
          p={16}
        >
          <YStack
            width="100%"
            maxW={600}
            maxH={'90%' as any}
            rounded={10}
            borderWidth={1}
            borderColor="$borderColor"
            bg="$backgroundStrong"
            overflow="hidden"
          >
            <XStack
              px={20}
              py={14}
              justify="space-between"
              items="center"
              borderBottomWidth={1}
              borderColor="$borderColor"
            >
              <Text fontSize={16} fontWeight="700" color="$color">
                {dispatchItem?.devName ? '单独派单' : '一键派单'}
              </Text>
              <Pressable
                accessibilityRole="button"
                hitSlop={8}
                onPress={closeDispatch}
              >
                <Text fontSize={20} color="$gray10">
                  ×
                </Text>
              </Pressable>
            </XStack>

            <ScrollView style={{ flexShrink: 1 }}>
              <YStack p={20} gap={16}>
                <PersonPicker
                  disabled={submitting}
                  error={fieldErrors.responsiblePerson}
                  label="工作负责人"
                  loading={personLoading}
                  onQueryChange={(text) =>
                    setPersonQuery((prev) => ({
                      ...prev,
                      responsiblePerson: text,
                    }))
                  }
                  onSelect={(uuid) => selectPerson('responsiblePerson', uuid)}
                  onToggle={() => togglePicker('responsiblePerson')}
                  open={openPicker === 'responsiblePerson'}
                  people={responsibleOptions}
                  query={personQuery.responsiblePerson}
                  value={responsibleId}
                />

                <PersonPicker
                  disabled={submitting}
                  error={fieldErrors.operationMan}
                  label="接单人"
                  loading={personLoading}
                  onQueryChange={(text) =>
                    setPersonQuery((prev) => ({ ...prev, operationMan: text }))
                  }
                  onSelect={(uuid) => selectPerson('operationMan', uuid)}
                  onToggle={() => togglePicker('operationMan')}
                  open={openPicker === 'operationMan'}
                  people={operationManOptions}
                  query={personQuery.operationMan}
                  value={operationManId}
                />

                {personError ? (
                  <XStack gap={8} items="center" flexWrap="wrap">
                    <Text fontSize={12} color="$red10">
                      {personError}
                    </Text>
                    <Pressable
                      accessibilityRole="button"
                      onPress={() => {
                        if (dispatchSite) void loadPeople(dispatchSite)
                      }}
                    >
                      <Text fontSize={12} color="#1677ff">
                        重试
                      </Text>
                    </Pressable>
                  </XStack>
                ) : null}

                {dispatchError ? (
                  <Text fontSize={12} color="$red10">
                    {dispatchError}
                  </Text>
                ) : null}
              </YStack>
            </ScrollView>

            <XStack
              px={20}
              py={12}
              justify="flex-end"
              gap={8}
              borderTopWidth={1}
              borderColor="$borderColor"
            >
              <AppButton
                size="sm"
                variant="outline"
                disabled={submitting}
                onPress={closeDispatch}
              >
                取消
              </AppButton>
              <AppButton
                size="sm"
                disabled={submitting || personLoading}
                onPress={() => void submitDispatch()}
              >
                {submitting ? '提交中…' : '确定'}
              </AppButton>
            </XStack>
          </YStack>
        </YStack>
      </Modal>

      {/* 消除确认弹窗：源站 Modal.confirm 文案与危险按钮 */}
      <Modal
        animationType="fade"
        transparent
        visible={confirm !== null}
        onRequestClose={closeConfirm}
      >
        <YStack
          flex={1}
          bg={'rgba(0, 0, 0, 0.45)' as any}
          items="center"
          justify="center"
          p={16}
        >
          {confirm ? (
            <YStack
              width="100%"
              maxW={420}
              rounded={10}
              borderWidth={1}
              borderColor="$borderColor"
              bg="$backgroundStrong"
              overflow="hidden"
            >
              <YStack px={20} pt={20} pb={8} gap={10}>
                <Text fontSize={16} fontWeight="600" color="$color">
                  {confirmTitle}
                </Text>
                <Text fontSize={14} color="$color">
                  {confirmContent}
                </Text>
                {confirmError ? (
                  <Text fontSize={12} color="$red10">
                    {confirmError}
                  </Text>
                ) : null}
              </YStack>
              <XStack px={20} pb={18} pt={8} justify="flex-end" gap={8}>
                <AppButton
                  size="sm"
                  variant="outline"
                  disabled={clearing}
                  onPress={closeConfirm}
                >
                  取消
                </AppButton>
                <Pressable
                  accessibilityRole="button"
                  disabled={clearing}
                  onPress={() => void submitConfirm()}
                  style={{ opacity: clearing ? 0.6 : 1 }}
                >
                  <XStack
                    px={16}
                    py={12}
                    rounded={8}
                    bg="#ff4d4f"
                    items="center"
                    justify="center"
                  >
                    <Text fontSize={14} fontWeight="500" color="#fff">
                      {clearing ? '消除中…' : '确认'}
                    </Text>
                  </XStack>
                </Pressable>
              </XStack>
            </YStack>
          ) : null}
        </YStack>
      </Modal>
    </YStack>
  )
}
