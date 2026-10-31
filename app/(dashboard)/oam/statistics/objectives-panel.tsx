import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Image } from 'expo-image'
import {
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native'
import { Text, XStack, YStack } from 'tamagui'

import { PageBreadcrumb } from '@/components/PageBreadcrumb'
import { PortalProviders, usePortalChrome } from '@/components/PortalProviders'
import { SimpleAreaChart } from '@/components/charts/SimpleAreaChart'
import { AppInput } from '@/components/form/Input'
import { AppTextArea } from '@/components/form/TextArea'
import { AppButton } from '@/components/ui/Button'
import {
  getObjectivePanelPersons,
  getObjectivePanelStatistic,
  saveObjectivePanelException,
  type ObjectivePanelMonth,
  type ObjectivePanelOverview,
  type ObjectivePanelPerson,
  type ObjectivePanelProvince,
  type ObjectivePanelStation,
} from '@/lib/api/objectives-panel'

const CURRENT_YEAR = String(new Date().getFullYear())
const MAX_REMARK = 200

/** 与原站配色一致：达成率不足 100% 红色，达成 / 超出用青绿色 */
const RATE_UP = '#36CFC9'
const RATE_DOWN = '#FE4F4F'
const RATE_NONE = '#98A2B3'
const CHART_TARGET = '#6968FD'
const CHART_ACTUAL = '#4EC4F3'
const TREND_UP = '#FE4F4F'
const TREND_DOWN = '#00BF8F'

type Notice = { text: string; tone: 'success' | 'warning' }
type Filters = { chargeperson: string; siteName: string; year: string }
type MonthPoint = ObjectivePanelMonth & { month: number }

function errorMessage(error: unknown) {
  if (error instanceof Error) {
    const message = error.message.trim()
    if (message && !/notlogin|not login|401/i.test(message)) return message
  }
  return '登录状态已失效，请重新登录后查看运维目标看板'
}

function hasValue(value: unknown) {
  return value !== null && value !== undefined && value !== ''
}

function numeric(value: unknown) {
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : 0
}

function metric(value: number, digits = 2) {
  return value.toLocaleString('zh-CN', {
    maximumFractionDigits: digits,
    minimumFractionDigits: digits,
  })
}

/** 达成率 0~1 → 百分比文案；缺失时显示 -，避免凭空出现 0% */
function percentage(value: unknown) {
  if (!hasValue(value)) return '-'
  const rate = Number(value)
  if (!Number.isFinite(rate)) return '-'
  return `${(rate * 100).toFixed(2)}%`
}

/** 后端电量单位为 kWh，看板按 MWh 展示 */
function energyMwh(value: unknown) {
  if (!hasValue(value)) return '-'
  const parsed = Number(value)
  if (!Number.isFinite(parsed)) return '-'
  return `${metric(parsed / 1000)} MWh`
}

/** 表格里的电量只保留数字（表头已标注 MWh） */
function mwhNumber(value: unknown) {
  if (!hasValue(value)) return '-'
  const parsed = Number(value)
  if (!Number.isFinite(parsed)) return '-'
  return metric(parsed / 1000)
}

/** 后端容量单位为 kWp，汇总层按 MWp 展示 */
function capacityMw(value: unknown) {
  if (!hasValue(value)) return '-'
  const parsed = Number(value)
  if (!Number.isFinite(parsed)) return '-'
  return `${metric(parsed / 1000)} MWp`
}

function hours(value: unknown) {
  if (!hasValue(value)) return '-'
  const parsed = Number(value)
  if (!Number.isFinite(parsed)) return '-'
  return `${metric(parsed)} h`
}

/** 不带单位的数值列（缺失显示 -，不用 0 冒充数据） */
function numberText(value: unknown, digits = 2) {
  if (!hasValue(value)) return '-'
  const parsed = Number(value)
  if (!Number.isFinite(parsed)) return '-'
  return metric(parsed, digits)
}

function countText(value: unknown) {
  return hasValue(value) ? String(value) : '0'
}

function rateColor(value: unknown) {
  if (!hasValue(value)) return RATE_NONE
  const rate = Number(value)
  if (!Number.isFinite(rate) || rate <= 0) return RATE_NONE
  return rate >= 1 ? RATE_UP : RATE_DOWN
}

/** 后端月份顺序不保证，按 month 升序排列 */
function monthPoints(items: ObjectivePanelMonth[] | undefined): MonthPoint[] {
  if (!Array.isArray(items)) return []
  return items
    .map((item, index) => ({ ...item, month: numeric(item.month) || index + 1 }))
    .sort((a, b) => a.month - b.month)
}

function TargetProgress({ height = 8, rate }: { height?: number; rate: number }) {
  const pct = Math.max(0, Math.min(100, rate * 100))
  return (
    <YStack height={height} width="100%" rounded={999} bg="$gray3" overflow="hidden">
      <YStack height="100%" width={`${pct}%`} bg={rateColor(rate) as any} rounded={999} />
    </YStack>
  )
}

function Kpi({ hint, label, value }: { hint?: string; label: string; value: string }) {
  return (
    <YStack
      flex={1}
      minW={150}
      rounded={12}
      borderWidth={1}
      borderColor="$borderColor"
      bg="$background"
      p={12}
      gap={4}
    >
      <Text fontSize={12} color="$gray10">
        {label}
      </Text>
      <Text fontSize={19} fontWeight="700" color="$color" numberOfLines={1}>
        {value}
      </Text>
      {hint ? (
        <Text fontSize={11} color="$gray9" numberOfLines={1}>
          {hint}
        </Text>
      ) : null}
    </YStack>
  )
}

function Figure({ label, unit, value }: { label: string; unit: string; value: string }) {
  return (
    <YStack gap={2} minW={84}>
      <Text fontSize={11} color="$gray10">
        {label}
      </Text>
      <XStack items="flex-end" gap={3}>
        <Text fontSize={15} fontWeight="700" color="$color">
          {value}
        </Text>
        <Text fontSize={11} color="$gray10">
          {unit}
        </Text>
      </XStack>
    </YStack>
  )
}

function MiniStat({ color, label, value }: { color?: string; label: string; value: string }) {
  return (
    <YStack gap={2} minW={92}>
      <Text fontSize={11} color="$gray10">
        {label}
      </Text>
      <Text fontSize={13} fontWeight="600" color={(color ?? '$color') as any}>
        {value}
      </Text>
    </YStack>
  )
}

function Avatar({ name, uri }: { name?: string; uri?: string }) {
  const [failed, setFailed] = useState(false)
  const label = (name || '运').trim().slice(0, 1) || '运'

  if (uri && !failed) {
    return (
      <Image
        accessibilityLabel={name ? `${name}头像` : '负责人头像'}
        contentFit="cover"
        onError={() => setFailed(true)}
        source={{ uri }}
        style={{
          width: 56,
          height: 56,
          borderRadius: 28,
          borderWidth: 1,
          borderColor: '#E4E7EC',
        }}
      />
    )
  }

  return (
    <YStack width={56} height={56} rounded={999} bg="$blue3" items="center" justify="center">
      <Text fontSize={20} fontWeight="700" color="$blue10">
        {label}
      </Text>
    </YStack>
  )
}

function MonthTable({
  months,
  station,
}: {
  months: MonthPoint[]
  station: ObjectivePanelStation
}) {
  const totalRate = numeric(station.progress)

  return (
    <YStack rounded={10} borderWidth={1} borderColor="$borderColor" overflow="hidden">
      <XStack bg="$background" px={10} py={8} gap={6}>
        <Text flex={0.7} fontSize={11} fontWeight="600" color="$gray10">
          月份
        </Text>
        <Text flex={1} fontSize={11} fontWeight="600" color="$gray10" text="right">
          目标(MWh)
        </Text>
        <Text flex={1} fontSize={11} fontWeight="600" color="$gray10" text="right">
          完成(MWh)
        </Text>
        <Text flex={0.9} fontSize={11} fontWeight="600" color="$gray10" text="right">
          达成率
        </Text>
      </XStack>
      {months.map((item) => {
        const rate = numeric(item.progress)
        return (
          <XStack
            key={item.month}
            px={10}
            py={7}
            gap={6}
            borderTopWidth={1}
            borderColor="$borderColor"
          >
            <Text flex={0.7} fontSize={11} color="$gray11">
              {item.month}月
            </Text>
            <Text flex={1} fontSize={11} color="$gray11" text="right">
              {mwhNumber(item.energyKwhTarget)}
            </Text>
            <Text flex={1} fontSize={11} color="$gray11" text="right">
              {mwhNumber(item.energyKwh)}
            </Text>
            <Text flex={0.9} fontSize={11} fontWeight="600" color={rateColor(rate) as any} text="right">
              {percentage(item.progress)}
            </Text>
          </XStack>
        )
      })}
      <XStack px={10} py={8} gap={6} borderTopWidth={1} borderColor="$borderColor" bg="$background">
        <Text flex={0.7} fontSize={11} fontWeight="700" color="$color">
          合计
        </Text>
        <Text flex={1} fontSize={11} fontWeight="700" color="$color" text="right">
          {mwhNumber(station.energyKwhTarget)}
        </Text>
        <Text flex={1} fontSize={11} fontWeight="700" color="$color" text="right">
          {mwhNumber(station.energyKwh)}
        </Text>
        <Text flex={0.9} fontSize={11} fontWeight="700" color={rateColor(totalRate) as any} text="right">
          {percentage(station.progress)}
        </Text>
      </XStack>
    </YStack>
  )
}

function StationCard({
  onEdit,
  station,
}: {
  onEdit: (station: ObjectivePanelStation) => void
  station: ObjectivePanelStation
}) {
  const [showMonths, setShowMonths] = useState(false)
  const months = useMemo(() => monthPoints(station.items), [station.items])
  const rate = numeric(station.progress)
  const trendUp = numeric(station.samePeriodLastYear) >= 0
  const trendValue = Math.abs(numeric(station.samePeriodLastYear) * 100)
  const exceptionFactors = Array.isArray(station.factorList) ? station.factorList : []
  const tickets = (Array.isArray(station.workStatisticList) ? station.workStatisticList : []).map(
    (item, index) => ({
      desc: item.workOrderTypeDesc || item.workOrderType || `工单${index + 1}`,
      value: numeric(item.processing) + numeric(item.unstarted),
    })
  )

  return (
    <YStack
      rounded={12}
      borderWidth={1}
      borderColor="$borderColor"
      bg="$background"
      p={14}
      gap={12}
    >
      <XStack justify="space-between" items="flex-start" gap={10} flexWrap="wrap">
        <XStack items="center" gap={10} flex={1} minW={180}>
          <YStack width={36} height={36} rounded={10} bg="$blue3" items="center" justify="center">
            <Text fontSize={17}>🏭</Text>
          </YStack>
          <YStack gap={2} flex={1} minW={0}>
            <Text fontSize={15} fontWeight="700" color="$color" numberOfLines={1}>
              {station.siteName || '未命名电站'}
            </Text>
            <Text fontSize={11} color="$gray10" numberOfLines={1}>
              并网 {countText(station.numOfMonthsOnline)} 个月
              {station.province ? ` · ${station.province}` : ''}
            </Text>
          </YStack>
        </XStack>
        <XStack gap={14} flexWrap="wrap">
          <Figure label="装机容量" unit="kWp" value={numberText(station.installcapacity)} />
          <Figure label="年度目标" unit="MWh" value={mwhNumber(station.energyKwhTarget)} />
          <Figure label="满发小时目标" unit="h" value={numberText(station.serviceHoursTarget)} />
        </XStack>
      </XStack>

      <YStack gap={6}>
        <XStack justify="space-between" items="center">
          <Text fontSize={12} color="$gray10">
            年度完成率
          </Text>
          <Text fontSize={14} fontWeight="700" color={rateColor(rate) as any}>
            {percentage(station.progress)}
          </Text>
        </XStack>
        <TargetProgress rate={rate} />
      </YStack>

      <XStack gap={16} flexWrap="wrap">
        <MiniStat label="年度实际发电" value={energyMwh(station.energyKwh)} />
        <MiniStat label="实际满发小时" value={hours(station.serviceHours)} />
        <MiniStat
          color={hasValue(station.samePeriodLastYear) ? (trendUp ? TREND_UP : TREND_DOWN) : undefined}
          label="同比"
          value={
            hasValue(station.samePeriodLastYear)
              ? `${trendUp ? '↑' : '↓'} ${trendValue.toFixed(2)}%`
              : '-'
          }
        />
        <MiniStat label="年度目标" value={energyMwh(station.energyKwhTarget)} />
      </XStack>

      {months.length > 0 ? (
        <YStack gap={6}>
          <Text fontSize={12} color="$gray10">
            月度目标 / 完成对比（MWh）
          </Text>
          <SimpleAreaChart
            categories={months.map((item) => `${item.month}月`)}
            height={210}
            series={[
              {
                color: CHART_TARGET,
                data: months.map((item) => Math.round(numeric(item.energyKwhTarget) / 10) / 100),
                name: '发电目标',
              },
              {
                color: CHART_ACTUAL,
                data: months.map((item) => Math.round(numeric(item.energyKwh) / 10) / 100),
                name: '发电完成',
              },
            ]}
          />
        </YStack>
      ) : (
        <Text fontSize={12} color="$gray10">
          暂无月度目标 / 完成数据
        </Text>
      )}

      {months.length > 0 ? (
        <YStack gap={8}>
          <AppButton size="sm" variant="outline" onPress={() => setShowMonths((prev) => !prev)}>
            {showMonths ? '收起月度明细' : `查看月度明细（${months.length} 个月）`}
          </AppButton>
          {showMonths ? <MonthTable months={months} station={station} /> : null}
        </YStack>
      ) : null}

      <YStack
        rounded={10}
        borderWidth={1}
        borderColor="$borderColor"
        bg="$backgroundStrong"
        p={12}
        gap={8}
      >
        <XStack justify="space-between" items="center" gap={8} flexWrap="wrap">
          <Text fontSize={12} fontWeight="700" color="$color">
            ⚠️ 异常因素与情况说明
          </Text>
          <AppButton size="sm" variant="outline" onPress={() => onEdit(station)}>
            编辑说明
          </AppButton>
        </XStack>
        {exceptionFactors.length > 0 ? (
          exceptionFactors.map((item, index) => (
            <XStack key={`${item.exceptionFactorDesc || '异常'}-${index}`} gap={6} items="flex-start">
              <Text fontSize={12} color="$gray11" fontWeight="600">
                {item.exceptionFactorDesc || '异常'}：
              </Text>
              <Text fontSize={12} color="$gray11" flex={1}>
                {item.remark || '待处理'}
              </Text>
            </XStack>
          ))
        ) : (
          <Text fontSize={12} color="$gray10">
            暂无异常因素
          </Text>
        )}
        {tickets.length > 0 ? (
          <XStack gap={16} flexWrap="wrap" pt={8} borderTopWidth={1} borderColor="$borderColor">
            {tickets.map((item, index) => (
              <Text key={`${item.desc}-${index}`} fontSize={12} color="$gray11">
                {item.desc}：<Text fontWeight="700">{item.value}</Text>
              </Text>
            ))}
          </XStack>
        ) : null}
      </YStack>
    </YStack>
  )
}

function ProvinceBlock({
  expanded,
  onEdit,
  onToggle,
  province,
}: {
  expanded: boolean
  onEdit: (station: ObjectivePanelStation) => void
  onToggle: () => void
  province: ObjectivePanelProvince
}) {
  const stations = Array.isArray(province.items) ? province.items : []
  const rate = numeric(province.progress)

  return (
    <YStack
      rounded={14}
      borderWidth={1}
      borderColor="$borderColor"
      bg="$backgroundStrong"
      overflow="hidden"
    >
      <Pressable
        accessibilityLabel={`${province.province || '未知省份'}，${expanded ? '收起' : '展开'}`}
        accessibilityRole="button"
        onPress={onToggle}
      >
        <YStack px={14} py={12} gap={10} bg="$background">
          <XStack justify="space-between" items="center" gap={10}>
            <XStack items="center" gap={8} flex={1} minW={0}>
              <Text fontSize={15} fontWeight="700" color="$color" numberOfLines={1}>
                🏛️ {province.province || '未知省份'}
              </Text>
              <Text
                fontSize={11}
                px={8}
                py={2}
                rounded={999}
                bg="$blue3"
                color="$blue10"
                numberOfLines={1}
              >
                {`${countText(province.siteCount)} 座电站`}
              </Text>
            </XStack>
            <Text fontSize={12} color="$gray10">
              {expanded ? '收起' : '展开'}
            </Text>
          </XStack>
          <XStack gap={16} flexWrap="wrap">
            <MiniStat label="装机容量" value={capacityMw(province.installcapacity)} />
            <MiniStat label="年度目标" value={energyMwh(province.energyKwhTarget)} />
            <MiniStat label="满发小时目标" value={hours(province.serviceHoursTarget)} />
            <MiniStat
              color={rateColor(rate) as any}
              label="完成率"
              value={percentage(province.progress)}
            />
          </XStack>
        </YStack>
      </Pressable>

      {expanded ? (
        <YStack p={12} gap={12} borderTopWidth={1} borderColor="$borderColor">
          {stations.length > 0 ? (
            stations.map((station, index) => (
              <StationCard
                key={station.siteUuid || `${province.province || 'province'}-${index}`}
                onEdit={onEdit}
                station={station}
              />
            ))
          ) : (
            <Text fontSize={13} color="$gray10" py={16} text="center">
              该省份暂无电站目标数据
            </Text>
          )}
        </YStack>
      ) : null}
    </YStack>
  )
}

function ExceptionModal({
  editing,
  error,
  onChangeRemark,
  onClose,
  onSave,
  remark,
  saving,
}: {
  editing: null | ObjectivePanelStation
  error: null | string
  onChangeRemark: (text: string) => void
  onClose: () => void
  onSave: () => void
  remark: string
  saving: boolean
}) {
  const chrome = usePortalChrome()

  if (!editing) return null

  const body = (
    <View
      style={[
        modalStyles.overlay,
        Platform.OS === 'web'
          ? ({ position: 'fixed', top: 0, right: 0, bottom: 0, left: 0, zIndex: 10000 } as object)
          : null,
        { backgroundColor: chrome.overlayDim },
      ]}
    >
      <Pressable
        accessibilityLabel="关闭编辑情况说明"
        onPress={onClose}
        style={StyleSheet.absoluteFill}
      />
      <View
        style={[
          modalStyles.panel,
          { backgroundColor: chrome.panelBg, borderColor: chrome.panelBorder },
        ]}
      >
        <YStack gap={10} width="100%">
          <Text fontSize={18} fontWeight="700" color={chrome.text as any}>
            编辑情况说明
          </Text>
          <Text fontSize={12} color={chrome.muted as any} numberOfLines={1}>
            {editing.siteName || '未命名电站'}
          </Text>
          <AppTextArea
            onChangeText={onChangeRemark}
            placeholder="请输入情况说明（200 字以内）"
            numberOfLines={4}
            value={remark}
          />
          <Text fontSize={11} color="$gray10">
            {`${remark.length}/${MAX_REMARK}`}
          </Text>
          {error ? (
            <Text fontSize={12} color="$red10">
              {error}
            </Text>
          ) : null}
          <XStack gap={10} justify="flex-end">
            <AppButton disabled={saving} onPress={onClose} size="sm" variant="outline">
              取消
            </AppButton>
            <AppButton disabled={saving} onPress={onSave} size="sm">
              {saving ? '保存中…' : '保存'}
            </AppButton>
          </XStack>
        </YStack>
      </View>
    </View>
  )

  if (Platform.OS === 'web') return body

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <PortalProviders>{body}</PortalProviders>
    </Modal>
  )
}

const modalStyles = StyleSheet.create({
  overlay: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 16,
  },
  panel: {
    width: '100%',
    maxWidth: 520,
    borderWidth: 1,
    borderRadius: 20,
    padding: 20,
  },
})

export default function ObjectivesPanelPage() {
  const { width } = useWindowDimensions()
  const wide = width >= 900

  const [persons, setPersons] = useState<ObjectivePanelPerson[]>([])
  const [personError, setPersonError] = useState<null | string>(null)
  const [filters, setFilters] = useState<Filters>({
    chargeperson: '',
    siteName: '',
    year: CURRENT_YEAR,
  })
  const [applied, setApplied] = useState<null | Filters>(null)
  const [overview, setOverview] = useState<null | ObjectivePanelOverview>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<null | string>(null)
  const [notice, setNotice] = useState<Notice | null>(null)
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({})
  const [editing, setEditing] = useState<null | ObjectivePanelStation>(null)
  const [remark, setRemark] = useState('')
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState<null | string>(null)

  const requestId = useRef(0)

  const load = useCallback(async (query: Filters): Promise<boolean> => {
    if (!query.chargeperson) {
      setOverview(null)
      setLoading(false)
      return false
    }
    const id = requestId.current + 1
    requestId.current = id
    setLoading(true)
    setError(null)
    try {
      const list = await getObjectivePanelStatistic({
        chargeperson: query.chargeperson,
        siteName: query.siteName.trim() || undefined,
        year: query.year.trim() || undefined,
      })
      if (requestId.current !== id) return false
      setOverview(list[0] ?? null)
      return true
    } catch (err) {
      if (requestId.current !== id) return false
      setOverview(null)
      setError(errorMessage(err))
      return false
    } finally {
      if (requestId.current === id) setLoading(false)
    }
  }, [])

  // 首次进入：先取运维经理列表，默认选中第一位（与原站一致）
  useEffect(() => {
    let cancelled = false
    ;(async () => {
      try {
        const list = await getObjectivePanelPersons()
        if (cancelled) return
        setPersons(list)
        const first = list[0]?.fullName ?? ''
        const next: Filters = { chargeperson: first, siteName: '', year: CURRENT_YEAR }
        setFilters(next)
        setApplied(next)
        if (!first) setLoading(false)
      } catch (err) {
        if (cancelled) return
        setPersonError(errorMessage(err))
        setLoading(false)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [])

  // 已生效的筛选条件变化时才真正请求，避免每次输入都打后端
  useEffect(() => {
    if (!applied) return
    void load(applied)
  }, [applied, load])

  const yearInvalid = filters.year !== '' && !/^\d{4}$/.test(filters.year)

  // 输入 500ms 后自动查询（原站 watch + useDebounceFn(500) 的行为）
  useEffect(() => {
    if (!applied) return
    const same =
      filters.chargeperson === applied.chargeperson &&
      filters.siteName === applied.siteName &&
      filters.year === applied.year
    if (same) return
    if (filters.year !== '' && !/^\d{4}$/.test(filters.year)) return
    const timer = setTimeout(() => {
      setApplied({
        chargeperson: filters.chargeperson,
        siteName: filters.siteName,
        year: filters.year,
      })
    }, 500)
    return () => clearTimeout(timer)
  }, [applied, filters])

  const provinces = useMemo(
    () => (Array.isArray(overview?.items) ? overview.items : []),
    [overview]
  )

  const openEdit = useCallback((station: ObjectivePanelStation) => {
    setEditing(station)
    setRemark('')
    setSaveError(null)
  }, [])

  const closeEdit = () => {
    if (!saving) setEditing(null)
  }

  const handleQuery = () => {
    if (yearInvalid) {
      setNotice({ text: '年份需为 4 位数字，如 2026', tone: 'warning' })
      return
    }
    if (!filters.chargeperson) {
      setNotice({ text: '暂无运维经理数据，无法查询', tone: 'warning' })
      return
    }
    setApplied({
      chargeperson: filters.chargeperson,
      siteName: filters.siteName,
      year: filters.year,
    })
  }

  const handleRefresh = () => {
    const query = applied ?? filters
    if (!query.chargeperson) {
      setNotice({ text: '暂无运维经理数据，无法刷新', tone: 'warning' })
      return
    }
    void load(query).then((ok) => {
      if (ok) setNotice({ text: '刷新成功', tone: 'success' })
    })
  }

  const handleSave = async () => {
    if (!editing) return
    const text = remark.trim()
    if (!text) {
      setSaveError('请输入情况说明')
      return
    }
    if (!editing.siteUuid) {
      setSaveError('缺少电站标识，无法保存情况说明')
      return
    }
    setSaving(true)
    setSaveError(null)
    try {
      await saveObjectivePanelException({
        remark: text,
        siteUuid: String(editing.siteUuid),
      })
      setEditing(null)
      setNotice({ text: '情况说明已保存', tone: 'success' })
      if (applied) void load(applied)
    } catch (err) {
      setSaveError(errorMessage(err))
    } finally {
      setSaving(false)
    }
  }

  const overviewRate = numeric(overview?.progress)
  const emptyHint = personError
    ? `负责人列表加载失败：${personError}`
    : persons.length === 0
      ? '暂无运维经理数据，无法查询运维目标看板'
      : '请确认所选运维经理与年份是否有目标数据'

  return (
    <YStack gap={20} width="100%">
      <PageBreadcrumb pageTitle="运维目标看板"  hideTitle />

      <XStack justify="space-between" items="flex-end" gap={12} flexWrap="wrap">
        <YStack gap={4}>
          <Text fontSize={24} fontWeight="700" color="$color" letterSpacing={-0.4}>
            运维目标看板
          </Text>
          <Text fontSize={13} color="$gray10">
            按运维经理查看年度 / 月度发电目标达成情况
          </Text>
        </YStack>
        {loading && overview ? (
          <Text fontSize={12} color="$gray10">
            正在刷新…
          </Text>
        ) : null}
      </XStack>

      <YStack
        rounded={14}
        borderWidth={1}
        borderColor="$borderColor"
        bg="$backgroundStrong"
        p={14}
        gap={12}
      >
        <YStack gap={6}>
          <Text fontSize={12} color="$gray10">
            运维经理
          </Text>
          {persons.length > 0 ? (
            <ScrollView horizontal showsHorizontalScrollIndicator={false}>
              <XStack gap={8} pr={8}>
                {persons.map((person, index) => {
                  const active = filters.chargeperson === person.fullName
                  return (
                    <AppButton
                      key={person.uuid || person.id || `${person.fullName}-${index}`}
                      onPress={() => setFilters((prev) => ({ ...prev, chargeperson: person.fullName }))}
                      size="sm"
                      variant={active ? 'primary' : 'outline'}
                    >
                      {person.fullName}
                    </AppButton>
                  )
                })}
              </XStack>
            </ScrollView>
          ) : (
            <Text fontSize={12} color="$gray10">
              {personError ? `负责人列表加载失败：${personError}` : '加载负责人列表…'}
            </Text>
          )}
        </YStack>

        <XStack gap={10} flexWrap="wrap" items="flex-end">
          <YStack flex={1} minW={200}>
            <Text fontSize={12} color="$gray10" mb={4}>
              电站名称
            </Text>
            <AppInput
              onChangeText={(text) => setFilters((prev) => ({ ...prev, siteName: text }))}
              placeholder="请输入电站名称"
              value={filters.siteName}
            />
          </YStack>
          <YStack width={wide ? 160 : '100%'} minW={120}>
            <Text fontSize={12} color="$gray10" mb={4}>
              年份
            </Text>
            <AppInput
              error={yearInvalid}
              hint={yearInvalid ? '年份需为 4 位数字，如 2026' : undefined}
              keyboardType="numeric"
              onChangeText={(text) =>
                setFilters((prev) => ({ ...prev, year: text.replace(/[^\d]/g, '').slice(0, 4) }))
              }
              placeholder="如 2026"
              value={filters.year}
            />
          </YStack>
          <AppButton disabled={loading} onPress={handleQuery} size="sm">
            查询
          </AppButton>
          <AppButton disabled={loading} onPress={handleRefresh} size="sm" variant="outline">
            刷新
          </AppButton>
        </XStack>
      </YStack>

      {error ? (
        <YStack rounded={10} borderWidth={1} borderColor="$red7" bg="$red2" px={14} py={10} gap={8}>
          <Text fontSize={13} color="$red10">
            {error}
          </Text>
          <XStack>
            <AppButton onPress={handleRefresh} size="sm" variant="outline">
              重试
            </AppButton>
          </XStack>
        </YStack>
      ) : null}

      {notice ? (
        <YStack
          rounded={10}
          borderWidth={1}
          borderColor={notice.tone === 'success' ? '$green9' : '$yellow9'}
          bg={notice.tone === 'success' ? '$green5' : '$yellow5'}
          px={14}
          py={10}
        >
          <Text fontSize={13} color={notice.tone === 'success' ? '$green10' : '$yellow10'}>
            {notice.text}
          </Text>
        </YStack>
      ) : null}

      {loading && !overview && !error ? (
        <Text fontSize={13} color="$gray10">
          正在加载运维目标看板…
        </Text>
      ) : null}

      {!loading && !overview && !error ? (
        <YStack
          rounded={14}
          borderWidth={1}
          borderColor="$borderColor"
          bg="$backgroundStrong"
          p={28}
          items="center"
          gap={10}
        >
          <Text fontSize={14} color="$gray10">
            暂无运维目标看板数据
          </Text>
          <Text fontSize={12} color="$gray10">
            {emptyHint}
          </Text>
          <AppButton disabled={loading} onPress={handleRefresh} size="sm" variant="outline">
            重新加载
          </AppButton>
        </YStack>
      ) : null}

      {overview ? (
        <YStack
          rounded={14}
          borderWidth={1}
          borderColor="$borderColor"
          bg="$backgroundStrong"
          p={16}
          gap={14}
        >
          <XStack
            flexDirection={wide ? 'row' : 'column'}
            items={wide ? 'center' : 'flex-start'}
            justify="space-between"
            gap={16}
          >
            <XStack items="center" gap={14} flex={1} minW={0}>
              <Avatar name={overview.chargeperson} uri={overview.avatar} />
              <YStack gap={4} flex={1} minW={0}>
                <Text fontSize={22} fontWeight="700" color="$color" numberOfLines={1}>
                  {overview.chargeperson || '未命名负责人'}
                </Text>
                <Text fontSize={12} color="$gray10">
                  {`负责 ${countText(overview.siteCount)} 座电站，覆盖 ${provinces.length} 个省份`}
                </Text>
                {overview.phone ? (
                  <Text fontSize={11} color="$gray9">
                    {overview.phone}
                  </Text>
                ) : null}
              </YStack>
            </XStack>
            <YStack gap={6} width={wide ? 200 : '100%'}>
              <XStack justify="space-between" items="center">
                <Text fontSize={12} color="$gray10">
                  年度完成率
                </Text>
                <Text fontSize={20} fontWeight="700" color={rateColor(overviewRate) as any}>
                  {percentage(overview?.progress)}
                </Text>
              </XStack>
              <TargetProgress height={6} rate={overviewRate} />
            </YStack>
          </XStack>

          <XStack gap={10} flexWrap="wrap">
            <Kpi label="装机容量" value={capacityMw(overview.installcapacity)} />
            <Kpi label="年度发电目标" value={energyMwh(overview.energyKwhTarget)} />
            <Kpi label="年度实际发电" value={energyMwh(overview.energyKwh)} />
            <Kpi label="满发小时目标" value={hours(overview.serviceHoursTarget)} />
            <Kpi label="实际满发小时" value={hours(overview.serviceHours)} />
            <Kpi
              hint={`共 ${countText(overview.siteCount)} 座电站`}
              label="覆盖省份"
              value={`${provinces.length}`}
            />
          </XStack>
        </YStack>
      ) : null}

      {overview ? (
        <YStack gap={12}>
          {provinces.length > 0 ? (
            provinces.map((province, index) => {
              const key = `${province.province || '未知省份'}-${index}`
              return (
                <ProvinceBlock
                  key={key}
                  expanded={!collapsed[key]}
                  onEdit={openEdit}
                  onToggle={() =>
                    setCollapsed((prev) => ({ ...prev, [key]: !prev[key] }))
                  }
                  province={province}
                />
              )
            })
          ) : (
            <YStack
              rounded={14}
              borderWidth={1}
              borderColor="$borderColor"
              bg="$backgroundStrong"
              p={28}
              items="center"
            >
              <Text fontSize={13} color="$gray10">
                该运维经理暂无省份目标数据
              </Text>
            </YStack>
          )}
        </YStack>
      ) : null}

      <ExceptionModal
        editing={editing}
        error={saveError}
        onChangeRemark={(text) => setRemark(text.slice(0, MAX_REMARK))}
        onClose={closeEdit}
        onSave={() => void handleSave()}
        remark={remark}
        saving={saving}
      />
    </YStack>
  )
}
