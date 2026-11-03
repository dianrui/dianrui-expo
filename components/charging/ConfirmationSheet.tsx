import type { ComponentProps, ReactNode } from 'react'
import { Image } from 'expo-image'
import { Platform } from 'react-native'
import { Text, XStack, YStack } from 'tamagui'

import { PdfDocument } from '@/components/kit/PdfDocument'
import { CardBox } from '@/components/kit/TableShell'
import { Alert } from '@/components/ui/Alert'
import { useBreakpoints } from '@/context/BreakpointsContext'
import { useTemplateConfig } from '@/context/TemplateConfigContext'

type StampSource = ComponentProps<typeof Image>['source']

export type ConfirmationMetaItem = {
  label: string
  value: string
}

export type ConfirmationSheetProps = {
  /** 电站名（原站 PageContainer 标题） */
  siteName: string
  /** 右上角印章；没有对应状态时传 null（原站 `billStatus=''` 时无背景图） */
  stamp?: null | StampSource
  meta: ConfirmationMetaItem[]
  /** 第二行链接的标签，如「电费账单」「用电量确认单」 */
  linkPrefix: string
  linkLabel: string
  onLinkPress: () => void
  /** 原件 blob 地址（usePdfObjectUrl 产出） */
  pdfUrl: null | string
  pdfError?: null | string
  pdfHeight: number
  /** 原件文件名（下载 / 原生端提示） */
  fileName: string
  /** 底部操作区（目前只有用电量确认单的「我已核对」） */
  footer?: ReactNode
}

/**
 * 营账单据详情卡：确认单与电费账单共用。
 *
 * 线上两个页面（`/Charge/energy/look/:id`、`/Charge/billing/look/:id`）是同一个
 * 结构，只有数据源、印章、第二行链接不同：
 *
 *   ProCard（右上角状态印章，`background-size: 100px auto`）
 *   ├─ Descriptions 4 列：生成时间 / 统计时段 / 核对人 / 核对时间
 *   ├─ 第二行整行链接：电费账单 或 用电量确认单
 *   └─ 原件 iframe（100% × 800，无边框）
 *
 * 差异只在手机端：原站 4 列在 390 宽会把文案压成省略号、印章压住文字，
 * 这里改成「标签在上、值在下」单列 + 64px 印章，日期不再被截断。
 */
export function ConfirmationSheet({
  siteName,
  stamp,
  meta,
  linkPrefix,
  linkLabel,
  onLinkPress,
  pdfUrl,
  pdfError,
  pdfHeight,
  fileName,
  footer,
}: ConfirmationSheetProps) {
  const { isPhone, isTablet } = useBreakpoints()
  const { brandColor } = useTemplateConfig()

  const columns = isPhone ? 1 : isTablet ? 2 : 4
  const itemWidth = `${100 / columns}%` as const

  return (
    <YStack width="100%" gap={isPhone ? 14 : 16}>
      <Text fontSize={isPhone ? 18 : 20} fontWeight="600" color="$color">
        {siteName || '—'}
      </Text>

      <CardBox px={isPhone ? 16 : 24} py={16} position="relative">
        <YStack gap={14} width="100%">
          <XStack width="100%" flexWrap="wrap" rowGap={14} pr={isPhone ? 68 : 100}>
            {meta.map((item) =>
              isPhone ? (
                <YStack key={item.label} width="100%" minW={0} gap={2}>
                  <Text fontSize={13} lineHeight={20} color="$gray9">
                    {item.label}
                  </Text>
                  <Text fontSize={14} lineHeight={22} color="$color">
                    {item.value}
                  </Text>
                </YStack>
              ) : (
                <XStack key={item.label} width={itemWidth} minW={0} pr={16} gap={4}>
                  <XStack shrink={0}>
                    <Text fontSize={14} lineHeight={22} color="$gray9">
                      {item.label}：
                    </Text>
                  </XStack>
                  <Text
                    fontSize={14}
                    lineHeight={22}
                    color="$color"
                    flex={1}
                    minW={0}
                    numberOfLines={1}
                  >
                    {item.value}
                  </Text>
                </XStack>
              )
            )}
          </XStack>

          <XStack width="100%" minW={0} gap={4} items="center">
            <XStack shrink={0}>
              <Text fontSize={14} lineHeight={22} color="$gray9">
                {linkPrefix}：
              </Text>
            </XStack>
            <Text
              fontSize={14}
              lineHeight={22}
              color={brandColor as any}
              numberOfLines={1}
              onPress={onLinkPress}
              role="link"
              cursor="pointer"
              hoverStyle={{ opacity: 0.8 }}
              pressStyle={{ opacity: 0.6 }}
            >
              {linkLabel}
            </Text>
          </XStack>
        </YStack>

        <YStack width="100%" mt={isPhone ? 16 : 24}>
          {Platform.OS !== 'web' ? (
            <YStack
              width="100%"
              rounded={8}
              borderWidth={1}
              borderColor="$borderColor"
              bg="$gray2"
              p={20}
              gap={6}
              items="center"
            >
              <Text fontSize={14} fontWeight="600" color="$color">
                单据原件（PDF）
              </Text>
              <Text fontSize={13} color="$gray10" numberOfLines={2} style={{ textAlign: 'center' }}>
                原生端暂不支持预览，请在浏览器中打开本页面查看或下载原件。
              </Text>
              <Text fontSize={12} color="$gray9" numberOfLines={1}>
                {fileName}
              </Text>
            </YStack>
          ) : (
            <PdfDocument src={pdfUrl} height={pdfHeight} title={fileName} />
          )}

          {pdfError ? (
            <YStack mt={12}>
              <Alert variant="error" title="原件加载失败" message={pdfError} />
            </YStack>
          ) : null}
        </YStack>

        {footer ? (
          <XStack
            width="100%"
            items="center"
            justify="flex-end"
            gap={8}
            pt={15}
            mt={isPhone ? 16 : 24}
            borderTopWidth={1}
            borderColor="$borderColor"
          >
            {footer}
          </XStack>
        ) : null}

        {/* 原站 ProCard 背景章：右上角 100px，随状态切换 */}
        {stamp ? (
          <YStack position="absolute" t={isPhone ? 12 : 8} r={isPhone ? 12 : 8} pointerEvents="none">
            <Image
              source={stamp}
              contentFit="contain"
              style={{ width: isPhone ? 64 : 100, height: isPhone ? 64 : 100 }}
            />
          </YStack>
        ) : null}
      </CardBox>
    </YStack>
  )
}
