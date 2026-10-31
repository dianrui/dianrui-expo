import { useCallback, useEffect, useMemo, useState } from 'react'
import { Text, XStack, YStack } from 'tamagui'

import { DataTable, type DataTableColumn } from '@/components/DataTable'
import { PageShell } from '@/components/PageShell'
import { TablePager } from '@/components/TablePager'
import { TableCard } from '@/components/kit/TableShell'
import { TableToolbar } from '@/components/kit/TableToolbar'
import { Tag, type TagVariant } from '@/components/kit/Tag'
import { AppModal } from '@/components/kit/Modal'
import { Checkbox } from '@/components/form/Checkbox'
import { Alert } from '@/components/ui/Alert'
import { AppButton } from '@/components/ui/Button'
import { getHuaweiStations, type HuaweiStation } from '@/lib/api/huawei'

/**
 * 获取电站（华为云）—— 对照 aofeine-yz `oam/powerstation/huawei/powerstation/index.vue`：
 * 页头 → 表格卡（工具栏「获取电站」+ 刷新 → 表格 → 分页）。
 * 参考页没有筛选区，因此不引入 FilterCard；数据接口与前端分页逻辑保持不变。
 *
 * 参考页 vxe-grid 列：
 *   电站名称(220) / 电站编号(160) / 省份(120) / 装机容量(kWp)(150) / 状态(110)
 */

const DEFAULT_PAGE_SIZE = 10
/** 参考页 `pagerConfig.pageSizes` */
const PAGE_SIZE_OPTIONS = [10, 20, 50, 100]

/** 参考页 vxe `toolbarConfig.custom`：列设置可勾选的列 */
const COLUMN_OPTIONS = [
  { key: 'name', label: '电站名称' },
  { key: 'sn', label: '电站编号' },
  { key: 'province', label: '省份' },
  { key: 'capacity', label: '装机容量(kWp)' },
  { key: 'status', label: '状态' },
]

const ALL_COLUMN_KEYS = COLUMN_OPTIONS.map((column) => column.key)

function toggleKey(list: string[], key: string) {
  return list.includes(key) ? list.filter((item) => item !== key) : [...list, key]
}

/** 参考页 `statusColor` + `enum.alarmstate`：Normal=success、Offline=error、其余默认 */
const STATUS_META: Record<string, { label: string; variant: TagVariant }> = {
  Alarm: { label: '告警', variant: 'default' },
  Normal: { label: '在线', variant: 'success' },
  Offline: { label: '离线', variant: 'error' },
}

function display(value: unknown, fallback = '-') {
  if (value === null || value === undefined || value === '') return fallback
  return String(value)
}

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : '请求失败，请稍后重试'
}

function StationStatus({ status }: { status?: string }) {
  const meta = STATUS_META[status ?? '']
  return (
    <Tag variant={meta?.variant ?? 'default'}>
      {meta?.label ?? display(status)}
    </Tag>
  )
}

export default function HuaweiPowerStationPage() {
  const [rows, setRows] = useState<HuaweiStation[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<null | string>(null)
  const [notice, setNotice] = useState<null | string>(null)
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE)
  const [visibleKeys, setVisibleKeys] = useState<string[]>(ALL_COLUMN_KEYS)
  const [columnOpen, setColumnOpen] = useState(false)
  const [draftKeys, setDraftKeys] = useState<string[]>(ALL_COLUMN_KEYS)

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      setRows(await getHuaweiStations())
      return true
    } catch (err) {
      setError(errorMessage(err))
      return false
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const total = rows.length
  const pages = Math.max(1, Math.ceil(total / pageSize))
  const safePage = Math.min(page, pages)
  const pageRows = useMemo(
    () => rows.slice((safePage - 1) * pageSize, safePage * pageSize),
    [pageSize, rows, safePage]
  )

  const columns = useMemo<DataTableColumn<HuaweiStation>[]>(() => {
    const all: DataTableColumn<HuaweiStation>[] = [
      {
        key: 'name',
        title: '电站名称',
        width: 220,
        render: (row) => (
          <Text fontSize={14} color="$color" numberOfLines={2}>
            {display(row.name)}
          </Text>
        ),
      },
      {
        key: 'sn',
        title: '电站编号',
        width: 160,
        render: (row) => (
          <Text fontSize={14} color="$color" numberOfLines={2}>
            {display(row.sn)}
          </Text>
        ),
      },
      {
        key: 'province',
        title: '省份',
        width: 120,
        render: (row) => (
          <Text fontSize={14} color="$color" numberOfLines={2}>
            {display(row.province)}
          </Text>
        ),
      },
      {
        key: 'capacity',
        title: '装机容量(kWp)',
        width: 150,
        render: (row) => (
          <Text fontSize={14} color="$color" numberOfLines={2}>
            {display(row.capacity)}
          </Text>
        ),
      },
      {
        key: 'status',
        title: '状态',
        width: 110,
        render: (row) => <StationStatus status={row.status} />,
      },
    ]
    return all.filter((column) => visibleKeys.includes(column.key))
  }, [visibleKeys])

  /** 参考页工具栏「获取电站」= 重新查询并提示「同步成功」 */
  const handleSync = async () => {
    setNotice(null)
    const ok = await load()
    if (ok) setNotice('同步成功')
  }

  /** 参考页工具栏刷新图标 = 仅重新查询，不提示 */
  const handleRefresh = () => {
    setNotice(null)
    void load()
  }

  const changePageSize = (size: number) => {
    setPageSize(size)
    setPage(1)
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
    setVisibleKeys(ALL_COLUMN_KEYS.filter((key) => draftKeys.includes(key)))
    setColumnOpen(false)
    setNotice('列设置已更新')
  }

  return (
    <PageShell title="获取电站">
      <TableCard
        toolbar={
          <TableToolbar
            onRefresh={handleRefresh}
            onColumnSetting={openColumnSetting}
            showExport={false}
            showDensity={false}
          >
            <AppButton variant="primary" disabled={loading} onPress={() => void handleSync()}>
              获取电站
            </AppButton>
          </TableToolbar>
        }
      >
        {notice ? (
          <Text fontSize={12} color="$green10" mb={8}>
            {notice}
          </Text>
        ) : null}

        {error ? (
          <YStack mb={12}>
            <Alert variant="error" title="加载失败" message={error} />
          </YStack>
        ) : null}

        <DataTable
          columns={columns}
          rows={pageRows}
          loading={loading}
          emptyText="暂无数据"
          rowKey={(row) => String(row.id ?? row.sn)}
        />

        <TablePager
          page={safePage}
          pageSize={pageSize}
          pages={pages}
          total={total}
          loading={loading}
          pageSizeOptions={PAGE_SIZE_OPTIONS}
          onPageChange={setPage}
          onPageSizeChange={changePageSize}
        />
      </TableCard>

      {/* 列设置（参考页 vxe toolbarConfig.custom） */}
      <AppModal
        open={columnOpen}
        onClose={() => setColumnOpen(false)}
        title="列设置"
        width={420}
        footer={
          <XStack justify="space-between" items="center" width="100%">
            <AppButton variant="link" onPress={() => setDraftKeys(ALL_COLUMN_KEYS)}>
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
            勾选需要在表格中展示的列。
          </Text>
          {COLUMN_OPTIONS.map((item) => (
            <Checkbox
              key={item.key}
              label={item.label}
              checked={draftKeys.includes(item.key)}
              onChange={() => setDraftKeys((prev) => toggleKey(prev, item.key))}
            />
          ))}
        </YStack>
      </AppModal>
    </PageShell>
  )
}
