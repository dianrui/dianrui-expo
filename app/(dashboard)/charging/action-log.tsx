import { useCallback, useEffect, useState } from 'react'
import { Text, XStack, YStack } from 'tamagui'

import { DataTable, type DataTableColumn } from '@/components/DataTable'
import { PageBreadcrumb } from '@/components/PageBreadcrumb'
import { PlatformGate } from '@/components/PlatformGate'
import { TablePager } from '@/components/TablePager'
import { AppInput } from '@/components/form/Input'
import { AppButton } from '@/components/ui/Button'
import { getActionLogPage, type ActionLogRow } from '@/lib/api/system'

const PAGE_SIZE = 10

const STATUS_OPTIONS = [
  { label: '全部状态', value: '' },
  { label: '成功', value: '0' },
  { label: '失败', value: '1' },
]

function display(value: unknown, fallback = '-') {
  if (value === null || value === undefined || value === '') return fallback
  return String(value)
}

function isFailed(status: number | string) {
  return String(status) === '1'
}

function ActionLogContent() {
  const [rows, setRows] = useState<ActionLogRow[]>([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [title, setTitle] = useState('')
  const [operName, setOperName] = useState('')
  const [status, setStatus] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<null | string>(null)

  const load = useCallback(
    async (nextPage: number, nextTitle: string, nextName: string, nextStatus: string) => {
      setLoading(true)
      setError(null)
      try {
        const body = await getActionLogPage({
          current: nextPage,
          operName: nextName.trim() || undefined,
          pageSize: PAGE_SIZE,
          status: nextStatus || undefined,
          title: nextTitle.trim() || undefined,
        })
        setRows(body.data ?? [])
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
    void load(1, '', '', '')
  }, [load])

  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE))

  const columns: DataTableColumn<ActionLogRow>[] = [
    {
      key: 'title',
      title: '操作模块',
      width: 190,
      render: (row) => (
        <Text fontSize={12} color="$color" numberOfLines={2}>
          {display(row.title)}
        </Text>
      ),
    },
    {
      key: 'status',
      title: '状态',
      width: 80,
      render: (row) => (
        <YStack
          px={8}
          py={2}
          rounded={999}
          bg={(isFailed(row.status) ? '$red2' : '$green2') as any}
          self="flex-start"
        >
          <Text fontSize={11} color={(isFailed(row.status) ? '$red10' : '$green10') as any}>
            {isFailed(row.status) ? '失败' : '成功'}
          </Text>
        </YStack>
      ),
    },
    {
      key: 'errorMsg',
      title: '错误信息',
      width: 200,
      render: (row) => (
        <Text fontSize={12} color="$gray11" numberOfLines={2}>
          {display(row.errorMsg)}
        </Text>
      ),
    },
    {
      key: 'method',
      title: '方法',
      width: 260,
      render: (row) => (
        <Text fontSize={12} color="$gray11" numberOfLines={2}>
          {display(row.method)}
        </Text>
      ),
    },
    {
      key: 'operParam',
      title: '参数',
      width: 220,
      render: (row) => (
        <Text fontSize={11} color="$gray10" numberOfLines={2}>
          {display(row.operParam)}
        </Text>
      ),
    },
    {
      key: 'operName',
      title: '操作人',
      width: 170,
      render: (row) => (
        <Text fontSize={12} color="$color" numberOfLines={2}>
          {display(row.operName)}
        </Text>
      ),
    },
    {
      key: 'operIp',
      title: 'IP',
      width: 140,
      render: (row) => (
        <Text fontSize={12} color="$gray11">
          {display(row.operIp)}
        </Text>
      ),
    },
    {
      key: 'operTime',
      title: '操作时间',
      width: 170,
      render: (row) => (
        <Text fontSize={12} color="$gray11">
          {display(row.operTime)}
        </Text>
      ),
    },
  ]

  return (
    <YStack gap={20} width="100%">
      <YStack gap={4}>
        <Text fontSize={24} fontWeight="700" color="$color" letterSpacing={-0.4}>
          操作日志
        </Text>
        <Text fontSize={13} color="$gray10">
          共 {total} 条 · 数据来自 aofeine 营账平台
        </Text>
      </YStack>

      <YStack
        rounded={14}
        borderWidth={1}
        borderColor="$borderColor"
        bg="$backgroundStrong"
        p={14}
        gap={10}
      >
        <XStack gap={10} flexWrap="wrap" items="flex-end">
          <YStack flex={1} minW={180}>
            <AppInput value={title} onChangeText={setTitle} placeholder="操作模块" />
          </YStack>
          <YStack flex={1} minW={180}>
            <AppInput value={operName} onChangeText={setOperName} placeholder="操作人" />
          </YStack>
          <XStack gap={6} flexWrap="wrap">
            {STATUS_OPTIONS.map((item) => (
              <AppButton
                key={item.value || 'all'}
                size="sm"
                variant={status === item.value ? 'primary' : 'outline'}
                onPress={() => setStatus(item.value)}
              >
                {item.label}
              </AppButton>
            ))}
          </XStack>
          <AppButton size="sm" onPress={() => void load(1, title, operName, status)}>
            查询
          </AppButton>
          <AppButton
            size="sm"
            variant="outline"
            onPress={() => {
              setTitle('')
              setOperName('')
              setStatus('')
              void load(1, '', '', '')
            }}
          >
            重置
          </AppButton>
        </XStack>
      </YStack>

      {error ? (
        <YStack rounded={10} borderWidth={1} borderColor="$red7" bg="$red2" px={14} py={10}>
          <Text fontSize={13} color="$red10">
            {error}
          </Text>
        </YStack>
      ) : null}

      {loading ? (
        <Text fontSize={13} color="$gray10">
          加载中…
        </Text>
      ) : rows.length === 0 ? (
        <YStack
          rounded={14}
          borderWidth={1}
          borderColor="$borderColor"
          bg="$backgroundStrong"
          p={28}
          items="center"
        >
          <Text fontSize={14} color="$gray10">
            暂无操作日志
          </Text>
        </YStack>
      ) : (
        <YStack
          rounded={14}
          borderWidth={1}
          borderColor="$borderColor"
          bg="$backgroundStrong"
          overflow="hidden"
        >
          <DataTable columns={columns} rows={rows} />
        </YStack>
      )}

      <TablePager
        loading={loading}
        onNext={() => void load(page + 1, title, operName, status)}
        onPrev={() => void load(page - 1, title, operName, status)}
        page={page}
        pageSize={PAGE_SIZE}
        pages={pages}
        total={total}
      />
    </YStack>
  )
}

export default function ChargingActionLogPage() {
  return (
    <PlatformGate platform="charging" title="营账 · 操作日志">
      <ActionLogContent />
    </PlatformGate>
  )
}
