# Implementation report • 25 December 2026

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

## What remains incomplete

- The first GitHub Pages deploy failed at `npm ci` with the preview-only release-gate error because production flags were set for the whole job. That gate is now limited to preview `generate`/`build`, and Pages production env is scoped to `generate:release`. The owner still needs to push that fix.
- Public DNS on 25 December 2026 still shows Spaceship nameservers `launch1.spaceship.net` and `launch2.spaceship.net`, with no apex `A` records. `pixprepkit.com` does not resolve. GitHub Pages already redirects the project URL to `http://pixprepkit.com/`. Cloudflare DNS records will not be used until the registrar delegates to Cloudflare.
- GitHub Pages terms restrict use as free hosting for an online business. The owner chose Pages for the first deploy and may later move to Cloudflare Workers Static Assets.
- OpenCV.js guided background removal was omitted. Color matching, seed selection and manual brushes shipped instead.
- HEIC conversion, ZIP batch download and live Firefox/WebKit smoke tests were not completed. Browser QA used Chromium.
- Keyword volume, difficulty and ranking data were not verified. See `docs/SEO-RESEARCH.md`.
- The Open Graph image is a simple local branded PNG, not a photographed marketing card.
- The approved homepage footer is unchanged. Contact appears on the policy pages so the visual reference stays intact.
- Umami Cloud plan, data region and account-specific retention still need owner confirmation. The privacy page lists the published Cloud plan retention periods and does not invent a region.
- Search Console verification, sitemap submission, ads and a live smoke test remain owner steps.

## What the owner needs to review

1. Read the Privacy Policy and Terms, including the GitHub Pages and Umami Cloud sections, and get professional review if needed.
2. Confirm the production effective date `2026-12-25` used by the Pages workflow.
3. Confirm the Umami Cloud website ID, Hobby/Pro/Business plan, data region and retention.
4. Push `main`, enable GitHub Pages Actions, set the custom domain, and point DNS at GitHub Pages. Keep Cloudflare records DNS-only until GitHub issues the certificate.
5. Manually try each tool on a phone and desktop, including signature drawing and background brush restore.
6. Confirm compressed 100 KB files, PDF page order, transparent PNG background removal and signed downloads on the live host.
7. After the domain resolves, check Umami for one pageview per approved route and no file data.

## Limits that remain true

Image tools can change quality, color, transparency and metadata. A 100 KB target is a maximum of 100,000 bytes and may be unmet. Background removal matches color; it does not recognize subjects. A placed signature is not a cryptographic or legally verified signature. Analytics is separate from image processing and still involves network requests to Umami Cloud on the canonical host.
