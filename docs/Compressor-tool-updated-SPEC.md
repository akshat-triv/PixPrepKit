# PixPrepKit | Compress Image improvements

**Route** `/compress-image/` · **Scope** Existing compressor only · **Status** Ready for implementation

## 1. Assignment for Cursor

Implement this change end to end in the existing project. Start with a short implementation plan, then proceed through code, tests, verification and documentation. Preserve unrelated changes. Do not commit, push or deploy.

Read the current `AGENTS.md`, `docs/PROGRESS.md`, `docs/PLAN.md`, engineering guidance and compressor section of `TOOL-SPECS.md` where present. Use the checked-out repository as the source of truth for paths and commands. Earlier builds used `app/pages/compress-image.vue`, `app/components/ToolWorkspace.vue` and `app/composables/useImageInput.ts`. Trace the actual route, validation, encoding, worker, result selection, preview and download paths before editing. Locate existing tests, format helpers, shared styles and FAQ sources.

This specification supersedes older compressor guidance that permits negative savings labels, treats PNG optimization as optional, or allows a plain Canvas PNG re-encode to stand in for compression. Keep other project constraints. Update conflicting compressor documentation and tests to reflect the new behavior. Do not start unrelated roadmap phases.

**Success means a visitor can obtain a smaller PNG at its original dimensions when feasible, understand what changed, and trust the reported size of the downloaded file.** Keep every image on the user's device. No new routes, server, API keys, external processing services, redesign or unrelated codec rewrites.

## 2. Evidence to reproduce

| Input | Settings | Previously observed |
|---|---|---|
| Article cover PNG, 1.50 MB, 1672 × 941 | Keep format, 100 KB, resizing off | 2.16 MB, “−43.6% saved” |
| Same cover | Resizing on | 377.2 KB, 669 × 376, target missed |
| Same cover in TinyPNG | Standard optimization | 558 KB, 63% saved. Dimensions unverified |
| Alps.webp sample, 88.2 KB, 621 × 621 | Explicit PNG, 100 KB, resizing off | 757.4 KB, “−758.9% saved” |
| Same sample | Explicit PNG, 100 KB then 20 KB, resizing on | Both returned 143.6 KB, 248 × 248 |
| Same sample | Keep WebP, 20 KB | 19.8 KB at original dimensions |

Both resized cases stopped near 40% linear scale. Inspect for a scale floor, fixed list, attempt budget or early exit. Verify the encoder actually used. These are observations, not proof of specific code. An explicit format conversion can legitimately grow. TinyPNG's output is a comparison point, not a 100 KB success or a guaranteed benchmark.

Use the actual cover only if locally available. Screenshots of the editor are not the original PNG. Otherwise generate the representative fixtures in section 8. Never send fixtures to a third party.

## 3. User controls and defaults

Preserve the existing layout, sample workflow, homepage handoff, file picker, drop, paste, batch handling, light and dark themes, keyboard access and responsive design. Keep the existing input limits and validations, including 20 images, 25 MB each, decoded-pixel safeguards and rejection of animated or unsupported files. Validate dimensions before expensive decoding. Keep original format by default.

Retain **Quality** and **Maximum size**. Resolve output format per item before choosing its encoder. Show PNG controls when any item will produce PNG. In a mixed batch label the applicable controls “PNG compression” and “JPG and WebP quality”. Keep shared settings understandable without disabling controls needed by other items.

| PNG option | Behavior | Visible explanation |
|---|---|---|
| Smart (default) | Try lossless optimization first, then adaptive palette reduction where useful | “Similar colours may be combined. Transparency is supported. Check gradients and fine detail in the preview.” |
| Lossless | Optimize the original PNG without changing decoded pixels or dimensions | “Keeps every pixel unchanged. Some PNGs are already optimized.” |

- In Quality mode offer Smart strength choices **Gentle**, **Balanced** (default), **Strong**. Use real quantization controls. Do not show a JPEG-style percentage that the PNG encoder ignores. Hide strength in Lossless mode.
- In Maximum size mode Smart selects strength automatically. Preserve presets 20, 50, 100, 200, 500 KB and 1 MB plus custom KB/MB. Keep resizing opt-in and off initially. Explain that smaller dimensions can affect readability.
- Strict Lossless PNG never resizes or quantizes. Disable resizing for those items and explain why. Offer “Switch to Smart” if the target is missed. In mixed batches the resizing preference may still apply to eligible items. Never reactivate a hidden resize choice silently.
- For explicit conversion from JPEG/WebP to PNG, describe Lossless as preserving the decoded source as rendered. It cannot recover previously lost detail. Never silently switch formats, flatten transparency or change dimensions. Preserve the existing explicit JPEG background selection for transparent inputs.
- Update the tool's guide, FAQ and help copy. Explain both PNG options, the target limit, the resize trade-off and when users may choose WebP. Avoid blanket claims about PNG quality, guaranteed sizes or parity with competitors.

## 4. Processing contract

### 4.1 Exact size and eligibility

Use the existing shared decimal byte helpers. 100 KB means **at most 100,000 bytes**. Convert custom decimal values to integer bytes without floating-point boundary errors. Reject blank, zero, negative, non-finite, sub-byte, overflowing or otherwise invalid values with an inline error. Compare final Blob.size against the integer budget. Never compare rounded labels, pad a file or report an oversized result as successful.

Treat the original as a valid candidate only when its actual format matches the requested output and it satisfies all required transformations. Permission to shrink alone does not require shrinking. If the original already fits a maximum and is eligible, return it unchanged immediately. If no candidate is smaller in a same-format compression, retain that eligible original. Label it “Original kept” and warn that original metadata remains. An unchanged original over budget is still a miss.

For explicit conversion or another required change, complete the requested operation even when the result grows. Report “43.6% larger” or “Same size” as appropriate. Offer the original separately. Never substitute it for a requested conversion.

### 4.2 PNG implementation

Implement a dedicated local PNG path. Passing a quality value to Canvas PNG export is insufficient.

1. Evaluate a browser-compatible lossless optimizer such as `@jsquash/oxipng` and an alpha-aware quantizer/encoder such as UPNG.js or an equivalent. Inspect actual APIs, licensing including transitive/WASM components, maintenance, version, worker support, memory, SSR safety and generated bundle cost. Choose the smallest suitable combination. Pin new dependencies and update the existing lockfile. Record the choice and measured trade-offs. Avoid adding multiple competing engines to production.
2. For strict PNG optimization prefer original encoded bytes as input. Keep colour-management and orientation information required for faithful rendering. Preserve RGB and alpha, including hidden RGB under zero alpha, semitransparent edges and original sample precision. Avoid a Canvas round-trip for strict PNG fidelity. If the optimizer cannot safely preserve a variant such as a 16-bit or profiled input, keep the original and explain the limitation.
3. Smart may reduce colours with an adaptive palette and appropriate dithering. Preserve transparent regions and avoid matte halos. Inspect gradients, shadows, anti-aliased text and logos. Do not quantize an already simple image when equivalent lossless output is as small. Start by evaluating palette caps of 256, 128 and 64 for Gentle, Balanced and Strong. Tune using fixtures. Document actual settings. Keep a quality floor to avoid unreadable results.
4. Apply extra lossless optimization to promising candidates when worthwhile. Always retain the better valid version. Every trial starts from the source pixels or a fresh resize of those pixels. Never repeatedly resize or quantize the previous trial.
5. Verify actual MIME, file signature and decoded dimensions of the selected output. Reject invalid or mismatched output. Keep preview, size, downloads and batch exports tied to the same final bytes. Never re-encode on download.

### 4.3 Target search and candidate ranking

- Quality mode chooses the smallest valid candidate within the selected quality constraints, including the eligible original. Maximum size mode seeks the best observed fidelity within budget.
- Try full dimensions first. For PNG, test lossless, then Smart candidates from higher to lower fidelity when enabled. For JPEG/WebP preserve the established bounded quality search. Size need not vary monotonically. Record actual results and retain valid winners across attempts.
- For feasible results prefer original dimensions, then larger pixel area, then higher fidelity at that size, then smaller bytes. For a miss choose the smallest allowed valid result, preferring higher fidelity on ties. Never replace a success with a later miss.
- Only if full-size attempts fail and resizing is authorized, estimate the next scale from the measured byte ratio, e.g. current scale × sqrt(target / measured) × 0.95. Clamp to a smaller, distinct integer dimension pair. Preserve aspect ratio to rounding, avoid upscaling, respect orientation and keep each side at least one pixel.
- Replace any blanket 40% floor. As a starting usability guard, stop at a longest side of min(original longest side, 128 px). Test that boundary before declaring a size miss when resizing is available and safe. Explain the limit if reached. Never shrink beyond it silently. For very narrow images avoid collapsing meaningful detail. Show final dimensions before download.
- Once a resized candidate fits, refine between passing and failing sizes while practical. Bound work and skip duplicate trials. Start with at most 10–12 quality/colour trials per size and 8 distinct resize sizes, ending early when possible. Reserve budget for the minimum-size check. Tune downward for expensive operations using measurements. Keep only the working buffers and best candidates. A resource limit or interrupted job is distinct from proving a target impossible.
- If a worker/codec fails, show an actionable per-file error or a clearly labelled safe fallback. Do not claim Smart ran when it failed. Continue the remaining batch.

## 5. Result experience

Use **Compress** or **Compress images** to run processing. If the project already generates previews automatically, reuse that path and avoid duplicate runs. Allow inspection before saving. Reuse the primary action area for **Download** once a valid result exists. Never automatically download a missed target.

Each row shows the filename once, original → output size, actual output format, output dimensions, positive savings or honest growth, and a text status. Provide an accessible Original / Result toggle for the selected preview, using the actual output. Default to Result after success. For a miss, let the user preview the best available result and show its status alongside it. Allow close inspection of fine detail with the existing zoom controls if available.

| Situation | Example copy | Action |
|---|---|---|
| Target met | “98.6 KB of 100 KB · Target met” | Download |
| No reduction | “Original kept. No smaller file with these settings.” | Download original |
| Smaller but over target | “Target missed. Best result 377.2 KB · Limit 100 KB” | Download anyway |
| Original retained over limit | “Original kept · Above 100 KB” | Download original |
| Explicit conversion grows | “PNG · 43.6% larger” plus target status if applicable | Download or Download anyway |
| Settings changed | “Settings changed. Compress again to update the result.” | Compress again |
| Processing failed | Specific recoverable explanation | Retry or remove |

- For misses suggest only available next actions, e.g. allow resizing, switch to Smart, choose WebP or raise the limit. Display precise byte counts when rounding could obscure a miss.
- Separate per-row buttons with visible gaps and wrapping. Use concise labels and accessible names including the filename. Match file extension to actual output, handle duplicate names, never overwrite a different batch item. Avoid redundant actions for one unchanged original.
- Distinguish met, missed and failed counts. “Original kept” is an additional property, not a second counted item. Keep existing bulk export capabilities. Default bulk downloads in target mode to passing items. Require explicit inclusion of misses. Never include failed, stale or cancelled results.
- On any output-affecting change immediately invalidate old actions, previews, counts and export URLs for affected items. Cancel obsolete work and ignore late results using job IDs. Preview selection alone must not invalidate the batch.
- Use native labelled controls, visible focus, keyboard navigation, a polite live status, text alongside colour, touch-friendly spacing and reduced-motion support. No horizontal overflow at 320 CSS px. Keep long filenames from pushing actions off screen.

## 6. Runtime and privacy

Lazy-load heavy codecs locally in a Web Worker only when needed. Support Nuxt static generation, direct route loads and GitHub Pages asset paths. Keep browser globals out of SSR. No remote codec fetches, uploads or persistence of user files. Verify production worker and WASM loading on the generated site. Keep PNG-specific heavy chunks out of the homepage and JPEG-only workflow.

Start with one active image per worker queue. Never decode an entire 20-file batch concurrently. Guard memory before allocating buffers, release bitmaps, temporary canvases, buffers and object URLs when safe, and keep previews bounded. Show per-file progress and Cancel. Start over and route changes must terminate active computation, clear the queue and release results. Terminate and recreate workers for non-interruptible operations when necessary.

Preserve the existing analytics allowlist. No filenames, bytes, dimensions, target values, image data, raw errors or metadata in logs, telemetry, persistent storage, URLs or Nuxt payloads. Only fetch expected static assets and already permitted site resources.

## 7. Implementation sequence

1. Reproduce the existing behavior and add failing regression tests. Record verified causes and baseline sizes.
2. Extract or extend typed candidate selection, byte comparison and per-file job state. Fix original retention, stale results and download semantics across formats.
3. Implement the PNG worker, Smart and Lossless paths, progressive search and cancellation. Benchmark before tuning.
4. Integrate controls, result presentation, preview and guidance. Preserve other tools that use shared components.
5. Run the matrix below and project verification. Fix regressions and document measured outcomes.

## 8. Acceptance tests

Use Vitest for deterministic logic and Playwright for the actual browser pipeline. Generate synthetic fixtures locally outside production assets. Inspect downloaded bytes with an independent decoder where practical. UI text alone is insufficient.

| ID | Fixture or action | Required assertion |
|---|---|---|
| C01 | 99,999 / 100,000 / 100,001 bytes at 100 KB | First two pass, third misses. Include decimal MB, invalid input and rounding cases. |
| C02 | Already optimized PNG and larger mock encode | Eligible original returned byte-for-byte. No negative savings. Over-budget original is a miss. |
| C03 | Transparent PNG with partial alpha, hidden RGB, gradients and sharp text | Strict Lossless preserves decoded samples and dimensions. Verify exact RGBA equality with a decoder that retains hidden RGB. |
| C04 | 16-bit PNG and colour-profile fixture | Fidelity preserved or original kept with explanation. No silent 8-bit downgrade in Lossless. |
| C05 | Deterministic 1672 × 941 true-colour cover with gradients, shapes, fine text and subtle colour variation | Smart produces a smaller valid PNG without resizing. Compare against lossless and native export. Inspect readability, banding and alpha on white and dark backgrounds. |
| C06 | Full-size PNG with known feasible 100 KB palette result and original over limit | Smart meets 100,000 bytes without resizing. Verify decoded dimensions and actual download size. |
| C07 | Fixture known to fit only below 40% scale at permitted fidelity | Resizing off preserves dimensions and reports miss. On reaches budget below 40% without aspect distortion. |
| C08 | Impossible budget, e.g. one byte in unit search | Bounded termination, clear miss, best allowed candidate, no automatic download. |
| C09 | Alps.webp → PNG at 100 KB and 20 KB, then WebP at 20 KB | Validate bytes, status, extension and dimensions for each. No stale results. Explicit PNG growth allowed. Preserve feasible WebP result. |
| C10 | Non-monotonic candidate sizes and late worker completion | Retain best observed fit. Old jobs cannot overwrite a newer selection, reset or route. |
| C11 | JPEG with EXIF orientation, transparent PNG → JPEG/WebP, corrupt and animated files, oversized headers | Correct orientation, explicit JPEG matte, WebP transparency where supported, safe rejections and no mislabeled output. |
| C12 | Mixed 20-file batch, duplicates, pass/miss/error, 21st input | Per-file format and settings, correct counts, no name collisions, safe limits, correct bulk inclusion. |
| C13 | Cancel mid-run, change settings, start over repeatedly, navigate away | UI responsive, no late download or stale preview, workers and URLs released. |
| C14 | 320 px, phone, tablet and desktop, both themes, long names, keyboard | No merged buttons or clipping. Status announced. Preview and saved result agree. |
| C15 | Generated static site, direct load and homepage handoff | Worker and WASM resolve locally. Inspect network for privacy and lazy loading. Verify other tools still function. |

Use deterministic simulated encoders for edge cases and real encoded fixtures for integration. Construct feasible tests by measuring a known admissible candidate first. Do not hard-code a win for every PNG or replace a failed real-codec test with a mock. If the original cover exists, record full-size Lossless, Smart and 100 KB results with resizing off and on. Record any misses honestly.

## 9. Definition of done

- Run focused tests, lint, typecheck, unit tests, static generation and browser tests using current package scripts. Run `npm run verify` if available. Cover Chromium and available Firefox/WebKit. Preserve existing assertions outside this change.
- Record fixture dimensions, input/output bytes, settings, target status, timing and visual review. Compare first and warm PNG runs, a mixed batch and initial route transfer size. Report actual browser coverage and any skipped checks.
- Update project progress, relevant plan items and compressor behavior documentation according to repository conventions. Keep documentation outside public assets.
- Return a concise summary of verified causes, changed files, dependency and license decisions, before/after measurements, commands and results, limitations and remaining manual checks. Do not mark incomplete checks as passed.
