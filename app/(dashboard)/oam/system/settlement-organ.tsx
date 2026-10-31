import { useCallback, useEffect, useState } from 'react'
import { Text, XStack, YStack } from 'tamagui'

import { DataTable, type DataTableColumn } from '@/components/DataTable'
import { PageBreadcrumb } from '@/components/PageBreadcrumb'
import { TablePager } from '@/components/TablePager'
import { AppInput } from '@/components/form/Input'
import { AppButton } from '@/components/ui/Button'
import {
  getSettlementOrganPage,
  type SettlementOrganBank,
  type SettlementOrganRow,
} from '@/lib/api/system'

const PAGE_SIZE = 10

const BANK_LABELS: Record<string, string> = {
  CIB: '兴业银行',
  CMB: '招商银行',
  CCB: '建设银行',
  BOCOM: '交通银行',
  PAB: '平安银行',
  SPDB: '浦发银行',
}

function display(value: unknown, fallback = '-') {
  if (value === null || value === undefined || value === '') return fallback
  return String(value)
}

function bankLabel(bank: SettlementOrganBank) {
  return bank.bankName || BANK_LABELS[bank.bankType] || bank.bankType
}

function Banks({ banks }: { banks?: SettlementOrganBank[] }) {
  if (!banks?.length) {
    return (
      <Text fontSize={12} color="$gray10">
        -
      </Text>
    )
  }
  return (
    <YStack gap={2}>
      {banks.slice(0, 2).map((bank) => (
        <Text key={`${bank.bankType}-${bank.account}`} fontSize={11} color="$gray11" numberOfLines={1}>
          {bankLabel(bank)} {bank.account}
        </Text>
      ))}
      {banks.length > 2 ? (
        <Text fontSize={11} color="$gray9">
          +{banks.length - 2} 个账户
        </Text>
      ) : null}
    </YStack>
  )
}

export default function SettlementOrganPage() {
  const [rows, setRows] = useState<SettlementOrganRow[]>([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [name, setName] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<null | string>(null)

  const load = useCallback(async (nextPage: number, nextName: string) => {
    setLoading(true)
    setError(null)
    try {
      const body = await getSettlementOrganPage({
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

  const columns: DataTableColumn<SettlementOrganRow>[] = [
    {
      key: 'number',
      title: '编号',
      width: 80,
      render: (row) => (
        <Text fontSize={12} color="$gray11">
          {display(row.number)}
        </Text>
      ),
    },
    {
      key: 'code',
      title: '组织编码',
      width: 110,
      render: (row) => (
        <Text fontSize={12} color="$color">
          {display(row.code)}
        </Text>
      ),
    },
    {
      key: 'name',
      title: '组织名称',
      width: 230,
      render: (row) => (
        <Text fontSize={12} color="$color" numberOfLines={2}>
          {display(row.name)}
        </Text>
      ),
    },
    {
      key: 'submitter',
      title: '提交人',
      width: 100,
      render: (row) => (
        <Text fontSize={12} color="$color">
          {display(row.submitter)}
        </Text>
      ),
    },
    {
      key: 'taxpayerNum',
      title: '纳税人识别号',
      width: 200,
      render: (row) => (
        <Text fontSize={12} color="$gray11" numberOfLines={1}>
          {display(row.taxpayerNum)}
        </Text>
      ),
    },
    {
      key: 'organParentName',
      title: '能源公司',
      width: 230,
      render: (row) => (
        <Text fontSize={12} color="$gray11" numberOfLines={2}>
          {display(row.organParentName)}
        </Text>
      ),
    },
    {
      key: 'createrName',
      title: '创建人',
      width: 110,
      render: (row) => (
        <Text fontSize={12} color="$color">
          {display(row.createrName)}
        </Text>
      ),
    },
    {
      key: 'createdDate',
      title: '创建时间',
      width: 160,
      render: (row) => (
        <Text fontSize={12} color="$gray11">
          {display(row.createdDate)}
        </Text>
      ),
    },
    {
      key: 'banks',
      title: '银行账户',
      width: 230,
      render: (row) => <Banks banks={row.organizationAccountDOList} />,
    },
  ]

  return (
    <YStack gap={20} width="100%">
      <PageBreadcrumb pageTitle="结算组织" />

      <YStack gap={4}>
        <Text fontSize={24} fontWeight="700" color="$color" letterSpacing={-0.4}>
          结算组织
        </Text>
        <Text fontSize={13} color="$gray10">
          共 {total} 个组织 · 数据来自 aofeine 系统服务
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
            <AppInput value={name} onChangeText={setName} placeholder="组织名称" />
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
            暂无结算组织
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
