import { Asset } from 'expo-asset'

/**
 * `require('...png')` returns a numeric asset id in Metro. On web
 * `react-native`'s `Image.resolveAssetSource` does not exist, so resolving it
 * that way throws `RNImage.resolveAssetSource is not a function`. `expo-asset`
 * works on both web and native and yields the same URL the bundler serves.
 */
export type AssetLike =
  | null
  | number
  | string
  | undefined
  | { default?: unknown; uri?: string }

function fromModule(moduleId: number): string | undefined {
  try {
    const asset = Asset.fromModule(moduleId)
    return asset.uri || asset.localUri || undefined
  } catch {
    return undefined
  }
}

/** Resolve a `require()` asset (or plain URL) to a URI usable by `<Image src>`. */
export function assetUri(source: AssetLike): string | undefined {
  if (source === null || source === undefined || source === '') return undefined
  if (typeof source === 'string') return source
  if (typeof source === 'number') return fromModule(source)

  const value = source as { default?: unknown; uri?: string }
  if (typeof value.uri === 'string' && value.uri) return value.uri
  if (typeof value.default === 'number') return fromModule(value.default)
  if (typeof value.default === 'string') return value.default || undefined
  return undefined
}
