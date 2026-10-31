import { useCallback, useEffect, useState } from 'react'
import { Text, XStack, YStack } from 'tamagui'

import { DataTable, type DataTableColumn } from '@/components/DataTable'
import { PageBreadcrumb } from '@/components/PageBreadcrumb'
import { TablePager } from '@/components/TablePager'
import { AppInput } from '@/components/form/Input'
import { AppButton } from '@/components/ui/Button'
import { getAlarmMappingPage, type AlarmMappingRow } from '@/lib/api/alarm'

const PAGE_SIZE = 10

const LEVEL_LABELS: Record<string, string> = {
  GENERAL: '一般',
  IMPORTANT: '重要',
  SEVERE: '严重',
}

function display(value: unknown, fallback = '-') {
  if (value === null || value === undefined || value === '') return fallback
  return String(value)
}

function LevelTag({ row }: { row: AlarmMappingRow }) {
  const label = row.alarmLevelDesc || LEVEL_LABELS[row.alarmLevel] || row.alarmLevel
  const severe = row.alarmLevel === 'SEVERE' || label === '严重'
  const important = row.alarmLevel === 'IMPORTANT' || label === '重要'
  return (
    <YStack
      px={8}
      py={2}
      rounded={999}
      bg={(severe ? '$red2' : important ? '$orange2' : '$blue2') as any}
      self="flex-start"
    >
      <Text fontSize={11} color={(severe ? '$red10' : important ? '$orange10' : '$blue10') as any}>
        {label}
      </Text>
    </YStack>
  )
}

export default function AlarmMappingPage() {
  const [rows, setRows] = useState<AlarmMappingRow[]>([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [name, setName] = useState('')
  const [deviceModel, setDeviceModel] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<null | string>(null)

  const load = useCallback(
    async (nextPage: number, nextName: string, nextModel: string) => {
      setLoading(true)
      setError(null)
      try {
        const body = await getAlarmMappingPage({
          current: nextPage,
          deviceModel: nextModel.trim() || undefined,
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
    },
    []
  )

  useEffect(() => {
    void load(1, '', '')
  }, [load])

  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE))

  const columns: DataTableColumn<AlarmMappingRow>[] = [
    {
      key: 'alarmId',
      title: '告警 ID',
      width: 90,
      render: (row) => (
        <Text fontSize={12} color="$color">
          {display(row.alarmId)}
        </Text>
      ),
    },
    {
      key: 'deviceModel',
      title: '设备型号',
      width: 140,
      render: (row) => (
        <Text fontSize={12} color="$color">
          {display(row.deviceModel)}
        </Text>
      ),
    },
    {
      key: 'alarmName',
      title: '告警名称',
      width: 210,
      render: (row) => (
        <Text fontSize={12} color="$color" numberOfLines={2}>
          {display(row.alarmName ?? row.name)}
        </Text>
      ),
    },
    {
      key: 'name',
      title: '映射分类',
      width: 160,
      render: (row) => (
        <Text fontSize={12} color="$color" numberOfLines={2}>
          {display(row.name)}
        </Text>
      ),
    },
    {
      key: 'alarmFaultClassificationId',
      title: '分类 ID',
      width: 170,
      render: (row) => (
        <Text fontSize={12} color="$gray10">
          {display(row.alarmFaultClassificationId)}
        </Text>
      ),
    },
    {
      key: 'inventoryObject',
      title: '库存对象',
      width: 100,
      render: (row) => (
        <Text fontSize={12} color="$color">
          {display(row.inventoryObject)}
        </Text>
      ),
    },
    {
      key: 'category',
      title: '类别',
      width: 120,
      render: (row) => (
        <Text fontSize={12} color="$color" numberOfLines={2}>
          {display(row.category)}
        </Text>
      ),
    },
    {
      key: 'alarmLevel',
      title: '级别',
      width: 90,
      render: (row) => <LevelTag row={row} />,
    },
  ]

  return (
    <YStack gap={20} width="100%">
      <PageBreadcrumb pageTitle="告警分类映射" />

      <YStack gap={4}>
        <Text fontSize={24} fontWeight="700" color="$color" letterSpacing={-0.4}>
          告警分类映射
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
          <YStack flex={1} minW={180}>
            <AppInput value={name} onChangeText={setName} placeholder="分类名称" />
          </YStack>
          <YStack flex={1} minW={180}>
            <AppInput
              value={deviceModel}
              onChangeText={setDeviceModel}
              placeholder="设备型号"
            />
          </YStack>
          <AppButton size="sm" onPress={() => void load(1, name, deviceModel)}>
            查询
          </AppButton>
          <AppButton
            size="sm"
            variant="outline"
            onPress={() => {
              setName('')
              setDeviceModel('')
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
            暂无映射数据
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
        onNext={() => void load(page + 1, name, deviceModel)}
        onPrev={() => void load(page - 1, name, deviceModel)}
        page={page}
        pageSize={PAGE_SIZE}
        pages={pages}
        total={total}
      />
    </YStack>
  )
}
