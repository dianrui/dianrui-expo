import { useRouter } from 'expo-router'
import { useMemo } from 'react'
import { Text, YStack } from 'tamagui'

import { EmptyState } from '@/components/kit/EmptyState'
import { FormActions } from '@/components/kit/FormActions'
import { CardBox, PageShell } from '@/components/kit/TableShell'
import { AppButton } from '@/components/ui/Button'
import { FilterPageContext, useFilterSession } from '@/context/FilterSessionContext'

/**
 * 手机端筛选次级页。
 *
 * 列表页的 `FilterCard` 把筛选表单注册到 `FilterSessionContext`，
 * 用户在这里填好后点「查询」→ 触发列表页的查询回调 → 返回上一页。
 */
export default function FiltersScreen() {
  const router = useRouter()
  const ctx = useFilterSession()
  const session = ctx?.session ?? null

  const statusText = useMemo(
    () => (session ? '填写后点「查询」返回列表' : '请从列表页点「筛选」进入'),
    [session]
  )

  const apply = () => {
    session?.query?.()
    router.back()
  }

  return (
    <PageShell title="筛选" description={statusText}>
      <FilterPageContext.Provider value={true}>
        {session ? (
          <CardBox p={16}>
            <YStack width="100%" gap={16}>
              {session.content}

              <FormActions>
                <AppButton
                  variant="default"
                  onPress={() => {
                    session.reset?.()
                  }}
                  disabled={!session.reset}
                >
                  重置
                </AppButton>
                <AppButton variant="primary" onPress={apply} disabled={!session.query}>
                  查询
                </AppButton>
              </FormActions>
            </YStack>
          </CardBox>
        ) : (
          <EmptyState
            title="没有可用的筛选条件"
            text="请在列表页点「筛选」后再进入本页"
            action={
              <AppButton size="sm" variant="default" onPress={() => router.back()}>
                返回
              </AppButton>
            }
          />
        )}
      </FilterPageContext.Provider>

      {session ? (
        <Text fontSize={12} color="$gray9" text="center">
          选好后点底部「查询」返回，筛选条件会保留在当前列表
        </Text>
      ) : null}
    </PageShell>
  )
}
