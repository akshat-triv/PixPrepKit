# PixPrepKit — SEO and analytics strategy (Phase 4)

## Objective and non-goals

Optimize one small, useful image site for organic search. Build all eight tools first, legal pages second and homepage third. Perform the complete SEO phase only after they exist. Maintain the nine primary landing pages (home + eight tools), with two legal pages. Do not add a blog, keyword doorway pages, programmatic near-duplicates, dozens of format/size-specific pages, artificial traffic, spam comments, link schemes, fake testimonials or fabricated search metrics. Discoverability and revenue are hypotheses; site age alone doesn't guarantee rankings or AdSense approval.

## 1. Research before page metadata finalization

For each of the eight pages, inspect current SERPs using permitted web tools if available and record a small competitor/query evidence table in `docs/SEO-RESEARCH.md`: query, market/language, observation date, relevant results/URLs, competing features, likely intent, opportunity/weakness and proposed differentiation. Use Keyword Planner/Trends if developer has authorized access; do not sign up, spend money, automate prohibited scraping or claim access to tools that aren't present. Record unavailable keyword volume/difficulty as "unverified". Use existing target clusters as hypotheses. Do not halt implementation if commercial keyword data missing.

Focus on English global audience; when evaluating keywords, consider separate English-speaking markets (US, UK, Canada, Australia, India). Do not infer geographical revenue from search volume. Favor operation-specific searches: resize, compress to a maximum file size, format conversion, image-to-PDF, etc. Existing competitors are research references, not design/content templates. The differentiators to substantiate through tests: easy mobile use, no signup, local processing, batch for supported tools, exact target/geometry feedback, accurate privacy statements.

| Route | Primary intent | Candidate secondary intents (not volume-ranked) |
|---|---|---|
| / | free online image tools | browser image utilities, resize compress and convert photos |
| /compress-image | compress image online | reduce image file size; compress JPEG; image to 50 KB; image to 100 KB; batch compression |
| /resize-image | image resizer | change image dimensions; resize by pixels/percentage; batch resize; keep aspect ratio |
| /convert-image | image converter | JPG to PNG; PNG to JPG; WebP to PNG/JPG; HEIC to JPG ONLY if shipped/tested |
| /crop-image | crop image online | square crop; 16:9; rotate/flip; exact dimensions |
| /image-to-pdf | image to PDF | JPG to PDF; PNG to PDF; combine photos into PDF; multiple images into one PDF |
| /combine-images | combine images online | merge images horizontally; vertically; photo side by side |
| /watermark-image | sign or watermark an image | add an authorized signature, text or logo |
| /remove-background | AI background remover | free background remover, remove image background online, transparent background, browser-based background removal |

## 2. Page-level content and metadata

Create one reusable metadata helper tied to actual route registry/config; do not scatter fragile strings. Keep the approved homepage headline and current tool H1 labels. The following titles describe future production intent. Use a feature claim only after that feature passes its tests. For titles, adjust to real features and research, keep unique and readable, no guarantees, keyword stuffing or misleading free claims. Search engines may rewrite title/snippet; target roughly concise title (e.g. 50–65 chars when useful) and natural snippet length, not rigid magic numbers.

| Route | Suggested title | H1 |
|---|---|---|
| / | Free Online Image Tools — PixPrepKit | Image tools, made simple. |
| /compress-image | Compress Images Online to a Target Size — PixPrepKit | Compress Image |
| /resize-image | Resize Images Online by Pixels or Percent — PixPrepKit | Resize Image |
| /convert-image | Convert Images Online: JPG, PNG, WebP — PixPrepKit | Convert Image |
| /crop-image | Crop Images Online by Size or Aspect Ratio — PixPrepKit | Crop Image |
| /image-to-pdf | Convert Images to PDF Online — PixPrepKit | Image to PDF |
| /combine-images | Combine Images Side by Side or Vertically — PixPrepKit | Combine Images |
| /watermark-image | Sign and Watermark Images Online — PixPrepKit | Sign & Watermark |
| /remove-background | Free AI Background Remover Online — PixPrepKit | Remove Background |
| /about | About PixPrepKit — Free Online Image Tools | About PixPrepKit |
| /privacy-policy | Privacy Policy — PixPrepKit | Privacy Policy |
| /terms-of-use | Terms of Use — PixPrepKit | Terms of Use |

Meta descriptions should state real benefit, supported operations and local processing accurately, and include a clear action where useful. No false "lossless", "unlimited", "exact KB", "all formats", "100% secure", "no cookies ever", "best", "AI powered" or future ad-free guarantee. Use actual canonical owner-approved site name and URL.

Each tool page: visible concise intro; interactive tool near top; how-to steps specific to function; output behavior/defaults/limits; a useful example with real numbers (e.g. 400×200 at 50% = 200×100); 2–4 practical FAQ questions (only if useful, not generated filler); related links. Explain edge cases: compression may not meet target, resizing isn't new detail, alpha-to-JPG, crop coordinate transforms, PDF printable area/margins, combining gaps, watermark size. No arbitrary word-count threshold. Keep headings semantic, visible and truthful. Content must be in generated HTML, not solely mounted client-side.

Internal links:
- Compressor ↔ Resizer, Converter (can reduce dimensions or choose format).
- Resizer ↔ Cropper, Compressor.
- Converter ↔ Compressor, Image to PDF.
- Cropper ↔ Resizer, Combiner.
- Image to PDF ↔ Combiner, Compressor.
- Combiner ↔ Cropper, Resizer.
- Sign & Watermark ↔ Resizer, Converter, Remove Background.
- Remove Background ↔ Crop Image, Convert Image, Sign & Watermark.

Each link should lead to a valid route with descriptive natural anchor text; no links to nonexistent features.

## 3. Technical SEO implementation and environment separation

- Nuxt 4 build with server/prerendered markup + hydrated local tools. Use official Nuxt `useSeoMeta` / `useHead` patterns or a verified compatible solution. Explicit prerender routes for all eleven pages, irrespective of crawler behavior. Keep page text/H1, descriptions, links in generated HTML. Browser-only processing cannot cause SSR errors.
- Central `siteUrl` origin (real HTTPS canonical hostname, no arbitrary base path in production). Normalize trailing slash consistently across routes/actual host redirects/canonical/sitemap. Use absolute canonical and OG URLs, exactly one canonical per indexable page; no invented origin. Do not index multiple www/apex/preview domains. In production configure redirect from noncanonical variants at host/Cloudflare, not only JS.
- For local/preview default set `noindex, nofollow` through meta and host header where practical; protect preview deployments with access control or unadvertised/noindex configuration; robots alone does not guarantee no indexing. Do not block crawling of already public noindex pages when crawling is needed for directive to be seen. Preview sitemap absent or clearly disabled; no canonical to fake domain or accidental live origin for unfinished pages.
- Choose explicit public build mode flag, not just NODE_ENV, e.g. `NUXT_PUBLIC_INDEXABLE=false` (parse booleans explicitly). `generate:release` requires explicit production configuration, canonical HTTPS origin, real public contact and approved policy information/effective date. Guard against localhost, .example, placeholders and preview domains. In QA test with ephemeral test-only config; never commit fixture values to release settings. Owner confirms release build. Deployment previews must never automatically inherit public indexability; separate branch/environment build context.
- Static `robots.txt` for release allows intended content and points to absolute sitemap. Sitemap XML lists the home, eight tools, the About page and the two approved public legal pages when all twelve are indexable; no 404, preview URLs, invented lastmod or unsupported routes. If legal pages noindex, exclude from sitemap. Prefer generated data from centralized route list; no stale duplicates. Validate escaping and served MIME.
- Structured data: optional WebSite (home, name/url) and BreadcrumbList (tool page if visually present), valid JSON-LD matching visible content; optional SoftwareApplication/WebApplication ONLY when evidence and schema requirements met, no fake reviews/ratings or exaggerated rich-result promises. Avoid FAQ rich-result claims. No search action if no search.
- Unique local Open Graph image (one brand card is acceptable; optional per-tool only if low effort), accurate alt text, standard OG/Twitter card tags. Generate from original branding without unlicensed assets; absolute verified image URL on release. Favicon/app icon local; valid lang=en; responsive viewport. Ensure no duplicate head tags and no accidental canonical or robot conflicts.
- Custom 404 should show usable links and return 404 on final host. Preserve direct route refresh, use clean URL normalization and no catch-all SPA fallback returning 200 for invalid pages.
- Code split by tool; lazy load PDF/ZIP/optional format decoder when needed. Avoid unnecessary hydration and heavy dependencies across all pages. No remote font/icon framework fetch on load. Minimize CLS by reserving preview/result regions without blank ad slots. Optimize CPU/memory; aim for good mobile Lighthouse/accessibility and Web Vitals (LCP ≤2.5s, INP ≤200ms, CLS ≤0.1 at 75th percentile are field targets, not local guarantees). Measure where tooling permits; make no invented claims. Record tested environment and actual output. Use dev server on loopback.

## 4. Umami implementation

Follow analytics-spec.md sections 3–8. Integration and controlled tests are required in Phase 4. The live tracker stays off until the owner configures and approves it in Phase 5. Use the exact event names and restricted payloads from that file. Keep the homepage and all file operations usable when the script is blocked. No advertising during engineering.

## 5. Automated release validation

Create script/test to parse generated HTML for all public routes:
- Unique titles, meta description and H1, real prerendered tool guidance, lang, valid links, no missing local asset.
- Preview robots noindex present, release robot directive indexable when approved. Exactly one canonical per intended release page matching configured normalized route. No fake domain, placeholders, preview host, dev-only fixtures or invalid OG image in release output.
- Sitemap XML and robots consistency, canonical path set and XML escaping. Verify all listed routes actually exist and can be served, no 404 listed.
- Test direct route load/reload on static server and, later by owner, actual host; confirm 404 status (not just 404 message) on real host. Inspect no broken images/JS.
- Check accessibility/keyboard/mobile layouts, console errors, real output processing after hydration.
- Typecheck, lint, unit and E2E tests, dependency audit (document advisory triage incl. transitive), static build and clean CI. Do not hide skipped checks. If unable to run Lighthouse or one browser, record why and manual test instructions. No synthetic lab score as proof of real field metrics.

## 6. Phase 5 Search Console and review (owner only)

After approving legal and production config, deploy, verify canonical hostname and actual indexing headers, sitemap and all routes. Verify domain property via Cloudflare DNS TXT; submit sitemap; inspect and request indexing of home and tool routes if appropriate. Repeated requests do not guarantee crawling. Monitor Page Indexing, Performance queries/pages/countries, clicks/CTR, organic sessions, return visits and tool completion rates if analytics enabled. Distinguish impressions, clicks, visitors and pageviews. Do not buy traffic or manufacture clicks. Use data to improve existing pages first; avoid scope creep.

Before AdSense: sustained authentic 300–500 daily page views is the owner's experiment criterion, not a Google eligibility requirement or promise of approval. Review current Publisher Policies, originality/quality, ad placement and user experience, privacy disclosures, approved consent mechanism where applicable, site verification and actual ads.txt only once publisher ID/required values supplied. Update Privacy Policy and consent before adding any advertising scripts. Never solicit ad clicks or put ads near action/download buttons; no misleading download ads, fake clicks or artificial refresh. Consider isolating image processing from third-party scripts; avoid serving ads on sensitive image/file-processing surfaces if privacy cannot be assured.

## 7. Official references (verify current guidance at implementation)

- Google SEO Starter Guide: https://developers.google.com/search/docs/fundamentals/seo-starter-guide
- Spam policies: https://developers.google.com/search/docs/essentials/spam-policies
- Sitemaps: https://developers.google.com/search/docs/crawling-indexing/sitemaps/overview
- Request recrawl: https://developers.google.com/search/docs/crawling-indexing/ask-google-to-recrawl
- Keyword Planner: https://support.google.com/google-ads/answer/7337243
- AdSense eligibility: https://support.google.com/adsense/answer/9724
- Publisher policies: https://support.google.com/adsense/answer/10502938
- AdSense privacy disclosure: https://support.google.com/adsense/answer/1348695
- AdSense placement: https://support.google.com/adsense/answer/1346295
- Google consent management requirements: https://support.google.com/adsense/answer/13554116
