import { useState, type ReactNode } from 'react'
import { useWindowDimensions } from 'react-native'
import { Dialog, ScrollView, Text, XStack, YStack } from 'tamagui'

import { AppButton } from '@/components/ui/Button'

export function useModal(initial = false) {
  const [isOpen, setIsOpen] = useState(initial)
  return {
    isOpen,
    openModal: () => setIsOpen(true),
    closeModal: () => setIsOpen(false),
  }
}

/**
 * Profile settings dialog built on Tamagui `Dialog` (`Dialog.Portal` /
 * `Dialog.Overlay` / `Dialog.Content` / `Dialog.Title`). Replaces the old
 * RN `Modal` + `Pressable` overlay + `StyleSheet` panel.
 */
export function AppModal({
  isOpen,
  onClose,
  title,
  subtitle,
  children,
  onSave,
  saveLabel = 'Save Changes',
}: {
  isOpen: boolean
  onClose: () => void
  title: string
  subtitle?: string
  children: ReactNode
  onSave?: () => void
  saveLabel?: string
}) {
  const { height } = useWindowDimensions()
  const maxBodyHeight = Math.max(240, Math.round(height * 0.55))

  return (
    <Dialog
      modal
      open={isOpen}
      onOpenChange={(next) => {
        if (!next) onClose()
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay bg="rgba(0,0,0,.45)" onPress={onClose} />
        <Dialog.Content
          width="100%"
          maxW={700}
          maxH="90%"
          bg="$backgroundStrong"
          borderWidth={1}
          borderColor="$borderColor"
          rounded={24}
          p={24}
          gap={16}
          overflow="hidden"
        >
          <YStack gap="$2">
            <Dialog.Title fontSize={22} fontWeight="600" color="$color">
              {title}
            </Dialog.Title>
            {subtitle ? (
              <Dialog.Description fontSize={14} color="$gray10">
                {subtitle}
              </Dialog.Description>
            ) : null}
          </YStack>

          <ScrollView maxH={maxBodyHeight} showsVerticalScrollIndicator={false}>
            <YStack gap="$4" pb={8}>
              {children}
            </YStack>
          </ScrollView>

          <XStack gap="$3" justify="flex-end" flexWrap="wrap" pt="$3">
            <AppButton variant="outline" size="sm" onPress={onClose}>
              Close
            </AppButton>
            <AppButton
              variant="primary"
              size="sm"
              onPress={() => {
                onSave?.()
                onClose()
              }}
            >
              {saveLabel}
            </AppButton>
          </XStack>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog>
  )
}

export function EditPillButton({ onPress }: { onPress: () => void }) {
  return (
    <XStack
      items="center"
      justify="center"
      gap="$2"
      px={16}
      py={12}
      rounded={999}
      borderWidth={1}
      borderColor="$borderColor"
      bg="$backgroundStrong"
      cursor="pointer"
      hoverStyle={{ bg: '$backgroundHover' }}
      pressStyle={{ opacity: 0.85 }}
      onPress={onPress}
    >
      <Text fontSize={14} fontWeight="500" color="$gray11">
        ✎ Edit
      </Text>
    </XStack>
  )
}

export function ProfileField({ label, value }: { label: string; value: string }) {
  return (
    <YStack gap={6} flex={1} minW={0}>
      <Text fontSize={12} color="$gray10" numberOfLines={1}>
        {label}
      </Text>
      <Text fontSize={14} fontWeight="500" color="$color" numberOfLines={2}>
        {value}
      </Text>
    </YStack>
  )
}
