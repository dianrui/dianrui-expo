import { openURL } from 'expo-linking'
import { useLocalSearchParams, useRouter } from 'expo-router'
import {
  Children,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { Platform, useWindowDimensions } from 'react-native'
import { Dialog, Image, ScrollView, Text, XStack, YStack } from 'tamagui'

import { PageBreadcrumb } from '@/components/PageBreadcrumb'
import { AppModal } from '@/components/kit/Modal'
import { AppInput } from '@/components/form/Input'
import { AppTextArea } from '@/components/form/TextArea'
import { AppButton } from '@/components/ui/Button'
import { ApiError, getApiOrigin } from '@/lib/api/client'
import {
  auditInspectionOrder,
  getInspectionCheckResultDict,
  getInspectionOrderDetail,
  updateInspectionOrder,
  type InspectionItem,
  type InspectionOrderDetail,
} from '@/lib/api/work-order-inspection'

/**
 * OAM 巡检单详情 / 编辑 / 审核页
 *
 * 源文件原为 `oam/work-orders/inspection.tsx`；该路由改为「巡检 / 组串工单
 * 列表」后，详情 / 编辑 / 审核实现整体迁到本文件（业务逻辑未改动），
 * 列表页的「查看 / 编辑 / 审核」跳转到 `/oam/work-orders/inspection-detail`。
 *
 * 对应源站：
 *  - inspection-view-modal.vue   （查看：基础信息 → 巡检项目列表 → 备注 → 关闭）
 *  - inspection-edit-modal.vue   （编辑：基础信息 → 巡检项目列表 → 备注 → 取消/提交）
 *  - 工单列表的审核弹窗           （审核：审核备注 → 驳回/审核通过）
 *
 * 页面参数（源站是弹窗 props，页面化后用 query 承载）：
 *  - id   巡检单 id（必填）
 *  - mode view / edit / audit（默认 view）
 *
 * 除源站弹窗的字段外，「基础信息」在摘要下方补充「摘要附件」：新建巡检单时
 * 上送的 3 张以内图片按缩略图展示，点击打开预览弹窗（源站查看弹窗漏了这一项，
 * 导致摘要配图无处可看）。
 */

type Mode = 'audit' | 'edit' | 'view'

type CheckResultOption = {
  id: number
  label: string
  value: string
}

type EditItem = {
  attachmentUrlList: string[]
  checkItem: string
  checkResultCode: null | string
  checkResultRemark: string
  checkType: string
  /** 服务端返回的字典 id，字典未命中时兜底 */
  fallbackCheckResultId: null | number
  id: string
  remark: string
  showUrlList: string[]
}

type Row = {
  attachmentUrlList: string[]
  checkItem: string
  checkResultCode: null | string
  checkResultRaw: null | string
  checkResultRemark: string
  checkType: string
  id: string
  remark: string
  showUrlList: string[]
}

type NoticeTone = 'error' | 'success' | 'warning'

type Notice = {
  text: string
  tone: NoticeTone
}

/** 源站 work-order-meta.ts 的枚举（仅巡检单相关部分） */
const STATE_LABELS: Record<string, string> = {
  Complete: '已完成',
  PendingAudit: '待审核',
  Processing: '进行中',
  Unstarted: '未开始',
}

const TYPE_LABELS: Record<string, string> = {
  ALARM_LOSS_ORDER: '告警消缺单',
  INSPECTION_ORDER: '巡检单',
  STRING_UPHOLD_ORDER: '组串维护单',
}

/**
 * 检查结果默认项：源站字典 order_inspection_item_check_result 为
 * normal(正常, id=1) / exception(异常, id=2)，字典不可用时沿用这两项。
 */
const DEFAULT_CHECK_RESULT_OPTIONS: CheckResultOption[] = [
  { id: 1, label: '正常', value: 'normal' },
  { id: 2, label: '异常', value: 'exception' },
]

const MODE_META: Record<Mode, { title: string }> = {
  audit: { title: '审核巡检单' },
  edit: { title: '编辑巡检单' },
  view: { title: '查看巡检单' },
}

const MODE_TABS: { label: string; value: Mode }[] = [
  { label: '查看', value: 'view' },
  { label: '编辑', value: 'edit' },
  { label: '审核', value: 'audit' },
]

const NOTICE_META: Record<
  NoticeTone,
  { bg: string; border: string; color: string }
> = {
  error: { bg: '$red2', border: '$red7', color: '$red10' },
  success: { bg: '$green2', border: '$green7', color: '$green10' },
  warning: { bg: '$yellow2', border: '$yellow7', color: '$yellow10' },
}

/** 与源站弹窗表格列宽一致（序号 64 / 附件 120 起，其余按内容略放宽） */
const COLUMN_WIDTHS = {
  checkItem: 240,
  checkType: 170,
  file: 130,
  index: 64,
  remark: 200,
  result: 220,
}

const TABLE_WIDTH =
  COLUMN_WIDTHS.index +
  COLUMN_WIDTHS.checkType +
  COLUMN_WIDTHS.checkItem +
  COLUMN_WIDTHS.remark +
  COLUMN_WIDTHS.result +
  COLUMN_WIDTHS.file

const CHECK_OK_COLOR = '#52c41a'
const CHECK_ERROR_COLOR = '#ff4d4f'

function display(value: unknown, fallback = '-') {
  if (value === null || value === undefined || value === '') return fallback
  return String(value)
}

function toId(value: unknown) {
  if (Array.isArray(value)) return String(value[0] ?? '').trim()
  if (value === null || value === undefined) return ''
  return String(value).trim()
}

function normalizeMode(value: unknown): Mode {
  const text = toId(value)
  if (text === 'edit' || text === 'audit') return text
  return 'view'
}

function errorText(error: unknown) {
  if (error instanceof ApiError) {
    if (error.code === 401) return '登录已过期，请重新登录后再试。'
    return error.message
  }
  return error instanceof Error ? error.message : '请求失败，请稍后重试'
}

function orderStateText(row: InspectionOrderDetail | null) {
  if (!row) return '-'
  const code = row.workOrderState ?? ''
  return STATE_LABELS[code] ?? row.workOrderStateDesc ?? (code || '-')
}

function orderTypeText(row: InspectionOrderDetail | null) {
  if (!row) return '-'
  const code = row.workOrderType ?? ''
  return TYPE_LABELS[code] ?? row.workOrderTypeDesc ?? (code || '-')
}

function extensionText(row: InspectionOrderDetail | null) {
  if (!row?.extensionStartTime && !row?.extensionEndTime) return '-'
  return `${row?.extensionStartTime || '-'} 至 ${row?.extensionEndTime || '-'}`
}

function summaryText(row: InspectionOrderDetail | null) {
  return display(row?.remarkPrompt || row?.description)
}

/**
 * 摘要附件：新建巡检单时上送 order 级 `attachmentUrlList`，详情接口按同一
 * 结构回显；预览地址优先取 `showUrlList`。个别环境只回相对地址，统一经
 * `resolveAttachmentUrl` 补网关前缀。
 */
const SUMMARY_ATTACHMENT_KEYS = [
  'showUrlList',
  'attachmentUrlList',
  'attachmentList',
  'fileList',
]

/** 后端可能回字符串数组 / `{ url, showUrl }` 对象数组 / 逗号分隔字符串，都兼容 */
function attachmentEntries(value: unknown): string[] {
  if (typeof value === 'string') {
    return value
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean)
  }
  if (!Array.isArray(value)) return []
  const urls: string[] = []
  for (const entry of value) {
    if (typeof entry === 'string') {
      if (entry.trim() !== '') urls.push(entry)
      continue
    }
    if (entry && typeof entry === 'object') {
      const record = entry as Record<string, unknown>
      const candidate =
        record.showUrl ?? record.url ?? record.fileUrl ?? record.path
      if (typeof candidate === 'string' && candidate.trim() !== '') {
        urls.push(candidate)
      }
    }
  }
  return urls
}

function summaryAttachmentUrls(row: InspectionOrderDetail | null) {
  if (!row) return []
  for (const key of SUMMARY_ATTACHMENT_KEYS) {
    const urls = attachmentEntries(row[key])
      .map(resolveAttachmentUrl)
      .filter(Boolean)
    if (urls.length > 0) return urls
  }
  return []
}

function auditText(code?: null | string) {
  const normalized = String(code ?? '')
    .replace(/_/g, '')
    .toUpperCase()
  if (normalized === 'PENDINGAUDIT') return '待审核'
  if (normalized === 'PASS') return '已通过'
  if (normalized === 'NOTPASS') return '未通过'
  return code ? String(code) : '-'
}

/** 源站仅在 workOrderAudit=PENDING_AUDIT 时提供「审核」入口；空值不阻断 */
function isPendingAudit(code?: null | string) {
  const normalized = String(code ?? '')
    .replace(/_/g, '')
    .toUpperCase()
  return normalized === '' || normalized === 'PENDINGAUDIT'
}

function resolveCheckResultCode(item: InspectionItem): null | string {
  if (item.checkResultCode) return item.checkResultCode
  if (item.checkResult === '正常') return 'normal'
  if (item.checkResult === '异常') return 'exception'
  return null
}

function optionId(options: CheckResultOption[], code: null | string) {
  return options.find((option) => option.value === code)?.id ?? null
}

function optionLabel(options: CheckResultOption[], code: null | string) {
  return options.find((option) => option.value === code)?.label ?? null
}

function rowResultLabel(row: Row, options: CheckResultOption[]) {
  return optionLabel(options, row.checkResultCode) ?? row.checkResultRaw ?? ''
}

/**
 * 附件地址可能是相对路径（源站直接放进 <a href>，由浏览器按同源解析）。
 * 这里补上接口 origin，原生端才能打开；完整 http(s) 地址原样保留。
 */
function resolveAttachmentUrl(url: string) {
  const text = url.trim()
  if (!text) return ''
  if (/^https?:\/\//i.test(text)) return text
  if (text.startsWith('//')) return `https:${text}`
  return `${getApiOrigin()}${text.startsWith('/') ? '' : '/'}${text}`
}

function NoticeBar({ notice }: { notice: Notice }) {
  const meta = NOTICE_META[notice.tone]
  return (
    <YStack
      rounded={10}
      borderWidth={1}
      px={14}
      py={10}
      bg={meta.bg as any}
      borderColor={meta.border as any}
      width="100%"
    >
      <Text fontSize={13} color={meta.color as any}>
        {notice.text}
      </Text>
    </YStack>
  )
}

/** 源站 .detail-panel / .edit-panel：白底卡片 + 左侧 3px 蓝色标题条 */
function Panel({
  children,
  note,
  title,
}: {
  children: ReactNode
  note?: string
  title: string
}) {
  return (
    <YStack
      bg="$backgroundStrong"
      borderWidth={1}
      borderColor="$borderColor"
      rounded={12}
      px={18}
      py={16}
      width="100%"
    >
      <XStack items="center" gap={10} mb={16} flexWrap="wrap">
        <XStack items="center" gap={10}>
          <YStack width={3} height={18} rounded={2} bg="#1677ff" />
          <Text fontSize={16} fontWeight="600" color="$color">
            {title}
          </Text>
        </XStack>
        {note ? (
          <Text fontSize={12} color="$gray10">
            {note}
          </Text>
        ) : null}
      </XStack>
      {children}
    </YStack>
  )
}

function MetaField({
  children,
  label,
  value,
}: {
  children?: ReactNode
  label: string
  value?: ReactNode
}) {
  return (
    <XStack gap={4} items="flex-start" minW={0} width="100%">
      <Text style={{ flexShrink: 0 }} fontSize={14} lineHeight={22} color="$gray10">
        {label}
      </Text>
      <YStack flex={1} minW={0}>
        {children ?? (
          <Text fontSize={14} lineHeight={22} color="$color">
            {value ?? '-'}
          </Text>
        )}
      </YStack>
    </XStack>
  )
}

/**
 * 源站 .detail-grid：宽屏 3 列、≤900 两列、≤600 单列。
 * RN 没有 CSS grid，这里按行分组并给最后一行补空位，保证列宽一致。
 */
function MetaGrid({
  children,
  columns,
}: {
  children: ReactNode
  columns?: number
}) {
  const { width } = useWindowDimensions()
  const effectiveColumns = columns ?? (width >= 900 ? 3 : width >= 600 ? 2 : 1)
  const fields = Children.toArray(children)
  const rows: ReactNode[][] = []
  for (let index = 0; index < fields.length; index += effectiveColumns) {
    rows.push(fields.slice(index, index + effectiveColumns))
  }
  return (
    <YStack width="100%">
      {rows.map((row, rowIndex) => (
        <XStack
          key={`meta-row-${rowIndex}`}
          gap={20}
          items="flex-start"
          width="100%"
          mb={rowIndex === rows.length - 1 ? 0 : 14}
        >
          {row.map((field, fieldIndex) => (
            <YStack key={`meta-field-${rowIndex}-${fieldIndex}`} flex={1} minW={0}>
              {field}
            </YStack>
          ))}
          {Array.from({ length: effectiveColumns - row.length }).map(
            (_, fillerIndex) => (
              <YStack key={`meta-filler-${rowIndex}-${fillerIndex}`} flex={1} />
            )
          )}
        </XStack>
      ))}
    </YStack>
  )
}

function CheckResultText({
  options,
  row,
}: {
  options: CheckResultOption[]
  row: Row
}) {
  const label =
    row.checkResultRaw ??
    optionLabel(options, row.checkResultCode) ??
    optionLabel(DEFAULT_CHECK_RESULT_OPTIONS, row.checkResultCode)
  if (!label) {
    return (
      <Text fontSize={13} color="$gray10">
        -
      </Text>
    )
  }
  return (
    <YStack gap={2} items="center" width="100%">
      <Text
        fontSize={13}
        color={row.checkResultCode === 'exception' ? CHECK_ERROR_COLOR : CHECK_OK_COLOR}
        text="center"
      >
        {label}
      </Text>
      {row.checkResultCode === 'exception' && row.checkResultRemark ? (
        <Text fontSize={11} color="$gray10" text="center">
          {row.checkResultRemark}
        </Text>
      ) : null}
    </YStack>
  )
}

function ResultPickerTrigger({
  disabled,
  label,
  onPress,
}: {
  disabled?: boolean
  label: string
  onPress: () => void
}) {
  return (
    <XStack
      height={36}
      width="100%"
      px={10}
      rounded={6}
      borderWidth={1}
      borderColor="$borderColor"
      bg="$background"
      justify="space-between"
      items="center"
      gap={8}
      opacity={disabled ? 0.55 : 1}
      cursor={disabled ? 'not-allowed' : 'pointer'}
      accessibilityRole="button"
      aria-disabled={disabled}
      onPress={disabled ? undefined : onPress}
      hoverStyle={disabled ? undefined : { borderColor: '$borderColorHover' }}
    >
      <Text
        flex={1}
        minW={0}
        fontSize={13}
        numberOfLines={1}
        color={label ? '$color' : '$gray10'}
      >
        {label || '请选择检查结果'}
      </Text>
      <Text fontSize={11} color="$gray10">
        ▾
      </Text>
    </XStack>
  )
}

/**
 * 结果选择：源站用 antd Select；RN 端用弹层选择，避免表格横向滚动时下拉被裁切。
 * 选项文字与字典一致（正常 / 异常），提交的是字典 id。
 */
function ResultPickerModal({
  onClose,
  onSelect,
  open,
  options,
  title,
  value,
}: {
  onClose: () => void
  onSelect: (value: string) => void
  open: boolean
  options: CheckResultOption[]
  title: string
  value: null | string
}) {
  return (
    <Dialog
      modal
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose()
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay bg="rgba(0,0,0,.35)" onPress={onClose} />
        <Dialog.Content
          width="100%"
          maxW={360}
          bg="$backgroundStrong"
          borderWidth={1}
          borderColor="$borderColor"
          rounded={12}
          p={16}
          gap={10}
        >
          <Dialog.Title fontSize={15} fontWeight="600" color="$color">
            {title}
          </Dialog.Title>
          {options.map((option) => {
            const active = option.value === value
            return (
              <XStack
                key={option.value}
                px={12}
                py={10}
                rounded={8}
                borderWidth={1}
                borderColor={(active ? '$blue8' : 'transparent') as any}
                bg={(active ? '$blue3' : 'transparent') as any}
                justify="space-between"
                items="center"
                cursor="pointer"
                hoverStyle={{ bg: active ? '$blue3' : '$backgroundHover' }}
                accessibilityRole="button"
                onPress={() => {
                  onSelect(option.value)
                  onClose()
                }}
              >
                <Text
                  fontSize={14}
                  color={active ? '$blue10' : '$color'}
                  fontWeight={active ? '600' : '400'}
                >
                  {option.label}
                </Text>
                {active ? (
                  <Text fontSize={13} color="$blue10">
                    ✓
                  </Text>
                ) : null}
              </XStack>
            )
          })}
          <XStack justify="flex-end">
            <AppButton size="sm" variant="outline" onPress={onClose}>
              取 消
            </AppButton>
          </XStack>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog>
  )
}

function AttachmentLinks({
  onOpenUrl,
  urls,
}: {
  onOpenUrl: (url: string) => void
  urls: string[]
}) {
  if (urls.length === 0) {
    return (
      <Text fontSize={13} color="$gray10">
        -
      </Text>
    )
  }
  return (
    <XStack flexWrap="wrap" gap={8}>
      {urls.map((url, index) => (
        <Text
          key={`${url}-${index}`}
          fontSize={13}
          color="$blue10"
          textDecorationLine="underline"
          cursor="pointer"
          accessibilityRole="link"
          pressStyle={{ opacity: 0.6 }}
          onPress={() => onOpenUrl(url)}
        >
          {`附件${index + 1}`}
        </Text>
      ))}
    </XStack>
  )
}

/** 源站新建巡检单的「摘要附件」：最多 3 张图，详情页只读显示缩略图 */
function SummaryAttachments({
  onPreview,
  urls,
}: {
  onPreview: (url: string) => void
  urls: string[]
}) {
  if (urls.length === 0) {
    return (
      <Text fontSize={14} lineHeight={22} color="$gray10">
        -
      </Text>
    )
  }
  return (
    <XStack flexWrap="wrap" gap={8}>
      {urls.map((url, index) => (
        <XStack
          key={`${url}-${index}`}
          width={100}
          height={100}
          p={8}
          borderWidth={1}
          borderColor="$borderColor"
          rounded={8}
          items="center"
          justify="center"
          cursor="pointer"
          aria-label={`查看摘要附件 ${index + 1}`}
          onPress={() => onPreview(url)}
          hoverStyle={{ borderColor: '#1677ff' }}
          pressStyle={{ opacity: 0.7 }}
        >
          <Image
            src={url}
            alt={`摘要附件 ${index + 1}`}
            width={82}
            height={82}
            objectFit="cover"
            rounded={4}
          />
        </XStack>
      ))}
    </XStack>
  )
}

function ResultCell({
  mode,
  onChangeRemark,
  onPickResult,
  options,
  row,
}: {
  mode: Mode
  onChangeRemark: (id: string, text: string) => void
  onPickResult: (id: string) => void
  options: CheckResultOption[]
  row: Row
}) {
  if (mode !== 'edit') {
    return <CheckResultText row={row} options={options} />
  }
  return (
    <YStack width="100%" gap={8}>
      <ResultPickerTrigger
        label={rowResultLabel(row, options)}
        onPress={() => onPickResult(row.id)}
      />
      {row.checkResultCode === 'exception' ? (
        <AppInput
          value={row.checkResultRemark}
          onChangeText={(text) => onChangeRemark(row.id, text)}
          placeholder="请填写异常原因"
        />
      ) : null}
    </YStack>
  )
}

function TableCell({
  center,
  children,
  header,
  last,
  width,
}: {
  center?: boolean
  children: ReactNode
  header?: boolean
  last?: boolean
  width: number
}) {
  return (
    <XStack
      width={width}
      px={12}
      py={11}
      items="center"
      justify={center ? 'center' : 'flex-start'}
      borderRightWidth={last ? 0 : 1}
      borderColor="$borderColor"
      bg={header ? '$blue3' : undefined}
    >
      {header ? (
        <Text
          fontSize={13}
          fontWeight="600"
          color="$color"
          width="100%"
          text={center ? 'center' : 'left'}
        >
          {children}
        </Text>
      ) : (
        children
      )}
    </XStack>
  )
}

function ItemsTable({
  mode,
  onChangeRemark,
  onOpenUrl,
  onPickResult,
  options,
  rows,
}: {
  mode: Mode
  onChangeRemark: (id: string, text: string) => void
  onOpenUrl: (url: string) => void
  onPickResult: (id: string) => void
  options: CheckResultOption[]
  rows: Row[]
}) {
  const { width } = useWindowDimensions()
  const narrow = width < 900
  const emptyText = mode === 'edit' ? '暂无巡检项目' : '暂无数据'

  if (narrow) {
    return (
      <YStack gap={10} width="100%">
        {rows.length === 0 ? (
          <YStack
            borderWidth={1}
            borderColor="$borderColor"
            rounded={10}
            py={22}
            items="center"
          >
            <Text fontSize={13} color="$gray10">
              {emptyText}
            </Text>
          </YStack>
        ) : (
          rows.map((row, index) => (
            <YStack
              key={row.id}
              borderWidth={1}
              borderColor="$borderColor"
              rounded={10}
              p={12}
              gap={8}
              bg="$background"
            >
              <XStack gap={10} items="flex-start">
                <Text width={92} style={{ flexShrink: 0 }} fontSize={12} color="$gray10">
                  序号
                </Text>
                <Text fontSize={12} color="$color">
                  {index + 1}
                </Text>
              </XStack>
              {(
                [
                  ['巡检项目', row.checkType || '-'],
                  ['检查范围', row.checkItem || '-'],
                  ['备注', row.remark || '-'],
                ] as const
              ).map(([label, value]) => (
                <XStack key={label} gap={10} items="flex-start">
                  <Text width={92} style={{ flexShrink: 0 }} fontSize={12} color="$gray10">
                    {label}
                  </Text>
                  <Text flex={1} minW={0} fontSize={12} color="$color">
                    {value}
                  </Text>
                </XStack>
              ))}
              <XStack gap={10} items="flex-start">
                <Text width={92} style={{ flexShrink: 0 }} fontSize={12} color="$gray10">
                  检查结果/修复
                </Text>
                <YStack flex={1} minW={0}>
                  <ResultCell
                    mode={mode}
                    options={options}
                    row={row}
                    onPickResult={onPickResult}
                    onChangeRemark={onChangeRemark}
                  />
                </YStack>
              </XStack>
              <XStack gap={10} items="flex-start">
                <Text width={92} style={{ flexShrink: 0 }} fontSize={12} color="$gray10">
                  附件
                </Text>
                <YStack flex={1} minW={0}>
                  <AttachmentLinks urls={row.showUrlList} onOpenUrl={onOpenUrl} />
                </YStack>
              </XStack>
            </YStack>
          ))
        )}
      </YStack>
    )
  }

  return (
    <ScrollView horizontal showsHorizontalScrollIndicator>
      <YStack
        minW={TABLE_WIDTH}
        borderWidth={1}
        borderColor="$borderColor"
        rounded={8}
        overflow="hidden"
      >
        <XStack borderBottomWidth={1} borderColor="$borderColor" bg="$blue3">
          <TableCell header center width={COLUMN_WIDTHS.index}>
            序号
          </TableCell>
          <TableCell header width={COLUMN_WIDTHS.checkType}>
            巡检项目
          </TableCell>
          <TableCell header width={COLUMN_WIDTHS.checkItem}>
            检查范围
          </TableCell>
          <TableCell header width={COLUMN_WIDTHS.remark}>
            备注
          </TableCell>
          <TableCell header center width={COLUMN_WIDTHS.result}>
            检查结果/修复
          </TableCell>
          <TableCell header center last width={COLUMN_WIDTHS.file}>
            附件
          </TableCell>
        </XStack>

        {rows.length === 0 ? (
          <XStack width={TABLE_WIDTH} py={22} items="center" justify="center">
            <Text fontSize={13} color="$gray10">
              {emptyText}
            </Text>
          </XStack>
        ) : (
          rows.map((row, index) => (
            <XStack
              key={row.id}
              items="stretch"
              borderBottomWidth={index === rows.length - 1 ? 0 : 1}
              borderColor="$borderColor"
            >
              <TableCell center width={COLUMN_WIDTHS.index}>
                <Text fontSize={13} color="$color">
                  {index + 1}
                </Text>
              </TableCell>
              <TableCell width={COLUMN_WIDTHS.checkType}>
                <Text width="100%" fontSize={13} color="$color">
                  {row.checkType || '-'}
                </Text>
              </TableCell>
              <TableCell width={COLUMN_WIDTHS.checkItem}>
                <Text width="100%" fontSize={13} color="$color">
                  {row.checkItem || '-'}
                </Text>
              </TableCell>
              <TableCell width={COLUMN_WIDTHS.remark}>
                <Text width="100%" fontSize={13} color="$color">
                  {row.remark || '-'}
                </Text>
              </TableCell>
              <TableCell center width={COLUMN_WIDTHS.result}>
                <ResultCell
                  mode={mode}
                  options={options}
                  row={row}
                  onPickResult={onPickResult}
                  onChangeRemark={onChangeRemark}
                />
              </TableCell>
              <TableCell center last width={COLUMN_WIDTHS.file}>
                <XStack width="100%" justify="center">
                  <AttachmentLinks urls={row.showUrlList} onOpenUrl={onOpenUrl} />
                </XStack>
              </TableCell>
            </XStack>
          ))
        )}
      </YStack>
    </ScrollView>
  )
}

function ModePill({
  active,
  disabled,
  label,
  onPress,
}: {
  active: boolean
  disabled?: boolean
  label: string
  onPress: () => void
}) {
  return (
    <YStack
      px={14}
      py={7}
      rounded={999}
      borderWidth={1}
      borderColor={(active ? '$blue8' : '$borderColor') as any}
      bg={(active ? '$blue3' : '$background') as any}
      opacity={disabled ? 0.4 : 1}
      cursor={disabled ? 'not-allowed' : 'pointer'}
      accessibilityRole="button"
      aria-disabled={disabled}
      pressStyle={{ opacity: 0.7 }}
      onPress={disabled ? undefined : onPress}
    >
      <Text
        fontSize={12}
        fontWeight={active ? '600' : '400'}
        color={active ? '$blue10' : '$gray11'}
      >
        {label}
      </Text>
    </YStack>
  )
}

/** 源站审核弹窗的「驳回」是 danger 按钮，这里用红色描边还原 */
function DangerButton({
  children,
  disabled,
  onPress,
}: {
  children: ReactNode
  disabled?: boolean
  onPress: () => void
}) {
  return (
    <XStack
      px={18}
      py={11}
      rounded={8}
      borderWidth={1}
      borderColor="$red7"
      bg="$red2"
      items="center"
      justify="center"
      opacity={disabled ? 0.5 : 1}
      cursor={disabled ? 'not-allowed' : 'pointer'}
      accessibilityRole="button"
      aria-disabled={disabled}
      pressStyle={{ opacity: 0.75 }}
      onPress={disabled ? undefined : onPress}
    >
      <Text fontSize={14} fontWeight="500" color="$red10">
        {children}
      </Text>
    </XStack>
  )
}

export default function InspectionOrderPage() {
  const router = useRouter()
  const params = useLocalSearchParams<{ id?: string; mode?: string }>()
  const id = toId(params.id)
  const modeParam = toId(params.mode)
  const { width } = useWindowDimensions()
  const compact = width < 600

  const [mode, setMode] = useState<Mode>(() => normalizeMode(modeParam))
  const [detail, setDetail] = useState<InspectionOrderDetail | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<null | string>(null)
  const [notice, setNotice] = useState<Notice | null>(null)
  const [form, setForm] = useState({
    contactOwner: '',
    contactPhone: '',
    remark: '',
  })
  const [editItems, setEditItems] = useState<EditItem[]>([])
  const [options, setOptions] = useState<CheckResultOption[]>(
    DEFAULT_CHECK_RESULT_OPTIONS
  )
  const [optionsFromDict, setOptionsFromDict] = useState(false)
  const [saving, setSaving] = useState(false)
  const [auditing, setAuditing] = useState(false)
  const [auditRemark, setAuditRemark] = useState('')
  const [pickerItemId, setPickerItemId] = useState<null | string>(null)
  const [previewUrl, setPreviewUrl] = useState<null | string>(null)
  const optionsRef = useRef(options)

  useEffect(() => {
    optionsRef.current = options
  }, [options])

  // 地址栏 mode 变化（浏览器前进/后退、直接改 URL）时同步本地模式
  useEffect(() => {
    setMode(normalizeMode(modeParam))
  }, [modeParam])

  const applyDetail = useCallback((row: InspectionOrderDetail) => {
    setForm({
      contactOwner: row.contactOwner ?? '',
      contactPhone: row.contactPhone ?? '',
      remark: row.remark ?? '',
    })
    setEditItems(
      (row.itemList ?? []).map((item) => ({
        attachmentUrlList: item.attachmentUrlList ?? [],
        checkItem: item.checkItem ?? '',
        checkResultCode: resolveCheckResultCode(item),
        checkResultRemark: item.checkResultRemark ?? '',
        checkType: item.checkType ?? '',
        fallbackCheckResultId: item.checkResultId ?? null,
        id: String(item.id),
        remark: item.remark ?? '',
        showUrlList: item.showUrlList ?? [],
      }))
    )
  }, [])

  const loadDetail = useCallback(async () => {
    if (!id) {
      setDetail(null)
      setError(null)
      setLoading(false)
      return false
    }
    setLoading(true)
    try {
      const row = await getInspectionOrderDetail(id)
      if (!row || row.id === undefined || row.id === null) {
        throw new Error('接口未返回巡检单数据')
      }
      setDetail(row)
      applyDetail(row)
      setError(null)
      return true
    } catch (err) {
      setDetail(null)
      setError(`加载巡检单失败：${errorText(err)}`)
      return false
    } finally {
      setLoading(false)
    }
  }, [applyDetail, id])

  useEffect(() => {
    void loadDetail()
  }, [loadDetail])

  // 检查结果字典（保存时提交字典 id；失败时沿用源站默认两项）
  useEffect(() => {
    let cancelled = false
    void (async () => {
      try {
        const dict = await getInspectionCheckResultDict()
        if (cancelled) return
        const list = (dict?.valueList ?? [])
          .map((item) => ({
            id: Number(item.id),
            label: String(item.desc ?? ''),
            value: String(item.code ?? ''),
          }))
          .filter(
            (item) =>
              Number.isFinite(item.id) &&
              item.label !== '' &&
              item.value !== ''
          )
        if (list.length > 0) {
          setOptions(list)
          setOptionsFromDict(true)
        }
      } catch {
        // 字典不可用时沿用默认两项（与源站 inspection-edit-modal.vue 一致）
      }
    })()
    return () => {
      cancelled = true
    }
  }, [])

  // 进入编辑模式时用详情重置表单（源站每次打开弹窗都会重新 load）
  useEffect(() => {
    if (mode === 'edit' && detail) applyDetail(detail)
    if (mode !== 'edit') setPickerItemId(null)
  }, [applyDetail, detail, mode])

  const switchMode = useCallback(
    (next: Mode) => {
      setMode(next)
      setNotice(null)
      if (next === 'audit') setAuditRemark('')
      try {
        router.setParams({ mode: next })
      } catch {
        // 静态部署下地址栏可能无法更新，本地模式已切换
      }
    },
    [router]
  )

  const goBackToList = useCallback(() => {
    router.push('/oam/work-orders/inspection?type=INSPECTION_ORDER' as any)
  }, [router])

  const openAttachment = useCallback(async (url: string) => {
    const target = resolveAttachmentUrl(url)
    if (!target) {
      setNotice({ text: '附件地址为空，无法打开。', tone: 'warning' })
      return
    }
    // 源站是 <a target="_blank">：Web 端保持新标签页打开，避免离开当前页面
    if (Platform.OS === 'web') {
      window.open(target, '_blank', 'noopener,noreferrer')
      return
    }
    try {
      await openURL(target)
    } catch {
      setNotice({
        text: '附件打开失败，请确认链接在浏览器中可访问。',
        tone: 'error',
      })
    }
  }, [])

  const updateCheckResult = useCallback((itemId: string, value: string) => {
    setEditItems((prev) =>
      prev.map((item) =>
        item.id === itemId
          ? {
              ...item,
              checkResultCode: value,
              // 与源站一致：非异常时清空异常原因
              checkResultRemark: value === 'exception' ? item.checkResultRemark : '',
            }
          : item
      )
    )
  }, [])

  const updateCheckResultRemark = useCallback((itemId: string, text: string) => {
    setEditItems((prev) =>
      prev.map((item) =>
        item.id === itemId ? { ...item, checkResultRemark: text } : item
      )
    )
  }, [])

  const submit = useCallback(async () => {
    if (!detail?.id) return
    const exception = editItems.find(
      (item) =>
        item.checkResultCode === 'exception' && !item.checkResultRemark.trim()
    )
    if (exception) {
      setNotice({
        text: `「${exception.checkItem}」检查结果为异常，请填写异常原因`,
        tone: 'warning',
      })
      return
    }
    setSaving(true)
    setNotice(null)
    try {
      await updateInspectionOrder({
        contactOwner: form.contactOwner,
        contactPhone: form.contactPhone,
        id: detail.id,
        itemList: editItems.map((item) => ({
          // 附件保持服务端返回值，避免提交本地文件名
          attachmentUrlList: item.attachmentUrlList,
          checkResultId:
            optionId(optionsRef.current, item.checkResultCode) ??
            item.fallbackCheckResultId,
          checkResultRemark:
            item.checkResultCode === 'exception' ? item.checkResultRemark : '',
          id: item.id,
        })),
        remark: form.remark,
      })
      const refreshed = await loadDetail()
      switchMode('view')
      setNotice({
        text: refreshed ? '保存成功' : '保存成功，但刷新详情失败，请重新加载。',
        tone: refreshed ? 'success' : 'warning',
      })
    } catch (err) {
      setNotice({ text: `保存失败：${errorText(err)}`, tone: 'error' })
    } finally {
      setSaving(false)
    }
  }, [detail, editItems, form, loadDetail, switchMode])

  const submitAudit = useCallback(
    async (audit: 'NOT_PASS' | 'PASS') => {
      if (!detail?.id) return
      if (audit === 'NOT_PASS' && !auditRemark.trim()) {
        setNotice({ text: '请填写审核备注', tone: 'warning' })
        return
      }
      setAuditing(true)
      setNotice(null)
      try {
        await auditInspectionOrder({
          audit,
          auditRemark: auditRemark.trim(),
          id: detail.id,
        })
        setAuditRemark('')
        const refreshed = await loadDetail()
        setNotice({
          text: refreshed ? '审核完成' : '审核完成，但刷新详情失败，请重新加载。',
          tone: refreshed ? 'success' : 'warning',
        })
      } catch (err) {
        setNotice({ text: `审核失败：${errorText(err)}`, tone: 'error' })
      } finally {
        setAuditing(false)
      }
    },
    [auditRemark, detail, loadDetail]
  )

  const stateCode = detail?.workOrderState ?? ''
  const canEdit = !detail || stateCode !== 'Complete'
  const canAudit = isPendingAudit(detail?.workOrderAudit)
  /** 源站列表按状态隐藏入口；直接带 mode 进入时降级为只读并给出说明 */
  const effectiveMode: Mode =
    mode === 'edit' && !canEdit
      ? 'view'
      : mode === 'audit' && !canAudit
        ? 'view'
        : mode

  const rows = useMemo<Row[]>(() => {
    if (effectiveMode === 'edit') {
      return editItems.map((item) => ({
        attachmentUrlList: item.attachmentUrlList,
        checkItem: item.checkItem,
        checkResultCode: item.checkResultCode,
        checkResultRaw: optionLabel(options, item.checkResultCode),
        checkResultRemark: item.checkResultRemark,
        checkType: item.checkType,
        id: item.id,
        remark: item.remark,
        showUrlList: item.showUrlList,
      }))
    }
    return (detail?.itemList ?? []).map((item) => ({
      attachmentUrlList: item.attachmentUrlList ?? [],
      checkItem: item.checkItem ?? '',
      checkResultCode: resolveCheckResultCode(item),
      checkResultRaw: item.checkResult ?? null,
      checkResultRemark: item.checkResultRemark ?? '',
      checkType: item.checkType ?? '',
      id: String(item.id),
      remark: item.remark ?? '',
      showUrlList: item.showUrlList ?? [],
    }))
  }, [detail, editItems, effectiveMode, options])

  const pickerRow = rows.find((row) => row.id === pickerItemId) ?? null
  const summaryAttachments = useMemo(
    () => summaryAttachmentUrls(detail),
    [detail]
  )
  const modeMeta = MODE_META[effectiveMode]

  return (
    <YStack gap={20} width="100%">
      <PageBreadcrumb
        pageTitle="巡检单"
        items={[{ label: '工单列表' }, { label: modeMeta.title }]}
       hideTitle />

      <YStack gap={8}>
        <XStack
          gap={12}
          items="flex-start"
          justify="space-between"
          flexWrap="wrap"
          width="100%"
        >
          <YStack flex={1} minW={240} gap={4}>
            <Text fontSize={24} fontWeight="700" color="$color" letterSpacing={-0.4}>
              {modeMeta.title}
            </Text>
            <Text fontSize={13} color="$gray10">
              {display(detail?.workOrderName, '巡检单')} ·{' '}
              {display(detail?.siteName)}
              {detail ? ` · 工单状态：${orderStateText(detail)}` : ''}
            </Text>
          </YStack>

          {detail ? (
            <XStack gap={6} flexWrap="wrap">
              {MODE_TABS.map((tab) => (
                <ModePill
                  key={tab.value}
                  active={effectiveMode === tab.value}
                  label={tab.label}
                  disabled={
                    tab.value === 'edit'
                      ? !canEdit
                      : tab.value === 'audit'
                        ? !canAudit
                        : false
                  }
                  onPress={() => switchMode(tab.value)}
                />
              ))}
            </XStack>
          ) : null}
        </XStack>

        {detail && !canEdit ? (
          <Text fontSize={12} color="$gray10">
            工单已完成，源站列表不提供「编辑」入口，编辑与保存已禁用。
          </Text>
        ) : null}
        {detail && !canAudit ? (
          <Text fontSize={12} color="$gray10">
            {`审核状态为「${auditText(detail.workOrderAudit)}」，源站仅在「待审核」时提供「审核」入口，审核操作已禁用。`}
          </Text>
        ) : null}
      </YStack>

      {!id ? (
        <YStack
          bg="$backgroundStrong"
          borderWidth={1}
          borderColor="$borderColor"
          rounded={12}
          p={28}
          items="center"
          gap={10}
        >
          <Text fontSize={14} color="$gray11" text="center">
            缺少巡检单 id
          </Text>
          <Text fontSize={12} color="$gray10" text="center">
            请从工单列表进入，或在地址中带上 ?id=巡检单id&amp;mode=view。
          </Text>
          <AppButton size="sm" onPress={goBackToList}>
            返回工单列表
          </AppButton>
        </YStack>
      ) : error ? (
        <YStack
          bg="$backgroundStrong"
          borderWidth={1}
          borderColor="$red7"
          rounded={12}
          p={18}
          gap={12}
        >
          <Text fontSize={13} color="$red10">
            {error}
          </Text>
          <XStack gap={8}>
            <AppButton size="sm" onPress={() => void loadDetail()}>
              重试
            </AppButton>
            <AppButton size="sm" variant="outline" onPress={goBackToList}>
              返回工单列表
            </AppButton>
          </XStack>
        </YStack>
      ) : loading && !detail ? (
        <Text fontSize={13} color="$gray10">
          加载中…
        </Text>
      ) : detail ? (
        <>
          <Panel title="基础信息">
            <MetaGrid>
              <MetaField label="电站名称：" value={display(detail.siteName)} />
              <MetaField
                label="工作负责人："
                value={display(detail.responsiblePerson)}
              />
              {effectiveMode === 'edit'
                ? [
                    <MetaField key="owner-edit" label="业主名：">
                      <AppInput
                        value={form.contactOwner}
                        onChangeText={(text) =>
                          setForm((prev) => ({ ...prev, contactOwner: text }))
                        }
                        placeholder="请输入业主名"
                      />
                    </MetaField>,
                    <MetaField key="phone-edit" label="业主电话：">
                      <AppInput
                        value={form.contactPhone}
                        onChangeText={(text) =>
                          setForm((prev) => ({ ...prev, contactPhone: text }))
                        }
                        placeholder="请输入业主电话"
                      />
                    </MetaField>,
                  ]
                : [
                    <MetaField
                      key="owner-view"
                      label="业主名："
                      value={display(detail.contactOwner)}
                    />,
                    <MetaField
                      key="phone-view"
                      label="业主电话："
                      value={display(detail.contactPhone)}
                    />,
                  ]}
              <MetaField
                label="屋顶结构："
                value={display(detail.roofStructure)}
              />
              <MetaField
                label="派单时间："
                value={display(detail.appointTime || detail.createdDate)}
              />
              <MetaField
                label="完成时间："
                value={display(detail.actualProcessingEndTime)}
              />
              <MetaField
                label="巡检类型："
                value={display(detail.inspectionType)}
              />
              <MetaField label="工单状态：" value={orderStateText(detail)} />
              {effectiveMode === 'edit'
                ? null
                : [
                    <MetaField
                      key="order-type"
                      label="工单类型："
                      value={orderTypeText(detail)}
                    />,
                    <MetaField
                      key="operation-man"
                      label="接单人："
                      value={display(detail.operationMan)}
                    />,
                    <MetaField
                      key="extension"
                      label="延期时间："
                      value={extensionText(detail)}
                    />,
                  ]}
            </MetaGrid>

            {effectiveMode !== 'edit' && detail.extensionRemark ? (
              <YStack mt={14}>
                <MetaField
                  label="延期原因："
                  value={display(detail.extensionRemark)}
                />
              </YStack>
            ) : null}

            <YStack mt={14}>
              <MetaField label="摘要：" value={summaryText(detail)} />
            </YStack>

            {effectiveMode === 'edit' ? null : (
              <YStack mt={14}>
                <MetaField label="摘要附件：">
                  <SummaryAttachments
                    urls={summaryAttachments}
                    onPreview={setPreviewUrl}
                  />
                </MetaField>
              </YStack>
            )}
          </Panel>

          <Panel
            note={
              effectiveMode === 'edit'
                ? '检查结果取自字典 order_inspection_item_check_result'
                : undefined
            }
            title="巡检项目列表"
          >
            <ItemsTable
              mode={effectiveMode}
              options={options}
              rows={rows}
              onOpenUrl={(url) => void openAttachment(url)}
              onPickResult={(itemId) => setPickerItemId(itemId)}
              onChangeRemark={updateCheckResultRemark}
            />
            {effectiveMode === 'edit' ? (
              <YStack mt={10} gap={4}>
                <Text fontSize={12} color="$gray10">
                  附件新增上传暂未接入：源站编辑弹窗的上传控件仅做本地预览（before-upload
                  返回 false），保存时回传的是服务端已有附件地址。
                </Text>
                {optionsFromDict ? null : (
                  <Text fontSize={12} color="$gray10">
                    检查结果字典未取到，暂按源站默认项（正常 / 异常）展示。
                  </Text>
                )}
              </YStack>
            ) : null}
          </Panel>

          <Panel title="备注">
            {effectiveMode === 'edit' ? (
              <YStack gap={6}>
                <AppTextArea
                  value={form.remark}
                  onChangeText={(text) =>
                    setForm((prev) => ({ ...prev, remark: text.slice(0, 255) }))
                  }
                  placeholder="请输入"
                  numberOfLines={4}
                />
                <XStack justify="flex-end">
                  <Text fontSize={12} color="$gray10">
                    {`${form.remark.length}/255`}
                  </Text>
                </XStack>
              </YStack>
            ) : (
              <YStack gap={6}>
                <YStack
                  minH={96}
                  borderWidth={1}
                  borderColor="$borderColor"
                  rounded={8}
                  bg="$background"
                  px={14}
                  py={10}
                >
                  <Text
                    fontSize={14}
                    color={detail.remark ? '$color' : '$gray10'}
                  >
                    {detail.remark || '暂无备注'}
                  </Text>
                </YStack>
                <XStack justify="flex-end">
                  <Text fontSize={12} color="$gray10">
                    {`${(detail.remark ?? '').length}/255`}
                  </Text>
                </XStack>
              </YStack>
            )}
          </Panel>

          {effectiveMode === 'audit' ? (
            <Panel title="审核工单">
              <YStack gap={14}>
                <MetaGrid columns={compact ? 1 : 2}>
                  <MetaField
                    label="名称"
                    value={display(detail.workOrderName)}
                  />
                  <MetaField label="电站" value={display(detail.siteName)} />
                  <MetaField
                    label="工作负责人："
                    value={display(detail.responsiblePerson)}
                  />
                  <MetaField
                    label="当前状态"
                    value={orderStateText(detail)}
                  />
                </MetaGrid>
                <MetaField label="工单说明" value={summaryText(detail)} />

                <YStack gap={6}>
                  <XStack gap={4} items="center" flexWrap="wrap">
                    <Text fontSize={14} color="$gray10">
                      审核备注
                    </Text>
                    {auditRemark.length === 0 ? (
                      <Text fontSize={14} color="$gray10">
                        （不通过时必填）
                      </Text>
                    ) : null}
                  </XStack>
                  <AppTextArea
                    value={auditRemark}
                    onChangeText={(text) => setAuditRemark(text.slice(0, 200))}
                    placeholder="请输入审核备注"
                    numberOfLines={3}
                  />
                  <XStack justify="flex-end">
                    <Text fontSize={12} color="$gray10">
                      {`${auditRemark.length}/200`}
                    </Text>
                  </XStack>
                </YStack>
              </YStack>
            </Panel>
          ) : null}

          <YStack
            bg="$backgroundStrong"
            borderWidth={1}
            borderColor="$borderColor"
            rounded={12}
            px={18}
            py={14}
            gap={12}
            width="100%"
          >
            {notice ? <NoticeBar notice={notice} /> : null}

            <XStack gap={10} flexWrap="wrap" justify="flex-end" items="center">
              {saving || auditing ? (
                <Text fontSize={12} color="$gray10" mr="auto">
                  {saving ? '提交中…' : '审核处理中…'}
                </Text>
              ) : null}
              {effectiveMode === 'edit' ? (
                <>
                  <AppButton
                    disabled={saving}
                    variant="outline"
                    onPress={() => switchMode('view')}
                  >
                    取 消
                  </AppButton>
                  <AppButton
                    disabled={saving || !detail.id}
                    onPress={() => void submit()}
                  >
                    提 交
                  </AppButton>
                </>
              ) : effectiveMode === 'audit' ? (
                <>
                  <AppButton
                    disabled={auditing}
                    variant="outline"
                    onPress={() => switchMode('view')}
                  >
                    取 消
                  </AppButton>
                  <DangerButton
                    disabled={auditing}
                    onPress={() => void submitAudit('NOT_PASS')}
                  >
                    驳 回
                  </DangerButton>
                  <AppButton
                    disabled={auditing}
                    onPress={() => void submitAudit('PASS')}
                  >
                    审核通过
                  </AppButton>
                </>
              ) : (
                <>
                  <AppButton variant="outline" onPress={goBackToList}>
                    返回列表
                  </AppButton>
                  {canEdit ? (
                    <AppButton
                      variant="outline"
                      onPress={() => switchMode('edit')}
                    >
                      编辑
                    </AppButton>
                  ) : null}
                  {canAudit ? (
                    <AppButton onPress={() => switchMode('audit')}>审核</AppButton>
                  ) : null}
                </>
              )}
            </XStack>
          </YStack>
        </>
      ) : null}

      <Text fontSize={12} color="$gray10">
        暂未实现：巡检单导出（源站依赖浏览器打印生成 PDF/CSV）与附件新增上传；
        页面仅通过详情接口展示、保存已有数据，不做本地假数据兜底。
      </Text>

      <AppModal
        open={previewUrl !== null}
        onClose={() => setPreviewUrl(null)}
        title="摘要附件预览"
        width={720}
        footer={
          <AppButton variant="default" onPress={() => setPreviewUrl(null)}>
            关闭
          </AppButton>
        }
      >
        <YStack
          width="100%"
          items="center"
          justify="center"
          bg="$background"
          rounded={8}
          p={8}
        >
          {previewUrl ? (
            <Image
              src={previewUrl}
              alt="摘要附件预览"
              width="100%"
              height={compact ? 220 : 360}
              maxW={640}
              objectFit="contain"
              rounded={4}
            />
          ) : null}
        </YStack>
      </AppModal>

      <ResultPickerModal
        open={Boolean(pickerRow)}
        options={options}
        title="请选择检查结果"
        value={pickerRow?.checkResultCode ?? null}
        onClose={() => setPickerItemId(null)}
        onSelect={(value) => {
          if (pickerItemId) updateCheckResult(pickerItemId, value)
        }}
      />
    </YStack>
  )
}
