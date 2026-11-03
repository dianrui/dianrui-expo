import { Camera, FileText, Images } from 'lucide-react-native'
import { Platform } from 'react-native'
import { Text, XStack, YStack } from 'tamagui'

import { AppModal } from '@/components/kit/Modal'
import { gray } from '@/theme/colors'
import { TOUCH_MIN } from '@/theme/layout'

export type ImageSource = 'camera' | 'file' | 'library'

export type ImageSourceSheetProps = {
  open: boolean
  onClose: () => void
  onSelect: (source: ImageSource) => void
  title?: string
}

function SourceRow({
  icon,
  hint,
  label,
  onPress,
}: {
  icon: React.ReactNode
  hint: string
  label: string
  onPress: () => void
}) {
  return (
    <XStack
      width="100%"
      minH={TOUCH_MIN + 12}
      px={12}
      py={10}
      gap={12}
      items="center"
      rounded={10}
      borderWidth={1}
      borderColor="$borderColor"
      bg="$background"
      cursor="pointer"
      pressStyle={{ opacity: 0.7 }}
      hoverStyle={{ bg: '$backgroundHover' }}
      onPress={onPress}
      aria-label={label}
    >
      <YStack width={36} height={36} rounded={10} bg="$gray3" items="center" justify="center">
        {icon}
      </YStack>
      <YStack flex={1} minW={0} gap={2}>
        <Text fontSize={15} fontWeight="600" color="$color">
          {label}
        </Text>
        <Text fontSize={12} color="$gray10" numberOfLines={1}>
          {hint}
        </Text>
      </YStack>
    </XStack>
  )
}

/**
 * 图片来源选择：拍照 / 相册 / 文件。
 *
 * 现场运维大多直接拍设备铭牌和组串图纸，原来只能走文件选择器，
 * 手机上要先进文件管理器再找相册，多两步。
 */
export function ImageSourceSheet({ open, onClose, onSelect, title = '上传图片' }: ImageSourceSheetProps) {
  return (
    <AppModal open={open} onClose={onClose} title={title} width={400}>
      <YStack width="100%" gap={10}>
        {Platform.OS === 'web' ? null : (
          <SourceRow
            icon={<Camera color={gray[600]} size={18} strokeWidth={1.75} />}
            label="拍照"
            hint="现场拍摄铭牌 / 图纸，自动压缩后上传"
            onPress={() => onSelect('camera')}
          />
        )}
        <SourceRow
          icon={<Images color={gray[600]} size={18} strokeWidth={1.75} />}
          label="从相册选择"
          hint="选择手机里已有的图片"
          onPress={() => onSelect('library')}
        />
        <SourceRow
          icon={<FileText color={gray[600]} size={18} strokeWidth={1.75} />}
          label="选择文件"
          hint="JPG / PNG，单张不超过 10 兆"
          onPress={() => onSelect('file')}
        />
      </YStack>
    </AppModal>
  )
}
