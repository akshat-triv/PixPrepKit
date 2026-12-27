# PixPrepKit agent instructions

You are working on an existing Nuxt 4 static project. The approved homepage, tool previews, policies and test harness already exist. Continue from the current tree. Do not run a project initializer, remove the app, regenerate the design or create a nested project.

## Product decisions

- One English-language website, eight tools, two legal pages, one About page and one homepage. The eight registry paths in app/config/tools.json plus the home, About and policy routes in app/pages give 12 routes. Tool numbers 1–8 map to indices 0–7. Keep the registry order and stable URLs.
- Sign and Watermark share /watermark-image. /remove-background is the eighth tool. It supports automatic on-device AI background removal (U²-NetP via WebAssembly) alongside Canvas colour removal and brush correction. No remote inference or image server.
- Use Vue 3 Composition API, TypeScript strict, SCSS and Nuxt prerendering. Keep the site static and browser-local. No accounts, blog, subscriptions, database, runtime server API, extra tool routes, remote fonts, external image sources or advertising.
- Preserve the approved hero, icons, logo, typography, responsive grid, compact list, dark mode, menu, help, footer and image-first workflow. The live design is in the Vue app. The immutable visual reference is reference/approved.html. Keep this and all project docs outside public.

## How to work

1. Read docs/PROGRESS.md, then docs/PLAN.md. The user’s latest direction comes first. This file governs execution, TOOL-SPECS.md governs editor behavior, DESIGN.md governs visuals, analytics-spec.md governs Umami and DEPLOYMENT.md is for the owner. A demo limitation is not a product requirement.
2. Reproduce README.md setup on a clean checkout. Use the committed lock. Preserve unrelated changes. No Git commits, pushes, force resets, domain purchases, account changes or production actions unless the owner explicitly requests them later.
3. In Phase 1 run `npm run task -- 1.0` for foundation, then the actual numbered brief 1.1 through 1.8. Each command prints one task and the authoritative matching specification. Read docs/ENGINEERING.md once. Avoid loading the full HTML demo, binary assets, lockfile, generated folders or every spec into model context. Work on one route at a time and keep untouched routes usable.
4. Make small edits. Extend existing shared code and tests first. Run the matching focused tests, then npm run verify. Update docs/PROGRESS.md and the relevant PLAN.md checkbox with file names and actual observed results. Never check an item because a similar demo exists. Keep the first open task accurate after every transition.
5. Move on automatically when checks pass. No approval between steps. If an external service is unavailable, keep its verification open and do independent local work. Record precise blockers and attempted fixes. Before a context reset leave an exact next action in PROGRESS.md.
6. Phase 2 completes policy drafts. Phase 3 integrates and verifies the existing design with final tool behavior. Phase 4 completes search metadata, indexability gates, Umami integration and regression checks. Phase 5 is owner-only. Report work and outstanding items in docs/IMPLEMENTATION-REPORT.md.

## Hard boundaries

- Never transmit file bytes, names, metadata, signatures, strokes, text, masks, coordinates or arbitrary errors. Never put them in Nuxt payloads, routes, query strings, browser storage, logs or analytics. Keep only display and privacy preferences locally. Clear transient state, cancel stale work, revoke object URLs and release resources.
- Use native controls, visible labels, keyboard alternatives, responsive layouts, focus indicators, reduced motion and useful errors. Do not represent lossy output as lossless, an unmet target as success, a visual overlay as verified identity, or a color mask as subject recognition.
- Keep preview noindex. Implement Umami in Phase 4 with a local mock. Live activation requires the owner’s configuration and privacy approval. No ad code, empty ad slots, invented domains, personal contact details, fake measurements or hardcoded analytics ID.
- Before adding dependencies verify source, license, version, SSR safety and bundle impact. Pin exact versions and update the lock. Keep heavy code out of the homepage. Do not run broad automatic major upgrades to fix a test.
- Do not loosen acceptance criteria, replace the approved reference or remove tests to get green results. A new editor can change the sequence of deliberate actions. Update tests to exercise those actions and preserve previous assertions.
