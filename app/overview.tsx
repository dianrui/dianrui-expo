import { Image } from 'expo-image'
import { Redirect, router } from 'expo-router'
import { useFonts } from 'expo-font'
import { Flame, Trees, Wind } from 'lucide-react-native'
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import {
  Animated,
  Easing,
  ImageBackground,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native'
import Svg, { Defs, G, LinearGradient, Path, Rect, Stop, Text as SvgText } from 'react-native-svg'

import { useAuth } from '@/context/AuthContext'
import {
  getEnergyMonth,
  getOverviewTotals,
  getPowerList,
  getProvinceStats,
  getRealtimePower,
  type EnergyMonthRow,
  type OverviewTotals,
  type PowerRow,
  type ProvinceStat,
  type RankRow,
  type RealtimePower,
} from '@/lib/api/overview'
import { PROVINCE_POINTS } from '@/lib/overview/projection'
import {
  SNAPSHOT_ENERGY_MONTH,
  SNAPSHOT_OVERSEAS,
  SNAPSHOT_POWER_LIST,
  SNAPSHOT_PROVINCES,
  SNAPSHOT_RANK_CITY,
  SNAPSHOT_RANK_PROVINCE,
  SNAPSHOT_REALTIME,
  SNAPSHOT_TOTALS,
} from '@/lib/overview/snapshot'

/* -------------------------------------------------------------------------- */
/* 设计稿常量：原站 1920×1080，内部一律用设计像素，外层整体缩放                  */
/* -------------------------------------------------------------------------- */

const DESIGN_W = 1920
const DESIGN_H = 1080
const HEADER_H = 72
const MAIN_H = 970
const BG = require('@/assets/dashboard/bg.jpg')
const CENTER_MAP = require('@/assets/dashboard/centerMap.png')
const MARKER = require('@/assets/dashboard/marker.png')
const HEADER_FRAME = require('@/assets/dashboard/header-frame.png')
const PANEL_SPRITE = require('@/assets/dashboard/panel-sprite.png')
const TITLE_BAR = require('@/assets/dashboard/title-bar.png')
const TILE_IMAGES = [
  require('@/assets/dashboard/item1.png'),
  require('@/assets/dashboard/item2.png'),
  require('@/assets/dashboard/item3.png'),
  require('@/assets/dashboard/item4.png'),
]

const CYAN = '#11fffe'
const LINE = 'rgba(35, 206, 253, 0.3)'
const AXIS_TEXT = '#8fc8ef'
const TILE_COLORS = ['#19ffc1', '#ffa73f', '#ff6868', '#a7b5de']

/** 面板边框序列帧：75 帧、8 列 10 行拼成的雪碧图（原站是 75 张 PNG 逐帧 drawImage） */
const SPRITE_COLS = 8
const SPRITE_ROWS = 10
const SPRITE_FRAMES = 75
const FRAME_MS = 80

/* -------------------------------------------------------------------------- */
/* 序列帧时钟：一个定时器 + 订阅，避免 6 个面板各开一个 interval                  */
/* -------------------------------------------------------------------------- */

let spriteFrame = 0
let spriteTimer: ReturnType<typeof setInterval> | null = null
const spriteListeners = new Set<() => void>()

function subscribeSprite(listener: () => void) {
  spriteListeners.add(listener)
  if (!spriteTimer) {
    spriteTimer = setInterval(() => {
      spriteFrame = (spriteFrame + 1) % SPRITE_FRAMES
      spriteListeners.forEach((fn) => fn())
    }, FRAME_MS)
  }
  return () => {
    spriteListeners.delete(listener)
    if (spriteListeners.size === 0 && spriteTimer) {
      clearInterval(spriteTimer)
      spriteTimer = null
    }
  }
}

const getSpriteFrame = () => spriteFrame

/* -------------------------------------------------------------------------- */
/* 工具                                                                        */
/* -------------------------------------------------------------------------- */

const number = (value: unknown) => {
  const n = Number(value)
  return Number.isFinite(n) ? n : 0
}

/** 与原站 pE 一致：1000 进制进位换单位 */
function unitize(value: unknown, decimals = 2, units = ['kWh', 'MWh', 'GWh', 'TWh'], round = false) {
  let n = number(value)
  let i = 0
  while (Math.abs(n) >= 1000 && i < units.length - 1) {
    n /= 1000
    i += 1
  }
  const factor = 10 ** decimals
  const fixed = round ? Math.round(n * factor) : Math.trunc(n * factor)
  return { value: fixed / factor, unit: units[i] }
}

function pad(n: number) {
  return n < 10 ? `0${n}` : String(n)
}

function today() {
  const now = new Date()
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
}

/* -------------------------------------------------------------------------- */
/* 动效基础件                                                                   */
/* -------------------------------------------------------------------------- */

type RevealProps = {
  children: React.ReactNode
  delay?: number
  /** 进场方向：left / right / top / scale */
  from?: 'left' | 'right' | 'scale' | 'top'
  style?: object
}

/** 入场动画：对应原站 WOW.js + Animate.css 的 fadeInLeft / fadeInRight / bounceIn */
function Reveal({ children, delay = 0, from = 'left', style }: RevealProps) {
  const progress = useRef(new Animated.Value(0)).current

  useEffect(() => {
    Animated.timing(progress, {
      delay,
      duration: from === 'scale' ? 700 : 800,
      easing: Easing.out(Easing.cubic),
      toValue: 1,
      useNativeDriver: true,
    }).start()
  }, [delay, from, progress])

  const translateX = progress.interpolate({
    inputRange: [0, 1],
    outputRange: [from === 'left' ? -48 : from === 'right' ? 48 : 0, 0],
  })
  const translateY = progress.interpolate({
    inputRange: [0, 1],
    outputRange: [from === 'top' ? -24 : 0, 0],
  })
  const scale = progress.interpolate({
    inputRange: [0, 0.6, 1],
    outputRange: from === 'scale' ? [0.6, 1.06, 1] : [1, 1, 1],
  })

  return (
    <Animated.View style={[style, { opacity: progress, transform: [{ translateX }, { translateY }, { scale }] }]}>
      {children}
    </Animated.View>
  )
}

/** 数字滚动：0-9 数字列做 slot 位移（原站 numberAnimation 的等价实现） */
function RollingDigit({ digit, size }: { digit: number; size: number }) {
  const anim = useRef(new Animated.Value(0)).current

  useEffect(() => {
    Animated.timing(anim, {
      duration: 1500,
      easing: Easing.out(Easing.cubic),
      toValue: Math.max(0, Math.min(9, digit)),
      useNativeDriver: true,
    }).start()
  }, [anim, digit])

  const translateY = anim.interpolate({ inputRange: [0, 9], outputRange: [0, -9 * size] })

  return (
    <View style={{ height: size, overflow: 'hidden', width: size * 0.62 }}>
      <Animated.View style={{ transform: [{ translateY }] }}>
        {Array.from({ length: 10 }, (_, i) => (
          <Text key={i} style={[styles.digitText, { fontSize: size * 0.94, height: size, lineHeight: size }]}>
            {i}
          </Text>
        ))}
      </Animated.View>
    </View>
  )
}

function RollingNumber({ size = 34, unit, value }: { size?: number; unit: string; value: number }) {
  const text = value.toFixed(2)
  return (
    <View style={styles.rollingRow}>
      {text.split('').map((ch, index) =>
        ch === '.' ? (
          <Text key={`dot-${index}`} style={[styles.rollingDot, { fontSize: size }]}>
            .
          </Text>
        ) : (
          <RollingDigit digit={Number(ch)} key={`d-${index}`} size={size} />
        ),
      )}
      <Text style={[styles.rollingUnit, { fontSize: size * 0.48 }]}>{unit}</Text>
    </View>
  )
}

/** 排名进度条：宽度从 0 撑开 */
function GrowthBar({ percent }: { percent: number }) {
  const anim = useRef(new Animated.Value(0)).current

  useEffect(() => {
    Animated.timing(anim, {
      delay: 250,
      duration: 1200,
      easing: Easing.out(Easing.cubic),
      toValue: percent,
      useNativeDriver: false,
    }).start()
  }, [anim, percent])

  return (
    <View style={styles.rankBarTrack}>
      <Animated.View
        style={[
          styles.rankBarFill,
          {
            width: anim.interpolate({ inputRange: [0, 100], outputRange: ['0%', '100%'] }),
          },
        ]}
      />
    </View>
  )
}

/** 社会贡献的光环：原站是 Lottie 的旋转描边环 */
function HonorRing({ children }: { children: React.ReactNode }) {
  const spin = useRef(new Animated.Value(0)).current

  useEffect(() => {
    const loop = Animated.loop(
      Animated.timing(spin, {
        duration: 2000,
        easing: Easing.linear,
        toValue: 1,
        useNativeDriver: true,
      }),
    )
    loop.start()
    return () => loop.stop()
  }, [spin])

  const rotate = spin.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] })

  return (
    <View style={styles.honorRingBox}>
      <Animated.View style={[styles.honorRingSpinner, { transform: [{ rotate }] }]} />
      <View style={styles.honorRingInner}>{children}</View>
    </View>
  )
}

/** 面板边框：雪碧图逐帧（原站是 75 张 PNG 的 canvas 序列帧） */
function PanelFrame({ height, width }: { height: number; width: number }) {
  const frame = useSyncExternalStore(subscribeSprite, getSpriteFrame, getSpriteFrame)
  const col = frame % SPRITE_COLS
  const row = Math.floor(frame / SPRITE_COLS)

  return (
    <View pointerEvents="none" style={[styles.panelFrameClip, { height, width }]}>
      <Image
        contentFit="fill"
        source={PANEL_SPRITE}
        style={{
          height: height * SPRITE_ROWS,
          transform: [{ translateX: -col * width }, { translateY: -row * height }],
          width: width * SPRITE_COLS,
        }}
      />
    </View>
  )
}

/* -------------------------------------------------------------------------- */
/* 图表：折线面积 / 柱状（react-native-svg 手绘，配色照抄 G2Plot 配置）           */
/* -------------------------------------------------------------------------- */

type AreaChartProps = {
  data: number[]
  height: number
  labels: string[]
  width: number
}

function AreaChart({ data, height, labels, width }: AreaChartProps) {
  const padL = 78
  const padR = 14
  const padT = 26
  const padB = 28
  const innerW = Math.max(1, width - padL - padR)
  const innerH = Math.max(1, height - padT - padB)
  const max = Math.max(1, ...data)
  const step = data.length > 1 ? innerW / (data.length - 1) : innerW

  const points = data.map((v, i) => [padL + i * step, padT + innerH - (v / max) * innerH] as const)
  const line = points.map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`).join(' ')
  const area = `${line} L${padL + innerW},${padT + innerH} L${padL},${padT + innerH} Z`

  const yTicks = [0, 0.25, 0.5, 0.75, 1].map((t) => (max * t) | 0)
  const labelStep = Math.max(1, Math.round(data.length / 8))

  return (
    <Svg height={height} width={width}>
      <Defs>
        <LinearGradient id="areaFill" x1="0" x2="0" y1="0" y2="1">
          <Stop offset="0" stopColor="#35cefd" stopOpacity="0.55" />
          <Stop offset="1" stopColor="#1680b7" stopOpacity="0.04" />
        </LinearGradient>
      </Defs>
      {yTicks.map((tick, i) => {
        const y = padT + innerH - (i / (yTicks.length - 1)) * innerH
        return (
          <G key={`g${tick}`}>
            <Path d={`M${padL},${y} L${padL + innerW},${y}`} stroke={LINE} strokeWidth={1} />
            <SvgText fill={AXIS_TEXT} fontSize={11} textAnchor="end" x={padL - 8} y={y + 4}>
              {String(tick)}
            </SvgText>
          </G>
        )
      })}
      {labels.map((label, i) => {
        if (i % labelStep !== 0) return null
        return (
          <SvgText
            fill={AXIS_TEXT}
            fontSize={11}
            key={`x-${label}-${i}`}
            textAnchor="middle"
            x={padL + i * step}
            y={padT + innerH + 16}
          >
            {label}
          </SvgText>
        )
      })}
      <Path d={area} fill="url(#areaFill)" />
      <Path d={line} fill="none" stroke="#35cefd" strokeWidth={1.6} />
    </Svg>
  )
}

type BarChartProps = {
  data: number[]
  height: number
  labels: string[]
  width: number
}

function BarChart({ data, height, labels, width }: BarChartProps) {
  const padL = 64
  const padR = 14
  const padT = 24
  const padB = 26
  const innerW = Math.max(1, width - padL - padR)
  const innerH = Math.max(1, height - padT - padB)
  const max = Math.max(1, ...data)
  const slot = innerW / Math.max(1, data.length)
  const barW = Math.max(4, slot * 0.55)
  const yTicks = [0, 0.25, 0.5, 0.75, 1].map((t) => (max * t) | 0)

  return (
    <Svg height={height} width={width}>
      <Defs>
        <LinearGradient id="barFill" x1="0" x2="0" y1="0" y2="1">
          <Stop offset="0" stopColor="#35cefd" stopOpacity="1" />
          <Stop offset="1" stopColor="#1680b7" stopOpacity="0.35" />
        </LinearGradient>
      </Defs>
      {yTicks.map((tick, i) => {
        const y = padT + innerH - (i / (yTicks.length - 1)) * innerH
        return (
          <G key={`bar-tick-${tick}`}>
            <Path d={`M${padL},${y} L${padL + innerW},${y}`} stroke={LINE} strokeWidth={1} />
            <SvgText fill={AXIS_TEXT} fontSize={11} textAnchor="end" x={padL - 8} y={y + 4}>
              {String(tick)}
            </SvgText>
          </G>
        )
      })}
      {data.map((v, i) => {
        const h = Math.max(1, (v / max) * innerH)
        return (
          <Rect
            fill="url(#barFill)"
            height={h}
            key={`bar-${i}`}
            width={barW}
            x={padL + i * slot + (slot - barW) / 2}
            y={padT + innerH - h}
          />
        )
      })}
      {labels.map((label, i) =>
        i % Math.max(1, Math.ceil(labels.length / 6)) === 0 ? (
          <SvgText
            fill={AXIS_TEXT}
            fontSize={11}
            key={`bx-${i}`}
            textAnchor="middle"
            x={padL + i * slot + slot / 2}
            y={padT + innerH + 16}
          >
            {label}
          </SvgText>
        ) : null,
      )}
    </Svg>
  )
}

/* -------------------------------------------------------------------------- */
/* 面板                                                                        */
/* -------------------------------------------------------------------------- */

type PanelProps = {
  children: React.ReactNode
  desc?: string
  height: number
  title: string
  width?: number
}

function Panel({ children, desc, height, title, width = 402 }: PanelProps) {
  return (
    <View style={[styles.panel, { height, width }]}>
      <PanelFrame height={height} width={width} />
      <View style={styles.panelBody}>
        <View style={styles.panelTitleRow}>
          <Text style={styles.panelTitle}>{title}</Text>
          <Image contentFit="fill" source={TITLE_BAR} style={styles.panelTitleBar} />
          {desc ? <Text style={styles.panelDesc}>{desc}</Text> : null}
        </View>
        <View style={styles.panelContent}>{children}</View>
      </View>
    </View>
  )
}

/* -------------------------------------------------------------------------- */
/* 页面                                                                        */
/* -------------------------------------------------------------------------- */

export default function PhotovoltaicsOverview() {
  const { status, user } = useAuth()
  const { height: winH, width: winW } = useWindowDimensions()
  useFonts({
    DIN: require('@/assets/dashboard/fonts/DIN-Medium.otf'),
    DINBold: require('@/assets/dashboard/fonts/DIN-Bold.otf'),
    PangMen: require('@/assets/dashboard/fonts/PangMenZhengDao.ttf'),
    YouSheTitle: require('@/assets/dashboard/fonts/YouSheBiaoTiHei.ttf'),
  })

  const [clock, setClock] = useState(() => new Date())
  const [realtime, setRealtime] = useState<RealtimePower>(SNAPSHOT_REALTIME)
  const [totals, setTotals] = useState<OverviewTotals>(SNAPSHOT_TOTALS)
  const [provinces, setProvinces] = useState<ProvinceStat[]>(SNAPSHOT_PROVINCES)
  const [energyMonth, setEnergyMonth] = useState<EnergyMonthRow[]>(SNAPSHOT_ENERGY_MONTH)
  const [powerList, setPowerList] = useState<PowerRow[]>(SNAPSHOT_POWER_LIST)
  const [rankTab, setRankTab] = useState<'city' | 'province'>('province')
  const [isLive, setIsLive] = useState(false)

  const scale = Math.min(winW / DESIGN_W, winH / DESIGN_H)

  useEffect(() => {
    const timer = setInterval(() => setClock(new Date()), 1000)
    return () => clearInterval(timer)
  }, [])

  const loadRealtime = useCallback(async () => {
    try {
      const data = await getRealtimePower()
      if (data) {
        setRealtime(data)
        setIsLive(true)
      }
    } catch {
      setIsLive(false)
    }
  }, [])

  const loadCharts = useCallback(async () => {
    const date = today()
    const [em, pl] = await Promise.allSettled([getEnergyMonth(date), getPowerList(date)])
    if (em.status === 'fulfilled' && Array.isArray(em.value) && em.value.length) setEnergyMonth(em.value)
    if (pl.status === 'fulfilled' && Array.isArray(pl.value) && pl.value.length) setPowerList(pl.value)
  }, [])

  const loadProvinces = useCallback(async () => {
    try {
      const data = await getProvinceStats()
      if (Array.isArray(data) && data.length) setProvinces(data)
    } catch {
      /* 保留快照 */
    }
  }, [])

  useEffect(() => {
    if (status !== 'signedIn') return
    let cancelled = false

    const date = today()
    Promise.allSettled([
      getRealtimePower(),
      getOverviewTotals(),
      getProvinceStats(),
      getEnergyMonth(date),
      getPowerList(date),
    ]).then((results) => {
      if (cancelled) return
      const [rt, tt, pv, em, pl] = results
      if (rt.status === 'fulfilled' && rt.value) {
        setRealtime(rt.value)
        setIsLive(true)
      }
      if (tt.status === 'fulfilled' && tt.value) setTotals(tt.value)
      if (pv.status === 'fulfilled' && Array.isArray(pv.value) && pv.value.length) setProvinces(pv.value)
      if (em.status === 'fulfilled' && Array.isArray(em.value) && em.value.length) setEnergyMonth(em.value)
      if (pl.status === 'fulfilled' && Array.isArray(pl.value) && pl.value.length) setPowerList(pl.value)
    })

    // 原站刷新节奏：实时功率 2.5 分钟、图表 5 分钟、省份 30 分钟
    const realtimeTimer = setInterval(loadRealtime, 2.5 * 60 * 1000)
    const chartTimer = setInterval(loadCharts, 5 * 60 * 1000)
    const provinceTimer = setInterval(loadProvinces, 30 * 60 * 1000)

    return () => {
      cancelled = true
      clearInterval(realtimeTimer)
      clearInterval(chartTimer)
      clearInterval(provinceTimer)
    }
  }, [loadCharts, loadProvinces, loadRealtime, status])

  const kpi = useMemo(
    () => [
      { label: '总', value: realtime.grossPowerGeneration },
      { label: '年', value: realtime.annualPowerGeneration },
      { label: '月', value: realtime.monthlyPowerGeneration },
      { label: '日', value: realtime.dailyPowerGeneration },
    ],
    [realtime],
  )

  const realtimePower = useMemo(() => unitize(realtime.power, 2, ['W', 'kW', 'MW', 'GW'], true), [realtime.power])

  const tiles = useMemo(
    () => [
      { label: '电站数量', suffix: '', value: number(totals.stationsNum) },
      { label: '逆变器数量', suffix: '', value: number(totals.inverterNum) },
      { label: '装机容量', suffix: 'MWp', value: number(totals.totalInstallcapacity) },
      { label: '运行天数', suffix: '', value: number(totals.day) },
    ],
    [totals],
  )

  const rankRows: RankRow[] = useMemo(() => {
    const rows = rankTab === 'province' ? SNAPSHOT_RANK_PROVINCE : SNAPSHOT_RANK_CITY
    return rows.slice().sort((a, b) => number(b.value) - number(a.value))
  }, [rankTab])
  const rankMax = Math.max(1, ...rankRows.map((row) => number(row.value)))

  const overseas = SNAPSHOT_OVERSEAS
  const overseasTotal = overseas.reduce((sum, row) => sum + number(row.installcapacity), 0)

  const honor = useMemo(() => {
    const total = number(realtime.grossPowerGeneration)
    return [
      { Icon: Wind, label: 'CO₂ 减排量', unit: '万吨', value: (total * 0.475) / 1e3 / 1e4 },
      { Icon: Flame, label: '节约标准煤', unit: '万吨', value: (total * 0.4) / 1e3 / 1e4 },
      { Icon: Trees, label: '等效种植树量', unit: '万棵', value: (total * 0.475) / 18.3 / 40 / 1e4 },
    ]
  }, [realtime.grossPowerGeneration])

  const provinceMarkers = useMemo(() => {
    return PROVINCE_POINTS.map((point) => {
      const hit = provinces.find((row) => String(row.province ?? '').includes(point.name))
      return hit && number(hit.stationNumber) > 0 ? { ...point, count: Math.round(number(hit.stationNumber)) } : null
    }).filter((item): item is NonNullable<typeof item> => item !== null)
  }, [provinces])

  if (status === 'loading') return null
  if (status === 'signedOut') return <Redirect href="/signin" />

  return (
    <View style={styles.root}>
      <View style={[styles.stage, { transform: [{ scale }] }]}>
        <ImageBackground source={BG} style={styles.stageInner}>
          {/* 顶部：原站是 90 帧序列帧画在 72px 高的 canvas 上，这里取首帧做静态底板 */}
          <View style={styles.header}>
            <Image contentFit="fill" source={HEADER_FRAME} style={styles.headerFrame} />
            <Reveal from="top" style={styles.headerLeft}>
              <Pressable accessibilityLabel="返回" onPress={() => router.back()} style={styles.headerLeftInner}>
                <Image contentFit="contain" source={require('@/assets/images/logo.png')} style={styles.logo} />
                <Text numberOfLines={1} style={styles.userName}>
                  {user?.fullName ?? '演示用户'}
                </Text>
              </Pressable>
            </Reveal>
            <Reveal delay={100} from="top" style={styles.headerCenter}>
              <Text style={styles.headerTitle}>智慧能源管理平台</Text>
            </Reveal>
            <Reveal delay={200} from="top" style={styles.headerRight}>
              <Text style={styles.headerTime}>
                {`${clock.getFullYear()}-${pad(clock.getMonth() + 1)}-${pad(clock.getDate())}`}
              </Text>
              <Text style={styles.headerTime}>
                {`${pad(clock.getHours())}:${pad(clock.getMinutes())}:${pad(clock.getSeconds())}`}
              </Text>
              <View style={[styles.liveTag, { borderColor: isLive ? '#19ffc1' : '#5b7ba3' }]}>
                <View style={[styles.liveDot, { backgroundColor: isLive ? '#19ffc1' : '#5b7ba3' }]} />
                <Text style={[styles.liveText, { color: isLive ? '#19ffc1' : '#5b7ba3' }]}>
                  {isLive ? '实时' : '快照'}
                </Text>
              </View>
            </Reveal>
          </View>

          {/* 主体三栏 */}
          <View style={styles.main}>
            {/* 左栏 */}
            <View style={styles.colLeft}>
              <Reveal delay={120} from="left" style={{ height: 310 }}>
                <Panel height={310} title="发电功率" desc={`实时功率 ${realtimePower.value.toFixed(2)}${realtimePower.unit}`}>
                  <AreaChart
                    data={powerList.map((row) => number(row.actualPower))}
                    height={244}
                    labels={powerList.map((row) => String(row.time ?? '').slice(11, 16))}
                    width={362}
                  />
                </Panel>
              </Reveal>
              <Reveal delay={220} from="left" style={{ height: 310 }}>
                <Panel height={310} title="发电量历史">
                  <BarChart
                    data={energyMonth.map((row) => number(row.energyKwh))}
                    height={244}
                    labels={energyMonth.map((row) => String(row.time ?? '').slice(5, 10) || '—')}
                    width={362}
                  />
                </Panel>
              </Reveal>
              <Reveal delay={320} from="left" style={{ height: 310 }}>
                <Panel height={310} desc={`装机容量 ${overseasTotal.toFixed(2)}KWp`} title="海外电站">
                  <View style={styles.table}>
                    <View style={styles.tableHead}>
                      <Text style={[styles.th, styles.cellName]}>电站名称</Text>
                      <Text style={[styles.th, styles.cellCapacity]}>装机容量</Text>
                    </View>
                    <ScrollView showsVerticalScrollIndicator={false} style={styles.tableBody}>
                      {overseas.map((row) => (
                        <View key={row.name} style={styles.tableRow}>
                          <Text numberOfLines={1} style={[styles.td, styles.cellName]}>
                            {row.name}
                          </Text>
                          <Text style={[styles.td, styles.cellCapacity]}>
                            {`${number(row.installcapacity).toFixed(2)}kWp`}
                          </Text>
                        </View>
                      ))}
                    </ScrollView>
                  </View>
                </Panel>
              </Reveal>
            </View>

            {/* 中栏：KPI + 地图 */}
            <View style={styles.colCenter}>
              <View style={styles.kpiRow}>
                {kpi.map((item) => {
                  const packed = unitize(item.value)
                  return (
                    <View key={item.label} style={styles.kpiItem}>
                      <Text style={styles.kpiTitle}>
                        <Text style={styles.kpiTitleStrong}>{item.label}</Text>
                        发电量
                      </Text>
                      <RollingNumber unit={packed.unit} value={packed.value} />
                    </View>
                  )
                })}
              </View>

              <View style={styles.mapBox}>
                <Image contentFit="fill" source={CENTER_MAP} style={styles.mapImage} />
                {provinceMarkers.map((point) => (
                  <View
                    key={point.name}
                    style={[styles.marker, { left: `${point.fx * 100}%`, top: `${point.fy * 100}%` }]}
                  >
                    <Image contentFit="fill" source={MARKER} style={styles.markerBadge} />
                    <Text style={styles.markerNum}>{point.count}</Text>
                    <Text style={styles.markerName}>{point.name}</Text>
                  </View>
                ))}
              </View>
            </View>

            {/* 右栏 */}
            <View style={styles.colRight}>
              <Reveal delay={200} from="right" style={{ height: 285 }}>
                <Panel height={285} title="电站概览">
                  <View style={styles.tiles}>
                    {tiles.map((tile, index) => (
                      <Reveal delay={500 + index * 300} from="scale" key={tile.label} style={styles.tileWrap}>
                        <View style={styles.tile}>
                          <Image contentFit="contain" source={TILE_IMAGES[index]} style={styles.tileBg} />
                          <Text style={[styles.tileValue, { color: TILE_COLORS[index] }]}>
                            {tile.label === '装机容量' ? tile.value.toFixed(2) : Math.round(tile.value)}
                          </Text>
                          <Text style={styles.tileLabel}>
                            {tile.label}
                            {tile.suffix ? ` ${tile.suffix}` : ''}
                          </Text>
                        </View>
                      </Reveal>
                    ))}
                  </View>
                </Panel>
              </Reveal>

              <Reveal delay={280} from="right" style={{ height: 415 }}>
                <Panel height={415} title="年满发小时数排名">
                  <View style={styles.rankTabs}>
                    {(['province', 'city'] as const).map((key) => (
                      <Pressable
                        key={key}
                        onPress={() => setRankTab(key)}
                        style={[styles.rankTab, rankTab === key && styles.rankTabActive]}
                      >
                        <Text style={[styles.rankTabText, rankTab === key && styles.rankTabTextActive]}>
                          {key === 'province' ? '按省排名' : '按市排名'}
                        </Text>
                      </Pressable>
                    ))}
                    <Text style={styles.rankSort}>⇅</Text>
                  </View>
                  <ScrollView showsVerticalScrollIndicator={false} style={styles.rankList}>
                    {rankRows.map((row) => (
                      <View key={`${row.rankName}-${row.value}`} style={styles.rankRow}>
                        <Text numberOfLines={1} style={styles.rankTitle}>
                          {`${row.rankName ?? ''}（容量：${number(row.installCapacity).toFixed(2)}MWp）`}
                        </Text>
                        <View style={styles.rankBarRow}>
                          <GrowthBar percent={Math.max(2, (number(row.value) / rankMax) * 100)} />
                          <Text style={styles.rankValue}>{`${Math.round(number(row.value))}h`}</Text>
                        </View>
                      </View>
                    ))}
                  </ScrollView>
                </Panel>
              </Reveal>

              <Reveal delay={360} from="right" style={{ height: 230 }}>
                <Panel height={230} title="社会贡献">
                  <View style={styles.honor}>
                    {honor.map((item) => (
                      <View key={item.label} style={styles.honorItem}>
                        <HonorRing>
                          <item.Icon color="#32beff" size={20} strokeWidth={1.5} />
                        </HonorRing>
                        <Text style={styles.honorLabel}>{item.label}</Text>
                        <Text style={styles.honorValue}>
                          <Text style={styles.honorNumber}>{item.value.toFixed(2)}</Text>
                          {` ${item.unit}`}
                        </Text>
                      </View>
                    ))}
                  </View>
                </Panel>
              </Reveal>
            </View>
          </View>
        </ImageBackground>
      </View>
    </View>
  )
}

/* -------------------------------------------------------------------------- */
/* 样式                                                                        */
/* -------------------------------------------------------------------------- */

const styles = StyleSheet.create({
  root: {
    alignItems: 'center',
    backgroundColor: '#020b1c',
    flex: 1,
    justifyContent: 'center',
  },
  stage: {
    height: DESIGN_H,
    width: DESIGN_W,
  },
  stageInner: {
    height: DESIGN_H,
    width: DESIGN_W,
  },

  /* 顶部 */
  header: {
    alignItems: 'center',
    flexDirection: 'row',
    height: HEADER_H,
    justifyContent: 'space-between',
    paddingHorizontal: 30,
    position: 'relative',
  },
  headerFrame: {
    height: HEADER_H,
    left: 0,
    position: 'absolute',
    top: 0,
    width: DESIGN_W,
  },
  headerLeft: {
    width: 560,
  },
  headerLeftInner: {
    alignItems: 'center',
    flexDirection: 'row',
  },
  logo: {
    height: 30,
    width: 30,
  },
  userName: {
    color: '#ffffff',
    fontFamily: 'PangMen',
    fontSize: 17,
    marginLeft: 8,
  },
  headerCenter: {
    alignItems: 'center',
    width: 800,
  },
  headerTitle: {
    color: '#ffffff',
    fontFamily: 'YouSheTitle',
    fontSize: 48,
    textAlign: 'center',
    textShadowColor: '#0297fa',
    textShadowRadius: 18,
  },
  headerRight: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 12,
    justifyContent: 'flex-end',
    width: 520,
  },
  headerTime: {
    color: '#ffffff',
    fontSize: 14,
    fontWeight: '500',
  },
  liveTag: {
    alignItems: 'center',
    borderRadius: 3,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 4,
    paddingHorizontal: 6,
    paddingVertical: 1,
  },
  liveDot: {
    borderRadius: 3,
    height: 5,
    width: 5,
  },
  liveText: {
    fontSize: 11,
  },

  /* 主体 */
  main: {
    flexDirection: 'row',
    height: MAIN_H,
    justifyContent: 'space-between',
    paddingHorizontal: 20,
  },
  colLeft: {
    height: MAIN_H,
    justifyContent: 'space-between',
    width: 402,
  },
  colCenter: {
    height: MAIN_H,
    position: 'relative',
    width: 1036,
  },
  colRight: {
    gap: 12,
    height: MAIN_H,
    width: 402,
  },

  /* 面板 */
  panel: {
    position: 'relative',
  },
  panelFrameClip: {
    left: 0,
    overflow: 'hidden',
    position: 'absolute',
    top: 0,
  },
  panelBody: {
    flex: 1,
  },
  panelTitleRow: {
    alignItems: 'flex-start',
    flexDirection: 'row',
    height: 32,
    justifyContent: 'space-between',
    marginTop: 20,
    paddingHorizontal: 30,
    position: 'relative',
  },
  panelTitle: {
    color: '#eaf8ff',
    fontSize: 21,
    fontWeight: '700',
    letterSpacing: 1,
    textShadowColor: 'rgba(53, 189, 255, 0.85)',
    textShadowOffset: { height: 0, width: 0 },
    textShadowRadius: 6,
  },
  panelTitleBar: {
    height: 16,
    left: 0,
    opacity: 0.8,
    position: 'absolute',
    top: 12,
    width: '100%',
  },
  panelDesc: {
    color: '#b9e6ff',
    fontSize: 14,
    fontWeight: '700',
    position: 'absolute',
    right: 0,
    top: -14,
  },
  panelContent: {
    flex: 1,
    marginBottom: 12,
    marginLeft: 20,
    marginRight: 20,
    overflow: 'hidden',
  },

  /* KPI */
  kpiRow: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    marginTop: 30,
  },
  kpiItem: {
    alignItems: 'flex-start',
  },
  kpiTitle: {
    color: '#ffffff',
    fontFamily: 'YouSheTitle',
    fontSize: 22,
    textShadowColor: '#0297fa',
    textShadowRadius: 16,
  },
  kpiTitleStrong: {
    fontSize: 26,
  },
  rollingRow: {
    alignItems: 'flex-end',
    flexDirection: 'row',
    marginTop: 4,
  },
  digitText: {
    color: '#11fffe',
    fontFamily: 'DINBold',
    fontWeight: '700',
    textAlign: 'center',
  },
  rollingDot: {
    color: '#11fffe',
    fontFamily: 'DINBold',
    fontWeight: '700',
  },
  rollingUnit: {
    color: '#11fffe',
    fontFamily: 'DINBold',
    marginBottom: 5,
    marginLeft: 5,
  },

  /* 地图 */
  mapBox: {
    height: 819,
    left: 0,
    position: 'absolute',
    top: 141,
    width: 1036,
  },
  mapImage: {
    height: '100%',
    width: '100%',
  },
  marker: {
    alignItems: 'center',
    position: 'absolute',
    transform: [{ translateX: -34 }, { translateY: -24 }],
    width: 68,
  },
  markerBadge: {
    height: 29,
    position: 'absolute',
    top: 6,
    width: 68,
  },
  markerNum: {
    color: CYAN,
    fontFamily: 'DINBold',
    fontSize: 22,
    fontWeight: '700',
  },
  markerName: {
    color: '#FEFEFE',
    fontFamily: 'YouSheTitle',
    fontSize: 17,
  },

  /* 电站概览 */
  tiles: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    height: '100%',
  },
  tileWrap: {
    height: '50%',
    width: '50%',
  },
  tile: {
    alignItems: 'center',
    flex: 1,
    justifyContent: 'center',
  },
  tileBg: {
    height: 118,
    position: 'absolute',
    top: 6,
    width: 140,
  },
  tileValue: {
    fontFamily: 'DINBold',
    fontSize: 30,
    fontWeight: '700',
  },
  tileLabel: {
    color: '#ffffff',
    fontSize: 14,
    marginTop: 2,
  },

  /* 排名 */
  rankTabs: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 6,
    marginBottom: 8,
  },
  rankTab: {
    backgroundColor: 'rgba(24, 144, 255, 0.14)',
    borderRadius: 3,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  rankTabActive: {
    backgroundColor: '#0f74c4',
  },
  rankTabText: {
    color: '#b9d6f2',
    fontSize: 12,
  },
  rankTabTextActive: {
    color: '#ffffff',
    fontWeight: '700',
  },
  rankSort: {
    color: '#38bfd4',
    fontSize: 15,
    marginLeft: 'auto',
  },
  rankList: {
    flex: 1,
  },
  rankRow: {
    marginBottom: 11,
  },
  rankTitle: {
    color: 'rgba(255,255,255,0.8)',
    fontFamily: 'DIN',
    fontSize: 14,
    marginBottom: 3,
  },
  rankBarRow: {
    alignItems: 'center',
    flexDirection: 'row',
  },
  rankBarTrack: {
    backgroundColor: '#204979',
    flex: 1,
    height: 10,
    marginRight: 10,
    overflow: 'hidden',
  },
  rankBarFill: {
    backgroundColor: '#35cefd',
    height: '100%',
  },
  rankValue: {
    color: '#38bfd4',
    fontFamily: 'DIN',
    fontSize: 12,
    minWidth: 46,
    textAlign: 'right',
  },

  /* 社会贡献 */
  honor: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    paddingTop: 14,
  },
  honorItem: {
    alignItems: 'center',
    flex: 1,
  },
  honorRingBox: {
    alignItems: 'center',
    height: 52,
    justifyContent: 'center',
    marginBottom: 8,
    width: 52,
  },
  honorRingSpinner: {
    borderColor: 'rgba(53, 197, 255, 0.35)',
    borderRadius: 26,
    borderRightColor: 'rgba(53, 197, 255, 0.95)',
    borderTopColor: 'rgba(53, 197, 255, 0.95)',
    borderWidth: 2,
    height: 52,
    position: 'absolute',
    width: 52,
  },
  honorRingInner: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  honorLabel: {
    color: '#32beff',
    fontSize: 12,
  },
  honorValue: {
    color: '#ffffff',
    fontSize: 12,
    paddingTop: 5,
  },
  honorNumber: {
    fontFamily: 'DINBold',
    fontSize: 20,
  },

  /* 海外电站 */
  table: {
    flex: 1,
  },
  tableHead: {
    backgroundColor: 'rgba(23, 64, 118, 0.7)',
    flexDirection: 'row',
    height: 30,
    marginBottom: 4,
  },
  tableBody: {
    flex: 1,
  },
  tableRow: {
    borderBottomColor: '#2668d2',
    borderBottomWidth: 1,
    flexDirection: 'row',
    paddingVertical: 5,
  },
  th: {
    color: '#ffffff',
    fontSize: 12,
    fontWeight: '600',
    lineHeight: 30,
    textAlign: 'center',
  },
  td: {
    color: 'rgba(255,255,255,0.8)',
    fontFamily: 'DIN',
    fontSize: 14,
  },
  cellName: {
    flex: 6,
    paddingHorizontal: 4,
    textAlign: 'center',
  },
  cellCapacity: {
    flex: 4,
    textAlign: 'center',
  },
})






