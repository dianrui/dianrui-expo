import { useEffect, useMemo, useState } from 'react'
import { useLocalSearchParams, useRouter } from 'expo-router'
import { Spinner, Text, XStack, YStack } from 'tamagui'

import { DataTable, type DataTableColumn } from '@/components/DataTable'
import { PageShell } from '@/components/PageShell'
import { Descriptions, type DescriptionItem } from '@/components/kit/Descriptions'
import { EmptyState } from '@/components/kit/EmptyState'
import { Statistic } from '@/components/kit/Statistic'
import { CardBox } from '@/components/kit/TableShell'
import { Tag } from '@/components/kit/Tag'
import { Alert } from '@/components/ui/Alert'
import { AppButton } from '@/components/ui/Button'
import { useAuth } from '@/context/AuthContext'
import { getEnergyGauge, type EnergyGauge } from '@/lib/api/charging'

/**
 * 营账 · 用电量确认单详情
 *
 * 结构对照 `aofeine-yz/src/views/power-station/charge/energy-detail.vue`
 * 及其渲染的 `energy-document.vue`（确认单正文）：
 * 页头 `返回 / 下载 PDF` → 汇总指标（上网电量 / 自发自用电量 /
 * 逆变器发电量 / 总发电量）→ 确认单信息（编号 / 电站 / 生成时间 /
 * 统计时段 / 核对人 / 核对时间 / 差异比例 / 结算组织 / 用电状态 /
 * 确认状态 / 电费账单）→ 电表读数（方向 / 电表名称 / 电表编号 / 倍率 /
 * 时段 / 上次读数 / 本次读数，即尖峰平谷读数）→ 确认单说明。
 *
 * 数据仍来自 `getEnergyGauge(id)`；`id` 校验与营账平台登录态校验沿用原页面。
 * 列表页跳转时会带上 `status / siteName / statisticalTime`，作为接口缺字段时的
 * 兜底（参考页用 sessionStorage 做同样的事）。
 *
 * 缺口：`下载 PDF` 依赖 `saveEnergyPdf`（`lib/api/charging` 未提供），
 * 按钮保留并给出提示；打印件落款（制单人 / 核对人 / 核对日期签名栏）未还原。
 */

const PLATFORM_HINT =
  '当前为运维平台登录态，请退出后选择“光伏营账平台”登录。'

/** 参考文档 `energy-document.vue` 的确认状态文案 */
const STATUS_LABELS: Record<string, string> = {
  Await: '等待核对',
  Errorless: '核对无误',
}

type Meter = {
  activePower: string
  category: string
  meterNo: string
  multiplier: string
  readings: Array<{ label: string; previous: string; value: string }>
}

/** 电表读数表的一行（参考页 `rowSpan=4` 的分组单元格展开成空白） */
type MeterRow = {
  current: string
  direction: string
  id: string
  meterName: string
  meterNo: string
  period: string
  previous: string
  ratio: string
}

type Summary = {
  alarm: boolean
  billSetId: string
  checkedAt: string
  checker: string
  generatedAt: string
  inverter: number
  onGrid: number
  organization: string
  period: string
  selfUse: number
  siteName: string
  statusCode: string
  total: number
  /** 参考文档差异比例：(逆变器发电量 - 总发电量) / 总发电量 */
  rate: number
}

function display(value: unknown, fallback = '-') {
  if (value === null || value === undefined || value === '') return fallback
  return String(value)
}

function toNumber(value: unknown) {
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : 0
}

function parseJson(value: unknown): any {
  if (typeof value !== 'string') return value
  try {
    return JSON.parse(value)
  } catch {
    return null
  }
}

/** 统一成 YYYY-MM（兼容 2026-09-01 / 2026年09月01日 …） */
function normalizeMonth(value: unknown) {
  const text = String(value ?? '')
  const matched = /(\d{4})\D{0,2}(\d{1,2})/.exec(text)
  if (!matched?.[1] || !matched[2]) return ''
  return `${matched[1]}-${matched[2].padStart(2, '0')}`
}

/** 参考页 formatMonth：`YYYY年MM月` */
function formatMonth(value: unknown) {
  const month = normalizeMonth(value)
  if (!month) return '-'
  const [year, monthPart] = month.split('-')
  return `${year}年${monthPart}月`
}

/** 参考页 formatPeriod：`YYYY-MM-01 至 YYYY-MM-DD` */
function formatPeriod(value: unknown) {
  const month = normalizeMonth(value)
  if (!month) return '-'
  const [year, monthPart] = month.split('-').map(Number)
  const lastDay = new Date(year, monthPart, 0).getDate()
  return `${month}-01 至 ${month}-${String(lastDay).padStart(2, '0')}`
}

type SummaryFallback = {
  siteName: string
  status: string
  statisticalTime: string
}

function buildSummary(gauge: EnergyGauge | null, fallback: SummaryFallback): Summary {
  const record = gauge?.recordList?.[0]
  const data = parseJson(record?.jsonResult)?.data ?? {}
  const selfUse = toNumber(data.monthElectricityConsumption)
  const onGrid = toNumber(data.monthOnGridEnergy)
  const inverter = toNumber(data.inverterEnergy ?? gauge?.inverterEnergy)
  const total = selfUse + onGrid
  const denominator = total || 1
  return {
    alarm: Number(data.alarm ?? 0) === 1,
    billSetId: data.billSetId ? String(data.billSetId) : '',
    checkedAt: display(data.checkTime),
    checker: display(data.checkUsername),
    generatedAt: display(data.createTime),
    inverter,
    onGrid,
    organization: display(data.organization, ''),
    period: String(data.statisticalTime ?? '') || fallback.statisticalTime,
    rate: ((inverter - total) / denominator) * 100,
    selfUse,
    siteName: String(data.siteName ?? '') || fallback.siteName,
    statusCode:
      fallback.status || String(data.checkStatus ?? '') || String(gauge?.checkStatus ?? ''),
    total,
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

/** 电表读数（尖 / 峰 / 平 / 谷）表头，与参考文档 `meter-table` 一致 */
const meterColumns: DataTableColumn<MeterRow>[] = [
  {
    key: 'direction',
    title: '方向',
    width: 70,
    render: (row) => (
      <Text fontSize={13} color="$color" numberOfLines={1}>
        {row.direction}
      </Text>
    ),
  },
  {
    key: 'meterName',
    title: '电表名称',
    width: 110,
    render: (row) => (
      <Text fontSize={13} color="$color" numberOfLines={1}>
        {row.meterName}
      </Text>
    ),
  },
  {
    key: 'meterNo',
    title: '电表编号',
    width: 130,
    render: (row) => (
      <Text fontSize={13} color="$gray11" numberOfLines={1}>
        {row.meterNo}
      </Text>
    ),
  },
  {
    key: 'ratio',
    title: '倍率',
    width: 70,
    align: 'center',
    render: (row) => (
      <Text fontSize={13} color="$gray11">
        {row.ratio}
      </Text>
    ),
  },
  {
    key: 'period',
    title: '时段',
    width: 70,
    align: 'center',
    render: (row) => (
      <Text fontSize={13} color="$color">
        {row.period}
      </Text>
    ),
  },
  {
    key: 'previous',
    title: '上次读数',
    width: 110,
    align: 'right',
    render: (row) => (
      <Text fontSize={13} color="$gray11" numberOfLines={1}>
        {row.previous}
      </Text>
    ),
  },
  {
    key: 'current',
    title: '本次读数',
    width: 110,
    align: 'right',
    render: (row) => (
      <Text fontSize={13} fontWeight="500" color="$color" numberOfLines={1}>
        {row.current}
      </Text>
    ),
  },
]

export default function EnergyDetailPage() {
  const router = useRouter()
  const { platform } = useAuth()
  const params = useLocalSearchParams<{
    id?: string
    siteName?: string
    statisticalTime?: string
    status?: string
  }>()
  const id = Array.isArray(params.id) ? params.id[0] : params.id
  const routeStatus = Array.isArray(params.status) ? params.status[0] : params.status
  const routeSiteName = Array.isArray(params.siteName) ? params.siteName[0] : params.siteName
  const routePeriod = Array.isArray(params.statisticalTime)
    ? params.statisticalTime[0]
    : params.statisticalTime

  const [gauge, setGauge] = useState<EnergyGauge | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<null | string>(null)
  const [notice, setNotice] = useState<null | string>(null)

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      if (platform !== 'charging') {
        setError(PLATFORM_HINT)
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

  const summary = useMemo(
    () =>
      buildSummary(gauge, {
        siteName: String(routeSiteName ?? ''),
        status: String(routeStatus ?? ''),
        statisticalTime: String(routePeriod ?? ''),
      }),
    [gauge, routePeriod, routeSiteName, routeStatus]
  )
  const meters = useMemo(() => buildMeters(gauge), [gauge])
  const meterRows = useMemo<MeterRow[]>(() => {
    const rows: MeterRow[] = []
    meters.forEach((meter, meterIndex) => {
      meter.readings.forEach((reading, readingIndex) => {
        rows.push({
          current: reading.value,
          direction: readingIndex === 0 ? meter.activePower : '',
          id: `${meterIndex}-${readingIndex}-${reading.label}`,
          meterName: readingIndex === 0 ? meter.category : '',
          meterNo: readingIndex === 0 ? meter.meterNo : '',
          period: reading.label,
          previous: reading.previous,
          ratio: readingIndex === 0 ? meter.multiplier : '',
        })
      })
    })
    return rows
  }, [meters])

  const statusLabel = STATUS_LABELS[summary.statusCode] ?? ''
  const rateText = `${summary.rate.toFixed(2)}%`
  const rateAbnormal = Math.abs(summary.rate) > 3
  const station = summary.siteName || '-'
  const monthLabel = normalizeMonth(summary.period) ? formatMonth(summary.period) : ''
  const periodLabel = normalizeMonth(summary.period) ? formatPeriod(summary.period) : ''
  /** 参考文档副标题：`月份 · 统计时段` */
  const subtitle = [monthLabel, periodLabel].filter(Boolean).join(' · ')

  const goBack = () => {
    if (router.canGoBack()) {
      router.back()
      return
    }
    router.replace('/charging/energy' as any)
  }

  const openBill = () => {
    if (summary.billSetId) {
      router.push({
        pathname: '/charging/billing-detail',
        params: { id: summary.billSetId },
      } as any)
      return
    }
    setNotice('该用电量确认单尚未生成电费账单')
  }

  /** PDF 下载依赖 `saveEnergyPdf`，当前客户端未接入 */
  const handleDownload = () => {
    setNotice('下载 PDF 依赖用电量确认单文件接口，当前客户端未接入，请前往 Web 端下载。')
  }

  const descriptionItems: DescriptionItem[] = [
    { label: '确认单编号', value: `EC-${String(id ?? '')}` },
    { label: '电站名称', value: summary.siteName || '-' },
    { label: '生成时间', value: summary.generatedAt },
    { label: '统计时段', value: formatPeriod(summary.period) },
    { label: '核对人', value: summary.checker },
    { label: '核对时间', value: summary.checkedAt },
    {
      label: '差异比例',
      value: (
        <Text fontSize={13} fontWeight="500" color={rateAbnormal ? '$red10' : '$color'}>
          {rateText}
        </Text>
      ),
    },
    { label: '结算组织', value: summary.organization || '—' },
    {
      label: '用电状态',
      value: (
        <Tag variant={summary.alarm ? 'error' : 'success'} size="sm">
          {summary.alarm ? '异常' : '正常'}
        </Tag>
      ),
    },
    {
      label: '确认状态',
      value: statusLabel ? (
        <Tag variant={summary.statusCode === 'Errorless' ? 'success' : 'warning'} size="sm">
          {statusLabel}
        </Tag>
      ) : (
        '—'
      ),
    },
    {
      label: '电费账单',
      span: 2,
      value: (
        <AppButton size="xs" variant="link" onPress={openBill}>
          {`${station}节能电费账单`}
        </AppButton>
      ),
    },
  ]

  return (
    <PageShell
      title="用电量确认单详情"
      description={gauge && subtitle ? subtitle : undefined}
      extra={
        <>
          {statusLabel ? (
            <Tag variant={summary.statusCode === 'Errorless' ? 'success' : 'warning'}>
              {statusLabel}
            </Tag>
          ) : null}
          <AppButton variant="default" onPress={goBack}>
            返回
          </AppButton>
          {gauge ? (
            <AppButton variant="primary" onPress={handleDownload}>
              下载 PDF
            </AppButton>
          ) : null}
        </>
      }
    >
      {notice ? <Alert variant="info" title="提示" message={notice} /> : null}

      {error ? <Alert variant="error" title="加载失败" message={error} /> : null}

      {loading ? (
        <CardBox p={40} items="center">
          <Spinner size="large" color="$gray9" />
        </CardBox>
      ) : !gauge ? (
        <CardBox>
          <EmptyState text={error ? '用电量确认单暂不可用' : '未找到用电量确认单'} />
        </CardBox>
      ) : (
        <>
          {/* 参考文档汇总表：上网电量 / 自发自用电量 / 逆变器发电量 / 总发电量 */}
          <XStack width="100%" flexWrap="wrap" columnGap={12} rowGap={12}>
            <YStack flex={1} minW={160}>
              <Statistic title="上网电量" value={summary.onGrid.toFixed(2)} suffix="kWh" />
            </YStack>
            <YStack flex={1} minW={160}>
              <Statistic title="自发自用电量" value={summary.selfUse.toFixed(2)} suffix="kWh" />
            </YStack>
            <YStack flex={1} minW={160}>
              <Statistic title="逆变器发电量" value={summary.inverter.toFixed(0)} suffix="kWh" />
            </YStack>
            <YStack flex={1} minW={160}>
              <Statistic title="总发电量" value={summary.total.toFixed(2)} suffix="kWh" />
            </YStack>
          </XStack>

          {/* 参考文档 meta + 汇总表剩余字段 */}
          <CardBox p={24} gap={16}>
            <XStack width="100%" items="center" justify="space-between" gap={12} flexWrap="wrap">
              <Text fontSize={16} fontWeight="600" color="$color">
                {monthLabel ? `用电量确认单（${monthLabel}）` : '用电量确认单'}
              </Text>
              <Text fontSize={12} color="$gray10">
                差异比例 {rateText}
              </Text>
            </XStack>
            <Descriptions items={descriptionItems} columns={2} bordered size="sm" />
          </CardBox>

          {/* 参考文档「电表读数（kWh）」表：尖 / 峰 / 平 / 谷 */}
          <CardBox p={24} gap={16}>
            <Text fontSize={16} fontWeight="600" color="$color">
              电表读数（kWh）
            </Text>
            <DataTable
              columns={meterColumns}
              rows={meterRows}
              rowKey={(row) => row.id}
              emptyText="暂无电表读数"
            />
            <Text fontSize={12} lineHeight={20} color="$gray10">
              本确认单由光伏智能管家平台自动生成，用于核对电站当月用电量数据。如对数据有异议，请在核对期内联系运维人员。
            </Text>
          </CardBox>
        </>
      )}
    </PageShell>
  )
}
