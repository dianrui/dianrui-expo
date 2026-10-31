import { useCallback, useEffect, useState } from 'react'
import { Text, YStack } from 'tamagui'

import { DataTable, type DataTableColumn } from '@/components/DataTable'
import { PageBreadcrumb } from '@/components/PageBreadcrumb'
import { TablePager } from '@/components/TablePager'
import { AppButton } from '@/components/ui/Button'
import { useAuth } from '@/context/AuthContext'
import { getGridConnectionPage, type GridConnectionRow } from '@/lib/api/charging'

const PAGE_SIZE = 10

function display(value: unknown, fallback = '-') {
  if (value === null || value === undefined || value === '') return fallback
  return String(value)
}

export default function GridConnectionPage() {
  const { platform } = useAuth()
  const [rows, setRows] = useState<GridConnectionRow[]>([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<null | string>(null)

  const load = useCallback(
    async (nextPage: number) => {
      if (platform !== 'charging') {
        setLoading(false)
        setError('当前为运维平台登录态，请退出后选择“光伏营账平台”登录。')
        return
      }
      setLoading(true)
      setError(null)
      try {
        const body = await getGridConnectionPage({
          current: nextPage,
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
    [platform]
  )

  useEffect(() => {
    void load(1)
  }, [load])

  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE))

  const columns: DataTableColumn<GridConnectionRow>[] = [
    {
      key: 'sitename',
      title: '电站',
      width: 200,
      render: (row) => (
        <Text fontSize={12} color="$color" numberOfLines={2}>
          {display(row.sitename)}
        </Text>
      ),
    },
    {
      key: 'electricitysales',
      title: '售电方',
      width: 180,
      render: (row) => (
        <Text fontSize={12} color="$gray11" numberOfLines={2}>
          {display(row.electricitysales)}
        </Text>
      ),
    },
    {
      key: 'electricitybuyer',
      title: '购电方',
      width: 180,
      render: (row) => (
        <Text fontSize={12} color="$color" numberOfLines={2}>
          {display(row.electricitybuyer)}
        </Text>
      ),
    },
    {
      key: 'electricitybuyercompany',
      title: '购电方公司',
      width: 220,
      render: (row) => (
        <Text fontSize={12} color="$gray11" numberOfLines={2}>
          {display(row.electricitybuyercompany)}
        </Text>
      ),
    },
    {
      key: 'electricitybuyercompanycode',
      title: '购电方编码',
      width: 170,
      render: (row) => (
        <Text fontSize={12} color="$gray11">
          {display(row.electricitybuyercompanycode)}
        </Text>
      ),
    },
    {
      key: 'powerplantsn',
      title: '电厂编号',
      width: 150,
      render: (row) => (
        <Text fontSize={12} color="$gray11">
          {display(row.powerplantsn)}
        </Text>
      ),
    },
    {
      key: 'powerusersn',
      title: '用电户编号',
      width: 160,
      render: (row) => (
        <Text fontSize={12} color="$gray11">
          {display(row.powerusersn)}
        </Text>
      ),
    },
    {
      key: 'taxrate',
      title: '税率',
      width: 80,
      render: (row) => (
        <Text fontSize={12} color="$color">
          {row.taxrate === null || row.taxrate === undefined ? '-' : `${row.taxrate}%`}
        </Text>
      ),
    },
  ]

  return (
    <YStack gap={20} width="100%">
      <PageBreadcrumb pageTitle="营账 · 购电方信息" />

      <YStack gap={4}>
        <Text fontSize={24} fontWeight="700" color="$color" letterSpacing={-0.4}>
          购电方信息
        </Text>
        <Text fontSize={13} color="$gray10">
          共 {total} 条 · 数据来自 aofeine 营账平台
        </Text>
      </YStack>

      <YStack items="flex-end">
        <AppButton size="sm" variant="outline" onPress={() => void load(page)}>
          刷新
        </AppButton>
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
            暂无购电方信息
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
        onNext={() => void load(page + 1)}
        onPrev={() => void load(page - 1)}
        page={page}
        pageSize={PAGE_SIZE}
        pages={pages}
        total={total}
      />
    </YStack>
  )
}
