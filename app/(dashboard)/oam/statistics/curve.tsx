import { useCallback, useEffect, useMemo, useState } from 'react'
import { Pressable, ScrollView, useWindowDimensions } from 'react-native'
import { Text, XStack, YStack } from 'tamagui'

import { PageBreadcrumb } from '@/components/PageBreadcrumb'
import { SimpleAreaChart } from '@/components/charts/SimpleAreaChart'
import { AppInput } from '@/components/form/Input'
import { AppButton } from '@/components/ui/Button'
import { useTemplateConfig } from '@/context/TemplateConfigContext'
import { getStationPage, type StationRow } from '@/lib/api/station'
import { getGenerationCurve, type CurvePoint } from '@/lib/api/statistic'

function formatDate(date: Date) {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

const YESTERDAY = formatDate(new Date(Date.now() - 24 * 60 * 60 * 1000))

function curveLabel(time: number | string) {
  const text = String(time)
  return text.length >= 8 ? `${text.slice(4, 6)}-${text.slice(6, 8)}` : text
}

function number(value: number, digits = 1) {
  return Number.isFinite(value) ? value.toLocaleString('zh-CN', { maximumFractionDigits: digits }) : '-'
}

export default function GenerationCurvePage() {
  const { width } = useWindowDimensions()
  const wide = width >= 1024
  const { brandColor } = useTemplateConfig()
  const [stations, setStations] = useState<StationRow[]>([])
  const [keyword, setKeyword] = useState('')
  const [selected, setSelected] = useState<StationRow | null>(null)
  const [date, setDate] = useState(YESTERDAY)
  const [points, setPoints] = useState<CurvePoint[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<null | string>(null)

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      try {
        const body = await getStationPage({ current: 1, pageSize: 500 })
        if (!cancelled) setStations(body.data ?? [])
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : '电站加载失败')
      }
    })()
    return () => {
      cancelled = true
    }
  }, [])

  const filtered = useMemo(() => {
    const query = keyword.trim()
    if (!query) return stations.slice(0, 80)
    return stations.filter((item) => item.name.includes(query)).slice(0, 80)
  }, [keyword, stations])

  const loadCurve = useCallback(async (station: StationRow, day: string) => {
    setLoading(true)
    setError(null)
    try {
      const groups = await getGenerationCurve({
        date: day,
        powerStationUuids: [station.uuid],
      })
      const series = Array.isArray(groups) ? groups[0] ?? [] : []
      setPoints(
        series
          .map((point) => ({ ...point, value: Number(point.value ?? 0) }))
          .sort((a, b) => Number(a.time) - Number(b.time))
      )
    } catch (err) {
      setError(err instanceof Error ? err.message : '曲线加载失败')
    } finally {
      setLoading(false)
    }
  }, [])

  const selectStation = (station: StationRow) => {
    setSelected(station)
    void loadCurve(station, date)
  }

  const total = points.reduce((sum, point) => sum + Number(point.value ?? 0), 0)
  const peak = points.reduce((max, point) => Math.max(max, Number(point.value ?? 0)), 0)

  return (
    <YStack gap={20} width="100%">
      <PageBreadcrumb pageTitle="发电曲线"  hideTitle />

      <XStack justify="space-between" items="flex-end" gap={12} flexWrap="wrap">
        <YStack gap={4}>
          <Text fontSize={24} fontWeight="700" color="$color" letterSpacing={-0.4}>
            发电曲线
          </Text>
          <Text fontSize={13} color="$gray10">
            按电站查看逐日发电量曲线
          </Text>
        </YStack>
        <AppButton
          size="sm"
          variant="outline"
          disabled={!selected || loading}
          onPress={() => selected && void loadCurve(selected, date)}
        >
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

      <XStack flexDirection={wide ? 'row' : 'column'} items="flex-start" gap={16} width="100%">
        <YStack
          width={wide ? 300 : '100%'}
          rounded={14}
          borderWidth={1}
          borderColor="$borderColor"
          bg="$backgroundStrong"
          p={12}
          gap={8}
        >
          <Text fontSize={14} fontWeight="600" color="$color">
            电站
          </Text>
          <AppInput value={keyword} onChangeText={setKeyword} placeholder="搜索电站" />
          <ScrollView style={{ maxHeight: wide ? 520 : 220 }}>
            {filtered.map((station) => {
              const active = selected?.uuid === station.uuid
              return (
                <Pressable key={station.uuid} onPress={() => selectStation(station)}>
                  <XStack px={6} py={7} rounded={6} bg={active ? '$blue3' : 'transparent'}>
                    <Text
                      fontSize={12}
                      color="$color"
                      fontWeight={active ? '600' : '400'}
                      numberOfLines={1}
                    >
                      {station.name}
                    </Text>
                  </XStack>
                </Pressable>
              )
            })}
            {filtered.length === 0 ? (
              <Text fontSize={12} color="$gray10" p={6}>
                没有匹配的电站
              </Text>
            ) : null}
          </ScrollView>
        </YStack>

        <YStack flex={1} minW={0} width="100%" gap={14}>
          <XStack gap={10} flexWrap="wrap" items="flex-end">
            <YStack flex={1} minW={160}>
              <Text fontSize={12} color="$gray10" mb={4}>
                基准日期
              </Text>
              <AppInput value={date} onChangeText={setDate} placeholder="YYYY-MM-DD" />
            </YStack>
            <AppButton
              size="sm"
              disabled={!selected || loading}
              onPress={() => selected && void loadCurve(selected, date)}
            >
              查询曲线
            </AppButton>
          </XStack>

          {!selected ? (
            <YStack
              rounded={14}
              borderWidth={1}
              borderColor="$borderColor"
              bg="$backgroundStrong"
              p={28}
              items="center"
            >
              <Text fontSize={14} color="$gray10">
                请选择左侧电站
              </Text>
            </YStack>
          ) : (
            <YStack
              rounded={14}
              borderWidth={1}
              borderColor="$borderColor"
              bg="$backgroundStrong"
              p={18}
              gap={14}
            >
              <XStack justify="space-between" items="center" gap={10} flexWrap="wrap">
                <YStack gap={2}>
                  <Text fontSize={16} fontWeight="600" color="$color">
                    {selected.name}
                  </Text>
                  <Text fontSize={12} color="$gray10">
                    {points.length} 个点 · 合计 {number(total)} kWh · 峰值 {number(peak)} kWh
                  </Text>
                </YStack>
              </XStack>

              {loading ? (
                <Text fontSize={13} color="$gray10">
                  加载中…
                </Text>
              ) : points.length ? (
                <SimpleAreaChart
                  height={280}
                  series={[
                    {
                      name: '发电量 (kWh)',
                      color: brandColor,
                      data: points.map((point) => Number(point.value ?? 0)),
                    },
                  ]}
                  categories={points.map((point) => curveLabel(point.time))}
                />
              ) : (
                <Text fontSize={13} color="$gray10">
                  该电站暂无曲线数据
                </Text>
              )}
            </YStack>
          )}
        </YStack>
      </XStack>
    </YStack>
  )
}
