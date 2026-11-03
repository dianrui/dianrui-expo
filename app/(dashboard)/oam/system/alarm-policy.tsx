import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Text, XStack, YStack } from 'tamagui'

import { DataTable, type DataTableColumn } from '@/components/DataTable'
import { TablePager } from '@/components/TablePager'
import { PageShell } from '@/components/PageShell'
import { FilterCard, FilterGrid, FilterRow, TableCard } from '@/components/kit/TableShell'
import { TableToolbar } from '@/components/kit/TableToolbar'
import { AppModal } from '@/components/kit/Modal'
import { FormItem } from '@/components/kit/FormItem'
import { Tag, type TagVariant } from '@/components/kit/Tag'
import { AppInput } from '@/components/form/Input'
import { AppSelect } from '@/components/form/Select'
import { Checkbox } from '@/components/form/Checkbox'
import { Alert } from '@/components/ui/Alert'
import { AppButton } from '@/components/ui/Button'
import {
  useAlarmPolicy,
  type DeviceAlarmPolicy,
  type MinAlarmLevel,
} from '@/context/AlarmPolicyContext'
import { getDevicePage, getDeviceTypes, type DeviceRow } from '@/lib/api/device'
import { getPowerstationList } from '@/lib/api/device-edit'

/**
 * 告警策略 —— 设备告警白名单 / 最低告警级别
 *
 * 业务背景：部分设备因台风、限电、政府施工等不可抗力达不到目标，
 * 需要免告警或降低告警标准。
 *
 * 当前后端没有白名单 / 阈值接口，策略保存在本机（AsyncStorage），
 * 用于前端告警派单列表过滤；后端告警服务接入后改为服务端配置即可。
 */

const PAGE_SIZE = 10
const PAGE_SIZE_OPTIONS = [10, 20, 50, 100]

const ALARM_LABELS: Record<string, string> = {
  Alarm: '告警',
  Normal: '在线',
  Offline: '离线',
}

const ALARM_VARIANTS: Record<string, TagVariant> = {
  Alarm: 'warning',
  Normal: 'success',
  Offline: 'error',
}

const MIN_LEVEL_OPTIONS: Array<{ label: string; value: MinAlarmLevel }> = [
  { label: '不调整（全部告警）', value: '全部' },
  { label: '重要及以上', value: '重要' },
  { label: '仅紧急', value: '紧急' },
]

type Filters = {
  name: string
  powerStationName: string
  sn: string
  /** 设备类型（后端 title 参数，默认逆变器，避免首屏加载全部设备） */
  title: string
}

const EMPTY_FILTERS: Filters = {
  name: '',
  powerStationName: '',
  sn: '',
  title: '逆变器',
}

function display(value: unknown, fallback = '-') {
  if (value === null || value === undefined || value === '') return fallback
  return String(value)
}

function formatTime(value?: null | string) {
  const text = String(value ?? '').trim()
  if (!text) return '-'
  return text.slice(0, 19).replace('T', ' ')
}

function policyMeta(policy: DeviceAlarmPolicy | null): {
  label: string
  variant: TagVariant
} {
  if (!policy) return { label: '默认', variant: 'default' }
  if (policy.whitelisted) return { label: '免告警', variant: 'processing' }
  if (policy.minLevel === '紧急') return { label: '仅紧急', variant: 'warning' }
  if (policy.minLevel === '重要') return { label: '重要及以上', variant: 'warning' }
  return { label: '默认', variant: 'default' }
}

export default function AlarmPolicyPage() {
  const { getPolicy, removePolicy, upsertPolicy } = useAlarmPolicy()

  const [rows, setRows] = useState<DeviceRow[]>([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(PAGE_SIZE)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<null | string>(null)
  const [notice, setNotice] = useState<null | string>(null)

  const [draft, setDraft] = useState<Filters>(EMPTY_FILTERS)
  const [filters, setFilters] = useState<Filters>(EMPTY_FILTERS)
  const [stations, setStations] = useState<Array<{ label: string; value: string }>>([])
  const [deviceTypes, setDeviceTypes] = useState<Array<{ label: string; value: string }>>([
    { label: '逆变器', value: '逆变器' },
  ])

  const [editing, setEditing] = useState<DeviceRow | null>(null)
  const [whitelisted, setWhitelisted] = useState(false)
  const [minLevel, setMinLevel] = useState<MinAlarmLevel>('全部')
  const [reason, setReason] = useState('')

  const requestSeq = useRef(0)

  const load = useCallback(
    async (nextPage: number, nextSize: number, nextFilters: Filters, options?: { append?: boolean }) => {
      const seq = ++requestSeq.current
      setLoading(true)
      setError(null)
      try {
        const body = await getDevicePage({
          current: nextPage,
          name: nextFilters.name.trim() || undefined,
          pageSize: nextSize,
          powerStationName: nextFilters.powerStationName || undefined,
          sn: nextFilters.sn.trim() || undefined,
          title: nextFilters.title || undefined,
        })
        if (seq !== requestSeq.current) return
        const list = body.data ?? []
        if (options?.append) setRows((prev) => [...prev, ...list])
        else setRows(list)
        setTotal(body.total ?? 0)
        setPage(nextPage)
      } catch (err) {
        if (seq !== requestSeq.current) return
        setRows([])
        setTotal(0)
        setError(err instanceof Error ? err.message : '设备加载失败')
      } finally {
        if (seq === requestSeq.current) setLoading(false)
      }
    },
    []
  )

  useEffect(() => {
    void load(1, PAGE_SIZE, EMPTY_FILTERS)
  }, [load])

  useEffect(() => {
    let cancelled = false
    void (async () => {
      try {
        const list = (await getPowerstationList()) ?? []
        if (cancelled) return
        setStations(
          list
            .filter((item) => item?.name && item?.uuid)
            .map((item) => ({ label: item.name, value: item.name }))
        )
      } catch {
        if (!cancelled) setStations([])
      }
    })()
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    let cancelled = false
    void (async () => {
      try {
        const list = (await getDeviceTypes()) ?? []
        if (cancelled) return
        const options = list
          .filter((item) => item?.name && item?.title)
          .map((item) => ({ label: item.title, value: item.title }))
        if (options.length > 0) setDeviceTypes(options)
      } catch {
        // 保持默认「逆变器」，页面仍可用
      }
    })()
    return () => {
      cancelled = true
    }
  }, [])

  const query = () => {
    setFilters(draft)
    setNotice(null)
    void load(1, pageSize, draft)
  }

  const reset = () => {
    setDraft(EMPTY_FILTERS)
    setFilters(EMPTY_FILTERS)
    setNotice(null)
    void load(1, pageSize, EMPTY_FILTERS)
  }

  const refresh = () => {
    void load(page, pageSize, filters)
  }

  const openPolicy = (row: DeviceRow) => {
    const policy = getPolicy(row.sn)
    setEditing(row)
    setWhitelisted(policy?.whitelisted ?? false)
    setMinLevel(policy?.minLevel ?? '全部')
    setReason(policy?.reason ?? '')
  }

  const savePolicy = () => {
    if (!editing) return
    upsertPolicy({
      minLevel,
      reason: reason.trim() || undefined,
      sn: editing.sn,
      whitelisted,
    })
    setNotice(
      `已保存 ${editing.name || editing.sn} 的告警策略：${
        whitelisted ? '免告警' : minLevel === '全部' ? '默认' : `最低${minLevel}`
      }`
    )
    setEditing(null)
  }

  const clearPolicy = () => {
    if (!editing) return
    removePolicy(editing.sn)
    setNotice(`已移除 ${editing.name || editing.sn} 的告警策略`)
    setEditing(null)
  }

  const currentPolicy = useMemo(
    () => (editing ? getPolicy(editing.sn) : null),
    [editing, getPolicy]
  )

  const columns: DataTableColumn<DeviceRow>[] = [
    {
      key: 'sn',
      title: '设备SN',
      width: 200,
      render: (row) => (
        <Text fontSize={14} color="$color" numberOfLines={1}>
          {display(row.sn)}
        </Text>
      ),
    },
    {
      key: 'name',
      title: '设备名称',
      width: 180,
      render: (row) => (
        <Text fontSize={14} color="$color" numberOfLines={1}>
          {display(row.name)}
        </Text>
      ),
    },
    {
      key: 'powerStationName',
      title: '电站',
      width: 200,
      render: (row) => (
        <Text fontSize={14} color="$color" numberOfLines={2}>
          {display(row.powerStationName)}
        </Text>
      ),
    },
    {
      key: 'modelname',
      title: '设备型号',
      width: 160,
      render: (row) => (
        <Text fontSize={14} color="$color" numberOfLines={1}>
          {display(row.modelname)}
        </Text>
      ),
    },
    {
      align: 'center',
      key: 'alarmstate',
      title: '当前状态',
      width: 100,
      render: (row) => (
        <Tag variant={ALARM_VARIANTS[row.alarmstate] ?? 'default'}>
          {ALARM_LABELS[row.alarmstate] ?? display(row.alarmstate)}
        </Tag>
      ),
    },
    {
      align: 'center',
      key: 'policy',
      title: '告警策略',
      width: 150,
      render: (row) => {
        const policy = getPolicy(row.sn)
        const meta = policyMeta(policy)
        return (
          <YStack items="center" gap={4}>
            <Tag variant={meta.variant}>{meta.label}</Tag>
            {policy?.reason ? (
              <Text fontSize={11} color="$gray10" numberOfLines={1}>
                {policy.reason}
              </Text>
            ) : null}
          </YStack>
        )
      },
    },
    {
      key: 'reason',
      title: '原因/说明',
      width: 200,
      render: (row) => (
        <Text fontSize={13} color="$gray10" numberOfLines={2}>
          {display(getPolicy(row.sn)?.reason)}
        </Text>
      ),
    },
    {
      key: 'updatedAt',
      title: '更新时间',
      width: 160,
      render: (row) => (
        <Text fontSize={13} color="$color" numberOfLines={1}>
          {formatTime(getPolicy(row.sn)?.updatedAt)}
        </Text>
      ),
    },
    {
      align: 'center',
      key: '__operation',
      title: '操作',
      width: 110,
      render: (row) => (
        <AppButton size="xs" variant="link" onPress={() => openPolicy(row)}>
          设置策略
        </AppButton>
      ),
    },
  ]

  return (
    <PageShell title="告警策略">
      <Alert
        variant="info"
        title="策略当前保存在本机"
        message="白名单 / 最低告警级别用于前端告警列表过滤；后端告警服务接入后改为服务端配置，历史策略可继续沿用。"
      />

      {notice ? (
        <Text fontSize={12} color="$green10">
          {notice}
        </Text>
      ) : null}
      {error ? <Alert variant="error" title="加载失败" message={error} /> : null}

      <FilterCard
        actions={
          <>
            <AppButton variant="default" onPress={reset}>
              重置
            </AppButton>
            <AppButton variant="primary" onPress={query}>
              查询
            </AppButton>
          </>
        }
      >
        <FilterGrid>
          <FilterRow label="设备类型">
            <AppSelect
              options={deviceTypes}
              value={draft.title}
              onChange={(value) => setDraft((prev) => ({ ...prev, title: value }))}
              placeholder="请选择设备类型"
            />
          </FilterRow>
          <FilterRow label="设备SN">
            <AppInput
              value={draft.sn}
              onChangeText={(value) => setDraft((prev) => ({ ...prev, sn: value }))}
              placeholder="请输入设备SN"
              allowClear
              onSubmitEditing={query}
            />
          </FilterRow>
          <FilterRow label="设备名称">
            <AppInput
              value={draft.name}
              onChangeText={(value) => setDraft((prev) => ({ ...prev, name: value }))}
              placeholder="请输入设备名称"
              allowClear
              onSubmitEditing={query}
            />
          </FilterRow>
          <FilterRow label="电站">
            <AppSelect
              options={stations}
              value={draft.powerStationName}
              onChange={(value) => setDraft((prev) => ({ ...prev, powerStationName: value }))}
              placeholder="请选择电站"
              allowClear
            />
          </FilterRow>
        </FilterGrid>
      </FilterCard>

      <TableCard
        toolbar={
          <TableToolbar
            size="middle"
            showColumnSetting={false}
            showDensity={false}
            showExport={false}
            onRefresh={refresh}
          >
            <Text fontSize={13} color="$gray10">
              共 {total} 台设备；白名单设备在告警派单列表中不再显示。
            </Text>
          </TableToolbar>
        }
      >
        <DataTable
          columns={columns}
          rows={rows}
          size="middle"
          loading={loading}
          emptyText="暂无数据"
          rowKey={(row) => row.sn}
        />
        <TablePager
          page={page}
          pageSize={pageSize}
          total={total}
          loading={loading}
          pageSizeOptions={PAGE_SIZE_OPTIONS}
          showSizeChanger
          loadedCount={rows.length}
          onLoadMore={() => void load(page + 1, pageSize, filters, { append: true })}
          onPageChange={(next) => void load(next, pageSize, filters)}
          onPageSizeChange={(size) => {
            setPageSize(size)
            void load(1, size, filters)
          }}
        />
      </TableCard>

      <AppModal
        open={Boolean(editing)}
        onClose={() => setEditing(null)}
        title="设备告警策略"
        width={560}
        footer={
          <XStack width="100%" items="center" justify="space-between" gap={8} flexWrap="wrap">
            {currentPolicy ? (
              <AppButton variant="danger" onPress={clearPolicy}>
                移除策略
              </AppButton>
            ) : (
              <YStack />
            )}
            <XStack gap={8}>
              <AppButton variant="default" onPress={() => setEditing(null)}>
                取消
              </AppButton>
              <AppButton variant="primary" onPress={savePolicy}>
                保存
              </AppButton>
            </XStack>
          </XStack>
        }
      >
        <YStack width="100%" gap={12}>
          <Text fontSize={12} color="$gray10">
            {editing ? `${editing.name || '-'}（${editing.sn}）· ${editing.powerStationName || '-'}` : ''}
          </Text>

          <Checkbox
            label="加入告警白名单（该设备不再产生告警）"
            checked={whitelisted}
            onChange={setWhitelisted}
          />

          <FormItem
            label="最低告警级别"
            hint="低于该级别的告警不在告警列表展示；白名单优先级最高。"
          >
            <AppSelect
              options={MIN_LEVEL_OPTIONS}
              value={minLevel}
              onChange={(value) => setMinLevel(value as MinAlarmLevel)}
              disabled={whitelisted}
            />
          </FormItem>

          <FormItem label="原因/说明">
            <AppInput
              value={reason}
              onChangeText={setReason}
              placeholder="如：台风、限电、政府施工等不可抗力"
              maxLength={100}
            />
          </FormItem>

          <Text fontSize={12} color="$gray10">
            示例：加入白名单后，该设备的告警不会出现在「运维管理 → 告警消缺工单」的派单列表；
            设置「仅紧急」后，重要 / 忽略级别的告警也会被过滤。
          </Text>
        </YStack>
      </AppModal>
    </PageShell>
  )
}
