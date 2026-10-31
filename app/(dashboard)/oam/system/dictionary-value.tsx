import { useCallback, useEffect, useState } from 'react'
import { useLocalSearchParams, useRouter } from 'expo-router'
import { Text, XStack, YStack } from 'tamagui'

import { DataTable, type DataTableColumn } from '@/components/DataTable'
import { PageBreadcrumb } from '@/components/PageBreadcrumb'
import { TablePager } from '@/components/TablePager'
import { AppInput } from '@/components/form/Input'
import { AppButton } from '@/components/ui/Button'
import { getDictValuePage, type DictValueRow } from '@/lib/api/system'

const PAGE_SIZE = 10

function isDisabled(value: boolean | string) {
  return value === true || value === '1'
}

function Tag({
  active,
  labels,
}: {
  active: boolean
  labels: [string, string]
}) {
  return (
    <YStack
      px={8}
      py={2}
      rounded={999}
      bg={(active ? '$red2' : '$green2') as any}
      self="flex-start"
    >
      <Text fontSize={11} color={(active ? '$red10' : '$green10') as any}>
        {active ? labels[0] : labels[1]}
      </Text>
    </YStack>
  )
}

export default function DictionaryValuePage() {
  const router = useRouter()
  const { keyId } = useLocalSearchParams<{ keyId?: string }>()
  const [rows, setRows] = useState<DictValueRow[]>([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [desc, setDesc] = useState('')
  const [code, setCode] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<null | string>(null)

  const load = useCallback(
    async (nextPage: number, nextDesc: string, nextCode: string) => {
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
    },
    [keyId]
  )

  useEffect(() => {
    void load(1, '', '')
  }, [load])

  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE))

  const columns: DataTableColumn<DictValueRow>[] = [
    {
      key: 'desc',
      title: '字典值',
      width: 200,
      render: (row) => (
        <Text fontSize={12} color="$color" numberOfLines={2}>
          {row.desc || '-'}
        </Text>
      ),
    },
    {
      key: 'code',
      title: '编码',
      width: 180,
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
      render: (row) => (
        <Tag active={isDisabled(row.disabled)} labels={['禁用', '启用']} />
      ),
    },
    {
      key: 'defaulted',
      title: '默认',
      width: 90,
      render: (row) => (
        <Tag active={Boolean(row.defaulted)} labels={['是', '否']} />
      ),
    },
    {
      key: 'sort',
      title: '排序',
      width: 80,
      render: (row) => (
        <Text fontSize={12} color="$color">
          {row.sort ?? '-'}
        </Text>
      ),
    },
    {
      key: 'remark',
      title: '备注',
      width: 190,
      render: (row) => (
        <Text fontSize={12} color="$gray11" numberOfLines={2}>
          {row.remark || '-'}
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
  ]

  return (
    <YStack gap={20} width="100%">
      <PageBreadcrumb pageTitle="字典值"  hideTitle />

      <XStack justify="space-between" items="flex-end" gap={12} flexWrap="wrap">
        <YStack gap={4}>
          <Text fontSize={24} fontWeight="700" color="$color" letterSpacing={-0.4}>
            字典值
          </Text>
          <Text fontSize={13} color="$gray10">
            keyId {keyId ?? '-'} · 共 {total} 条
          </Text>
        </YStack>
        <AppButton size="sm" variant="outline" onPress={() => router.back()}>
          返回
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
          <YStack flex={1} minW={180}>
            <AppInput value={desc} onChangeText={setDesc} placeholder="字典值名称" />
          </YStack>
          <YStack flex={1} minW={180}>
            <AppInput value={code} onChangeText={setCode} placeholder="编码" />
          </YStack>
          <AppButton size="sm" onPress={() => void load(1, desc, code)}>
            查询
          </AppButton>
          <AppButton
            size="sm"
            variant="outline"
            onPress={() => {
              setDesc('')
              setCode('')
              void load(1, '', '')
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
            该字典暂无字典值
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
        onNext={() => void load(page + 1, desc, code)}
        onPrev={() => void load(page - 1, desc, code)}
        page={page}
        pageSize={PAGE_SIZE}
        pages={pages}
        total={total}
      />
    </YStack>
  )
}
