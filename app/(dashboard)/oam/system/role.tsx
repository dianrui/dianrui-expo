import { useCallback, useEffect, useState } from 'react'
import { useRouter } from 'expo-router'
import { Alert, Platform, Pressable } from 'react-native'
import { Text, XStack, YStack } from 'tamagui'

import { DataTable, type DataTableColumn } from '@/components/DataTable'
import { PageBreadcrumb } from '@/components/PageBreadcrumb'
import { TablePager } from '@/components/TablePager'
import { AppInput } from '@/components/form/Input'
import { AppButton } from '@/components/ui/Button'
import { deleteRole, getRolePage, type RoleRow } from '@/lib/api/system'

const PAGE_SIZE = 10

function display(value: unknown, fallback = '-') {
  if (value === null || value === undefined || value === '') return fallback
  return String(value)
}

async function confirmDelete(name: string) {
  const message = `确定删除角色「${name}」？删除后不可恢复。`
  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    return window.confirm(message)
  }
  return new Promise<boolean>((resolve) => {
    Alert.alert('删除角色', message, [
      { text: '取消', style: 'cancel', onPress: () => resolve(false) },
      { text: '确定', style: 'destructive', onPress: () => resolve(true) },
    ])
  })
}

export default function RoleListPage() {
  const router = useRouter()
  const [rows, setRows] = useState<RoleRow[]>([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [name, setName] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<null | string>(null)
  const [notice, setNotice] = useState<null | string>(null)

  const load = useCallback(async (nextPage: number, nextName: string) => {
    setLoading(true)
    setError(null)
    try {
      const body = await getRolePage({
        current: nextPage,
        name: nextName.trim() || undefined,
        pageSize: PAGE_SIZE,
      })
      setRows(body.data ?? [])
      setTotal(body.total ?? 0)
      setPage(nextPage)
    } catch (err) {
      setError(err instanceof Error ? err.message : '加载失败')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load(1, '')
  }, [load])

  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE))

  const handleDelete = async (row: RoleRow) => {
    if (!(await confirmDelete(row.name))) return
    setNotice(null)
    try {
      const result = await deleteRole(row.id)
      if (result.code !== 200) {
        setError(result.msg || '删除失败')
        return
      }
      setNotice(`已删除角色：${row.name}`)
      if (rows.length === 1 && page > 1) await load(page - 1, name)
      else await load(page, name)
    } catch (err) {
      setError(err instanceof Error ? err.message : '删除失败')
    }
  }

  const columns: DataTableColumn<RoleRow>[] = [
    {
      key: 'name',
      title: '角色名称',
      width: 240,
      render: (row) => (
        <Text fontSize={12} color="$color" numberOfLines={2}>
          {display(row.name)}
        </Text>
      ),
    },
    {
      key: 'remark',
      title: '描述',
      width: 220,
      render: (row) => (
        <Text fontSize={12} color="$gray11" numberOfLines={2}>
          {display(row.remark ?? row.remake)}
        </Text>
      ),
    },
    {
      key: 'state',
      title: '状态',
      width: 90,
      render: (row) => (
        <YStack
          px={8}
          py={2}
          rounded={999}
          bg={(row.state === 'disable' ? '$red2' : '$green2') as any}
          self="flex-start"
        >
          <Text fontSize={11} color={(row.state === 'disable' ? '$red10' : '$green10') as any}>
            {row.state === 'disable' ? '禁用' : '启用'}
          </Text>
        </YStack>
      ),
    },
    {
      key: 'createTime',
      title: '创建时间',
      width: 180,
      render: (row) => (
        <Text fontSize={12} color="$gray11">
          {display(row.createTime)}
        </Text>
      ),
    },
    {
      key: 'operation',
      title: '操作',
      width: 120,
      render: (row) => (
        <XStack gap={10}>
          <Pressable
            onPress={() =>
              router.push({
                pathname: '/oam/system/role-edit',
                params: { id: row.id },
              } as any)
            }
          >
            <Text fontSize={12} color="$blue10">
              编辑
            </Text>
          </Pressable>
          <Pressable onPress={() => void handleDelete(row)}>
            <Text fontSize={12} color="$red10">
              删除
            </Text>
          </Pressable>
        </XStack>
      ),
    },
  ]

  return (
    <YStack gap={20} width="100%">
      <PageBreadcrumb pageTitle="角色管理" />

      <XStack justify="space-between" items="flex-end" gap={12} flexWrap="wrap">
        <YStack gap={4}>
          <Text fontSize={24} fontWeight="700" color="$color" letterSpacing={-0.4}>
            角色管理
          </Text>
          <Text fontSize={13} color="$gray10">
            共 {total} 个角色 · 数据来自 aofeine 系统服务
          </Text>
        </YStack>
        <AppButton
          size="sm"
          onPress={() => router.push('/oam/system/role-edit?id=0' as any)}
        >
          新增角色
        </AppButton>
      </XStack>

      <YStack
        rounded={14}
        borderWidth={1}
        borderColor="$borderColor"
        bg="$backgroundStrong"
        p={14}
      >
        <XStack gap={10} flexWrap="wrap" items="flex-end">
          <YStack flex={1} minW={220}>
            <AppInput value={name} onChangeText={setName} placeholder="角色名称" />
          </YStack>
          <AppButton size="sm" onPress={() => void load(1, name)}>
            查询
          </AppButton>
          <AppButton
            size="sm"
            variant="outline"
            onPress={() => {
              setName('')
              void load(1, '')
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

      {notice ? (
        <YStack rounded={10} borderWidth={1} borderColor="$green7" bg="$green2" px={14} py={10}>
          <Text fontSize={13} color="$green10">
            {notice}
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
            暂无角色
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
        onNext={() => void load(page + 1, name)}
        onPrev={() => void load(page - 1, name)}
        page={page}
        pageSize={PAGE_SIZE}
        pages={pages}
        total={total}
      />
    </YStack>
  )
}
