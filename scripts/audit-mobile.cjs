#!/usr/bin/env node
/**
 * 手机端回归守卫（audit:mobile）。
 *
 * 这里不追求“检查所有移动端问题”，只把这次改造建立的、容易被人改回去的
 * 不变量固化成 CI 断言：
 * - 根布局必须有安全区与断点 Provider
 * - 外壳必须保留下拉刷新、iOS 键盘 inset、底部导航
 * - 手机弹层必须走 AppSheet（居中 Dialog / 右侧抽屉在手机上体验差）
 * - 表格必须保留手机列优先级、筛选必须可折叠
 * - 页面级容器不允许写死 ≥400px 的宽度（窄屏横向溢出）
 * - +html 必须开 viewport-fit=cover，否则安全区读数为 0
 *
 * Usage: node scripts/audit-mobile.cjs
 * Exit 1 on failure.
 */
const fs = require('fs')
const path = require('path')

const root = path.join(__dirname, '..')
const failures = []
const notes = []

function read(rel) {
  const p = path.join(root, rel)
  if (!fs.existsSync(p)) {
    failures.push(`缺少文件：${rel}`)
    return ''
  }
  return fs.readFileSync(p, 'utf8')
}

function expect(rel, pattern, message) {
  const src = read(rel)
  if (!pattern.test(src)) failures.push(`${rel}：${message}`)
}

/* -------------------------------------------------------------------------- */
/* 1. 基础设施                                                                */
/* -------------------------------------------------------------------------- */

expect('app/_layout.tsx', /SafeAreaProvider/, '根布局缺少 SafeAreaProvider（安全区为 0）')
expect('app/_layout.tsx', /BreakpointsProvider/, '根布局缺少 BreakpointsProvider')
expect('context/BreakpointsContext.tsx', /export function useBreakpoints/, '断点 Hook 未导出')
expect('theme/layout.ts', /PHONE_CONTROL_HEIGHT/, '缺少手机端触控尺寸令牌')

/* -------------------------------------------------------------------------- */
/* 2. 外壳                                                                    */
/* -------------------------------------------------------------------------- */

expect('layout/AppLayout.tsx', /RefreshControl/, '外壳缺少下拉刷新')
expect('layout/AppLayout.tsx', /automaticallyAdjustKeyboardInsets/, '外壳缺少 iOS 键盘 inset')
expect('layout/AppLayout.tsx', /MobileTabBar/, '外壳未渲染底部导航')
expect('layout/AppLayout.tsx', /useSafeAreaInsets/, '外壳缺少安全区读数')
expect('layout/AppSidebar.tsx', /BackHandler/, '抽屉缺少安卓返回键处理')
expect('layout/AppSidebar.tsx', /Animated\.timing/, '抽屉缺少滑入动画')

/* -------------------------------------------------------------------------- */
/* 3. 组件形态                                                                */
/* -------------------------------------------------------------------------- */

expect('components/kit/Modal.tsx', /AppSheet/, 'AppModal 未在手机上切换底部弹层')
expect('components/kit/Drawer.tsx', /AppSheet/, 'AppDrawer 未在手机上切换底部弹层')
expect('components/DataTable.tsx', /MobileColumnRole/, '表格缺少手机列优先级')
expect('components/DataTable.tsx', /ListCardSkeleton/, '表格加载态缺少手机骨架屏')
expect('components/kit/TableShell.tsx', /展开更多筛选/, '筛选缺少折叠能力')
expect('components/kit/TableShell.tsx', /收起筛选/, '筛选缺少收起能力')
expect('components/form/Input.tsx', /Platform\.OS === 'web' && isPhone \? 16/, '输入框未防 iOS 聚焦缩放')
expect('app/+html.tsx', /viewport-fit=cover/, 'viewport 缺少 viewport-fit=cover')

/* -------------------------------------------------------------------------- */
/* 4. 固定宽度扫描（页面级容器写死 >=400 会横向溢出）                          */
/* -------------------------------------------------------------------------- */

const scanRoots = ['app', 'components', 'layout']
const skip = /node_modules|\.expo|dist|\.tmp|\.verify/
const widthHits = []

function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (skip.test(entry.name)) continue
    const abs = path.join(dir, entry.name)
    if (entry.isDirectory()) walk(abs)
    else if (/\.tsx$/.test(entry.name)) inspect(path.relative(root, abs))
  }
}

function inspect(rel) {
  const lines = fs.readFileSync(path.join(root, rel), 'utf8').split(/\r?\n/)
  lines.forEach((line, index) => {
    // 只盯「页面级普通容器」写死大宽度：<YStack|<XStack|<PageShell … width={420}
    const match = /<(YStack|XStack|CardBox)\b[^>]*\bwidth=\{(\d{3,4})\}/.exec(line)
    if (!match) return
    const value = Number(match[2])
    if (value >= 400) {
      widthHits.push(`${rel}:${index + 1}: ${match[1]} width={${value}}`)
    }
  })
}

for (const dir of scanRoots) {
  const abs = path.join(root, dir)
  if (fs.existsSync(abs)) walk(abs)
}

if (widthHits.length) {
  failures.push(
    `页面级容器写死大宽度（窄屏会横向溢出，请改用百分比 / minW + flexWrap）：\n${widthHits
      .map((hit) => `  · ${hit}`)
      .join('\n')}`
  )
}

/* -------------------------------------------------------------------------- */
/* 5. 断点收敛：useWindowDimensions 的用量必须逐次下降                        */
/* -------------------------------------------------------------------------- */

const WINDOW_DIMENSION_BUDGET = 120
let windowDimensionUses = 0
function countWidthHooks(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (skip.test(entry.name)) continue
    const abs = path.join(dir, entry.name)
    if (entry.isDirectory()) countWidthHooks(abs)
    else if (/\.(tsx|ts)$/.test(entry.name)) {
      const src = fs.readFileSync(abs, 'utf8')
      windowDimensionUses += (src.match(/useWindowDimensions\(/g) || []).length
    }
  }
}
for (const dir of ['app', 'components', 'layout', 'context']) {
  const abs = path.join(root, dir)
  if (fs.existsSync(abs)) countWidthHooks(abs)
}
if (windowDimensionUses > WINDOW_DIMENSION_BUDGET) {
  failures.push(
    `useWindowDimensions 用量 ${windowDimensionUses} 处，超过预算 ${WINDOW_DIMENSION_BUDGET} 处；` +
      '新代码请用 context/BreakpointsContext 的 useBreakpoints()'
  )
} else {
  notes.push(`useWindowDimensions 用量 ${windowDimensionUses} 处（预算 ${WINDOW_DIMENSION_BUDGET}）`)
}

console.log('Dianrui mobile audit')
console.log('====================')

if (failures.length) {
  console.log(`失败（${failures.length}）：`)
  for (const failure of failures) console.log(`  ✗ ${failure}`)
  process.exit(1)
}

console.log('✓ 安全区 / 断点 Provider 已接入根布局')
console.log('✓ 外壳保留下拉刷新、键盘 inset、底部导航')
console.log('✓ 弹层在手机上走 AppSheet')
console.log('✓ 表格有手机列优先级，筛选可折叠')
console.log('✓ 输入框在手机 Web 上为 16px（不触发 iOS 缩放）')
console.log('✓ 无页面级写死宽度（≥400px）')
for (const note of notes) console.log(`· ${note}`)
console.log('\nAudit passed.')
