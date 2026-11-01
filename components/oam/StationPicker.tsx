import { useCallback, useEffect, useRef, useState } from 'react'
import { ChevronDown } from 'lucide-react-native'
import { Platform } from 'react-native'
import { ScrollView, Text, XStack, YStack } from 'tamagui'

import { DataTable, type DataTableColumn } from '@/components/DataTable'
import { TablePager } from '@/components/TablePager'
import { AppInput } from '@/components/form/Input'
import { AppModal } from '@/components/kit/Modal'
import { Tag } from '@/components/kit/Tag'
import { AppButton } from '@/components/ui/Button'
import { getStationPage, type StationRow } from '@/lib/api/station'
import { gray } from '@/theme/colors'

/**
 * 电站选择器（发电量统计筛选「电站」字段）。
 *
 * 点击字段弹出「选择电站」弹窗：电站名称搜索（重置 / 查询）+ 电站表格
 * （名称 / 地址，服务端分页）+ 分页条 + 取消 / 确定。多选，超过 `max` 时拒绝本次勾选。
 *
 * 电站总数可达数百个，因此列表不走一次性全量加载，而是按 name + current/pageSize
 * 请求 `getStationPage`；跨页勾选结果按 uuid 保留，确定时把完整电站对象交回页面。
 */

export type StationOption = {
  address: string
  name: string
  uuid: string
}

type StationPickerProps = {
  disabled?: boolean
  /** 最多可同时选中的电站数（后端 uuid 走查询串，过多会 414） */
  max?: number
  onChange: (value: StationOption[]) => void
  value: StationOption[]
}

type StationPickerModalProps = {
  max: number
  onClose: () => void
  onConfirm: (value: StationOption[]) => void
  open: boolean
  value: StationOption[]
}

const PAGE_SIZE = 10
const PAGE_SIZE_OPTIONS = [10, 20, 50]
/** 表格可视高度：表头 + 7 行，正好不切行；其余在弹窗内滚动，分页条始终可见 */
const TABLE_MAX_HEIGHT = 385

function toStationOption(row: StationRow): StationOption {
  return {
    address: String(row.address ?? '').trim(),
    name: String(row.name ?? '').trim(),
    uuid: String(row.uuid ?? '').trim(),
  }
}

function errorText(error: unknown) {
  if (error instanceof Error && error.message.trim()) return error.message.trim()
  return '电站列表加载失败，请重试'
}

function StationPickerModal({
  max,
  onClose,
  onConfirm,
  open,
  value,
}: StationPickerModalProps) {
  /** 输入框里的关键字（未提交） */
  const [keyword, setKeyword] = useState('')
  /** 已提交的关键字：翻页 / 换每页条数时沿用 */
  const [appliedKeyword, setAppliedKeyword] = useState('')
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(PAGE_SIZE)
  const [total, setTotal] = useState(0)
  const [rows, setRows] = useState<StationOption[]>([])
  const [draft, setDraft] = useState<string[]>([])
  const [known, setKnown] = useState<Record<string, StationOption>>({})
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<null | string>(null)
  const [limitHit, setLimitHit] = useState(false)

  const valueRef = useRef(value)
  valueRef.current = value
  /** 请求序号：连续翻页 / 搜索时丢弃过期响应 */
  const seqRef = useRef(0)

  const load = useCallback(
    async (nextPage: number, nextPageSize: number, nextKeyword: string) => {
      const seq = seqRef.current + 1
      seqRef.current = seq
      setLoading(true)
      setError(null)
      try {
        const body = await getStationPage({
          current: nextPage,
          name: nextKeyword.trim() || undefined,
          pageSize: nextPageSize,
        })
        if (seqRef.current !== seq) return
        const list = (Array.isArray(body.data) ? body.data : [])
          .map(toStationOption)
          .filter((option) => option.uuid !== '')
        setRows(list)
        setTotal(typeof body.total === 'number' ? body.total : list.length)
        setPage(nextPage)
        setPageSize(nextPageSize)
        setKnown((prev) => {
          const next = { ...prev }
          for (const option of list) next[option.uuid] = option
          return next
        })
      } catch (err) {
        if (seqRef.current !== seq) return
        setRows([])
        setTotal(0)
        setError(errorText(err))
      } finally {
        if (seqRef.current === seq) setLoading(false)
      }
    },
    []
  )

  // 每次打开都回到第一页、清空搜索，并回填外部已有的选择
  useEffect(() => {
    if (!open) return
    const selected = valueRef.current
    setKeyword('')
    setAppliedKeyword('')
    setPage(1)
    setPageSize(PAGE_SIZE)
    setDraft(selected.map((option) => option.uuid))
    setKnown(Object.fromEntries(selected.map((option) => [option.uuid, option])))
    setLimitHit(false)
    setError(null)
    void load(1, PAGE_SIZE, '')
  }, [load, open])

  const handleSearch = () => {
    setAppliedKeyword(keyword)
    setLimitHit(false)
    void load(1, pageSize, keyword)
  }

  const handleReset = () => {
    setKeyword('')
    setAppliedKeyword('')
    setLimitHit(false)
    void load(1, pageSize, '')
  }

  const handlePageChange = (nextPage: number) => {
    if (nextPage === page) return
    void load(nextPage, pageSize, appliedKeyword)
  }

  const handlePageSizeChange = (nextPageSize: number) => {
    void load(1, nextPageSize, appliedKeyword)
  }

  const handleSelectionChange = (keys: string[]) => {
    if (keys.length > max) {
      // 超限：拒绝本次勾选，勾选框会回到原状态并给出提示
      setLimitHit(true)
      return
    }
    setLimitHit(false)
    setDraft(keys)
  }

  const handleConfirm = () => {
    const picked = draft
      .map((uuid) => known[uuid])
      .filter((option): option is StationOption => Boolean(option))
    onConfirm(picked)
  }

  const columns: DataTableColumn<StationOption>[] = [
    {
      key: 'name',
      title: '电站名称',
      width: 320,
      render: (row) => (
        <Text fontSize={14} color="$color" numberOfLines={1}>
          {row.name || row.uuid}
        </Text>
      ),
    },
    {
      key: 'address',
      title: '电站地址',
      width: 400,
      render: (row) => (
        <Text fontSize={14} color="$gray11" numberOfLines={1}>
          {row.address || '-'}
        </Text>
      ),
    },
  ]

  const emptyText = error
    ? '电站列表加载失败'
    : appliedKeyword.trim()
      ? '没有匹配的电站'
      : '当前账号没有可用电站'

  const table = (
    <DataTable
      selectable
      columns={columns}
      rows={rows}
      loading={loading}
      emptyText={emptyText}
      rowKey={(row) => row.uuid}
      selectedKeys={draft}
      onSelectionChange={handleSelectionChange}
    />
  )

  return (
    <AppModal
      open={open}
      onClose={onClose}
      title="选择电站"
      width={820}
      footer={
        <XStack
          width="100%"
          items="center"
          justify="space-between"
          gap={12}
          flexWrap="wrap"
        >
          <Text
            flex={1}
            minW={160}
            fontSize={12}
            color={(limitHit ? '$red10' : '$gray10') as never}
            numberOfLines={2}
          >
            {limitHit
              ? `最多同时统计 ${max} 个电站，请先取消部分已选电站`
              : `已选 ${draft.length}/${max} 个电站`}
          </Text>
          <XStack items="center" gap={8}>
            <AppButton variant="default" onPress={onClose}>
              取消
            </AppButton>
            <AppButton variant="primary" onPress={handleConfirm}>
              确定
            </AppButton>
          </XStack>
        </XStack>
      }
    >
      <YStack gap={12} width="100%">
        <XStack items="flex-end" gap={8} flexWrap="wrap" width="100%">
          <YStack flex={1} minW={180} gap={6}>
            <Text fontSize={12} color="$gray10">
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
          <AppButton height={32} variant="default" onPress={handleReset}>
            重置
          </AppButton>
          <AppButton height={32} variant="primary" loading={loading} onPress={handleSearch}>
            查询
          </AppButton>
        </XStack>

        {error ? (
          <Text fontSize={12} color={'$red10' as never} numberOfLines={2}>
            {error}
          </Text>
        ) : null}

        <YStack
          width="100%"
          borderWidth={1}
          borderColor="$borderColor"
          rounded={8}
          overflow="hidden"
        >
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
        </YStack>

        <TablePager
          page={page}
          pageSize={pageSize}
          total={total}
          loading={loading}
          pageSizeOptions={PAGE_SIZE_OPTIONS}
          onPageChange={handlePageChange}
          onPageSizeChange={handlePageSizeChange}
        />
      </YStack>
    </AppModal>
  )
}

/**
 * 筛选栏里的「电站」字段：展示已选标签，点击打开选择弹窗。
 * 用法与受控输入一致（`value` + `onChange`）。
 */
export function StationPicker({ disabled, max = 10, onChange, value }: StationPickerProps) {
  const [open, setOpen] = useState(false)
  const tags = value.slice(0, 2)
  const rest = value.length - tags.length

  return (
    <>
      <XStack
        width="100%"
        height={32}
        rounded={6}
        borderWidth={1}
        borderColor="$borderColor"
        bg="$backgroundStrong"
        pl={8}
        pr={8}
        items="center"
        justify="space-between"
        gap={6}
        cursor={disabled ? 'not-allowed' : 'pointer'}
        opacity={disabled ? 0.55 : 1}
        hoverStyle={{ borderColor: '$borderColorHover' }}
        focusStyle={{ outlineWidth: 0 }}
        onPress={disabled ? undefined : () => setOpen(true)}
        aria-label={value.length > 0 ? `已选择 ${value.length} 个电站` : '请选择电站'}
      >
        <XStack flex={1} minW={0} gap={4} items="center" overflow="hidden">
          {tags.length === 0 ? (
            <Text fontSize={14} color="$placeholderColor" numberOfLines={1}>
              请选择电站（最多 {max} 个）
            </Text>
          ) : (
            <>
              {tags.map((option) => (
                <XStack key={option.uuid} maxW={140} shrink={1} minW={0} overflow="hidden">
                  <Tag size="sm" variant="processing">
                    {option.name || option.uuid}
                  </Tag>
                </XStack>
              ))}
              {rest > 0 ? (
                <Text fontSize={12} color="$gray10">
                  +{rest}
                </Text>
              ) : null}
            </>
          )}
        </XStack>
        <ChevronDown size={14} color={gray[500]} strokeWidth={1.75} />
      </XStack>

      <StationPickerModal
        open={open}
        value={value}
        max={max}
        onClose={() => setOpen(false)}
        onConfirm={(next) => {
          onChange(next)
          setOpen(false)
        }}
      />
    </>
  )
}
