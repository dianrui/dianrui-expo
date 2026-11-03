import { useCallback, useEffect, useMemo, useState } from 'react'
import { Text, XStack, YStack } from 'tamagui'

import { DataTable, type DataTableColumn } from '@/components/DataTable'
import { PageShell } from '@/components/PageShell'
import { TablePager } from '@/components/TablePager'
import { Checkbox } from '@/components/form/Checkbox'
import { AppInput } from '@/components/form/Input'
import { AppSelect } from '@/components/form/Select'
import { AppModal } from '@/components/kit/Modal'
import { Tag, type TagVariant } from '@/components/kit/Tag'
import { FilterCard, FilterGrid, FilterRow, TableCard } from '@/components/kit/TableShell'
import { TableToolbar } from '@/components/kit/TableToolbar'
import { AppButton } from '@/components/ui/Button'
import { getAlarmClassPage, type AlarmClassRow } from '@/lib/api/alarm'

/**
 * 对应 aofeine-yz `src/views/oam/alarm/classification/index.vue`：
 * 筛选（名称 / 告警级别）→ 表格（8 列，含固定操作列「-」）→ 分页。
 * 告警级别取值为中文本身，配色语义同参考页：一般 blue、重要 orange、严重 red。
 */

const LEVEL_VALUES = ['严重', '重要', '一般'] as const

const LEVEL_OPTIONS = LEVEL_VALUES.map((value) => ({ label: value, value }))

/** 兼容接口返回英文枚举的情况，展示层统一为中文。 */
const LEVEL_LABELS: Record<string, string> = {
  GENERAL: '一般',
  IMPORTANT: '重要',
  SEVERE: '严重',
}

/** 列设置里的可选列，顺序与表格一致（操作列为固定列，不参与）。 */
const OPTIONAL_COLUMNS = [
  { key: 'name', label: '名称' },
  { key: 'alarmLevel', label: '告警级别' },
  { key: 'category', label: '故障类别' },
  { key: 'inventoryObject', label: '监控对象' },
  { key: 'measurementType', label: '一级指标' },
  { key: 'measurementSeries', label: '二级指标' },
  { key: 'parameterMeasurementType', label: '监控参数一级指标' },
]

function display(value: unknown, fallback = '-') {
  if (value === null || value === undefined || value === '') return fallback
  return String(value)
}

function levelText(value: null | string | undefined) {
  const raw = String(value ?? '').trim()
  if (!raw) return '-'
  return LEVEL_LABELS[raw.toUpperCase()] ?? raw
}

/** Ant Design Tag 配色语义：red / orange / blue。 */
function levelVariant(label: string): TagVariant {
  if (label.includes('严重') || label.includes('紧急')) return 'error'
  if (label.includes('重要')) return 'warning'
  if (label.includes('一般')) return 'processing'
  return 'default'
}

function LevelTag({ value }: { value: null | string | undefined }) {
  const label = levelText(value)
  return (
    <Tag size="md" variant={levelVariant(label)}>
      {label}
    </Tag>
  )
}

export default function AlarmClassificationPage() {
  const [rows, setRows] = useState<AlarmClassRow[]>([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(10)
  const [name, setName] = useState('')
  const [level, setLevel] = useState('')
  const [appliedName, setAppliedName] = useState('')
  const [appliedLevel, setAppliedLevel] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<null | string>(null)
  const [tableSize, setTableSize] = useState<'middle' | 'small'>('middle')

  // 列设置
  const [visibleKeys, setVisibleKeys] = useState(OPTIONAL_COLUMNS.map((column) => column.key))
  const [columnOpen, setColumnOpen] = useState(false)
  const [draftKeys, setDraftKeys] = useState<string[]>([])
  const [columnError, setColumnError] = useState<null | string>(null)

  const load = useCallback(
    async (nextPage: number, nextSize: number, keyword: string, nextLevel: string, options?: { append?: boolean }) => {
      setLoading(true)
      setError(null)
      try {
        const body = await getAlarmClassPage({
          alarmLevel: nextLevel || undefined,
          current: nextPage,
          name: keyword.trim() || undefined,
          pageSize: nextSize,
        })
        const list = body.data ?? []
        if (options?.append) setRows((prev) => [...prev, ...list])
        else setRows(list)
        setTotal(body.total ?? 0)
        setPage(nextPage)
      } catch (err) {
        setError(err instanceof Error ? err.message : '加载失败')
      } finally {
        setLoading(false)
      }
    },
    []
  )

  useEffect(() => {
    void load(1, pageSize, '', '')
    // 首次加载
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const pages = Math.max(1, Math.ceil(total / pageSize))

  const handleSearch = () => {
    setAppliedName(name)
    setAppliedLevel(level)
    void load(1, pageSize, name, level)
  }

  const handleReset = () => {
    setName('')
    setLevel('')
    setAppliedName('')
    setAppliedLevel('')
    void load(1, pageSize, '', '')
  }

  const handleRefresh = () => {
    void load(page, pageSize, appliedName, appliedLevel)
  }

  const toggleDensity = () => {
    setTableSize((prev) => (prev === 'small' ? 'middle' : 'small'))
  }

  const openColumnSetting = () => {
    setColumnError(null)
    setDraftKeys([...visibleKeys])
    setColumnOpen(true)
  }

  const toggleDraftColumn = (key: string) => {
    setDraftKeys((prev) =>
      prev.includes(key) ? prev.filter((item) => item !== key) : [...prev, key]
    )
  }

  const applyColumns = () => {
    if (draftKeys.length === 0) {
      setColumnError('请至少保留一列')
      return
    }
    setVisibleKeys(
      OPTIONAL_COLUMNS.map((column) => column.key).filter((key) => draftKeys.includes(key))
    )
    setColumnOpen(false)
  }

  const columns = useMemo<DataTableColumn<AlarmClassRow>[]>(() => {
    const all: DataTableColumn<AlarmClassRow>[] = [
      {
        key: 'name',
        title: '名称',
        width: 170,
        render: (row) => (
          <Text fontSize={14} color="$color" numberOfLines={2}>
            {display(row.name)}
          </Text>
        ),
      },
      {
        key: 'alarmLevel',
        title: '告警级别',
        width: 110,
        render: (row) => <LevelTag value={row.alarmLevel} />,
      },
      {
        key: 'category',
        title: '故障类别',
        width: 110,
        render: (row) => (
          <Text fontSize={14} color="$color" numberOfLines={2}>
            {display(row.category)}
          </Text>
        ),
      },
      {
        key: 'inventoryObject',
        title: '监控对象',
        width: 100,
        render: (row) => (
          <Text fontSize={14} color="$color">
            {display(row.inventoryObject)}
          </Text>
        ),
      },
      {
        key: 'measurementType',
        title: '一级指标',
        width: 120,
        render: (row) => (
          <Text fontSize={14} color="$color">
            {display(row.measurementType)}
          </Text>
        ),
      },
      {
        key: 'measurementSeries',
        title: '二级指标',
        width: 120,
        render: (row) => (
          <Text fontSize={14} color="$color">
            {display(row.measurementSeries)}
          </Text>
        ),
      },
      {
        key: 'parameterMeasurementType',
        title: '监控参数一级指标',
        width: 120,
        render: (row) => (
          <Text fontSize={14} color="$color">
            {display(row.parameterMeasurementType)}
          </Text>
        ),
      },
      {
        key: '__operation',
        title: '操作',
        width: 80,
        render: () => (
          <Text fontSize={14} color="$gray10">
            -
          </Text>
        ),
      },
    ]
    return all.filter(
      (column) => column.key === '__operation' || visibleKeys.includes(column.key)
    )
  }, [visibleKeys])

  return (
    <PageShell title="告警分类">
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
          <FilterRow label="名称">
            <AppInput
              value={name}
              onChangeText={setName}
              placeholder="请输入名称"
              onSubmitEditing={handleSearch}
            />
          </FilterRow>
          <FilterRow label="告警级别">
            <AppSelect
              options={LEVEL_OPTIONS}
              value={level}
              onChange={setLevel}
              allowClear
              placeholder="请选择"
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
            onColumnSetting={openColumnSetting}
          />
        }
      >
        {error ? (
          <Text fontSize={12} color="$red10" mb={8}>
            {error}
          </Text>
        ) : null}

        <DataTable
          columns={columns}
          rows={rows}
          size={tableSize}
          loading={loading}
          emptyText="暂无数据"
          rowKey={(row) => String(row.id)}
        />

        <TablePager
          page={page}
          pageSize={pageSize}
          pages={pages}
          total={total}
          loading={loading}
          loadedCount={rows.length}
          onLoadMore={() => void load(page + 1, pageSize, appliedName, appliedLevel, { append: true })}
          onPageChange={(next) => void load(next, pageSize, appliedName, appliedLevel)}
          onPageSizeChange={(size) => {
            setPageSize(size)
            void load(1, size, appliedName, appliedLevel)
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
              onPress={() => {
                setColumnError(null)
                setDraftKeys(OPTIONAL_COLUMNS.map((column) => column.key))
              }}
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
            勾选需要在表格中展示的列，操作列为固定列。
          </Text>
          {columnError ? (
            <Text fontSize={12} color="$red10">
              {columnError}
            </Text>
          ) : null}
          {OPTIONAL_COLUMNS.map((item) => (
            <Checkbox
              key={item.key}
              label={item.label}
              checked={draftKeys.includes(item.key)}
              onChange={() => toggleDraftColumn(item.key)}
            />
          ))}
        </YStack>
      </AppModal>
    </PageShell>
  )
}
