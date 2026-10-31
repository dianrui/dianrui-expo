import { useCallback, useEffect, useState } from 'react'
import { useRouter } from 'expo-router'
import { Pressable, ScrollView } from 'react-native'
import { Text, XStack, YStack } from 'tamagui'

import { PageBreadcrumb } from '@/components/PageBreadcrumb'
import { AppInput } from '@/components/form/Input'
import { AppButton } from '@/components/ui/Button'
import {
  getStringDetailList,
  getStringDevicePage,
  type StringDetailItem,
  type StringDeviceRow,
} from '@/lib/api/string'

const PAGE_SIZE = 10

function display(value: unknown, fallback = '-') {
  if (value === null || value === undefined || value === '') return fallback
  return String(value)
}

function number(value: unknown, digits = 2) {
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed.toFixed(digits) : '-'
}

function StringTable({
  onOpen,
  rows,
}: {
  onOpen: (id: string) => void
  rows: StringDetailItem[]
}) {
  const columns = [
    { key: 'pvIndex', title: '组串号', width: 80 },
    { key: 'moduleQuantity', title: '组件数量', width: 90 },
    { key: 'maxModulePower', title: '组件功率(W)', width: 105 },
    { key: 'stringCapacity', title: '组串容量(Wp)', width: 115 },
    { key: 'moduleOpenCircuitVoltage', title: '开路电压(V)', width: 105 },
    { key: 'moduleShortCircuitCurrent', title: '短路电流(A)', width: 105 },
    { key: 'optimalModuleOperatingVoltage', title: '工作电压(V)', width: 105 },
    { key: 'optimalModuleOperatingCurrent', title: '工作电流(A)', width: 105 },
  ]

  return (
    <ScrollView horizontal showsHorizontalScrollIndicator>
      <YStack minW={810} rounded={10} overflow="hidden" borderWidth={1} borderColor="$borderColor">
        <XStack bg="$gray2">
          {columns.map((column) => (
            <XStack key={column.key} width={column.width} px={8} py={7}>
              <Text fontSize={11} fontWeight="600" color="$gray10">
                {column.title}
              </Text>
            </XStack>
          ))}
        </XStack>
        {rows.map((row) => (
          <XStack key={row.id} borderTopWidth={1} borderColor="$borderColor">
            {columns.map((column) => (
              <XStack key={column.key} width={column.width} px={8} py={7}>
                {column.key === 'pvIndex' ? (
                  <Pressable onPress={() => onOpen(row.id)}>
                    <Text fontSize={11} color="$blue10">
                      {display(row.pvIndex)}
                    </Text>
                  </Pressable>
                ) : (
                  <Text fontSize={11} color="$gray11">
                    {number((row as Record<string, unknown>)[column.key])}
                  </Text>
                )}
              </XStack>
            ))}
          </XStack>
        ))}
        {rows.length === 0 ? (
          <Text fontSize={12} color="$gray10" p={12}>
            暂无组串明细
          </Text>
        ) : null}
      </YStack>
    </ScrollView>
  )
}

export default function StringInfoPage() {
  const router = useRouter()
  const [rows, setRows] = useState<StringDeviceRow[]>([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [sn, setSn] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<null | string>(null)
  const [expandedSn, setExpandedSn] = useState<null | string>(null)
  const [strings, setStrings] = useState<Record<string, StringDetailItem[]>>({})
  const [stringLoading, setStringLoading] = useState<null | string>(null)

  const load = useCallback(async (nextPage: number, nextSn: string) => {
    setLoading(true)
    setError(null)
    try {
      const body = await getStringDevicePage({
        current: nextPage,
        pageSize: PAGE_SIZE,
        sn: nextSn.trim() || undefined,
      })
      setRows(body.data ?? [])
      setTotal(body.total ?? 0)
      setPage(nextPage)
      setExpandedSn(null)
    } catch (err) {
      setError(err instanceof Error ? err.message : '加载失败')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load(1, '')
  }, [load])

  const toggle = async (row: StringDeviceRow) => {
    if (expandedSn === row.sn) {
      setExpandedSn(null)
      return
    }
    setExpandedSn(row.sn)
    if (strings[row.sn]) return
    setStringLoading(row.sn)
    try {
      const list = await getStringDetailList(row.sn)
      setStrings((prev) => ({ ...prev, [row.sn]: list ?? [] }))
    } catch (err) {
      setError(err instanceof Error ? err.message : '组串明细加载失败')
    } finally {
      setStringLoading(null)
    }
  }

  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE))

  return (
    <YStack gap={20} width="100%">
      <PageBreadcrumb pageTitle="组串信息"  hideTitle />

      <YStack gap={4}>
        <Text fontSize={24} fontWeight="700" color="$color" letterSpacing={-0.4}>
          组串信息
        </Text>
        <Text fontSize={13} color="$gray10">
          共 {total} 台设备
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
            <AppInput value={sn} onChangeText={setSn} placeholder="设备 SN / 逆变器编号" />
          </YStack>
          <AppButton size="sm" onPress={() => void load(1, sn)}>
            查询
          </AppButton>
          <AppButton
            size="sm"
            variant="outline"
            onPress={() => {
              setSn('')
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
            没有匹配的设备
          </Text>
        </YStack>
      ) : (
        <YStack gap={10}>
          {rows.map((row) => {
            const open = expandedSn === row.sn
            return (
              <YStack
                key={`${row.uuid}-${row.sn}`}
                rounded={14}
                borderWidth={1}
                borderColor="$borderColor"
                bg="$backgroundStrong"
                overflow="hidden"
              >
                <Pressable onPress={() => void toggle(row)}>
                  <XStack p={16} gap={12} items="center" flexWrap="wrap">
                    <YStack flex={1} minW={220} gap={3}>
                      <Text fontSize={14} fontWeight="600" color="$color" numberOfLines={1}>
                        {display(row.deviceName)}
                      </Text>
                      <Text fontSize={12} color="$gray10" numberOfLines={1}>
                        SN {row.sn} · {display(row.siteName)}
                      </Text>
                    </YStack>
                    <Text fontSize={12} color="$blue10">
                      {open ? '收起组串' : '查看组串'}
                    </Text>
                  </XStack>
                </Pressable>
                {open ? (
                  <YStack px={16} pb={16} gap={8}>
                    {stringLoading === row.sn ? (
                      <Text fontSize={12} color="$gray10">
                        组串明细加载中…
                      </Text>
                    ) : (
                      <StringTable
                        onOpen={(id) =>
                          router.push({
                            pathname: '/oam/string-detail',
                            params: { id },
                          } as any)
                        }
                        rows={strings[row.sn] ?? []}
                      />
                    )}
                  </YStack>
                ) : null}
              </YStack>
            )
          })}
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
            onPress={() => void load(page - 1, sn)}
          >
            上一页
          </AppButton>
          <AppButton
            size="sm"
            variant="outline"
            disabled={loading || page >= pages}
            onPress={() => void load(page + 1, sn)}
          >
            下一页
          </AppButton>
        </XStack>
      </XStack>
    </YStack>
  )
}
