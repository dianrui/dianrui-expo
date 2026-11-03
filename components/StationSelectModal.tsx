import { useEffect, useMemo, useState } from 'react'
import { Platform } from 'react-native'
import { Check, ChevronDown, X } from 'lucide-react-native'
import { ScrollView, Spinner, Text, XStack, YStack } from 'tamagui'

import { EmptyState } from '@/components/kit/EmptyState'
import { AppModal } from '@/components/kit/Modal'
import { TablePager } from '@/components/TablePager'
import { AppInput } from '@/components/form/Input'
import { AppButton } from '@/components/ui/Button'
import { useRouter } from 'expo-router'

import { useBreakpoints } from '@/context/BreakpointsContext'
import { useStationSelect } from '@/context/StationSelectContext'
import { useTemplateConfig } from '@/context/TemplateConfigContext'
import { gray } from '@/theme/colors'
import { TOUCH_HIT_SLOP } from '@/theme/layout'

/**
 * 「选择电站」弹窗（营帐 / 运维平台统一的电站选择器）。
 *
 * 结构对照平台原页：标题「选择电站」→ 电站名称搜索（重置 / 查询）→ 电站表格
 * （电站名称 / 电站地址）→ 分页条 → 取消 / 确定。默认单选（行首圆点），
 * `multiple` 时改成勾选框 + 表头全选 + 上限提示。
 *
 * 候选列表由页面一次性取回（`getAllSites`，与原站「所属电站」同源同序），
 * 搜索 / 翻页都在本地完成，点「查询」即时出结果，不会每次再打接口。
 */

export type StationChoice = {
  address: string
  name: string
  uuid: string
}

type StationSelectModalProps = {
  /** 列表加载失败时的提示（加载中传 loading） */
  /** 以次级页形式渲染（不套 AppModal） */
  embedded?: boolean
  error?: null | string
  loading?: boolean
  /** 多选：行首为勾选框，表头可整页勾选 */
  max?: number
  multiple?: boolean
  onClose: () => void
  onConfirm: (stations: StationChoice[]) => void
  open: boolean
  /** 全部候选电站（页面级一次加载，顺序与原站一致） */
  stations: StationChoice[]
  /** 打开时回填的已选电站 */
  value?: StationChoice[]
}

const PAGE_SIZE = 10
const PAGE_SIZE_OPTIONS = [10, 20, 50]
/** 表格可视高度：表头 46 + 10 行 × 44，正好放下整页；更多行在表内滚动，分页条始终可见 */
const TABLE_MAX_HEIGHT = 486
/** 行首选择列的宽度（单选圆点 / 多选勾选框） */
const MARK_COLUMN_WIDTH = 28
const DEFAULT_MAX = 10

/** 行首标记：单选是圆点，多选是勾选框（选中态统一品牌色） */
function SelectionMark({ checked, multiple }: { checked: boolean; multiple: boolean }) {
  const { brandColor } = useTemplateConfig()

  if (!multiple) {
    return (
      <YStack
        width={16}
        height={16}
        rounded={999}
        borderWidth={1.5}
        items="center"
        justify="center"
        borderColor={(checked ? brandColor : '$borderColorHover') as never}
      >
        {checked ? (
          <YStack width={8} height={8} rounded={999} bg={brandColor as never} />
        ) : null}
      </YStack>
    )
  }

  return (
    <YStack
      width={16}
      height={16}
      rounded={3}
      borderWidth={1.5}
      items="center"
      justify="center"
      borderColor={(checked ? brandColor : '$borderColorHover') as never}
      bg={(checked ? brandColor : 'transparent') as never}
    >
      {checked ? <Check size={11} color="#ffffff" strokeWidth={3.5} /> : null}
    </YStack>
  )
}

export function StationSelectModal({
  embedded = false,
  error = null,
  loading = false,
  max = DEFAULT_MAX,
  multiple = false,
  onClose,
  onConfirm,
  open,
  stations,
  value = [],
}: StationSelectModalProps) {
  const { isPhone } = useBreakpoints()
  /** 输入框里的关键字（未提交） */
  const [keyword, setKeyword] = useState('')
  /** 已提交的关键字：只有点「查询」才生效 */
  const [appliedKeyword, setAppliedKeyword] = useState('')
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(PAGE_SIZE)
  const [draft, setDraft] = useState<string[]>([])
  const [limitHit, setLimitHit] = useState(false)

  // 每次打开都回到第一页、清空搜索，并回填外部已有选择
  useEffect(() => {
    if (!open) return
    setKeyword('')
    setAppliedKeyword('')
    setPage(1)
    setPageSize(PAGE_SIZE)
    setDraft(value.map((station) => station.uuid).filter((uuid) => uuid !== ''))
    setLimitHit(false)
  }, [open]) // eslint-disable-line react-hooks/exhaustive-deps -- 只在打开时回填，翻页不重置

  /** 已选中 / 全量电站按 uuid 建索引：跨页、跨搜索都能取回完整对象 */
  const known = useMemo(() => {
    const map: Record<string, StationChoice> = {}
    for (const station of stations) if (station.uuid) map[station.uuid] = station
    for (const station of value) if (station.uuid && !map[station.uuid]) map[station.uuid] = station
    return map
  }, [stations, value])

  const filtered = useMemo(() => {
    const word = appliedKeyword.trim().toLowerCase()
    if (!word) return stations
    return stations.filter((station) =>
      `${station.name} ${station.address}`.toLowerCase().includes(word)
    )
  }, [appliedKeyword, stations])

  const total = filtered.length
  const totalPages = Math.max(1, Math.ceil(total / pageSize))
  const currentPage = Math.min(page, totalPages)
  const pageRows = useMemo(
    () => filtered.slice((currentPage - 1) * pageSize, currentPage * pageSize),
    [currentPage, filtered, pageSize]
  )

  const handleSearch = () => {
    setAppliedKeyword(keyword)
    setPage(1)
  }

  const handleReset = () => {
    setKeyword('')
    setAppliedKeyword('')
    setPage(1)
  }

  const handlePageSizeChange = (nextPageSize: number) => {
    setPageSize(nextPageSize)
    setPage(1)
  }

  const toggleRow = (uuid: string) => {
    if (!multiple) {
      setDraft([uuid])
      return
    }
    if (draft.includes(uuid)) {
      setDraft(draft.filter((item) => item !== uuid))
      setLimitHit(false)
      return
    }
    if (draft.length >= max) {
      // 超限：拒绝本次勾选，勾选框会回到原状态并给出提示
      setLimitHit(true)
      return
    }
    setLimitHit(false)
    setDraft([...draft, uuid])
  }

  const pageUuids = pageRows.map((station) => station.uuid)
  const allPageSelected = pageUuids.length > 0 && pageUuids.every((uuid) => draft.includes(uuid))

  const togglePage = () => {
    if (pageUuids.length === 0) return
    if (allPageSelected) {
      setDraft(draft.filter((uuid) => !pageUuids.includes(uuid)))
      setLimitHit(false)
      return
    }
    const merged = [...draft]
    let truncated = false
    for (const uuid of pageUuids) {
      if (merged.includes(uuid)) continue
      if (merged.length >= max) {
        truncated = true
        break
      }
      merged.push(uuid)
    }
    setDraft(merged)
    setLimitHit(truncated)
  }

  const handleConfirm = () => {
    const picked = draft
      .map((uuid) => known[uuid])
      .filter((station): station is StationChoice => Boolean(station))
    if (picked.length === 0) return
    onConfirm(picked)
  }

  const emptyText = error
    ? '电站列表加载失败'
    : appliedKeyword.trim()
      ? '没有匹配的电站'
      : '当前账号没有可用电站'

  const table = (
    <YStack
      width="100%"
      borderWidth={1}
      borderColor="$borderColor"
      rounded={8}
      overflow="hidden"
    >
      {/* 表头：品牌色浅底，列宽与行保持一致 */}
      <XStack width="100%" items="center" gap={8} px={12} py={12} bg="$blue2">
        <XStack width={MARK_COLUMN_WIDTH} shrink={0} items="center">
          {multiple ? (
            <XStack
              items="center"
              justify="center"
              width={16}
              height={16}
              cursor="pointer"
              aria-label="全选本页"
              onPress={togglePage}
            >
              <SelectionMark checked={allPageSelected} multiple />
            </XStack>
          ) : null}
        </XStack>
        <Text width="38%" minW={0} fontSize={14} fontWeight="600" color="$color" numberOfLines={1}>
          电站名称
        </Text>
        <Text flex={1} minW={0} fontSize={14} fontWeight="600" color="$color" numberOfLines={1}>
          电站地址
        </Text>
      </XStack>

      {loading && stations.length === 0 ? (
        <XStack width="100%" items="center" justify="center" py={60}>
          <Spinner size="large" color="$gray9" />
        </XStack>
      ) : pageRows.length === 0 ? (
        <EmptyState text={emptyText} />
      ) : (
        pageRows.map((station) => {
          const checked = draft.includes(station.uuid)
          return (
            <XStack
              key={station.uuid}
              width="100%"
              items="center"
              gap={8}
              px={12}
              py={10}
              minH={44}
              borderTopWidth={1}
              borderColor="$borderColor"
              cursor="pointer"
              hoverStyle={{ bg: '$backgroundHover' }}
              pressStyle={{ opacity: 0.75 }}
              onPress={() => toggleRow(station.uuid)}
              aria-label={`选择 ${station.name || station.uuid}`}
            >
              <XStack width={MARK_COLUMN_WIDTH} shrink={0} items="center">
                <SelectionMark checked={checked} multiple={multiple} />
              </XStack>
              <Text width="38%" minW={0} fontSize={14} color="$color" numberOfLines={1}>
                {station.name || station.uuid}
              </Text>
              <Text flex={1} minW={0} fontSize={14} color="$gray11" numberOfLines={1}>
                {station.address || '-'}
              </Text>
            </XStack>
          )
        })
      )}
    </YStack>
  )

  const body = (
      <YStack gap={12} width="100%">
        {/* 搜索卡：电站名称 + 重置 / 查询 */}
        <YStack
          width="100%"
          borderWidth={1}
          borderColor="$borderColor"
          rounded={8}
          p={isPhone ? 12 : 16}
        >
          <XStack width="100%" items="flex-end" gap={8} flexWrap="wrap">
            <YStack gap={6} width={isPhone ? '100%' : 350} shrink={1} maxW="100%">
              <Text fontSize={13} color="$gray11">
                电站名称
              </Text>
              <AppInput
                value={keyword}
                onChangeText={setKeyword}
                placeholder="请输入"
                allowClear
                onSubmitEditing={handleSearch}
              />
            </YStack>
            <XStack flex={1} minW={8} />
            <XStack items="center" gap={8}>
              <AppButton variant="default" onPress={handleReset}>
                重置
              </AppButton>
              <AppButton variant="primary" loading={loading} onPress={handleSearch}>
                查询
              </AppButton>
            </XStack>
          </XStack>
        </YStack>

        {error ? (
          <Text fontSize={12} color="$red10" numberOfLines={2}>
            {error}
          </Text>
        ) : null}

        {/*
         * 网页端让表格自己滚动，分页条始终留在弹窗内可见；
         * 原生端交给弹窗 body 滚动，避免同向嵌套滚动吞掉手势。
         */}
        {Platform.OS === 'web' ? (
          <ScrollView maxH={TABLE_MAX_HEIGHT} width="100%" showsVerticalScrollIndicator>
            {table}
          </ScrollView>
        ) : (
          table
        )}

        <TablePager
          page={currentPage}
          pageSize={pageSize}
          total={total}
          loading={loading}
          pageSizeOptions={PAGE_SIZE_OPTIONS}
          onPageChange={setPage}
          onPageSizeChange={handlePageSizeChange}
        />
      </YStack>
  )

  const footer = (
        <XStack
          width="100%"
          items="center"
          justify="space-between"
          gap={12}
          flexWrap="wrap"
        >
          <Text
            flex={1}
            minW={120}
            fontSize={12}
            color={(limitHit ? '$red10' : '$gray10') as never}
            numberOfLines={2}
          >
            {!multiple
              ? ''
              : limitHit
                ? `最多同时选择 ${max} 个电站，请先取消部分已选电站`
                : `已选 ${draft.length}/${max} 个电站`}
          </Text>
          <XStack items="center" gap={8}>
            <AppButton variant="default" onPress={onClose}>
              取消
            </AppButton>
            <AppButton variant="primary" disabled={draft.length === 0} onPress={handleConfirm}>
              确定
            </AppButton>
          </XStack>
        </XStack>
  )

  // 手机端以次级页形式渲染：同一个弹窗内容，去掉遮罩层
  if (embedded) {
    return (
      <YStack width="100%" gap={12}>
        {body}
        {footer}
      </YStack>
    )
  }

  return (
    <AppModal
      open={open}
      onClose={onClose}
      title="选择电站"
      width={820}
      maxHeightRatio={0.95}
      maxBodyHeightRatio={0.8}
      footer={footer}
    >
      {body}
    </AppModal>
  )
}

type StationSelectFieldProps = {
  /** 单选字段：值变化时回传选中的电站（关闭弹窗时为 null） */
  onChange: (station: null | StationChoice) => void
  /** 已选电站右侧显示清空按钮（筛选栏用，编辑表单不必给） */
  allowClear?: boolean
  ariaLabel?: string
  disabled?: boolean
  /** 校验失败时描边变红 */
  error?: boolean
  /** 候选列表加载失败提示 */
  listError?: null | string
  loading?: boolean
  placeholder?: string
  /** 全部候选电站（页面级一次加载） */
  stations?: StationChoice[]
  value: null | StationChoice
}

/**
 * 单选「电站」字段：外观与 `AppSelect` 一致（占位文案 + 下拉箭头），
 * 点击打开统一的「选择电站」弹窗。
 */
export function StationSelectField({
  onChange,
  allowClear = false,
  ariaLabel = '选择电站',
  disabled = false,
  error = false,
  listError = null,
  loading = false,
  placeholder = '请选择',
  stations = [],
  value,
}: StationSelectFieldProps) {
  const [open, setOpen] = useState(false)
  const showClear = Boolean(allowClear && !disabled && value?.uuid)
  const { isPhone } = useBreakpoints()
  const router = useRouter()
  const stationSelect = useStationSelect()

  // 手机端：不再弹窗，跳到 /select-station 次级页选完再回来
  const openPicker = () => {
    if (isPhone && stationSelect) {
      stationSelect.setSession({
        stations,
        loading,
        error: listError,
        value: value ? [value] : [],
        onConfirm: (picked) => onChange(picked[0] ?? null),
      })
      router.push('/select-station' as never)
      return
    }
    setOpen(true)
  }

  return (
    <>
      <XStack
        height={32}
        minH={32}
        width="100%"
        items="center"
        gap={8}
        px={11}
        rounded={6}
        borderWidth={1}
        borderColor={(error ? '$red9' : '$borderColor') as never}
        bg="$backgroundStrong"
        opacity={disabled ? 0.55 : 1}
        cursor={disabled ? 'not-allowed' : 'pointer'}
        hoverStyle={{ borderColor: '$borderColorHover' }}
        onPress={disabled ? undefined : openPicker}
        aria-label={ariaLabel}
      >
        <Text
          flex={1}
          minW={0}
          fontSize={14}
          color={value?.name ? '$color' : '$placeholderColor'}
          numberOfLines={1}
        >
          {value?.name || placeholder}
        </Text>
        {showClear ? (
          <XStack
            width={16}
            height={16}
            items="center"
            justify="center"
            rounded={999}
            cursor="pointer"
            hitSlop={TOUCH_HIT_SLOP}
            aria-label="清空电站"
            hoverStyle={{ bg: '$backgroundHover' }}
            pressStyle={{ opacity: 0.6 }}
            // 清空按钮在字段内部：阻止冒泡，否则会同时把「选择电站」弹窗打开
            onPress={(event) => {
              event.stopPropagation?.()
              onChange(null)
            }}
          >
            <X size={12} color={gray[500]} strokeWidth={2} />
          </XStack>
        ) : null}
        <ChevronDown size={12} color={gray[500]} strokeWidth={1.75} />
      </XStack>

      <StationSelectModal
        open={open}
        stations={stations}
        loading={loading}
        error={listError}
        value={value ? [value] : []}
        onClose={() => setOpen(false)}
        onConfirm={(picked) => {
          onChange(picked[0] ?? null)
          setOpen(false)
        }}
      />
    </>
  )
}
