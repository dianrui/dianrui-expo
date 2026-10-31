import { useCallback, useEffect, useMemo, useState } from 'react'
import { useRouter } from 'expo-router'
import { Pressable, useWindowDimensions } from 'react-native'
import { Text, XStack, YStack } from 'tamagui'

import { DataTable, type DataTableColumn } from '@/components/DataTable'
import { PageBreadcrumb } from '@/components/PageBreadcrumb'
import { Checkbox } from '@/components/form/Checkbox'
import { Alert } from '@/components/ui/Alert'
import { AppButton } from '@/components/ui/Button'
import {
  addHuaweiDeviceValues,
  addHuaweiDevices,
  getAllHuaweiStations,
  getHuaweiInverters,
  RATED_POWER_FIELD_ID,
  type HuaweiInverterRow,
  type HuaweiStationRow,
} from '@/lib/api/huawei'

const DEFAULT_PAGE_SIZE = 10
const PAGE_SIZE_OPTIONS = [10, 20, 50, 100]
const STEP_TITLES = ['选择电站', '获取逆变器', '生成逆变器']

type Notice = { kind: 'info'; text: string }

function display(value: unknown, fallback = '-') {
  if (value === null || value === undefined || value === '') return fallback
  return String(value)
}

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : '请求失败，请稍后重试'
}

/**
 * 源站 ant Table 的分页文案：`第 x-y 条/总共 N 条`，
 * 并保留 10/20/50/100 条/页切换。
 */
function WizardPager({
  loading,
  onPage,
  onPageSize,
  page,
  pageSize,
  total,
}: {
  loading: boolean
  onPage: (page: number) => void
  onPageSize: (size: number) => void
  page: number
  pageSize: number
  total: number
}) {
  const pages = Math.max(1, Math.ceil(total / pageSize))
  const start = total === 0 ? 0 : (page - 1) * pageSize + 1
  const end = Math.min(page * pageSize, total)

  return (
    <XStack
      justify="space-between"
      items="center"
      gap={12}
      flexWrap="wrap"
      pt={10}
    >
      <Text fontSize={12} color="$gray10">
        第 {start}-{end} 条/总共 {total} 条
      </Text>
      <XStack gap={10} items="center" flexWrap="wrap">
        <XStack gap={4} items="center">
          {PAGE_SIZE_OPTIONS.map((size) => {
            const active = size === pageSize
            return (
              <Pressable key={size} onPress={() => onPageSize(size)}>
                <YStack
                  px={8}
                  py={4}
                  rounded={4}
                  borderWidth={1}
                  borderColor={(active ? '$blue9' : '$borderColor') as any}
                  bg={(active ? '$blue2' : 'transparent') as any}
                >
                  <Text fontSize={12} color={(active ? '$blue10' : '$gray10') as any}>
                    {size}
                  </Text>
                </YStack>
              </Pressable>
            )
          })}
          <Text fontSize={12} color="$gray10">
            条/页
          </Text>
        </XStack>
        <Text fontSize={12} color="$gray10">
          第 {page} / {pages} 页
        </Text>
        <AppButton
          size="sm"
          variant="outline"
          disabled={loading || page <= 1}
          onPress={() => onPage(page - 1)}
        >
          上一页
        </AppButton>
        <AppButton
          size="sm"
          variant="outline"
          disabled={loading || page >= pages}
          onPress={() => onPage(page + 1)}
        >
          下一页
        </AppButton>
      </XStack>
    </XStack>
  )
}

function EmptyRow() {
  return (
    <XStack px={16} py={22} justify="center">
      <Text fontSize={12} color="$gray10">
        暂无数据
      </Text>
    </XStack>
  )
}

export default function HuaweiDevicePage() {
  const router = useRouter()
  const { width } = useWindowDimensions()
  const wide = width >= 900

  const [current, setCurrent] = useState(0)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<null | string>(null)
  const [notice, setNotice] = useState<Notice | null>(null)

  const [stations, setStations] = useState<HuaweiStationRow[]>([])
  const [stationKeys, setStationKeys] = useState<string[]>([])
  const [inverters, setInverters] = useState<HuaweiInverterRow[]>([])
  const [inverterKeys, setInverterKeys] = useState<string[]>([])

  // 源站每个 ant Table 各自维护分页状态，这里同样按表拆分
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
    (siteno: string) =>
      stations.find((station) => station.siteno === siteno)?.name ?? '-',
    [stations]
  )

  const selectedInverters = useMemo(
    () => inverters.filter((item) => inverterKeys.includes(item.id)),
    [inverterKeys, inverters]
  )

  const toggleStation = (siteno: string) => {
    setStationKeys((prev) =>
      prev.includes(siteno)
        ? prev.filter((item) => item !== siteno)
        : [...prev, siteno]
    )
  }

  const toggleInverter = (id: string) => {
    setInverterKeys((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    )
  }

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

  const inverterPages = Math.max(
    1,
    Math.ceil(inverters.length / inverterPageSize)
  )
  const safeInverterPage = Math.min(inverterPage, inverterPages)
  const inverterRows = inverters.slice(
    (safeInverterPage - 1) * inverterPageSize,
    safeInverterPage * inverterPageSize
  )

  const resultPages = Math.max(
    1,
    Math.ceil(selectedInverters.length / resultPageSize)
  )
  const safeResultPage = Math.min(resultPage, resultPages)
  const resultRows = selectedInverters.slice(
    (safeResultPage - 1) * resultPageSize,
    safeResultPage * resultPageSize
  )

  /** 第一步 → 第二步：按选中的电站批量获取逆变器 */
  const handleFetchInverters = async () => {
    if (stationKeys.length === 0) {
      setNotice({ kind: 'info', text: '请勾选您要创建设备的电站' })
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
      if (list.length === 0) {
        setNotice({
          kind: 'info',
          text: '已获取 0 个设备，请确认所选电站下存在华为云逆变器',
        })
      }
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setLoading(false)
    }
  }

  /** 第二步 → 第三步：生成设备并回写额定输出功率 */
  const handleCreateInverters = async () => {
    if (selectedInverters.length === 0) {
      setNotice({ kind: 'info', text: '请勾选您要创建的设备' })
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
        powerstationuuid: stations.find(
          (station) => station.siteno === item.stationCode
        )?.uuid,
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

  const selectColumn = <T,>(selected: (row: T) => boolean, toggle: (row: T) => void) =>
    ({
      key: 'select',
      title: '选择',
      width: 56,
      render: (row: T) => (
        <Checkbox checked={selected(row)} onChange={() => toggle(row)} />
      ),
    }) as DataTableColumn<T>

  const stationColumns: DataTableColumn<HuaweiStationRow>[] = [
    selectColumn<HuaweiStationRow>(
      (row) => stationKeys.includes(row.siteno),
      (row) => toggleStation(row.siteno)
    ),
    {
      key: 'siteno',
      title: '电站编号',
      width: 210,
      render: (row) => (
        <Text fontSize={12} color="$color" numberOfLines={2}>
          {display(row.siteno)}
        </Text>
      ),
    },
    {
      key: 'name',
      title: '电站名称',
      width: 240,
      render: (row) => (
        <Text fontSize={12} color="$color" numberOfLines={2}>
          {display(row.name)}
        </Text>
      ),
    },
    {
      key: 'installcapacity',
      title: '装机容量（kwp）',
      width: 160,
      render: (row) => (
        <Text fontSize={12} color="$color" numberOfLines={2}>
          {display(row.installcapacity)}
        </Text>
      ),
    },
    {
      key: 'address',
      title: '详细地址',
      width: 360,
      render: (row) => (
        <Text fontSize={12} color="$color" numberOfLines={2}>
          {display(row.address)}
        </Text>
      ),
    },
    {
      key: 'chargeperson',
      title: '联系人',
      width: 110,
      render: (row) => (
        <Text fontSize={12} color="$color" numberOfLines={2}>
          {display(row.chargeperson)}
        </Text>
      ),
    },
    {
      key: 'phone',
      title: '联系方式',
      width: 150,
      render: (row) => (
        <Text fontSize={12} color="$color" numberOfLines={2}>
          {display(row.phone)}
        </Text>
      ),
    },
  ]

  const inverterDataColumns: DataTableColumn<HuaweiInverterRow>[] = [
    {
      key: 'stationCode',
      title: '所属电站',
      width: 260,
      render: (row) => (
        <Text fontSize={12} color="$color" numberOfLines={2}>
          {stationName(row.stationCode)}
        </Text>
      ),
    },
    {
      key: 'devName',
      title: '设备名称',
      width: 240,
      render: (row) => (
        <Text fontSize={12} color="$color" numberOfLines={2}>
          {display(row.devName)}
        </Text>
      ),
    },
    {
      key: 'id',
      title: '设备SN号',
      width: 220,
      render: (row) => (
        <Text fontSize={12} color="$color" numberOfLines={2}>
          {display(row.id)}
        </Text>
      ),
    },
    {
      key: 'ratedOutputPower',
      title: '额定输出功率（w）',
      width: 190,
      render: (row) => (
        <Text fontSize={12} color="$color" numberOfLines={2}>
          {display(row.ratedOutputPower)}
        </Text>
      ),
    },
  ]

  const inverterColumns: DataTableColumn<HuaweiInverterRow>[] = [
    selectColumn<HuaweiInverterRow>(
      (row) => inverterKeys.includes(row.id),
      (row) => toggleInverter(row.id)
    ),
    ...inverterDataColumns,
  ]

  const stepTitles = STEP_TITLES.map((title, index) => {
    const done = index < current
    const active = index === current
    return (
      <XStack
        key={title}
        items="center"
        gap={8}
        flex={wide ? 1 : undefined}
        minW={wide ? 0 : 160}
      >
        <YStack
          width={28}
          height={28}
          rounded={999}
          items="center"
          justify="center"
          borderWidth={1}
          borderColor={(done || active ? '$blue9' : '$borderColor') as any}
          bg={(done ? '$blue9' : active ? '$blue2' : 'transparent') as any}
        >
          <Text
            fontSize={13}
            color={(done ? '#fff' : active ? '$blue10' : '$gray10') as any}
          >
            {done ? '✓' : index + 1}
          </Text>
        </YStack>
        <Text
          fontSize={14}
          fontWeight={active ? '600' : '400'}
          color={(done || active ? '$color' : '$gray10') as any}
        >
          {title}
        </Text>
        {wide && index < STEP_TITLES.length - 1 ? (
          <YStack
            flex={1}
            height={1}
            minW={16}
            bg={(done ? '$blue9' : '$borderColor') as any}
            ml={4}
          />
        ) : null}
      </XStack>
    )
  })

  return (
    <YStack gap={16} width="100%">
      <PageBreadcrumb pageTitle="获取设备"  hideTitle />

      <YStack gap={4}>
        <Text fontSize={24} fontWeight="700" color="$color" letterSpacing={-0.4}>
          获取设备
        </Text>
        <Text fontSize={13} color="$gray10">
          从华为云批量生成逆变器设备 · 共 {stations.length} 座可选电站
        </Text>
      </YStack>

      <YStack
        rounded={14}
        borderWidth={1}
        borderColor="$borderColor"
        bg="$backgroundStrong"
        px={wide ? 28 : 16}
        py={wide ? 24 : 16}
      >
        <XStack items="center" gap={8} flexWrap="wrap" width="100%">
          {stepTitles}
        </XStack>
      </YStack>

      {error ? (
        <YStack rounded={10} borderWidth={1} borderColor="$red7" bg="$red2" px={14} py={10}>
          <Text fontSize={13} color="$red10">
            {error}
          </Text>
        </YStack>
      ) : null}

      {notice ? (
        <YStack
          rounded={10}
          borderWidth={1}
          borderColor="$blue7"
          bg="$blue2"
          px={14}
          py={10}
        >
          <Text fontSize={13} color="$blue10">
            {notice.text}
          </Text>
        </YStack>
      ) : null}

      {current === 0 ? (
        <YStack
          rounded={14}
          borderWidth={1}
          borderColor="$borderColor"
          bg="$backgroundStrong"
          p={wide ? 20 : 14}
          gap={12}
        >
          <Alert
            variant="warning"
            title="请勾选您要创建设备的电站"
            message="勾选电站后点击「获取逆变器」，将按电站编号批量拉取华为云逆变器。"
          />

          {stationKeys.length > 0 ? (
            <XStack
              justify="space-between"
              items="center"
              gap={12}
              bg="$gray2"
              rounded={6}
              px={16}
              py={8}
              flexWrap="wrap"
            >
              <Text fontSize={14} color="$gray10">
                已选择 {stationKeys.length} 项
              </Text>
              <Pressable onPress={() => setStationKeys([])}>
                <Text fontSize={14} color="$blue10">
                  取消选择
                </Text>
              </Pressable>
            </XStack>
          ) : null}

          {loading && stations.length === 0 ? (
            <YStack p={24} items="center">
              <Text fontSize={13} color="$gray10">
                加载中…
              </Text>
            </YStack>
          ) : (
            <>
              <DataTable columns={stationColumns} rows={stationRows} />
              {stations.length === 0 ? <EmptyRow /> : null}
              {stations.length > 0 ? (
                <WizardPager
                  loading={loading}
                  onPage={setStationPage}
                  onPageSize={changeStationPageSize}
                  page={safeStationPage}
                  pageSize={stationPageSize}
                  total={stations.length}
                />
              ) : null}
            </>
          )}
        </YStack>
      ) : null}

      {current === 1 ? (
        <YStack
          rounded={14}
          borderWidth={1}
          borderColor="$borderColor"
          bg="$backgroundStrong"
          p={wide ? 20 : 14}
          gap={12}
        >
          <Alert
            variant="warning"
            title={`已获取${inverters.length}个设备`}
            message="请勾选您要创建的设备，生成时将同时写入额定输出功率。"
          />

          {inverterKeys.length > 0 ? (
            <XStack
              justify="space-between"
              items="center"
              gap={12}
              bg="$gray2"
              rounded={6}
              px={16}
              py={8}
              flexWrap="wrap"
            >
              <Text fontSize={14} color="$gray10">
                已选择 {inverterKeys.length} 项
              </Text>
              <Pressable onPress={() => setInverterKeys([])}>
                <Text fontSize={14} color="$blue10">
                  取消选择
                </Text>
              </Pressable>
            </XStack>
          ) : null}

          <DataTable columns={inverterColumns} rows={inverterRows} />
          {inverters.length === 0 ? <EmptyRow /> : null}
          {inverters.length > 0 ? (
            <WizardPager
              loading={loading}
              onPage={setInverterPage}
              onPageSize={changeInverterPageSize}
              page={safeInverterPage}
              pageSize={inverterPageSize}
              total={inverters.length}
            />
          ) : null}
        </YStack>
      ) : null}

      {current === 2 ? (
        <YStack
          rounded={14}
          borderWidth={1}
          borderColor="$borderColor"
          bg="$backgroundStrong"
          p={wide ? 20 : 14}
          gap={12}
        >
          <YStack items="center" gap={8} py={20}>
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

          <DataTable columns={inverterDataColumns} rows={resultRows} />
          {selectedInverters.length > 0 ? (
            <WizardPager
              loading={loading}
              onPage={setResultPage}
              onPageSize={changeResultPageSize}
              page={safeResultPage}
              pageSize={resultPageSize}
              total={selectedInverters.length}
            />
          ) : null}
        </YStack>
      ) : null}

      <XStack
        justify="flex-end"
        items="center"
        gap={8}
        flexWrap="wrap"
        borderWidth={1}
        borderColor="$borderColor"
        bg="$backgroundStrong"
        rounded={12}
        px={16}
        py={12}
      >
        {current > 0 ? (
          <AppButton
            variant="outline"
            disabled={loading}
            onPress={() => setCurrent((prev) => prev - 1)}
          >
            上一步
          </AppButton>
        ) : null}

        {current === 0 ? (
          <AppButton disabled={loading} onPress={() => void handleFetchInverters()}>
            获取逆变器
          </AppButton>
        ) : current === 1 ? (
          <AppButton disabled={loading} onPress={() => void handleCreateInverters()}>
            生成逆变器
          </AppButton>
        ) : (
          <AppButton onPress={handleFinish}>完成</AppButton>
        )}
      </XStack>
    </YStack>
  )
}
