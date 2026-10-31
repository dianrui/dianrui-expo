import { useCallback, useEffect, useMemo, useState } from 'react'
import { Pressable } from 'react-native'
import { Text, XStack, YStack } from 'tamagui'

import { DataTable, type DataTableColumn } from '@/components/DataTable'
import { PageBreadcrumb } from '@/components/PageBreadcrumb'
import { TablePager } from '@/components/TablePager'
import { AppButton } from '@/components/ui/Button'
import { getHuaweiStations, type HuaweiStation } from '@/lib/api/huawei'

const DEFAULT_PAGE_SIZE = 10
const PAGE_SIZE_OPTIONS = [10, 20, 50, 100]

/** 源站 statusColor：Normal=绿、Offline=红，其余默认灰 */
const STATUS_LABELS: Record<string, string> = {
  Alarm: '告警',
  Normal: '在线',
  Offline: '离线',
}

function display(value: unknown, fallback = '-') {
  if (value === null || value === undefined || value === '') return fallback
  return String(value)
}

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : '请求失败，请稍后重试'
}

function StatusTag({ status }: { status?: string }) {
  const key = status ?? ''
  const online = key === 'Normal'
  const offline = key === 'Offline'
  const color = online ? '$green10' : offline ? '$red10' : '$gray10'
  const bg = online ? '$green3' : offline ? '$red3' : '$gray3'

  return (
    <YStack px={8} py={2} rounded={999} bg={bg as any} self="flex-start">
      <Text fontSize={11} color={color as any}>
        {STATUS_LABELS[key] ?? display(key)}
      </Text>
    </YStack>
  )
}

function PageSizePicker({
  onChange,
  value,
}: {
  onChange: (size: number) => void
  value: number
}) {
  return (
    <XStack items="center" gap={4} flexWrap="wrap">
      <Text fontSize={12} color="$gray10">
        每页
      </Text>
      {PAGE_SIZE_OPTIONS.map((size) => {
        const active = size === value
        return (
          <Pressable key={size} onPress={() => onChange(size)}>
            <YStack
              px={8}
              py={4}
              rounded={4}
              borderWidth={1}
              borderColor={(active ? '$blue9' : '$borderColor') as any}
              bg={(active ? '$blue2' : 'transparent') as any}
            >
              <Text fontSize={12} color={(active ? '$blue10' : '$gray10') as any}>
                {size}
              </Text>
            </YStack>
          </Pressable>
        )
      })}
      <Text fontSize={12} color="$gray10">
        条
      </Text>
    </XStack>
  )
}

export default function HuaweiPowerStationPage() {
  const [rows, setRows] = useState<HuaweiStation[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<null | string>(null)
  const [notice, setNotice] = useState<null | string>(null)
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE)

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      setRows(await getHuaweiStations())
      return true
    } catch (err) {
      setError(errorMessage(err))
      return false
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const total = rows.length
  const pages = Math.max(1, Math.ceil(total / pageSize))
  const safePage = Math.min(page, pages)
  const pageRows = useMemo(
    () => rows.slice((safePage - 1) * pageSize, safePage * pageSize),
    [pageSize, rows, safePage]
  )

  const columns: DataTableColumn<HuaweiStation>[] = [
    {
      key: 'name',
      title: '电站名称',
      width: 220,
      render: (row) => (
        <Text fontSize={12} color="$color" numberOfLines={2}>
          {display(row.name)}
        </Text>
      ),
    },
    {
      key: 'sn',
      title: '电站编号',
      width: 160,
      render: (row) => (
        <Text fontSize={12} color="$color" numberOfLines={2}>
          {display(row.sn)}
        </Text>
      ),
    },
    {
      key: 'province',
      title: '省份',
      width: 120,
      render: (row) => (
        <Text fontSize={12} color="$color" numberOfLines={2}>
          {display(row.province)}
        </Text>
      ),
    },
    {
      key: 'capacity',
      title: '装机容量(kWp)',
      width: 150,
      render: (row) => (
        <Text fontSize={12} color="$color" numberOfLines={2}>
          {display(row.capacity)}
        </Text>
      ),
    },
    {
      key: 'status',
      title: '状态',
      width: 110,
      render: (row) => <StatusTag status={row.status} />,
    },
  ]

  /** 源站 toolbar 的「获取电站」= 重新查询并提示同步成功 */
  const handleSync = async () => {
    setNotice(null)
    const ok = await load()
    if (ok) setNotice('同步成功')
  }

  const changePageSize = (size: number) => {
    setPageSize(size)
    setPage(1)
  }

  return (
    <YStack gap={20} width="100%">
      <PageBreadcrumb pageTitle="获取电站"  hideTitle />

      <YStack gap={4}>
        <Text fontSize={24} fontWeight="700" color="$color" letterSpacing={-0.4}>
          获取电站
        </Text>
        <Text fontSize={13} color="$gray10">
          共 {total} 座华为云电站
        </Text>
      </YStack>

      {error ? (
        <YStack rounded={10} borderWidth={1} borderColor="$red7" bg="$red2" px={14} py={10}>
          <Text fontSize={13} color="$red10">
            {error}
          </Text>
        </YStack>
      ) : null}

      {notice ? (
        <YStack
          rounded={10}
          borderWidth={1}
          borderColor="$green7"
          bg="$green2"
          px={14}
          py={10}
        >
          <Text fontSize={13} color="$green10">
            {notice}
          </Text>
        </YStack>
      ) : null}

      <YStack
        rounded={14}
        borderWidth={1}
        borderColor="$borderColor"
        bg="$backgroundStrong"
        overflow="hidden"
      >
        <XStack
          justify="flex-end"
          items="center"
          gap={8}
          px={14}
          py={12}
          borderBottomWidth={1}
          borderColor="$borderColor"
          flexWrap="wrap"
        >
          <AppButton
            size="sm"
            variant="outline"
            disabled={loading}
            onPress={() => {
              setNotice(null)
              void load()
            }}
          >
            刷新
          </AppButton>
          <AppButton size="sm" disabled={loading} onPress={() => void handleSync()}>
            获取电站
          </AppButton>
        </XStack>

        {loading && rows.length === 0 ? (
          <YStack p={24} items="center">
            <Text fontSize={13} color="$gray10">
              加载中…
            </Text>
          </YStack>
        ) : rows.length === 0 ? (
          <YStack p={28} items="center" gap={4}>
            <Text fontSize={14} color="$gray10">
              暂无数据
            </Text>
            <Text fontSize={12} color="$gray9">
              当前账号尚未同步到华为云电站
            </Text>
          </YStack>
        ) : (
          <DataTable columns={columns} rows={pageRows} />
        )}

        {rows.length > 0 ? (
          <XStack
            justify="space-between"
            items="center"
            gap={12}
            flexWrap="wrap"
            px={14}
            py={12}
            borderTopWidth={1}
            borderColor="$borderColor"
          >
            <PageSizePicker onChange={changePageSize} value={pageSize} />
            <TablePager
              loading={loading}
              onNext={() => setPage(safePage + 1)}
              onPrev={() => setPage(Math.max(1, safePage - 1))}
              page={safePage}
              pageSize={pageSize}
              pages={pages}
              total={total}
            />
          </XStack>
        ) : null}
      </YStack>
    </YStack>
  )
}
