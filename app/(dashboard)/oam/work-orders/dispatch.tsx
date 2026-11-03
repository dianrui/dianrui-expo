import { useRouter } from 'expo-router'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Spinner, Text, XStack, YStack } from 'tamagui'

import { DataTable, type DataTableColumn } from '@/components/DataTable'
import { PageShell } from '@/components/PageShell'
import { TablePager } from '@/components/TablePager'
import { CardBox, FilterCard, FilterGrid, FilterRow } from '@/components/kit/TableShell'
import { EmptyState } from '@/components/kit/EmptyState'
import { FormItem } from '@/components/kit/FormItem'
import { AppModal } from '@/components/kit/Modal'
import { Tag } from '@/components/kit/Tag'
import { AppInput } from '@/components/form/Input'
import { AppSelect } from '@/components/form/Select'
import { Alert } from '@/components/ui/Alert'
import { AppButton } from '@/components/ui/Button'
import { useAlarmPolicy } from '@/context/AlarmPolicyContext'
import { useTemplateConfig } from '@/context/TemplateConfigContext'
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

/**
 * 一键派单 / 单独派单
 *
 * 对应源站 src/views/oam/devops/work-order/alarm/dispatch.vue：
 *  - 顶部筛选卡：搜索（电站名称或设备 SN）· 告警状态 · 是否已派单 → 重置 / 查询；
 *  - 列表卡：按电站分组的告警卡片（站点名 + 一键派单 / 一键消除 / 展开）
 *    → 展开后的告警表（设备名称 / 故障类型 / 告警类型 / 告警SN / 告警时间 /
 *    级别 / 操作）→ 分页；
 *  - 派单弹窗：工作负责人*、接单人*，取消 / 确定；
 *  - 消除确认弹窗：源站 Modal.confirm 的标题、内容、危险确认按钮。
 *
 * 接口、入参、错误兜底与跳转逻辑保持原实现，只替换视图层控件。
 */

const PAGE_SIZE = 10
const PAGE_SIZE_OPTIONS = [10, 20, 50, 100]

const STATUS_OPTIONS: { label: string; value: AlarmDispatchStatus }[] = [
  { label: '当前告警', value: 'NOT_RECOVERED' },
  { label: '历史告警', value: 'RECOVERED' },
]

const ORDERED_OPTIONS = [
  { label: '未派单', value: 'false' },
  { label: '已派单', value: 'true' },
]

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

/** 源站 levelClass：等级文案 → kit Tag 变体（紧急红 / 重要橙 / 忽略灰 / 其余黄） */
function levelVariant(level: null | string | undefined) {
  if (level === '紧急') return 'error' as const
  if (level === '重要') return 'warning' as const
  if (level === '忽略') return 'default' as const
  return 'warning' as const
}

function LevelTag({ level }: { level: null | string | undefined }) {
  return (
    <Tag variant={levelVariant(level)} size="md">
      {display(level)}
    </Tag>
  )
}

/** 电站卡片内的告警表（源站 `.alarm-table` 的 7 列）。 */
function SiteAlarmTable({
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
  const rows = Array.isArray(site.itemList) ? site.itemList : []

  const columns = useMemo<DataTableColumn<AlarmDispatchItem>[]>(
    () => [
      {
        key: 'devName',
        title: '设备名称',
        width: 160,
        render: (row) => (
          <Text fontSize={14} lineHeight={22} color="$color" numberOfLines={1}>
            {display(row.devName)}
          </Text>
        ),
      },
      {
        key: 'category',
        title: '故障类型',
        width: 120,
        render: (row) => (
          <Text fontSize={14} lineHeight={22} color="$color" numberOfLines={1}>
            {display(row.category)}
          </Text>
        ),
      },
      {
        key: 'alarmCause',
        title: '告警类型',
        width: 130,
        render: (row) => (
          <Text fontSize={14} lineHeight={22} color="$color" numberOfLines={1}>
            {display(row.alarmCause || row.name)}
          </Text>
        ),
      },
      {
        key: 'devSn',
        title: '告警SN',
        width: 175,
        render: (row) => (
          <Text fontSize={14} lineHeight={22} color="$color" numberOfLines={1}>
            {display(row.devSn)}
          </Text>
        ),
      },
      {
        key: 'raiseTime',
        title: '告警时间',
        width: 140,
        render: (row) => (
          <Text fontSize={14} lineHeight={22} color="$color" numberOfLines={1}>
            {display(row.raiseTime)}
          </Text>
        ),
      },
      {
        key: 'level',
        title: '级别',
        width: 80,
        align: 'center',
        render: (row) => <LevelTag level={row.alarmLevelDesc} />,
      },
      {
        key: '__operation',
        title: '操作',
        width: 190,
        fixed: 'right',
        align: 'center',
        render: (row) => (
          <XStack gap={12} items="center" justify="center">
            <AppButton
              size="xs"
              variant="link"
              disabled={busy}
              onPress={() => onDispatch(row)}
            >
              单独派单
            </AppButton>
            <AppButton
              size="xs"
              variant="link"
              danger
              disabled={busy}
              onPress={() => onClear(row)}
            >
              消除单条
            </AppButton>
          </XStack>
        ),
      },
    ],
    [busy, onClear, onDispatch]
  )

  return (
    <DataTable
      columns={columns}
      rows={rows}
      rowKey={(row, index) => `${site.siteUuid}-${String(row.id ?? index)}`}
      size="small"
      emptyText="暂无告警"
    />
  )
}

export default function AlarmDispatchPage() {
  const router = useRouter()
  const { brandColor } = useTemplateConfig()
  const { shouldSuppress } = useAlarmPolicy()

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

  /** 按本机告警策略过滤：白名单设备、低于最低级别的告警不展示。 */
  const visibleSites = useMemo(
    () =>
      sites
        .map((site) => ({
          ...site,
          itemList: (site.itemList ?? []).filter(
            (item) => !shouldSuppress(item.devSn, item.alarmLevelDesc ?? item.alarmLevel)
          ),
        }))
        .filter((site) => site.itemList.length > 0),
    [shouldSuppress, sites]
  )

  const suppressedCount = useMemo(
    () =>
      sites.reduce(
        (sum, site) =>
          sum +
          (site.itemList ?? []).filter((item) =>
            shouldSuppress(item.devSn, item.alarmLevelDesc ?? item.alarmLevel)
          ).length,
        0
      ),
    [shouldSuppress, sites]
  )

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
    setNotice(null)
    setDispatchOpen(true)
    void loadPeople(site)
  }

  const closeDispatch = () => {
    if (submitting) return
    personLoadSeq.current += 1
    // 关闭时若人员请求仍在途，seq 已失效，这里复位 loading，避免站点按钮永久禁用。
    setPersonLoading(false)
    setDispatchOpen(false)
    setPersonError(null)
    setDispatchError(null)
    setFieldErrors({})
  }

  const selectPerson = (key: PickerKey, uuid: string) => {
    if (key === 'responsiblePerson') {
      setResponsibleId(uuid)
      setFieldErrors((prev) => ({ ...prev, responsiblePerson: undefined }))
    } else {
      setOperationManId(uuid)
      setFieldErrors((prev) => ({ ...prev, operationMan: undefined }))
    }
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

  const busy = loading || submitting || personLoading
  const dispatchTitle = dispatchItem?.devName ? '单独派单' : '一键派单'

  const responsibleSelectOptions = useMemo(
    () =>
      responsibleOptions.map((person) => ({
        label: display(person.fullName),
        value: person.uuid,
      })),
    [responsibleOptions]
  )

  const operationManSelectOptions = useMemo(
    () =>
      operationManOptions.map((person) => ({
        label: display(person.fullName),
        value: person.uuid,
      })),
    [operationManOptions]
  )

  const personPlaceholder = personLoading ? '加载中…' : '请选择'

  return (
    <PageShell title="一键派单">
      {notice ? (
        <Alert
          variant="success"
          title={notice}
          message={
            notice === '派单成功'
              ? '正在跳转告警消缺工单列表…'
              : '告警列表已刷新。'
          }
        />
      ) : null}

      <FilterCard
        actions={
          <>
            <AppButton variant="default" onPress={handleReset}>
              重置
            </AppButton>
            <AppButton variant="primary" onPress={handleQuery}>
              查询
            </AppButton>
          </>
        }
      >
        <FilterGrid>
          <FilterRow label="搜索">
            <AppInput
              value={keyword}
              onChangeText={setKeyword}
              placeholder="请输入电站名称或设备SN"
              allowClear
              onSubmitEditing={handleQuery}
            />
          </FilterRow>
          <FilterRow label="告警状态">
            <AppSelect
              options={STATUS_OPTIONS}
              value={status}
              onChange={(value) => setStatus(value as AlarmDispatchStatus)}
              placeholder="请选择"
            />
          </FilterRow>
          <FilterRow label="是否已派单">
            <AppSelect
              options={ORDERED_OPTIONS}
              value={ordered}
              onChange={(value) => setOrdered(value as 'false' | 'true')}
              placeholder="请选择"
            />
          </FilterRow>
        </FilterGrid>
      </FilterCard>

      <CardBox overflow="hidden">
        {loading && sites.length === 0 ? (
          <YStack py={64} items="center">
            <Spinner size="large" color="$gray9" />
          </YStack>
        ) : error ? (
          <YStack px={16} py={20} gap={12} items="flex-start">
            <Alert variant="error" title="获取告警派单数据失败" message={error} />
            <AppButton
              variant="default"
              onPress={() => void load({ ...filters, page, pageSize })}
            >
              重试
            </AppButton>
          </YStack>
        ) : visibleSites.length === 0 ? (
          <EmptyState text={suppressedCount > 0 ? '告警已按策略全部过滤' : '暂无数据'} />
        ) : (
          <YStack gap={16} p={16} opacity={loading ? 0.6 : 1}>
            {suppressedCount > 0 ? (
              <Alert
                variant="info"
                title="已按告警策略过滤"
                message={`已隐藏 ${suppressedCount} 条白名单 / 低级别告警。可在「系统管理 → 告警策略」中调整。`}
              />
            ) : null}
            {visibleSites.map((site) => {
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
                      <YStack width={4} height={18} bg={brandColor as never} />
                      <Text
                        flex={1}
                        minW={0}
                        fontSize={16}
                        fontWeight="600"
                        color="$color"
                        numberOfLines={1}
                      >
                        {display(site.siteName)}
                      </Text>
                    </XStack>

                    <XStack gap={10} items="center" flexWrap="wrap" justify="flex-end">
                      <AppButton
                        size="xs"
                        variant="default"
                        disabled={busy}
                        onPress={() => openDispatch(site)}
                      >
                        一键派单
                      </AppButton>
                      <AppButton
                        size="xs"
                        variant="default"
                        danger
                        disabled={busy}
                        onPress={() => openConfirmSite(site)}
                      >
                        一键消除
                      </AppButton>
                      <YStack
                        width={24}
                        height={30}
                        items="center"
                        justify="center"
                        rounded={4}
                        cursor="pointer"
                        aria-label={siteExpanded ? '收起工单' : '展开工单'}
                        onPress={() => toggleSite(site.siteUuid)}
                        hoverStyle={{ bg: '$backgroundHover' }}
                        pressStyle={{ opacity: 0.6 }}
                      >
                        <Text
                          fontSize={14}
                          lineHeight={16}
                          color="$gray10"
                          rotate={siteExpanded ? '180deg' : '0deg'}
                        >
                          ▾
                        </Text>
                      </YStack>
                    </XStack>
                  </XStack>

                  {siteExpanded ? (
                    <YStack px={18} pb={12}>
                      <SiteAlarmTable
                        busy={busy}
                        site={site}
                        onClear={openConfirmAlarm}
                        onDispatch={(item) => openDispatch(site, item)}
                      />
                    </YStack>
                  ) : null}
                </YStack>
              )
            })}
          </YStack>
        )}

        <XStack px={16} pb={16} width="100%">
          <TablePager
            page={page}
            pageSize={pageSize}
            pages={pages}
            total={total}
            loading={loading}
            pageSizeOptions={PAGE_SIZE_OPTIONS}
            onPageChange={handlePage}
            onPageSizeChange={handlePageSize}
          />
        </XStack>
      </CardBox>

      {/* 派单弹窗：源站 Form 只有 工作负责人 / 接单人 两个必填项 */}
      <AppModal
        open={dispatchOpen}
        onClose={closeDispatch}
        title={dispatchTitle}
        width={600}
        footer={
          <>
            <AppButton
              variant="default"
              disabled={submitting}
              onPress={closeDispatch}
            >
              取消
            </AppButton>
            <AppButton
              loading={submitting}
              disabled={submitting || personLoading}
              onPress={() => void submitDispatch()}
            >
              {submitting ? '提交中…' : '确定'}
            </AppButton>
          </>
        }
      >
        <YStack width="100%" gap={16}>
          {personError ? (
            <YStack width="100%" gap={8} items="flex-start">
              <Alert
                variant="error"
                title="人员列表加载失败"
                message={personError}
              />
              <AppButton
                size="sm"
                variant="link"
                onPress={() => {
                  if (dispatchSite) void loadPeople(dispatchSite)
                }}
              >
                重试
              </AppButton>
            </YStack>
          ) : null}

          <FormItem
            label="工作负责人"
            required
            error={fieldErrors.responsiblePerson}
          >
            <AppSelect
              value={responsibleId}
              options={responsibleSelectOptions}
              onChange={(value) => selectPerson('responsiblePerson', value)}
              placeholder={personPlaceholder}
              disabled={submitting || personLoading}
            />
          </FormItem>

          <FormItem label="接单人" required error={fieldErrors.operationMan}>
            <AppSelect
              value={operationManId}
              options={operationManSelectOptions}
              onChange={(value) => selectPerson('operationMan', value)}
              placeholder={personPlaceholder}
              disabled={submitting || personLoading}
            />
          </FormItem>

          {dispatchError ? (
            <Alert variant="error" title="派单失败" message={dispatchError} />
          ) : null}
        </YStack>
      </AppModal>

      {/* 消除确认弹窗：源站 Modal.confirm 文案与危险按钮 */}
      <AppModal
        open={confirm !== null}
        onClose={closeConfirm}
        title={confirmTitle}
        width={416}
        footer={
          <>
            <AppButton
              variant="default"
              disabled={clearing}
              onPress={closeConfirm}
            >
              取消
            </AppButton>
            <AppButton
              danger
              loading={clearing}
              disabled={clearing}
              onPress={() => void submitConfirm()}
            >
              {clearing ? '消除中…' : '确认'}
            </AppButton>
          </>
        }
      >
        <YStack width="100%" gap={12}>
          <Text fontSize={14} lineHeight={22} color="$color">
            {confirmContent}
          </Text>
          {confirmError ? (
            <Alert variant="error" title="消除失败" message={confirmError} />
          ) : null}
        </YStack>
      </AppModal>
    </PageShell>
  )
}
