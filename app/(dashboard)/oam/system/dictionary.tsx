import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { useRouter } from 'expo-router'
import { Text, XStack, YStack } from 'tamagui'

import { DataTable, type DataTableColumn } from '@/components/DataTable'
import { TablePager } from '@/components/TablePager'
import { AppInput } from '@/components/form/Input'
import { Checkbox } from '@/components/form/Checkbox'
import { AppModal } from '@/components/kit/Modal'
import { AppButton } from '@/components/ui/Button'
import { ErrorState } from '@/components/kit/ErrorState'
import { Alert } from '@/components/ui/Alert'
import { PageShell } from '@/components/PageShell'
import { FilterCard, FilterGrid, FilterRow, TableCard } from '@/components/kit/TableShell'
import { TableToolbar } from '@/components/kit/TableToolbar'
import { Tag } from '@/components/kit/Tag'
import { getDictKeys, type DictKeyRow } from '@/lib/api/system'

/**
 * 字典管理 —— 对照 aofeine-yz `oam/system/dictionary/index.vue`：
 * 关键字筛选（字典名称 / 字典编码）+ 列表 + 下钻「查看数据」+ 分页 10/20/50。
 * 数据仍来自 `getDictKeys()`（返回树），客户端扁平化后用缩进表达层级。
 */

type DictKeyNode = DictKeyRow & { depth: number }

/** 参考页 grid 可选列（操作列固定，不参与列设置） */
const OPTIONAL_COLUMNS = [
  { key: 'desc', label: '字典名称' },
  { key: 'code', label: '字典编码' },
  { key: 'disabled', label: '状态' },
  { key: 'createPerson', label: '创建人' },
  { key: 'createdDate', label: '创建时间' },
  { key: 'chargePerson', label: '修改人' },
  { key: 'chargeDate', label: '修改时间' },
]

function flattenKeys(nodes: DictKeyRow[], depth = 0): DictKeyNode[] {
  const out: DictKeyNode[] = []
  for (const node of nodes) {
    out.push({ ...node, depth })
    if (Array.isArray(node.children) && node.children.length) {
      out.push(...flattenKeys(node.children as DictKeyRow[], depth + 1))
    }
  }
  return out
}

function isDisabled(value: boolean | string) {
  return value === true || value === '1'
}

function display(value: unknown, fallback = '-') {
  if (value === null || value === undefined || value === '') return fallback
  return String(value)
}

function toggleKey(list: string[], key: string) {
  return list.includes(key) ? list.filter((item) => item !== key) : [...list, key]
}

export default function DictionaryPage() {
  const router = useRouter()

  const [keys, setKeys] = useState<DictKeyNode[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<null | string>(null)

  // 筛选（查询按钮后才生效，与参考页 submitOnChange: false 一致）
  const [desc, setDesc] = useState('')
  const [code, setCode] = useState('')
  const [appliedDesc, setAppliedDesc] = useState('')
  const [appliedCode, setAppliedCode] = useState('')

  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(10)

  // 列设置
  const [columnOpen, setColumnOpen] = useState(false)
  const [draftKeys, setDraftKeys] = useState<string[]>(OPTIONAL_COLUMNS.map((c) => c.key))
  const [visibleKeys, setVisibleKeys] = useState<string[]>(OPTIONAL_COLUMNS.map((c) => c.key))

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const tree = await getDictKeys()
      setKeys(flattenKeys(tree ?? []))
    } catch (err) {
      setError(err instanceof Error ? err.message : '加载失败')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const filtered = useMemo(
    () =>
      keys.filter((row) => {
        if (appliedDesc.trim() && !row.desc?.includes(appliedDesc.trim())) return false
        if (appliedCode.trim() && !row.code?.includes(appliedCode.trim())) return false
        return true
      }),
    [appliedCode, appliedDesc, keys]
  )

  const pages = Math.max(1, Math.ceil(filtered.length / pageSize))
  const current = Math.min(page, pages)
  const rows = filtered.slice((current - 1) * pageSize, current * pageSize)

  const handleSearch = () => {
    setAppliedDesc(desc)
    setAppliedCode(code)
    setPage(1)
  }

  const handleReset = () => {
    setDesc('')
    setCode('')
    setAppliedDesc('')
    setAppliedCode('')
    setPage(1)
  }

  const handleRefresh = () => {
    void load()
  }

  const applyColumns = () => {
    if (draftKeys.length === 0) return
    setVisibleKeys(OPTIONAL_COLUMNS.map((c) => c.key).filter((key) => draftKeys.includes(key)))
    setColumnOpen(false)
  }

  const columns = useMemo<DataTableColumn<DictKeyNode>[]>(() => {
    const all: Array<{
      key: string
      title: string
      width?: number
      render: (row: DictKeyNode) => ReactNode
    }> = [
      {
        key: 'desc',
        title: '字典名称',
        width: 220,
        render: (row) => (
          <XStack items="center" gap={6} pl={row.depth * 18} minW={0}>
            {row.depth > 0 ? (
              <Text fontSize={12} color="$gray8">
                └
              </Text>
            ) : null}
            <Text fontSize={14} color="$color" numberOfLines={2}>
              {display(row.desc)}
            </Text>
          </XStack>
        ),
      },
      {
        key: 'code',
        title: '字典编码',
        width: 170,
        render: (row) => (
          <Text fontSize={14} color="$gray11" numberOfLines={2}>
            {display(row.code)}
          </Text>
        ),
      },
      {
        key: 'disabled',
        title: '状态',
        width: 100,
        render: (row) => (
          <Tag variant={isDisabled(row.disabled) ? 'error' : 'success'}>
            {isDisabled(row.disabled) ? '停用' : '启用'}
          </Tag>
        ),
      },
      {
        key: 'createPerson',
        title: '创建人',
        width: 100,
        render: (row) => (
          <Text fontSize={14} color="$color" numberOfLines={1}>
            {display(row.createPerson)}
          </Text>
        ),
      },
      {
        key: 'createdDate',
        title: '创建时间',
        width: 170,
        render: (row) => (
          <Text fontSize={14} color="$gray11" numberOfLines={1}>
            {display(row.createdDate)}
          </Text>
        ),
      },
      {
        key: 'chargePerson',
        title: '修改人',
        width: 100,
        render: (row) => (
          <Text fontSize={14} color="$color" numberOfLines={1}>
            {display(row.chargePerson)}
          </Text>
        ),
      },
      {
        key: 'chargeDate',
        title: '修改时间',
        width: 170,
        render: (row) => (
          <Text fontSize={14} color="$gray11" numberOfLines={1}>
            {display(row.chargeDate)}
          </Text>
        ),
      },
      {
        key: '__operation',
        title: '操作',
        width: 110,
        render: (row) => (
          <AppButton
            size="sm"
            variant="link"
            onPress={() =>
              router.push({
                pathname: '/oam/system/dictionary-value',
                params: { keyId: String(row.id) },
              } as any)
            }
          >
            查看数据
          </AppButton>
        ),
      },
    ]
    return all.filter(
      (column) => column.key === '__operation' || visibleKeys.includes(column.key)
    )
  }, [router, visibleKeys])

  return (
    <PageShell title="字典管理" description={`共 ${filtered.length} 个字典`}>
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
          <FilterRow label="字典名称">
            <AppInput
              value={desc}
              onChangeText={setDesc}
              placeholder="请输入字典名称"
              allowClear
              onSubmitEditing={handleSearch}
            />
          </FilterRow>
          <FilterRow label="字典编码">
            <AppInput
              value={code}
              onChangeText={setCode}
              placeholder="请输入字典编码"
              allowClear
              onSubmitEditing={handleSearch}
            />
          </FilterRow>
        </FilterGrid>
      </FilterCard>

      <TableCard
        toolbar={
          <TableToolbar
            onRefresh={handleRefresh}
            onColumnSetting={() => {
              setDraftKeys([...visibleKeys])
              setColumnOpen(true)
            }}
          />
        }
      >
        {error ? (
          <YStack mb={12}>
            <ErrorState title="加载失败" message={error} />
          </YStack>
        ) : null}

        <DataTable
          columns={columns}
          rows={rows}
          loading={loading}
          emptyText="暂无数据"
          rowKey={(row) => String(row.id)}
        />

        <TablePager
          page={current}
          pageSize={pageSize}
          pages={pages}
          total={filtered.length}
          loading={loading}
          onPageChange={setPage}
          onPageSizeChange={(size) => {
            setPageSize(size)
            setPage(1)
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
              onPress={() => setDraftKeys(OPTIONAL_COLUMNS.map((c) => c.key))}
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
          {OPTIONAL_COLUMNS.map((item) => (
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
