import { useCallback, useEffect, useMemo, useState } from 'react'
import { Pressable, ScrollView, useWindowDimensions } from 'react-native'
import { Text, XStack, YStack } from 'tamagui'

import { PageBreadcrumb } from '@/components/PageBreadcrumb'
import { AppInput } from '@/components/form/Input'
import { AppButton } from '@/components/ui/Button'
import {
  getGaugeRealtime,
  getInverterRealtime,
  getMonitorDevicesByStation,
  type GaugeRealtime,
  type InverterRealtime,
  type MonitorDevice,
} from '@/lib/api/monitor'
import { getStationPage } from '@/lib/api/station'

function display(value: unknown, fallback = '-') {
  if (value === null || value === undefined || value === '') return fallback
  return String(value)
}

function num(value: unknown, digits = 2) {
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed.toFixed(digits) : '-'
}

const DEVICE_TYPE_LABELS: Record<string, string> = {
  camera: '摄像头',
  gauge: '计量表',
  inverter: '逆变器',
  municipal: '市电监测',
  robot: '干刷机器人',
}

const GAUGE_FIELDS: Array<[string, string]> = [
  ['phPlus', '正向有功总'],
  ['phMinus', '反向有功总'],
  ['topPhPlus', '尖 (正向)'],
  ['peakPhPlus', '峰 (正向)'],
  ['flatPhPlus', '平 (正向)'],
  ['valleyPhPlus', '谷 (正向)'],
]

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <YStack
      flex={1}
      minW={140}
      rounded={12}
      borderWidth={1}
      borderColor="$borderColor"
      bg="$background"
      p={14}
      gap={4}
    >
      <Text fontSize={11} color="$gray10">
        {label}
      </Text>
      <Text fontSize={18} fontWeight="600" color="$color" numberOfLines={1}>
        {value}
      </Text>
    </YStack>
  )
}

export default function DeviceMonitorPage() {
  const { width } = useWindowDimensions()
  const wide = width >= 1024
  const [stations, setStations] = useState<Array<{ name: string; uuid: string }>>([])
  const [stationKeyword, setStationKeyword] = useState('')
  const [station, setStation] = useState<null | { name: string; uuid: string }>(null)
  const [devices, setDevices] = useState<MonitorDevice[]>([])
  const [device, setDevice] = useState<MonitorDevice | null>(null)
  const [tab, setTab] = useState<'real' | 'history'>('real')
  const [gauge, setGauge] = useState<GaugeRealtime | null>(null)
  const [inverter, setInverter] = useState<InverterRealtime | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<null | string>(null)

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      try {
        const body = await getStationPage({ current: 1, pageSize: 500 })
        if (!cancelled) {
          setStations(
            (body.data ?? []).map((row) => ({ name: row.name, uuid: row.uuid }))
          )
        }
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : '电站加载失败')
      }
    })()
    return () => {
      cancelled = true
    }
  }, [])

  const filteredStations = useMemo(() => {
    const query = stationKeyword.trim()
    if (!query) return stations
    return stations.filter((item) => item.name.includes(query))
  }, [stationKeyword, stations])

  const loadDevices = useCallback(async (target: { name: string; uuid: string }) => {
    setStation(target)
    setDevice(null)
    setDevices([])
    setGauge(null)
    setInverter(null)
    setLoading(true)
    setError(null)
    try {
      const list = await getMonitorDevicesByStation(target.uuid)
      setDevices(list ?? [])
      if (list?.length) void selectDevice(list[0])
    } catch (err) {
      setError(err instanceof Error ? err.message : '设备加载失败')
    } finally {
      setLoading(false)
    }
  }, [])

  const selectDevice = async (target: MonitorDevice) => {
    setDevice(target)
    setTab('real')
    setGauge(null)
    setInverter(null)
    setLoading(true)
    setError(null)
    try {
      if (target.deviceType === 'inverter') {
        setInverter(await getInverterRealtime(target.sn))
      } else if (target.deviceType === 'gauge') {
        setGauge(await getGaugeRealtime(target.sn))
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : '实时数据加载失败')
    } finally {
      setLoading(false)
    }
  }

  return (
    <YStack gap={20} width="100%">
      <PageBreadcrumb pageTitle="设备监测"  hideTitle />

      <YStack gap={4}>
        <Text fontSize={24} fontWeight="700" color="$color" letterSpacing={-0.4}>
          设备监测
        </Text>
        <Text fontSize={13} color="$gray10">
          先选电站，再选设备，查看实时运行数据
        </Text>
      </YStack>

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
          <AppInput
            value={stationKeyword}
            onChangeText={setStationKeyword}
            placeholder="搜索电站"
          />
          <ScrollView style={{ maxHeight: wide ? 520 : 220 }}>
            {filteredStations.map((item) => {
              const active = station?.uuid === item.uuid
              return (
                <Pressable key={item.uuid} onPress={() => void loadDevices(item)}>
                  <XStack px={6} py={7} rounded={6} bg={active ? '$blue3' : 'transparent'}>
                    <Text
                      fontSize={12}
                      color="$color"
                      fontWeight={active ? '600' : '400'}
                      numberOfLines={1}
                    >
                      {item.name}
                    </Text>
                  </XStack>
                </Pressable>
              )
            })}
            {filteredStations.length === 0 ? (
              <Text fontSize={12} color="$gray10" p={6}>
                没有匹配的电站
              </Text>
            ) : null}
          </ScrollView>
        </YStack>

        <YStack flex={1} minW={0} width="100%" gap={14}>
          {!station ? (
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
            <>
              <XStack justify="space-between" items="center" gap={10} flexWrap="wrap">
                <Text fontSize={17} fontWeight="600" color="$color">
                  {station.name}
                </Text>
                <Text fontSize={12} color="$gray10">
                  {devices.length} 台设备
                </Text>
              </XStack>

              <XStack flexWrap="wrap" gap={8}>
                {devices.map((item) => {
                  const active = device?.sn === item.sn
                  return (
                    <Pressable key={item.sn} onPress={() => void selectDevice(item)}>
                      <YStack
                        px={12}
                        py={8}
                        rounded={8}
                        borderWidth={1}
                        borderColor={(active ? '$blue9' : '$borderColor') as any}
                        bg={(active ? '$blue3' : '$backgroundStrong') as any}
                        gap={2}
                      >
                        <Text fontSize={12} color="$color" numberOfLines={1}>
                          {item.name}
                        </Text>
                        <Text fontSize={10} color="$gray10">
                          {DEVICE_TYPE_LABELS[item.deviceType ?? ''] ?? item.deviceType}
                        </Text>
                      </YStack>
                    </Pressable>
                  )
                })}
              </XStack>

              {device ? (
                <YStack
                  rounded={14}
                  borderWidth={1}
                  borderColor="$borderColor"
                  bg="$backgroundStrong"
                  p={18}
                  gap={14}
                >
                  <XStack justify="space-between" items="center" gap={10} flexWrap="wrap">
                    <YStack gap={3}>
                      <Text fontSize={17} fontWeight="600" color="$color">
                        {display(device.name)}
                      </Text>
                      <Text fontSize={12} color="$gray10">
                        {DEVICE_TYPE_LABELS[device.deviceType ?? ''] ?? device.deviceType} · SN {device.sn} · 型号{' '}
                        {display(device.model)}
                      </Text>
                    </YStack>
                    <XStack gap={8} items="center">
                      <Text fontSize={12} color="$gray10">
                        额定 {display(device.value)}W
                      </Text>
                      <YStack
                        px={8}
                        py={2}
                        rounded={999}
                        bg={(device.alarmstate === 'Normal' ? '$green2' : '$orange2') as any}
                      >
                        <Text
                          fontSize={11}
                          color={(device.alarmstate === 'Normal' ? '$green10' : '$orange10') as any}
                        >
                          {device.alarmstate === 'Normal' ? '正常' : display(device.alarmstate)}
                        </Text>
                      </YStack>
                    </XStack>
                  </XStack>

                  <XStack gap={8}>
                    <AppButton
                      size="sm"
                      variant={tab === 'real' ? 'primary' : 'outline'}
                      onPress={() => setTab('real')}
                    >
                      实时
                    </AppButton>
                    <AppButton
                      size="sm"
                      variant={tab === 'history' ? 'primary' : 'outline'}
                      onPress={() => setTab('history')}
                    >
                      历史
                    </AppButton>
                  </XStack>

                  {tab === 'history' ? (
                    <YStack
                      rounded={12}
                      borderWidth={1}
                      borderColor="$borderColor"
                      p={16}
                      gap={4}
                    >
                      <Text fontSize={13} color="$color">
                        历史曲线待迁移
                      </Text>
                      <Text fontSize={12} color="$gray10">
                        源站通过 getHistoryDev / getHistoryGaugeTable 拉取历史曲线，后续补齐。
                      </Text>
                    </YStack>
                  ) : loading ? (
                    <Text fontSize={13} color="$gray10">
                      实时数据加载中…
                    </Text>
                  ) : inverter ? (
                    <XStack flexWrap="wrap" gap={10}>
                      <Metric label="有功功率 (kW)" value={num(inverter.power?.p)} />
                      <Metric label="A 相电压 (V)" value={num(inverter.voltage?.ua)} />
                      <Metric label="A 相电流 (A)" value={num(inverter.current?.ia)} />
                      <Metric label="频率 (Hz)" value={num(inverter.frequency?.pgf)} />
                      <Metric label="机内温度 (℃)" value={num(inverter.temp?.tcin)} />
                      <Metric label="当日发电量 (kWh)" value={num(inverter.energy?.dph)} />
                      <Metric label="累计发电量 (kWh)" value={num(inverter.energy?.tph)} />
                    </XStack>
                  ) : gauge ? (
                    <>
                      <XStack flexWrap="wrap" gap={10}>
                        {GAUGE_FIELDS.map(([key, label]) => (
                          <Metric key={key} label={label} value={num(gauge.energy?.[key])} />
                        ))}
                      </XStack>
                      <Text fontSize={12} color="$gray10">
                        抄表时间:{display(gauge.energy?.time ?? gauge.time)}
                      </Text>
                    </>
                  ) : (
                    <Text fontSize={13} color="$gray10">
                      该设备类型暂无可视化实时数据（摄像头/市电/机器人模块待迁移）。
                    </Text>
                  )}
                </YStack>
              ) : null}
            </>
          )}
        </YStack>
      </XStack>
    </YStack>
  )
}
