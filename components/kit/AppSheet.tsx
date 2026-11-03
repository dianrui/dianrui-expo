import { useEffect, useRef, type ReactNode } from 'react'
import {
  Animated,
  Easing,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
} from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Text, XStack, YStack } from 'tamagui'

import { CloseIcon } from '@/components/icons'
import { useThemeMode } from '@/context/ThemeContext'
import { gray } from '@/theme/colors'
import { TOUCH_MIN } from '@/theme/layout'

export type AppSheetProps = {
  open: boolean
  onClose: () => void
  title: string
  description?: string
  footer?: ReactNode
  children: ReactNode
  /** 面板最高占屏高比例，默认 0.88 */
  maxHeightRatio?: number
}

/**
 * 手机端底部弹层（bottom sheet）。
 *
 * Tamagui 的 `Dialog` 是居中卡片、`Sheet` 只能做右侧抽屉，手机上都不合适，
 * 所以这里用 RN `Modal` + `Animated` 自己拼一个：遮罩淡入、面板上滑、
 * 键盘弹出时整体上推、底部预留安全区。
 */
export function AppSheet({
  open,
  onClose,
  title,
  description,
  footer,
  children,
  maxHeightRatio = 0.88,
}: AppSheetProps) {
  const insets = useSafeAreaInsets()
  const { resolvedTheme } = useThemeMode()
  const dark = resolvedTheme === 'dark'
  const { height } = useWindowDimensions()
  const maxHeight = Math.round(height * maxHeightRatio)
  const translateY = useRef(new Animated.Value(maxHeight)).current
  const backdrop = useRef(new Animated.Value(0)).current

  useEffect(() => {
    if (!open) return
    translateY.setValue(maxHeight)
    backdrop.setValue(0)
    Animated.parallel([
      Animated.timing(backdrop, {
        toValue: 1,
        duration: 180,
        useNativeDriver: true,
      }),
      Animated.timing(translateY, {
        toValue: 0,
        duration: 240,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
    ]).start()
  }, [backdrop, maxHeight, open, translateY])

  return (
    <Modal
      transparent
      visible={open}
      animationType="none"
      onRequestClose={onClose}
      statusBarTranslucent
    >
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.fill}
      >
        <Animated.View style={[styles.backdrop, { opacity: backdrop }]}>
          <Pressable style={styles.fill} onPress={onClose} aria-label="关闭弹层" />
        </Animated.View>

        <Animated.View
          style={[
            styles.sheet,
            {
              maxHeight,
              paddingBottom: Math.max(insets.bottom, 12),
              transform: [{ translateY }],
              backgroundColor: dark ? gray[900] : '#ffffff',
              borderTopColor: dark ? gray[800] : gray[200],
              borderTopWidth: 1,
            },
          ]}
        >
          {/* 高度由内容决定、被 maxHeight 截断；ScrollView 用 flexShrink 收缩，
              不能给外层 flex:1 —— 绝对定位容器没有确定高度时会塌成 0。 */}
          <YStack width="100%" gap={12} minH={0} style={{ maxHeight }}>
            <XStack items="flex-start" justify="space-between" gap={12} px={20} pt={16}>
              <YStack gap={4} flex={1} minW={0}>
                <Text fontSize={17} fontWeight="600" color="$color" numberOfLines={2}>
                  {title}
                </Text>
                {description ? (
                  <Text fontSize={13} color="$gray10">
                    {description}
                  </Text>
                ) : null}
              </YStack>
              <XStack
                width={TOUCH_MIN}
                height={TOUCH_MIN}
                items="center"
                justify="center"
                rounded={8}
                onPress={onClose}
                pressStyle={{ opacity: 0.6 }}
                aria-label="关闭"
              >
                <CloseIcon color={gray[500]} size={18} />
              </XStack>
            </XStack>

            <ScrollView
              style={{ flexGrow: 0, flexShrink: 1 }}
              contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 8 }}
              keyboardShouldPersistTaps="handled"
              automaticallyAdjustKeyboardInsets={Platform.OS === 'ios'}
              showsVerticalScrollIndicator={false}
            >
              <YStack gap={16}>{children}</YStack>
            </ScrollView>

            {footer ? (
              <XStack
                width="100%"
                px={20}
                pt={12}
                gap={10}
                items="center"
                justify="flex-end"
                flexWrap="wrap"
                borderTopWidth={1}
                borderColor="$borderColor"
              >
                {footer}
              </XStack>
            ) : null}
          </YStack>
        </Animated.View>
      </KeyboardAvoidingView>
    </Modal>
  )
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  backdrop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(16,24,40,0.45)',
  },
  sheet: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: '#ffffff',
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    overflow: 'hidden',
  },
})
