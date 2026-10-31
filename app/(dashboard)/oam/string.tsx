import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useRouter } from 'expo-router'
import { useWindowDimensions } from 'react-native'
import { Spinner, Text, XStack, YStack } from 'tamagui'

import { DataTable, type DataTableColumn } from '@/components/DataTable'
import { TablePager } from '@/components/TablePager'
import { PageShell } from '@/components/PageShell'
import { FilterCard, FilterGrid, FilterRow, TableCard } from '@/components/kit/TableShell'
import { TableToolbar } from '@/components/kit/TableToolbar'
import { AppModal } from '@/components/kit/Modal'
import { EmptyState } from '@/components/kit/EmptyState'
import { Alert } from '@/components/ui/Alert'
import { AppButton } from '@/components/ui/Button'
import { Checkbox } from '@/components/form/Checkbox'
import { AppInput } from '@/components/form/Input'
import { AppSelect } from '@/components/form/Select'
import { getAllSites } from '@/lib/api/work-order-timeline'
import {
  getStringDetailList,
  getStringDevicePage,
  type StringDetailItem,
  type StringDeviceRow,
} from '@/lib/api/string'

/**
 * 组串信息 —— 结构对齐 aofeine-yz `oam/powerstation/string/index.vue`：
 * Page → FilterCard（sn / 电站 + 重置/查询）→ TableCard（工具栏 + 可展开设备表 +
 * 分页）→ 列设置弹窗。展开区为参考页的 `expandedRowRender` 子表。
 */

const DEFAULT_PAGE_SIZE = 10
const PAGE_SIZE_OPTIONS = [10, 20, 50, 100]
const DESKTOP_BREAKPOINT = 900
const EXPAND_COLUMN_WIDTH = 50

/** 参考页 BASE_COLUMNS（列名与顺序一致）。 */
const BASE_COLUMNS = [
  { key: 'sn', label: 'sn号', width: 260 },
  { key: 'deviceName', label: '设备名', width: 220 },
  { key: 'siteName', label: '电站', width: 220 },
]

/** 参考页 OPTIONAL_COLUMNS（列设置可勾选项）。 */
const OPTIONAL_COLUMNS = BASE_COLUMNS.map((column) => ({
  key: column.key,
  label: column.label,
}))

/** 参考页 stringColumns（子表列名与顺序一致）。 */
const STRING_COLUMNS: DataTableColumn<StringDetailItem>[] = [
  {
    key: 'pvIndex',
    title: '组串号',
    width: 90,
    align: 'center',
    render: (row) => (
      <Text fontSize={14} color="$color" numberOfLines={1}>
        {display(row.pvIndex)}
      </Text>
    ),
  },
  {
    key: 'moduleQuantity',
    title: '组件数量',
    width: 100,
    align: 'center',
    render: (row) => (
      <Text fontSize={14} color="$gray11">
        {display(row.moduleQuantity)}
      </Text>
    ),
  },
  {
    key: 'maxModulePower',
    title: '组件最大功率(W)',
    width: 150,
    align: 'center',
    render: (row) => (
      <Text fontSize={14} color="$gray11">
        {decimal(row.maxModulePower)}
      </Text>
    ),
  },
  {
    key: 'stringCapacity',
    title: '组串容量(Wp)',
    width: 140,
    align: 'center',
    render: (row) => (
      <Text fontSize={14} color="$gray11">
        {decimal(row.stringCapacity)}
      </Text>
    ),
  },
  {
    key: 'moduleOpenCircuitVoltage',
    title: '开路电压(V)',
    width: 120,
    align: 'center',
    render: (row) => (
      <Text fontSize={14} color="$gray11">
        {display(row.moduleOpenCircuitVoltage)}
      </Text>
    ),
  },
  {
    key: 'moduleShortCircuitCurrent',
    title: '短路电流(A)',
    width: 120,
    align: 'center',
    render: (row) => (
      <Text fontSize={14} color="$gray11">
        {display(row.moduleShortCircuitCurrent)}
      </Text>
    ),
  },
  {
    key: 'optimalModuleOperatingVoltage',
    title: '最大电压(V)',
    width: 120,
    align: 'center',
    render: (row) => (
      <Text fontSize={14} color="$gray11">
        {display(row.optimalModuleOperatingVoltage)}
      </Text>
    ),
  },
  {
    key: 'optimalModuleOperatingCurrent',
    title: '最大电流(A)',
    width: 120,
    align: 'center',
    render: (row) => (
      <Text fontSize={14} color="$gray11">
        {display(row.optimalModuleOperatingCurrent)}
      </Text>
    ),
  },
]

function isNil(value: unknown) {
  return value === '' || value === null || value === undefined
}

function display(value: unknown, fallback = '-') {
  return isNil(value) ? fallback : String(value)
}

/** 参考页 `decimalOrDash`：数值保留两位，非数值原样展示。 */
function decimal(value: unknown) {
  if (isNil(value)) return '-'
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed.toFixed(2) : String(value)
}

type ExpandableTableProps = {
  devices: StringDeviceRow[]
  expandedSn: null | string
  loading: boolean
  onToggle: (row: StringDeviceRow) => void
  stringLoading: null | string
  strings: Record<string, StringDetailItem[]>
  tableSize: 'middle' | 'small'
  visibleKeys: string[]
  onOpenDetail: (id: string) => void
}

/**
 * 参考页 `<Table expandable :custom-row>` 的展开行：整行可点，展开区嵌子表。
 * `DataTable` 目前没有展开行 / 行点击能力（见报告「缺口」），外层设备表按
 * DataTable 的视觉 token（`$gray2` 表头、hover 行、底部隔线）用 Tamagui 组合。
 */
function ExpandableDeviceTable({
  devices,
  expandedSn,
  loading,
  onToggle,
  stringLoading,
  strings,
  tableSize,
  visibleKeys,
  onOpenDetail,
}: ExpandableTableProps) {
  const { width } = useWindowDimensions()
  const wide = width >= DESKTOP_BREAKPOINT
  const cellPy = tableSize === 'middle' ? 16 : 12
  const columns = BASE_COLUMNS.filter((column) => visibleKeys.includes(column.key))
  const stringColumns = useMemo<DataTableColumn<StringDetailItem>[]>(
    () => [...STRING_COLUMNS, operationColumn(onOpenDetail)],
    [onOpenDetail]
  )

  const expansion = (row: StringDeviceRow) => (
    <YStack
      width="100%"
      pl={wide ? 40 : 0}
      pr={wide ? 8 : 0}
      py={8}
      gap={8}
    >
      {stringLoading === row.sn ? (
        <XStack items="center" justify="center" gap={8} py={20}>
          <Spinner size="small" color="$gray9" />
          <Text fontSize={12} color="$gray10">
            组串明细加载中…
          </Text>
        </XStack>
      ) : (
        <DataTable
          columns={stringColumns}
          rows={strings[row.sn] ?? []}
          size="small"
          emptyText="暂无数据"
          rowKey={(item, index) => String(item.id ?? index)}
        />
      )}
    </YStack>
  )

  if (!wide) {
    if (loading) {
      return (
        <YStack width="100%" items="center" py={40}>
          <Spinner size="large" color="$gray9" />
        </YStack>
      )
    }
    if (devices.length === 0) return <EmptyState text="暂无数据" />

    return (
      <YStack width="100%" gap={10}>
        {devices.map((row, index) => {
          const open = expandedSn === row.sn
          return (
            <YStack
              key={`${row.uuid}-${row.sn}-${index}`}
              width="100%"
              rounded={12}
              borderWidth={1}
              borderColor="$borderColor"
              bg="$backgroundStrong"
              p={14}
              gap={8}
            >
              <XStack
                items="flex-start"
                gap={10}
                cursor="pointer"
                onPress={() => onToggle(row)}
                hoverStyle={{ opacity: 0.9 }}
              >
                <YStack flex={1} minW={0} gap={8}>
                  {columns.map((column) => (
                    <XStack key={column.key} gap={10} items="flex-start">
                      <Text width={110} fontSize={12} color="$gray10">
                        {column.label}
                      </Text>
                      <Text flex={1} minW={0} fontSize={14} color="$color" numberOfLines={2}>
                        {display((row as Record<string, unknown>)[column.key])}
                      </Text>
                    </XStack>
                  ))}
                </YStack>
                <Text fontSize={12} color="$blue10">
                  {open ? '收起' : '查看组串'}
                </Text>
              </XStack>
              {open ? expansion(row) : null}
            </YStack>
          )
        })}
      </YStack>
    )
  }

  const tableWidth =
    EXPAND_COLUMN_WIDTH + columns.reduce((sum, column) => sum + column.width, 0)

  return (
    <YStack width="100%" overflow="hidden" rounded={8} borderWidth={1} borderColor="$borderColor">
      <XStack width="100%" minW={tableWidth} bg="$gray2" borderBottomWidth={1} borderColor="$borderColor">
        <XStack width={EXPAND_COLUMN_WIDTH} px={8} py={12} />
        {columns.map((column) => (
          <XStack key={column.key} width={column.width} px={8} py={12} items="center">
            <Text fontSize={14} fontWeight="600" color="$color" numberOfLines={1}>
              {column.label}
            </Text>
          </XStack>
        ))}
      </XStack>

      {devices.map((row, index) => {
        const open = expandedSn === row.sn
        return (
          <YStack key={`${row.uuid}-${row.sn}-${index}`} width="100%" minW={tableWidth}>
            <XStack
              width="100%"
              minW={tableWidth}
              items="center"
              borderBottomWidth={open ? 0 : 1}
              borderColor="$borderColor"
              hoverStyle={{ bg: '$backgroundHover' }}
              cursor="pointer"
              onPress={() => onToggle(row)}
            >
              <XStack width={EXPAND_COLUMN_WIDTH} px={8} py={cellPy} items="center" justify="center">
                <Text fontSize={11} color="$gray10">
                  {open ? '▾' : '▸'}
                </Text>
              </XStack>
              {columns.map((column) => (
                <XStack key={column.key} width={column.width} px={8} py={cellPy} items="center">
                  <Text fontSize={14} color="$color" numberOfLines={1}>
                    {display((row as Record<string, unknown>)[column.key])}
                  </Text>
                </XStack>
              ))}
            </XStack>

            {open ? (
              <YStack width="100%" minW={tableWidth} borderBottomWidth={1} borderColor="$borderColor">
                {expansion(row)}
              </YStack>
            ) : null}
          </YStack>
        )
      })}

      {loading ? (
        <YStack width="100%" items="center" py={40}>
          <Spinner size="large" color="$gray9" />
        </YStack>
      ) : devices.length === 0 ? (
        <EmptyState text="暂无数据" />
      ) : null}
    </YStack>
  )
}

/** 子表「操作」列：编辑（跳转组串详情）。 */
function operationColumn(onOpenDetail: (id: string) => void): DataTableColumn<StringDetailItem> {
  return {
    key: 'operation',
    title: '操作',
    width: 120,
    align: 'center',
    render: (row) => (
      <AppButton size="xs" variant="link" onPress={() => row.id && onOpenDetail(String(row.id))}>
        编辑
      </AppButton>
    ),
  }
}

export default function StringInfoPage() {
  const router = useRouter()

  const [rows, setRows] = useState<StringDeviceRow[]>([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<null | string>(null)
  const [notice, setNotice] = useState<null | string>(null)

  // 筛选：输入态 / 生效态（参考页 snKeyword、stationUuid 与 filters 分离）
  const [snKeyword, setSnKeyword] = useState('')
  const [stationUuid, setStationUuid] = useState('')
  const [filters, setFilters] = useState<{ sn: string; uuid: string }>({ sn: '', uuid: '' })
  const [stationOptions, setStationOptions] = useState<Array<{ label: string; value: string }>>([])

  // 展开行
  const [expandedSn, setExpandedSn] = useState<null | string>(null)
  const [strings, setStrings] = useState<Record<string, StringDetailItem[]>>({})
  const [stringLoading, setStringLoading] = useState<null | string>(null)

  // 工具栏
  const [tableSize, setTableSize] = useState<'middle' | 'small'>('middle')
  const [visibleKeys, setVisibleKeys] = useState<string[]>(
    OPTIONAL_COLUMNS.map((column) => column.key)
  )

  // 列设置
  const [columnOpen, setColumnOpen] = useState(false)
  const [draftKeys, setDraftKeys] = useState<string[]>([])

  const requestSeq = useRef(0)

  const load = useCallback(
    async (nextPage: number, nextSize: number, nextFilters: { sn: string; uuid: string }) => {
      // 与参考页 requestSeq 一致：只认最后一次请求的结果
      const seq = ++requestSeq.current
      setLoading(true)
      setError(null)
      try {
        const body = await getStringDevicePage({
          current: nextPage,
          pageSize: nextSize,
          ...(nextFilters.sn.trim() ? { sn: nextFilters.sn.trim() } : {}),
          ...(nextFilters.uuid ? { uuid: nextFilters.uuid } : {}),
        })
        if (seq !== requestSeq.current) return
        setRows(body.data ?? [])
        setTotal(body.total ?? 0)
        setPage(nextPage)
        setExpandedSn(null)
      } catch (err) {
        if (seq !== requestSeq.current) return
        setError(err instanceof Error ? err.message : '加载失败')
      } finally {
        if (seq === requestSeq.current) setLoading(false)
      }
    },
    []
  )

  useEffect(() => {
    void load(1, DEFAULT_PAGE_SIZE, { sn: '', uuid: '' })
  }, [load])

  // 电站下拉：与参考页 `getAllSites()` 同源；失败时过滤器仍可使用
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

  const handleQuery = () => {
    const next = { sn: snKeyword, uuid: stationUuid }
    setFilters(next)
    void load(1, pageSize, next)
  }

  const handleReset = () => {
    setSnKeyword('')
    setStationUuid('')
    setFilters({ sn: '', uuid: '' })
    void load(1, pageSize, { sn: '', uuid: '' })
  }

  const handleRefresh = () => {
    setNotice('刷新成功')
    void load(page, pageSize, filters)
  }

  const toggleDensity = () => {
    setTableSize((prev) => (prev === 'small' ? 'middle' : 'small'))
  }

  const toggleRow = async (row: StringDeviceRow) => {
    if (expandedSn === row.sn) {
      setExpandedSn(null)
      return
    }
    setExpandedSn(row.sn)
    if (strings[row.sn] || stringLoading === row.sn) return
    setStringLoading(row.sn)
    setError(null)
    try {
      const list = await getStringDetailList(row.sn)
      setStrings((prev) => ({ ...prev, [row.sn]: list ?? [] }))
    } catch (err) {
      setError(err instanceof Error ? err.message : '组串明细加载失败')
    } finally {
      setStringLoading((prev) => (prev === row.sn ? null : prev))
    }
  }

  const applyColumns = () => {
    if (draftKeys.length === 0) {
      setNotice('请至少保留一列表格数据')
      return
    }
    setVisibleKeys(OPTIONAL_COLUMNS.map((column) => column.key).filter((key) => draftKeys.includes(key)))
    setColumnOpen(false)
    setNotice('列设置已更新')
  }

  const openDetail = useCallback(
    (id: string) => {
      router.push({ pathname: '/oam/string-detail', params: { id } })
    },
    [router]
  )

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
              placeholder="请选择电站"
              allowClear
            />
          </FilterRow>
        </FilterGrid>
      </FilterCard>

      <TableCard
        toolbar={
          <TableToolbar
            size={tableSize}
            showExport={false}
            onRefresh={handleRefresh}
            onToggleDensity={toggleDensity}
            onColumnSetting={() => {
              setDraftKeys([...visibleKeys])
              setColumnOpen(true)
            }}
          />
        }
      >
        {notice ? (
          <Text fontSize={12} color="$green10" mb={8}>
            {notice}
          </Text>
        ) : null}

        {error ? (
          <YStack mb={8}>
            <Alert variant="error" title="加载失败" message={error} />
          </YStack>
        ) : null}

        <ExpandableDeviceTable
          devices={rows}
          expandedSn={expandedSn}
          loading={loading}
          onToggle={(row) => void toggleRow(row)}
          stringLoading={stringLoading}
          strings={strings}
          tableSize={tableSize}
          visibleKeys={visibleKeys}
          onOpenDetail={openDetail}
        />

        <TablePager
          page={page}
          pageSize={pageSize}
          total={total}
          loading={loading}
          pageSizeOptions={PAGE_SIZE_OPTIONS}
          showSizeChanger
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
              onPress={() => setDraftKeys(OPTIONAL_COLUMNS.map((column) => column.key))}
            >
              恢复默认
            </AppButton>
            <XStack gap={8}>
              <AppButton variant="default" onPress={() => setColumnOpen(false)}>
                取消
              </AppButton>
              <AppButton variant="primary" onPress={applyColumns}>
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
