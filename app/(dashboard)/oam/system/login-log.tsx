import { useCallback, useEffect, useState } from 'react'
import { Text, XStack, YStack } from 'tamagui'

import { DataTable, type DataTableColumn } from '@/components/DataTable'
import { PageBreadcrumb } from '@/components/PageBreadcrumb'
import { TablePager } from '@/components/TablePager'
import { AppInput } from '@/components/form/Input'
import { AppButton } from '@/components/ui/Button'
import { getLoginLogPage, type LoginLogRow } from '@/lib/api/system'

const PAGE_SIZE = 10

const LOGIN_TYPES = [
  { label: '全部类型', value: '' },
  { label: '系统', value: 'sys' },
  { label: '微信', value: 'wx' },
  { label: 'App', value: 'app' },
]

function display(value: unknown, fallback = '-') {
  if (value === null || value === undefined || value === '') return fallback
  return String(value)
}

function StateTag({ state }: { state: string }) {
  const failed = state === '1'
  return (
    <YStack
      px={8}
      py={2}
      rounded={999}
      bg={(failed ? '$red2' : '$green2') as any}
      self="flex-start"
    >
      <Text fontSize={11} color={(failed ? '$red10' : '$green10') as any}>
        {failed ? '失败' : '成功'}
      </Text>
    </YStack>
  )
}

export default function LoginLogPage() {
  const [rows, setRows] = useState<LoginLogRow[]>([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [username, setUsername] = useState('')
  const [fullName, setFullName] = useState('')
  const [loginType, setLoginType] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<null | string>(null)

  const load = useCallback(
    async (
      nextPage: number,
      nextUsername: string,
      nextFullName: string,
      nextType: string
    ) => {
      setLoading(true)
      setError(null)
      try {
        const body = await getLoginLogPage({
          current: nextPage,
          fullName: nextFullName.trim() || undefined,
          loginType: nextType || undefined,
          loginUsername: nextUsername.trim() || undefined,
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
    void load(1, '', '', '')
  }, [load])

  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE))

  const columns: DataTableColumn<LoginLogRow>[] = [
    {
      key: 'fullName',
      title: '姓名',
      width: 110,
      render: (row) => (
        <Text fontSize={12} color="$color" numberOfLines={2}>
          {display(row.fullName)}
        </Text>
      ),
    },
    {
      key: 'loginUsername',
      title: '登录账号',
      width: 140,
      render: (row) => (
        <Text fontSize={12} color="$color" numberOfLines={2}>
          {display(row.loginUsername)}
        </Text>
      ),
    },
    {
      key: 'state',
      title: '状态',
      width: 80,
      render: (row) => <StateTag state={row.state} />,
    },
    {
      key: 'errorMsg',
      title: '错误信息',
      width: 220,
      render: (row) => (
        <Text fontSize={12} color="$gray11" numberOfLines={2}>
          {display(row.errorMsg)}
        </Text>
      ),
    },
    {
      key: 'loginIp',
      title: '登录 IP',
      width: 140,
      render: (row) => (
        <Text fontSize={12} color="$gray11">
          {display(row.loginIp)}
        </Text>
      ),
    },
    {
      key: 'loginType',
      title: '登录方式',
      width: 100,
      render: (row) => (
        <Text fontSize={12} color="$color">
          {row.loginType === 'sys' ? '系统' : row.loginType === 'wx' ? '微信' : row.loginType}
        </Text>
      ),
    },
    {
      key: 'loginTime',
      title: '登录时间',
      width: 170,
      render: (row) => (
        <Text fontSize={12} color="$gray11">
          {display(row.loginTime)}
        </Text>
      ),
    },
    {
      key: 'tenantName',
      title: '租户',
      width: 200,
      render: (row) => (
        <Text fontSize={12} color="$gray11" numberOfLines={2}>
          {display(row.tenantName)}
        </Text>
      ),
    },
  ]

  return (
    <YStack gap={20} width="100%">
      <PageBreadcrumb pageTitle="登录日志" />

      <YStack gap={4}>
        <Text fontSize={24} fontWeight="700" color="$color" letterSpacing={-0.4}>
          登录日志
        </Text>
        <Text fontSize={13} color="$gray10">
          共 {total} 条 · 数据来自 aofeine 系统服务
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
          <YStack flex={1} minW={160}>
            <AppInput value={username} onChangeText={setUsername} placeholder="登录账号" />
          </YStack>
          <YStack flex={1} minW={160}>
            <AppInput value={fullName} onChangeText={setFullName} placeholder="姓名" />
          </YStack>
          <XStack gap={6} flexWrap="wrap">
            {LOGIN_TYPES.map((item) => {
              const active = loginType === item.value
              return (
                <AppButton
                  key={item.value || 'all'}
                  size="sm"
                  variant={active ? 'primary' : 'outline'}
                  onPress={() => setLoginType(item.value)}
                >
                  {item.label}
                </AppButton>
              )
            })}
          </XStack>
          <AppButton size="sm" onPress={() => void load(1, username, fullName, loginType)}>
            查询
          </AppButton>
          <AppButton
            size="sm"
            variant="outline"
            onPress={() => {
              setUsername('')
              setFullName('')
              setLoginType('')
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
            暂无登录日志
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
        onNext={() => void load(page + 1, username, fullName, loginType)}
        onPrev={() => void load(page - 1, username, fullName, loginType)}
        page={page}
        pageSize={PAGE_SIZE}
        pages={pages}
        total={total}
      />
    </YStack>
  )
}
