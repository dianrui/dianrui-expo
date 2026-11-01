# 电睿智能平台（Dianrui）

Cross-platform admin console for **web, iOS, and Android**, built with [Expo](https://expo.dev) SDK 57, [Expo Router](https://docs.expo.dev/router/introduction/), and [Tamagui](https://tamagui.dev).

One codebase, shared theme, and a ready-made dashboard shell.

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
| `npm run audit` | Both audits |
| `npm run stats` | Refresh `docs/template-stats.json` |
| `npm run export:web` | Static web export to `dist/` |
| `npm run serve:web` | Serve a static export |

## Authentication and API

- Login uses `POST /auth-server/doLogin` and a raw `Authorization` token (no `Bearer` prefix, 24h lifetime), matching the aofeine backend.
- Switch between **光伏运维 (oam)** and **光伏营账 (charging)** on the sign-in screen.
- Web development goes through [scripts/dev-proxy.cjs](scripts/dev-proxy.cjs) because the backend answers CORS preflight with HTTP 500. `npm run web` starts it automatically on port 5320.
- Native builds call the platform backend directly; production web expects Nginx to proxy `/api` and `/auth-server`.
- Override the origin with `EXPO_PUBLIC_API_ORIGIN` (see [.env.example](.env.example)).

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

App icons and splash images under [assets/images](assets/images) are still placeholders — replace them before shipping.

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
