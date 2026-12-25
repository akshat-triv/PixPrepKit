# PixPrepKit

A working local Nuxt 4 starter with the approved homepage, eight browser-based editor previews and two draft policy pages. The included design and sample workflows work before an agent touches the code. The full product specifications describe the remaining work.

## Start in Cursor

1. Unzip and open **PixPrepKit**, the folder containing package.json and AGENTS.md, as the workspace root.
2. Paste the first block from FIRST_PROMPT.md in Agent mode. The agent can set up dependencies and run the checks below.
3. To see the approved design immediately, open reference/approved.html in your browser. This self-contained original uses hash navigation for offline review. The actual Nuxt app has clean page URLs. No additional assets or earlier ZIPs are needed.

## Local development

Use Node 24.24.0 as recorded in .nvmrc and npm. If nvm is installed, run `nvm install` and `nvm use` here. Skip those two commands if the specified version is already active. Run commands from the project root.

```sh
npm ci
npm run dev
```

Open the loopback address printed by Nuxt. There is no account, key or .env file required. Stop with Ctrl+C. To inspect the static build, run `npm run generate` then `npm run preview`. Open http://127.0.0.1:4178 and stop it before running browser tests.

## Agent checks

```sh
npx playwright install chromium
npm run verify
npm audit
```

The full verification runs ESLint, Nuxt type checks, Vitest, static generation, route and metadata checks, then Playwright against a local static server. If your machine already has compatible Chromium, the optional PIX_CHROMIUM environment variable can point at its executable. Playwright manages its browser separately from npm ci. On a bare Linux CI runner use the install command in .github/workflows/check.yml. Do not commit downloaded browsers or dependencies.

| Need | Command |
|---|---|
| Current shared foundation brief | `npm run task -- 1.0` |
| One editor brief, for example the compressor | `npm run task -- 1.1` |
| Unit checks | `npm test` |
| Checks without a browser | `npm run check` |
| Rebuild before testing only one browser case | `npm run generate` then `npm run test:e2e -- --grep compress-image` |
| Compare the built homepage to the original | `npm run test:e2e -- --grep "approved homepage"` |
| Complete validation | `npm run verify` |
| Release fixture build | `npm run generate:release` with the public owner values in `.env.example` |

## What's where

- AGENTS.md, .cursor/rules/pixprepkit.mdc, FIRST_PROMPT.md and docs/PROGRESS.md guide short-context agents.
- docs/PLAN.md tracks production work. The nine files under docs/tasks cover the foundation plus eight editors. docs/TOOL-SPECS.md is the full behavior contract.
- CURSOR-HANDOFF.md, docs/DESIGN.md, docs/ASSETS.md and docs/ENGINEERING.md describe the interface, artwork and migration approach.
- docs/LEGAL-CHECKLIST.md, docs/analytics-spec.md, docs/SEO-STRATEGY.md, docs/SEO-RESEARCH.md and docs/RELEASE-GATES.md cover later phases.
- docs/IMPLEMENTATION-REPORT.md records the starter's tested scope. docs/DEPLOYMENT.md is the manual owner runbook.
- All photos, the logo, eight tool icons, DM Sans and its license are local under public/assets. The original HTML stays outside public.
- The editable code is under app. Do not change generated .output or .nuxt files. The separate private design preview is not required to run this project.

## Release status

Engineering preview is complete through Phase 4. Image tools run locally. Ordinary `npm run generate` stays noindex and does not write a sitemap. `npm run generate:release` requires owner-approved HTTPS origin, contact, policy date and `PIX_POLICIES_APPROVED=true`. Analytics stays off unless the owner later supplies real Umami values. No live tracker, public indexing, ad code, sign-in or deployed backend is enabled here. The static output directory is `.output/public`. Do not publish the project root. Phase 5 launch steps remain in `docs/DEPLOYMENT.md`.
