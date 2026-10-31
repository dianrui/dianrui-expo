import { useWindowDimensions } from 'react-native'
import { Spinner, Text, XStack, YStack } from 'tamagui'

import { ChartCard } from '@/components/kit/ChartCard'
import { MetricGrid, type MetricGridItem } from '@/components/kit/MetricGrid'
import { useContainerWidth } from '@/components/useContainerWidth'
import type { DashboardDayStat, DashboardEnergyFlow } from '@/lib/api/station-dashboard'

/**
 * 电站看板 · 能量流动图（对照 aofeine-yz
 * `oam/powerstation/station-dashboard/index.vue` 的 `.energy-card`）。
 *
 * 参考页用绝对定位 + 百分比铺节点、三条虚线（光伏→逆变器、逆变器→电网、
 * 逆变器/电网中点→用电）。这里用同一套几何关系，但改成 flex 三段等分的
 * 「同构双行」：
 *
 *   第 1 行 [光伏] ─虚线─ [逆变器] ─虚线─ [电网]
 *                              │（虚线，落在逆变器/电网连线中点）
 *   第 2 行             [用电]（居中对齐到同一段中点）
 *
 * 两行共用 `[节点][flex][节点][flex][节点]` 的列宽，所以不用量像素也不会错位；
 * 节点宽度按实测宽度收敛，窄屏下自动收窄而不溢出卡片。
 */

type FlowNodeProps = {
  bg: string
  circle: number
  descs: string[]
  emoji: string
  name: string
  nameColor?: string
  percent?: string
  width: number
}

/** 参考页 `.energy-node`：圆形图标 + 百分比 + 名称 + 说明 */
function FlowNode({ bg, circle, descs, emoji, name, nameColor, percent, width }: FlowNodeProps) {
  return (
    <YStack items="center" width={width} gap={0}>
      <YStack
        width={circle}
        height={circle}
        rounded={999}
        items="center"
        justify="center"
        bg={bg as never}
      >
        <Text fontSize={Math.round(circle * 0.44)} lineHeight={Math.round(circle * 0.54)}>
          {emoji}
        </Text>
      </YStack>

      {percent ? (
        <Text mt={5} fontSize={13} lineHeight={18} color="$blue10">
          {percent}%
        </Text>
      ) : null}

      <Text
        mt={6}
        fontSize={14}
        lineHeight={20}
        color={(nameColor ?? '$gray10') as never}
        numberOfLines={1}
      >
        {name}
      </Text>

      {descs.map((line) => (
        <Text key={line} mt={5} fontSize={12} lineHeight={17} color="$gray9" numberOfLines={2}>
          {line}
        </Text>
      ))}
    </YStack>
  )
}

/**
 * 参考页 `.energy-wire`：一条横向虚线；`branch` 为第 2 段时再加一条向下的
 * 虚线（`.energy-wire--branch`），从横线中点垂直落到「用电」节点顶部。
 */
function FlowWire({ branch = false, top }: { branch?: boolean; top: number }) {
  return (
    <YStack flex={1} minW={24} position="relative">
      <YStack
        position="absolute"
        l={0}
        width="100%"
        t={top}
        borderTopWidth={2}
        borderStyle="dashed"
        borderColor="$green9"
      />

      {branch ? (
        <YStack
          position="absolute"
          l="50%"
          ml={-1}
          t={top}
          b={0}
          borderLeftWidth={2}
          borderStyle="dashed"
          borderColor="$green9"
        />
      ) : null}
    </YStack>
  )
}

/** 参考页 `(value ?? 0).toFixed(2)`：指标缺失时显示 0.00 而不是空 */
function fixed(value: unknown, digits = 2) {
  const parsed = Number(value)
  return (Number.isFinite(parsed) ? parsed : 0).toFixed(digits)
}

export type EnergyFlowCardProps = {
  dayStat: DashboardDayStat | null
  energy: DashboardEnergyFlow | null
  /** 能量流接口错误文案 */
  error?: null | string
  /** 首次加载中（只替换图形区，指标格仍按 0.00 占位） */
  loading?: boolean
}

export function EnergyFlowCard({ dayStat, energy, error, loading = false }: EnergyFlowCardProps) {
  const { width: windowWidth } = useWindowDimensions()
  const mobile = windowWidth < 768
  const { width: flowWidth, onLayout } = useContainerWidth()

  /** 参考页节点宽 160（手机 110）/ 圆 76（手机 60）；宽屏不够时按实测宽度收窄 */
  const available = flowWidth || (mobile ? 300 : 640)
  const nodeWidth = Math.max(78, Math.min(160, Math.floor((available - 48) / 3)))
  const circle = mobile ? 60 : 76
  const wireTop = circle / 2

  const powerPercent =
    energy && energy.installCapacity > 0
      ? ((energy.p / energy.installCapacity) * 100).toFixed(2)
      : '0.00'

  const kpis: MetricGridItem[] = [
    { label: '当日发电量', unit: 'kWh', value: fixed(dayStat?.actualElectricityGeneration) },
    { label: '当日有效利用时长', unit: 'h', value: fixed(dayStat?.effectiveHourUtilization) },
    { label: '当日理论发电量', unit: 'kWh', value: fixed(dayStat?.theoreticalPowerGeneration) },
    { label: '当日峰值日照小时数', unit: 'h', value: fixed(dayStat?.solarIrradiance) },
    { label: '当日PR值', unit: '%', value: fixed(dayStat?.pr) },
  ]

  return (
    <ChartCard title="能量流动图">
      {error ? (
        <Text fontSize={12} lineHeight={18} color="$red10">
          {`能量流加载失败：${error}`}
        </Text>
      ) : null}

      {loading ? (
        <XStack width="100%" items="center" justify="center" py={60}>
          <Spinner size="large" color="$color" />
        </XStack>
      ) : (
        <YStack width="100%" gap={0} onLayout={onLayout}>
          <XStack width="100%" items="stretch">
            <FlowNode
              bg="$blue3"
              circle={circle}
              descs={[
                `直流功率：${fixed(energy?.p)}kw`,
                `装机容量：${fixed(energy?.installCapacity)}kWp`,
              ]}
              emoji="🔆"
              name="光伏板组件"
              percent={powerPercent}
              width={nodeWidth}
            />

            <FlowWire top={wireTop} />

            <FlowNode
              bg="$green5"
              circle={circle}
              descs={[`直流功率：${fixed(energy?.pdc)}kw`]}
              emoji="⚡"
              name="逆变器"
              width={nodeWidth}
            />

            <FlowWire branch top={wireTop} />

            <FlowNode
              bg="$blue2"
              circle={circle}
              descs={[]}
              emoji="🏭"
              name="电网"
              width={nodeWidth}
            />
          </XStack>

          {/* 第二行复用第一行的列宽：[节点][flex][节点][flex][节点] */}
          <XStack width="100%" items="flex-start">
            <YStack width={nodeWidth} />
            <YStack flex={1} minW={24} />
            <YStack width={nodeWidth} />
            <YStack flex={1} minW={24} items="center">
              <FlowNode
                bg="$red5"
                circle={circle}
                descs={[]}
                emoji="💡"
                name="用电"
                nameColor="$red10"
                width={nodeWidth}
              />
            </YStack>
            <YStack width={nodeWidth} />
          </XStack>
        </YStack>
      )}

      <MetricGrid
        divider
        gap={mobile ? 14 : 8}
        items={kpis}
        minCellWidth={mobile ? 120 : 104}
        mobileColumns={2}
        unitPlacement="below"
      />
    </ChartCard>
  )
}
