import { useCallback, useEffect, useMemo, useState } from 'react'
import { useRouter } from 'expo-router'
import { Pressable } from 'react-native'
import { Text, XStack, YStack } from 'tamagui'

import { DataTable, type DataTableColumn } from '@/components/DataTable'
import { PageBreadcrumb } from '@/components/PageBreadcrumb'
import { TablePager } from '@/components/TablePager'
import { AppInput } from '@/components/form/Input'
import { AppButton } from '@/components/ui/Button'
import { getDictKeys, type DictKeyRow } from '@/lib/api/system'

const PAGE_SIZE = 10

function flattenKeys(nodes: DictKeyRow[], depth = 0): Array<DictKeyRow & { depth: number }> {
  const out: Array<DictKeyRow & { depth: number }> = []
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

function DisabledTag({ value }: { value: boolean | string }) {
  const disabled = isDisabled(value)
  return (
    <YStack
      px={8}
      py={2}
      rounded={999}
      bg={(disabled ? '$red2' : '$green2') as any}
      self="flex-start"
    >
      <Text fontSize={11} color={(disabled ? '$red10' : '$green10') as any}>
        {disabled ? '禁用' : '启用'}
      </Text>
    </YStack>
  )
}

export default function DictionaryPage() {
  const router = useRouter()
  const [keys, setKeys] = useState<Array<DictKeyRow & { depth: number }>>([])
  const [page, setPage] = useState(1)
  const [desc, setDesc] = useState('')
  const [code, setCode] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<null | string>(null)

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
        if (desc.trim() && !row.desc?.includes(desc.trim())) return false
        if (code.trim() && !row.code?.includes(code.trim())) return false
        return true
      }),
    [code, desc, keys]
  )

  const pages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE))
  const rows = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE)

  const columns: DataTableColumn<DictKeyRow & { depth: number }>[] = [
    {
      key: 'desc',
      title: '字典名称',
      width: 200,
      render: (row) => (
        <XStack gap={6}>
          {row.depth > 0 ? (
            <Text fontSize={12} color="$gray8">
              {'·'.repeat(row.depth)}
            </Text>
          ) : null}
          <Text fontSize={12} color="$color" numberOfLines={2}>
            {row.desc || '-'}
          </Text>
        </XStack>
      ),
    },
    {
      key: 'code',
      title: '字典编码',
      width: 190,
      render: (row) => (
        <Text fontSize={12} color="$gray11" numberOfLines={2}>
          {row.code}
        </Text>
      ),
    },
    {
      key: 'disabled',
      title: '状态',
      width: 90,
      render: (row) => <DisabledTag value={row.disabled} />,
    },
    {
      key: 'createPerson',
      title: '创建人',
      width: 110,
      render: (row) => (
        <Text fontSize={12} color="$color">
          {row.createPerson || '-'}
        </Text>
      ),
    },
    {
      key: 'createdDate',
      title: '创建时间',
      width: 160,
      render: (row) => (
        <Text fontSize={12} color="$gray11">
          {row.createdDate || '-'}
        </Text>
      ),
    },
    {
      key: 'chargePerson',
      title: '负责人',
      width: 110,
      render: (row) => (
        <Text fontSize={12} color="$color">
          {row.chargePerson || '-'}
        </Text>
      ),
    },
    {
      key: 'chargeDate',
      title: '变更时间',
      width: 160,
      render: (row) => (
        <Text fontSize={12} color="$gray11">
          {row.chargeDate || '-'}
        </Text>
      ),
    },
    {
      key: 'operation',
      title: '操作',
      width: 110,
      render: (row) => (
        <Pressable
          onPress={() =>
            router.push({
              pathname: '/oam/system/dictionary-value',
              params: { keyId: String(row.id) },
            } as any)
          }
        >
          <Text fontSize={12} color="$blue10">
            查看字典值
          </Text>
        </Pressable>
      ),
    },
  ]

  return (
    <YStack gap={20} width="100%">
      <PageBreadcrumb pageTitle="字典管理" />

      <YStack gap={4}>
        <Text fontSize={24} fontWeight="700" color="$color" letterSpacing={-0.4}>
          字典管理
        </Text>
        <Text fontSize={13} color="$gray10">
          共 {filtered.length} 个字典 · 数据来自 aofeine 系统服务
        </Text>
      </YStack>

      <YStack
        rounded={14}
        borderWidth={1}
        borderColor="$borderColor"
        bg="$backgroundStrong"
        p={14}
      >
        <XStack gap={10} flexWrap="wrap" items="flex-end">
          <YStack flex={1} minW={180}>
            <AppInput value={desc} onChangeText={setDesc} placeholder="字典名称" />
          </YStack>
          <YStack flex={1} minW={180}>
            <AppInput value={code} onChangeText={setCode} placeholder="字典编码" />
          </YStack>
          <AppButton
            size="sm"
            onPress={() => {
              setPage(1)
              void load()
            }}
          >
            刷新
          </AppButton>
          <AppButton
            size="sm"
            variant="outline"
            onPress={() => {
              setDesc('')
              setCode('')
              setPage(1)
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
            暂无字典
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
        onNext={() => setPage((value) => Math.min(pages, value + 1))}
        onPrev={() => setPage((value) => Math.max(1, value - 1))}
        page={page}
        pageSize={PAGE_SIZE}
        pages={pages}
        total={filtered.length}
      />
    </YStack>
  )
}
