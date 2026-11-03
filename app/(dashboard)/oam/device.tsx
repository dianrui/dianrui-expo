import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { Platform } from 'react-native'
import { useRouter } from 'expo-router'
import * as DocumentPicker from 'expo-document-picker'
import { Image } from 'expo-image'
import { Text, XStack, YStack } from 'tamagui'

import { DataTable, type DataTableColumn } from '@/components/DataTable'
import { TablePager } from '@/components/TablePager'
import { PageShell } from '@/components/PageShell'
import { FilterCard, FilterGrid, FilterRow, TableCard } from '@/components/kit/TableShell'
import { useSessionState } from '@/lib/useSessionState'
import { TableTabs } from '@/components/kit/TableTabs'
import { TableToolbar } from '@/components/kit/TableToolbar'
import { ImageSourceSheet, type ImageSource } from '@/components/kit/ImageSourceSheet'
import { AppModal, ConfirmModal } from '@/components/kit/Modal'
import { Tag } from '@/components/kit/Tag'
import { AppInput } from '@/components/form/Input'
import { AppSelect } from '@/components/form/Select'
import { AppTextArea } from '@/components/form/TextArea'
import { AppButton } from '@/components/ui/Button'
import { Checkbox } from '@/components/form/Checkbox'
import { ErrorState } from '@/components/kit/ErrorState'
import { Alert } from '@/components/ui/Alert'
import { useAlarmPolicy } from '@/context/AlarmPolicyContext'
import { pickFromCamera, pickFromLibrary } from '@/lib/imagePicker'
import {
  deleteDevice,
  getDevicePage,
  getDeviceTypes,
  type DeviceRow,
  type DeviceType,
} from '@/lib/api/device'
import { getPowerstationList } from '@/lib/api/device-edit'
import { getDictByKey } from '@/lib/api/string-detail'
import { uploadStringDrawing } from '@/lib/api/string'
import { getApiOrigin, request, requestBody } from '@/lib/api/client'

/**
 * 设备列表 —— 对照 aofeine-yz `oam/powerstation/device/index.vue`：
 * 页头（获取逆变器 / 新建设备）→ 筛选（ID / 设备名称 / 电站 / 状态 / 是否虚拟 / 地区）
 * → 表格卡（设备类型页签 + 工具栏 → 表格 → 分页）→ 行操作（编辑 / 组串配置 / 删除）
 * → 批量逆变器组串配置 → 列设置。
 * 数据接口、参数拼装、分页与删除逻辑保持原实现（`@/lib/api/device`）。
 */

const PAGE_SIZE_OPTIONS = [10, 20, 50, 100]
const DEFAULT_PAGE_SIZE = 10

/** 源站 `tableTypes` 兜底：设备类型接口不可用时仍能渲染页签 */
const FALLBACK_TYPES: DeviceType[] = [
  { name: 'Inverter', title: '逆变器' },
  { name: 'GaugeTable', title: '计量表' },
  { name: 'MeteorologicalStation', title: '气象站' },
  { name: 'MunicipalElectricityMonitoring', title: '市电监测' },
  { name: 'Camera', title: '摄像头' },
  { name: 'DryBrushRobot', title: '干刷机器人' },
]

/** 源站 `alarmstateOptions` / `enum.alarmstate` */
const ALARM_OPTIONS = [
  { label: '在线', value: 'Normal' },
  { label: '离线', value: 'Offline' },
  { label: '告警', value: 'Alarm' },
]

const ALARM_LABELS: Record<string, string> = {
  Alarm: '告警',
  Normal: '在线',
  Offline: '离线',
}

/** 源站 `stateColor`：Alarm warning / Normal success / Offline error */
const ALARM_TAGS: Record<string, 'error' | 'success' | 'warning'> = {
  Alarm: 'warning',
  Normal: 'success',
  Offline: 'error',
}

/** 源站 `enum.usagestatus` */
const USAGE_LABELS: Record<string, string> = {
  Discard: '已弃用',
  InUse: '使用中',
}

/** 源站 `virtualOptions` */
const VIRTUAL_OPTIONS = [
  { label: '是', value: 'true' },
  { label: '否', value: 'false' },
]

/** 源站 `ALL_COLUMN_KEYS`（列设置「恢复默认」的目标） */
const ALL_COLUMN_KEYS = [
  'sn',
  'esnCode',
  'name',
  'powerStationName',
  'modelname',
  'alarmstate',
  'usagestatus',
  'createddate',
  'offlinetime',
  'changeddate',
]

const BATCH_TYPE_OPTIONS = [
  { label: '批量配置', value: '0' },
  { label: '批量配置奇数PV', value: '1' },
  { label: '批量配置偶数PV', value: '2' },
]

/* -------------------------------------------------------------------------- */
/* 组串配置接口（源站 `string_management`；lib/api 尚未导出，暂在本页调用）      */
/* -------------------------------------------------------------------------- */

const STRING_BASE = '/api/aofei-power-station/PowerStation/string_management'

type StringConfigItem = {
  attachment?: Record<string, string>
  attachmentIdList?: string[]
  coefficient?: number
  id?: string
  maxModulePower?: number
  moduleQuantity?: number
  pvIndex: string
  pvType?: string
  remark?: string
  sn?: string
  stringCapacity?: number
}

function getStringConfig(sn: string) {
  return request<null | StringConfigItem[]>(`${STRING_BASE}/v2/getStringConfig`, {
    params: { sn },
  })
}

function setStringConfig(data: { sn: string; stringConfigDTOList: StringConfigItem[] }) {
  return requestBody<unknown>(`${STRING_BASE}/v2/setStringConfig`, {
    body: data,
    method: 'POST',
  })
}

function batchSetInverterStringConfig(data: {
  snList: string[]
  stringConfigDTOList: StringConfigItem[]
}) {
  return requestBody<unknown>(`${STRING_BASE}/batchSetInverterStringConfig`, {
    body: data,
    method: 'POST',
  })
}

/* -------------------------------------------------------------------------- */
/* helpers                                                                    */
/* -------------------------------------------------------------------------- */

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : '请求失败，请稍后重试'
}

/** 附件地址可能是相对路径，补上接口 origin 后再交给 Image / 预览。 */
function resolveImageUrl(url?: string) {
  const value = (url ?? '').trim()
  if (!value) return ''
  if (/^https?:\/\//i.test(value)) return value
  if (value.startsWith('//')) return `https:${value}`
  return `${getApiOrigin()}${value.startsWith('/') ? '' : '/'}${value}`
}

function display(value: unknown, fallback = '-') {
  if (value === null || value === undefined || value === '') return fallback
  return String(value)
}

function formatDate(value?: string) {
  return value ? String(value).slice(0, 10) : '-'
}

function toggleKey(list: string[], key: string) {
  return list.includes(key) ? list.filter((item) => item !== key) : [...list, key]
}

type Filters = {
  alarmstate: string
  id: string
  isVirtually: string
  name: string
  powerStationName: string
  province: string
}

const EMPTY_FILTERS: Filters = {
  alarmstate: '',
  id: '',
  isVirtually: '',
  name: '',
  powerStationName: '',
  province: '',
}

/* -------------------------------------------------------------------------- */
/* 组串配置弹窗（对照 `device/modules/string-config-modal.vue`）                 */
/* -------------------------------------------------------------------------- */

type StringRow = {
  attachments: Array<{ id: string; url?: string }>
  coefficient: string
  editing: boolean
  id?: string
  key: string
  maxModulePower: string
  moduleQuantity: string
  pvIndex: string
  pvType: string
  remark: string
  stringCapacity: string
}

let stringRowSeq = 0

function nextRowKey() {
  stringRowSeq += 1
  return `string-row-${stringRowSeq}`
}

function toText(value: unknown) {
  if (value === null || value === undefined) return ''
  return String(value)
}

function toNumber(value: string) {
  const trimmed = value.trim()
  if (trimmed === '') return undefined
  const parsed = Number(trimmed)
  return Number.isNaN(parsed) ? undefined : parsed
}

function fromDTO(item: StringConfigItem): StringRow {
  const ids = item.attachmentIdList ?? []
  return {
    attachments: ids.map((id) => ({ id, url: item.attachment?.[id] })),
    coefficient: toText(item.coefficient),
    editing: false,
    id: item.id,
    key: nextRowKey(),
    maxModulePower: toText(item.maxModulePower),
    moduleQuantity: toText(item.moduleQuantity),
    pvIndex: toText(item.pvIndex),
    pvType: toText(item.pvType),
    remark: toText(item.remark),
    stringCapacity: toText(item.stringCapacity),
  }
}

function newStringRow(pvIndex: string): StringRow {
  return {
    attachments: [],
    coefficient: '',
    editing: true,
    key: nextRowKey(),
    maxModulePower: '',
    moduleQuantity: '',
    pvIndex,
    pvType: '',
    remark: '',
    stringCapacity: '',
  }
}

function maxPvNumber(rows: StringRow[]) {
  return rows.reduce((max, row) => {
    const value = Number.parseInt(row.pvIndex.replace(/^PV/i, ''), 10)
    return Number.isNaN(value) ? max : Math.max(max, value)
  }, 0)
}

function StringConfigModal({
  onClose,
  onSaved,
  open,
  sns,
}: {
  onClose: () => void
  onSaved: (message: string) => void
  open: boolean
  sns: string[]
}) {
  const [rows, setRows] = useState<StringRow[]>([])
  const [pvTypeOptions, setPvTypeOptions] = useState<Array<{ label: string; value: string }>>([])
  const [loading, setLoading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<null | string>(null)
  const [notice, setNotice] = useState<null | string>(null)
  const [uploadingKey, setUploadingKey] = useState<null | string>(null)
  /** 待选择来源的上传目标行 */
  const [uploadTarget, setUploadTarget] = useState<null | StringRow>(null)
  const [previewUrl, setPreviewUrl] = useState('')

  // 批量配置
  const [isBatch, setIsBatch] = useState(false)
  const [batchType, setBatchType] = useState('')
  const [batch, setBatch] = useState({
    coefficient: '',
    count: '',
    maxModulePower: '',
    pvType: '',
    remark: '',
    stringCapacity: '',
  })

  // 备注编辑 / 提交确认（避免在弹窗内再嵌套 Dialog）
  const [remarkKey, setRemarkKey] = useState<null | string>(null)
  const [remarkDraft, setRemarkDraft] = useState('')
  const [pendingConfirm, setPendingConfirm] = useState<null | string>(null)

  const isMulti = sns.length > 1

  useEffect(() => {
    if (!open) return
    let cancelled = false
    setRows([])
    setError(null)
    setNotice(null)
    setIsBatch(false)
    setBatchType('')
    setBatch({
      coefficient: '',
      count: '',
      maxModulePower: '',
      pvType: '',
      remark: '',
      stringCapacity: '',
    })
    setRemarkKey(null)
    setPendingConfirm(null)
    setLoading(true)

    void (async () => {
      try {
        const dict = await getDictByKey('pv_type').catch(() => null)
        if (cancelled) return
        if (dict?.valueList) {
          setPvTypeOptions(dict.valueList.map((item) => ({ label: item.desc, value: item.code })))
        }
        const sn = sns[0]
        if (sn) {
          const list = await getStringConfig(sn).catch(() => null)
          if (cancelled) return
          setRows((list ?? []).map(fromDTO))
        }
      } finally {
        if (!cancelled) setLoading(false)
      }
    })()

    return () => {
      cancelled = true
    }
  }, [open, sns])

  const patchRow = (key: string, patch: Partial<StringRow>) =>
    setRows((prev) => prev.map((row) => (row.key === key ? { ...row, ...patch } : row)))

  const pvTypeLabel = (value: string) =>
    pvTypeOptions.find((option) => option.value === value)?.label ?? display(value)

  const matchBatchType = (pvIndex: string) => {
    const number = Number.parseInt(pvIndex.replace(/^PV/i, ''), 10) || 0
    if (batchType === '1') return number % 2 === 1
    if (batchType === '2') return number % 2 === 0
    return true
  }

  const applyBatch = () => {
    if (!isBatch) return
    setRows((prev) => {
      const count = Number(batch.count)
      let next = [...prev]
      if (count >= 1) {
        next = next.slice(0, count)
        let pv = maxPvNumber(next) + 1
        while (next.length < count) {
          next.push(newStringRow(`PV${pv}`))
          pv += 1
        }
      }
      return next.map((row) => {
        if (!matchBatchType(row.pvIndex)) return row
        return {
          ...row,
          coefficient: batch.coefficient || row.coefficient,
          maxModulePower: batch.maxModulePower || row.maxModulePower,
          pvType: batch.pvType || row.pvType,
          remark: batch.remark || row.remark,
          stringCapacity: batch.stringCapacity || row.stringCapacity,
        }
      })
    })
  }

  const handleBatchSave = () => {
    applyBatch()
    setIsBatch(false)
    setNotice('批量配置已应用到当前组串')
  }

  const handleAddRows = () => {
    const count = Number(batch.count) > 0 ? Math.trunc(Number(batch.count)) : 5
    setRows((prev) => {
      const next = [...prev]
      let pv = maxPvNumber(next) + 1
      for (let index = 0; index < count; index += 1) {
        next.push(newStringRow(`PV${pv}`))
        pv += 1
      }
      return next
    })
  }

  const handleAddRow = () => {
    setRows((prev) => [...prev, newStringRow(`PV${maxPvNumber(prev) + 1}`)])
  }

  const handleDeleteRow = (key: string) => {
    setRows((prev) => prev.filter((row) => row.key !== key))
    if (remarkKey === key) setRemarkKey(null)
  }

  const openRemark = (row: StringRow) => {
    setRemarkKey(row.key)
    setRemarkDraft(row.remark)
  }

  const saveRemark = () => {
    if (remarkKey) patchRow(remarkKey, { remark: remarkDraft })
    setRemarkKey(null)
  }

  /** 组串图纸上传：先在「拍照 / 相册 / 文件」里选来源，再上传并写回当前行。 */
  const handleUploadDrawing = (row: StringRow) => {
    if (uploadingKey) return
    setError(null)
    setNotice(null)
    setUploadTarget(row)
  }

  const runUpload = async (source: ImageSource) => {
    const row = uploadTarget
    setUploadTarget(null)
    if (!row) return
    setError(null)
    setNotice(null)
    try {
      let picked: { uri: string; name: string; mimeType: string; size?: number; file?: File } | null =
        null

      if (source === 'camera') {
        picked = await pickFromCamera()
      } else if (source === 'library') {
        picked = await pickFromLibrary()
      } else {
        const result = await DocumentPicker.getDocumentAsync({
          type: ['image/jpeg', 'image/png'],
          multiple: false,
          copyToCacheDirectory: true,
          base64: false,
        })
        if (result.canceled) return
        const asset = result.assets?.[0]
        if (!asset) return
        picked = {
          uri: asset.uri,
          name: asset.name,
          mimeType: asset.mimeType ?? 'image/jpeg',
          size: asset.size,
          file: asset.file,
        }
      }
      if (!picked) return

      if (picked.size && picked.size > 10 * 1024 * 1024) {
        setError('图纸大小不能超过 10 兆')
        return
      }
      const mimeType = picked.mimeType ?? 'image/jpeg'
      if (
        !['image/jpeg', 'image/png'].includes(mimeType) &&
        !/\.(jpe?g|png)$/i.test(picked.name)
      ) {
        setError('仅支持 JPG / PNG 格式的图纸')
        return
      }

      setUploadingKey(row.key)
      const data = await uploadStringDrawing({
        file: picked.file,
        mimeType,
        name: picked.name,
        uri: picked.uri,
      })
      const id = Object.keys(data ?? {})[0]
      if (!id) throw new Error('上传接口未返回附件 id')
      patchRow(row.key, {
        attachments: [...row.attachments, { id, url: data[id] }],
      })
      setNotice('图纸上传成功')
    } catch (err) {
      setError(`图纸上传失败：${errorMessage(err)}`)
    } finally {
      setUploadingKey(null)
    }
  }

  const removeDrawing = (rowKeyValue: string, id: string) => {
    const target = rows.find((row) => row.key === rowKeyValue)
    if (!target) return
    patchRow(rowKeyValue, {
      attachments: target.attachments.filter((item) => item.id !== id),
    })
  }

  const doSave = async () => {
    setSaving(true)
    setError(null)
    try {
      const list: StringConfigItem[] = rows.map((row) => ({
        attachmentIdList: row.attachments.map((item) => item.id),
        coefficient: toNumber(row.coefficient),
        id: row.id,
        maxModulePower: toNumber(row.maxModulePower),
        moduleQuantity: toNumber(row.moduleQuantity),
        pvIndex: row.pvIndex,
        pvType: row.pvType || undefined,
        remark: row.remark,
        sn: sns.length === 1 ? sns[0] : undefined,
        stringCapacity: toNumber(row.stringCapacity),
      }))
      const result = isMulti
        ? await batchSetInverterStringConfig({ snList: sns, stringConfigDTOList: list })
        : await setStringConfig({ sn: sns[0] ?? '', stringConfigDTOList: list })
      if (result.code !== 200) {
        setError(result.msg || '保存失败！')
        return
      }
      onSaved('保存成功！')
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setSaving(false)
    }
  }

  /** 源站 `handleSubmit` 的三段确认：未保存数据 / 清空数据 / 批量覆盖 */
  const handleSubmit = () => {
    if (rows.some((row) => row.editing)) {
      setPendingConfirm('检测到还有未保存的数据，提交后将覆盖未保存的数据，是否确认继续？')
      return
    }
    if (rows.length === 0) {
      setPendingConfirm('检测到数据正被清空，是否确认继续？')
      return
    }
    if (rows.some((row) => row.moduleQuantity === '')) {
      setError('请填写必填字段')
      return
    }
    if (isMulti) {
      setPendingConfirm(
        '您正在对多个逆变器进行批量操作，此操作将应用于所有勾选的逆变器，是否确认继续？'
      )
      return
    }
    void doSave()
  }

  const confirmContinue = () => {
    setPendingConfirm(null)
    if (rows.some((row) => row.moduleQuantity === '')) {
      setError('请填写必填字段')
      return
    }
    void doSave()
  }

  const columns: DataTableColumn<StringRow>[] = [
    {
      key: 'pvIndex',
      title: '组串',
      width: 70,
      render: (row) => (
        <Text fontSize={14} color="$color" numberOfLines={1}>
          {display(row.pvIndex)}
        </Text>
      ),
    },
    {
      key: 'moduleQuantity',
      title: '组件数量',
      width: 130,
      render: (row) =>
        row.editing ? (
          <AppInput
            size="sm"
            value={row.moduleQuantity}
            onChangeText={(value) => patchRow(row.key, { moduleQuantity: value })}
            placeholder="请输入"
            keyboardType="number-pad"
          />
        ) : (
          <Text fontSize={14} color="$color">
            {display(row.moduleQuantity)}
          </Text>
        ),
    },
    {
      key: 'maxModulePower',
      title: '组件最大功率(w)',
      width: 150,
      render: (row) =>
        row.editing ? (
          <AppInput
            size="sm"
            value={row.maxModulePower}
            onChangeText={(value) => patchRow(row.key, { maxModulePower: value })}
            placeholder="请输入"
            keyboardType="decimal-pad"
          />
        ) : (
          <Text fontSize={14} color="$color">
            {display(row.maxModulePower)}
          </Text>
        ),
    },
    {
      key: 'stringCapacity',
      title: '组串容量(wp)',
      width: 150,
      render: (row) =>
        row.editing ? (
          <AppInput
            size="sm"
            value={row.stringCapacity}
            onChangeText={(value) => patchRow(row.key, { stringCapacity: value })}
            placeholder="请输入"
            keyboardType="decimal-pad"
          />
        ) : (
          <Text fontSize={14} color="$color">
            {display(row.stringCapacity)}
          </Text>
        ),
    },
    {
      key: 'coefficient',
      title: '系数',
      width: 100,
      render: (row) =>
        row.editing ? (
          <AppInput
            size="sm"
            value={row.coefficient}
            onChangeText={(value) => patchRow(row.key, { coefficient: value })}
            placeholder="请输入"
            keyboardType="decimal-pad"
          />
        ) : (
          <Text fontSize={14} color="$color">
            {display(row.coefficient)}
          </Text>
        ),
    },
    {
      key: 'pvType',
      title: '运维可行性',
      width: 130,
      render: (row) =>
        row.editing ? (
          <AppSelect
            size="sm"
            options={pvTypeOptions}
            value={row.pvType}
            placeholder="请选择"
            onChange={(value) => patchRow(row.key, { pvType: value })}
          />
        ) : (
          <Text fontSize={14} color="$color" numberOfLines={1}>
            {pvTypeLabel(row.pvType)}
          </Text>
        ),
    },
    {
      key: 'remark',
      title: '备注',
      width: 180,
      render: (row) => {
        if (row.editing && !isBatch) {
          return (
            <AppTextArea
              value={row.remark}
              onChangeText={(value) => patchRow(row.key, { remark: value })}
              placeholder="请输入"
              numberOfLines={1}
              minH={32}
            />
          )
        }
        if (isBatch) {
          return (
            <XStack
              onPress={() => openRemark(row)}
              cursor="pointer"
              hoverStyle={{ opacity: 0.7 }}
            >
              <Text fontSize={14} color="$color" numberOfLines={2}>
                {display(row.remark)}
              </Text>
            </XStack>
          )
        }
        return (
          <Text fontSize={14} color="$gray10" numberOfLines={2}>
            {display(row.remark)}
          </Text>
        )
      },
    },
    {
      key: 'attachments',
      title: '图纸',
      width: 190,
      render: (row) => (
        <YStack gap={6} width="100%">
          {row.attachments.length > 0 ? (
            <XStack gap={6} flexWrap="wrap" items="center">
              {row.attachments.map((item) => (
                <XStack key={item.id} items="center" gap={4}>
                  <XStack
                    onPress={() => setPreviewUrl(resolveImageUrl(item.url))}
                    cursor="pointer"
                    hoverStyle={{ opacity: 0.8 }}
                  >
                    <Image
                      source={{ uri: resolveImageUrl(item.url) }}
                      style={{ width: 36, height: 36, borderRadius: 4 }}
                      contentFit="cover"
                      accessibilityLabel="组串图纸"
                    />
                  </XStack>
                  {row.editing ? (
                    <AppButton
                      size="xs"
                      variant="link"
                      danger
                      onPress={() => removeDrawing(row.key, item.id)}
                    >
                      删
                    </AppButton>
                  ) : null}
                </XStack>
              ))}
            </XStack>
          ) : (
            <Text fontSize={13} color="$gray10">
              -
            </Text>
          )}

          {row.editing && !isBatch ? (
            <AppButton
              size="xs"
              variant="link"
              loading={uploadingKey === row.key}
              disabled={Boolean(uploadingKey)}
              onPress={() => void handleUploadDrawing(row)}
            >
              上传图纸
            </AppButton>
          ) : null}
        </YStack>
      ),
    },
    {
      key: '__operation',
      title: '操作',
      width: 175,
      render: (row) => (
        <XStack items="center" gap={8} justify="flex-end">
          <AppButton
            size="xs"
            variant="link"
            onPress={() => patchRow(row.key, { editing: !row.editing })}
          >
            {row.editing ? '保存' : '编辑'}
          </AppButton>
          <AppButton size="xs" variant="danger" onPress={() => handleDeleteRow(row.key)}>
            删除
          </AppButton>
          {row.editing ? (
            <AppButton size="xs" variant="link" onPress={() => patchRow(row.key, { editing: false })}>
              取消
            </AppButton>
          ) : null}
        </XStack>
      ),
    },
  ]

  const batchField = (
    label: string,
    value: string,
    onChange: (next: string) => void,
    numeric = true
  ) => (
    <YStack flex={1} minW={150} gap={4}>
      <Text fontSize={13} color="$gray10">
        {label}
      </Text>
      <AppInput
        size="sm"
        value={value}
        onChangeText={onChange}
        placeholder="请输入"
        keyboardType={numeric ? 'decimal-pad' : 'default'}
      />
    </YStack>
  )

  return (
    <>
      <ImageSourceSheet
        open={uploadTarget !== null}
        onClose={() => setUploadTarget(null)}
        onSelect={(source) => void runUpload(source)}
        title="上传组串图纸"
      />

      <AppModal
      open={open}
      onClose={onClose}
      title={isMulti ? '批量逆变器组串配置' : '组串配置'}
      width={1320}
      footer={
        <XStack gap={8} justify="flex-end" width="100%">
          <AppButton variant="default" onPress={onClose}>
            取消
          </AppButton>
          <AppButton variant="primary" loading={saving} onPress={handleSubmit}>
            确定
          </AppButton>
        </XStack>
      }
    >
      <YStack gap={12} width="100%">
        {error ? <Alert variant="error" title="提交失败" message={error} /> : null}
        {notice ? (
          <Text fontSize={12} color="$green10">
            {notice}
          </Text>
        ) : null}

        <XStack items="center" gap={12} flexWrap="wrap" justify="space-between">
          <XStack items="center" gap={10} flexWrap="wrap">
            <Checkbox label="批量配置" checked={isBatch} onChange={setIsBatch} />
            <YStack width={200}>
              <AppSelect
                size="sm"
                options={BATCH_TYPE_OPTIONS}
                value={batchType}
                placeholder="批量配置"
                allowClear
                onChange={setBatchType}
              />
            </YStack>
          </XStack>
          <XStack items="center" gap={10} flexWrap="wrap">
            <AppButton variant="primary" disabled={!isBatch} onPress={handleBatchSave}>
              批量保存配置
            </AppButton>
            <AppButton variant="primary" onPress={handleAddRows}>
              添加多行数据
            </AppButton>
          </XStack>
        </XStack>

        {isBatch ? (
          <XStack
            gap={12}
            flexWrap="wrap"
            p={12}
            rounded={8}
            borderWidth={1}
            borderColor="$borderColor"
            bg="$gray2"
          >
            {batchField('组串数', batch.count, (value) =>
              setBatch((prev) => ({ ...prev, count: value }))
            )}
            {batchField('组件最大功率(w)', batch.maxModulePower, (value) =>
              setBatch((prev) => ({ ...prev, maxModulePower: value }))
            )}
            {batchField('组串容量(wp)', batch.stringCapacity, (value) =>
              setBatch((prev) => ({ ...prev, stringCapacity: value }))
            )}
            {batchField('系数', batch.coefficient, (value) =>
              setBatch((prev) => ({ ...prev, coefficient: value }))
            )}
            <YStack flex={1} minW={150} gap={4}>
              <Text fontSize={13} color="$gray10">
                运维可行性
              </Text>
              <AppSelect
                size="sm"
                options={pvTypeOptions}
                value={batch.pvType}
                placeholder="请选择"
                allowClear
                onChange={(value) => setBatch((prev) => ({ ...prev, pvType: value }))}
              />
            </YStack>
            {batchField(
              '备注',
              batch.remark,
              (value) => setBatch((prev) => ({ ...prev, remark: value })),
              false
            )}
          </XStack>
        ) : null}

        {remarkKey ? (
          <YStack gap={8} p={12} rounded={8} borderWidth={1} borderColor="$borderColor" bg="$gray2">
            <Text fontSize={14} fontWeight="600" color="$color">
              备注
            </Text>
            <AppTextArea
              value={remarkDraft}
              onChangeText={setRemarkDraft}
              placeholder="请输入备注"
              numberOfLines={2}
              minH={60}
            />
            <XStack gap={8} justify="flex-end">
              <AppButton size="sm" variant="default" onPress={() => setRemarkKey(null)}>
                取消
              </AppButton>
              <AppButton size="sm" variant="primary" onPress={saveRemark}>
                确定
              </AppButton>
            </XStack>
          </YStack>
        ) : null}

        {pendingConfirm ? (
          <YStack gap={8} p={12} rounded={8} borderWidth={1} borderColor="$borderColor" bg="$orange2">
            <Text fontSize={14} color="$color">
              {pendingConfirm}
            </Text>
            <XStack gap={8} justify="flex-end">
              <AppButton size="sm" variant="default" onPress={() => setPendingConfirm(null)}>
                取消
              </AppButton>
              <AppButton size="sm" variant="primary" onPress={confirmContinue}>
                确认
              </AppButton>
            </XStack>
          </YStack>
        ) : null}

        <DataTable
          columns={columns}
          rows={rows}
          size="small"
          loading={loading}
          emptyText="暂无数据"
          rowKey={(row) => row.key}
        />

        <XStack
          width="100%"
          py={10}
          items="center"
          justify="center"
          rounded={4}
          borderWidth={1}
          borderColor="$borderColor"
          borderStyle="dashed"
          cursor="pointer"
          onPress={handleAddRow}
          hoverStyle={{ borderColor: '$borderColorHover' }}
        >
          <Text fontSize={14} color="$gray10">
            + 添加一行数据
          </Text>
        </XStack>
      </YStack>
      </AppModal>

      <AppModal
        open={Boolean(previewUrl)}
        onClose={() => setPreviewUrl('')}
        title="图纸预览"
        width={720}
        footer={
          <XStack justify="flex-end" width="100%">
            <AppButton variant="default" onPress={() => setPreviewUrl('')}>
              关闭
            </AppButton>
          </XStack>
        }
      >
        {previewUrl ? (
          <Image
            source={{ uri: previewUrl }}
            style={{ width: '100%', height: 480 }}
            contentFit="contain"
            accessibilityLabel="组串图纸预览"
          />
        ) : null}
      </AppModal>
    </>
  )
}

/* -------------------------------------------------------------------------- */
/* 设备列表页                                                                  */
/* -------------------------------------------------------------------------- */

export default function DeviceListPage() {
  const router = useRouter()
  const { getPolicy, isWhitelisted } = useAlarmPolicy()

  const [types, setTypes] = useState<DeviceType[]>(FALLBACK_TYPES)
  const [activeType, setActiveType] = useState('Inverter')
  const [stations, setStations] = useState<Array<{ label: string; value: string }>>([])

  const [rows, setRows] = useState<DeviceRow[]>([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<null | string>(null)
  const [notice, setNotice] = useState<null | string>(null)

  const [filters, setFilters] = useSessionState<Filters>('oam.device.filters', EMPTY_FILTERS)
  const [checked, setChecked] = useState<string[]>([])
  const [tableSize, setTableSize] = useState<'middle' | 'small'>('middle')

  const [visibleKeys, setVisibleKeys] = useState<string[]>(ALL_COLUMN_KEYS)
  const [columnOpen, setColumnOpen] = useState(false)
  const [draftKeys, setDraftKeys] = useState<string[]>(ALL_COLUMN_KEYS)

  const [deleteTarget, setDeleteTarget] = useState<null | DeviceRow>(null)
  const [deleteError, setDeleteError] = useState<null | string>(null)
  const [deleting, setDeleting] = useState(false)

  const [stringOpen, setStringOpen] = useState(false)
  const [stringSns, setStringSns] = useState<string[]>([])

  const activeTitle = useMemo(
    () => types.find((item) => item.name === activeType)?.title ?? activeType,
    [activeType, types]
  )

  const isInverterTab = activeType === 'Inverter'
  const isGaugeTab = activeType === 'GaugeTable'

  const typeTabs = useMemo(
    () => types.map((item) => ({ label: item.title, value: item.name })),
    [types]
  )

  const load = useCallback(
    async (
      current: number,
      size: number,
      next: Filters,
      title: string,
      options?: { append?: boolean }
    ) => {
      setLoading(true)
      setError(null)
      try {
        const body = await getDevicePage({
          alarmstate: next.alarmstate || undefined,
          current,
          isVirtually: next.isVirtually || undefined,
          name: next.name.trim() || undefined,
          pageSize: size,
          powerStationName: next.powerStationName || undefined,
          province: next.province.trim() || undefined,
          // 源站「ID」筛选实际按设备编号（sn）查询，不是内部主键 id
          sn: next.id.trim() || undefined,
          // 源站按设备类型的中文标题过滤（Inverter -> 逆变器）
          title,
        })
        const list = body.data ?? []
        // 手机「加载更多」：追加到已有列表，不跳回顶部
        if (options?.append) setRows((prev) => [...prev, ...list])
        else setRows(list)
        setTotal(body.total ?? 0)
        setPage(current)
      } catch (err) {
        setError(errorMessage(err))
      } finally {
        setLoading(false)
      }
    },
    []
  )

  useEffect(() => {
    let cancelled = false
    void (async () => {
      try {
        const [typeList, stationList] = await Promise.all([getDeviceTypes(), getPowerstationList()])
        if (cancelled) return
        if (typeList?.length) {
          // 源站：过滤掉 Collector 类型
          setTypes(typeList.filter((item) => item.name !== 'Collector'))
        }
        setStations((stationList ?? []).map((item) => ({ label: item.name, value: item.name })))
      } catch (err) {
        if (!cancelled) setError(errorMessage(err))
      }
      if (!cancelled) await load(1, DEFAULT_PAGE_SIZE, filters, '逆变器')
    })()
    return () => {
      cancelled = true
    }
  }, [load])

  const pages = Math.max(1, Math.ceil(total / pageSize))

  const setFilter = (key: keyof Filters, value: string) =>
    setFilters((prev) => ({ ...prev, [key]: value }))

  const handleQuery = () => {
    setChecked([])
    void load(1, pageSize, filters, activeTitle)
  }

  const handleReset = () => {
    setFilters(EMPTY_FILTERS)
    setChecked([])
    void load(1, pageSize, EMPTY_FILTERS, activeTitle)
  }

  const handleTabChange = (value: string) => {
    setActiveType(value)
    setChecked([])
    const title = types.find((item) => item.name === value)?.title ?? value
    void load(1, pageSize, filters, title)
  }

  const handleDelete = async () => {
    if (!deleteTarget || deleting) return
    setDeleting(true)
    setDeleteError(null)
    try {
      const result = await deleteDevice(String(deleteTarget.id))
      if (result.code !== 200) {
        setDeleteError(result.msg || '删除失败！')
        return
      }
      setNotice('删除成功！')
      setDeleteTarget(null)
      const nextPage = rows.length === 1 && page > 1 ? page - 1 : page
      await load(nextPage, pageSize, filters, activeTitle)
    } catch (err) {
      setDeleteError(errorMessage(err))
    } finally {
      setDeleting(false)
    }
  }

  const openStringConfig = (row: DeviceRow) => {
    setStringSns([String(row.sn)])
    setStringOpen(true)
  }

  const openBatchStringConfig = () => {
    if (checked.length === 0) {
      setNotice('请先勾选需要配置的逆变器')
      return
    }
    // 勾选保存的是内部 id，组串接口需要设备编号（sn）
    setStringSns(rows.filter((row) => checked.includes(String(row.id))).map((row) => String(row.sn)))
    setStringOpen(true)
  }

  const toggleDensity = () => setTableSize((prev) => (prev === 'small' ? 'middle' : 'small'))

  const refresh = () => {
    setNotice('刷新成功')
    void load(page, pageSize, filters, activeTitle)
  }

  /** 源站 `OPTIONAL_COLUMNS`：当前页签的列（操作列固定，不参与列设置） */
  const optionalColumns = useMemo(() => {
    const all = [
      { key: 'sn', label: isInverterTab ? 'ID' : '设备SN号' },
      ...(isInverterTab ? [{ key: 'esnCode', label: '设备SN号' }] : []),
      { key: 'name', label: '设备名称' },
      { key: 'powerStationName', label: '电站' },
      { key: 'modelname', label: '设备型号' },
      { key: 'alarmstate', label: '状态' },
      { key: 'usagestatus', label: '状态' },
      { key: 'createddate', label: '创建时间' },
      { key: 'offlinetime', label: '离线时间' },
      ...(isGaugeTab ? [{ key: 'changeddate', label: '更换时间' }] : []),
    ]
    return all
  }, [isGaugeTab, isInverterTab])

  const openColumnSetting = () => {
    setDraftKeys([...visibleKeys])
    setColumnOpen(true)
  }

  const applyColumnSetting = () => {
    if (draftKeys.length === 0) {
      setNotice('请至少保留一列表格数据')
      return
    }
    setVisibleKeys(draftKeys)
    setColumnOpen(false)
    setNotice('列设置已更新')
  }

  const exportCsv = () => {
    if (Platform.OS !== 'web') {
      setNotice('当前平台不支持导出，请在 Web 端使用')
      return
    }
    if (rows.length === 0) {
      setNotice('暂无可导出的数据')
      return
    }
    const exportColumns = optionalColumns.filter((column) => visibleKeys.includes(column.key))
    const header = exportColumns.map((column) => column.label)
    const body = rows.map((row) =>
      exportColumns.map((column) => String((row as Record<string, unknown>)[column.key] ?? ''))
    )
    const csv = [header, ...body]
      .map((cells) => cells.map((cell) => `"${String(cell).replaceAll('"', '""')}"`).join(','))
      .join('\r\n')
    const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `设备列表-${new Date().toISOString().slice(0, 10)}.csv`
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
    setNotice(`已导出 ${rows.length} 条数据`)
  }

  const columns = useMemo<DataTableColumn<DeviceRow>[]>(() => {
    const all: Array<{
      key: string
      title: string
      width?: number
      render: (row: DeviceRow) => ReactNode
    }> = [
      {
        key: 'sn',
        title: isInverterTab ? 'ID' : '设备SN号',
        width: 150,
        render: (row) => (
          <Text fontSize={14} color="$color" numberOfLines={1}>
            {display(row.sn)}
          </Text>
        ),
      },
      ...(isInverterTab
        ? [
            {
              key: 'esnCode',
              title: '设备SN号',
              width: 120,
              render: (row: DeviceRow) => (
                <Text fontSize={14} color="$color" numberOfLines={1}>
                  {display(row.esnCode)}
                </Text>
              ),
            },
          ]
        : []),
      {
        key: 'name',
        title: '设备名称',
        width: 90,
        render: (row) => (
          <Text fontSize={14} color="$color" numberOfLines={1}>
            {display(row.name)}
          </Text>
        ),
      },
      {
        key: 'powerStationName',
        title: '电站',
        width: 165,
        render: (row) => (
          <Text fontSize={14} color="$gray11" numberOfLines={1}>
            {display(row.powerStationName)}
          </Text>
        ),
      },
      {
        key: 'modelname',
        title: '设备型号',
        width: 110,
        render: (row) => (
          <Text fontSize={14} color="$gray11" numberOfLines={1}>
            {display(row.modelname)}
          </Text>
        ),
      },
      {
        key: 'alarmstate',
        title: '状态',
        width: 140,
        render: (row) => {
          const whitelisted = isWhitelisted(row.sn)
          const policy = getPolicy(row.sn)
          return (
            <XStack items="center" gap={6} flexWrap="wrap">
              {!whitelisted || row.alarmstate !== 'Alarm' ? (
                <Tag variant={ALARM_TAGS[row.alarmstate] ?? 'default'}>
                  {ALARM_LABELS[row.alarmstate] ?? display(row.alarmstate)}
                </Tag>
              ) : null}
              {whitelisted ? (
                <Tag variant="processing">免告警</Tag>
              ) : policy?.minLevel && policy.minLevel !== '全部' ? (
                <Tag size="sm" variant="warning">
                  {policy.minLevel === '紧急' ? '仅紧急' : '重要及以上'}
                </Tag>
              ) : null}
            </XStack>
          )
        },
      },
      {
        key: 'usagestatus',
        title: '状态',
        width: 80,
        render: (row) => (
          <Text fontSize={14} color="$color" numberOfLines={1}>
            {USAGE_LABELS[String(row.usagestatus)] ?? display(row.usagestatus)}
          </Text>
        ),
      },
      {
        key: 'createddate',
        title: '创建时间',
        width: 100,
        render: (row) => (
          <Text fontSize={14} color="$gray11" numberOfLines={1}>
            {formatDate(row.createddate)}
          </Text>
        ),
      },
      {
        key: 'offlinetime',
        title: '离线时间',
        width: 170,
        render: (row) => (
          <Text fontSize={14} color="$gray11" numberOfLines={1}>
            {row.alarmstate === 'Offline' ? display(row.offlinetime) : '-'}
          </Text>
        ),
      },
      ...(isGaugeTab
        ? [
            {
              key: 'changeddate',
              title: '更换时间',
              width: 100,
              render: (row: DeviceRow) => (
                <Text fontSize={14} color="$gray11" numberOfLines={1}>
                  {formatDate(row.changeddate)}
                </Text>
              ),
            },
          ]
        : []),
      {
        key: '__operation',
        title: '操作',
        width: 210,
        render: (row) => (
          <XStack items="center" gap={8} justify="flex-end">
            <AppButton
              size="xs"
              variant="link"
              onPress={() =>
                router.push({
                  pathname: '/oam/device-edit',
                  params: { id: String(row.id) },
                } as any)
              }
            >
              编辑
            </AppButton>
            {String(row.title ?? '') === '逆变器' || isInverterTab ? (
              <AppButton size="xs" variant="link" onPress={() => openStringConfig(row)}>
                组串配置
              </AppButton>
            ) : null}
            <AppButton size="xs" variant="danger" onPress={() => setDeleteTarget(row)}>
              删除
            </AppButton>
          </XStack>
        ),
      },
    ]
    return all.filter(
      (column) => column.key === '__operation' || visibleKeys.includes(column.key)
    )
  }, [isGaugeTab, isInverterTab, router, visibleKeys])

  return (
    <PageShell
      title="设备列表"
      extra={
        <>
          <AppButton variant="default" onPress={() => router.push('/oam/huawei/device' as any)}>
            获取逆变器
          </AppButton>
          <AppButton
            variant="primary"
            onPress={() =>
              router.push({ pathname: '/oam/device-edit', params: { id: '0' } } as any)
            }
          >
            新建设备
          </AppButton>
        </>
      }
    >
      <FilterCard
        actions={
          <>
            <AppButton variant="default" onPress={handleReset}>
              重置
            </AppButton>
            <AppButton variant="primary" onPress={handleQuery}>
              查询
            </AppButton>
          </>
        }
      >
        <FilterGrid>
          <FilterRow label="ID">
            <AppInput
              value={filters.id}
              onChangeText={(value) => setFilter('id', value)}
              placeholder="请输入"
              allowClear
              onSubmitEditing={handleQuery}
            />
          </FilterRow>
          <FilterRow label="设备名称">
            <AppInput
              value={filters.name}
              onChangeText={(value) => setFilter('name', value)}
              placeholder="请输入"
              allowClear
              onSubmitEditing={handleQuery}
            />
          </FilterRow>
          <FilterRow label="电站">
            <AppSelect
              options={stations}
              value={filters.powerStationName}
              placeholder="请选择"
              allowClear
              onChange={(value) => setFilter('powerStationName', value)}
            />
          </FilterRow>
          <FilterRow label="状态">
            <AppSelect
              options={ALARM_OPTIONS}
              value={filters.alarmstate}
              placeholder="请选择"
              allowClear
              onChange={(value) => setFilter('alarmstate', value)}
            />
          </FilterRow>
          <FilterRow label="是否虚拟">
            <AppSelect
              options={VIRTUAL_OPTIONS}
              value={filters.isVirtually}
              placeholder="请选择"
              allowClear
              onChange={(value) => setFilter('isVirtually', value)}
            />
          </FilterRow>
          <FilterRow label="地区">
            <AppInput
              value={filters.province}
              onChangeText={(value) => setFilter('province', value)}
              placeholder="请输入"
              allowClear
              onSubmitEditing={handleQuery}
            />
          </FilterRow>
        </FilterGrid>
      </FilterCard>

      <TableCard
        tabs={<TableTabs tabs={typeTabs} value={activeType} onChange={handleTabChange} />}
        toolbar={
          <TableToolbar
            size={tableSize}
            onExport={exportCsv}
            onRefresh={refresh}
            onToggleDensity={toggleDensity}
            onColumnSetting={openColumnSetting}
            selectedCount={isInverterTab ? checked.length : undefined}
          >
            {isInverterTab ? (
              <AppButton
                variant="primary"
                disabled={checked.length === 0}
                onPress={openBatchStringConfig}
              >
                批量逆变器组串配置
              </AppButton>
            ) : null}
          </TableToolbar>
        }
      >
        {notice ? (
          <Text fontSize={12} color="$green10" mb={8}>
            {notice}
          </Text>
        ) : null}
        {deleteError ? (
          <Text fontSize={12} color="$red10" mb={8}>
            {deleteError}
          </Text>
        ) : null}
        {error ? (
          <YStack mb={12}>
            <ErrorState message={error} onRetry={() => void load(page, pageSize, filters, activeTitle)} />
          </YStack>
        ) : null}

        <DataTable
          columns={columns}
          rows={rows}
          size={tableSize}
          loading={loading}
          emptyText="暂无数据"
          selectable={isInverterTab}
          selectedKeys={checked}
          onSelectionChange={setChecked}
          rowKey={(row) => String(row.id)}
        />

        <TablePager
          page={page}
          pageSize={pageSize}
          pages={pages}
          total={total}
          loading={loading}
          pageSizeOptions={PAGE_SIZE_OPTIONS}
          loadedCount={rows.length}
          onLoadMore={() =>
            void load(page + 1, pageSize, filters, activeTitle, { append: true })
          }
          onPageChange={(next) => void load(next, pageSize, filters, activeTitle)}
          onPageSizeChange={(size) => {
            setPageSize(size)
            void load(1, size, filters, activeTitle)
          }}
        />
      </TableCard>

      {/* 列设置 */}
      <AppModal
        open={columnOpen}
        onClose={() => setColumnOpen(false)}
        title="列设置"
        width={420}
        footer={
          <XStack justify="space-between" items="center" width="100%">
            <AppButton variant="link" onPress={() => setDraftKeys(ALL_COLUMN_KEYS)}>
              恢复默认
            </AppButton>
            <XStack gap={8}>
              <AppButton variant="default" onPress={() => setColumnOpen(false)}>
                取消
              </AppButton>
              <AppButton variant="primary" onPress={applyColumnSetting}>
                确定
              </AppButton>
            </XStack>
          </XStack>
        }
      >
        <YStack gap={12}>
          <Text fontSize={14} color="$gray10">
            勾选需要在表格中展示的列，操作列为固定列。
          </Text>
          {optionalColumns.map((item) => (
            <Checkbox
              key={item.key}
              label={item.label}
              checked={draftKeys.includes(item.key)}
              onChange={() => setDraftKeys((prev) => toggleKey(prev, item.key))}
            />
          ))}
        </YStack>
      </AppModal>

      {/* 删除确认 */}
      <ConfirmModal
        open={deleteTarget !== null}
        title="提示"
        message="请确认是否删除！"
        confirmText="确认"
        cancelText="取消"
        danger
        onConfirm={() => void handleDelete()}
        onCancel={() => setDeleteTarget(null)}
      />

      {/* 组串配置 / 批量逆变器组串配置 */}
      <StringConfigModal
        open={stringOpen}
        sns={stringSns}
        onClose={() => setStringOpen(false)}
        onSaved={(message) => {
          setStringOpen(false)
          setNotice(message)
        }}
      />
    </PageShell>
  )
}
