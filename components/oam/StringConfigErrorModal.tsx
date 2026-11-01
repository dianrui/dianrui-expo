import { useCallback, useEffect, useMemo, useState } from 'react'
import { Platform } from 'react-native'
import { Download, Search } from 'lucide-react-native'
import { Spinner, Text, XStack, YStack } from 'tamagui'

import { DataTable, type DataTableColumn } from '@/components/DataTable'
import { TablePager } from '@/components/TablePager'
import { AppModal } from '@/components/kit/Modal'
import { EmptyState } from '@/components/kit/EmptyState'
import { FormItem } from '@/components/kit/FormItem'
import { Tag } from '@/components/kit/Tag'
import { AppInput } from '@/components/form/Input'
import { AppSelect } from '@/components/form/Select'
import { AppTextArea } from '@/components/form/TextArea'
import { Alert } from '@/components/ui/Alert'
import { AppButton } from '@/components/ui/Button'
import { ApiError } from '@/lib/api/client'
import { getDictByKey } from '@/lib/api/string-detail'
import { createWorkOrderStringHealth } from '@/lib/api/string-health'
import {
  exportStringConfigError,
  getStringConfigError,
  type StringConfigErrorItem,
  type StringConfigErrorParams,
} from '@/lib/api/string'

/**
 * 疑似配置异常组串（组串预判问题）
 *
 * 结构对照 aofeine-yz `oam/powerstation/string/index.vue` 的
 * 「疑似配置异常组串」弹窗：运维经理 / 电站名称 / 展开后的电站 SN、电流阈值，
 * 表格列与源站一致；额外提供「生成工单」——把选中的预判组串合并成一张
 * 组串维护工单（一张工单多个组串任务）。
 */

type Option = { label: string; value: string }

export type StringConfigErrorModalProps = {
  /** 从组串信息页带入的电站筛选，减少首屏全量数据量 */
  initialStation?: string
  managerOptions: Option[]
  onClose: () => void
  /** 生成工单 / 导出后的页面提示 */
  onNotice?: (message: string) => void
  open: boolean
  stationOptions: Option[]
}

const PAGE_SIZE_OPTIONS = [10, 20, 50]
const DEFAULT_PAGE_SIZE = 10

/** 源站 `PV_TYPE_FALLBACK`：字典不可用时仍能显示中文 */
const PV_TYPE_FALLBACK: Record<string, string> = {
  GIVE_UP_TREATMENT: '无法处理型',
  NORMAL: '正常运维型',
  WAITING_FOR_RECOVERY: '等待恢复型',
}

function isNil(value: unknown) {
  return value === '' || value === null || value === undefined
}

function textOrDash(value: unknown) {
  return isNil(value) ? '-' : String(value)
}

function decimalOrDash(value: unknown) {
  if (isNil(value)) return '-'
  const number = Number(value)
  return Number.isFinite(number) ? number.toFixed(2) : String(value)
}

function errorText(error: unknown, fallback = '请求失败，请稍后重试') {
  if (error instanceof ApiError) {
    if (error.code === 401) return '未登录或登录已过期，请重新登录后再试。'
    return error.message || fallback
  }
  return error instanceof Error && error.message.trim() ? error.message : fallback
}

function numberOrUndefined(value: string) {
  const trimmed = value.trim()
  if (!trimmed) return undefined
  const parsed = Number(trimmed)
  return Number.isFinite(parsed) ? parsed : undefined
}

export function StringConfigErrorModal({
  initialStation,
  managerOptions,
  onClose,
  onNotice,
  open,
  stationOptions,
}: StringConfigErrorModalProps) {
  const [manager, setManager] = useState('')
  const [station, setStation] = useState('')
  const [expanded, setExpanded] = useState(false)
  const [sns, setSns] = useState('')
  const [minCurrent, setMinCurrent] = useState('')
  const [maxCurrent, setMaxCurrent] = useState('')

  const [rows, setRows] = useState<StringConfigErrorItem[]>([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE)
  const [loading, setLoading] = useState(false)
  const [loadedOnce, setLoadedOnce] = useState(false)
  const [error, setError] = useState<null | string>(null)
  const [selectedKeys, setSelectedKeys] = useState<string[]>([])
  const [pvTypeMap, setPvTypeMap] = useState<Record<string, string>>({})
  const [exporting, setExporting] = useState(false)

  const [orderOpen, setOrderOpen] = useState(false)
  const [orderTitle, setOrderTitle] = useState('组串预判问题处理工单')
  const [orderOwner, setOrderOwner] = useState('')
  const [orderReceiver, setOrderReceiver] = useState('')
  const [orderRemark, setOrderRemark] = useState('')
  const [orderError, setOrderError] = useState<null | string>(null)
  const [submitting, setSubmitting] = useState(false)

  const buildParams = useCallback((): StringConfigErrorParams => {
    const params: StringConfigErrorParams = { filterError: true }
    if (manager) params.chargeperson = manager
    if (station) params.siteUuid = station
    if (sns.trim()) params.sns = sns.trim()
    const min = numberOrUndefined(minCurrent)
    const max = numberOrUndefined(maxCurrent)
    if (min !== undefined) params.notConfiguredDcCurrent = min
    if (max !== undefined) params.configuredDcCurrent = max
    return params
  }, [manager, maxCurrent, minCurrent, sns, station])

  const load = useCallback(
    async (params: StringConfigErrorParams) => {
      setLoading(true)
      setError(null)
      try {
        const body = await getStringConfigError(params)
        setRows(body.data ?? [])
        setTotal(body.total ?? body.data?.length ?? 0)
        setPage(1)
        setSelectedKeys([])
      } catch (err) {
        setRows([])
        setTotal(0)
        setError(errorText(err, '疑似配置异常组串加载失败'))
      } finally {
        setLoading(false)
        setLoadedOnce(true)
      }
    },
    []
  )

  useEffect(() => {
    if (!open) return
    setExpanded(false)
    setManager('')
    setStation(initialStation ?? '')
    setSns('')
    setMinCurrent('')
    setMaxCurrent('')
    setOrderOpen(false)
    setOrderError(null)
    setSelectedKeys([])
    setRows([])
    setTotal(0)
    setLoadedOnce(false)
    const initialParams: StringConfigErrorParams = { filterError: true }
    if (initialStation) {
      initialParams.siteUuid = initialStation
      void load(initialParams)
    }
    void (async () => {
      try {
        const dict = await getDictByKey('pv_type')
        const map: Record<string, string> = {}
        for (const item of dict?.valueList ?? []) map[item.code] = item.desc
        setPvTypeMap(map)
      } catch {
        setPvTypeMap({})
      }
    })()
  }, [initialStation, load, open])

  const query = () => {
    void load(buildParams())
  }

  const reset = () => {
    setManager('')
    setStation('')
    setSns('')
    setMinCurrent('')
    setMaxCurrent('')
    setRows([])
    setTotal(0)
    setPage(1)
    setSelectedKeys([])
    setLoadedOnce(false)
    setError(null)
  }

  const pvTypeText = (code?: null | string) => {
    if (!code) return '-'
    return pvTypeMap[code] ?? PV_TYPE_FALLBACK[code] ?? code
  }

  const pagedRows = useMemo(
    () => rows.slice((page - 1) * pageSize, page * pageSize),
    [page, pageSize, rows]
  )

  const selectedRows = useMemo(
    () => rows.filter((row) => row.id && selectedKeys.includes(String(row.id))),
    [rows, selectedKeys]
  )

  const columns: DataTableColumn<StringConfigErrorItem>[] = [
    {
      align: 'center',
      key: 'index',
      title: '序号',
      width: 60,
      render: (row) => (
        <Text fontSize={14} color="$color">
          {rows.findIndex((item) => item.id === row.id) + 1}
        </Text>
      ),
    },
    {
      key: 'siteName',
      title: '电站名称',
      width: 230,
      render: (row) => (
        <Text fontSize={14} color="$color" numberOfLines={2}>
          {textOrDash(row.siteName)}
        </Text>
      ),
    },
    {
      key: 'deviceName',
      title: '设备名称',
      width: 170,
      render: (row) => (
        <Text fontSize={14} color="$color" numberOfLines={2}>
          {textOrDash(row.deviceName)}
        </Text>
      ),
    },
    {
      align: 'center',
      key: 'pvIndex',
      title: '组串',
      width: 80,
      render: (row) => (
        <Text fontSize={14} color="$color">
          {textOrDash(row.pvIndex)}
        </Text>
      ),
    },
    {
      align: 'center',
      key: 'dcCurrent',
      title: '电流',
      width: 90,
      render: (row) => (
        <Text fontSize={14} color="$color">
          {decimalOrDash(row.dcCurrent)}
        </Text>
      ),
    },
    {
      align: 'center',
      key: 'moduleQuantity',
      title: '组件数量',
      width: 100,
      render: (row) => (
        <Text fontSize={14} color="$color">
          {textOrDash(row.moduleQuantity)}
        </Text>
      ),
    },
    {
      align: 'center',
      key: 'maxModulePower',
      title: '组件最大功率(w)',
      width: 140,
      render: (row) => (
        <Text fontSize={14} color="$color">
          {decimalOrDash(row.maxModulePower)}
        </Text>
      ),
    },
    {
      align: 'center',
      key: 'stringCapacity',
      title: '组串容量(wp)',
      width: 130,
      render: (row) => (
        <Text fontSize={14} color="$color">
          {decimalOrDash(row.stringCapacity)}
        </Text>
      ),
    },
    {
      align: 'center',
      key: 'coefficient',
      title: '系数',
      width: 80,
      render: (row) => (
        <Text fontSize={14} color="$color">
          {textOrDash(row.coefficient)}
        </Text>
      ),
    },
    {
      align: 'center',
      key: 'pvType',
      title: '运维可行性',
      width: 120,
      render: (row) => <Tag size="sm">{pvTypeText(row.pvType)}</Tag>,
    },
    {
      key: 'remark',
      title: '备注',
      width: 150,
      render: (row) => (
        <Text fontSize={14} color="$gray10" numberOfLines={2}>
          {textOrDash(row.remark)}
        </Text>
      ),
    },
  ]

  const exportRows = async () => {
    if (Platform.OS !== 'web') {
      setError('导出 xlsx 目前仅支持网页端。')
      return
    }
    if (rows.length === 0) {
      setError('暂无可导出的数据')
      return
    }
    setExporting(true)
    setError(null)
    try {
      const blob = await exportStringConfigError(buildParams())
      const doc = (globalThis as { document?: any }).document
      if (!doc) throw new Error('当前环境不支持下载')
      const url = doc.defaultView?.URL?.createObjectURL?.(blob) ?? URL.createObjectURL(blob)
      const link = doc.createElement('a')
      link.href = url
      link.download = `疑似配置异常组串_${new Date().toISOString().slice(0, 10)}.xlsx`
      doc.body.appendChild(link)
      link.click()
      link.remove()
      doc.defaultView?.URL?.revokeObjectURL?.(url)
      onNotice?.('导出成功')
    } catch (err) {
      setError(`导出失败：${errorText(err)}`)
    } finally {
      setExporting(false)
    }
  }

  const openOrder = () => {
    if (selectedRows.length === 0) {
      setError('请先勾选需要生成工单的组串')
      return
    }
    setOrderTitle('组串预判问题处理工单')
    setOrderOwner(String(selectedRows[0]?.chargeperson ?? ''))
    setOrderReceiver('')
    setOrderRemark(
      `预判问题组串 ${selectedRows.length} 个：${selectedRows
        .slice(0, 5)
        .map((row) => `${row.deviceName ?? ''} ${row.pvIndex ?? ''}`.trim())
        .join('、')}${selectedRows.length > 5 ? ' 等' : ''}`
    )
    setOrderError(null)
    setOrderOpen(true)
  }

  const submitOrder = async () => {
    if (submitting) return
    if (!orderOwner.trim()) {
      setOrderError('请选择工作负责人')
      return
    }
    const ids = selectedRows
      .map((row) => String(row.id ?? ''))
      .filter((id) => id.length > 0)
    if (ids.length === 0) {
      setOrderError('选中的组串缺少 id，无法生成工单')
      return
    }
    setSubmitting(true)
    setOrderError(null)
    try {
      await createWorkOrderStringHealth({
        operationMan: orderReceiver.trim() || undefined,
        remark: orderRemark.trim() || undefined,
        responsiblePerson: orderOwner.trim(),
        siteUuid: station || undefined,
        stringHealthIdList: ids,
        workOrderName: orderTitle.trim() || '组串预判问题处理工单',
      })
      setOrderOpen(false)
      setSelectedKeys([])
      onNotice?.(`已生成工单「${orderTitle.trim() || '组串预判问题处理工单'}」，包含 ${ids.length} 个组串任务。`)
      onClose()
    } catch (err) {
      setOrderError(errorText(err, '生成工单失败'))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <>
      <AppModal
        open={open}
        onClose={onClose}
        title="疑似配置异常组串"
        width={1280}
        footer={
          <XStack width="100%" items="center" justify="space-between" gap={8} flexWrap="wrap">
            <Text fontSize={12} color="$gray10">
              共 {total} 条，已选 {selectedRows.length} 条
            </Text>
            <XStack gap={8}>
              <AppButton variant="default" onPress={onClose}>
                关闭
              </AppButton>
            </XStack>
          </XStack>
        }
      >
        <YStack width="100%" gap={12}>
          {error ? <Alert variant="error" title="操作失败" message={error} /> : null}

          <YStack
            width="100%"
            p={12}
            gap={10}
            rounded={8}
            borderWidth={1}
            borderColor="$borderColor"
            bg="$gray2"
          >
            <XStack width="100%" items="flex-end" gap={12} flexWrap="wrap">
              <YStack width={180}>
                <FormItem label="运维经理">
                  <AppSelect
                    size="sm"
                    options={managerOptions}
                    value={manager}
                    placeholder="请选择"
                    allowClear
                    onChange={setManager}
                  />
                </FormItem>
              </YStack>
              <YStack width={220}>
                <FormItem label="电站名称">
                  <AppSelect
                    size="sm"
                    options={stationOptions}
                    value={station}
                    placeholder="请选择电站"
                    allowClear
                    onChange={setStation}
                  />
                </FormItem>
              </YStack>
              <XStack gap={8} ml="auto" items="center">
                <AppButton size="sm" variant="default" onPress={reset}>
                  重置
                </AppButton>
                <AppButton size="sm" variant="primary" onPress={query}>
                  查询
                </AppButton>
                <AppButton size="sm" variant="link" onPress={() => setExpanded((prev) => !prev)}>
                  {expanded ? '收起' : '展开'}
                </AppButton>
              </XStack>
            </XStack>

            {expanded ? (
              <XStack width="100%" items="flex-end" gap={12} flexWrap="wrap">
                <YStack width={220}>
                  <FormItem label="电站SN号">
                    <AppInput
                      size="sm"
                      value={sns}
                      onChangeText={setSns}
                      placeholder="请输入"
                      allowClear
                    />
                  </FormItem>
                </YStack>
                <YStack width={180}>
                  <FormItem label="未配置组串电流阈值">
                    <AppInput
                      size="sm"
                      value={minCurrent}
                      onChangeText={setMinCurrent}
                      placeholder="请输入"
                      keyboardType="decimal-pad"
                      allowClear
                    />
                  </FormItem>
                </YStack>
                <YStack width={180}>
                  <FormItem label="已配置组串电流阈值">
                    <AppInput
                      size="sm"
                      value={maxCurrent}
                      onChangeText={setMaxCurrent}
                      placeholder="请输入"
                      keyboardType="decimal-pad"
                      allowClear
                    />
                  </FormItem>
                </YStack>
              </XStack>
            ) : null}
          </YStack>

          <XStack width="100%" items="center" gap={8}>
            <AppButton
              size="sm"
              variant="default"
              loading={exporting}
              disabled={loading || exporting}
              startIcon={<Download color="#667085" size={16} />}
              onPress={() => void exportRows()}
            >
              导出
            </AppButton>
            <AppButton
              size="sm"
              variant="primary"
              disabled={selectedRows.length === 0}
              onPress={openOrder}
            >
              生成工单（{selectedRows.length}）
            </AppButton>
            <XStack items="center" gap={4} ml="auto">
              <Search color="#98a2b3" size={14} />
              <Text fontSize={12} color="$gray10">
                预判规则：组串电流与配置容量不匹配
              </Text>
            </XStack>
          </XStack>

          {loading ? (
            <YStack width="100%" items="center" py={40} gap={10}>
              <Spinner size="large" color="$gray9" />
              <Text fontSize={12} color="$gray10" text="center">
                正在加载预判组串（全量数据较大，约需 15-30 秒），请稍候…
              </Text>
            </YStack>
          ) : !loadedOnce ? (
            <YStack width="100%" items="center" py={40} gap={10}>
              <Text fontSize={14} fontWeight="500" color="$color" text="center">
                请选择电站后查询
              </Text>
              <Text fontSize={12} color="$gray10" text="center" maxW={520}>
                不选择电站直接点「查询」会加载全部预判组串（约 1-3 万条，15-30 秒）；选择电站后通常 1-2 秒返回。
              </Text>
              <AppButton size="sm" variant="primary" onPress={query}>
                查询全部
              </AppButton>
            </YStack>
          ) : rows.length === 0 ? (
            <EmptyState text="暂无数据" />
          ) : (
            <>
              <DataTable
                columns={columns}
                rows={pagedRows}
                rowKey={(row) => String(row.id ?? '')}
                size="middle"
                selectable
                selectedKeys={selectedKeys}
                onSelectionChange={setSelectedKeys}
              />
              <TablePager
                page={page}
                pageSize={pageSize}
                total={total}
                loading={loading}
                pageSizeOptions={PAGE_SIZE_OPTIONS}
                showSizeChanger
                onPageChange={setPage}
                onPageSizeChange={(size) => {
                  setPageSize(size)
                  setPage(1)
                }}
              />
            </>
          )}
        </YStack>
      </AppModal>

      {/* 生成工单（多任务） */}
      <AppModal
        open={orderOpen}
        onClose={() => setOrderOpen(false)}
        title="生成组串维护工单"
        width={560}
        footer={
          <XStack gap={8} justify="flex-end" width="100%">
            <AppButton variant="default" onPress={() => setOrderOpen(false)}>
              取消
            </AppButton>
            <AppButton variant="primary" loading={submitting} onPress={() => void submitOrder()}>
              生成
            </AppButton>
          </XStack>
        }
      >
        <YStack width="100%" gap={12}>
          {orderError ? <Alert variant="error" title="生成失败" message={orderError} /> : null}
          <Text fontSize={12} color="$gray10">
            一张工单包含 {selectedRows.length} 个组串任务，生成后可在「组串维护工单」中查看。
          </Text>

          <FormItem label="工单名称" required>
            <AppInput value={orderTitle} onChangeText={setOrderTitle} placeholder="请输入工单名称" />
          </FormItem>
          <FormItem label="工作负责人" required>
            <AppSelect
              options={managerOptions}
              value={orderOwner}
              placeholder="请选择工作负责人"
              allowClear
              onChange={setOrderOwner}
            />
          </FormItem>
          <FormItem label="接单人">
            <AppSelect
              options={managerOptions}
              value={orderReceiver}
              placeholder="请选择接单人（可选）"
              allowClear
              onChange={setOrderReceiver}
            />
          </FormItem>
          <FormItem label="备注">
            <AppTextArea
              value={orderRemark}
              onChangeText={setOrderRemark}
              placeholder="请输入备注"
              numberOfLines={3}
              minH={70}
            />
          </FormItem>
        </YStack>
      </AppModal>
    </>
  )
}
