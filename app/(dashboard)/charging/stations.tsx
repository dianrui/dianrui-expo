import { useCallback, useEffect, useState } from 'react'
import { Text, XStack, YStack } from 'tamagui'

import { PageBreadcrumb } from '@/components/PageBreadcrumb'
import { AppInput } from '@/components/form/Input'
import { AppButton } from '@/components/ui/Button'
import { useAuth } from '@/context/AuthContext'
import { getStationPage, type StationRow } from '@/lib/api/station'

const PAGE_SIZE = 9

function display(value: unknown, fallback = '-') {
  if (value === null || value === undefined || value === '') return fallback
  return String(value)
}

function Field({ label, value }: { label: string; value: string }) {
  return (
    <YStack gap={2} minW={130} flex={1}>
      <Text fontSize={12} color="$gray10">
        {label}
      </Text>
      <Text fontSize={13} color="$color" numberOfLines={2}>
        {value}
      </Text>
    </YStack>
  )
}

export default function ChargingStationListPage() {
  const { platform } = useAuth()
  const [rows, setRows] = useState<StationRow[]>([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [keyword, setKeyword] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<null | string>(null)

  const load = useCallback(
    async (nextPage: number, name: string) => {
      if (platform !== 'charging') {
        setLoading(false)
        setError('当前为运维平台登录态，请退出后选择“光伏营账平台”登录。')
        return
      }
      setLoading(true)
      setError(null)
      try {
        const body = await getStationPage({
          current: nextPage,
          name: name.trim() || undefined,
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
    void load(1, '')
  }, [load])

  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE))

  return (
    <YStack gap={20} width="100%">
      <PageBreadcrumb pageTitle="营账 · 电站列表" />

      <YStack gap={4}>
        <Text fontSize={24} fontWeight="700" color="$color" letterSpacing={-0.4}>
          营账电站列表
        </Text>
        <Text fontSize={13} color="$gray10">
          共 {total} 个电站 · 数据来自 aofeine 营账平台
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
            <AppInput value={keyword} onChangeText={setKeyword} placeholder="电站名称" />
          </YStack>
          <AppButton size="sm" onPress={() => void load(1, keyword)}>
            查询
          </AppButton>
          <AppButton
            size="sm"
            variant="outline"
            onPress={() => {
              setKeyword('')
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
            没有匹配的电站
          </Text>
        </YStack>
      ) : (
        <XStack flexWrap="wrap" gap={14} width="100%">
          {rows.map((row) => (
            <YStack
              key={row.id}
              flex={1}
              minW={280}
              maxW={420}
              rounded={14}
              borderWidth={1}
              borderColor="$borderColor"
              bg="$backgroundStrong"
              p={16}
              gap={12}
            >
              <YStack gap={3}>
                <Text fontSize={15} fontWeight="600" color="$color" numberOfLines={2}>
                  {row.name}
                </Text>
                <Text fontSize={12} color="$gray10" numberOfLines={1}>
                  {display(row.provincecitydistrict)}
                </Text>
              </YStack>
              <XStack flexWrap="wrap" gap={8}>
                <Field label="负责人" value={display(row.chargeperson)} />
                <Field label="电话" value={display(row.phone)} />
                <Field label="装机容量" value={`${display(row.installcapacity)} kWp`} />
                <Field label="并网电压" value={display(row.gridsupplypointvoltage)} />
                <Field label="建站日期" value={display(row.builddate)} />
              </XStack>
              <Text fontSize={12} color="$gray10" numberOfLines={2}>
                {display(row.address)}
              </Text>
            </YStack>
          ))}
        </XStack>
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
            onPress={() => void load(page - 1, keyword)}
          >
            上一页
          </AppButton>
          <AppButton
            size="sm"
            variant="outline"
            disabled={loading || page >= pages}
            onPress={() => void load(page + 1, keyword)}
          >
            下一页
          </AppButton>
        </XStack>
      </XStack>
    </YStack>
  )
}
