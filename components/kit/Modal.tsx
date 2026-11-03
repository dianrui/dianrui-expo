import type { ReactNode } from 'react'
import { X } from 'lucide-react-native'
import { Platform, useWindowDimensions } from 'react-native'
import { Dialog, ScrollView, Text, XStack, YStack } from 'tamagui'

import { AppSheet } from '@/components/kit/AppSheet'
import { AppButton } from '@/components/ui/Button'
import { useBreakpoints } from '@/context/BreakpointsContext'
import { gray } from '@/theme/colors'
import { TOUCH_HIT_SLOP } from '@/theme/layout'

export type AppModalProps = {
  open: boolean
  onClose: () => void
  title: string
  description?: string
  footer?: ReactNode
  width?: number
  /**
   * 弹窗面板最多占窗口高度的比例（默认 0.92）。内容更高的弹窗（例如带表格和
   * 分页的「选择电站」）可以调大，避免正文被压得只剩一条缝。
   */
  maxHeightRatio?: number
  /**
   * 弹窗正文最多占窗口高度的比例（默认 0.62）。内容更高的弹窗（例如带表格和
   * 分页的「选择电站」）可以调大，避免先出现一条正文滚动条、表格里再套一条。
   */
  maxBodyHeightRatio?: number
  children: ReactNode
}

/**
 * Ant Design `a-modal` equivalent, built only from Tamagui `Dialog`
 * (`Dialog` / `Dialog.Portal` / `Dialog.Overlay` / `Dialog.Content` /
 * `Dialog.Title` / `Dialog.Close`).
 *
 * - overlay: rgba(0, 0, 0, .45)
 * - panel: white card, radius 8, width 520 (falls back to 92% on mobile)
 * - closes on overlay press, Escape (Tamagui dismissable) and the X button
 */
export function AppModal({
  open,
  onClose,
  title,
  description,
  footer,
  width = 520,
  maxHeightRatio = 0.92,
  maxBodyHeightRatio = 0.62,
  children,
}: AppModalProps) {
  const { height } = useWindowDimensions()
  const { isPhone } = useBreakpoints()
  // keep the body scrollable so tall forms never push the footer off-screen
  const maxBodyHeight = Math.max(240, Math.round(height * maxBodyHeightRatio))

  // 手机走底部弹层：居中 520px 卡片在窄屏上既浪费空间又会被键盘顶掉。
  if (isPhone) {
    return (
      <AppSheet
        open={open}
        onClose={onClose}
        title={title}
        description={description}
        footer={footer}
      >
        {children}
      </AppSheet>
    )
  }

  return (
    <Dialog modal open={open} onOpenChange={(next) => (next ? undefined : onClose())}>
      <Dialog.Portal>
        <Dialog.Overlay bg="rgba(0,0,0,.45)" onPress={onClose} />
        <Dialog.Content
          width={width}
          maxW="92%"
          maxH={`${Math.round(maxHeightRatio * 100)}%`}
          bg="$backgroundStrong"
          rounded={8}
          borderWidth={1}
          borderColor="$borderColor"
          p={24}
          gap={16}
          overflow="hidden"
        >
          <XStack items="flex-start" justify="space-between" gap={12}>
            <YStack gap={4} flex={1} minW={0}>
              <Dialog.Title fontSize={16} fontWeight="600" color="$color">
                {title}
              </Dialog.Title>
              {description ? (
                <Dialog.Description fontSize={13} color="$gray10">
                  {description}
                </Dialog.Description>
              ) : null}
            </YStack>
            <Dialog.Close asChild>
              <XStack
                items="center"
                justify="center"
                width={36}
                height={36}
                rounded={6}
                cursor="pointer"
                hitSlop={TOUCH_HIT_SLOP}
                hoverStyle={{ bg: '$backgroundHover' }}
                pressStyle={{ opacity: 0.6 }}
                aria-label="关闭"
              >
                <X size={16} color={gray[500]} strokeWidth={1.75} />
              </XStack>
            </Dialog.Close>
          </XStack>

          <ScrollView
            maxH={maxBodyHeight}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            automaticallyAdjustKeyboardInsets={Platform.OS === 'ios'}
          >
            <YStack gap={16} pb={4}>
              {children}
            </YStack>
          </ScrollView>

          {footer ? (
            <XStack justify="flex-end" items="center" gap={8} flexWrap="wrap">
              {footer}
            </XStack>
          ) : null}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog>
  )
}

export type ConfirmModalProps = {
  open: boolean
  title: string
  message: string
  confirmText?: string
  cancelText?: string
  danger?: boolean
  onConfirm: () => void
  onCancel: () => void
}

/**
 * Delete / destructive confirmation dialog. All destructive confirmations
 * should use this instead of hand-rolled dialogs.
 */
export function ConfirmModal({
  open,
  title,
  message,
  confirmText = '确定',
  cancelText = '取消',
  danger = false,
  onConfirm,
  onCancel,
}: ConfirmModalProps) {
  return (
    <AppModal
      open={open}
      onClose={onCancel}
      title={title}
      width={416}
      footer={
        <>
          <AppButton variant="default" size="sm" onPress={onCancel}>
            {cancelText}
          </AppButton>
          <AppButton
            variant="primary"
            size="sm"
            danger={danger}
            onPress={() => {
              onConfirm()
            }}
          >
            {confirmText}
          </AppButton>
        </>
      }
    >
      <Text fontSize={14} lineHeight={22} color="$gray10">
        {message}
      </Text>
    </AppModal>
  )
}
