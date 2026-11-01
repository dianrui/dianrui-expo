import { useState } from 'react'
import { Bell, X } from 'lucide-react-native'
import { useWindowDimensions } from 'react-native'
import { Popover, ScrollView, Text, XStack, YStack } from 'tamagui'

import { gray } from '@/theme/colors'

const NOTES = [
  {
    name: '张伟',
    action: '申请变更项目「西北光伏电站」的运维负责人',
    meta: '项目 · 5 分钟前',
  },
  {
    name: '李娜',
    action: '提交了「华东光伏电站」的巡检工单',
    meta: '项目 · 8 分钟前',
  },
  {
    name: '王强',
    action: '申请导出本月发电量统计报表',
    meta: '项目 · 15 分钟前',
  },
  {
    name: '刘洋',
    action: '反馈「华南光伏电站」逆变器通信异常',
    meta: '项目 · 1 小时前',
  },
]

function BellIcon({ color = '#667085' }: { color?: string }) {
  return <Bell color={color} size={20} strokeWidth={1.75} />
}

/**
 * Notification panel built on Tamagui `Popover` (`Popover.Trigger` /
 * `Popover.Content`) instead of an RN `Modal` + absolutely-positioned overlay.
 */
export function NotificationDropdown() {
  const [open, setOpen] = useState(false)
  const [notifying, setNotifying] = useState(true)
  const { width } = useWindowDimensions()
  const panelW = Math.min(360, width - 24)

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next)
        if (next) setNotifying(false)
      }}
      placement="bottom-end"
      allowFlip
    >
      <Popover.Trigger asChild>
        <XStack
          width={44}
          height={44}
          rounded={999}
          borderWidth={1}
          borderColor="$borderColor"
          bg="$backgroundStrong"
          items="center"
          justify="center"
          position="relative"
          cursor="pointer"
          pressStyle={{ opacity: 0.7 }}
          focusStyle={{ outlineWidth: 0 }}
          aria-label="通知"
        >
          <BellIcon />
          {notifying ? (
            <YStack
              position="absolute"
              t={8}
              r={10}
              width={8}
              height={8}
              rounded={999}
              bg="#fdb022"
            />
          ) : null}
        </XStack>
      </Popover.Trigger>

      <Popover.Content
        width={panelW}
        maxH={480}
        p={12}
        rounded={16}
        borderWidth={1}
        borderColor="$borderColor"
        bg="$backgroundStrong"
        elevation={12}
        z={100000}
        enterStyle={{ opacity: 0, y: -8 }}
        exitStyle={{ opacity: 0, y: -8 }}
      >
        <YStack width="100%" gap="$3">
          <XStack
            items="center"
            justify="space-between"
            pb="$2"
            borderBottomWidth={1}
            borderColor="$borderColor"
          >
            <Text fontSize={18} fontWeight="600" color="$color">
              通知
            </Text>
            <XStack
              cursor="pointer"
              px={4}
              rounded={4}
              hoverStyle={{ bg: '$backgroundHover' }}
              aria-label="关闭"
              onPress={() => setOpen(false)}
            >
              <X size={18} color={gray[500]} strokeWidth={1.75} />
            </XStack>
          </XStack>
          <ScrollView maxH={380} showsVerticalScrollIndicator={false}>
            <YStack gap="$1">
              {NOTES.map((n) => (
                <YStack
                  key={n.name}
                  p="$3"
                  rounded={12}
                  gap={6}
                  cursor="pointer"
                  hoverStyle={{ bg: '$backgroundHover' }}
                  onPress={() => setOpen(false)}
                >
                  <Text fontSize={14} color="$gray10">
                    <Text fontWeight="600" color="$color">
                      {n.name}{' '}
                    </Text>
                    {n.action}
                  </Text>
                  <Text fontSize={12} color="$gray10">
                    {n.meta}
                  </Text>
                </YStack>
              ))}
            </YStack>
          </ScrollView>
        </YStack>
      </Popover.Content>
    </Popover>
  )
}
