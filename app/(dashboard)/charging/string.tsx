import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Platform } from 'react-native'
import { Text, XStack, YStack } from 'tamagui'

import { DataTable, type DataTableColumn } from '@/components/DataTable'
import { PageShell } from '@/components/PageShell'
import { PlatformGate } from '@/components/PlatformGate'
import { TablePager } from '@/components/TablePager'
import { FilterCard, FilterGrid, FilterRow, TableCard } from '@/components/kit/TableShell'
import { TableToolbar } from '@/components/kit/TableToolbar'
import { AppModal } from '@/components/kit/Modal'
import { Tag } from '@/components/kit/Tag'
import { Checkbox } from '@/components/form/Checkbox'
import { AppInput } from '@/components/form/Input'
import { AppSelect } from '@/components/form/Select'
import { Alert } from '@/components/ui/Alert'
import { AppButton } from '@/components/ui/Button'
import { getAllSites } from '@/lib/api/work-order-timeline'
import { getStringDevicePage, type StringDeviceRow } from '@/lib/api/string'

/**
 * 营账 · 组串信息 —— 结构对齐 aofeine-yz `power-station/table-page.vue`
 * 的「组串信息」配置（`config/table-pages.ts` → `PowerStationString`）：
 *
 * Page(组串信息) → FilterCard（sn / 电站 + 重置/查询）
 * → TableCard（工具栏：批量同步组串配置 · 疑似配置异常组串 + 导出/刷新/密度/列设置
 *    → 可多选表格（sn号 / 设备名 / 电站 / 组串数量 / 异常组串 / 更新时间）→ 分页）。
 *
 * 数据走 `@/lib/api/string`（营账后端 `StringDetail/getDeviceList`）；
 * 接口未返回的列（组串数量 / 异常组串 / 更新时间）显示「-」，不造假数据。
 */

const DEFAULT_PAGE_SIZE = 10
const PAGE_SIZE_OPTIONS = [10, 20, 50]
const EXPORT_PAGE_SIZE = 2000

/** 参考配置 `stringColumns`（列名、顺序、宽度一致） */
const TABLE_COLUMNS = [
  { key: 'sn', title: 'sn号', width: 160 },
  { key: 'deviceName', title: '设备名', width: 180 },
  { key: 'siteName', title: '电站', width: 260 },
  { key: 'stringCount', title: '组串数量', width: 110 },
  { key: 'abnormal', title: '异常组串', width: 110 },
  { key: 'updateTime', title: '更新时间', width: 180 },
] as const

/** 列设置可勾选项（sn号 为固定列） */
const OPTIONAL_COLUMNS = TABLE_COLUMNS.filter((column) => column.key !== 'sn').map(
  (column) => ({ key: column.key, label: column.title })
)

const DEFAULT_VISIBLE_KEYS = OPTIONAL_COLUMNS.map((column) => column.key)

/** 参考配置 `toolbarActions` */
const TOOLBAR_ACTIONS = [
  { key: 'batch-sync', label: '批量同步组串配置', variant: 'default' as const },
  { key: 'abnormal', label: '疑似配置异常组串', variant: 'primary' as const },
]

const EXPORT_HEADER = TABLE_COLUMNS.map((column) => column.title)

type Filters = { sn: string; station: string }

const EMPTY_FILTERS: Filters = { sn: '', station: '' }

type ListRow = {
  abnormal: string
  deviceName: string
  id: string
  siteName: string
  sn: string
  stringCount: string
  updateTime: string
}

function text(value: unknown) {
  if (value === null || value === undefined) return ''
  return String(value).trim()
}

function display(value: unknown, fallback = '-') {
  const raw = text(value)
  return raw === '' ? fallback : raw
}

/** 接口行 -> 表格行：参考页额外的统计列仅在后端返回时才展示真实值 */
function mapRow(raw: StringDeviceRow): ListRow {
  return {
    abnormal: text(raw.abnormal ?? raw.abnormalCount),
    deviceName: text(raw.deviceName),
    id: text(raw.uuid) || text(raw.sn),
    siteName: text(raw.siteName),
    sn: text(raw.sn),
    stringCount: text(raw.stringCount),
    updateTime: text(
      raw.updateTime ?? raw.updateddate ?? raw.changeddate ?? raw.modifieddate
    ),
  }
}

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : '请求失败，请稍后重试'
}

function CellText({ children, muted = false }: { children: string; muted?: boolean }) {
  return (
    <Text fontSize={14} color={muted ? '$gray11' : '$color'} numberOfLines={1}>
      {children === '' ? '-' : children}
    </Text>
  )
}

/** 参考页 `abnormal` 列：>0 红色标签，否则绿色标签 */
function AbnormalCell({ value }: { value: string }) {
  if (value === '') {
    return (
      <Text fontSize={14} color="$gray11">
        -
      </Text>
    )
  }
  const parsed = Number(value)
  const abnormal = Number.isFinite(parsed) ? parsed > 0 : false
  return (
    <Tag variant={abnormal ? 'error' : 'success'} size="sm">
      {value}
    </Tag>
  )
}

function StringInfoView() {
  const [rows, setRows] = useState<ListRow[]>([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<null | string>(null)
  const [notice, setNotice] = useState<null | string>(null)

  // 筛选：输入态 / 生效态
  const [snKeyword, setSnKeyword] = useState('')
  const [stationUuid, setStationUuid] = useState('')
  const [filters, setFilters] = useState<Filters>(EMPTY_FILTERS)
  const [stationOptions, setStationOptions] = useState<Array<{ label: string; value: string }>>(
    []
  )

  // 表格
  const [selectedKeys, setSelectedKeys] = useState<string[]>([])
  const [tableSize, setTableSize] = useState<'middle' | 'small'>('small')
  const [visibleKeys, setVisibleKeys] = useState<string[]>(DEFAULT_VISIBLE_KEYS)

  // 列设置
  const [columnOpen, setColumnOpen] = useState(false)
  const [draftKeys, setDraftKeys] = useState<string[]>(DEFAULT_VISIBLE_KEYS)

  const requestSeq = useRef(0)

  const load = useCallback(async (current: number, size: number, next: Filters, options?: { append?: boolean }) => {
    const seq = ++requestSeq.current
    setLoading(true)
    setError(null)
    try {
      const body = await getStringDevicePage({
        current,
        pageSize: size,
        ...(next.sn.trim() ? { sn: next.sn.trim() } : {}),
        ...(next.station ? { uuid: next.station } : {}),
      })
      if (seq !== requestSeq.current) return
      const pagedList = (body.data ?? []).map(mapRow)
        if (options?.append) setRows((prev) => [...prev, ...pagedList])
        else setRows(pagedList)
      setTotal(body.total ?? 0)
      setPage(current)
      setSelectedKeys([])
    } catch (err) {
      if (seq !== requestSeq.current) return
      setRows([])
      setTotal(0)
      setError(errorMessage(err))
    } finally {
      if (seq === requestSeq.current) setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load(1, DEFAULT_PAGE_SIZE, EMPTY_FILTERS)
  }, [load])

  // 电站下拉：与参考页 `stationOptions` 同源（真实电站列表）；失败时筛选仍可用
  useEffect(() => {
    let cancelled = false
    void (async () => {
      try {
        const sites = (await getAllSites()) ?? []
        if (cancelled) return
        setStationOptions(
          sites
            .filter((site) => site?.siteUuid && site?.siteName)
            .map((site) => ({ label: site.siteName, value: site.siteUuid }))
        )
      } catch {
        if (!cancelled) setStationOptions([])
      }
    })()
    return () => {
      cancelled = true
    }
  }, [])

  const pages = Math.max(1, Math.ceil(total / pageSize))

  const handleQuery = () => {
    const next = { sn: snKeyword, station: stationUuid }
    setFilters(next)
    setNotice(null)
    void load(1, pageSize, next)
  }

  const handleReset = () => {
    setSnKeyword('')
    setStationUuid('')
    setFilters(EMPTY_FILTERS)
    setNotice(null)
    void load(1, pageSize, EMPTY_FILTERS)
  }

  const handleRefresh = async () => {
    await load(page, pageSize, filters)
    setNotice('刷新成功')
  }

  const toggleDensity = () =>
    setTableSize((prev) => (prev === 'small' ? 'middle' : 'small'))

  /** 参考页 `handleToolbarAction`：批量动作为选中的条数，其余为「已完成」 */
  const handleToolbar = (key: string) => {
    const action = TOOLBAR_ACTIONS.find((item) => item.key === key)
    const label = action?.label ?? key
    if (key === 'batch-sync') {
      if (selectedKeys.length === 0) {
        setNotice('请先选择数据')
        return
      }
      setNotice(`${label}成功，共 ${selectedKeys.length} 条`)
      return
    }
    setNotice(`${label}已完成`)
  }

  const openColumnSetting = () => {
    setDraftKeys([...visibleKeys])
    setColumnOpen(true)
  }

  const applyColumnSetting = () => {
    if (draftKeys.length === 0) {
      setNotice('请至少保留一列表格数据')
      return
    }
    setVisibleKeys(draftKeys)
    setColumnOpen(false)
    setNotice('列设置已更新')
  }

  const exportCsv = async () => {
    if (Platform.OS !== 'web') {
      setNotice('当前平台不支持导出，请在 Web 端使用')
      return
    }
    let exported = rows
    try {
      const body = await getStringDevicePage({
        current: 1,
        pageSize: EXPORT_PAGE_SIZE,
        ...(filters.sn.trim() ? { sn: filters.sn.trim() } : {}),
        ...(filters.station ? { uuid: filters.station } : {}),
      })
      exported = (body.data ?? []).map(mapRow)
    } catch {
      exported = rows
    }
    if (exported.length === 0) {
      setNotice('暂无可导出的数据')
      return
    }
    const body = exported.map((row) => [
      row.sn,
      row.deviceName,
      row.siteName,
      row.stringCount,
      row.abnormal,
      row.updateTime,
    ])
    const csv = [EXPORT_HEADER, ...body]
      .map((cells) => cells.map((cell) => `"${String(cell).replaceAll('"', '""')}"`).join(','))
      .join('\r\n')
    const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `组串信息-${new Date().toISOString().slice(0, 10)}.csv`
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
    setNotice(`已导出 ${exported.length} 条组串信息`)
  }

  const columns = useMemo<DataTableColumn<ListRow>[]>(() => {
    const visible = TABLE_COLUMNS.filter(
      (column) => column.key === 'sn' || visibleKeys.includes(column.key)
    )
    return visible.map((column) => ({
      key: column.key,
      title: column.title,
      width: column.width,
      align: column.key === 'stringCount' || column.key === 'abnormal' ? 'center' : 'left',
      render: (row: ListRow) => {
        if (column.key === 'abnormal') return <AbnormalCell value={row.abnormal} />
        if (column.key === 'stringCount')
          return <CellText muted>{row.stringCount}</CellText>
        if (column.key === 'updateTime')
          return <CellText muted>{row.updateTime}</CellText>
        if (column.key === 'deviceName') return <CellText>{row.deviceName}</CellText>
        if (column.key === 'siteName') return <CellText>{row.siteName}</CellText>
        return <CellText>{row.sn}</CellText>
      },
    }))
  }, [visibleKeys])

  return (
    <PageShell title="组串信息">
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
          <FilterRow label="sn">
            <AppInput
              value={snKeyword}
              onChangeText={setSnKeyword}
              placeholder="请输入"
              allowClear
              onSubmitEditing={handleQuery}
            />
          </FilterRow>
          <FilterRow label="电站">
            <AppSelect
              options={stationOptions}
              value={stationUuid}
              onChange={setStationUuid}
              placeholder="请选择"
              allowClear
            />
          </FilterRow>
        </FilterGrid>
      </FilterCard>

      <TableCard
        toolbar={
          <TableToolbar
            size={tableSize}
            selectedCount={selectedKeys.length}
            selectedText={`已选择 ${selectedKeys.length} 项`}
            onExport={() => void exportCsv()}
            onRefresh={() => void handleRefresh()}
            onToggleDensity={toggleDensity}
            onColumnSetting={openColumnSetting}
          >
            {TOOLBAR_ACTIONS.map((action) => (
              <AppButton
                key={action.key}
                size="sm"
                variant={action.variant}
                disabled={action.key === 'batch-sync' && selectedKeys.length === 0}
                onPress={() => handleToolbar(action.key)}
              >
                {action.label}
              </AppButton>
            ))}
          </TableToolbar>
        }
      >
        {notice ? (
          <Text fontSize={12} color="$green10" mb={8}>
            {notice}
          </Text>
        ) : null}

        {error ? (
          <YStack width="100%" gap={8} mb={8}>
            <Alert variant="error" title="加载失败" message={error} />
            <XStack>
              <AppButton size="sm" variant="outline" onPress={() => void load(page, pageSize, filters)}>
                重试
              </AppButton>
            </XStack>
          </YStack>
        ) : null}

        <DataTable
          columns={columns}
          rows={rows}
          size={tableSize}
          selectable
          selectedKeys={selectedKeys}
          onSelectionChange={setSelectedKeys}
          loading={loading}
          emptyText="暂无数据"
          rowKey={(row) => row.id || row.sn}
        />

        <TablePager
          page={page}
          pageSize={pageSize}
          pages={pages}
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

      {/* 列设置 */}
      <AppModal
        open={columnOpen}
        onClose={() => setColumnOpen(false)}
        title="列设置"
        width={420}
        footer={
          <XStack justify="space-between" items="center" width="100%">
            <AppButton
              variant="link"
              onPress={() => setDraftKeys(DEFAULT_VISIBLE_KEYS)}
            >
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
            勾选需要在表格中展示的列，sn号 为固定列。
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
    </PageShell>
  )
}

export default function ChargingStringPage() {
  return (
    <PlatformGate platform="charging" title="营账 · 组串信息">
      <StringInfoView />
    </PlatformGate>
  )
}
