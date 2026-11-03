import { useEffect, useRef } from 'react'
import { Animated, Pressable, StyleSheet } from 'react-native'

import { useSidebar } from '@/context/SidebarContext'

/**
 * 手机抽屉遮罩：0.45 黑底 + 淡入淡出。层级压在顶栏之上（z 45），
 * 否则顶栏会从遮罩里透出来。
 */
export function Backdrop() {
  const { isMobileOpen, closeMobileSidebar } = useSidebar()
  const opacity = useRef(new Animated.Value(0)).current

  useEffect(() => {
    Animated.timing(opacity, {
      toValue: isMobileOpen ? 1 : 0,
      duration: 180,
      useNativeDriver: true,
    }).start()
  }, [isMobileOpen, opacity])

  if (!isMobileOpen) return null

  return (
    <Animated.View
      style={[styles.fill, { opacity }]}
      pointerEvents="auto"
      accessibilityLabel="关闭菜单遮罩"
    >
      <Pressable style={styles.fill} onPress={closeMobileSidebar} />
    </Animated.View>
  )
}

const styles = StyleSheet.create({
  fill: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 45,
    backgroundColor: 'rgba(16,24,40,0.45)',
  },
})
