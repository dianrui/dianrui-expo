import { useCallback, useEffect, useMemo, useState } from 'react'
import { useRouter } from 'expo-router'
import { useWindowDimensions } from 'react-native'
import { Text, XStack, YStack } from 'tamagui'

import { DataTable, type DataTableColumn } from '@/components/DataTable'
import { toast, useNotice } from '@/context/ToastContext'
import { PageShell } from '@/components/PageShell'
import { TablePager } from '@/components/TablePager'
import { CardBox, TableCard } from '@/components/kit/TableShell'
import { ErrorState } from '@/components/kit/ErrorState'
import { Alert } from '@/components/ui/Alert'
import { AppButton } from '@/components/ui/Button'
import { useTemplateConfig } from '@/context/TemplateConfigContext'
import {
  addHuaweiDeviceValues,
  addHuaweiDevices,
  getAllHuaweiStations,
  getHuaweiInverters,
  RATED_POWER_FIELD_ID,
  type HuaweiInverterRow,
  type HuaweiStationRow,
} from '@/lib/api/huawei'

/**
 * 获取设备（华为云）—— 对照 aofeine-yz `oam/powerstation/huawei/device/index.vue`：
 * 三步向导（Steps）→ 内容卡（Alert + 已选择条 + 可多选表格 + 分页）→ 底部操作条。
 *
 * 1. 选择电站（getAllStation，前端分页）
 * 2. 获取逆变器（getHuaWeiDevice，按电站编号批量拉取）
 * 3. 生成逆变器（addDevices + add/value 写入额定输出功率）
 *
 * 参考页没有筛选区/工具栏，因此不引入 FilterCard/TableToolbar；接口、参数与分页逻辑保持原实现。
 */

const DEFAULT_PAGE_SIZE = 10
/** 参考页 `pageSizeOptions` */
const PAGE_SIZE_OPTIONS = [10, 20, 50, 100]
const STEP_TITLES = ['选择电站', '获取逆变器', '生成逆变器']
/** 品牌色底上的前景色（与参考页白字一致） */
const ON_BRAND = '#ffffff'

function display(value: unknown, fallback = '-') {
  if (value === null || value === undefined || value === '') return fallback
  return String(value)
}

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : '请求失败，请稍后重试'
}

/** Ant Design `Steps` 的横排展示（纯展示，无交互） */
function StepsBar({ current, compact }: { current: number; compact: boolean }) {
  const { brandColor } = useTemplateConfig()
  const iconSize = compact ? 24 : 28

  return (
    <XStack width="100%" items="center" gap={compact ? 4 : 8}>
      {STEP_TITLES.map((title, index) => {
        const done = index < current
        const active = index === current
        const highlighted = done || active
        return (
          <XStack key={title} flex={1} minW={0} items="center" gap={compact ? 4 : 8}>
            <YStack
              width={iconSize}
              height={iconSize}
              shrink={0}
              rounded={999}
              items="center"
              justify="center"
              borderWidth={1}
              borderColor={(highlighted ? brandColor : '$borderColor') as never}
              bg={(done ? brandColor : 'transparent') as never}
            >
              <Text
                fontSize={compact ? 11 : 13}
                fontWeight="600"
                color={(done ? ON_BRAND : highlighted ? brandColor : '$gray10') as never}
              >
                {done ? '✓' : index + 1}
              </Text>
            </YStack>
            <Text
              flex={1}
              minW={0}
              fontSize={compact ? 12 : 14}
              fontWeight={highlighted ? '600' : '400'}
              color={(highlighted ? '$color' : '$gray10') as never}
              numberOfLines={1}
            >
              {title}
            </Text>
            {!compact && index < STEP_TITLES.length - 1 ? (
              <YStack
                width={20}
                height={1}
                shrink={0}
                bg={(done ? brandColor : '$borderColor') as never}
              />
            ) : null}
          </XStack>
        )
      })}
    </XStack>
  )
}

/** 参考页 `.wizard-selection`：已选择 N 项 + 取消选择 */
function SelectionBar({ count, onClear }: { count: number; onClear: () => void }) {
  return (
    <XStack
      justify="space-between"
      items="center"
      gap={12}
      flexWrap="wrap"
      bg="$gray2"
      rounded={6}
      px={16}
      py={8}
    >
      <Text fontSize={14} color="$gray10">
        已选择 {count} 项
      </Text>
      <AppButton size="xs" variant="link" onPress={onClear}>
        取消选择
      </AppButton>
    </XStack>
  )
}

export default function HuaweiDevicePage() {
  const router = useRouter()
  const { width } = useWindowDimensions()
  const wide = width >= 768

  /** 当前步骤：0 选择电站 / 1 获取逆变器 / 2 生成逆变器 */
  const [current, setCurrent] = useState(0)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<null | string>(null)
  const [, setNotice] = useNotice('warning')

  const [stations, setStations] = useState<HuaweiStationRow[]>([])
  const [stationKeys, setStationKeys] = useState<string[]>([])
  const [inverters, setInverters] = useState<HuaweiInverterRow[]>([])
  const [inverterKeys, setInverterKeys] = useState<string[]>([])

  // 参考页三个 ant Table 各自维护分页，这里同样按表拆分
  const [stationPage, setStationPage] = useState(1)
  const [stationPageSize, setStationPageSize] = useState(DEFAULT_PAGE_SIZE)
  const [inverterPage, setInverterPage] = useState(1)
  const [inverterPageSize, setInverterPageSize] = useState(DEFAULT_PAGE_SIZE)
  const [resultPage, setResultPage] = useState(1)
  const [resultPageSize, setResultPageSize] = useState(DEFAULT_PAGE_SIZE)

  const loadStations = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      setStations(await getAllHuaweiStations())
    } catch (err) {
      setStations([])
      setError(errorMessage(err))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void loadStations()
  }, [loadStations])

  /** 逆变器行只带电站编号，需要回查电站名称 */
  const stationName = useCallback(
    (siteno: string) => stations.find((station) => station.siteno === siteno)?.name ?? '-',
    [stations]
  )

  const selectedInverters = useMemo(
    () => inverters.filter((item) => inverterKeys.includes(item.id)),
    [inverterKeys, inverters]
  )

  const changeStationPageSize = (size: number) => {
    setStationPageSize(size)
    setStationPage(1)
  }

  const changeInverterPageSize = (size: number) => {
    setInverterPageSize(size)
    setInverterPage(1)
  }

  const changeResultPageSize = (size: number) => {
    setResultPageSize(size)
    setResultPage(1)
  }

  const stationPages = Math.max(1, Math.ceil(stations.length / stationPageSize))
  const safeStationPage = Math.min(stationPage, stationPages)
  const stationRows = stations.slice(
    (safeStationPage - 1) * stationPageSize,
    safeStationPage * stationPageSize
  )

  const inverterPages = Math.max(1, Math.ceil(inverters.length / inverterPageSize))
  const safeInverterPage = Math.min(inverterPage, inverterPages)
  const inverterRows = inverters.slice(
    (safeInverterPage - 1) * inverterPageSize,
    safeInverterPage * inverterPageSize
  )

  const resultPages = Math.max(1, Math.ceil(selectedInverters.length / resultPageSize))
  const safeResultPage = Math.min(resultPage, resultPages)
  const resultRows = selectedInverters.slice(
    (safeResultPage - 1) * resultPageSize,
    safeResultPage * resultPageSize
  )

  /** 第一步 → 第二步：按选中的电站批量获取逆变器 */
  const handleFetchInverters = async () => {
    if (stationKeys.length === 0) {
      setNotice('请勾选您要创建设备的电站')
      return
    }

    setLoading(true)
    setError(null)
    setNotice(null)
    try {
      const list = await getHuaweiInverters(stationKeys.join(','))
      setInverters(list)
      setInverterKeys([])
      setInverterPage(1)
      setCurrent(1)
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setLoading(false)
    }
  }

  /** 第二步 → 第三步：生成设备并回写额定输出功率 */
  const handleCreateInverters = async () => {
    if (selectedInverters.length === 0) {
      setNotice('请勾选您要创建的设备')
      return
    }

    setLoading(true)
    setError(null)
    setNotice(null)
    try {
      const payload = selectedInverters.map((item) => ({
        esncode: item.esnCode,
        latitude: item.latitude,
        longitude: item.longitude,
        name: item.devName,
        powerstationuuid: stations.find((station) => station.siteno === item.stationCode)?.uuid,
        sn: item.id,
      }))

      const mapping = await addHuaweiDevices(payload)
      if (!mapping) throw new Error('生成设备失败：接口未返回设备映射')

      await addHuaweiDeviceValues(
        selectedInverters.map((item) => ({
          dynamicobjectid: mapping[item.id],
          fieldId: RATED_POWER_FIELD_ID,
          value: item.ratedOutputPower,
        }))
      )
      setCurrent(2)
      setResultPage(1)
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setLoading(false)
    }
  }

  /** 完成：回到设备列表（对应源站关闭当前页签） */
  const handleFinish = () => {
    router.replace('/oam/device')
  }

  /** 参考页 stationColumns（顺序、宽度、文案一致） */
  const stationColumns: DataTableColumn<HuaweiStationRow>[] = [
    {
      key: 'siteno',
      title: '电站编号',
      width: 210,
      render: (row) => (
        <Text fontSize={14} color="$color" numberOfLines={2}>
          {display(row.siteno)}
        </Text>
      ),
    },
    {
      key: 'name',
      title: '电站名称',
      width: 240,
      render: (row) => (
        <Text fontSize={14} color="$color" numberOfLines={2}>
          {display(row.name)}
        </Text>
      ),
    },
    {
      key: 'installcapacity',
      title: '装机容量（kwp）',
      width: 160,
      render: (row) => (
        <Text fontSize={14} color="$color" numberOfLines={2}>
          {display(row.installcapacity)}
        </Text>
      ),
    },
    {
      key: 'address',
      title: '详细地址',
      width: 360,
      render: (row) => (
        <Text fontSize={14} color="$color" numberOfLines={2}>
          {display(row.address)}
        </Text>
      ),
    },
    {
      key: 'chargeperson',
      title: '联系人',
      width: 110,
      render: (row) => (
        <Text fontSize={14} color="$color" numberOfLines={2}>
          {display(row.chargeperson)}
        </Text>
      ),
    },
    {
      key: 'phone',
      title: '联系方式',
      width: 150,
      render: (row) => (
        <Text fontSize={14} color="$color" numberOfLines={2}>
          {display(row.phone)}
        </Text>
      ),
    },
  ]

  /** 参考页 inverterColumns（第二步带勾选，第三步只读） */
  const inverterColumns: DataTableColumn<HuaweiInverterRow>[] = [
    {
      key: 'stationCode',
      title: '所属电站',
      width: 260,
      render: (row) => (
        <Text fontSize={14} color="$color" numberOfLines={2}>
          {stationName(row.stationCode)}
        </Text>
      ),
    },
    {
      key: 'devName',
      title: '设备名称',
      width: 240,
      render: (row) => (
        <Text fontSize={14} color="$color" numberOfLines={2}>
          {display(row.devName)}
        </Text>
      ),
    },
    {
      key: 'id',
      title: '设备SN号',
      width: 220,
      render: (row) => (
        <Text fontSize={14} color="$color" numberOfLines={2}>
          {display(row.id)}
        </Text>
      ),
    },
    {
      key: 'ratedOutputPower',
      title: '额定输出功率（w）',
      width: 190,
      render: (row) => (
        <Text fontSize={14} color="$color" numberOfLines={2}>
          {display(row.ratedOutputPower)}
        </Text>
      ),
    },
  ]

  return (
    <PageShell title="获取设备">
      {/* 步骤条 */}
      <CardBox px={wide ? 44 : 20} py={wide ? 36 : 20}>
        <StepsBar current={current} compact={!wide} />
      </CardBox>

      { error ? <ErrorState title="操作失败" message={error} /> : null }
      
      {current === 0 ? (
        <TableCard>
          <YStack width="100%" gap={12} pt={8}>
            <Alert
              variant="warning"
              title="请勾选您要创建设备的电站"
              message="勾选电站后，点击「获取逆变器」按电站编号批量拉取华为云逆变器。"
            />

            {stationKeys.length > 0 ? (
              <SelectionBar count={stationKeys.length} onClear={() => setStationKeys([])} />
            ) : null}

            <DataTable
              columns={stationColumns}
              rows={stationRows}
              loading={loading}
              selectable
              selectedKeys={stationKeys}
              onSelectionChange={setStationKeys}
              emptyText="暂无数据"
              rowKey={(row) => row.siteno}
            />

            <TablePager
              page={safeStationPage}
              pageSize={stationPageSize}
              pages={stationPages}
              total={stations.length}
              loading={loading}
              pageSizeOptions={PAGE_SIZE_OPTIONS}
              onPageChange={setStationPage}
              onPageSizeChange={changeStationPageSize}
            />
          </YStack>
        </TableCard>
      ) : null}

      {current === 1 ? (
        <TableCard>
          <YStack width="100%" gap={12} pt={8}>
            <Alert
              variant="warning"
              title={`已获取${inverters.length}个设备`}
              message="请勾选您要创建的设备"
            />

            {inverterKeys.length > 0 ? (
              <SelectionBar count={inverterKeys.length} onClear={() => setInverterKeys([])} />
            ) : null}

            <DataTable
              columns={inverterColumns}
              rows={inverterRows}
              loading={loading}
              selectable
              selectedKeys={inverterKeys}
              onSelectionChange={setInverterKeys}
              emptyText="暂无数据"
              rowKey={(row) => row.id}
            />

            <TablePager
              page={safeInverterPage}
              pageSize={inverterPageSize}
              pages={inverterPages}
              total={inverters.length}
              loading={loading}
              pageSizeOptions={PAGE_SIZE_OPTIONS}
              onPageChange={setInverterPage}
              onPageSizeChange={changeInverterPageSize}
            />
          </YStack>
        </TableCard>
      ) : null}

      {current === 2 ? (
        <TableCard>
          <YStack width="100%" gap={12} pt={8}>
            <YStack width="100%" items="center" gap={8} py={20}>
              <YStack
                width={54}
                height={54}
                rounded={999}
                bg="$green3"
                items="center"
                justify="center"
              >
                <Text fontSize={26} color="$green10">
                  ✓
                </Text>
              </YStack>
              <Text fontSize={18} fontWeight="600" color="$color">
                已成功创建{inverterKeys.length}个设备
              </Text>
            </YStack>

            <DataTable
              columns={inverterColumns}
              rows={resultRows}
              emptyText="暂无数据"
              rowKey={(row) => row.id}
            />

            <TablePager
              page={safeResultPage}
              pageSize={resultPageSize}
              pages={resultPages}
              total={selectedInverters.length}
              loading={loading}
              pageSizeOptions={PAGE_SIZE_OPTIONS}
              onPageChange={setResultPage}
              onPageSizeChange={changeResultPageSize}
            />
          </YStack>
        </TableCard>
      ) : null}

      {/* 底部操作条（参考页 `.wizard-footer`） */}
      <XStack
        width="100%"
        justify="flex-end"
        items="center"
        gap={8}
        flexWrap="wrap"
        borderTopWidth={1}
        borderColor="$borderColor"
        pt={16}
      >
        {current > 0 ? (
          <AppButton
            variant="default"
            disabled={loading}
            onPress={() => setCurrent((prev) => prev - 1)}
          >
            上一步
          </AppButton>
        ) : null}

        {current === 0 ? (
          <AppButton variant="primary" loading={loading} onPress={() => void handleFetchInverters()}>
            获取逆变器
          </AppButton>
        ) : current === 1 ? (
          <AppButton
            variant="primary"
            loading={loading}
            onPress={() => void handleCreateInverters()}
          >
            生成逆变器
          </AppButton>
        ) : (
          <AppButton variant="primary" onPress={handleFinish}>
            完成
          </AppButton>
        )}
      </XStack>
    </PageShell>
  )
}
