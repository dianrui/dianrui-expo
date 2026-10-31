# Dianrui Admin

Cross-platform admin console for **web, iOS, and Android**, built with [Expo](https://expo.dev) SDK 57, [Expo Router](https://docs.expo.dev/router/introduction/), and [Tamagui](https://tamagui.dev).

One codebase, shared theme, and a ready-made dashboard shell.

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
| `npm run web` | Start the web dev server |
| `npm run ios` / `npm run android` | Start a native simulator/device |
| `npm run typecheck` | TypeScript check |
| `npm run audit:pages` | Nav links ↔ routes + brand guard |
| `npm run audit:ui` | Demo data, table scroll safety, stats artifact |
| `npm run audit` | Both audits |
| `npm run stats` | Refresh `docs/template-stats.json` |
| `npm run export:web` | Static web export to `dist/` |
| `npm run serve:web` | Serve a static export |

## Project structure

```text
app/                 Expo Router screens (dashboard, auth, 404)
components/          UI kit, forms, tables, charts, ecommerce, profile
layout/              App shell: sidebar, header, config panel
context/             Theme and appearance state
navigation/          Sidebar navigation model
theme/               Brand palette and presets
docs/                Component guide and generated stats
scripts/             Route/UI audits and stats generation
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
