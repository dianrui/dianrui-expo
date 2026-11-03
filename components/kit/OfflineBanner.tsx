import NetInfo from '@react-native-community/netinfo'
import { WifiOff } from 'lucide-react-native'
import { useEffect, useState } from 'react'
import { Platform } from 'react-native'
import { Text, XStack } from 'tamagui'

import { error } from '@/theme/colors'

/**
 * 断网横幅：放在外壳滚动区上方，断网时常驻提示，恢复后自动消失。
 *
 * Web 端用 `navigator.onLine` 兜底（NetInfo 在 Web 上也走这条），
 * 避免每次切页都触发一次网络探测。
 */
export function OfflineBanner() {
  const [offline, setOffline] = useState(false)

  useEffect(() => {
    if (Platform.OS === 'web') {
      const update = () => setOffline(!navigator.onLine)
      update()
      window.addEventListener('online', update)
      window.addEventListener('offline', update)
      return () => {
        window.removeEventListener('online', update)
        window.removeEventListener('offline', update)
      }
    }

    const unsubscribe = NetInfo.addEventListener((state) => {
      // `isInternetReachable` 可能为 null（探测中），此时只信 `isConnected`
      const reachable = state.isInternetReachable
      setOffline(state.isConnected === false || reachable === false)
    })
    return () => unsubscribe()
  }, [])

  if (!offline) return null

  return (
    <XStack
      width="100%"
      items="center"
      justify="center"
      gap={8}
      px={16}
      py={8}
      bg={error[50]}
      borderBottomWidth={1}
      borderColor={error[500]}
      role="status"
      aria-live="polite"
    >
      <WifiOff size={15} color={error[600]} strokeWidth={2} />
      <Text fontSize={13} lineHeight={18} color="$red10">
        网络已断开，部分数据可能不是最新的
      </Text>
    </XStack>
  )
}
