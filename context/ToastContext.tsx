import { useCallback, useEffect, useRef, useState } from 'react'
import { Animated, Platform } from 'react-native'
import { Text, XStack, YStack } from 'tamagui'

import { error, success, warning } from '@/theme/colors'

export type ToastVariant = 'success' | 'error' | 'warning' | 'info'

type ToastItem = {
  id: number
  message: string
  variant: ToastVariant
}

type Listener = (item: Omit<ToastItem, 'id'>) => void

let listener: Listener | null = null
let nextId = 1

/** 全局 toast：`toast.success('保存成功')`，任意位置可调用 */
export const toast = {
  show(message: string, variant: ToastVariant = 'info') {
    listener?.({ message, variant })
  },
  success(message: string) {
    listener?.({ message, variant: 'success' })
  },
  error(message: string) {
    listener?.({ message, variant: 'error' })
  },
  warning(message: string) {
    listener?.({ message, variant: 'warning' })
  },
  info(message: string) {
    listener?.({ message, variant: 'info' })
  },
}

const PALETTE: Record<ToastVariant, { bg: string; border: string; text: string }> = {
  success: { bg: success[50], border: success[500], text: '#05603a' },
  error: { bg: error[50], border: error[500], text: '#912018' },
  warning: { bg: warning[50], border: warning[500], text: '#93370d' },
  info: { bg: '#f0f9ff', border: '#0ba5ec', text: '#0b4a6f' },
}

const DURATION = 2600

/**
 * Toast 容器：挂在外壳根部，浮在底部导航之上。
 *
 * 页面里原来的 `notice` 是滚动区内的 Alert，滚到列表中间就看不见了；
 * 这里统一改成浮层，任何滚动位置都能看到。
 */
export function ToastHost() {
  const [items, setItems] = useState<ToastItem[]>([])

  useEffect(() => {
    listener = (item) => {
      const id = nextId++
      setItems((prev) => [...prev.slice(-2), { ...item, id }])
      setTimeout(() => {
        setItems((prev) => prev.filter((entry) => entry.id !== id))
      }, DURATION)
    }
    return () => {
      listener = null
    }
  }, [])

  if (items.length === 0) return null

  return (
    <YStack
      position="absolute"
      l={0}
      r={0}
      b={Platform.OS === 'web' ? 88 : 96}
      items="center"
      gap={8}
      px={16}
      pointerEvents="none"
    >
      {items.map((item) => (
        <ToastRow key={item.id} item={item} />
      ))}
    </YStack>
  )
}

function ToastRow({ item }: { item: ToastItem }) {
  const opacity = useRef(new Animated.Value(0)).current
  const palette = PALETTE[item.variant]

  useEffect(() => {
    const timer = setTimeout(() => {
      Animated.timing(opacity, { toValue: 1, duration: 160, useNativeDriver: true }).start()
    }, 0)
    return () => clearTimeout(timer)
  }, [opacity])

  return (
    <Animated.View style={{ opacity }}>
      <XStack
        px={14}
        py={10}
        gap={8}
        items="center"
        rounded={10}
        bg={palette.bg as never}
        borderWidth={1}
        borderColor={palette.border as never}
        maxW={360}
        shadowColor="#000"
        shadowOpacity={0.12}
        shadowRadius={12}
        shadowOffset={{ width: 0, height: 4 }}
        elevation={4}
      >
        <Text fontSize={13} lineHeight={18} color={palette.text as never} numberOfLines={3}>
          {item.message}
        </Text>
      </XStack>
    </Animated.View>
  )
}

/**
 * 页面用：把原来的 `useState<string | null>(null)` 换成 `useNotice()`。
 *
 * 返回值与 useState 一致；每次 set 一个非空文案会顺手弹一条 toast，
 * 页面滚动到哪里都能看到结果反馈。
 */
export function useNotice(variant: ToastVariant = 'success') {
  const [notice, setNoticeState] = useState<string | null>(null)
  const setNotice = useCallback(
    (next: string | null) => {
      setNoticeState(next)
      if (next) toast.show(next, variant)
    },
    [variant]
  )
  return [notice, setNotice] as const
}
