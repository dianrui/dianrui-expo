import { useRouter } from 'expo-router'
import { Text } from 'tamagui'

import { EmptyState } from '@/components/kit/EmptyState'
import { StationSelectModal } from '@/components/StationSelectModal'
import { PageShell } from '@/components/kit/TableShell'
import { AppButton } from '@/components/ui/Button'
import { useStationSelect } from '@/context/StationSelectContext'

/**
 * 手机端「选择电站」次级页。
 *
 * 复用 `StationSelectModal` 的内容（搜索 + 列表 + 分页），去掉弹窗外壳，
 * 确定后回写页面并返回上一页。
 */
export default function SelectStationScreen() {
  const router = useRouter()
  const ctx = useStationSelect()
  const session = ctx?.session ?? null

  return (
    <PageShell title="选择电站" description="搜索或翻页找到电站，勾选后点「确定」">
      {session ? (
        <>
          <StationSelectModal
            embedded
            open
            stations={session.stations}
            loading={session.loading}
            error={session.error}
            value={session.value}
            multiple={session.multiple}
            max={session.max}
            onClose={() => router.back()}
            onConfirm={(picked) => {
              session.onConfirm(picked)
              router.back()
            }}
          />
          <Text fontSize={12} color="$gray9" text="center">
            选好后点「确定」返回，已选电站会回填到表单
          </Text>
        </>
      ) : (
        <EmptyState
          title="没有可选择的电站"
          text="请在表单里点「选择电站」后再进入本页"
          action={
            <AppButton size="sm" variant="default" onPress={() => router.back()}>
              返回
            </AppButton>
          }
        />
      )}
    </PageShell>
  )
}
