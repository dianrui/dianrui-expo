/**
 * 响应式与触控尺寸的统一令牌。
 *
 * 改造前全站散落着 360 / 520 / 600 / 620 / 640 / 768 / 820 / 900 / 1024 /
 * 1100 / 1200 / 1280 / 1300 / 1400 / 1536 等 20 多种阈值，同一台手机在不同
 * 页面会落到不同档位。这里收敛成三档，所有新代码只认这三档。
 */

/** 手机：宽度 < 768 */
export const PHONE_MAX_WIDTH = 768
/** 平板：768 ≤ 宽度 < 1024 */
export const TABLET_MAX_WIDTH = 1024

/** 手机端最小可点区域（iOS HIG 44 / Material 48，这里取 44） */
export const TOUCH_MIN = 44

/** 手机端输入框 / 选择器 / 日期控件的统一高度 */
export const PHONE_CONTROL_HEIGHT = 44

/**
 * 手机端按钮的视觉高度。
 *
 * 按钮比输入框矮一档（38 vs 44）：44 的按钮在列表工具栏里显得笨重，
 * 视觉收到 38 再用 hitSlop 把可点区域补到 46，既轻一点也不会难点。
 */
export const PHONE_BUTTON_HEIGHT = 38

/** 手机端正文、辅助文案字号 */
export const PHONE_BODY_FONT = 15
export const PHONE_LABEL_FONT = 13

/** 手机端页面左右留白 */
export const PHONE_PAGE_PADDING = 16

/** 底部导航高度（不含系统安全区） */
export const TAB_BAR_HEIGHT = 58

/** 触控区不足 44 时补的命中扩展 */
export const TOUCH_HIT_SLOP = { top: 8, bottom: 8, left: 8, right: 8 } as const

/** 把任意高度抬到手机端最小触控高度 */
export function touchHeight(height: number, isPhone: boolean) {
  return isPhone ? Math.max(height, PHONE_CONTROL_HEIGHT) : height
}
