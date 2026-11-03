import { useRouter } from 'expo-router'
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { Platform } from 'react-native'
import { Text, XStack, YStack } from 'tamagui'

import { DataTable, type DataTableColumn } from '@/components/DataTable'
import { PageShell } from '@/components/PageShell'
import { PlatformGate } from '@/components/PlatformGate'
import { TablePager } from '@/components/TablePager'
import { AppModal, ConfirmModal } from '@/components/kit/Modal'
import { FilterCard, FilterGrid, FilterRow, TableCard } from '@/components/kit/TableShell'
import { TableTabs } from '@/components/kit/TableTabs'
import { TableToolbar } from '@/components/kit/TableToolbar'
import { Checkbox } from '@/components/form/Checkbox'
import { AppInput } from '@/components/form/Input'
import { AppSelect } from '@/components/form/Select'
import { ErrorState } from '@/components/kit/ErrorState'
import { Alert } from '@/components/ui/Alert'
import { AppButton } from '@/components/ui/Button'
import { deleteDevice, getDevicePage, type DeviceRow } from '@/lib/api/device'

/**
 * 营账 · 设备列表 —— 对照 aofeine-yz `power-station/pages/device-list/index.vue`：
 * 页头（新建设备）→ 筛选（设备SN / 设备名称 / 电站 / 状态 / 是否虚拟 / 地区）
 * → 表格卡（设备类型页签 + 工具栏 → 表格 → 分页）→ 行操作（编辑 / 删除）
 * → 列设置 / 导出。
 * 接口、参数拼装、分页与删除逻辑沿用 `@/lib/api/device`（营账后端同一套
 * `PowerStation/device_management` 接口）。
 */

const DEFAULT_PAGE_SIZE = 10
const PAGE_SIZE_OPTIONS = [10, 20, 50]
const EXPORT_PAGE_SIZE = 2000

/** 设备类型页签（对应接口的 title 参数） */
const CATEGORY_TABS = ['计量表', '逆变器', '环境监测仪'] as const

type DeviceCategory = (typeof CATEGORY_TABS)[number]

type DeviceStatus = '告警' | '离线' | '在线' | '未知'
type UsageStatus = '使用中' | '已弃用'

/** 接口行 -> 页面行模型（对照参考页 `device-list/api.ts` 的 `mapDevice`） */
type DeviceListRow = {
  createTime: string
  id: string
  model: string
  name: string
  offlineTime: string
  replaceTime: string
  sn: string
  station: string
  status: DeviceStatus
  usageStatus: UsageStatus
}

type Filters = {
  area: string
  isVirtual: string
  name: string
  sn: string
  station: string
  status: string
}

const EMPTY_FILTERS: Filters = {
  area: '',
  isVirtual: '',
  name: '',
  sn: '',
  station: '',
  status: '',
}

/** 参考页 `filters`：状态 / 是否虚拟为下拉，其余为输入框 */
const STATUS_OPTIONS = [
  { label: '在线', value: '在线' },
  { label: '离线', value: '离线' },
  { label: '告警', value: '告警' },
]

const VIRTUAL_OPTIONS = [
  { label: '是', value: '是' },
  { label: '否', value: '否' },
]

/** 源站 `STATUS_LABEL`：接口枚举 -> 页面文案 */
const STATUS_LABEL: Record<string, DeviceStatus> = {
  Alarm: '告警',
  Normal: '在线',
  Offline: '离线',
}

/** 源站 `USAGE_LABEL`：接口使用状态枚举 -> 页面文案 */
const USAGE_LABEL: Record<string, UsageStatus> = {
  Discard: '已弃用',
  InUse: '使用中',
  NotUse: '已弃用',
  Scrapped: '已弃用',
  Unused: '已弃用',
}

/** 参考页 `STATUS_DOT`：在线 success / 告警 warning / 其余 default */
const STATUS_DOT: Record<DeviceStatus, 'default' | 'success' | 'warning'> = {
  在线: 'success',
  离线: 'default',
  未知: 'default',
  告警: 'warning',
}

/** 页签数据来自接口，设备 SN 与操作列为固定列 */
const OPTIONAL_COLUMNS = [
  { key: 'name', label: '设备名称' },
  { key: 'station', label: '电站' },
  { key: 'model', label: '设备型号' },
  { key: 'status', label: '状态' },
  { key: 'usageStatus', label: '使用状态' },
  { key: 'createTime', label: '创建时间' },
  { key: 'offlineTime', label: '离线时间' },
  { key: 'replaceTime', label: '更换时间' },
] as const

const DEFAULT_VISIBLE_KEYS: string[] = OPTIONAL_COLUMNS.map((column) => column.key)

/** 导出表头固定，顺序同参考页 */
const EXPORT_HEADER = [
  '设备SN',
  '设备名称',
  '电站',
  '设备型号',
  '状态',
  '使用状态',
  '创建时间',
  '离线时间',
  '更换时间',
]

/* -------------------------------------------------------------------------- */
/* helpers                                                                    */
/* -------------------------------------------------------------------------- */

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : '请求失败，请稍后重试'
}

function text(value: unknown) {
  if (value === null || value === undefined) return ''
  return String(value).trim()
}

/** 日期统一为 YYYY-MM-DD，空值显示「-」 */
function toDate(value: unknown) {
  const raw = text(value)
  if (!raw) return '-'
  const matched = /^(\d{4})-(\d{2})-(\d{2})/.exec(raw)
  return matched ? matched[0] : raw.slice(0, 10)
}

/** 页面文案 -> 接口状态枚举（筛选） */
function toAlarmState(status: string) {
  const entry = Object.entries(STATUS_LABEL).find(([, label]) => label === status)
  return entry?.[0]
}

function mapDevice(raw: DeviceRow): DeviceListRow {
  const alarmstate = text(raw.alarmstate)
  const usage = text(raw.usagestatus)
  return {
    createTime: toDate(raw.createddate),
    id: String(raw.id ?? ''),
    model: text(raw.modelname),
    name: text(raw.name),
    offlineTime: alarmstate === 'Offline' ? toDate(raw.offlinetime) : '-',
    replaceTime: raw.changeddate ? toDate(raw.changeddate) : '-',
    sn: text(raw.sn),
    station: text(raw.powerStationName),
    status: STATUS_LABEL[alarmstate] ?? '未知',
    usageStatus: usage ? (USAGE_LABEL[usage] ?? '已弃用') : '使用中',
  }
}

function exportFileName() {
  const now = new Date()
  const pad = (value: number) => String(value).padStart(2, '0')
  return `设备列表-${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(
    now.getHours()
  )}${pad(now.getMinutes())}${pad(now.getSeconds())}.csv`
}

/** Ant Design `Badge status` 等价物：彩色圆点 + 文案 */
function StatusDot({ status }: { status: DeviceStatus }) {
  const tone = STATUS_DOT[status]
  return (
    <XStack items="center" gap={6} minW={0}>
      <YStack
        width={6}
        height={6}
        rounded={999}
        shrink={0}
        bg={tone === 'success' ? '$green9' : tone === 'warning' ? '$orange9' : '$gray9'}
      />
      <Text fontSize={14} color="$color" numberOfLines={1}>
        {status}
      </Text>
    </XStack>
  )
}

function CellText({ children, muted = false }: { children: ReactNode; muted?: boolean }) {
  return (
    <Text fontSize={14} color={muted ? '$gray11' : '$color'} numberOfLines={1}>
      {children}
    </Text>
  )
}

/* -------------------------------------------------------------------------- */
/* 设备列表页                                                                  */
/* -------------------------------------------------------------------------- */

function ChargingDeviceList() {
  const router = useRouter()
  const [activeCategory, setActiveCategory] = useState<DeviceCategory>('计量表')
  const [rows, setRows] = useState<DeviceListRow[]>([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<null | string>(null)
  const [notice, setNotice] = useState<null | { kind: 'info' | 'success'; text: string }>(null)

  const [filters, setFilters] = useState<Filters>(EMPTY_FILTERS)

  const [tableSize, setTableSize] = useState<'middle' | 'small'>('small')
  const [visibleKeys, setVisibleKeys] = useState<string[]>(DEFAULT_VISIBLE_KEYS)
  const [columnOpen, setColumnOpen] = useState(false)
  const [draftKeys, setDraftKeys] = useState<string[]>(DEFAULT_VISIBLE_KEYS)

  const [deleteTarget, setDeleteTarget] = useState<DeviceListRow | null>(null)
  const [deleteError, setDeleteError] = useState<null | string>(null)
  const [deleting, setDeleting] = useState(false)

  const typeTabs = useMemo(
    () => CATEGORY_TABS.map((item) => ({ label: item, value: item })),
    []
  )

  const load = useCallback(
    async (current: number, size: number, next: Filters, title: DeviceCategory, options?: { append?: boolean }) => {
      setLoading(true)
      setError(null)
      try {
        const body = await getDevicePage({
          alarmstate: next.status ? toAlarmState(next.status) : undefined,
          current,
          isVirtually:
            next.isVirtual === '是' ? true : next.isVirtual === '否' ? false : undefined,
          name: next.name.trim() || undefined,
          pageSize: size,
          powerStationName: next.station.trim() || undefined,
          province: next.area.trim() || undefined,
          sn: next.sn.trim() || undefined,
          title,
        })
        const pagedList = (body.data ?? []).map(mapDevice)
        if (options?.append) setRows((prev) => [...prev, ...pagedList])
        else setRows(pagedList)
        setTotal(body.total ?? 0)
        setPage(current)
      } catch (err) {
        // 请求失败时清空列表（错误提示由页面顶部 Alert 展示）
        setRows([])
        setTotal(0)
        setError(errorMessage(err))
      } finally {
        setLoading(false)
      }
    },
    []
  )

  useEffect(() => {
    void load(1, DEFAULT_PAGE_SIZE, EMPTY_FILTERS, '计量表')
  }, [load])

  const pages = Math.max(1, Math.ceil(total / pageSize))

  const setFilter = (key: keyof Filters, value: string) =>
    setFilters((prev) => ({ ...prev, [key]: value }))

  const handleSearch = () => {
    setNotice(null)
    void load(1, pageSize, filters, activeCategory)
  }

  const handleReset = () => {
    setFilters(EMPTY_FILTERS)
    setNotice(null)
    void load(1, pageSize, EMPTY_FILTERS, activeCategory)
  }

  const handleCategoryChange = (value: string) => {
    const category = value as DeviceCategory
    setActiveCategory(category)
    setNotice(null)
    void load(1, pageSize, filters, category)
  }

  const handleRefresh = async () => {
    await load(page, pageSize, filters, activeCategory)
    setNotice({ kind: 'success', text: '刷新成功' })
  }

  const toggleDensity = () =>
    setTableSize((prev) => (prev === 'small' ? 'middle' : 'small'))

  /** 跳到营账设备信息页（新增用 id=0，编辑传设备 id，与参考页一致） */
  const openEditor = (id: string) => {
    router.push({ pathname: '/charging/device-edit', params: { id } } as never)
  }

  const handleEdit = (row: DeviceListRow) => {
    openEditor(row.id)
  }

  const handleCreate = () => {
    openEditor('0')
  }

  const handleDelete = async () => {
    if (!deleteTarget || deleting) return
    setDeleting(true)
    setDeleteError(null)
    try {
      const result = await deleteDevice(deleteTarget.id)
      if (result.code !== 200) {
        setDeleteError(result.msg || '删除失败！')
        return
      }
      setDeleteTarget(null)
      setNotice({ kind: 'success', text: '删除成功' })
      const nextPage = rows.length === 1 && page > 1 ? page - 1 : page
      await load(nextPage, pageSize, filters, activeCategory)
    } catch (err) {
      setDeleteError(errorMessage(err))
    } finally {
      setDeleting(false)
    }
  }

  const openColumnSetting = () => {
    setDraftKeys([...visibleKeys])
    setColumnOpen(true)
  }

  const applyColumnSetting = () => {
    if (draftKeys.length === 0) {
      setNotice({ kind: 'info', text: '请至少保留一列表格数据' })
      return
    }
    setVisibleKeys(draftKeys)
    setColumnOpen(false)
    setNotice({ kind: 'success', text: '列设置已更新' })
  }

  const exportCsv = async () => {
    if (Platform.OS !== 'web') {
      setNotice({ kind: 'info', text: '当前平台不支持导出，请在 Web 端使用' })
      return
    }

    let exported = rows
    try {
      // 参考页 `queryAllDevices`：导出接口失败时退回当前页数据
      const body = await getDevicePage({
        alarmstate: filters.status ? toAlarmState(filters.status) : undefined,
        current: 1,
        isVirtually:
          filters.isVirtual === '是' ? true : filters.isVirtual === '否' ? false : undefined,
        name: filters.name.trim() || undefined,
        pageSize: EXPORT_PAGE_SIZE,
        powerStationName: filters.station.trim() || undefined,
        province: filters.area.trim() || undefined,
        sn: filters.sn.trim() || undefined,
        title: activeCategory,
      })
      exported = (body.data ?? []).map(mapDevice)
    } catch {
      exported = rows
    }

    if (exported.length === 0) {
      setNotice({ kind: 'info', text: '暂无可导出的数据' })
      return
    }

    const body = exported.map((row) => [
      row.sn,
      row.name,
      row.station,
      row.model,
      row.status,
      row.usageStatus,
      row.createTime,
      row.offlineTime,
      row.replaceTime,
    ])
    const csv = [EXPORT_HEADER, ...body]
      .map((cells) =>
        cells.map((cell) => `"${String(cell).replaceAll('"', '""')}"`).join(',')
      )
      .join('\r\n')

    const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = exportFileName()
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
    setNotice({ kind: 'success', text: `已导出 ${exported.length} 条设备数据` })
  }

  const columns = useMemo<DataTableColumn<DeviceListRow>[]>(() => {
    const all: Array<DataTableColumn<DeviceListRow>> = [
      {
        key: 'sn',
        title: '设备SN',
        width: 140,
        render: (row) => <CellText>{row.sn || '-'}</CellText>,
      },
      {
        key: 'name',
        title: '设备名称',
        width: 160,
        render: (row) => <CellText>{row.name || '-'}</CellText>,
      },
      {
        key: 'station',
        title: '电站',
        width: 220,
        render: (row) => <CellText>{row.station || '-'}</CellText>,
      },
      {
        key: 'model',
        title: '设备型号',
        width: 150,
        render: (row) => <CellText>{row.model || '-'}</CellText>,
      },
      {
        key: 'status',
        title: '状态',
        width: 90,
        render: (row) => <StatusDot status={row.status} />,
      },
      {
        key: 'usageStatus',
        title: '使用状态',
        width: 100,
        render: (row) => <CellText>{row.usageStatus}</CellText>,
      },
      {
        key: 'createTime',
        title: '创建时间',
        width: 110,
        render: (row) => <CellText muted>{row.createTime}</CellText>,
      },
      {
        key: 'offlineTime',
        title: '离线时间',
        width: 110,
        render: (row) => <CellText muted>{row.offlineTime}</CellText>,
      },
      {
        key: 'replaceTime',
        title: '更换时间',
        width: 110,
        render: (row) => <CellText muted>{row.replaceTime}</CellText>,
      },
    ]

    const visible = all.filter(
      (column) => column.key === 'sn' || visibleKeys.includes(column.key)
    )

    visible.push({
      key: '__operation',
      title: '操作',
      width: 128,
      render: (row) => (
        <XStack items="center" gap={8} justify="flex-end">
          <AppButton size="xs" variant="link" onPress={() => handleEdit(row)}>
            编辑
          </AppButton>
          <AppButton size="xs" variant="link" danger onPress={() => setDeleteTarget(row)}>
            删除
          </AppButton>
        </XStack>
      ),
    })

    return visible
  }, [visibleKeys])

  return (
    <PageShell
      title="设备列表"
      extra={
        <AppButton variant="primary" onPress={handleCreate}>
          新建设备
        </AppButton>
      }
    >
      <FilterCard
        actions={
          <>
            <AppButton variant="default" onPress={handleReset}>
              重置
            </AppButton>
            <AppButton variant="primary" onPress={handleSearch}>
              查询
            </AppButton>
          </>
        }
      >
        <FilterGrid>
          <FilterRow label="设备SN">
            <AppInput
              value={filters.sn}
              onChangeText={(value) => setFilter('sn', value)}
              placeholder="请输入"
              allowClear
              onSubmitEditing={handleSearch}
            />
          </FilterRow>
          <FilterRow label="设备名称">
            <AppInput
              value={filters.name}
              onChangeText={(value) => setFilter('name', value)}
              placeholder="请输入"
              allowClear
              onSubmitEditing={handleSearch}
            />
          </FilterRow>
          <FilterRow label="电站">
            <AppInput
              value={filters.station}
              onChangeText={(value) => setFilter('station', value)}
              placeholder="请输入"
              allowClear
              onSubmitEditing={handleSearch}
            />
          </FilterRow>
          <FilterRow label="状态">
            <AppSelect
              options={STATUS_OPTIONS}
              value={filters.status}
              placeholder="请选择"
              allowClear
              onChange={(value) => setFilter('status', value)}
            />
          </FilterRow>
          <FilterRow label="是否虚拟">
            <AppSelect
              options={VIRTUAL_OPTIONS}
              value={filters.isVirtual}
              placeholder="请选择"
              allowClear
              onChange={(value) => setFilter('isVirtual', value)}
            />
          </FilterRow>
          <FilterRow label="地区">
            <AppInput
              value={filters.area}
              onChangeText={(value) => setFilter('area', value)}
              placeholder="请输入"
              allowClear
              onSubmitEditing={handleSearch}
            />
          </FilterRow>
        </FilterGrid>
      </FilterCard>

      <TableCard
        tabs={
          <TableTabs
            tabs={typeTabs}
            value={activeCategory}
            onChange={handleCategoryChange}
          />
        }
        toolbar={
          <TableToolbar
            size={tableSize}
            onExport={() => void exportCsv()}
            onRefresh={() => void handleRefresh()}
            onToggleDensity={toggleDensity}
            onColumnSetting={openColumnSetting}
          />
        }
      >
        {notice ? (
          <Text
            fontSize={12}
            color={notice.kind === 'success' ? '$green10' : '$orange10'}
            mb={8}
          >
            {notice.text}
          </Text>
        ) : null}
        {deleteError ? (
          <Text fontSize={12} color="$red10" mb={8}>
            {deleteError}
          </Text>
        ) : null}
        {error ? (
          <YStack mb={12}>
            <ErrorState message={error} onRetry={() => void load(page, pageSize, filters, activeCategory)} />
          </YStack>
        ) : null}

        <DataTable
          columns={columns}
          rows={rows}
          size={tableSize}
          loading={loading}
          emptyText="暂无数据"
          emptyAction={
            <AppButton size="sm" variant="default" onPress={() => void load(page, pageSize, filters, activeCategory)}>
              重新加载
            </AppButton>
          }
          rowKey={(row) => row.id}
        />

        <TablePager
          page={page}
          pageSize={pageSize}
          pages={pages}
          total={total}
          loading={loading}
          pageSizeOptions={PAGE_SIZE_OPTIONS}
          loadedCount={rows.length}
          onLoadMore={() => void load(page + 1, pageSize, filters, activeCategory, { append: true })}
          onPageChange={(next) => void load(next, pageSize, filters, activeCategory)}
          onPageSizeChange={(size) => {
            setPageSize(size)
            void load(1, size, filters, activeCategory)
          }}
        />
      </TableCard>

      {/* 列设置 */}
      <AppModal
        open={columnOpen}
        onClose={() => setColumnOpen(false)}
        title="列设置"
        width={420}
        footer={
          <XStack justify="space-between" items="center" width="100%">
            <AppButton variant="link" onPress={() => setDraftKeys(DEFAULT_VISIBLE_KEYS)}>
              恢复默认
            </AppButton>
            <XStack gap={8}>
              <AppButton variant="default" onPress={() => setColumnOpen(false)}>
                取消
              </AppButton>
              <AppButton variant="primary" onPress={applyColumnSetting}>
                确定
              </AppButton>
            </XStack>
          </XStack>
        }
      >
        <YStack gap={12}>
          <Text fontSize={14} color="$gray10">
            勾选需要在表格中展示的列，设备SN 与操作为固定列。
          </Text>
          {OPTIONAL_COLUMNS.map((item) => (
            <Checkbox
              key={item.key}
              label={item.label}
              checked={draftKeys.includes(item.key)}
              onChange={() =>
                setDraftKeys((prev) =>
                  prev.includes(item.key)
                    ? prev.filter((key) => key !== item.key)
                    : [...prev, item.key]
                )
              }
            />
          ))}
        </YStack>
      </AppModal>

      {/* 删除确认 */}
      <ConfirmModal
        open={deleteTarget !== null}
        title="删除确认"
        message={`确定删除设备「${deleteTarget?.name ?? ''}」吗？删除后不可恢复。`}
        confirmText="删除"
        cancelText="取消"
        danger
        onConfirm={() => void handleDelete()}
        onCancel={() => {
          setDeleteTarget(null)
          setDeleteError(null)
        }}
      />
    </PageShell>
  )
}

export default function ChargingDevicesPage() {
  return (
    <PlatformGate platform="charging" title="营账 · 设备列表">
      <ChargingDeviceList />
    </PlatformGate>
  )
}
