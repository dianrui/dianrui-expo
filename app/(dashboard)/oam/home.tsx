import { useState } from 'react'
import { Image } from 'expo-image'
import { Platform, Pressable, Share, useWindowDimensions } from 'react-native'
import { Text, XStack, YStack } from 'tamagui'

import { DataTable, type DataTableColumn } from '@/components/DataTable'
import { FunnelChart } from '@/components/FunnelChart'
import { PageBreadcrumb } from '@/components/PageBreadcrumb'
import { AppInput } from '@/components/form/Input'
import { AppButton } from '@/components/ui/Button'
import dashboardJson from '@/assets/data/platform-homepage.json'

const dashboard = dashboardJson as any

const IMAGES = {
  capacity: require('@/assets/images/platform-homepage/install.png'),
  month: require('@/assets/images/platform-homepage/month.png'),
  monthGoal: require('@/assets/images/platform-homepage/month-goal.png'),
  stations: require('@/assets/images/platform-homepage/stations.png'),
  year: require('@/assets/images/platform-homepage/year.png'),
  yearGoal: require('@/assets/images/platform-homepage/year-goal.png'),
}

function toUnit(raw: unknown, start = 0, units = ['kWh', 'MWh', 'GWh', 'TWh']) {
  let value = Number(raw) || 0
  let index = start
  while (value >= 10_000 && index < units.length - 1) {
    value /= 1000
    index += 1
  }
  return { unit: units[index], value: value.toFixed(2) }
}

function capacityText(raw: unknown) {
  const item = toUnit(raw, 0, ['kWp', 'MWp', 'GWp', 'TWp'])
  return `${item.value} ${item.unit}`
}

function energyText(raw: unknown) {
  const item = toUnit(raw)
  return `${item.value} ${item.unit}`
}

function progressPercent(raw: unknown) {
  return Math.max(0, Math.min(100, Math.round(Number(raw || 0) * 10_000) / 100))
}

function provinceTarget(row: any, mode: 'serviceHours' | 'energyKwh') {
  return mode === 'serviceHours'
    ? Number(row.energyKwhAsOfTodayServiceHours || 0).toFixed(2)
    : (Number(row.energyKwhAsOfToday || 0) / 1000).toFixed(2)
}

function provinceCurrent(row: any, mode: 'serviceHours' | 'energyKwh') {
  return mode === 'serviceHours'
    ? Number(row.energyKwhCurrentAsOfTodayServiceHours || 0).toFixed(2)
    : (Number(row.energyKwhCurrentAsOfToday || 0) / 1000).toFixed(2)
}

function ProgressBar({ percent, color }: { percent: number; color: string }) {
  return (
    <YStack height={6} rounded={999} bg="$gray3" overflow="hidden" width="100%">
      <YStack height={6} rounded={999} bg={color as any} width={`${percent}%`} />
    </YStack>
  )
}

function Segmented({
  options,
  value,
  onChange,
}: {
  options: Array<{ label: string; value: string }>
  value: string
  onChange: (value: string) => void
}) {
  return (
    <XStack rounded={7} bg="$gray3" p={2} gap={2}>
      {options.map((option) => {
        const active = option.value === value
        return (
          <Pressable key={option.value} onPress={() => onChange(option.value)}>
            <YStack px={10} py={5} rounded={6} bg={active ? '$backgroundStrong' : 'transparent'}>
              <Text fontSize={12} color={active ? '$color' : '$gray10'}>
                {option.label}
              </Text>
            </YStack>
          </Pressable>
        )
      })}
    </XStack>
  )
}

function MetricCard({
  image,
  label,
  unit,
  value,
}: {
  image: number
  label: string
  unit: string
  value: string
}) {
  return (
    <XStack
      flex={1}
      minW={200}
      items="center"
      justify="space-between"
      bg="$backgroundStrong"
      borderWidth={1}
      borderColor="$borderColor"
      rounded={12}
      px={18}
      py={14}
      gap={8}
    >
      <YStack gap={6} minW={0}>
        <Text fontSize={15} color="$gray10" numberOfLines={1}>
          {label}
        </Text>
        <XStack items="baseline" gap={4}>
          <Text fontSize={24} fontWeight="600" color="$color" numberOfLines={1}>
            {value}
          </Text>
          <Text fontSize={15} color="$gray10">
            {unit}
          </Text>
        </XStack>
      </YStack>
      <Image source={image} style={{ width: 72, height: 72 }} contentFit="contain" />
    </XStack>
  )
}

export default function OamHomePage() {
  const { width } = useWindowDimensions()
  const wide = width >= 1024
  const [accuracy, setAccuracy] = useState<'MONTH' | 'YEAR'>('MONTH')
  const [metricMode, setMetricMode] = useState<'energyKwh' | 'serviceHours'>('serviceHours')
  const [month, setMonth] = useState('2026-10')
  const [selectedProvince, setSelectedProvince] = useState<null | string>(null)
  const [page, setPage] = useState(0)

  const statistics = dashboard.statistics?.data ?? {}
  const provinceRows: any[] =
    (accuracy === 'MONTH' ? dashboard.month?.data : dashboard.year?.data) ?? []
  const managerRows: any[] =
    (accuracy === 'MONTH' ? dashboard.managersMonth?.data : dashboard.managersYear?.data) ?? []
  const provincePages: any[][] = []
  for (let index = 0; index < provinceRows.length; index += 9) {
    provincePages.push(provinceRows.slice(index, index + 9))
  }
  const currentPage = Math.min(page, Math.max(0, provincePages.length - 1))
  const pageRows = provincePages[currentPage] ?? []

  const periodText =
    accuracy === 'YEAR' ? `${month.slice(0, 4)}年` : `${month.slice(0, 4)}年${month.slice(5, 7)}月`
  const modeLabel = metricMode === 'serviceHours' ? '满发' : '电量'
  const unit = metricMode === 'serviceHours' ? 'h' : 'MWh'

  const siteRows: any[] = selectedProvince
    ? ((accuracy === 'MONTH'
        ? dashboard.sites?.[selectedProvince]?.data
        : dashboard.sitesYear?.[selectedProvince]?.data) ?? []
      ).map((row: any, index: number) => ({
        ...row,
        // The static source data contains duplicate numeric ids and, in some
        // snapshots, duplicate siteUuid values. Use the row position so React
        // keys stay unique regardless of upstream data quality.
        id: `site-${index}`,
      }))
    : []

  const siteColumns: DataTableColumn<any>[] = [
    {
      key: 'siteName',
      title: '电站名称',
      width: 220,
      render: (row) => (
        <Text fontSize={12} color="$color" numberOfLines={2}>
          {row.siteName}
        </Text>
      ),
    },
    {
      key: 'installcapacity',
      title: '装机容量(kWp)',
      width: 130,
      render: (row) => (
        <Text fontSize={12} color="$color">
          {Number(row.installcapacity || 0).toFixed(2)}
        </Text>
      ),
    },
    {
      key: 'target',
      title: `${accuracy === 'YEAR' ? '全年' : '当月'}目标${modeLabel}(${unit})`,
      width: 140,
      render: (row) => (
        <Text fontSize={12} color="$color">
          {provinceTarget(row, metricMode)}
        </Text>
      ),
    },
    {
      key: 'current',
      title: `当前达成${modeLabel}(${unit})`,
      width: 140,
      render: (row) => (
        <Text fontSize={12} color="$color">
          {provinceCurrent(row, metricMode)}
        </Text>
      ),
    },
    {
      key: 'progress',
      title: '当前达成率',
      width: 110,
      render: (row) => (
        <Text
          fontSize={12}
          color={(Number(row.progressAsOfToday) >= 1 ? '$green10' : '$red10') as any}
        >
          {progressPercent(row.progressAsOfToday)}%
        </Text>
      ),
    },
  ]

  const productionMetrics = [
    {
      bg: '#E4E8FC',
      image: IMAGES.yearGoal,
      progress: null,
      title: '全年目标电量',
      ...toUnit(statistics.energyKwh),
    },
    {
      bg: '#FFE6EC',
      color: '#F379BA',
      image: IMAGES.year,
      progress: progressPercent(statistics.progressAsOfToday),
      title: '当年发电量',
      ...toUnit(statistics.energyKwhCurrentAsOfToday),
    },
    {
      bg: '#DCFCE7',
      image: IMAGES.monthGoal,
      progress: null,
      title: '当月目标电量',
      ...toUnit(statistics.energyKwhMonth),
    },
    {
      bg: '#FDF4EB',
      color: '#FEA047',
      image: IMAGES.month,
      progress: progressPercent(statistics.progressMonthAsOfToday),
      title: '当月发电量',
      ...toUnit(statistics.energyKwhMonthCurrentAsOfToday),
    },
  ]

  const exportCsv = async () => {
    const source = selectedProvince ? siteRows : provinceRows
    if (source.length === 0) return
    const headers = selectedProvince
      ? ['电站名称', '装机容量(kWp)', '目标满发(h)', '当前达成满发(h)', '达成率']
      : ['省份', '电站数量', '装机容量(kWp)', '目标满发(h)', '当前达成率']
    const rows = selectedProvince
      ? source.map((row) => [
          row.siteName,
          Number(row.installcapacity).toFixed(2),
          row.energyKwhAsOfTodayServiceHours,
          row.energyKwhCurrentAsOfTodayServiceHours,
          progressPercent(row.progressAsOfToday),
        ])
      : source.map((row) => [
          row.province,
          row.stationNum,
          Number(row.installcapacity).toFixed(2),
          row.energyKwhAsOfTodayServiceHours,
          progressPercent(row.progressAsOfToday),
        ])
    const content = [headers, ...rows]
      .map((line) => line.map((cell) => `"${cell ?? ''}"`).join(','))
      .join('\r\n')
    const filename = `${selectedProvince || '全国省市'}发电数据-${periodText}.csv`
    if (Platform.OS === 'web') {
      const blob = new Blob([`\uFEFF${content}`], { type: 'text/csv;charset=utf-8;' })
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = filename
      link.click()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
    } else {
      await Share.share({ message: content })
    }
  }

  return (
    <YStack gap={16} width="100%">
      <PageBreadcrumb pageTitle="国内首页" hideTitle />

      <YStack gap={16} width="100%">
        <XStack flexDirection={wide ? 'row' : 'column'} gap={16} width="100%">
          <XStack flex={wide ? 0 : 1} gap={16} minW={0} flexBasis={wide ? '36%' : undefined}>
            <MetricCard
              image={IMAGES.stations}
              label="电站数量"
              unit="个"
              value={String(statistics.stationNum ?? 0)}
            />
            <MetricCard
              image={IMAGES.capacity}
              label="装机容量"
              unit={toUnit(statistics.installcapacity, 0, ['kWp', 'MWp', 'GWp', 'TWp']).unit}
              value={toUnit(statistics.installcapacity, 0, ['kWp', 'MWp', 'GWp', 'TWp']).value}
            />
          </XStack>

          <XStack
            flex={1}
            gap={10}
            bg="$backgroundStrong"
            rounded={12}
            p={12}
            flexWrap={wide ? 'nowrap' : 'wrap'}
          >
            {productionMetrics.map((metric) => (
              <XStack key={metric.title} flex={1} minW={wide ? 150 : 240} items="center" gap={10}>
                <YStack
                  width={44}
                  height={44}
                  rounded={10}
                  items="center"
                  justify="center"
                  bg={metric.bg as any}
                >
                  <Image source={metric.image} style={{ width: 26, height: 26 }} contentFit="contain" />
                </YStack>
                <YStack gap={4} flex={1} minW={0}>
                  <Text fontSize={12} color="$gray10" numberOfLines={1}>
                    {metric.title}
                  </Text>
                  <XStack items="baseline" gap={3}>
                    <Text fontSize={18} fontWeight="600" color="$color">
                      {metric.value}
                    </Text>
                    <Text fontSize={11} color="$gray10">
                      {metric.unit}
                    </Text>
                  </XStack>
                  {metric.progress !== null ? (
                    <YStack gap={2}>
                      <ProgressBar percent={metric.progress} color="#F379BA" />
                      <Text fontSize={10} color="$gray10">
                        {metric.progress}%
                      </Text>
                    </YStack>
                  ) : null}
                </YStack>
              </XStack>
            ))}
          </XStack>
        </XStack>

        <XStack flexDirection={wide ? 'row' : 'column'} gap={16} width="100%" items="flex-start">
          <YStack
            flex={wide ? 1.55 : undefined}
            width="100%"
            bg="$backgroundStrong"
            rounded={12}
            borderWidth={1}
            borderColor="$borderColor"
            p={16}
            gap={12}
          >
            <XStack justify="space-between" items="center" gap={10} flexWrap="wrap">
              <Text fontSize={16} fontWeight="600" color="$color">
                全国省市发电看板
              </Text>
              <XStack gap={8} flexWrap="wrap" items="center">
                <Segmented
                  options={[
                    { label: '满发小时数', value: 'serviceHours' },
                    { label: '发电量', value: 'energyKwh' },
                  ]}
                  value={metricMode}
                  onChange={(value) => setMetricMode(value as 'energyKwh' | 'serviceHours')}
                />
                {accuracy === 'MONTH' ? (
                  <YStack width={104}>
                    <AppInput value={month} onChangeText={setMonth} placeholder="2026-10" />
                  </YStack>
                ) : null}
                <Segmented
                  options={[
                    { label: '年', value: 'YEAR' },
                    { label: '月', value: 'MONTH' },
                  ]}
                  value={accuracy}
                  onChange={(value) => setAccuracy(value as 'MONTH' | 'YEAR')}
                />
                <AppButton size="sm" onPress={() => void exportCsv()}>
                  导出
                </AppButton>
              </XStack>
            </XStack>

            {selectedProvince ? (
              <YStack gap={10}>
                <XStack justify="space-between" items="center" gap={10} flexWrap="wrap">
                  <XStack gap={6} items="center">
                    <Pressable onPress={() => setSelectedProvince(null)}>
                      <Text fontSize={13} color="$blue10">
                        全国
                      </Text>
                    </Pressable>
                    <Text fontSize={13} color="$gray10">
                      / {selectedProvince} · {periodText}
                    </Text>
                  </XStack>
                  <AppButton size="sm" variant="outline" onPress={() => setSelectedProvince(null)}>
                    返回全国
                  </AppButton>
                </XStack>
                <DataTable columns={siteColumns} rows={siteRows} />
              </YStack>
            ) : (
              <YStack gap={10}>
                <XStack flexWrap="wrap" gap={10} width="100%">
                  {pageRows.map((province) => (
                    <Pressable
                      key={province.province}
                      onPress={() => setSelectedProvince(province.province)}
                      style={{ flexGrow: 1, flexBasis: wide ? '31%' : '100%', minWidth: 220 }}
                    >
                      <YStack
                        rounded={10}
                        borderWidth={1}
                        borderColor="$borderColor"
                        p={12}
                        gap={6}
                        hoverStyle={{ bg: '$backgroundHover' }}
                      >
                        <XStack justify="space-between" items="center" gap={6}>
                          <Text fontSize={14} fontWeight="600" color="$color">
                            {province.province}
                          </Text>
                          <YStack px={6} py={1} rounded={999} bg="$blue2">
                            <Text fontSize={10} color="$blue10">
                              {province.stationNum}个
                            </Text>
                          </YStack>
                        </XStack>
                        <XStack justify="space-between">
                          <Text fontSize={11} color="$gray10">
                            装机容量
                          </Text>
                          <Text fontSize={11} color="$color">
                            {capacityText(province.installcapacity)}
                          </Text>
                        </XStack>
                        <XStack justify="space-between">
                          <Text fontSize={11} color="$gray10">
                            {accuracy === 'YEAR' ? '全年' : '当月'}目标{modeLabel}
                          </Text>
                          <Text fontSize={11} color="$color">
                            {provinceTarget(province, metricMode)} {unit}
                          </Text>
                        </XStack>
                        <XStack justify="space-between">
                          <Text fontSize={11} color="$gray10">
                            当前达成{modeLabel}
                          </Text>
                          <Text fontSize={11} color="$color">
                            {provinceCurrent(province, metricMode)} {unit}
                          </Text>
                        </XStack>
                        <XStack justify="space-between">
                          <Text fontSize={11} color="$gray10">
                            当前达成率
                          </Text>
                          <Text
                            fontSize={11}
                            color={(Number(province.progressAsOfToday) >= 1 ? '$green10' : '$red10') as any}
                          >
                            {progressPercent(province.progressAsOfToday)}%
                          </Text>
                        </XStack>
                        <ProgressBar
                          percent={progressPercent(province.progressAsOfToday)}
                          color="#14A0E1"
                        />
                      </YStack>
                    </Pressable>
                  ))}
                </XStack>

                {provincePages.length > 1 ? (
                  <XStack justify="center" items="center" gap={10}>
                    <AppButton
                      size="sm"
                      variant="outline"
                      disabled={currentPage === 0}
                      onPress={() => setPage((value) => Math.max(0, value - 1))}
                    >
                      上一页
                    </AppButton>
                    <XStack gap={4}>
                      {provincePages.map((_, index) => (
                        <Pressable key={index} onPress={() => setPage(index)}>
                          <YStack
                            width={8}
                            height={8}
                            rounded={999}
                            bg={index === currentPage ? '$blue9' : '$gray5'}
                          />
                        </Pressable>
                      ))}
                    </XStack>
                    <AppButton
                      size="sm"
                      variant="outline"
                      disabled={currentPage >= provincePages.length - 1}
                      onPress={() =>
                        setPage((value) => Math.min(provincePages.length - 1, value + 1))
                      }
                    >
                      下一页
                    </AppButton>
                  </XStack>
                ) : null}
              </YStack>
            )}
          </YStack>

          <YStack
            flex={1}
            width="100%"
            minW={0}
            bg="$backgroundStrong"
            rounded={12}
            borderWidth={1}
            borderColor="$borderColor"
            p={16}
            gap={12}
          >
            <XStack justify="space-between" items="center" gap={8} flexWrap="wrap">
              <Text fontSize={16} fontWeight="600" color="$color">
                运维经理看板
              </Text>
              <XStack gap={8} items="center">
                {accuracy === 'MONTH' ? (
                  <YStack width={100}>
                    <AppInput value={month} onChangeText={setMonth} placeholder="2026-10" />
                  </YStack>
                ) : null}
                <Segmented
                  options={[
                    { label: '年', value: 'YEAR' },
                    { label: '月', value: 'MONTH' },
                  ]}
                  value={accuracy}
                  onChange={(value) => setAccuracy(value as 'MONTH' | 'YEAR')}
                />
              </XStack>
            </XStack>

            <YStack gap={10}>
              {managerRows.map((manager) => {
                const total = Number(manager.normalTotal || 1)
                const funnel = [
                  ['优', manager.niceTotal, '#60D8AA'],
                  ['良', manager.goodTotal, '#37B4D1'],
                  ['中', manager.generalTotal, '#FFC371'],
                  ['可', manager.differenceTotal, '#FFA176'],
                  ['差', manager.noPowerGenerationTotal, '#FD716D'],
                ].map(([name, value, color]) => ({
                  color: color as string,
                  name: String(name),
                  proportion: Math.round((Number(value || 0) / total) * 1000) / 10,
                  value: Number(value || 0),
                }))

                return (
                  <XStack
                    key={manager.uuid ?? manager.id}
                    gap={12}
                    rounded={10}
                    borderWidth={1}
                    borderColor="$borderColor"
                    p={12}
                    flexWrap="wrap"
                  >
                    <YStack flex={1} minW={240} gap={8}>
                      <XStack gap={10} items="center">
                        <YStack
                          width={42}
                          height={42}
                          rounded={999}
                          bg="$blue2"
                          items="center"
                          justify="center"
                        >
                          <Text fontSize={13} fontWeight="700" color="$blue10">
                            {String(manager.fullName ?? '').slice(-2)}
                          </Text>
                        </YStack>
                        <YStack gap={4} flex={1} minW={0}>
                          <Text fontSize={15} fontWeight="600" color="$color">
                            {manager.fullName}
                          </Text>
                          <XStack gap={6} flexWrap="wrap">
                            <YStack px={6} py={1} rounded={999} bg="$gray3">
                              <Text fontSize={10} color="$gray11">
                                电站数量:{manager.stationNum}个
                              </Text>
                            </YStack>
                            <YStack px={6} py={1} rounded={999} bg="$gray3">
                              <Text fontSize={10} color="$gray11">
                                装机容量:{(Number(manager.installcapacity) / 1000).toFixed(2)} MWp
                              </Text>
                            </YStack>
                          </XStack>
                        </YStack>
                      </XStack>

                      <XStack justify="space-between" gap={6}>
                        <Text fontSize={11} color="$gray10">
                          {accuracy === 'YEAR' ? '全年' : '当月'}目标电量
                        </Text>
                        <Text fontSize={11} color="$color">
                          {energyText(manager.energyKwh)}
                        </Text>
                      </XStack>
                      <XStack justify="space-between" gap={6}>
                        <Text fontSize={11} color="$gray10">
                          当前目标电量
                        </Text>
                        <Text fontSize={11} color="$color">
                          {energyText(manager.energyKwhAsOfToday)}
                        </Text>
                      </XStack>
                      <XStack justify="space-between" gap={6}>
                        <Text fontSize={11} color="$gray10">
                          当前达成
                        </Text>
                        <Text fontSize={11} color="$color">
                          {energyText(manager.energyKwhCurrentAsOfToday)}
                        </Text>
                      </XStack>
                      <YStack gap={4}>
                        <XStack justify="space-between">
                          <Text fontSize={11} color="$gray10">
                            当前达成率
                          </Text>
                          <Text
                            fontSize={11}
                            color={
                              (Number(manager.progressAsOfToday) >= 1
                                ? '$green10'
                                : '$red10') as any
                            }
                          >
                            {progressPercent(manager.progressAsOfToday)}%
                          </Text>
                        </XStack>
                        <ProgressBar
                          percent={progressPercent(manager.progressAsOfToday)}
                          color={Number(manager.progressAsOfToday) >= 1 ? '#0BBCAA' : '#FE4F4F'}
                        />
                      </YStack>
                    </YStack>

                    <YStack width={230} minW={210} justify="center">
                      <FunnelChart items={funnel} />
                    </YStack>
                  </XStack>
                )
              })}
            </YStack>
          </YStack>
        </XStack>
      </YStack>
    </YStack>
  )
}
