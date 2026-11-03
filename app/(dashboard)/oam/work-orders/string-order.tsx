import { openURL } from 'expo-linking'
import { useLocalSearchParams, useRouter } from 'expo-router'
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { useWindowDimensions } from 'react-native'
import { Spinner, Text, XStack, YStack } from 'tamagui'

import { DataTable, type DataTableColumn } from '@/components/DataTable'
import { PageShell } from '@/components/PageShell'
import { AppInput } from '@/components/form/Input'
import { AppSelect } from '@/components/form/Select'
import { AppTextArea } from '@/components/form/TextArea'
import { FormItem } from '@/components/kit/FormItem'
import { CardBox } from '@/components/kit/TableShell'
import { Alert } from '@/components/ui/Alert'
import { AppButton } from '@/components/ui/Button'
import { useTemplateConfig } from '@/context/TemplateConfigContext'
import {
  brandPresets,
  error as errorColor,
  success,
  warning,
} from '@/theme/colors'
import { ApiError, getApiOrigin } from '@/lib/api/client'
import {
  getStringUpholdDetail,
  updateStringUphold,
  type StringUpholdDetail,
  type StringUpholdItem,
} from '@/lib/api/work-order-detail'

/**
 * OAM 组串维护单编辑 / 详情 —— 对照 aofeine-yz
 * `src/views/oam/devops/work-order/string-order.vue`
 *（源站路由：`/stringEdit/:id` 编辑、`/stringDetail/:id` 详情）：
 *
 * PageShell(编辑组串维护单 | 查看组串维护单)
 * ├─ CardBox 基础信息：电站名称 / 业主名 / 业主电话 / 装机容量 / 组串容量 /
 * │   年满发小时 / 报告时间 / 并网日期 / 派单时间 / 完成时间
 * ├─ CardBox 审核信息（仅详情态且已审核）：审核状态 / 审核备注
 * ├─ CardBox 异常组串列表：序号 / 逆变器名称 / 组串编码 / 状态 / 满发小时数 /
 * │   检查结果·修复 / 附件（+ 详情态已审核时：运维可行性）
 * ├─ CardBox 下一步建议
 * └─ 底部：保存(primary) + 返回(default)（仅编辑态可保存）
 *
 * 数据与行为沿用 `@/lib/api/work-order-detail`：
 * `getStringUpholdDetail` 读取详情，`updateStringUphold` 保存业主信息、
 * 每个组串的检查结果 / 其他说明 / 附件与下一步建议；业主电话 11 位校验、
 * 检查结果选 E（其他）必须填写说明，均与参考页一致。
 *
 * 路由参数（源站由路由区分，Expo 端用 query 承载）：
 *  - id   组串维护单 id（必填）
 *  - mode edit 编辑 / detail（缺省）详情
 */

type Mode = 'detail' | 'edit'

type EditableItem = StringUpholdItem & {
  attachmentUrlList: string[]
  checkResult: string
  checkResultRemark: string
  showUrlList: string[]
}

type Notice = { text: string; tone: 'error' | 'success' }

/** 参考页 `healthLevels`：0 差 / 1 可 / 2 中 / 3 良 / 4 优（取主题色板） */
const HEALTH_LEVELS: Record<number, { color: string; label: string }> = {
  0: { color: errorColor[500], label: '差' },
  1: { color: warning[600], label: '可' },
  2: { color: warning[500], label: '中' },
  3: { color: brandPresets.blue, label: '良' },
  4: { color: success[500], label: '优' },
}

/** 参考页 `checkResultOptions` */
const CHECK_RESULT_OPTIONS = [
  { label: '接线脱落', value: 'A' },
  { label: '污染严重', value: 'B' },
  { label: '遮挡', value: 'C' },
  { label: '设备故障', value: 'D' },
  { label: '其他（说明）', value: 'E' },
]

/** 参考页 `auditLabel` */
const AUDIT_LABELS: Record<string, string> = {
  NotAudit: '未审核',
  NotPass: '审核驳回',
  Pass: '审核通过',
}

const CARD_PADDING = 16
const GRID_GAP_X = 24
const GRID_GAP_Y = 16

/** 组串维护工单列表（返回目标，与巡检 / 组串列表页一致） */
const LIST_PATH = '/oam/work-orders/inspection'

function text(value: unknown) {
  if (value === null || value === undefined) return ''
  return typeof value === 'string' ? value : String(value)
}

function display(value: unknown, fallback = '-') {
  const result = text(value).trim()
  return result === '' ? fallback : result
}

function firstParam(value: string | string[] | undefined) {
  return Array.isArray(value) ? String(value[0] ?? '') : text(value)
}

function healthLevel(level: number) {
  return HEALTH_LEVELS[level] ?? HEALTH_LEVELS[0]
}

/** 参考页 `formatCheckResult` */
function formatCheckResult(item: EditableItem) {
  const code = text(item.checkResult)
  if (!code) return '-'
  const desc =
    text(item.checkResultDesc) ||
    CHECK_RESULT_OPTIONS.find((option) => option.value === code)?.label ||
    code
  const remark = text(item.checkResultRemark)
  return remark ? `${desc}：${remark}` : desc
}

/** 附件地址可能是相对路径（源站直接放进 <a href>），补上接口 origin */
function resolveAttachmentUrl(url: string) {
  const value = url.trim()
  if (!value) return ''
  if (/^https?:\/\//i.test(value)) return value
  if (value.startsWith('//')) return `https:${value}`
  return `${getApiOrigin()}${value.startsWith('/') ? '' : '/'}${value}`
}

function errorText(error: unknown, fallback = '请求失败，请稍后重试') {
  if (error instanceof ApiError) {
    if (error.code === 401) return '未登录或登录已过期，请重新登录后再试。'
    if (error.status >= 500 || error.code === 500) {
      return `服务端异常（HTTP ${error.status || 500}）：${error.message}`
    }
    return error.message || fallback
  }
  if (error instanceof Error && error.message.trim()) return error.message
  return fallback
}

/** 参考页 `.section-title`：左侧品牌色标题条 + 16/600 分组标题 */
function SectionTitle({ children }: { children: string }) {
  const { brandColor } = useTemplateConfig()
  return (
    <XStack items="center" gap={8}>
      <YStack width={4} height={16} rounded={2} bg={brandColor as never} />
      <Text fontSize={16} fontWeight="600" color="$color">
        {children}
      </Text>
    </XStack>
  )
}

/** 只读字段值：14px `$color`（参考页 Descriptions 的 value 样式） */
function ReadonlyValue({ value }: { value: string }) {
  return (
    <Text fontSize={14} lineHeight={22} color="$color">
      {value}
    </Text>
  )
}

/** 参考页 `.health-pill`：40px 圆角小标签，颜色按健康度取色板 */
function HealthPill({ level }: { level: number }) {
  const meta = healthLevel(level)
  return (
    <Text
      fontSize={14}
      lineHeight={22}
      px={10}
      rounded={12}
      borderWidth={1}
      bg={`${meta.color}1A` as never}
      borderColor={`${meta.color}3A` as never}
      color={meta.color as never}
    >
      {meta.label}
    </Text>
  )
}

export default function StringWorkOrderPage() {
  const router = useRouter()
  const params = useLocalSearchParams<{
    id?: string | string[]
    mode?: string | string[]
  }>()
  const { width } = useWindowDimensions()

  const orderId = firstParam(params.id).trim()
  const modeParam = firstParam(params.mode).trim().toLowerCase()
  /** 源站按路由区分编辑 / 详情；未显式指定时与 `stringDetail` 一致进入详情态 */
  const mode: Mode = modeParam === 'edit' ? 'edit' : 'detail'
  const pageTitle = mode === 'edit' ? '编辑组串维护单' : '查看组串维护单'

  /** 参考页 `descColumns` 的栅格思路 + spec §3：1 / 2 / 3 列 */
  const columns = width >= 1280 ? 3 : width >= 768 ? 2 : 1

  const [detail, setDetail] = useState<null | StringUpholdDetail>(null)
  const [items, setItems] = useState<EditableItem[]>([])
  const [contactOwner, setContactOwner] = useState('')
  const [contactPhone, setContactPhone] = useState('')
  const [remark, setRemark] = useState('')

  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<null | string>(null)
  const [formError, setFormError] = useState<null | string>(null)
  const [notice, setNotice] = useState<Notice | null>(null)
  const [saving, setSaving] = useState(false)

  const load = useCallback(async () => {
    if (!orderId) {
      setDetail(null)
      setItems([])
      setLoadError('缺少工单 ID（请从组串维护工单列表进入）')
      setLoading(false)
      return
    }
    setLoading(true)
    setLoadError(null)
    setFormError(null)
    try {
      const data = await getStringUpholdDetail(orderId)
      if (!data || data.id === undefined || data.id === null) {
        setDetail(null)
        setItems([])
        setLoadError('工单不存在（详情接口未返回数据）')
        return
      }
      setDetail(data)
      setContactOwner(text(data.contactOwner))
      setContactPhone(text(data.contactPhone))
      setRemark(text(data.remark))
      setItems(
        (data.data ?? []).map((item) => ({
          ...item,
          attachmentUrlList: Array.isArray(item.attachmentUrlList)
            ? item.attachmentUrlList
            : [],
          checkResult: text(item.checkResult),
          checkResultRemark: text(item.checkResultRemark),
          showUrlList: Array.isArray(item.showUrlList) ? item.showUrlList : [],
        }))
      )
    } catch (err) {
      setDetail(null)
      setItems([])
      setLoadError(`加载组串维护单失败：${errorText(err)}`)
    } finally {
      setLoading(false)
    }
  }, [orderId])

  useEffect(() => {
    void load()
  }, [load])

  const goBack = useCallback(() => {
    if (router.canGoBack()) {
      router.back()
      return
    }
    router.replace(
      {
        pathname: LIST_PATH,
        params: { type: 'STRING_UPHOLD_ORDER' },
      } as any
    )
  }, [router])

  const updateItem = useCallback(
    (id: string, patch: Partial<EditableItem>) => {
      setItems((prev) =>
        prev.map((item) =>
          String(item.id) === id ? { ...item, ...patch } : item
        )
      )
    },
    []
  )

  const openAttachment = useCallback(async (url: string) => {
    const target = resolveAttachmentUrl(url)
    if (!target) return
    try {
      await openURL(target)
    } catch (err) {
      setNotice({ text: `附件打开失败：${errorText(err)}`, tone: 'error' })
    }
  }, [])

  const submit = useCallback(async () => {
    if (saving || !detail?.id || mode !== 'edit') return
    setFormError(null)
    setNotice(null)

    // 参考页校验：业主电话 11 位；检查结果选 E 时必须填写其他说明
    if (contactPhone && !/^\d{11}$/.test(contactPhone)) {
      setFormError('请输入11位业主电话')
      return
    }
    const invalid = items.find(
      (item) => item.checkResult === 'E' && !item.checkResultRemark.trim()
    )
    if (invalid) {
      setFormError(`请填写「${display(invalid.stringName, '')}」的其他说明`)
      return
    }

    setSaving(true)
    try {
      await updateStringUphold({
        contactOwner,
        contactPhone,
        id: detail.id,
        list: items.map((item) => ({
          attachmentUrlList: item.attachmentUrlList,
          checkResult: item.checkResult || null,
          checkResultRemark: item.checkResultRemark,
          id: item.id,
        })),
        remark,
      })
      setNotice({ text: '保存成功！', tone: 'success' })
      await load()
    } catch (err) {
      setFormError(`保存失败：${errorText(err, '保存失败')}`)
    } finally {
      setSaving(false)
    }
  }, [contactOwner, contactPhone, detail?.id, items, load, mode, remark, saving])

  const auditVisible = useMemo(
    () =>
      ['NotPass', 'PASS', 'Pass'].includes(
        text(detail?.workOrderAudit)
      ),
    [detail?.workOrderAudit]
  )

  /** 一张组串维护单可以包含多个组串任务（多任务）；这里给出任务/逆变器汇总。 */
  const taskSummary = useMemo(() => {
    const inverters = new Set(
      items.map((item) => text(item.inverterName).trim()).filter(Boolean)
    )
    return { count: items.length, inverters: inverters.size }
  }, [items])

  const auditText = useMemo(() => {
    const desc = text(detail?.workOrderAuditDesc).trim()
    if (desc) return desc
    return AUDIT_LABELS[text(detail?.workOrderAudit)] ?? '-'
  }, [detail?.workOrderAudit, detail?.workOrderAuditDesc])

  const reportTime =
    detail?.reportStartTime && detail?.reportEndTime
      ? `${detail.reportStartTime}至${detail.reportEndTime}`
      : '-'

  /** 参考页 DescriptionsItem 顺序（业主名 / 业主电话在编辑态为输入框） */
  const basicFields: { key: string; node: ReactNode }[] = [
    {
      key: 'siteName',
      node: (
        <FormItem label="电站名称" horizontal>
          <ReadonlyValue value={display(detail?.siteName)} />
        </FormItem>
      ),
    },
    {
      key: 'contactOwner',
      node: (
        <FormItem label="业主名" horizontal>
          {mode === 'edit' ? (
            <AppInput
              value={contactOwner}
              onChangeText={setContactOwner}
              placeholder="业主名"
              maxLength={30}
            />
          ) : (
            <ReadonlyValue value={display(detail?.contactOwner)} />
          )}
        </FormItem>
      ),
    },
    {
      key: 'contactPhone',
      node: (
        <FormItem label="业主电话" horizontal>
          {mode === 'edit' ? (
            <AppInput
              value={contactPhone}
              onChangeText={(value) =>
                setContactPhone(value.replace(/\D/g, '').slice(0, 11))
              }
              placeholder="业主电话"
              maxLength={11}
              keyboardType="phone-pad"
            />
          ) : (
            <ReadonlyValue value={display(detail?.contactPhone)} />
          )}
        </FormItem>
      ),
    },
    {
      key: 'installCapacity',
      node: (
        <FormItem label="装机容量" horizontal>
          <ReadonlyValue value={`${detail?.installCapacity ?? '-'} kWp`} />
        </FormItem>
      ),
    },
    {
      key: 'totalCapacity',
      node: (
        <FormItem label="组串容量" horizontal>
          <ReadonlyValue value={`${detail?.totalCapacity ?? '-'} kWp`} />
        </FormItem>
      ),
    },
    {
      key: 'serviceHoursYear',
      node: (
        <FormItem label="年满发小时" horizontal>
          <ReadonlyValue value={`${detail?.serviceHoursYear ?? '-'} h`} />
        </FormItem>
      ),
    },
    {
      key: 'reportTime',
      node: (
        <FormItem label="报告时间" horizontal>
          <ReadonlyValue value={reportTime} />
        </FormItem>
      ),
    },
    {
      key: 'gridConnectionDate',
      node: (
        <FormItem label="并网日期" horizontal>
          <ReadonlyValue value={display(detail?.gridConnectionDate)} />
        </FormItem>
      ),
    },
    {
      key: 'appointTime',
      node: (
        <FormItem label="派单时间" horizontal>
          <ReadonlyValue value={display(detail?.appointTime)} />
        </FormItem>
      ),
    },
    {
      key: 'actualProcessingEndTime',
      node: (
        <FormItem label="完成时间" horizontal>
          <ReadonlyValue value={display(detail?.actualProcessingEndTime)} />
        </FormItem>
      ),
    },
  ]

  const fieldRows: { key: string; node: ReactNode }[][] = []
  for (let index = 0; index < basicFields.length; index += columns) {
    fieldRows.push(basicFields.slice(index, index + columns))
  }

  /** 参考页 columns：编辑态检查结果列更宽；详情态已审核时多「运维可行性」 */
  const allColumns: DataTableColumn<EditableItem>[] = [
    {
      align: 'center',
      key: 'index',
      title: '序号',
      width: 64,
      render: (_item, index) => (
        <Text fontSize={14} color="$color">
          {index + 1}
        </Text>
      ),
    },
    {
      key: 'inverterName',
      title: '逆变器名称',
      width: 150,
      render: (item) => (
        <Text fontSize={14} color="$color" numberOfLines={2}>
          {display(item.inverterName)}
        </Text>
      ),
    },
    {
      key: 'stringName',
      title: '组串编码',
      width: 120,
      render: (item) => (
        <Text fontSize={14} color="$color" numberOfLines={1}>
          {display(item.stringName)}
        </Text>
      ),
    },
    {
      align: 'center',
      key: 'status',
      title: '状态',
      width: 100,
      render: (item) => <HealthPill level={Number(item.stringHealthLevel ?? 0)} />,
    },
    {
      key: 'serviceHours',
      title: '满发小时数',
      width: 120,
      render: (item) => (
        <Text fontSize={14} color="$color" numberOfLines={1}>
          {display(item.serviceHours)}
        </Text>
      ),
    },
    {
      key: 'checkResult',
      title: '检查结果/修复',
      width: mode === 'edit' ? 260 : 200,
      render: (item) =>
        mode === 'edit' ? (
          <YStack width="100%" gap={8}>
            <AppSelect
              options={CHECK_RESULT_OPTIONS}
              value={item.checkResult}
              placeholder="请选择检查结果"
              allowClear
              onChange={(value) =>
                updateItem(String(item.id), {
                  checkResult: value,
                  checkResultRemark: value === 'E' ? item.checkResultRemark : '',
                })
              }
            />
            {item.checkResult === 'E' ? (
              <AppInput
                value={item.checkResultRemark}
                onChangeText={(value) =>
                  updateItem(String(item.id), {
                    checkResultRemark: value.slice(0, 200),
                  })
                }
                placeholder="请输入其他说明（必填项）"
                maxLength={200}
                hint={`${item.checkResultRemark.length}/200`}
              />
            ) : null}
          </YStack>
        ) : (
          <Text fontSize={14} color="$color" numberOfLines={3}>
            {formatCheckResult(item)}
          </Text>
        ),
    },
    {
      key: 'attachment',
      title: '附件',
      width: 150,
      render: (item) => {
        const urls =
          item.showUrlList.length > 0 ? item.showUrlList : item.attachmentUrlList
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
              <AppButton
                key={`${item.id}-file-${index}`}
                size="xs"
                variant="link"
                onPress={() => void openAttachment(url)}
              >
                {`附件${index + 1}`}
              </AppButton>
            ))}
          </XStack>
        )
      },
    },
  ]

  if (mode !== 'edit' && auditVisible) {
    allColumns.push({
      align: 'center',
      key: 'pvType',
      title: '运维可行性',
      width: 150,
      render: (item) => (
        <Text fontSize={14} color="$color" numberOfLines={1}>
          {display(item.pvTypeDesc)}
        </Text>
      ),
    })
  }

  return (
    <PageShell title={pageTitle}>
      {loadError ? (
        <YStack width="100%" gap={10}>
          <Alert variant="error" title="加载失败" message={loadError} />
          <XStack gap={8} flexWrap="wrap" justify="flex-end">
            <AppButton
              size="sm"
              variant="default"
              disabled={loading}
              onPress={() => void load()}
            >
              重试
            </AppButton>
            <AppButton size="sm" variant="default" onPress={goBack}>
              返回
            </AppButton>
          </XStack>
        </YStack>
      ) : null}

      {formError ? (
        <Alert variant="error" title="请检查表单" message={formError} />
      ) : null}

      {notice ? (
        <Alert
          variant={notice.tone === 'success' ? 'success' : 'error'}
          title={notice.tone === 'success' ? '操作成功' : '操作失败'}
          message={notice.text}
        />
      ) : null}

      {loading ? (
        <CardBox p={28} items="center">
          <Spinner size="large" color="$gray9" />
        </CardBox>
      ) : !detail ? (
        <CardBox p={28} items="center" gap={10}>
          <Text fontSize={14} color="$gray11" text="center">
            组串维护单不存在
          </Text>
          <Text fontSize={12} color="$gray10" text="center">
            请确认链接中的 id 是否正确，或返回组串维护工单列表重新进入。
          </Text>
          <AppButton size="sm" variant="default" onPress={goBack}>
            返回
          </AppButton>
        </CardBox>
      ) : (
        <>
          <CardBox p={CARD_PADDING} gap={16}>
            <SectionTitle>基础信息</SectionTitle>
            <YStack width="100%" gap={GRID_GAP_Y}>
              {fieldRows.map((row) => (
                <XStack
                  key={row.map((field) => field.key).join('-')}
                  width="100%"
                  gap={GRID_GAP_X}
                  items="flex-start"
                >
                  {row.map((field) => (
                    <YStack key={field.key} flex={1} minW={0}>
                      {field.node}
                    </YStack>
                  ))}
                  {Array.from({ length: columns - row.length }).map(
                    (_, index) => (
                      <YStack
                        key={`${row[0]?.key ?? 'row'}-filler-${index}`}
                        flex={1}
                        minW={0}
                      />
                    )
                  )}
                </XStack>
              ))}
            </YStack>
          </CardBox>

          {mode !== 'edit' && auditVisible ? (
            <CardBox p={CARD_PADDING} gap={16}>
              <SectionTitle>审核信息</SectionTitle>
              <YStack width="100%" gap={GRID_GAP_Y}>
                <FormItem label="审核状态" horizontal>
                  <ReadonlyValue value={auditText} />
                </FormItem>
                <FormItem label="审核备注" horizontal>
                  <ReadonlyValue value={display(detail.auditRemark)} />
                </FormItem>
              </YStack>
            </CardBox>
          ) : null}

          <CardBox p={CARD_PADDING} gap={16} flatOnPhone>
            <XStack width="100%" items="center" justify="space-between" gap={12} flexWrap="wrap">
              <SectionTitle>异常组串列表</SectionTitle>
              <Text fontSize={12} color="$gray10">
                共 {taskSummary.count} 个组串任务，涉及 {taskSummary.inverters} 台逆变器
              </Text>
            </XStack>
            <DataTable
              columns={allColumns}
              rows={items}
              emptyText="暂无数据"
              rowKey={(item) => String(item.id)}
            />
          </CardBox>

          <CardBox p={CARD_PADDING} gap={16}>
            <SectionTitle>下一步建议</SectionTitle>
            <FormItem horizontal hint={`${remark.length}/255`}>
              <AppTextArea
                value={remark}
                onChangeText={(value) => setRemark(value.slice(0, 255))}
                placeholder="请输入"
                numberOfLines={5}
                disabled={mode !== 'edit'}
              />
            </FormItem>
          </CardBox>

          {/* 底部操作条：编辑态 保存 + 返回；详情态仅返回（参考页详情无提交） */}
          <XStack width="100%" gap={10} items="center" justify="flex-end">
            {mode === 'edit' ? (
              <AppButton
                variant="primary"
                loading={saving}
                disabled={saving}
                onPress={() => void submit()}
              >
                保存
              </AppButton>
            ) : null}
            <AppButton variant="default" disabled={saving} onPress={goBack}>
              返回
            </AppButton>
          </XStack>
        </>
      )}
    </PageShell>
  )
}
