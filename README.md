# 电睿营账平台 / 电睿运维平台（Dianrui）

Cross-platform admin console for **web, iOS, and Android**, built with [Expo](https://expo.dev) SDK 57, [Expo Router](https://docs.expo.dev/router/introduction/), and [Tamagui](https://tamagui.dev).

Two platforms share one client: signing in to 营账 shows 「电睿营账平台」, signing in to 运维 shows 「电睿运维平台」 (see `lib/brand.ts`).

## Migration status

This app is being migrated from the Vue 3 + Vben Admin project at `D:\projects\aofeine-yz` (OAM 运维 + 光伏营账) to Expo + Tamagui.

Delivered:

- Real aofeine login (OAM / charging platform switch), token persistence, route guard
- API client with the same envelope/token semantics as the Vue app
- Local web proxy for the backend's CORS preflight behaviour
- 23 business routes across OAM (station, device, cleaning analysis, alarms, emissions, system) and charging (stations, devices, bills, energy confirmations, grid connection, system)

Full route-by-route status and the backend blockers: [docs/migration-status.md](docs/migration-status.md). The leftover template demo pages have been removed and every in-app string is Chinese (enforced by the UI copy guard in `npm run audit:ui`).

## Stack

| Layer | Choice |
|---|---|
| Framework | Expo SDK 57, React Native 0.86, React 19.2 |
| Routing | Expo Router (file-based, typed routes) |
| UI | Tamagui 2.7 + custom light/dark theme |
| Charts | Lightweight SVG charts (`react-native-svg`) |
| Language | TypeScript (strict) |

## Requirements

- Node 22+
- npm 10+

## Getting started

```bash
npm install
npm run web
```

Open the printed URL. For native, run `npm run ios` or `npm run android`.

## Scripts

| Command | Description |
|---|---|
| `npm start` | Start Expo with a cleared cache |
| `npm run web` | Web dev server + local API proxy |
| `npm run web:expo` | Web dev server only (no proxy) |
| `npm run proxy` | Local API proxy only |
| `npm run ios` / `npm run android` | Start a native simulator/device |
| `npm run typecheck` | TypeScript check |
| `npm run audit:pages` | Nav links ↔ routes + brand guard |
| `npm run audit:ui` | Demo data, table scroll safety, stats artifact |
| `npm run audit:mobile` | 手机端回归守卫（安全区、44px 触控、弹层形态、列优先级、写死宽度） |
| `npm run audit` | All audits |
| `npm run stats` | Refresh `docs/template-stats.json` |
| `npm run export:web` | Static web export to `dist/` |
| `npm run serve:web` | Serve a static export |
| `node scripts/mobile-shot.cjs <url> <out.png> [宽] [高]` | 手机视口截图并打印横向溢出量 |

## Authentication and API

- Login uses `POST /auth-server/doLogin` and a raw `Authorization` token (no `Bearer` prefix, 24h lifetime), matching the aofeine backend.
- Switch between **光伏运维 (oam)** and **光伏营账 (charging)** on the sign-in screen.
- Web development goes through [scripts/dev-proxy.cjs](scripts/dev-proxy.cjs) because the backend answers CORS preflight with HTTP 500. `npm run web` starts it automatically on port 5320.
- Native builds call the platform backend directly; production web expects Nginx to proxy `/api` and `/auth-server`.
- Override the origin with `EXPO_PUBLIC_API_ORIGIN` (see [.env.example](.env.example)).

## Mobile

手机端不是「桌面等比缩小」：安全区、底部导航、卡片列表、折叠筛选、底部弹层、
下拉刷新、44px 触控、iOS 键盘与 16px 输入都按移动端重做过。

- 规范与组件行为：[docs/mobile.md](docs/mobile.md)
- 断点只有三档：手机 `<768` / 平板 `768–1023` / 桌面 `≥1024`，统一用
  `useBreakpoints()`（`context/BreakpointsContext.tsx`），不要再用 `useWindowDimensions`。
- 列表页在手机上走卡片：`DataTable` 的列可标 `mobile: 'primary' | 'secondary' | 'status' | 'hidden'`，
  未标注时自动取「名称/电站」当标题、「状态」当标签。
- 手机弹层统一走 `components/kit/AppSheet.tsx`（`AppModal` / `AppDrawer` / `ConfigPanel` 已内置切换）。
- 回归守卫：`npm run audit:mobile`（已挂进 `npm run audit` 与 CI）。

## Project structure

```text
app/                 Expo Router screens (dashboard, auth, 404, OAM analysis)
components/          UI kit, forms, tables, charts, ecommerce, profile
context/             Theme, appearance, and auth state
lib/api/             aofeine API client and endpoint modules
layout/              App shell: sidebar, header, config panel
navigation/          Sidebar navigation model
theme/               Brand palette and presets
docs/                Component guide and generated stats
scripts/             Route/UI audits, stats generation, dev proxy
```

`@/*` maps to the project root (`tsconfig.json`).

## Configuration

[app.config.js](app.config.js) is the single source of truth for the Expo config. `app.json` is intentionally absent.

- **App identity** — `name`, `slug`, `scheme`
- **Web export** — static output; `GITHUB_PAGES=1` enables the repository base URL, derived from `GITHUB_REPOSITORY` so forks deploy correctly
- **Theme** — palette and brand presets live in [theme/colors.ts](theme/colors.ts); runtime appearance options live in [context/TemplateConfigContext.tsx](context/TemplateConfigContext.tsx)

App icons are generated from [assets/images/logo.png](assets/images/logo.png) by
[scripts/generate-android-icons.py](scripts/generate-android-icons.py)（传统方形 / 圆形 / 自适应前景 / 单色 / Expo 配置图标）。
启动图 [assets/images/splash-icon.png](assets/images/splash-icon.png) 仍是占位，上线前替换。

## Using components

```tsx
import { AppButton } from '@/components/ui/Button'
import { ProgressBar } from '@/components/ui/ProgressBar'
import { useTemplateConfig } from '@/context/TemplateConfigContext'

export function Example() {
  const { brandColor } = useTemplateConfig()
  return (
    <>
      <AppButton variant="primary">Save</AppButton>
      <ProgressBar label="Onboarding" value={72} />
    </>
  )
}
```

Full guide: [docs/components.md](docs/components.md).

## Quality checks

```bash
npm run typecheck
npm run audit
npm run export:web
```

The same commands run in CI on every push and pull request.

## CI and deployment

- [.github/workflows/ci.yml](.github/workflows/ci.yml) — installs with `npm ci`, then runs typecheck, audits, and a static web export on Node 22.
- [.github/workflows/deploy-pages.yml](.github/workflows/deploy-pages.yml) — on `main`, exports the web build and publishes it to GitHub Pages.

To enable Pages: **Settings → Pages → Build and deployment → Source: GitHub Actions**.

## Credits

The layout inventory is inspired by free [TailAdmin](https://github.com/TailAdmin/tailadmin-free-tailwind-dashboard-template) and the [tweakcn Light Green](https://tweakcn.com/themes/cmlhfpjhw000004l4f4ax3m7z?p=dashboard) mood. Not affiliated with TailAdmin, tweakcn, or Tamagui commercial products. See [NOTICE](NOTICE).

## License

[MIT](LICENSE)
