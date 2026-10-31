import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { Alert, Platform, Pressable, ScrollView, useWindowDimensions } from 'react-native'
import { useRouter } from 'expo-router'
import { Text, XStack, YStack } from 'tamagui'

import { PageBreadcrumb } from '@/components/PageBreadcrumb'
import { AppInput } from '@/components/form/Input'
import { AppButton } from '@/components/ui/Button'
import {
  deleteDevice,
  getDevicePage,
  getDeviceTypes,
  type DeviceRow,
  type DeviceType,
} from '@/lib/api/device'

const PAGE_SIZE = 10

const FALLBACK_TYPES: DeviceType[] = [
  { name: 'Inverter', title: '逆变器' },
  { name: 'GaugeTable', title: '计量表' },
  { name: 'MeteorologicalStation', title: '气象站' },
  { name: 'MunicipalElectricityMonitoring', title: '市电监测' },
  { name: 'Camera', title: '摄像头' },
  { name: 'DryBrushRobot', title: '干刷机器人' },
]

const STATE_OPTIONS = [
  { label: '全部状态', value: '' },
  { label: '正常', value: 'Normal' },
  { label: '离线', value: 'Offline' },
  { label: '告警', value: 'Alarm' },
]

const STATE_LABELS: Record<string, string> = {
  Alarm: '告警',
  Normal: '正常',
  Offline: '离线',
}

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : '请求失败，请稍后重试'
}

function display(value: unknown, fallback = '-') {
  if (value === null || value === undefined || value === '') return fallback
  return String(value)
}

function formatDate(value?: string) {
  return value ? String(value).slice(0, 10) : '-'
}

async function confirmDelete(name: string) {
  const message = `确定删除设备「${name}」？该操作不可撤销。`
  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    return window.confirm(message)
  }
  return new Promise<boolean>((resolve) => {
    Alert.alert('删除设备', message, [
      { text: '取消', style: 'cancel', onPress: () => resolve(false) },
      { text: '确定', style: 'destructive', onPress: () => resolve(true) },
    ])
  })
}

function StateTag({ state }: { state: string }) {
  const color =
    state === 'Normal' ? '$green10' : state === 'Alarm' ? '$orange10' : '$gray10'
  const bg = state === 'Normal' ? '$green3' : state === 'Alarm' ? '$orange3' : '$gray3'
  return (
    <YStack px={8} py={2} rounded={999} bg={bg as any} self="flex-start">
      <Text fontSize={11} color={color as any}>
        {STATE_LABELS[state] ?? display(state)}
      </Text>
    </YStack>
  )
}

function Cell({
  children,
  width,
  header,
}: {
  children: ReactNode
  header?: boolean
  width: number
}) {
  return (
    <XStack width={width} px={8} py={8} items="center">
      <Text
        fontSize={header ? 12 : 12}
        fontWeight={header ? '600' : '400'}
        color={header ? '$gray10' : '$color'}
        numberOfLines={2}
      >
        {children}
      </Text>
    </XStack>
  )
}

export default function DeviceListPage() {
  const router = useRouter()
  const { width } = useWindowDimensions()
  const wide = width >= 1100
  const [types, setTypes] = useState<DeviceType[]>(FALLBACK_TYPES)
  const [activeType, setActiveType] = useState('Inverter')
  const [rows, setRows] = useState<DeviceRow[]>([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<null | string>(null)
  const [notice, setNotice] = useState<null | string>(null)
  const [sn, setSn] = useState('')
  const [name, setName] = useState('')
  const [station, setStation] = useState('')
  const [state, setState] = useState('')

  const activeTitle = useMemo(
    () => types.find((item) => item.name === activeType)?.title ?? activeType,
    [activeType, types]
  )

  const load = useCallback(
    async (
      nextPage: number,
      title: string,
      overrides?: { name?: string; sn?: string; state?: string; station?: string }
    ) => {
      const nextSn = overrides?.sn ?? sn
      const nextName = overrides?.name ?? name
      const nextStation = overrides?.station ?? station
      const nextState = overrides?.state ?? state
      setLoading(true)
      setError(null)
      try {
        const body = await getDevicePage({
          alarmstate: nextState || undefined,
          current: nextPage,
          name: nextName.trim() || undefined,
          pageSize: PAGE_SIZE,
          powerStationName: nextStation.trim() || undefined,
          sn: nextSn.trim() || undefined,
          title,
        })
        setRows(body.data ?? [])
        setTotal(body.total ?? 0)
        setPage(nextPage)
      } catch (err) {
        setError(errorMessage(err))
      } finally {
        setLoading(false)
      }
    },
    [name, sn, state, station]
  )

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      try {
        const list = await getDeviceTypes()
        if (!cancelled && list?.length) setTypes(list)
      } catch {
        // keep fallback type tabs
      }
    })()
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    void load(1, activeTitle)
    // Only reload on type change; filters apply via the query button.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeType, activeTitle])

  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE))

  const reset = () => {
    setSn('')
    setName('')
    setStation('')
    setState('')
    void load(1, activeTitle, { name: '', sn: '', state: '', station: '' })
  }

  const handleDelete = async (row: DeviceRow) => {
    if (!(await confirmDelete(row.name))) return
    setNotice(null)
    try {
      const result = await deleteDevice(row.id)
      if (result.code !== 200) {
        setError(result.msg || '删除失败')
        return
      }
      setNotice(`已删除：${row.name}`)
      if (rows.length === 1 && page > 1) await load(page - 1, activeTitle)
      else await load(page, activeTitle)
    } catch (err) {
      setError(errorMessage(err))
    }
  }

  const table = (
    <ScrollView horizontal showsHorizontalScrollIndicator>
      <YStack minW={1180}>
        <XStack bg="$gray2" borderBottomWidth={1} borderColor="$borderColor">
          <Cell header width={150}>
            {activeType === 'Inverter' ? 'ID' : '设备 SN'}
          </Cell>
          {activeType === 'Inverter' ? (
            <Cell header width={140}>
              设备 SN
            </Cell>
          ) : null}
          <Cell header width={140}>
            名称
          </Cell>
          <Cell header width={240}>
            所属电站
          </Cell>
          <Cell header width={140}>
            型号
          </Cell>
          <Cell header width={80}>
            状态
          </Cell>
          <Cell header width={90}>
            使用状态
          </Cell>
          <Cell header width={110}>
            创建日期
          </Cell>
          <Cell header width={160}>
            离线时间
          </Cell>
          <Cell header width={160}>
            操作
          </Cell>
        </XStack>
        {rows.map((row) => (
          <XStack
            key={row.id}
            borderBottomWidth={1}
            borderColor="$borderColor"
            items="center"
          >
            <Cell width={150}>{row.sn}</Cell>
            {activeType === 'Inverter' ? <Cell width={140}>{display(row.esnCode)}</Cell> : null}
            <Cell width={140}>{display(row.name)}</Cell>
            <Cell width={240}>{display(row.powerStationName)}</Cell>
            <Cell width={140}>{display(row.modelname)}</Cell>
            <XStack width={80} px={8} py={8}>
              <StateTag state={row.alarmstate} />
            </XStack>
            <Cell width={90}>{display(row.usagestatus)}</Cell>
            <Cell width={110}>{formatDate(row.createddate)}</Cell>
            <Cell width={160}>
              {row.alarmstate === 'Offline' ? display(row.offlinetime) : '-'}
            </Cell>
            <XStack width={160} px={8} py={8} gap={10}>
              <Pressable
                onPress={() =>
                  router.push({
                    pathname: '/oam/device-detail',
                    params: { id: row.id },
                  } as any)
                }
              >
                <Text fontSize={12} color="$blue10">
                  详情
                </Text>
              </Pressable>
              <Pressable
                onPress={() =>
                  router.push({
                    pathname: '/oam/device-edit',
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
          </XStack>
        ))}
      </YStack>
    </ScrollView>
  )

  return (
    <YStack gap={20} width="100%">
      <PageBreadcrumb pageTitle="设备列表" />

      <XStack justify="space-between" items="flex-end" gap={12} flexWrap="wrap">
        <YStack gap={4}>
          <Text fontSize={24} fontWeight="700" color="$color" letterSpacing={-0.4}>
            设备列表
          </Text>
          <Text fontSize={13} color="$gray10">
            {activeTitle} · 共 {total} 台 · 数据来自 aofeine 运维平台
          </Text>
        </YStack>
      </XStack>

      <YStack
        rounded={14}
        borderWidth={1}
        borderColor="$borderColor"
        bg="$backgroundStrong"
        overflow="hidden"
      >
        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
          <XStack gap={4} p={8}>
            {types.map((item) => {
              const active = item.name === activeType
              return (
                <Pressable
                  key={item.name}
                  onPress={() => {
                    setActiveType(item.name)
                    setPage(1)
                  }}
                >
                  <YStack
                    px={14}
                    py={8}
                    rounded={8}
                    bg={active ? '$blue3' : 'transparent'}
                  >
                    <Text fontSize={13} fontWeight={active ? '600' : '400'} color="$color">
                      {item.title}
                    </Text>
                  </YStack>
                </Pressable>
              )
            })}
          </XStack>
        </ScrollView>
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
          <YStack flex={1} minW={150}>
            <AppInput value={sn} onChangeText={setSn} placeholder="设备 SN / ID" />
          </YStack>
          <YStack flex={1} minW={150}>
            <AppInput value={name} onChangeText={setName} placeholder="设备名称" />
          </YStack>
          <YStack flex={1} minW={180}>
            <AppInput
              value={station}
              onChangeText={setStation}
              placeholder="所属电站名称"
            />
          </YStack>
          <XStack gap={6} flexWrap="wrap">
            {STATE_OPTIONS.map((option) => {
              const active = state === option.value
              return (
                <Pressable
                  key={option.value || 'all'}
                  onPress={() => setState(option.value)}
                >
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
          <AppButton size="sm" onPress={() => void load(1, activeTitle)}>
            查询
          </AppButton>
          <AppButton size="sm" variant="outline" onPress={reset}>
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
            {activeTitle}暂无设备
          </Text>
        </YStack>
      ) : wide ? (
        <YStack
          rounded={14}
          borderWidth={1}
          borderColor="$borderColor"
          bg="$backgroundStrong"
          overflow="hidden"
        >
          {table}
        </YStack>
      ) : (
        <YStack gap={12}>
          {rows.map((row) => (
            <YStack
              key={row.id}
              rounded={14}
              borderWidth={1}
              borderColor="$borderColor"
              bg="$backgroundStrong"
              p={14}
              gap={8}
            >
              <XStack justify="space-between" items="center" gap={8}>
                <Text flex={1} minW={0} fontSize={14} fontWeight="600" color="$color">
                  {display(row.name)}
                </Text>
                <StateTag state={row.alarmstate} />
              </XStack>
              <Text fontSize={12} color="$gray10" numberOfLines={2}>
                {display(row.powerStationName)}
              </Text>
              <XStack flexWrap="wrap" gap={10}>
                <Text fontSize={12} color="$gray10">
                  SN：{display(row.sn)}
                </Text>
                <Text fontSize={12} color="$gray10">
                  型号：{display(row.modelname)}
                </Text>
                <Text fontSize={12} color="$gray10">
                  创建：{formatDate(row.createddate)}
                </Text>
              </XStack>
              <XStack justify="flex-end" gap={8}>
                <AppButton
                  size="sm"
                  variant="outline"
                  onPress={() =>
                    router.push({
                      pathname: '/oam/device-detail',
                      params: { id: row.id },
                    } as any)
                  }
                >
                  详情
                </AppButton>
                <AppButton
                  size="sm"
                  variant="outline"
                  onPress={() =>
                    router.push({
                      pathname: '/oam/device-edit',
                      params: { id: row.id },
                    } as any)
                  }
                >
                  编辑
                </AppButton>
                <AppButton size="sm" variant="outline" onPress={() => void handleDelete(row)}>
                  删除
                </AppButton>
              </XStack>
            </YStack>
          ))}
        </YStack>
      )}

      <XStack justify="space-between" items="center" gap={12} flexWrap="wrap">
        <Text fontSize={12} color="$gray10">
          第 {page} / {pages} 页 · 每页 {PAGE_SIZE} 条
        </Text>
        <XStack gap={8}>
          <AppButton
            size="sm"
            variant="outline"
            disabled={loading || page <= 1}
            onPress={() => void load(page - 1, activeTitle)}
          >
            上一页
          </AppButton>
          <AppButton
            size="sm"
            variant="outline"
            disabled={loading || page >= pages}
            onPress={() => void load(page + 1, activeTitle)}
          >
            下一页
          </AppButton>
        </XStack>
      </XStack>
    </YStack>
  )
}
