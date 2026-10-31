# Contributing

## Prerequisites

- Node 22+
- Expo SDK **57** docs: https://docs.expo.dev/versions/v57.0.0/

## Local setup

```bash
npm install
npm run web
```

Before opening a pull request:

```bash
npm run typecheck
npm run audit
npm run export:web
```

## Scripts

| Command | Description |
|---|---|
| `npm run web` | Web dev server |
| `npm run ios` / `npm run android` | Native dev server |
| `npm run typecheck` | TypeScript check |
| `npm run audit:pages` | Nav ↔ routes + brand guard |
| `npm run audit:ui` | Demo data and layout safety |
| `npm run audit` | Both audits |
| `npm run stats` | Refresh `docs/template-stats.json` |
| `npm run export:web` | Static web export |

## Guidelines

- Keep the product brand **Dianrui** in UI chrome (logo, auth, 404 footer)
- Credit TailAdmin / tweakcn only in README / NOTICE — not as the product name in the app
- Do **not** add TailAdmin Pro or Tamagui Bento / Takeout Pro assets
- Prefer `useTemplateConfig().brandColor` for accents
- Update `docs/components.md` when adding shared primitives
- Update `CHANGELOG.md` for user-facing changes
- Keep `app.config.js` as the only Expo config source

## CI

- `.github/workflows/ci.yml` runs typecheck, audits, and a web export
- `.github/workflows/deploy-pages.yml` publishes the web build to GitHub Pages on `main`

## Intentionally omitted heavy deps

- ApexCharts, FullCalendar, jsVectorMap
