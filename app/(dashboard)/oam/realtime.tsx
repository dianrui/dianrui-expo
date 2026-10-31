import { useCallback, useEffect, useState } from 'react'
import { Pressable, ScrollView, useWindowDimensions } from 'react-native'
import { Text, XStack, YStack } from 'tamagui'

import { PageBreadcrumb } from '@/components/PageBreadcrumb'
import { AppButton } from '@/components/ui/Button'
import {
  getGaugeRealtime,
  getInverterRealtime,
  getMonitorDeviceBySn,
  getSiteDeviceGroups,
  getStationDeviceTree,
  type GaugeRealtime,
  type InverterRealtime,
  type MonitorDevice,
  type MonitorDeviceGroup,
  type MonitorDeviceLeaf,
  type MonitorTreeNode,
} from '@/lib/api/monitor'

function display(value: unknown, fallback = '-') {
  if (value === null || value === undefined || value === '') return fallback
  return String(value)
}

function num(value: unknown, digits = 2) {
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed.toFixed(digits) : '-'
}

function StatusTag({ state }: { state?: string }) {
  const normal = state === 'Normal'
  return (
    <YStack
      px={8}
      py={2}
      rounded={999}
      bg={(normal ? '$green2' : state === 'Alarm' ? '$orange2' : '$gray3') as any}
      self="flex-start"
    >
      <Text fontSize={11} color={(normal ? '$green10' : state === 'Alarm' ? '$orange10' : '$gray10') as any}>
        {state === 'Normal' ? '正常' : state === 'Alarm' ? '告警' : state === 'Offline' ? '离线' : display(state)}
      </Text>
    </YStack>
  )
}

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

const GAUGE_FIELDS: Array<[string, string]> = [
  ['phPlus', '正向有功总'],
  ['phMinus', '反向有功总'],
  ['topPhPlus', '尖 (正向)'],
  ['peakPhPlus', '峰 (正向)'],
  ['flatPhPlus', '平 (正向)'],
  ['valleyPhPlus', '谷 (正向)'],
  ['topPhMinus', '尖 (反向)'],
  ['peakPhMinus', '峰 (反向)'],
  ['flatPhMinus', '平 (反向)'],
  ['valleyPhMinus', '谷 (反向)'],
]

export default function RealtimeMonitorPage() {
  const { width } = useWindowDimensions()
  const wide = width >= 1024
  const [tree, setTree] = useState<MonitorTreeNode[]>([])
  const [expanded, setExpanded] = useState<Set<string>>(new Set())
  const [treeLoading, setTreeLoading] = useState(true)
  const [error, setError] = useState<null | string>(null)

  const [station, setStation] = useState<MonitorTreeNode | null>(null)
  const [groups, setGroups] = useState<MonitorDeviceGroup[]>([])
  const [groupsLoading, setGroupsLoading] = useState(false)

  const [device, setDevice] = useState<MonitorDeviceLeaf | null>(null)
  const [info, setInfo] = useState<MonitorDevice | null>(null)
  const [gauge, setGauge] = useState<GaugeRealtime | null>(null)
  const [inverter, setInverter] = useState<InverterRealtime | null>(null)
  const [detailLoading, setDetailLoading] = useState(false)

  const loadTree = useCallback(async () => {
    setTreeLoading(true)
    setError(null)
    try {
      const data = await getStationDeviceTree({ areaLevel: 2, query: '' })
      setTree(data ?? [])
      setExpanded(new Set((data ?? []).map((node) => node.uuid)))
    } catch (err) {
      setError(err instanceof Error ? err.message : '加载电站树失败')
    } finally {
      setTreeLoading(false)
    }
  }, [])

  useEffect(() => {
    void loadTree()
  }, [loadTree])

  const toggle = (uuid: string) => {
    setExpanded((prev) => {
      const next = new Set(prev)
      if (next.has(uuid)) next.delete(uuid)
      else next.add(uuid)
      return next
    })
  }

  const selectStation = async (node: MonitorTreeNode) => {
    setStation(node)
    setDevice(null)
    setInfo(null)
    setGauge(null)
    setInverter(null)
    setGroups([])
    setGroupsLoading(true)
    setError(null)
    try {
      const data = await getSiteDeviceGroups(node.uuid)
      setGroups(data ?? [])
    } catch (err) {
      setError(err instanceof Error ? err.message : '加载设备失败')
    } finally {
      setGroupsLoading(false)
    }
  }

  const loadDevice = async (leaf: MonitorDeviceLeaf) => {
    setDevice(leaf)
    setDetailLoading(true)
    setError(null)
    setInfo(null)
    setGauge(null)
    setInverter(null)
    try {
      const meta = await getMonitorDeviceBySn(leaf.sn)
      setInfo(meta)
      if (leaf.typeName === '逆变器') {
        setInverter(await getInverterRealtime(leaf.sn))
      } else {
        setGauge(await getGaugeRealtime(leaf.sn))
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : '加载实时数据失败')
    } finally {
      setDetailLoading(false)
    }
  }

  const refresh = () => {
    if (device) void loadDevice(device)
  }

  return (
    <YStack gap={20} width="100%">
      <PageBreadcrumb pageTitle="实时监测"  hideTitle />

      <XStack justify="space-between" items="flex-end" gap={12} flexWrap="wrap">
        <YStack gap={4}>
          <Text fontSize={24} fontWeight="700" color="$color" letterSpacing={-0.4}>
            实时监测
          </Text>
          <Text fontSize={13} color="$gray10">
            按电站选择设备，查看电表电量或逆变器实时运行数据
          </Text>
        </YStack>
        <XStack gap={8}>
          <AppButton size="sm" variant="outline" onPress={() => void loadTree()}>
            刷新电站
          </AppButton>
          <AppButton size="sm" variant="outline" disabled={!device || detailLoading} onPress={refresh}>
            刷新数据
          </AppButton>
        </XStack>
      </XStack>

      {error ? (
        <YStack rounded={10} borderWidth={1} borderColor="$red7" bg="$red2" px={14} py={10}>
          <Text fontSize={13} color="$red10">
            {error}
          </Text>
        </YStack>
      ) : null}

      <XStack
        flexDirection={wide ? 'row' : 'column'}
        items="flex-start"
        gap={16}
        width="100%"
      >
        <YStack
          width={wide ? 320 : '100%'}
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
          {treeLoading ? (
            <Text fontSize={13} color="$gray10" p={6}>
              加载中…
            </Text>
          ) : (
            <ScrollView style={{ maxHeight: wide ? 560 : 280 }}>
              {tree.map((province) => {
                const provinceOpen = expanded.has(province.uuid)
                return (
                  <YStack key={province.uuid}>
                    <Pressable onPress={() => toggle(province.uuid)}>
                      <XStack px={6} py={7} gap={6} items="center">
                        <Text fontSize={10} color="$gray9" width={10}>
                          {provinceOpen ? '▾' : '▸'}
                        </Text>
                        <Text fontSize={13} fontWeight="500" color="$color">
                          {province.regionname}
                        </Text>
                      </XStack>
                    </Pressable>
                    {provinceOpen
                      ? (province.children ?? []).map((city) => {
                          const cityOpen = expanded.has(city.uuid)
                          return (
                            <YStack key={city.uuid}>
                              <Pressable onPress={() => toggle(city.uuid)}>
                                <XStack pl={24} pr={6} py={6} gap={6} items="center">
                                  <Text fontSize={10} color="$gray9" width={10}>
                                    {cityOpen ? '▾' : '▸'}
                                  </Text>
                                  <Text fontSize={12} color="$gray11">
                                    {city.regionname}
                                  </Text>
                                </XStack>
                              </Pressable>
                              {cityOpen
                                ? (city.children ?? []).map((site) => {
                                    const active = station?.uuid === site.uuid
                                    return (
                                      <Pressable key={site.uuid} onPress={() => void selectStation(site)}>
                                        <XStack
                                          pl={42}
                                          pr={8}
                                          py={6}
                                          rounded={6}
                                          bg={active ? '$blue3' : 'transparent'}
                                        >
                                          <Text
                                            fontSize={12}
                                            color="$color"
                                            fontWeight={active ? '600' : '400'}
                                            numberOfLines={1}
                                          >
                                            {site.regionname}
                                          </Text>
                                        </XStack>
                                      </Pressable>
                                    )
                                  })
                                : null}
                            </YStack>
                          )
                        })
                      : null}
                  </YStack>
                )
              })}
            </ScrollView>
          )}
        </YStack>

        <YStack flex={1} minW={0} width="100%" gap={16}>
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
                <YStack gap={2}>
                  <Text fontSize={18} fontWeight="600" color="$color">
                    {station.regionname}
                  </Text>
                  <Text fontSize={12} color="$gray10">
                    {display(station.pathDesc)}
                  </Text>
                </YStack>
              </XStack>

              {groupsLoading ? (
                <Text fontSize={13} color="$gray10">
                  设备加载中…
                </Text>
              ) : groups.length === 0 ? (
                <Text fontSize={13} color="$gray10">
                  该电站暂无设备
                </Text>
              ) : (
                groups.map((group) => (
                  <YStack
                    key={group.uuid}
                    rounded={14}
                    borderWidth={1}
                    borderColor="$borderColor"
                    bg="$backgroundStrong"
                    p={14}
                    gap={10}
                  >
                    <XStack justify="space-between" items="center" gap={8}>
                      <Text fontSize={14} fontWeight="600" color="$color">
                        {group.regionname}
                      </Text>
                      <Text fontSize={11} color="$gray10">
                        {group.deviceCount ?? group.children?.length ?? 0} 台
                      </Text>
                    </XStack>
                    <XStack flexWrap="wrap" gap={8}>
                      {(group.children ?? []).map((leaf) => {
                        const active = device?.sn === leaf.sn
                        return (
                          <Pressable key={leaf.sn} onPress={() => void loadDevice(leaf)}>
                            <YStack
                              px={12}
                              py={8}
                              rounded={8}
                              borderWidth={1}
                              borderColor={(active ? '$blue9' : '$borderColor') as any}
                              bg={(active ? '$blue3' : '$background') as any}
                              gap={3}
                            >
                              <Text fontSize={12} color="$color" numberOfLines={1}>
                                {leaf.regionname}
                              </Text>
                              <Text fontSize={10} color="$gray10">
                                {leaf.sn}
                              </Text>
                            </YStack>
                          </Pressable>
                        )
                      })}
                    </XStack>
                  </YStack>
                ))
              )}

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
                      <XStack gap={8} items="center">
                        <Text fontSize={17} fontWeight="600" color="$color">
                          {display(info?.name ?? device.regionname)}
                        </Text>
                        <StatusTag state={info?.alarmstate ?? device.alarmState} />
                      </XStack>
                      <Text fontSize={12} color="$gray10">
                        {display(device.typeName)} · SN {device.sn} · 型号 {display(info?.model)}
                      </Text>
                    </YStack>
                    <Text fontSize={12} color="$gray10">
                      {detailLoading ? '读取中…' : `额定 ${display(info?.value)}W · 有效时长 ${display(info?.effective)}`}
                    </Text>
                  </XStack>

                  {detailLoading ? (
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
                      <Metric
                        label="转换效率 (%)"
                        value={num(inverter.transFactor?.tf ?? (inverter as { tf?: number }).tf)}
                      />
                    </XStack>
                  ) : gauge ? (
                    <>
                      <XStack flexWrap="wrap" gap={10}>
                        {GAUGE_FIELDS.map(([key, label]) => (
                          <Metric
                            key={key}
                            label={label}
                            value={num(gauge.energy?.[key])}
                          />
                        ))}
                      </XStack>
                      <Text fontSize={12} color="$gray10">
                        抄表时间:{display(gauge.energy?.time ?? gauge.time)}
                      </Text>
                    </>
                  ) : (
                    <Text fontSize={13} color="$gray10">
                      暂无实时数据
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
