import * as ImagePicker from 'expo-image-picker'
import { Platform } from 'react-native'

export type PickedImage = {
  /** 本地文件地址，原生端直接给 FormData 用 */
  uri: string
  name: string
  mimeType: string
  size?: number
  /** Web 端才有 File 对象 */
  file?: File
}

function toPicked(asset: ImagePicker.ImagePickerAsset | undefined): PickedImage | null {
  if (!asset) return null
  const extension = (asset.mimeType ?? 'image/jpeg').includes('png') ? 'png' : 'jpg'
  return {
    uri: asset.uri,
    name: asset.fileName ?? `photo-${Date.now()}.${extension}`,
    mimeType: asset.mimeType ?? 'image/jpeg',
    size: asset.fileSize,
    file: asset.file,
  }
}

/** 拍照：现场拍设备铭牌 / 组串图纸（仅原生端，Web 不支持） */
export async function pickFromCamera(): Promise<PickedImage | null> {
  if (Platform.OS === 'web') return null

  const permission = await ImagePicker.requestCameraPermissionsAsync()
  if (!permission.granted) return null

  const result = await ImagePicker.launchCameraAsync({
    mediaTypes: ['images'],
    // 现场图不需要原图，压缩到 0.7 减少弱网上传时间
    quality: 0.7,
    allowsEditing: false,
    exif: false,
  })
  if (result.canceled) return null
  return toPicked(result.assets?.[0])
}

/** 相册选择 */
export async function pickFromLibrary(): Promise<PickedImage | null> {
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    quality: 0.8,
    allowsEditing: false,
    exif: false,
  })
  if (result.canceled) return null
  return toPicked(result.assets?.[0])
}
