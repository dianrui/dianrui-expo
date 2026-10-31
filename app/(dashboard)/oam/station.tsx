import { useCallback, useEffect, useState } from 'react'
import { Alert, Platform, useWindowDimensions } from 'react-native'
import { useRouter } from 'expo-router'
import { Text, XStack, YStack } from 'tamagui'

import { PageBreadcrumb } from '@/components/PageBreadcrumb'
import { AppInput } from '@/components/form/Input'
import { AppButton } from '@/components/ui/Button'
import {
  deleteStation,
  getStationDetail,
  getStationPage,
  syncStationDeviceSn,
  type StationRow,
} from '@/lib/api/station'

const PAGE_SIZE = 9

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : '请求失败，请稍后重试'
}

function display(value: unknown, fallback = '-') {
  if (value === null || value === undefined || value === '') return fallback
  return String(value)
}

async function confirmAction(title: string, message: string) {
  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    return window.confirm(`${title}\n\n${message}`)
  }
  return new Promise<boolean>((resolve) => {
    Alert.alert(title, message, [
      { text: '取消', style: 'cancel', onPress: () => resolve(false) },
      { text: '确定', style: 'destructive', onPress: () => resolve(true) },
    ])
  })
}

function Field({ label, value }: { label: string; value: string }) {
  return (
    <YStack gap={2} minW={140} flex={1}>
      <Text fontSize={12} color="$gray10">
        {label}
      </Text>
      <Text fontSize={13} color="$color">
        {value}
      </Text>
    </YStack>
  )
}

export default function StationListPage() {
  const router = useRouter()
  const { width } = useWindowDimensions()
  const wide = width >= 1100
  const [rows, setRows] = useState<StationRow[]>([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [keyword, setKeyword] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<null | string>(null)
  const [notice, setNotice] = useState<null | string>(null)
  const [detail, setDetail] = useState<StationRow | null>(null)
  const [detailLoading, setDetailLoading] = useState(false)

  const load = useCallback(async (nextPage: number, name: string) => {
    setLoading(true)
    setError(null)
    try {
      const body = await getStationPage({
        current: nextPage,
        name: name.trim() || undefined,
        pageSize: PAGE_SIZE,
      })
      setRows(body.data ?? [])
      setTotal(body.total ?? 0)
      setPage(nextPage)
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load(1, '')
  }, [load])

  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE))

  const openDetail = async (row: StationRow) => {
    setDetailLoading(true)
    setNotice(null)
    try {
      setDetail(await getStationDetail(row.id))
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setDetailLoading(false)
    }
  }

  const handleSync = async (row: StationRow) => {
    setNotice(null)
    try {
      const result = await syncStationDeviceSn({ siteUuid: row.uuid })
      setNotice(result.code === 200 ? `${row.name}：设备 SN 同步成功` : `同步失败：${result.msg ?? ''}`)
    } catch (err) {
      setError(errorMessage(err))
    }
  }

  const handleDelete = async (row: StationRow) => {
    const confirmed = await confirmAction('删除电站', `确定删除「${row.name}」？该操作不可撤销。`)
    if (!confirmed) return
    setNotice(null)
    try {
      const result = await deleteStation(row.id)
      if (result.code !== 200) {
        setError(result.msg || '删除失败')
        return
      }
      setNotice(`已删除：${row.name}`)
      if (rows.length === 1 && page > 1) await load(page - 1, keyword)
      else await load(page, keyword)
    } catch (err) {
      setError(errorMessage(err))
    }
  }

  return (
    <YStack gap={20} width="100%">
      <PageBreadcrumb pageTitle="电站管理" />

      <XStack justify="space-between" items="flex-end" gap={12} flexWrap="wrap">
        <YStack gap={4}>
          <Text fontSize={24} fontWeight="700" color="$color" letterSpacing={-0.4}>
            电站管理
          </Text>
          <Text fontSize={13} color="$gray10">
            共 {total} 个电站 · 数据来自 aofeine 运维平台
          </Text>
        </YStack>
        <AppButton
          size="sm"
          onPress={() => router.push('/oam/station-edit?id=0' as any)}
        >
          新增电站
        </AppButton>
      </XStack>

      <YStack
        rounded={14}
        borderWidth={1}
        borderColor="$borderColor"
        bg="$backgroundStrong"
        p={14}
        gap={10}
      >
        <XStack gap={10} flexWrap="wrap" items="flex-end">
          <YStack flex={1} minW={200}>
            <AppInput
              value={keyword}
              onChangeText={setKeyword}
              placeholder="搜索电站名称"
            />
          </YStack>
          <AppButton size="sm" onPress={() => void load(1, keyword)}>
            查询
          </AppButton>
          <AppButton
            size="sm"
            variant="outline"
            onPress={() => {
              setKeyword('')
              void load(1, '')
            }}
          >
            重置
          </AppButton>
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
        <YStack rounded={10} borderWidth={1} borderColor="$green7" bg="$green2" px={14} py={10}>
          <Text fontSize={13} color="$green10">
            {notice}
          </Text>
        </YStack>
      ) : null}

      {detail ? (
        <YStack
          rounded={14}
          borderWidth={1}
          borderColor="$borderColor"
          bg="$backgroundStrong"
          p={18}
          gap={14}
        >
          <XStack justify="space-between" items="center" gap={10}>
            <YStack gap={3}>
              <Text fontSize={17} fontWeight="600" color="$color">
                {detail.name}
              </Text>
              <Text fontSize={12} color="$gray10">
                {display(detail.siteno)} · {display(detail.provincecitydistrict)}
              </Text>
            </YStack>
            <XStack gap={8}>
              {detailLoading ? (
                <Text fontSize={12} color="$gray10">
                  加载中…
                </Text>
              ) : null}
              <AppButton size="sm" variant="outline" onPress={() => setDetail(null)}>
                关闭
              </AppButton>
            </XStack>
          </XStack>

          <XStack flexWrap="wrap" gap={14}>
            <Field label="业主" value={display(detail.contactOwner)} />
            <Field label="业主电话" value={display(detail.contactPhone)} />
            <Field label="负责人" value={display(detail.chargeperson)} />
            <Field label="负责人电话" value={display(detail.phone)} />
            <Field label="装机容量" value={`${display(detail.installcapacity)} kWp`} />
            <Field label="并网电压" value={display(detail.gridsupplypointvoltage)} />
            <Field label="建站日期" value={display(detail.builddate)} />
            <Field label="电站类型" value={display(detail.powerstationtype)} />
            <Field label="发电模式" value={display(detail.powergenerationmode)} />
            <Field label="结算组织" value={display(detail.settlementorganizationname)} />
            <Field label="经度" value={display(detail.longitude)} />
            <Field label="纬度" value={display(detail.latitude)} />
          </XStack>

          <YStack gap={2}>
            <Text fontSize={12} color="$gray10">
              地址
            </Text>
            <Text fontSize={13} color="$color">
              {display(detail.address)}
            </Text>
          </YStack>
        </YStack>
      ) : null}

      {loading ? (
        <Text fontSize={13} color="$gray10">
          加载中…
        </Text>
      ) : rows.length === 0 ? (
        <YStack
          rounded={14}
          borderWidth={1}
          borderColor="$borderColor"
          bg="$backgroundStrong"
          p={28}
          items="center"
        >
          <Text fontSize={14} color="$gray10">
            没有匹配的电站
          </Text>
        </YStack>
      ) : (
        <XStack flexWrap="wrap" gap={14} width="100%">
          {rows.map((row) => (
            <YStack
              key={row.id}
              flex={1}
              minW={280}
              maxW={wide ? 420 : '100%'}
              rounded={14}
              borderWidth={1}
              borderColor="$borderColor"
              bg="$backgroundStrong"
              p={16}
              gap={12}
            >
              <YStack gap={3}>
                <Text fontSize={15} fontWeight="600" color="$color" numberOfLines={2}>
                  {row.name}
                </Text>
                <Text fontSize={12} color="$gray10" numberOfLines={1}>
                  {display(row.provincecitydistrict)}
                </Text>
              </YStack>

              <XStack flexWrap="wrap" gap={8}>
                <Field label="负责人" value={display(row.chargeperson)} />
                <Field label="电话" value={display(row.phone)} />
                <Field label="建站日期" value={display(row.builddate)} />
                <Field label="装机容量" value={`${display(row.installcapacity)} kWp`} />
                <Field label="并网电压" value={display(row.gridsupplypointvoltage)} />
              </XStack>

              <Text fontSize={12} color="$gray10" numberOfLines={2}>
                {display(row.address)}
              </Text>

              <XStack gap={8} flexWrap="wrap">
                <AppButton size="sm" variant="outline" onPress={() => void openDetail(row)}>
                  查看
                </AppButton>
                <AppButton
                  size="sm"
                  variant="outline"
                  onPress={() => router.push(`/oam/station-edit?id=${row.id}` as any)}
                >
                  编辑
                </AppButton>
                <AppButton size="sm" variant="outline" onPress={() => void handleSync(row)}>
                  同步 SN
                </AppButton>
                <AppButton size="sm" variant="outline" onPress={() => void handleDelete(row)}>
                  删除
                </AppButton>
              </XStack>
            </YStack>
          ))}
        </XStack>
      )}

      <XStack justify="space-between" items="center" gap={12} flexWrap="wrap">
        <Text fontSize={12} color="$gray10">
          第 {page} / {pages} 页 · 每页 {PAGE_SIZE} 条
        </Text>
        <XStack gap={8}>
          <AppButton
            size="sm"
            variant="outline"
            disabled={loading || page <= 1}
            onPress={() => void load(page - 1, keyword)}
          >
            上一页
          </AppButton>
          <AppButton
            size="sm"
            variant="outline"
            disabled={loading || page >= pages}
            onPress={() => void load(page + 1, keyword)}
          >
            下一页
          </AppButton>
        </XStack>
      </XStack>
    </YStack>
  )
}
