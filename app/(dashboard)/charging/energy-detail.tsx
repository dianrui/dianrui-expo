import { useEffect, useState } from 'react'
import { useLocalSearchParams, useRouter } from 'expo-router'
import { Text, XStack, YStack } from 'tamagui'

import { PageBreadcrumb } from '@/components/PageBreadcrumb'
import { AppButton } from '@/components/ui/Button'
import { useAuth } from '@/context/AuthContext'
import { getEnergyGauge, type EnergyGauge } from '@/lib/api/charging'

type Meter = {
  activePower: string
  category: string
  meterNo: string
  multiplier: string
  readings: Array<{ label: string; previous: string; value: string }>
}

type Summary = {
  absorptionRate: string
  buildDate: string
  consumption: string
  generation: string
  meterTime: string
  onGrid: string
  period: string
  siteName: string
}

function parseJson(value: unknown): any {
  if (typeof value !== 'string') return value
  try {
    return JSON.parse(value)
  } catch {
    return null
  }
}

function buildSummary(gauge: EnergyGauge | null): Summary {
  const record = gauge?.recordList?.[0]
  const data = parseJson(record?.jsonResult)?.data ?? {}
  return {
    absorptionRate: String(data.monthAbsorptionRate ?? '-'),
    buildDate: String(data.buildDateTime ?? '-'),
    consumption: String(data.monthElectricityConsumption ?? '-'),
    generation: String(data.monthGenerateElectricity ?? '-'),
    meterTime: String(data.meterReadingTime ?? '-'),
    onGrid: String(data.monthOnGridEnergy ?? '-'),
    period: String(data.statisticalTime ?? '-'),
    siteName: String(data.siteName ?? '-'),
  }
}

function buildMeters(gauge: EnergyGauge | null): Meter[] {
  const record = gauge?.recordList?.[0]
  const oper = parseJson(record?.operParam) ?? {}
  const data = parseJson(record?.jsonResult)?.data ?? {}
  const params: any[] = Array.isArray(data.electricityMeterParameters)
    ? data.electricityMeterParameters
    : []
  const base: any[] = Array.isArray(oper.electricityStatisticsList)
    ? oper.electricityStatisticsList
    : Array.isArray(gauge?.electricityStatisticsList)
      ? gauge.electricityStatisticsList
      : []

  return base.map((item) => {
    const meterNo = String(item.ElectricityMeterNumber ?? item.electricityMeterNumber ?? '')
    const param = params.find(
      (entry) => String(entry.electricityMeterNumber ?? '') === meterNo
    )
    const list = Array.isArray(item.list) ? item.list : []
    const readings = list.length
      ? list.map((entry: any) => ({
          label: String(entry.label ?? ''),
          previous: String(entry.prevalue ?? '-'),
          value: String(entry.value ?? '-'),
        }))
      : param
        ? [
            { label: '尖', previous: param.preElectricTip, value: param.currentElectricTip },
            { label: '峰', previous: param.preElectricPeak, value: param.currentElectricPeak },
            { label: '平', previous: param.preElectricFlat, value: param.currentElectricFlat },
            { label: '谷', previous: param.preElectricValley, value: param.currentElectricValley },
          ].map((entry) => ({
            label: entry.label,
            previous: String(entry.previous ?? '-'),
            value: String(entry.value ?? '-'),
          }))
        : []
    return {
      activePower: String(item.ActivePower ?? item.activePower ?? '-'),
      category: String(item.GaugeTableCategory ?? item.gaugeTableCategory ?? '-'),
      meterNo,
      multiplier: String(item.MultiplyingPower ?? item.multiplyingPower ?? '-'),
      readings,
    }
  })
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <YStack
      flex={1}
      minW={150}
      rounded={12}
      borderWidth={1}
      borderColor="$borderColor"
      bg="$backgroundStrong"
      p={16}
      gap={5}
    >
      <Text fontSize={12} color="$gray10">
        {label}
      </Text>
      <Text fontSize={20} fontWeight="700" color="$color">
        {value}
      </Text>
    </YStack>
  )
}

function InfoRow({ label, value }: { label: string; value: string }) {
  return (
    <XStack gap={12} py={7} borderBottomWidth={1} borderColor="$borderColor">
      <Text width={120} fontSize={13} color="$gray10">
        {label}
      </Text>
      <Text flex={1} minW={0} fontSize={13} color="$color">
        {value}
      </Text>
    </XStack>
  )
}

export default function EnergyDetailPage() {
  const router = useRouter()
  const { platform } = useAuth()
  const { id } = useLocalSearchParams<{ id?: string }>()
  const [gauge, setGauge] = useState<EnergyGauge | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<null | string>(null)

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      if (platform !== 'charging') {
        setError('当前为运维平台登录态，请退出后选择“光伏营账平台”登录。')
        setLoading(false)
        return
      }
      if (!id) {
        setError('缺少确认单 ID')
        setLoading(false)
        return
      }
      try {
        const data = await getEnergyGauge(String(id))
        if (!cancelled) setGauge(data)
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : '加载失败')
      } finally {
        if (!cancelled) setLoading(false)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [id, platform])

  const summary = buildSummary(gauge)
  const meters = buildMeters(gauge)

  return (
    <YStack gap={20} width="100%">
      <PageBreadcrumb pageTitle="电量确认单详情"  hideTitle />

      <XStack justify="space-between" items="flex-end" gap={12} flexWrap="wrap">
        <YStack gap={4}>
          <Text fontSize={24} fontWeight="700" color="$color" letterSpacing={-0.4}>
            电量确认单详情
          </Text>
          <Text fontSize={13} color="$gray10">
            {summary.siteName} · {summary.period}
          </Text>
        </YStack>
        <AppButton size="sm" variant="outline" onPress={() => router.back()}>
          返回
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
      ) : gauge ? (
        <>
          <XStack flexWrap="wrap" gap={12} width="100%">
            <Metric label="月发电量 (kWh)" value={summary.generation} />
            <Metric label="月用电量 (kWh)" value={summary.consumption} />
            <Metric label="上网电量 (kWh)" value={summary.onGrid} />
            <Metric label="综合效率" value={`${summary.absorptionRate}%`} />
          </XStack>

          <YStack
            rounded={14}
            borderWidth={1}
            borderColor="$borderColor"
            bg="$backgroundStrong"
            p={18}
            gap={2}
          >
            <Text fontSize={16} fontWeight="600" color="$color" mb={8}>
              确认单信息
            </Text>
            <InfoRow label="电站" value={summary.siteName} />
            <InfoRow label="统计时段" value={summary.period} />
            <InfoRow label="抄表时间" value={summary.meterTime} />
            <InfoRow label="建站日期" value={summary.buildDate} />
            <InfoRow label="逆变器电量" value={String(gauge.inverterEnergy ?? '-')} />
            <InfoRow
              label="结算方式"
              value={gauge.settlementType === 'Type1' ? '发电电表 - 上网电表' : String(gauge.settlementType ?? '-')}
            />
            <InfoRow
              label="实际用电天数"
              value={String(gauge.currentRealityElectricDays ?? '-')}
            />
          </YStack>

          <YStack gap={12} width="100%">
            <Text fontSize={16} fontWeight="600" color="$color">
              电表读数
            </Text>
            {meters.length === 0 ? (
              <Text fontSize={13} color="$gray10">
                暂无电表读数
              </Text>
            ) : (
              meters.map((meter) => (
                <YStack
                  key={`${meter.meterNo}-${meter.category}`}
                  rounded={12}
                  borderWidth={1}
                  borderColor="$borderColor"
                  bg="$backgroundStrong"
                  p={16}
                  gap={10}
                >
                  <XStack justify="space-between" items="center" gap={10} flexWrap="wrap">
                    <YStack gap={2}>
                      <Text fontSize={14} fontWeight="600" color="$color">
                        {meter.category} · {meter.meterNo}
                      </Text>
                      <Text fontSize={12} color="$gray10">
                        倍率 {meter.multiplier} · 有功方向 {meter.activePower}
                      </Text>
                    </YStack>
                  </XStack>
                  <XStack flexWrap="wrap" gap={10}>
                    {meter.readings.map((reading) => (
                      <YStack
                        key={reading.label}
                        flex={1}
                        minW={120}
                        rounded={10}
                        borderWidth={1}
                        borderColor="$borderColor"
                        p={12}
                        gap={3}
                      >
                        <Text fontSize={11} color="$gray10">
                          {reading.label} 当前 / 上次
                        </Text>
                        <Text fontSize={15} fontWeight="600" color="$color">
                          {reading.value}
                        </Text>
                        <Text fontSize={11} color="$gray9">
                          {reading.previous}
                        </Text>
                      </YStack>
                    ))}
                  </XStack>
                </YStack>
              ))
            )}
          </YStack>
        </>
      ) : !error ? (
        <Text fontSize={13} color="$gray10">
          未找到确认单
        </Text>
      ) : null}
    </YStack>
  )
}
