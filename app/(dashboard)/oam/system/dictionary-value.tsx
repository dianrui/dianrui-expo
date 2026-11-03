import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { useLocalSearchParams, useRouter } from 'expo-router'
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
import { getDictValuePage, type DictValueRow } from '@/lib/api/system'

/**
 * 字典数据 —— 对照 aofeine-yz `oam/system/dictionary-value/index.vue`：
 * 从字典管理「查看数据」下钻，按 keyId 查询字典值；
 * 筛选（字典描述 / 字典编码）+ 工具栏「返回」+ 列表 + 分页 10/20/50。
 */

/** 参考页 grid 列（无操作列） */
const OPTIONAL_COLUMNS = [
  { key: 'desc', label: '字典描述' },
  { key: 'code', label: '字典编码' },
  { key: 'disabled', label: '状态' },
  { key: 'defaulted', label: '默认' },
  { key: 'sort', label: '排序' },
  { key: 'remark', label: '备注' },
  { key: 'chargePerson', label: '维护人' },
  { key: 'chargeDate', label: '维护时间' },
]

function isDisabled(value: boolean | string) {
  return value === true || value === '1'
}

function isDefaulted(value: boolean | null | string) {
  return value === true || value === '1'
}

function display(value: unknown, fallback = '-') {
  if (value === null || value === undefined || value === '') return fallback
  return String(value)
}

function toggleKey(list: string[], key: string) {
  return list.includes(key) ? list.filter((item) => item !== key) : [...list, key]
}

export default function DictionaryValuePage() {
  const router = useRouter()
  const { keyId } = useLocalSearchParams<{ keyId?: string }>()

  const [rows, setRows] = useState<DictValueRow[]>([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(10)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<null | string>(null)

  // 筛选（查询按钮后才生效，与参考页 submitOnChange: false 一致）
  const [desc, setDesc] = useState('')
  const [code, setCode] = useState('')
  const [appliedDesc, setAppliedDesc] = useState('')
  const [appliedCode, setAppliedCode] = useState('')

  // 列设置
  const [columnOpen, setColumnOpen] = useState(false)
  const [draftKeys, setDraftKeys] = useState<string[]>(OPTIONAL_COLUMNS.map((c) => c.key))
  const [visibleKeys, setVisibleKeys] = useState<string[]>(OPTIONAL_COLUMNS.map((c) => c.key))

  const load = useCallback(
    async (nextPage: number, nextSize: number, nextDesc: string, nextCode: string, options?: { append?: boolean }) => {
      if (!keyId) {
        setError('缺少字典 keyId')
        setLoading(false)
        return
      }
      setLoading(true)
      setError(null)
      try {
        const body = await getDictValuePage({
          code: nextCode.trim() || undefined,
          current: nextPage,
          desc: nextDesc.trim() || undefined,
          keyId: String(keyId),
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
    [keyId]
  )

  // keyId 变化（下钻到另一个字典）时按新的 keyId 重新查询
  useEffect(() => {
    setPage(1)
    void load(1, pageSize, appliedDesc, appliedCode)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [load])

  const pages = Math.max(1, Math.ceil(total / pageSize))

  const handleSearch = () => {
    setAppliedDesc(desc)
    setAppliedCode(code)
    void load(1, pageSize, desc, code)
  }

  const handleReset = () => {
    setDesc('')
    setCode('')
    setAppliedDesc('')
    setAppliedCode('')
    void load(1, pageSize, '', '')
  }

  const handleRefresh = () => {
    void load(page, pageSize, appliedDesc, appliedCode)
  }

  const applyColumns = () => {
    if (draftKeys.length === 0) return
    setVisibleKeys(OPTIONAL_COLUMNS.map((c) => c.key).filter((key) => draftKeys.includes(key)))
    setColumnOpen(false)
  }

  const columns = useMemo<DataTableColumn<DictValueRow>[]>(() => {
    const all: Array<{
      key: string
      title: string
      width?: number
      render: (row: DictValueRow) => ReactNode
    }> = [
      {
        key: 'desc',
        title: '字典描述',
        width: 190,
        render: (row) => (
          <Text fontSize={14} color="$color" numberOfLines={2}>
            {display(row.desc)}
          </Text>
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
        key: 'defaulted',
        title: '默认',
        width: 100,
        render: (row) => (
          <Tag variant={isDefaulted(row.defaulted) ? 'processing' : 'default'}>
            {isDefaulted(row.defaulted) ? '是' : '否'}
          </Tag>
        ),
      },
      {
        key: 'sort',
        title: '排序',
        width: 80,
        render: (row) => (
          <Text fontSize={14} color="$color">
            {display(row.sort)}
          </Text>
        ),
      },
      {
        key: 'remark',
        title: '备注',
        width: 190,
        render: (row) => (
          <Text fontSize={14} color="$gray11" numberOfLines={2}>
            {display(row.remark)}
          </Text>
        ),
      },
      {
        key: 'chargePerson',
        title: '维护人',
        width: 100,
        render: (row) => (
          <Text fontSize={14} color="$color" numberOfLines={1}>
            {display(row.chargePerson)}
          </Text>
        ),
      },
      {
        key: 'chargeDate',
        title: '维护时间',
        width: 170,
        render: (row) => (
          <Text fontSize={14} color="$gray11" numberOfLines={1}>
            {display(row.chargeDate)}
          </Text>
        ),
      },
    ]
    return all.filter((column) => visibleKeys.includes(column.key))
  }, [visibleKeys])

  const description = keyId
    ? `字典 keyId：${keyId} · 共 ${total} 条`
    : '缺少字典 keyId'

  return (
    <PageShell title="字典数据" description={description}>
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
          <FilterRow label="字典描述">
            <AppInput
              value={desc}
              onChangeText={setDesc}
              placeholder="请输入字典描述"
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
          >
            <AppButton variant="default" onPress={() => router.push('/oam/system/dictionary')}>
              返回
            </AppButton>
          </TableToolbar>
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
          page={page}
          pageSize={pageSize}
          pages={pages}
          total={total}
          loading={loading}
          loadedCount={rows.length}
          onLoadMore={() => void load(page + 1, pageSize, appliedDesc, appliedCode, { append: true })}
          onPageChange={(next) => void load(next, pageSize, appliedDesc, appliedCode)}
          onPageSizeChange={(size) => {
            setPageSize(size)
            void load(1, size, appliedDesc, appliedCode)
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
            勾选需要在表格中展示的列。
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
