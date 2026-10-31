import { useCallback, useEffect, useMemo, useState } from 'react'
import { useRouter } from 'expo-router'
import { Alert, Platform, Pressable, ScrollView } from 'react-native'
import { Text, XStack, YStack } from 'tamagui'

import { DataTable, type DataTableColumn } from '@/components/DataTable'
import { PageBreadcrumb } from '@/components/PageBreadcrumb'
import { TablePager } from '@/components/TablePager'
import { AppInput } from '@/components/form/Input'
import { AppButton } from '@/components/ui/Button'
import {
  deleteAccount,
  getAccountPage,
  getAccountRoles,
  resetAccountPassword,
  type AccountRole,
  type AccountRow,
} from '@/lib/api/account'

const PAGE_SIZE = 10

const STATE_OPTIONS = [
  { label: '全部状态', value: '' },
  { label: '正常', value: 'enable' },
  { label: '停用', value: 'disable' },
]

type AccountQuery = {
  fullName: string
  page: number
  phone: string
  roleId: string
  state: string
}

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : '请求失败，请稍后重试'
}

function display(value: unknown, fallback = '-') {
  if (value === null || value === undefined || value === '') return fallback
  return String(value)
}

function stateKind(state?: string) {
  if (state === 'enable' || state === '0') return 'enable'
  if (state === 'disable' || state === '1') return 'disable'
  return 'unknown'
}

function stateLabel(state?: string) {
  const kind = stateKind(state)
  if (kind === 'enable') return '正常'
  if (kind === 'disable') return '停用'
  return '未知'
}

function StateTag({ state }: { state?: string }) {
  const kind = stateKind(state)
  const bg = kind === 'enable' ? '$green2' : kind === 'disable' ? '$red2' : '$gray2'
  const color =
    kind === 'enable' ? '$green10' : kind === 'disable' ? '$red10' : '$gray10'
  return (
    <YStack px={8} py={2} rounded={999} bg={bg as any} self="flex-start">
      <Text fontSize={11} color={color as any}>
        {stateLabel(state)}
      </Text>
    </YStack>
  )
}

async function confirmAction(title: string, message: string, confirmText: string) {
  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    return window.confirm(message)
  }
  return new Promise<boolean>((resolve) => {
    Alert.alert(title, message, [
      { text: '取消', style: 'cancel', onPress: () => resolve(false) },
      { text: confirmText, style: 'destructive', onPress: () => resolve(true) },
    ])
  })
}

function succeeded(code: number) {
  return code === 0 || code === 200
}

export default function AccountListPage() {
  const router = useRouter()
  const [roles, setRoles] = useState<AccountRole[]>([])
  const [roleId, setRoleId] = useState('')
  const [rows, setRows] = useState<AccountRow[]>([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [fullName, setFullName] = useState('')
  const [phone, setPhone] = useState('')
  const [state, setState] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<null | string>(null)
  const [notice, setNotice] = useState<null | string>(null)

  const activeRole = useMemo(
    () => roles.find((role) => role.id === roleId),
    [roleId, roles]
  )

  const load = useCallback(async (query: AccountQuery) => {
    if (!query.roleId) {
      setRows([])
      setTotal(0)
      setLoading(false)
      return
    }
    setLoading(true)
    setError(null)
    try {
      const body = await getAccountPage({
        current: query.page,
        name: query.fullName.trim() || undefined,
        pageSize: PAGE_SIZE,
        phone: query.phone.trim() || undefined,
        roleId: query.roleId,
        state: query.state || undefined,
      })
      setRows(body.data ?? [])
      setTotal(body.total ?? 0)
      setPage(query.page)
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setLoading(false)
    }
  }, [])

  const bootstrap = useCallback(async () => {
    setLoading(true)
    setError(null)
    setNotice(null)
    try {
      const list = await getAccountRoles()
      const nextRoles = list ?? []
      setRoles(nextRoles)
      const firstRoleId = nextRoles[0]?.id ?? ''
      setRoleId(firstRoleId)
      if (!firstRoleId) {
        setRows([])
        setTotal(0)
        setLoading(false)
        return
      }
      await load({
        fullName: '',
        page: 1,
        phone: '',
        roleId: firstRoleId,
        state: '',
      })
    } catch (err) {
      setError(errorMessage(err))
      setLoading(false)
    }
  }, [load])

  useEffect(() => {
    void bootstrap()
  }, [bootstrap])

  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE))

  const search = () => {
    setPage(1)
    void load({ fullName, page: 1, phone, roleId, state })
  }

  const reset = () => {
    setFullName('')
    setPhone('')
    setState('')
    setPage(1)
    void load({ fullName: '', page: 1, phone: '', roleId, state: '' })
  }

  const selectRole = (nextRoleId: string) => {
    if (nextRoleId === roleId) return
    setRoleId(nextRoleId)
    setPage(1)
    void load({ fullName, page: 1, phone, roleId: nextRoleId, state })
  }

  const retry = () => {
    if (roles.length === 0) void bootstrap()
    else void load({ fullName, page, phone, roleId, state })
  }

  const handleResetPassword = async (row: AccountRow) => {
    const label = row.fullName || row.username || '该账号'
    const confirmed = await confirmAction(
      '重置密码',
      `确定要重置「${label}」的登录密码吗？`,
      '重置'
    )
    if (!confirmed) return
    setError(null)
    setNotice(null)
    try {
      const result = await resetAccountPassword(row.id)
      if (!succeeded(result.code)) {
        setError(result.msg || '密码重置失败')
        return
      }
      setNotice(`已重置「${label}」的登录密码`)
    } catch (err) {
      setError(errorMessage(err))
    }
  }

  const handleDelete = async (row: AccountRow) => {
    const label = row.fullName || row.username || '该账号'
    const confirmed = await confirmAction(
      '删除账号',
      `确定要删除账号「${label}」吗？删除后不可恢复。`,
      '删除'
    )
    if (!confirmed) return
    setError(null)
    setNotice(null)
    try {
      const result = await deleteAccount(row.id)
      if (!succeeded(result.code)) {
        setError(result.msg || '删除失败')
        return
      }
      setNotice(`已删除账号：${label}`)
      const nextPage = rows.length === 1 && page > 1 ? page - 1 : page
      await load({ fullName, page: nextPage, phone, roleId, state })
    } catch (err) {
      setError(errorMessage(err))
    }
  }

  const columns: DataTableColumn<AccountRow>[] = [
    {
      key: 'tenantName',
      title: '能源公司',
      width: 260,
      render: (row) => (
        <Text fontSize={12} color="$color" numberOfLines={2}>
          {display(row.tenantName)}
        </Text>
      ),
    },
    {
      key: 'fullName',
      title: '用户名称',
      width: 170,
      render: (row) => (
        <Text fontSize={12} color="$color" numberOfLines={2}>
          {display(row.fullName)}
        </Text>
      ),
    },
    {
      key: 'username',
      title: '登陆账号',
      width: 170,
      render: (row) => (
        <Text fontSize={12} color="$gray11" numberOfLines={2}>
          {display(row.username)}
        </Text>
      ),
    },
    {
      key: 'phone',
      title: '手机号码',
      width: 160,
      render: (row) => (
        <Text fontSize={12} color="$gray11">
          {display(row.phone)}
        </Text>
      ),
    },
    {
      key: 'roleName',
      title: '所属角色',
      width: 150,
      render: (row) => (
        <Text fontSize={12} color="$color" numberOfLines={2}>
          {display(row.roleName)}
        </Text>
      ),
    },
    {
      key: 'state',
      title: '状态',
      width: 90,
      render: (row) => <StateTag state={row.state} />,
    },
    {
      key: 'validityPeriod',
      title: '账号有效期',
      width: 140,
      render: (row) => (
        <Text fontSize={12} color="$gray11" numberOfLines={2}>
          {display(row.validityPeriod)}
        </Text>
      ),
    },
    {
      key: 'operation',
      title: '操作',
      width: 210,
      render: (row) => (
        <XStack gap={12} flexWrap="wrap">
          <Pressable
            onPress={() =>
              router.push({
                pathname: '/oam/system/account-edit',
                params: { id: row.id },
              } as any)
            }
          >
            <Text fontSize={12} color="$blue10">
              编辑
            </Text>
          </Pressable>
          <Pressable onPress={() => void handleResetPassword(row)}>
            <Text fontSize={12} color="$blue10">
              重置密码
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

  const emptyText =
    roles.length === 0
      ? '暂无可选角色，无法加载账号列表'
      : fullName.trim() || phone.trim() || state
        ? '没有符合筛选条件的账号'
        : `「${activeRole?.name ?? '当前角色'}」下暂无账号`

  return (
    <YStack gap={20} width="100%">
      <PageBreadcrumb pageTitle="账号管理" />

      <YStack gap={4}>
        <Text fontSize={24} fontWeight="700" color="$color" letterSpacing={-0.4}>
          账号管理
        </Text>
        <Text fontSize={13} color="$gray10">
          共 {total} 个账号
          {activeRole ? ` · ${activeRole.name}` : ''} · 数据来自 aofeine 系统服务
        </Text>
      </YStack>

      {roles.length > 0 ? (
        <YStack
          rounded={14}
          borderWidth={1}
          borderColor="$borderColor"
          bg="$backgroundStrong"
          overflow="hidden"
        >
          <ScrollView horizontal showsHorizontalScrollIndicator={false}>
            <XStack gap={4} p={8}>
              {roles.map((role) => {
                const active = role.id === roleId
                return (
                  <Pressable key={role.id} onPress={() => selectRole(role.id)}>
                    <YStack px={14} py={8} rounded={8} bg={active ? '$blue3' : 'transparent'}>
                      <Text
                        fontSize={13}
                        fontWeight={active ? '600' : '400'}
                        color="$color"
                        numberOfLines={1}
                      >
                        {role.name}
                      </Text>
                    </YStack>
                  </Pressable>
                )
              })}
            </XStack>
          </ScrollView>
        </YStack>
      ) : null}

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
            <AppInput
              value={fullName}
              onChangeText={setFullName}
              placeholder="用户名称"
            />
          </YStack>
          <YStack flex={1} minW={160}>
            <AppInput
              value={phone}
              onChangeText={setPhone}
              placeholder="手机号码"
              keyboardType="phone-pad"
            />
          </YStack>
          <XStack gap={6} flexWrap="wrap">
            {STATE_OPTIONS.map((option) => {
              const active = state === option.value
              return (
                <Pressable key={option.value || 'all'} onPress={() => setState(option.value)}>
                  <YStack
                    px={10}
                    py={9}
                    rounded={8}
                    borderWidth={1}
                    borderColor={(active ? '$blue9' : '$borderColor') as any}
                    bg={(active ? '$blue3' : '$background') as any}
                  >
                    <Text fontSize={12} color="$color">
                      {option.label}
                    </Text>
                  </YStack>
                </Pressable>
              )
            })}
          </XStack>
          <AppButton size="sm" onPress={search}>
            查询
          </AppButton>
          <AppButton size="sm" variant="outline" onPress={reset}>
            重置
          </AppButton>
        </XStack>
      </YStack>

      {error ? (
        <XStack
          rounded={10}
          borderWidth={1}
          borderColor="$red7"
          bg="$red2"
          px={14}
          py={10}
          gap={12}
          items="center"
          flexWrap="wrap"
        >
          <Text flex={1} minW={0} fontSize={13} color="$red10">
            {error}
          </Text>
          <AppButton size="sm" variant="outline" disabled={loading} onPress={retry}>
            重试
          </AppButton>
        </XStack>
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
            {emptyText}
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
        onNext={() => void load({ fullName, page: page + 1, phone, roleId, state })}
        onPrev={() => void load({ fullName, page: page - 1, phone, roleId, state })}
        page={page}
        pageSize={PAGE_SIZE}
        pages={pages}
        total={total}
      />
    </YStack>
  )
}
