# Changelog

## [Unreleased]

### Added
- aofeine real login with OAM / charging platform switch, token persistence, and route guard.
- API client (`lib/api`) matching aofeine's envelope and raw `Authorization` token semantics.
- Local web API proxy (`scripts/dev-proxy.cjs`) for the backend's CORS preflight behaviour.
- OAM 电站清洗分析 page: region/station tree, daily trend, string pollution, AI report.
- OAM 电站管理: station list/detail, search, pagination, SN sync, delete.
- OAM 设备列表: device-type tabs, filters, pagination, state tags, delete.
- OAM 告警管理: alarm classification and classification-mapping tables.
- OAM 统计分析: emission-reduction statistics with granularity/date/area filters.
- OAM 系统管理: dictionary keys and values (tree-flattened list + value drill-down).
- OAM 系统管理: login log with account/name/login-type filters and pagination.
- OAM 系统管理: role list with search, state, pagination, and delete.
- OAM 系统管理: settlement organization list with tax IDs and bank accounts.
- OAM 电站管理: create/edit form with category options, enum chips, and save.
- Charging module start: platform-aware sidebar and 营账 station list with search/pagination.
- Charging devices: reuses the device list against the public backend (1,040+ inverters).
- Charging billing: bill list with status/month filters and pagination.
- Charging energy: energy-confirmation list with check status, generation/consumption, and alarms.
- Charging billing detail: bill metadata plus peak/flat/valley charge breakdown.
- Charging energy detail: summary metrics and per-meter tip/peak/flat/valley readings.
- Charging grid connection: buyer/seller, company codes, meter numbers, and tax rate.
- Charging system: role, settlement organization, and login-log lists via shared gated pages.
- Charging action log: 120k+ records with module/operator/status filters.
- OAM device detail: basic device info and dynamic parameter values, linked from the device list.
- OAM string info: device list with expandable per-inverter string details.
- OAM realtime monitoring: province/city/station tree, device groups, gauge energy and inverter live metrics.
- OAM device monitoring: station/device picker with gauge/inverter live metrics (other device types show a pending note).
- OAM domestic home: station/capacity/inverter KPIs, top provinces, recent stations, quick links.
- OAM generation curve: station picker and per-day generation chart from the real curve API.
- OAM account management: real role tabs (13 roles), account list/filters, reset password, delete.
- OAM station analysis: per-station generation table and inverter power chart.
- OAM string analysis: per-station string analysis with filters/pagination.
- OAM string health dispatch: batches, health-level filters, summaries, selection and draft dispatch.
- OAM objectives report: manager/station/year filters, annual/monthly views, KPIs, CSV export.
- OAM work-order timeline: station/date filters and date-grouped timeline cards.
- OAM station list now uses the operations dashboard (province/city/station tree + station KPI panel), replacing the charging-style CRUD list in the menu.
- OAM work orders: alarm/inspection/string-maintenance tabs with filters and pagination.
- OAM power generation statistics and objectives target panel.
- OAM area analysis, inverter analysis, unusual-string analysis, and maintenance records pages.
- OAM edit flows: device create/edit, string detail/edit, account create/edit, role create/edit (role detail is 404 upstream).
- OAM work-order detail pages: generic detail, alarm detail, one-click dispatch, inspection view/edit/audit.
- OAM work-order create/edit form, Huawei cloud station/device pages, and charging aging statistics.
- UI cleanup: removed duplicate page titles and all "数据来自 …" subtitles across pages.
- OAM 国内首页 rebuilt to match the source dashboard: metric cards, province board with drill-down, manager funnel cards, using the source dataset and assets.
- OAM 国内首页 now reads the live dashboard APIs (`/statistics`, `/progress`, `/progress/operationManager`, `/progress/site`) with a 30-minute auto refresh, so 当年/当月发电量 track the original site instead of a frozen snapshot.
- Navigation rebuilt from the OAM platform menu; unported pages open a shared migration placeholder.
- Sign-in prefills optional dev credentials from gitignored `EXPO_PUBLIC_*` variables only.

### Fixed
- Password inputs on web rendered as plain text because Tamagui ignores `secureTextEntry`; `AppInput` now sets `type="password"` so the 显示/隐藏 toggle works.
- 运维经理看板 funnel: each layer's percentage was drawn on the layer's bottom edge (`centerY + 11`); it now uses the original chart's baseline (`centerY + 3`) and cone geometry, so the values sit in the vertical center of every layer.

## [1.0.0] — 2026-10-31

### Changed
- Rebranded the app from the Verdant template to **Dianrui**: Expo config (`name`, `slug`, `scheme`), sidebar/auth branding, 404 footer, landing copy, and theme preset key.
- Renamed the default brand preset to `dianrui`; stored `verdant` config values migrate automatically.
- Aligned the project version to `1.0.0` across `package.json`, `app.config.js`, changelog, and generated stats.
- Removed the redundant `app.json`; `app.config.js` is now the single source of truth.
- Removed template-publishing metadata and scripts; the app is private.
- Renamed `npm run stats:template` to `npm run stats`.

### Added
- GitHub Actions CI for typecheck, audits, and static web export.
- GitHub Pages deployment workflow with a base URL derived from `GITHUB_REPOSITORY`.

## [0.2.5] — 2026-09-11

### Fixed
- Basic / documents / recent-orders tables empty on desktop web: nested vertical `ScrollView` (`horizontal={compact}`) collapsed to 0 height — only use horizontal scroll when compact
- Dashboard demographic / traffic pie overflow: contain map + legend rows, scale pie to card width, home footer `pb={24}`

### Added
- `npm run audit:ui` (+ `npm run audit`) gates: demo row data, Dropzone/Calendar/Landing markers, ban on `horizontal={compact}`, `template-stats.json` presence
- `npm run stats:template` writes measured pack size + file/route counts to `docs/template-stats.json`
- Dashboard `TemplateStatsCard` tile (real metrics, light/dark Tamagui card)
- CI + publish workflows run stats refresh + full audit

## [0.2.4] — 2026-09-11

### Fixed
- Text overflow in KPI, metrics, profile fields, alerts, badges, and chat composer
- Tables fill card width on desktop (`BasicTableOne`, `DocumentsTable`); compact horizontal scroll
- Charts size to card width (`useContainerWidth`) instead of viewport
- Monthly Target radial scales to container; image/video grids no longer overflow with % + gap

### Changed
- Landing page redesigned as a richer multi-section marketing layout (hero, features, steps, showcase, FAQ, CTA)

### Added
- Docs note on layout/overflow conventions

## [0.2.3] — 2026-09-10

### Fixed
- Modal / dropdown overlays on web (backdrop dismiss without nested Pressable)
- Landing hero web gradient typing (`backgroundImage` cast for RN ViewStyle)

### Added
- Landing page (`/landing`) and Cards gallery (`/cards`) with ChatTile
- Dashboard traffic pie chart (`TrafficPieCard` + `SimplePieChart`)
- Smoke probe coverage for new routes/components

## [0.2.2] — 2026-09-10

### Changed
- README / docs links use absolute GitHub URLs (fixes broken links on npm & GitHub Packages pages)
- Expanded `docs/components.md` (install, portals, routes, widgets)

## [0.2.1] — 2026-09-10

### Changed
- README rewritten as an open-source project page (install via `create-expo-app`)
- Package prepared for public npm as an Expo template

### Added
- `npm run smoke:template` (pack → scaffold → typecheck + UI inventory)
- Dual publish: npmjs + GitHub Packages (`@rahulsukla/verdant-tamagui-admin-template`)

## [0.2.0] — 2026-09-10

### Changed
- Rebrand UI to **Verdant** (generic admin template); TailAdmin mentioned only as inspiration
- GitHub repo renamed to `verdant-tamagui-admin-template`
- Default brand preset → verdant green (tweakcn Light Green–inspired mood)
- Profile demo data → John Doe with generated dummy avatars/products
- Remove sidebar “Purchase Plan” promo widget
- Fix user dropdown alignment; tighten Demographic + Recent Orders tiles
- Fix modal/dropdown fonts (re-mount Tamagui theme inside RN Modal portals)
- README rewritten (no phase checklist); component docs in `docs/components.md`

### Added
- KPI stat cards on the home dashboard
- Documents table page (`/documents`)
- Progress bars UI page (`/progress`)
- NOTICE notes for tweakcn Apache-2.0 inspiration
- `npm run audit:pages` (nav ↔ routes + UI brand check) wired into CI
- Generated dummy demo images (no TailAdmin stock photos)

## [0.1.0] — 2026-09-10

First public release (Expo + Tamagui admin template with Pages demo/CI).
