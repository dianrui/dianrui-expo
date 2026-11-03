import { useEffect, useMemo, useState } from 'react'
import { useRouter } from 'expo-router'
import { Text, XStack, YStack } from 'tamagui'

import { DataTable, type DataTableColumn } from '@/components/DataTable'
import { PlatformGate } from '@/components/PlatformGate'
import { StationSelectField, type StationChoice } from '@/components/StationSelectModal'
import { TablePager } from '@/components/TablePager'
import { Checkbox } from '@/components/form/Checkbox'
import { AppSelect } from '@/components/form/Select'
import { AppModal } from '@/components/kit/Modal'
import {
  FilterCard,
  FilterGrid,
  FilterRow,
  PageShell,
  TableCard,
} from '@/components/kit/TableShell'
import { TableToolbar } from '@/components/kit/TableToolbar'
import { Alert } from '@/components/ui/Alert'
import { AppButton } from '@/components/ui/Button'
import {
  CHARGE_MODE_OPTIONS,
  DISCOUNT_OPTIONS,
  chargeModeText,
  discountText,
} from '@/lib/charging/chargeSetting'
import {
  fetchAllChargeSettings,
  type ChargeSettingRow,
} from '@/lib/api/charging'
import {
  querySettlementOrganizations,
  type AgingOption,
} from '@/lib/api/charging-aging'
import { getAllSites } from '@/lib/api/sites'

/**
 * 营账 · 计费管理
 *
 * 结构对齐 aofeine-yz `power-station/pages/charge-setting/index.vue`：
 *
 * PageShell(计费管理)
 * ├─ FilterCard：结算组织 / 电站（选择电站弹窗）/ 计价方式 / 优惠方式
 * └─ TableCard：工具栏（导出/刷新/密度/列设置）→ DataTable（行操作「设置」）
 *    → TablePager
 * 弹窗：选择电站、列设置
 *
 * 「设置」跳到独立页面 `/charging/setting-edit?id=…`，与源站
 * `/Charge/setting/edit/:id` 一致（原先的编辑弹窗已拆成页面）。
 *
 * 电站候选有 182 个，下拉列表不适合直接选，这里直接复用站内「新建设备 ·
 * 所属电站」同一个 `StationSelectField` / 「选择电站」弹窗（电站名称输入搜索 +
 * 电站表格 + 分页），选完按电站名称过滤。
 * 参考页一次性拉取全部计费设置后在本地筛选/分页，本页保持同一行为。
 */

const PAGE_SIZE_OPTIONS = [10, 20, 50]

const OPTIONAL_COLUMNS = [
  { key: 'organization', label: '结算组织' },
  { key: 'station', label: '电站名称' },
  { key: 'disCountMethod', label: '计价方式' },
  { key: 'electricityPriceChargeMode', label: '优惠方式' },
  { key: 'contact', label: '开票客户名称' },
  { key: 'contractNo', label: '合同编号' },
  { key: 'billServiceCharge', label: '是否包含银行转账手续费' },
  { key: 'hasAdditionalSubsidies', label: '是否去除政府性基金及附加费用' },
] as const

const DEFAULT_VISIBLE_KEYS = OPTIONAL_COLUMNS.map((column) => column.key)

type ChargeSettingFilters = {
  disCountMethod: string
  electricityPriceChargeMode: string
  organization: string
  station: string
}

const EMPTY_FILTERS: ChargeSettingFilters = {
  disCountMethod: '',
  electricityPriceChargeMode: '',
  organization: '',
  station: '',
}

type Notice = {
  text: string
  tone: 'error' | 'success' | 'warning'
}

function noticeColor(tone: Notice['tone']) {
  if (tone === 'success') return '$green10'
  if (tone === 'warning') return '$yellow10'
  return '$red10'
}

function display(value: unknown, fallback = '-') {
  if (value === null || value === undefined || value === '') return fallback
  return String(value)
}

function ChargeSettingContent() {
  const router = useRouter()

  const [rows, setRows] = useState<ChargeSettingRow[]>([])
  const [organizations, setOrganizations] = useState<AgingOption[]>([])
  const [sites, setSites] = useState<StationChoice[]>([])
  const [sitesLoading, setSitesLoading] = useState(false)
  const [sitesError, setSitesError] = useState<null | string>(null)
  /** 已选电站（「选择电站」弹窗回填，筛选按电站名称） */
  const [station, setStation] = useState<StationChoice | null>(null)
  const [pageLoading, setPageLoading] = useState(true)
  const [loadError, setLoadError] = useState<null | string>(null)
  const [notice, setNotice] = useState<null | Notice>(null)
  const [filters, setFilters] = useState<ChargeSettingFilters>(EMPTY_FILTERS)
  const [applied, setApplied] = useState<ChargeSettingFilters>(EMPTY_FILTERS)
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(10)
  const [tableSize, setTableSize] = useState<'middle' | 'small'>('small')

  const [visibleKeys, setVisibleKeys] = useState<string[]>([
    ...DEFAULT_VISIBLE_KEYS,
  ])
  const [columnsOpen, setColumnsOpen] = useState(false)
  const [draftKeys, setDraftKeys] = useState<string[]>([...DEFAULT_VISIBLE_KEYS])

  const loadRows = async (tips = false) => {
    setPageLoading(true)
    setLoadError(null)
    try {
      const result = await fetchAllChargeSettings()
      setRows(result.items)
      if (tips) setNotice({ text: '刷新成功', tone: 'success' })
    } catch (err) {
      setRows([])
      setLoadError(err instanceof Error ? err.message : '加载失败')
    } finally {
      setPageLoading(false)
    }
  }

  useEffect(() => {
    void loadRows()
    let cancelled = false
    void querySettlementOrganizations()
      .then((options) => {
        if (!cancelled) setOrganizations(options)
      })
      .catch(() => {})
    // 电站候选与「新建设备 · 所属电站」同源（getAllSites），弹窗内部本地搜索/翻页
    setSitesLoading(true)
    void getAllSites()
      .then((list) => {
        if (cancelled) return
        setSites(list)
        setSitesError(null)
      })
      .catch((err) => {
        if (cancelled) return
        setSitesError(err instanceof Error ? err.message : '电站列表加载失败')
      })
      .finally(() => {
        if (!cancelled) setSitesLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    if (!notice) return
    const timer = setTimeout(() => setNotice(null), 4000)
    return () => clearTimeout(timer)
  }, [notice])

  const organizationFilterOptions = useMemo(
    () => organizations.map((item) => ({ label: item.label, value: item.label })),
    [organizations]
  )

  const filteredRows = useMemo(() => {
    const keyword = applied.station.trim().toLowerCase()
    return rows.filter((row) => {
      if (applied.organization && row.organization !== applied.organization) {
        return false
      }
      // 电站由「选择电站」弹窗选定，按名称匹配（精确优先，兼容同名前后缀）
      if (keyword) {
        const name = row.station.trim().toLowerCase()
        if (name !== keyword && !name.includes(keyword)) return false
      }
      if (
        applied.disCountMethod &&
        row.disCountMethod !== applied.disCountMethod
      ) {
        return false
      }
      if (
        applied.electricityPriceChargeMode &&
        row.electricityPriceChargeMode !==
          applied.electricityPriceChargeMode
      ) {
        return false
      }
      return true
    })
  }, [applied, rows])

  const pages = Math.max(1, Math.ceil(filteredRows.length / pageSize))
  const pagedRows = useMemo(
    () => filteredRows.slice((page - 1) * pageSize, page * pageSize),
    [filteredRows, page, pageSize]
  )

  function handleSearch() {
    setApplied(filters)
    setPage(1)
  }

  function handleReset() {
    setFilters(EMPTY_FILTERS)
    setApplied(EMPTY_FILTERS)
    setStation(null)
    setPage(1)
  }

  function handlePageChange(nextPage: number) {
    setPage(Math.min(Math.max(1, nextPage), pages))
  }

  function handlePageSizeChange(size: number) {
    if (size === pageSize) return
    setPageSize(size)
    setPage(1)
  }

  function handleRefresh() {
    void loadRows(true)
  }

  function handleExport() {
    // 参考页把已加载行拼成 CSV 下载；Expo 端暂不提供 Blob 下载入口。
    setNotice({
      text: '导出功能暂未在 Expo 端开放，请在源站导出计费设置。',
      tone: 'warning',
    })
  }

  function toggleDensity() {
    setTableSize((prev) => (prev === 'small' ? 'middle' : 'small'))
  }

  function openColumns() {
    setDraftKeys([...visibleKeys])
    setColumnsOpen(true)
  }

  function toggleDraft(key: string) {
    setDraftKeys((prev) =>
      prev.includes(key) ? prev.filter((item) => item !== key) : [...prev, key]
    )
  }

  function applyColumns() {
    if (draftKeys.length === 0) {
      setNotice({ text: '请至少保留一列表格数据', tone: 'warning' })
      return
    }
    setVisibleKeys([...draftKeys])
    setColumnsOpen(false)
    setNotice({ text: '列设置已更新', tone: 'success' })
  }

  function resetDraft() {
    setDraftKeys([...DEFAULT_VISIBLE_KEYS])
  }

  /** 源站 `/Charge/setting/edit/:id`：跳到独立设置页，不再用弹窗 */
  function openSetting(row: ChargeSettingRow) {
    router.push({
      pathname: '/charging/setting-edit',
      params: { id: row.id },
    } as never)
  }

  /* -------------------------------- 列配置 ------------------------------- */

  const columns = useMemo<DataTableColumn<ChargeSettingRow>[]>(() => {
    const all: DataTableColumn<ChargeSettingRow>[] = [
      {
        key: 'organization',
        title: '结算组织',
        width: 180,
        render: (row) => (
          <Text fontSize={14} color="$color" numberOfLines={2}>
            {display(row.organization)}
          </Text>
        ),
      },
      {
        key: 'station',
        title: '电站名称',
        width: 220,
        render: (row) => (
          <Text fontSize={14} color="$color" numberOfLines={2}>
            {display(row.station)}
          </Text>
        ),
      },
      {
        key: 'disCountMethod',
        title: '计价方式',
        width: 100,
        render: (row) => (
          <Text fontSize={14} color="$color" numberOfLines={2}>
            {discountText(row.disCountMethod)}
          </Text>
        ),
      },
      {
        key: 'electricityPriceChargeMode',
        title: '优惠方式',
        width: 110,
        render: (row) => (
          <Text fontSize={14} color="$color" numberOfLines={2}>
            {chargeModeText(row.electricityPriceChargeMode)}
          </Text>
        ),
      },
      {
        key: 'contact',
        title: '开票客户名称',
        width: 180,
        render: (row) => (
          <Text fontSize={14} color="$color" numberOfLines={2}>
            {display(row.contact)}
          </Text>
        ),
      },
      {
        key: 'contractNo',
        title: '合同编号',
        width: 160,
        render: (row) => (
          <Text fontSize={14} color="$color" numberOfLines={2}>
            {display(row.contractNo)}
          </Text>
        ),
      },
      {
        key: 'billServiceCharge',
        title: '是否包含银行转账手续费',
        width: 110,
        render: (row) => (
          <Text fontSize={14} color="$color">
            {display(row.billServiceCharge)}
          </Text>
        ),
      },
      {
        key: 'hasAdditionalSubsidies',
        title: '是否去除政府性基金及附加费用',
        width: 110,
        render: (row) => (
          <Text fontSize={14} color="$color">
            {display(row.hasAdditionalSubsidies)}
          </Text>
        ),
      },
    ]

    return all.filter((column) => visibleKeys.includes(column.key))
  }, [visibleKeys])

  const allColumns: DataTableColumn<ChargeSettingRow>[] = [
    ...columns,
    {
      key: '__operation',
      title: '操作',
      width: 100,
      fixed: 'right',
      render: (row) => (
        <AppButton size="sm" variant="link" onPress={() => openSetting(row)}>
          设置
        </AppButton>
      ),
    },
  ]

  return (
    <PageShell title="计费管理">
      <FilterCard
        actions={
          <>
            <AppButton variant="default" onPress={handleReset}>
              重置
            </AppButton>
            <AppButton variant="primary" loading={pageLoading} onPress={handleSearch}>
              查询
            </AppButton>
          </>
        }
      >
        <FilterGrid>
          <FilterRow label="结算组织">
            <AppSelect
              options={organizationFilterOptions}
              value={filters.organization}
              placeholder="请选择"
              allowClear
              onChange={(value) =>
                setFilters((prev) => ({ ...prev, organization: value }))
              }
            />
          </FilterRow>
          <FilterRow label="电站">
            <StationSelectField
              allowClear
              value={station}
              ariaLabel="选择电站"
              loading={sitesLoading}
              listError={sitesError}
              placeholder="请选择电站"
              stations={sites}
              onChange={(next) => {
                setStation(next)
                setFilters((prev) => ({ ...prev, station: next?.name ?? '' }))
              }}
            />
          </FilterRow>
          <FilterRow label="计价方式">
            <AppSelect
              options={DISCOUNT_OPTIONS}
              value={filters.disCountMethod}
              placeholder="请选择"
              allowClear
              onChange={(value) =>
                setFilters((prev) => ({ ...prev, disCountMethod: value }))
              }
            />
          </FilterRow>
          <FilterRow label="优惠方式">
            <AppSelect
              options={CHARGE_MODE_OPTIONS}
              value={filters.electricityPriceChargeMode}
              placeholder="请选择"
              allowClear
              onChange={(value) =>
                setFilters((prev) => ({
                  ...prev,
                  electricityPriceChargeMode: value,
                }))
              }
            />
          </FilterRow>
        </FilterGrid>
      </FilterCard>

      {loadError ? (
        <Alert variant="error" title="加载失败" message={loadError} />
      ) : null}

      <TableCard
        toolbar={
          <TableToolbar
            size={tableSize}
            onExport={handleExport}
            onRefresh={handleRefresh}
            onToggleDensity={toggleDensity}
            onColumnSetting={openColumns}
          />
        }
      >
        {notice ? (
          <Text fontSize={12} color={noticeColor(notice.tone) as never} mb={8}>
            {notice.text}
          </Text>
        ) : null}

        <DataTable
          columns={allColumns}
          rows={pagedRows}
          rowKey={(row) => row.id}
          size={tableSize}
          loading={pageLoading}
          emptyText="暂无数据"
        />

        <TablePager
          page={page}
          pageSize={pageSize}
          pages={pages}
          total={filteredRows.length}
          loading={pageLoading}
          pageSizeOptions={PAGE_SIZE_OPTIONS}
          onPageChange={handlePageChange}
          onPageSizeChange={handlePageSizeChange}
        />
      </TableCard>

      {/* 列设置 */}
      <AppModal
        open={columnsOpen}
        onClose={() => setColumnsOpen(false)}
        title="列设置"
        width={420}
        footer={
          <XStack justify="space-between" items="center" width="100%">
            <AppButton variant="link" onPress={resetDraft}>
              恢复默认
            </AppButton>
            <XStack gap={8}>
              <AppButton variant="default" onPress={() => setColumnsOpen(false)}>
                取消
              </AppButton>
              <AppButton variant="primary" onPress={applyColumns}>
                确定
              </AppButton>
            </XStack>
          </XStack>
        }
      >
        <Text fontSize={14} color="$gray10">
          勾选需要在表格中展示的列，操作为固定列。
        </Text>
        <YStack gap={12}>
          {OPTIONAL_COLUMNS.map((column) => (
            <Checkbox
              key={column.key}
              label={column.label}
              checked={draftKeys.includes(column.key)}
              onChange={() => toggleDraft(column.key)}
            />
          ))}
        </YStack>
      </AppModal>
    </PageShell>
  )
}

export default function ChargingSettingPage() {
  return (
    <PlatformGate platform="charging" title="营账 · 计费管理">
      <ChargeSettingContent />
    </PlatformGate>
  )
}
