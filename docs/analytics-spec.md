# PixPrepKit — Umami Analytics Specification

Status: Required launch feature, subject to developer-provided configuration and privacy review.
Owner decision: use Umami for website analytics. No Google Analytics, Google Tag Manager, advertising trackers, session replay or analytics backend in the Nuxt application.

## 1. Integration with the existing plan

Use this contract for Phase 4. The current project contains a preview guard and reserved configuration keys. It sends no analytics. Umami integration is required in Phase 4. The production tracker must be enabled only when the developer has supplied a real approved tracker configuration and confirmed the applicable privacy/consent requirements; remain off in local development, previews and tests by default. Missing credentials or final host details are Phase 5 launch tasks; do not use fake or shared IDs.

Preserve the agreed sequence:
- Phase 1: Implement eight image tools sequentially. Keep processing and outputs local. Provide minimal typed event hooks at actual lifecycle points, if convenient, with no external calls yet. Do not stop or change phase order for analytics.
- Phase 2: Draft Privacy Policy (including the conditional, accurately described planned Umami data processing and opt-out section) and Terms of Use, based on actual app behavior.
- Phase 3: Bring site together with homepage and navigation. Do not activate analytics early.
- Phase 4: Implement and test Umami end-to-end against a controlled local stub/mock, update the Privacy Policy to reflect actual tracker configuration/event policy, update plan/SEO/deployment docs and README with launch instructions. No live analytics traffic from tests.
- Phase 5 (developer): Register the new website in the developer's existing Umami account/instance, supply the real tracking snippet/values from Umami, confirm provider/retention/privacy disclosures and applicable consent requirements, deploy, and verify real events by performing ordinary tool operations.

Do not create an Umami account, database or hosting infrastructure, access the developer's analytics account, reuse the portfolio website's ID, deploy the site, request indexing or introduce AdSense. The developer chooses GitHub Pages (if permitted under its terms) or Cloudflare; the integration must work on either using Nuxt static generation, without a server endpoint. Use the event names below exactly. The route registry supplies tool IDs.

## 2. Goals

Measure real usage objectively to evaluate the experiment:
- Views, visitors/sessions as defined by Umami, popular landing/tool pages, traffic/referrer domains, countries, devices, browsers and operating systems.
- Which tools are used instead of merely visited, processing success/failure rates and download intent.
- Compare 28-day average daily pageviews with the owner's 300–500 daily pageviews milestone. This is an internal monetization milestone, not an official AdSense minimum.
- Minimize owner maintenance and page performance overhead. Avoid collecting more data than needed. Do not track users across websites or identify any individual. Without dependable consent/analytics configuration, prioritize privacy over completeness.

Search Console remains separate: search impressions/clicks/queries versus Umami pageviews are different metrics. Ad blockers, opt-outs and reporting differences mean measured views will not equal all visitors.

## 3. Configuration (public values only)

Use a dedicated Nuxt public runtime config/build-time settings, following actual Nuxt 4 configuration docs. Static generation embeds configuration in the output: changing it requires regeneration/deployment. Record exact variables in .env.example, README and DEPLOYMENT.md.

These keys are reserved in .env.example. Wire them in Phase 4.

```dotenv
# Local/preview defaults. No real values in repository.
NUXT_PUBLIC_ANALYTICS_ENABLED=false
NUXT_PUBLIC_UMAMI_SCRIPT_URL=
NUXT_PUBLIC_UMAMI_WEBSITE_ID=
NUXT_PUBLIC_UMAMI_HOST_URL=
NUXT_PUBLIC_UMAMI_ALLOWED_DOMAINS=
# Actual canonical site origin and explicit production/indexable mode
# come from the existing site config.
```

- In approved production environment set enabled=true and provide the exact website ID, HTTPS tracker script URL (as copied from Umami), approved host/collector URL if needed by the deployment, and exact allowed hostname(s). Use separate website ID per project. Do not invent the Cloud/self-host URL or assume the owner is on a particular provider, plan, region, tracker version or retention policy.
- Only enable in explicit production mode for the canonical allowed hostname; parse boolean strings correctly. Check `location.hostname` (exact allowlist, no substring matches); disable localhost, preview deployments, unauthorized domains, even if the same build is accidentally hosted there. Utilize tracker's supported domain allowlist in addition to the app gate where available.
- Enforce valid HTTPS absolute URL and exact approved tracker/collector origin, expected website ID format for installed version, no credentials or secrets in URLs. No API key, administrative token or account password may appear in public config. Umami website ID is a public tracking identifier, not an admin credential.
- If approved production enables analytics but config is missing/invalid, fail release validation with a clear message; preview builds still work. Owner may intentionally disable tracking with the privacy policy adjusted accordingly. Never load a placeholder script or duplicate snippet.
- No automatic network call before applicable consent has been obtained where required. Owner confirms actual consent setup and legal requirements for chosen analytics/service configuration. Honor explicit opt-out, supported DNT preference and Global Privacy Control where available; do not claim those alone establish legal compliance. Do not bypass disabled tracking/ad blockers by proxying the collector under first-party or covert domains.

## 4. Implementation approach (Nuxt 4 static)

- Implement one small client-only plugin, e.g. `app/plugins/umami.client.ts`, plus typed `useAnalytics` wrapper or equivalent. Do not initialize at SSR/build time. Load official tracker exactly once per eligible document, asynchronously/deferred after app initialization and only when the gate allows. Avoid delaying main UI/tool operation; if blocked/fails, silently skip analytics. Error handling must not leak raw data, generate retries or obstruct downloads.
- Check current tracker version and official docs before implementing. Prefer strict manual pageviews and named events through the official supported tracker API, with automatic click tracking, error capture, performance collection, heatmaps and session replay disabled. Configure `data-auto-track="false"` where supported for explicit sends; for versions with `data-auto-pageview` use it only if the rest of unwanted auto-capture can also be disabled. Verify the actual selected version still permits explicit API calls and events with the chosen configuration; do not assume v2/v3 settings behave identically. No automatic pageview in addition to manual pageview.
- SPA routing: record one initial view for the settled route after tracker ready, then exactly one view after each successfully completed change to a different approved canonical path (use router afterEach or verified Nuxt page-finish hook, dedupe using last path; no hash/query-only changes; no failed/cancelled navigation event). Refresh counts one new view. Do not backfill all earlier routes/events if slow-loading or disabled; one current route on initial ready is enough. Avoid repeated tracking on component re-render or tool state changes. Do not send initial view twice through both hooks.
- Use documented Umami tracking functions with explicit whitelisted payload (stable canonical path, static safe page title, website ID; optional origin-level referrer where permitted, hostname and supported coarse metrics necessary for goals). Use current instance's before-send hook (`data-before-send` or documented equivalent, available in supported versions), defined before script starts, to validate/sanitize all analytics payloads; reject unauthorized event types/payloads. Verify the actual emitted request bodies and handling of session tokens expected by provider. Do not break legitimate session grouping by blindly changing internal protocol fields. If selected tracker cannot meet requirements, implement a supported compatible restricted alternative or keep disabled and log a launch blocker rather than silently collect raw details.
- Set exclude-search and exclude-hash tracker options where supported. Strip query strings and fragments from current URL and referrer independently; reduce external referrer to origin/domain (no full path, userinfo or sensitive params). Ensure no captured arbitrary user input in page title. Only accept registry paths (11 core routes); no arbitrary 404 path tracking. Use a conservative Referrer-Policy for third-party network requests (e.g. strict-origin-when-cross-origin, check actual host compatibility); consider no-referrer on tracker load if supported. No filenames or tool input in URLs or HTML data attributes.
- No identified users, distinct IDs, custom unique identifiers, account associations, fingerprinting beyond provider's standard necessary visit grouping, captureException, raw console logs, session recording, heatmaps, replay, click-position tracking or auto-captured DOM text/forms. Never send file data to Umami. Do not enable ad integrations.
- Implement a simple analytics preference on Privacy Policy page: user can opt out; persist only a non-identifying boolean locally if needed (document localStorage key/behavior). On opt-out prevent future tracking calls and automatic capture (page reload into disabled state if needed and explain that prior events cannot be unsent). On opt-in/re-enable do not override browser privacy signals or any required consent. Separate preference from any applicable CMP/consent requirement. No other use of localStorage for user images or inputs. Catch unavailable storage gracefully.
- Keep core image processing independent, do not expose image files/Blobs/settings to tracker bridge. A third-party script running in same page has access to page context; only load the trusted configured Umami script and keep its origin explicit. Do not claim local processing makes third-party scripts incapable of accessing page content. Consider appropriate CSP/permissions restrictions compatible with chosen host; test and document. Never include third-party image-processing scripts.

## 5. Event contract (minimal allowlist)

Use a fixed enum of tool IDs matching existing tool registry, not arbitrary strings:

| Tool | ID |
|---|---|
| Image Compressor | compress-image |
| Image Resizer | resize-image |
| Image Converter | convert-image |
| Image Cropper | crop-image |
| Image to PDF | image-to-pdf |
| Image Combiner | combine-images |
| Sign & Watermark | watermark-image |
| Remove Background | remove-background |

| Event | Allowed fields | Trigger |
|---|---|---|
| Pageview (Umami standard) | Static registry route/title and permitted standard metrics only | Initial loaded route and validated canonical SPA route changes, once per navigation |
| tool_open | tool_id | Optional only if needed to distinguish tool route usage; route pageviews already indicate visits, so omit unless there is a documented analytic use |
| tool_processing_started | tool_id | Once per explicit accepted processing operation, not file input/slider movement |
| tool_processing_completed | tool_id, outcome = success / partial / failure / cancelled | Once per started operation when settled; use coarse enum and never raw errors |
| tool_download_clicked | tool_id, format = jpeg / png / webp / pdf / zip / original | Once per actual download initiation by user; does not prove completed/saved file |

Use exactly these or a narrowed version, not additional telemetry. If a batch contains multiple files, emit one started and one completed for the batch, not an event per file. Downloads per clicked individual/ZIP action. Use one event source/controller to prevent duplicates; no state/component watcher replays. No event on rejected preflight unless included as started + failure consistently; prefer no start for invalid preflight. No unique operation ID in tracking payload. Use explicitly typed string enums, no arbitrary event fields/spreading user settings. Unknown event names or malformed fields are dropped.

**Never send:** images/blobs/base64, file names or paths, EXIF/GPS, metadata, text/logo watermark inputs, typed signatures, signature images or strokes, selected colors, mask data, exact dimensions/file size, quality settings, plot coordinates, search params, email/contact details, arbitrary strings, raw exception/error messages, screenshot/DOM content, external referrer full URL, persisted user identifiers. No analytics payload contains any user input, even when filenames or text look harmless. Standard approximate analytics location is derived from network information by provider; do not request device geolocation.

## 6. Privacy Policy update (Phase 2 draft, Phase 4 verify)

Amend the existing /privacy-policy content. Clearly distinguish:
- Local image processing from normal network/hosting traffic and analytics.
- Umami analytics purpose (understand page traffic and aggregate usage, improve website and make experiment decisions).
- What data is actually collected (e.g. static page paths/titles, referrer origin, time of visit, coarse platform/browser/device/language and approximate location as applicable to actual hosted tracker, aggregate usage events). If not yet activated, draft conditional section and clearly indicate current state. At production show actual policy matching enabled/disabled state.
- Umami tracker does not use tracking cookies in standard configuration; it may process IP information to derive approximate location and visit/session grouping, and infrastructure logs may contain network data. Do not state that no personal data is processed or IP never exists in logs; verify actual provider documentation and version. Do not say "100% anonymous", "GDPR compliant", "no consent necessary", "no data leaves device", or promise unconditional security.
- No image contents, names, metadata, watermark text or file data uploaded to analytics by the app. User image processing remains local; clarify that third-party tracker requests are separate.
- Provider identity (Umami Cloud or actual self-host operator), data sharing/processing purpose and retention based on owner-confirmed real settings and provider terms, applicable rights/contact, privacy/consent controls, and link to provider's privacy notice when relevant. Do not invent region, retention days, legal basis or controller details. Missing settings remain launch blockers for accurate analytics-enabled release, not fake values. For Cloud, review actual plan, DPA, subprocessors and current policy; for self-host, document host/retention and applicable processing practices.
- State non-identifying local opt-out preference storage if implemented; instructions to disable tracking and limitations of opt-out. If opted out, no collector event after opt-out; previously sent data is subject to retention policy.
- No ads at launch, no tracking cookies from Umami standard tracker; future advertising needs separate review, explicit updated disclosures and consent facilities. Do not blindly assert all cookies absent if infrastructure or other services set them.

Suggested draft starter (adapt to reality; not a substitute for owner/legal review):

> We use Umami to understand how visitors use PixPrepKit and which image tools are helpful. Where enabled under the applicable settings, we collect basic page and browser/device statistics, approximate location and a small set of events such as starting an operation or clicking a download button. We do not include your images, filenames, image metadata or watermark text in analytics events. Our image processing runs in your browser; analytics requests are separate from image processing. Umami's standard web tracker does not use tracking cookies. Network information may be processed to provide analytics and for infrastructure or security purposes. See the linked provider privacy notice and the data retention information below. You can manage the analytics preference on this page.

Add actual retention, service provider information, privacy contacts and applicable rights/review before publishing. Do not use this draft unmodified if actual integration differs.

## 7. Developer setup and deployment checklist

- [ ] In existing Umami dashboard add a new website for the confirmed PixPrepKit domain, separate from portfolio/other properties.
- [ ] Copy the official supplied tracker URL, website ID, collector URL if relevant and supported version/configuration. Add config to chosen host build environment or local release build; no admin keys in frontend.
- [ ] Confirm provider/retention/privacy details and consent requirements, approve actual Privacy Policy text, configure allowed production host, compiler and production settings. Keep previews and development off.
- [ ] Generate/verify static output; deploy via owner-selected policy-compatible host using existing DEPLOYMENT.md. If using GitHub Pages initially, review its terms before adding any commercial monetization; the analytics integration does not depend on hosting.
- [ ] Open canonical public home and visit tool route, process a synthetic image and download; inspect Network and Umami live/events dashboard, ensure one pageview per approved route/event, no raw file data. Do ordinary usage; don't inflate traffic, test entries may be labeled/filtered or excluded after testing where supported.
- [ ] Repeat with ad blocker/opt-out and a preview host: app still works; no unwanted events. Compare Search Console and Umami separately.
- [ ] Track 28-day trends, most popular pages, unique visitors (provider estimate), pageviews and event counts. No need for automated reporting server. Reassess when threshold sustained; no ads activated by this work.

## 8. Agent acceptance tests and handoff

Use a mocked official tracker API/collector in unit and Playwright tests, intercept outbound requests; never send production traffic from CI. Verify selected actual browser tracker behavior against controlled test fixture consistent with supported version. Do not claim live integration verified when owner ID not supplied.

- [ ] When analytics enabled=false, missing config, unsupported/malformed config, dev or preview, unmatched domain, DNT/GPC/opt-out or absent required consent: no tracker request or events. In explicit approved release with invalid config, build/release gate fails with actionable error.
- [ ] Approved config loads exactly one tracker script. Initial and subsequent different-route navigations are counted exactly once; hash/query changes, cancelled routes, setting changes, hydration and re-render do not create duplicate pageviews.
- [ ] Event success/failure/partial/cancel and per-download initiation counted as defined. Unknown fields/events dropped.
- [ ] Adversarial filename, watermark text, signatures, masks, raw error, image blob, sensitive query/referrer params and arbitrary input values never appear in payload. Check actual serialized body; no session replay, auto-error or auto-click collection.
- [ ] Script not ready/blocked/offline/errors: all tool functions still work; no retries that distort traffic; no unhandled exception. No network data sent from processing except allowed metrics when enabled, no upload.
- [ ] Opt-out persistence only stores boolean, blocks future events; privacy controls accessible and honest. No cookie from tracker standard path verified where testable; no blanket claim about other infrastructure.
- [ ] All eight tool regressions, lint, typecheck, unit, browser tests and static generation pass. Privacy Policy text reflects selected integration and actual configuration; developer-required privacy fields/canonical host clearly deferred to launch. Record risks/limits and actual test results in implementation report.
- [ ] Update docs/PLAN.md Phase 4 checklist and docs/SEO-STRATEGY.md / docs/DEPLOYMENT.md to refer to this file, add exact variables and steps to README/.env.example. Keep static host neutral and owner control. No public deployment performed.

## Official documentation

Verify docs against the actual tracker version and deployment:

- Umami tracker configuration: https://docs.umami.is/docs/tracker-configuration
- Tracker functions: https://docs.umami.is/docs/tracker-functions
- Event tracking: https://docs.umami.is/docs/track-events
- FAQ / collected data and cookie usage: https://docs.umami.is/docs/faq
- Umami Cloud FAQ (data region and retention depend on actual account): https://docs.umami.is/docs/cloud/faq
- Umami privacy policy: https://umami.is/privacy
- GitHub Pages usage limits: https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits
- GitHub Acceptable Use Policies: https://docs.github.com/en/site-policy/acceptable-use-policies/github-acceptable-use-policies
