# Implementation report • 27 December 2026

## Sign & Watermark — local changes, 27 December

The new preview had been replacing the dimensions object observed by its own Vue watcher. The resulting `nextTick` loop prevented rendering and stalled automation. The workspace now measures on mount, after preview paint and on actual canvas resize, writing only changed dimensions. Placement, sizing, margins, text overhang, rotation, effects and tiling use source pixels for both preview and export. Exports decode one full-size image at a time; only a scaled source is retained for preview.

The editor includes a 3×3 selector, move/resize/rotation handles, keyboard nudges and Escape, per-image overrides, bounded undo/redo, local fonts, repeated marks, typed/drawn/uploaded signatures, optional paper cleanup, append/remove and unique downloads. Edits invalidate prior results, including changes to strokes, uploaded assets and undo/redo. The signature remains a visual overlay.

- `npm run check` passed: 17 reference assets, ESLint, Nuxt typecheck, 104 unit tests (11 focused watermark tests), static generation and 11 routes.
- A bounded Vue Node renderer mounted `OverlayWorkspace.vue` with one initial measurement. Timer execution, resize, off-centre drag, Escape and observer cleanup passed.
- An isolated `@napi-rs/canvas` 0.1.80 Node check loaded 12 local font files and used the application renderer and raster validator. Five typed styles, rotated multiline text with effects and a repeated mark each passed rendering and decode at 800×400 PNG, 300×600 JPEG and 240×240 WebP (21 cases). No project dependency added.
- The focused Chromium suite passed 10/10 in 8.2 s. It exercised real PNG/JPG/WebP and ZIP downloads, margins, all nine presets, transparency, repeated marks, per-image placement, pointer and keyboard edits, history and reset. The grid and page width checks passed in light and dark mode at 320, 375, 390, 768, 1024, 1348 and 1440 px.
- `npm run verify` on 27 December 2026: ESLint, Nuxt typecheck, 104 unit tests, static generation and 130 Chromium tests passed.
- Earlier full runs each had one intermittent failure: Combine Images timed out waiting for app readiness before editing (passed 3/3 isolated repeats), and the watermark size slider stayed at 32% after a resize following Redo (passed 10/10 isolated repeats). The custom-position label can update before the next frame moves the handle, so measuring the handle immediately after the label appears may race the repaint. Both passed together on the final unchanged run.
- On the local dev server, 12 edit/resize/tile/reset cycles ran without a freeze, page error, external or non-GET request, or synthetic marker in local/session storage. A 390 px, 2× DPR Chromium touch simulation passed expanded pad drawing, undo/redo, PNG download and reset.
- On the local Nuxt dev server, sample handles sat on the overlay at the bottom-right and top-left. Typed Great Vibes text, a drawn pad stroke, repeated −30° marks, and Start over restoring `© Your name` / 88% / Single / Bottom right were checked. Viewports 320, 375, 390, 768, 1024 and 1440 had no horizontal overflow in the reviewed light and dark states. These checks were local, not on the public host or a physical phone.

## What passed

- Existing Nuxt 4 static app kept the approved homepage, local assets and the eight stable tool routes. Sign and watermark still share `/watermark-image`.
- Phase 1 editors: compress, resize, convert, crop, image to PDF, combine, sign/watermark and remove background. Processing stays in the browser. Shared still-image checks reject truncated and animated files.
- Phase 2 policy drafts describe local editing, ordinary host traffic, `pix-theme` / `pix-view` / optional `pix-analytics`, and signing as a visual overlay. The drafts name Akshat Trivedi, the public email `akshattriv.iit@gmail.com` and the intended address `https://pixprepkit.com`.
- Phase 3 homepage geometry and pixel comparisons passed at 320, 390, 768 and 1348. Shared header, footer, related links and 404 handling were checked.
- Phase 4 preview stays `noindex,nofollow` with no sitemap. `npm run generate:release` passed with the owner production values for `https://pixprepkit.com`. Local preview still keeps analytics off.
- Local Lighthouse 13.9.1 on the static preview, mobile form factor, Chrome headless: home Performance 100 / Accessibility 100 / Best Practices 100 / SEO 63, LCP 0.9 s, CLS 0, TBT 0 ms; compress Performance 93, LCP 3.2 s; privacy Performance 93, LCP 3.2 s. Preview SEO is 63 because pages are `noindex`. These are lab measurements, not field Core Web Vitals.
- Final engineering `npm run verify`: ESLint, Nuxt typecheck, 36 unit tests, static generation, 52 Chromium Playwright tests. `npm audit --audit-level=high` reported 0 vulnerabilities.
- pdf-lib 1.17.1 remains the only added runtime dependency for PDF writing.
- Owner-requested launch engineering: `.github/workflows/pages.yml` generates the static release and deploys `.output/public` to GitHub Pages. Umami Cloud is enabled only in that release build, loaded by the client plugin after hostname, DNT, GPC and opt-out checks. Production policy pages use effective date 2026-12-25.
- Production is live at `https://pixprepkit.com`. GitHub Pages deploy [run 51779012227](https://github.com/akshat-triv/PixPrepKit/actions/runs/51779012227) succeeded for commit `21cf8bb`. Public DNS uses Cloudflare nameservers `june.ns.cloudflare.com` and `salvador.ns.cloudflare.com`. HTTPS homepage, eleven routes, 404, robots, sitemap, canonical tags and `index,follow` were observed on 25 December 2026.
- Privacy Policy and Terms of Use were rewritten on 25 December 2026. The public pages now describe browser-local processing, GitHub Pages, Cloudflare, Umami Cloud Hobby retention of six months, local preference keys and the analytics opt-out. Drafting notes and the personal portfolio link were removed.
- Tool pages keep guidance cards, the FAQ accordion and related tools visible below the workspace during editing. `npm run verify` on 25 December 2026: 38 unit tests and 56 Chromium tests passed.
- Tool editors now use custom checkbox and radio controls. The native inputs remain labeled and keyboard-accessible, and the checked state uses the brand orange. `npm run verify` on 26 December 2026: 42 unit tests and 58 Chromium tests passed.
- Range sliders now use the same theme and brand orange as the custom choice controls. `npm run verify` on 26 December 2026: 43 unit tests and 59 Chromium tests passed.
- The range fill and unfilled track now use the same 8px height. A 1px track border had made the orange fill look thinner.
- SEO social tags now include a 1200×630 `/og.png` card for Open Graph and Twitter, plus JSON-LD, apple-touch icons and trailing-slash canonicals. `npm run verify` on 26 December 2026: 47 unit tests and 59 Chromium tests passed. Preview remains `noindex`.
- Internal page URLs now end with a trailing slash in generated HTML, client navigation, canonical tags, Open Graph URLs, JSON-LD and the sitemap. `npm run verify` on 26 December 2026: 47 unit tests and 60 Chromium tests passed. Preview remains `noindex`.
- Custom checkboxes, radios and range sliders now use the theme button colors. Checked marks follow `--btn`, and the checkbox tick follows `--btn-text`. `npm run verify` on 26 December 2026: 47 unit tests and 60 Chromium tests passed.
- Compress Image now runs a local PNG worker. Lossless mode optimizes original PNG bytes with oxipng and keeps the original when 16-bit samples, ICC data or decoded pixels would change. Smart mode tries lossless first, then UPNG palettes of 256, 128 and 64 colours. Target search uses decimal bytes, keeps the original when it already fits, reports growth instead of negative savings, and resizes only when asked, down to a 128 px longest-side guard. The editor uses Compress, then Download, and does not auto-download a missed target. `npm run verify` on 26 December 2026: 53 unit tests and 73 Chromium tests passed.
- Compress Image round 2 downloads one file directly and several eligible files as `pixprepkit-compressed.zip` using the already pinned `fflate` 0.8.4 in store mode. Mixed batches keep valid images and list skipped files. Result cards keep each filename with its sizes, format, dimensions and actions. Byte labels use decimal KB/MB and fall back to bytes when rounding would hide a difference. Start over restores compressor defaults without changing theme. JPEG background appears only when a non-JPEG source will be flattened. `npm run verify` on 26 December 2026: 55 unit tests and 84 Chromium tests passed.
- Resize Image now keeps the editor mounted while Width or Height is cleared, rejects invalid pixel and percentage values without clamping, applies one enlargement policy, uses Fit within dimensions or Stretch to exact size for batches, and downloads several results as `pixprepkit-resized.zip`. Convert Image and Sign & Watermark use the same shared ZIP helper with `pixprepkit-converted.zip` and `pixprepkit-watermarked.zip`. Image to PDF, Combine Images, Crop Image and Remove Background still download a single file. `npm run verify` on 26 December 2026: 61 unit tests and 92 Chromium tests passed.
- Convert Image now restores defaults on Start over, disables quality and JPEG background when every valid image will be kept, lets users remove individual files, shows one row per image, and uses the same unique `-pixprep` names for individual and ZIP downloads. `npm run verify` on 26 December 2026: 65 unit tests and 102 Chromium tests passed.
- Crop Image now uses a visual selection overlay with drag, resize and draw interactions, locked aspect ratios, rotation/flip that keep the selected region, Reset crop, Start over defaults and undo/redo. Export still uses the decoded original after orientation and user transforms. `npm run verify` on 26 December 2026: 78 unit tests and 108 Chromium tests passed.
- Image to PDF now restores A4, Auto and 10 mm on Start over, invalidates a generated PDF after document changes, hides ineffective orientation controls in Fit image mode, validates margins before download, and shows a live white page preview. Preview and export share `pdfPageLayout`. Users can append images up to 20 pages and reorder with drag or Move up/down. `npm run verify` on 26 December 2026: 81 unit tests and 115 Chromium tests passed.
- Image to PDF page rows now reserve equal Move up and Move down slots so first, middle and last pages keep the same gaps, button widths and Remove alignment. `npm run verify` on 26 December 2026: 81 unit tests and 116 Chromium tests passed.
- Selected-image rows now use the shared `ImageList` on Image to PDF, Compress, Resize, Convert, Combine and Sign & Watermark. Crop and Remove Background stay single-image editors. `npm run verify` on 26 December 2026: 86 unit tests and 119 Chromium tests passed.

## What remains incomplete

- Live tool downloads, phone workflows and confirmation that image bytes never leave the browser on the public host were not repeated in this documentation pass.
- Search Console verification and sitemap submission are still open.
- The owner confirmed Umami Cloud Hobby retention of six months. Live Umami dashboard events were not inspected here.
- On 25 December 2026, `http://pixprepkit.com/privacy-policy/` redirected to HTTPS and `https://www.pixprepkit.com/privacy-policy/` redirected to the apex host. The current source now writes trailing-slash page links, canonicals and sitemap URLs so they can match the GitHub Pages 200 responses after the next deploy.
- The rewritten Privacy Policy and Terms of Use still need owner review and, if desired, professional legal review before or after deploy.
- This agent environment’s local DNS resolver still cached the old Spaceship nameservers after public resolvers had switched to Cloudflare.
- GitHub Pages terms restrict use as free hosting for an online business. The owner chose Pages for the first deploy and may later move to Cloudflare Workers Static Assets.
- OpenCV.js guided background removal was omitted. Color matching, seed selection and manual brushes shipped instead.
- Live Firefox/WebKit smoke tests were not completed. Browser QA used Chromium. ZIP batch download is implemented locally and covered by Chromium tests for compress, resize, convert and watermark.
- Common social, HD, Full HD, 4K and Open Graph resize presets were not added. That needs a separate product decision on fit, stretch, padding and cropping.
- The original 1.50 MB article-cover PNG from the compressor brief was not in the repository. Cover measurements used a synthetic 1672 × 941 true-colour fixture.
- Keyword volume, difficulty and ranking data were not verified. See `docs/SEO-RESEARCH.md`.
- The approved homepage footer is unchanged. Contact appears on the policy pages so the visual reference stays intact.
- Ads remain off. Search Console, a full live smoke test and a later host move remain owner steps.

## What the owner needs to review

1. Read the Privacy Policy and Terms, including the GitHub Pages and Umami Cloud sections, and get professional review if needed.
2. Confirm the production effective date `2026-12-25` used by the Pages workflow.
3. Confirm the Umami Cloud website ID, Hobby/Pro/Business plan, data region and retention.
4. Confirm Cloudflare SSL mode and whether HTTP should redirect to HTTPS. Add a `www` redirect if that hostname should work.
5. Manually try each tool on a phone and desktop, including signature drawing and background brush restore.
6. Confirm compressed 100 KB files, PNG Smart/Lossless results, PDF page order, transparent PNG background removal and signed downloads on the live host.
7. Check Umami for one pageview per approved route and no file data.

## Limits that remain true

Image tools can change quality, color, transparency and metadata. A 100 KB target is a maximum of 100,000 bytes and may be unmet. Background removal uses an on-device AI model or manual color matching, and either can miss fine or low-contrast edges. A placed signature is not a cryptographic or legally verified signature. Analytics is separate from image processing and still involves network requests to Umami Cloud on the canonical host.
