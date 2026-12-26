# PixPrepKit implementation plan

**First task in the starter** 1.0. Use the checkboxes below and the latest entry in docs/PROGRESS.md when resuming. An existing page or passing smoke test does not mean the production task is done.

## Phase 1 — Upgrade the working previews sequentially

Read docs/ENGINEERING.md first. Run `npm run task -- 1.1` for an example of one focused brief. Read only the active tool section and the applicable shared contract. Keep the other routes working, including the supplied homepage and draft policies.

- [x] **1.0 Foundation.** Reproduce the clean build. Add shared file validation, a bounded queue and cancellable job lifecycle as detailed in docs/tasks/1.0.md. Do not rebuild the template.
- [x] **1.1 Compress Image.** Add batches and maximum-size mode. Keep explicit format, alpha and unmet-target behavior.
- [x] **1.2 Resize Image.** Add percentage, fit, stretch, per-image targets and output options.
- [x] **1.3 Convert Image.** Add real encoder verification, explicit alpha fill, quality and batch support.
- [x] **1.4 Crop Image.** Add interactive, keyboard and numeric crop, rotations, flips and ratio presets.
- [x] **1.5 Image to PDF.** Add page layouts, margins, ordered previews and parser validation.
- [x] **1.6 Combine Images.** Add original-size layout, alignment, gap, padding, ordering, alpha and export controls.
- [x] **1.7 Sign & Watermark.** Finish 7A text/logo first, then 7B authorized Draw / Upload / Type signing and batch placement. Keep one route.
- [x] **1.8 Remove Background.** Implement Canvas edge/seed/global selection, manual refinement, worker and transparent or solid export. OpenCV.js is conditional on the feasibility gate.

### Gate after each task

- [x] Follow the specific task's acceptance section. Add tests for new behavior and actual output bytes. Check direct URL, reset, cancellation, privacy, keyboard and phone interactions.
- [x] Run `npm run verify`. This regenerates the static preview before Playwright runs. Fix regressions, including previous routes. Never skip failing tests to continue.
- [x] Enter the task, results, changes, known gaps and next action in docs/PROGRESS.md. Check the matching numbered task above only when its work passes. Reuse this gate for each tool. Mark the three gate boxes once all eight editors pass.
- [x] Retire starter-editor.js and its declaration when no route imports them. Delete dead preview-specific code only after all replacement tests pass.

## Phase 2 — Privacy Policy and Terms of Use

Check docs/LEGAL-CHECKLIST.md against the actual editor behavior. No signature content or image data in telemetry.

Complete the supplied `/privacy-policy` and `/terms-of-use` drafts as static-rendered readable pages. Finalize after Phase 1 so content describes real behavior, not assumptions.

- [x] Verify actual data flows: local image processing, metadata behavior, temporary object URLs, caches, hosting/build preview, configuration and analytics off by default. Verify no external image upload, cloud AI or third-party scripts.
- [x] Privacy Policy draft: identify operator and working brand; site scope; image handling and temporary memory; ordinary hosting/security logs (e.g. IP/browser/request information as applicable); current cookies/storage; owner-approved Umami activation if enabled, precise event/purpose/provider/retention; voluntary communications, sharing/providers, security, retention, applicable privacy rights/contact, children's privacy as applicable, changes/effective date. Explicitly distinguish no-image-upload from ordinary web traffic. Do not claim no data collected or guaranteed security. Distinguish future advertising (off) from current practices. Verify provider details rather than invent retention or user rights.
- [x] Terms draft: free tool use, user responsibility for rights to images and lawful use, no ownership transfer or unnecessary license grant, limits/correctness/quality tradeoffs, availability, prohibited misuse, warranty/limitations only to extent permitted, third-party/open-source notices as needed, changes/contact. Do not invent corporation, governing law, domicile, guarantees, liability amounts or legal claims. Use owner config and mark draft review needed in preview; unresolved fields block production release.
- [x] Draft contact method as supplied via owner config; no contact form, account or extra page. Avoid exposing private personal contact; developer supplies suitable public email.
- [x] Add effective date only when owner approves policy; use production guard for final details (working placeholders only in noindex preview). Link documents to each other and from common shell. Record policy changes required if analytics/ads enabled later.
- [x] Use accurate, readable plain English. No downloaded competitor policies. No fake legal review or guarantee of compliance. Owner must verify applicable obligations for targeted markets and tools before publication; get professional review if necessary.
- [x] Test static rendering, links, accessibility, preview and production gate; run regression.

**Phase 2 gate:** Two complete draft legal pages, consistent with behavior, no invented facts, owner review blockers visible in handoff. Preserve the shipped homepage during this step.

## Phase 3 — Integrate the approved homepage

Read CURSOR-HANDOFF.md and docs/DESIGN.md. The supplied homepage is already built. Keep it unchanged unless fixing a demonstrated regression. Run all four viewport comparisons, both geometry and pixels.

- [x] Verify the supplied `/` with its compact brand header, H1 "Image tools, made simple.", short value description and exactly eight tool cards in Phase 1 order. Practical icon, clear title and short description per card. Entire card or accessible link navigates correctly. No dead links, fake counts, testimonials, filler or signup.
- [x] Verify consistent shared navigation and footer across all eleven primary routes. Include Home, all eight tools (compact accessible menu on mobile), Privacy Policy, Terms of Use, configured contact. Keep header compact; a fixed header is optional only if it does not hide controls.
- [x] Explain local processing accurately; do not imply all browser/network data is private or promise future advertising-free permanence. No ad slots.
- [x] Finalize theme, typography, focus, touch targets, link states, error route and missing-route behavior. Verify all eight cards on common viewport sizes, including 320 px; no horizontal scrolling.
- [x] Test every entry and onward navigation, related tools links, direct reload at each tool, footer/legal links, downloads after changing route. Only the explicit homepage-to-tool one-time file handoff is allowed. Clear it on cancellation, use or failure.
- [x] Full visual and regression pass. Use browser screenshot checks where possible, not a generic screenshot of a mocked page.

**Phase 3 gate:** All eleven pages form a cohesive, responsive functional site. No new tools. Policy names consistent. Preview usable.

## Phase 4 — SEO, Umami, verification and handoff

Read docs/SEO-STRATEGY.md, docs/analytics-spec.md and docs/RELEASE-GATES.md. Keep live configuration disabled.

Use docs/SEO-STRATEGY.md for full requirements.

- [x] Research keyword clusters and competitors where available; document evidence and uncertainty, avoid invented metrics. Prioritize existing eight pages, no extra SEO landing pages.
- [x] Populate tool registry and site config with unique accurate metadata, instructive page copy, examples and related tools. Internal links intent-based, no keyword stuffing.
- [x] Implement canonical HTTPS URLs, OG/Twitter tags, original local OG assets and favicon, breadcrumbs as appropriate, robots and sitemap for intended routes. Noindex preview; no sitemap submissions or false canonical. Production build requires real owner-approved values.
- [x] Explicit prerender routes (all eleven) even if crawler can discover them; verify artifact actual HTML; verify static 404 and internal links, public assets, correct HTTP behavior in available static preview.
- [x] Required Umami integration disabled by default; documented safe public config, events without filenames/data, privacy/consent review required before enable. No ad scripts or ads.txt yet.
- [x] Create reproducible CI check workflow; production generation test using ephemeral QA fixture only, preview and release gate tests. Run build from clean checkout assumptions with npm ci; lint, typecheck, tests, browser regressions, check HTML metadata, links/sitemap; record actual commands and limits.
- [x] Test common desktop/mobile viewports, keyboard, accessibility contrast, invalid/oversized files, output correctness, stale/cancel/route transitions, privacy network requests, memory and package audit. Use Chromium and Firefox/WebKit smoke tests if available; accurately report missing engines.
- [x] Evaluate local Lighthouse or equivalent on static preview where tooling allows; aim for fast responsive tool interaction and minimal initial JS, no fake score claims.
- [x] Write/update README, implementation report, deployment examples and final launch checklist; document dependency licenses, limitations, test results, known issues, production fields. Avoid adding deployment credentials or automatically publishing.
- [x] Remove temporary dev-only scaffolds and dead code, ensure no test data or secrets inadvertently included in production public output, no unresolved placeholders except intentionally noindex preview.
- [x] Final regression and self-review against all requirements. Report what is incomplete without hiding it.

**Phase 4 gate:** Engineering done and ready for owner review. No real domain purchase, DNS, deployment, indexing, analytics activation or ads enabled by agent. If an engineering blocker persists, mark this gate not complete and state exactly why.

## Post-launch editor work

- [x] **Sign & Watermark overhaul — browser acceptance.** Focused Playwright 10/10, light/dark checks at 320–1440 px and Chromium touch emulation passed. Final `npm run verify`: 104 unit tests, 11 routes and 130 Chromium tests passed. See `docs/IMPLEMENTATION-REPORT.md` for two intermittent failures on earlier runs.

## Phase 5 — Developer only: production launch

Detailed walkthrough: docs/DEPLOYMENT.md.

- [ ] Review app and final implementation report; verify owner/contact, brand, legal contents, hosting/provider settings and release checklist.
- [x] Check domain/brand availability and renewal cost; register selected domain in Spaceship or registrar of choice.
- [x] Add domain to Cloudflare, verify zone/nameservers; preserve mail/other DNS and handle DNSSEC correctly if applicable.
- [x] Choose commercial-compatible static host. Prefer Cloudflare Workers Static Assets (assets-only, no backend) or Cloudflare Pages static output; GitHub may hold private source. GitHub Pages is technically compatible with static files but its online-business usage restrictions make it a poor choice for this experiment. Confirm relevant terms before any deployment.
- [ ] Configure production settings, CI/deployment approval, final canonical hostname, HTTPS and redirects, preview protection, owner-approved Umami activation. Run release build and validate actual generated files.
- [ ] Deploy; smoke test actual domain, all direct URLs, downloads, preview, server status/404, noindex removal, canonical, robots, sitemap. Confirm no third-party image data transfer.
- [ ] Verify domain property in Search Console via DNS TXT; submit sitemap, inspect all eleven URLs as needed. Indexing and ranking are not guaranteed.
- [ ] Establish baseline in Umami/Search Console (legitimate traffic only); monitor every 2 weeks, repair real issues. Do not fabricate traffic or buy low-quality links.
- [ ] Evaluate after 3–6 months. If 300–500 genuine daily page views are sustained and site is otherwise policy-ready, consider AdSense application. No guaranteed approval or minimum stated traffic. Review privacy, consent and ad policy before enabling any ads. Record monthly traffic and actual RPM once available.
