import { useCallback, useEffect, useState } from 'react'
import { Text, XStack, YStack } from 'tamagui'

import { DataTable, type DataTableColumn } from '@/components/DataTable'
import { PageBreadcrumb } from '@/components/PageBreadcrumb'
import { TablePager } from '@/components/TablePager'
import { AppInput } from '@/components/form/Input'
import { AppButton } from '@/components/ui/Button'
import { getAlarmClassPage, type AlarmClassRow } from '@/lib/api/alarm'

const PAGE_SIZE = 10

const LEVEL_LABELS: Record<string, string> = {
  GENERAL: '一般',
  IMPORTANT: '重要',
  SEVERE: '严重',
  一般: '一般',
  重要: '重要',
  严重: '严重',
}

function display(value: unknown, fallback = '-') {
  if (value === null || value === undefined || value === '') return fallback
  return String(value)
}

function LevelTag({ level }: { level: string }) {
  const label = LEVEL_LABELS[level] ?? level
  const color =
    level === 'SEVERE' || level === '严重'
      ? '$red10'
      : level === 'IMPORTANT' || level === '重要'
        ? '$orange10'
        : '$blue10'
  const bg =
    level === 'SEVERE' || level === '严重'
      ? '$red2'
      : level === 'IMPORTANT' || level === '重要'
        ? '$orange2'
        : '$blue2'
  return (
    <YStack px={8} py={2} rounded={999} bg={bg as any} self="flex-start">
      <Text fontSize={11} color={color as any}>
        {label}
      </Text>
    </YStack>
  )
}

export default function AlarmClassificationPage() {
  const [rows, setRows] = useState<AlarmClassRow[]>([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [name, setName] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<null | string>(null)

  const load = useCallback(async (nextPage: number, nextName: string) => {
    setLoading(true)
    setError(null)
    try {
      const body = await getAlarmClassPage({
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

  const columns: DataTableColumn<AlarmClassRow>[] = [
    {
      key: 'name',
      title: '告警名称',
      width: 170,
      render: (row) => (
        <Text fontSize={12} color="$color" numberOfLines={2}>
          {display(row.name)}
        </Text>
      ),
    },
    {
      key: 'alarmLevel',
      title: '告警级别',
      width: 100,
      render: (row) => <LevelTag level={row.alarmLevel} />,
    },
    {
      key: 'category',
      title: '分类',
      width: 130,
      render: (row) => (
        <Text fontSize={12} color="$color" numberOfLines={2}>
          {display(row.category)}
        </Text>
      ),
    },
    {
      key: 'inventoryObject',
      title: '库存对象',
      width: 110,
      render: (row) => (
        <Text fontSize={12} color="$color">
          {display(row.inventoryObject)}
        </Text>
      ),
    },
    {
      key: 'measurementType',
      title: '测量类型',
      width: 130,
      render: (row) => (
        <Text fontSize={12} color="$color">
          {display(row.measurementType)}
        </Text>
      ),
    },
    {
      key: 'measurementSeries',
      title: '测量序列',
      width: 130,
      render: (row) => (
        <Text fontSize={12} color="$color">
          {display(row.measurementSeries)}
        </Text>
      ),
    },
    {
      key: 'parameterMeasurementType',
      title: '参量测量类型',
      width: 140,
      render: (row) => (
        <Text fontSize={12} color="$color">
          {display(row.parameterMeasurementType)}
        </Text>
      ),
    },
  ]

  return (
    <YStack gap={20} width="100%">
      <PageBreadcrumb pageTitle="告警分类" />

      <YStack gap={4}>
        <Text fontSize={24} fontWeight="700" color="$color" letterSpacing={-0.4}>
          告警分类
        </Text>
        <Text fontSize={13} color="$gray10">
          共 {total} 条 · 数据来自 aofeine 告警服务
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
          <YStack flex={1} minW={220}>
            <AppInput value={name} onChangeText={setName} placeholder="告警名称" />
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
            暂无告警分类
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
