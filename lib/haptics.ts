import * as Haptics from 'expo-haptics'
import { Platform } from 'react-native'

/**
 * 触感反馈的轻封装。
 *
 * - Web / 不支持的设备直接跳过，不抛错；
 * - 只在「主操作 / 危险操作 / 切换 tab」这类关键时刻调用，避免每个按钮都震。
 */

function run(action: () => Promise<void>) {
  if (Platform.OS === 'web') return
  void action().catch(() => undefined)
}

/** 轻触：主按钮、tab 切换 */
export function tapFeedback() {
  run(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light))
}

/** 成功：保存、提交完成 */
export function successFeedback() {
  run(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success))
}

/** 警告：删除确认、校验失败 */
export function warningFeedback() {
  run(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning))
}
