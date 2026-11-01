#!/usr/bin/env node
/**
 * UI / UX content audit for Dianrui.
 *
 * Guards the things that broke before:
 * - `/` must stay a platform-aware redirect (no template ecommerce dashboard)
 * - `docs/template-stats.json` must exist and look real
 * - legacy demo pages must stay deleted (they were English-only leftovers)
 * - every user-visible string must be Chinese; industrial units / field
 *   abbreviations (kWh、MWp、SN、ESN、ID、IP…) are whitelisted
 *
 * Usage: node scripts/audit-ui.cjs
 * Exit 1 on failure.
 */
const fs = require('fs')
const path = require('path')

const root = path.join(__dirname, '..')
const failures = []

function read(rel) {
  const p = path.join(root, rel)
  if (!fs.existsSync(p)) {
    failures.push(`missing file: ${rel}`)
    return null
  }
  return fs.readFileSync(p, 'utf8')
}

function assert(cond, msg) {
  if (!cond) failures.push(msg)
}

// --- Home route ------------------------------------------------------------
const home = read('app/(dashboard)/index.tsx')
if (home) {
  assert(
    home.includes('Redirect') && home.includes('/oam/home'),
    'Home should redirect to the platform landing page'
  )
  assert(
    !home.includes('KpiStatCards') && !home.includes('TemplateStatsCard'),
    'Home should no longer compose the template ecommerce dashboard'
  )
}

// --- Demo pages must stay removed -----------------------------------------
const removedDemoPages = [
  'alerts',
  'avatars',
  'badge',
  'bar-chart',
  'basic-tables',
  'blank',
  'buttons',
  'calendar',
  'cards',
  'documents',
  'error-404',
  'form-elements',
  'images',
  'landing',
  'line-chart',
  'progress',
  'videos',
]
for (const page of removedDemoPages) {
  const rel = `app/(dashboard)/${page}.tsx`
  if (fs.existsSync(path.join(root, rel))) {
    failures.push(`${rel}: English-only template demo page must stay removed`)
  }
}

// --- Stats artifact must exist and look real ------------------------------
const statsRel = 'docs/template-stats.json'
const statsSrc = read(statsRel)
if (statsSrc) {
  try {
    const stats = JSON.parse(statsSrc)
    assert(typeof stats.version === 'string', 'template-stats.json missing version')
    assert(
      typeof stats.packedBytes === 'number' && stats.packedBytes > 0,
      'template-stats.json packedBytes invalid'
    )
    assert(
      typeof stats.componentTsxCount === 'number' && stats.componentTsxCount > 0,
      'template-stats.json componentTsxCount invalid'
    )
    assert(
      typeof stats.dashboardRouteCount === 'number' && stats.dashboardRouteCount > 0,
      'template-stats.json dashboardRouteCount invalid'
    )
  } catch (e) {
    failures.push(`template-stats.json parse error: ${e.message}`)
  }
}

// --- Tables must not use the collapsing nested ScrollView -----------------
const tableDirs = ['components/tables', 'components/ecommerce']
for (const dir of tableDirs) {
  const abs = path.join(root, dir)
  if (!fs.existsSync(abs)) continue
  for (const name of fs.readdirSync(abs)) {
    if (!name.endsWith('.tsx')) continue
    const rel = path.join(dir, name)
    const src = read(rel)
    if (!src) continue
    if (/horizontal=\{compact\}/.test(src)) {
      failures.push(`${rel}: horizontal={compact} causes empty tables on desktop web`)
    }
  }
}

// --- UI copy must be Chinese ---------------------------------------------
/**
 * Units and field abbreviations that are industry standard in this domain and
 * therefore stay in Latin script (see the project convention in AGENTS.md).
 */
const ALLOWED_WORDS = new Set([
  'kwh',
  'mwh',
  'gwh',
  'twh',
  'kwp',
  'mwp',
  'gwp',
  'twp',
  'kw',
  'mw',
  'gw',
  'kv',
  'kva',
  'sn',
  'esn',
  'id',
  'ip',
  'api',
  'url',
  'uuid',
  'pdf',
  'jpg',
  'jpeg',
  'png',
  'gif',
  'svg',
  'csv',
  'xlsx',
  'http',
  'https',
  'gps',
  'soc',
  'ai',
])

/** Props whose value is rendered to the user. */
const TEXT_PROPS =
  'label|title|desc|description|subtitle|hint|message|header|emptyText|caption|placeholder|subLabel|unit|extra'

/** Lines that are clearly code even when they sit between JSX tags. */
const CODE_LINE =
  /^(return|const|let|var|if|else|await|type|function|export|import|case|break|continue|default|new|typeof|void|delete|throw|switch|while|for|do|try|catch|finally|async)\b/
/** Punctuation only ever seen in expressions, not in rendered copy. */
const EXPRESSION_CHARS = /[?&()[\]{};=|:`]/

const textCandidates = []

function pushCandidate(rel, line, text) {
  const words = text.match(/[A-Za-z]{2,}/g)
  if (!words) return
  const bad = words.filter((w) => !ALLOWED_WORDS.has(w.toLowerCase()))
  if (bad.length) textCandidates.push(`${rel}:${line}: ${text.trim()} → ${bad.join(', ')}`)
}

function looksLikeCopy(text) {
  const t = text.trim()
  if (!t || CODE_LINE.test(t)) return false
  if (EXPRESSION_CHARS.test(t)) return false
  if (/[<>]/.test(t) || t.startsWith('/')) return false
  if (/[,]$/.test(t)) return false
  return /[A-Za-z]{2,}/.test(t)
}

function scanFile(rel) {
  const src = fs.readFileSync(path.join(root, rel), 'utf8')
  const lines = src.split(/\r?\n/)
  lines.forEach((line, i) => {
    const trimmed = line.trim()
    if (!trimmed) return
    if (/^(\/\/|\*|\/\*|import\b|export\b)/.test(trimmed)) return

    // inline JSX text: <Text>中文</Text>
    for (const m of trimmed.matchAll(/>([^<>{}]+)</g)) {
      const text = m[1]
      if (looksLikeCopy(text)) pushCandidate(rel, i + 1, text)
    }

    // user-visible props: label="…" / placeholder="…" / title="…" …
    const propRe = new RegExp(`(?:${TEXT_PROPS})\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, 'g')
    for (const m of trimmed.matchAll(propRe)) {
      const text = m[1] ?? m[2] ?? ''
      if (looksLikeCopy(text)) pushCandidate(rel, i + 1, text)
    }

    // JSX text on its own line: <Text>…</Text> split across lines
    const prev = (lines[i - 1] ?? '').trim()
    const next = (lines[i + 1] ?? '').trim()
    if (prev.endsWith('>') && next.startsWith('<') && looksLikeCopy(trimmed)) {
      pushCandidate(rel, i + 1, trimmed)
    }
  })
}

const scanRoots = ['app', 'components', 'layout']
const skippedDirs = /node_modules|\.expo|dist|\.tmp/
function walk(dir) {
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    if (skippedDirs.test(ent.name)) continue
    const abs = path.join(dir, ent.name)
    if (ent.isDirectory()) walk(abs)
    else if (ent.name.endsWith('.tsx')) scanFile(path.relative(root, abs))
  }
}
for (const dir of scanRoots) {
  const abs = path.join(root, dir)
  if (fs.existsSync(abs)) walk(abs)
}

if (textCandidates.length) {
  failures.push(
    `${textCandidates.length} English UI string(s) found:`,
    ...textCandidates.map((c) => `  · ${c}`)
  )
}

console.log('Dianrui UI audit')
console.log('================')
if (failures.length) {
  console.log(`Failed (${failures.length}):`)
  for (const f of failures) console.log(`  ✗ ${f}`)
  process.exit(1)
}
console.log('✓ Home redirects to the platform landing page')
console.log('✓ Legacy demo pages stay removed')
console.log('✓ template-stats.json present')
console.log('✓ UI copy is Chinese-only (units/abbreviations whitelisted)')
console.log('\nAudit passed.')
