# Working in the supplied project

## What to read and edit

| Area | Current code | Responsibility |
|---|---|---|
| Page shell | app/app.vue and app/components/SiteHeader.vue | Navigation, help, theme and footer |
| Homepage | app/pages/index.vue and app/components/PhotoHero.vue | Hero interaction, file picker, choice dialog and directory |
| Tool registry | app/config/tools.json and tools.ts | Stable numeric icon index, URL slug, label, description, current multiple-file support |
| Inputs | app/composables/useImageInput.ts | File picker, drop and paste, cleanup on unmount |
| Routing | app/lib/handoff.ts | One short-lived File array for the chosen tool. No SSR or persisted state |
| Tool entry | app/pages/<slug>.vue and app/components/ToolWorkspace.vue | Real routes, SSR headings, current client-only editor bridge |
| Preview | app/lib/starter-editor.js and starter-editor.d.ts | Working browser proof for all eight flows. Replace in small slices |
| Shared design | app/assets/main.scss and public/assets | Approved styling, photos, icons, logo, fonts |
| QA | tests/unit, tests/browser, scripts/check-static.mjs | Math, browser flows, design comparison and generated HTML |

## Recommended migration pattern

Keep all eight URLs usable. Do not scaffold a second app. Migrate a single editor at a time. Having all preview pages already present does not bypass their production gates. A working smoke test alone is insufficient.

- A route wrapper can pass a typed editor component into ToolWorkspace or use a named slot. Condition the old mount and disposal on whether the new component exists. Avoid rendering two inputs, drag listeners or forms. Prefer a statically imported per-route component and let Nuxt split the pages. Use a lazy local import for anything large.
- ToolWorkspace owns the shared H1, stable registry lookup and file handoff. Exactly one consumer calls take(slug). The chosen editor receives File[] through a client-only event or reference. Never put files in useState, SSR payloads, route state, query, CSS or analytics. Handle early drops while an editor is loading and failed or cancelled navigation. Back/refresh must clear edits.
- Use typed reactive state for upgraded controls. The legacy editor constructs its own DOM in a dedicated host. Keep that host isolated until it can be deleted. Always render user values as text or draw onto a canvas. The old file is a behavior reference, not a pattern for new editors.
- Keep action labels and roles stable. If a new Process action is needed, extend the browser flow with meaningful assertions on the new step and preserve the previous coverage. Use local sample imagery for smoke tests. Verify a mixed batch, actual upload and actual output for full acceptance.
- Place pure logic under app/lib and write unit tests without DOM where possible. The supplied helpers are tested building blocks, not yet connected to the preview UI. Only add new helper boundaries when needed.
- One job at a time per editor. A job runs validate → bounded decode → transform → encode → validate output → publish. Preserve originals, reject invalid dimensions before allocation and clear all transient resources. Error messages should tell the user how to retry. Never silently flatten animation, drop a failed PDF page or downsize an export.
- Import PDF/ZIP encoders only in their consumers. Require a maintained package, a version pin, clear license, local execution, output tests and lockfile review. The small demo PDF writer covers a single layout and does not satisfy Phase 1.5.
- Tools that can emit several independent images download one file directly and several eligible files as one stored ZIP through `app/lib/batch-download.ts` and `app/composables/useBatchDownload.ts`. Compress, resize, convert and watermark decide which outputs are eligible. Image to PDF and Combine Images still download one combined file.
- Automation may run local commands and update files. Keep development servers bound to loopback. Never serve raw private files. No production services, accounts, real analytics or ads in local tests.

## Provided math

- app/lib/image-math.ts provides size, fit, scaled, cropRect, pageBox, combine and overlayRect. Inputs are oriented pixel sizes. PDF layout uses points. Positions for signatures are normalized between 0 and 1. Use source-space coordinates for preview and final export.
- app/lib/target-size.ts probes at most 12 qualities and returns the highest quality observed under the byte budget or a labeled fallback. The supplied encoder must check real blob type and handle cancellation. Keep PNG out of the quality search.
- app/lib/background-mask.ts takes unmodified RGBA, width, height, target RGB, tolerance and softness fractions, plus 'edges', 'global' or a flat zero-based seed index. Its returned alpha already includes the source alpha. Do not multiply again. Keep manual mask edits and worker cancellation outside this function. Fully transparent pixels are traversable. The algorithm uses a bounded four-neighbor queue.
- tests/unit/operations.test.ts contains small numerical oracles. Extend them with actual pixel tests on the editor under development.

## Checkpoints and recovery

Run npm run task -- 1.N for only the active scope. Implement the first missing behavior, run its narrow test and note the result before a major context change. After each numbered task, run npm run verify. Use docs/PROGRESS.md so a new model can resume. Report a blocked external check precisely, keep it open and continue independent work. Never delete a failing check, disable strict mode, change the reference to match a regression, or claim an unavailable test passed.
