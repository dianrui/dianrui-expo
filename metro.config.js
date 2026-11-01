// @ts-check
const { getDefaultConfig } = require('expo/metro-config')
const { withTamagui } = require('@tamagui/metro-plugin')

/**
 * Directories that only ever hold throwaway output (exported web bundles,
 * verification screenshots/scripts, an Android build folder). Metro watches and
 * crawls the whole project root, and every one of those files costs a handle:
 * with ~20k extra files from `.tmp-verify*` / `.verify` / `dist` the dev server
 * ran out of file descriptors (`EMFILE: too many open files`) and every rebuild
 * degraded to minutes. None of them are imported by the app, so keep them out of
 * the file map entirely.
 *
 * `dist` / `build-android` must be anchored to the project root — plain
 * `/dist/` also matches `node_modules/<pkg>/dist/`, which breaks resolution.
 */
const escapeRe = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const PROJECT_ROOT = escapeRe(__dirname).replace(/\\\\/g, '[\\\\/]')

const TRANSIENT_DIRS = [
  /[\\/]\.tmp-verify[^\\/]*[\\/]/,
  /[\\/]\.verify[\\/]/,
  new RegExp(`${PROJECT_ROOT}[\\\\/]dist[\\\\/]`),
  new RegExp(`${PROJECT_ROOT}[\\\\/]build-android[\\\\/]`),
]

/** @type {import('expo/metro-config').MetroConfig} */
const config = getDefaultConfig(__dirname)

// `blockList` also feeds Metro's file-map crawler, so those trees are neither
// watched nor hashed. Merge with whatever Expo already blocks.
const existing = config.resolver.blockList
config.resolver.blockList = existing
  ? /** @type {RegExp[]} */ ([]).concat(existing, TRANSIENT_DIRS)
  : TRANSIENT_DIRS

module.exports = withTamagui(config, {
  components: ['tamagui'],
  config: './tamagui.config.ts',
  outputCSS: './tamagui.generated.css',
})
