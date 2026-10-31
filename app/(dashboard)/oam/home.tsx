import { useCallback, useEffect, useState } from 'react'
import { useRouter } from 'expo-router'
import { Text, XStack, YStack } from 'tamagui'

import { PageBreadcrumb } from '@/components/PageBreadcrumb'
import { AppButton } from '@/components/ui/Button'
import { getStationPage, type StationRow } from '@/lib/api/station'
import {
  getProvinceStationStats,
  type ProvinceStationStat,
} from '@/lib/api/statistic'

function metric(value: number, digits = 0) {
  return value.toLocaleString('zh-CN', { maximumFractionDigits: digits })
}

function Kpi({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <YStack
      flex={1}
      minW={170}
      rounded={14}
      borderWidth={1}
      borderColor="$borderColor"
      bg="$backgroundStrong"
      p={18}
      gap={6}
    >
      <Text fontSize={12} color="$gray10">
        {label}
      </Text>
      <Text fontSize={26} fontWeight="700" color="$color">
        {value}
      </Text>
      {hint ? (
        <Text fontSize={11} color="$gray9">
          {hint}
        </Text>
      ) : null}
    </YStack>
  )
}

export default function OamHomePage() {
  const router = useRouter()
  const [stats, setStats] = useState<ProvinceStationStat[]>([])
  const [recent, setRecent] = useState<StationRow[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<null | string>(null)

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const [provinces, stations] = await Promise.all([
        getProvinceStationStats(),
        getStationPage({ current: 1, pageSize: 5 }),
      ])
      setStats(provinces ?? [])
      setRecent(stations.data ?? [])
    } catch (err) {
      setError(err instanceof Error ? err.message : '加载失败')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const totalStations = stats.reduce((sum, item) => sum + Number(item.stationNumber ?? 0), 0)
  const totalCapacity = stats.reduce(
    (sum, item) => sum + Number(item.totalInstallcapacity ?? 0),
    0
  )
  const totalInverters = stats.reduce((sum, item) => sum + Number(item.inverterNum ?? 0), 0)
  const topProvinces = [...stats]
    .sort((a, b) => Number(b.stationNumber ?? 0) - Number(a.stationNumber ?? 0))
    .slice(0, 8)
  const maxProvince = Math.max(1, ...topProvinces.map((item) => Number(item.stationNumber ?? 0)))

  return (
    <YStack gap={20} width="100%">
      <PageBreadcrumb pageTitle="国内首页" />

      <XStack justify="space-between" items="flex-end" gap={12} flexWrap="wrap">
        <YStack gap={4}>
          <Text fontSize={24} fontWeight="700" color="$color" letterSpacing={-0.4}>
            国内首页
          </Text>
          <Text fontSize={13} color="$gray10">
            运维平台总览 · 数据来自 aofeine 运维服务
          </Text>
        </YStack>
        <AppButton size="sm" variant="outline" onPress={() => void load()}>
          刷新
        </AppButton>
      </XStack>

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
      ) : (
        <>
          <XStack flexWrap="wrap" gap={12} width="100%">
            <Kpi label="电站总数" value={metric(totalStations)} hint={`${stats.length} 个省级区域`} />
            <Kpi
              label="装机容量"
              value={`${metric(totalCapacity / 1000, 1)} MW`}
              hint="按省级统计汇总"
            />
            <Kpi label="逆变器数量" value={metric(totalInverters)} hint="省级统计汇总" />
            <Kpi label="覆盖省份" value={metric(stats.length)} hint="有统计数据的省份" />
          </XStack>

          <XStack flexWrap="wrap" gap={10}>
            <AppButton size="sm" onPress={() => router.push('/oam/station' as any)}>
              电站列表
            </AppButton>
            <AppButton size="sm" variant="outline" onPress={() => router.push('/oam/device' as any)}>
              设备列表
            </AppButton>
            <AppButton size="sm" variant="outline" onPress={() => router.push('/oam/realtime' as any)}>
              实时监测
            </AppButton>
            <AppButton size="sm" variant="outline" onPress={() => router.push('/analysis/cleaning' as any)}>
              清洗分析
            </AppButton>
          </XStack>

          <XStack flexWrap="wrap" gap={14} width="100%" items="flex-start">
            <YStack
              flex={1}
              minW={320}
              rounded={14}
              borderWidth={1}
              borderColor="$borderColor"
              bg="$backgroundStrong"
              p={18}
              gap={12}
            >
              <Text fontSize={16} fontWeight="600" color="$color">
                电站分布 Top 8
              </Text>
              {topProvinces.map((item) => (
                <XStack key={item.province} gap={10} items="center">
                  <Text width={90} fontSize={12} color="$gray11" numberOfLines={1}>
                    {item.province}
                  </Text>
                  <YStack flex={1} height={8} rounded={999} bg="$gray3" overflow="hidden">
                    <YStack
                      height={8}
                      rounded={999}
                      bg="$blue9"
                      width={`${Math.max(4, (Number(item.stationNumber ?? 0) / maxProvince) * 100)}%`}
                    />
                  </YStack>
                  <Text width={50} fontSize={12} color="$color" text="right">
                    {metric(Number(item.stationNumber ?? 0))}
                  </Text>
                </XStack>
              ))}
              {topProvinces.length === 0 ? (
                <Text fontSize={12} color="$gray10">
                  暂无省份统计
                </Text>
              ) : null}
            </YStack>

            <YStack
              flex={1}
              minW={320}
              rounded={14}
              borderWidth={1}
              borderColor="$borderColor"
              bg="$backgroundStrong"
              p={18}
              gap={10}
            >
              <Text fontSize={16} fontWeight="600" color="$color">
                最近电站
              </Text>
              {recent.map((item) => (
                <YStack
                  key={item.id}
                  gap={3}
                  py={8}
                  borderBottomWidth={1}
                  borderColor="$borderColor"
                >
                  <Text fontSize={13} color="$color" numberOfLines={1}>
                    {item.name}
                  </Text>
                  <Text fontSize={11} color="$gray10" numberOfLines={1}>
                    {item.provincecitydistrict} · {item.installcapacity} kWp
                  </Text>
                </YStack>
              ))}
              {recent.length === 0 ? (
                <Text fontSize={12} color="$gray10">
                  暂无电站
                </Text>
              ) : null}
            </YStack>
          </XStack>
        </>
      )}
    </YStack>
  )
}
