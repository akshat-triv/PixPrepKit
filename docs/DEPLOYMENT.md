# PixPrepKit — Developer-owned deployment and experiment runbook (Phase 5)

This phase is deliberately manual. Cursor must prepare code, configs, local build instructions and tests in Phases 1–4, but must not claim/purchase the domain, access accounts, change DNS, push code, activate a live deployment, request indexing or enable ads. The developer approves the finished site once and performs the steps below. The included ZIP is a local preview. Phase 4 must implement the separate generate:release command and pass both preview and release checks before this runbook applies. Replace example values with confirmed values. Never use an unverified brand/domain, fake contact or policy in a public indexable site.

## 1. Review and release configuration

- Read the final IMPLEMENTATION-REPORT.md: confirm all eight tools, legal pages, homepage and SEO are completed, limitations understood. Review real user workflows on localhost/static preview including mobile, correct actual outputs, unsupported format feedback, no network transfer of image files, clear current privacy disclosures.
- Check domain and name availability, renewal price and possible trademark conflicts (working name PixPrepKit). Select a suitable public email/address for contact and legal notices; confirm legal operator information and actual applicable requirements. Review policies yourself and get professional guidance as appropriate. Policies are drafts, not legal compliance certification.
- Review dependency audit and licenses; fix critical/high runtime advisories or document assessed risk before release. Check package lockfile, CI, build logs.
- Fill the real public config as described in repo .env.example. Exact build-time variable names must be documented by implementation agent, not invented at launch. Typical design: `NUXT_PUBLIC_SITE_URL=https://<owned-domain>`, `NUXT_PUBLIC_BRAND_NAME`, `NUXT_PUBLIC_OWNER_NAME`, `NUXT_PUBLIC_CONTACT_EMAIL`, `NUXT_PUBLIC_POLICY_EFFECTIVE_DATE`, `NUXT_PUBLIC_INDEXABLE=true`, `NUXT_PUBLIC_ANALYTICS_ENABLED=false`. For production set PIX_POLICIES_APPROVED=true only after real approval. These are public fields, not secrets. Do not include raw credentials, tokens or server-only secrets in static output. No ads or paid functionality initially.
- Run exact pinned Node version and npm scripts. Expected baseline (agent must adapt/verify):
  ```bash
  npm ci
  npm run lint
  npm run typecheck
  npm test
  npx playwright install chromium
  npm run generate # preview-safe default
  npm run test:e2e
  # supply verified release environment through host/local environment
  npm run generate:release
  ```
- Inspect generated directory, normally `.output/public` (agent must record actual path). Confirm index.html and pre-rendered files for all eleven routes, static JS/assets, valid 404.html, sitemap.xml and robots.txt for release. Use verified static preview command from README and inspect actual HTML. Do not deploy `.output/server` or a runtime server; no runtime API dependency.

## 2. Hosting decision

**Technically deployable to GitHub Pages:** Yes, Nuxt static generation produces host-agnostic static files. GitHub Pages generally serves static assets, but GitHub's Pages limits specifically restrict using it as free hosting to run an online business, e-commerce or commercial SaaS. This project is explicitly an income experiment intended to monetize with AdSense, so do not assume that GitHub Pages permits it just because no payment flow/backend exists. Obtain clarification from GitHub if considering it. For this project, recommend Cloudflare as the public host while retaining source code on GitHub (private repository preferred). Avoid a knowingly incompatible host.

**Primary recommendation** Cloudflare Workers Static Assets (asset-only with no custom Worker code). Cloudflare's current documentation recommends Workers Static Assets for new static sites while supporting existing/simple static Pages deployments. Static assets are suited to the no-runtime-backend requirement. Check current free-tier allowances, terms and file/build limits before use; no guarantee of free hosting at arbitrary scale.

**Simpler alternate:** Cloudflare Pages as a custom static HTML deployment. Upload the generated static output or build from GitHub; no Pages Functions, no Nuxt SSR preset. Both choices work without a backend. Avoid deploying both public origins or splitting canonical host.

| Host | Role | Decision |
|---|---|---|
| GitHub repository | Source, pull requests, CI | Yes |
| GitHub Pages | Static web hosting | Technically possible; not recommended for business without explicit terms clearance |
| Cloudflare Workers Static Assets | Static public host; no request-handling code | Preferred |
| Cloudflare Pages | Static public host | Supported alternate |

## 3. Register domain and add Cloudflare zone

1. Check brand/domain availability with registrar (Spaceship) and name conflicts. Prefer affordable .com if available; compare renewal before buying. Enable account MFA/auto-renew as desired. Do not buy multiple speculative domains.
2. In Cloudflare add the owned apex domain to your account (appropriate plan). Review DNS import and preserve existing records (especially MX, SPF/DKIM/DMARC, TXT verification, other subdomains). Never blindly delete DNS entries.
3. Replace registrar nameservers with the exact pair assigned by Cloudflare for this zone. If DNSSEC is active at registrar, follow Cloudflare migration instructions; avoid stale DS record causing validation failures. Re-enable/configure DNSSEC once delegation verified if desired.
4. Wait until Cloudflare zone is active. Use dashboard and public DNS lookup; nameserver changes may take time. Avoid repeated random edits.
5. Decide canonical HTTPS origin: apex (recommended) or www. Use only one in site config, sitemap, canonical and OG. Set redirect from other hostname through supported Cloudflare host/redirect config after both hostnames are correctly attached. Preserve path/query; avoid redirect loops. Enforce HTTPS after certificate active. Verify DNS and TLS; do not use insecure Flexible configuration as a shortcut.
6. If registering mail/contact, verify its DNS separately. No user login or backend required.

## 4. Push code and configure CI

Create a GitHub repository under your account (private is fine for Cloudflare integration if you grant access). Review git status and .gitignore before commit: no .env files, secrets, local test recordings or personal images. Commit code, lockfile and docs; push main only after review. Set CI check workflow from the agent; protect production branch if available. Use authorized Git integration with limited repository permissions, not a personal token checked into repo. Select one deployment strategy; avoid duplicate actions deploying the same branch.

## 5. Option A — Cloudflare Workers Static Assets (preferred)

Agent prepares a verified, assets-only Wrangler config example in the source repository or documented handoff; do not create a Worker backend. Verify current schema and routing docs before use. Illustrative `wrangler.jsonc`:

```jsonc
{
  "$schema": "node_modules/wrangler/config-schema.json",
  "name": "pixprepkit",
  "compatibility_date": "2026-12-23",
  "assets": {
    "directory": ".output/public",
    "not_found_handling": "404-page"
  }
}
```

Use actual project name, validated selected compatibility date and output path. No main script, no bindings, no API endpoints, no SPA fallback. If the verified current Wrangler version requires adjustment, change config to documented assets-only equivalent and test it. Install/pin Wrangler as dev dependency if this option selected; use package scripts/lockfile and consult official docs rather than running unpinned CLI blindly. Test `wrangler dev` or a compatible static local preview (loopback), then real routes. Ensure 404.html exists and actual missing paths 404. Preserve canonical clean URLs using supported static HTML path behavior; verify actual host (some static hosts redirect trailing-slash paths).

Manual deployment:
1. Authenticate Wrangler locally under your Cloudflare account using supported login flow or use dashboard Workers & Pages / Git import. Do not give credentials to agent.
2. Run verified release generation locally, then deploy static assets via pinned `npx wrangler deploy` when ready, or connect Git through Workers Builds to automate future pushes.
3. For Git integration set main production branch, repository root, supported Node version, separate production/preview env configuration; build command `npm run generate:release` for approved production only; deploy command `npx wrangler deploy` (from installed pinned dependency). Preview builds must remain nonindexable: configure separate preview action/build mode using noindex generation or disable automatic preview deployments until verified. Do not rely solely on NODE_ENV or branch name. If Git integration doesn't support separate build commands, write a safe script that detects documented CI build context and defaults preview/rejects unknown public context. Keep preview access control/noindex for workers.dev and version URLs where practical; disable unwanted default origin if possible. Do not auto-promote unreviewed changes.
4. Dashboard Worker → Settings → Domains & Routes → Add → Custom Domain, choose canonical hostname within active Cloudflare zone. Avoid pre-existing conflicting CNAME; inspect before changing. Cloudflare manages required DNS/cert. Add redirect hostname if applicable and implement correct redirect through domain configuration/redirect rule.
5. Ensure Workers Static Assets serves files directly without back-end code. Inspect public origin, noindex removed only for correct production host; verify other reachable hostnames nonindexable/redirect/access-protected. Verify current free tier limits rather than assuming unlimited builds or bandwidth.

## 6. Option B — Cloudflare Pages (static alternate)

If asset-only Worker setup is unnecessary complexity for you, Pages remains an option for a simple static site, subject to current platform terms.

1. Workers & Pages → create Pages project and connect authorized GitHub repository (or choose direct upload). If Git integrated: production branch main, custom/no framework preset, build command `npm run generate:release` only for production (preview-safe command in preview scope; disable previews if separation unavailable), output `.output/public` or agent-verified actual path. Pin Node via repo/host build settings. Do not use Nuxt SSR preset/Pages Functions. Use separate public env scopes; verify preview indexability default.
2. If direct upload, build approved release locally then upload only static output; keep source/lockfile in GitHub. Direct upload vs git integration can have platform-specific conversion limits; verify before selecting. No need to upload source .env or server bundle.
3. Add canonical custom domain from Pages project’s Custom Domains screen first (do not just add a CNAME manually). For apex, domain must be in active Cloudflare account zone with assigned nameservers. Wait for SSL and route readiness. Configure www/apex redirect and pages.dev/preview handling appropriately. Verify deep links and 404.
4. Public site should reflect latest approved artifact; test actual page URLs before announcing. Avoid enabling a framework Worker/Function by mistake.

## 7. GitHub Pages (owner-selected initial host)

The owner chose GitHub Pages for the first public deploy, with a later option to move to Cloudflare Workers Static Assets. GitHub Pages usage limits still say Pages is not intended as free hosting for an online business. Confirm those terms before relying on Pages for a later AdSense experiment. The generated artifact remains host-agnostic static files in `.output/public`.

`.github/workflows/pages.yml` builds with `npm run generate:release` on pushes to `main` and on `workflow_dispatch`, then uploads `.output/public` with the official Pages artifact actions. The workflow writes `.nojekyll` so GitHub does not ignore the `_nuxt` directory. Preview CI in `.github/workflows/check.yml` stays noindex and analytics-off. Job-level Pages env keeps indexing and analytics off so `npm ci`, lint and typecheck can run. Production flags are set only on the `generate:release` step. `nuxt prepare` and `nuxt typecheck` ignore leaked production flags; ordinary `npm run generate` still refuses them.

Production release values in the Pages workflow:

- `NUXT_PUBLIC_SITE_URL=https://pixprepkit.com`
- `NUXT_PUBLIC_INDEXABLE=true`
- `PIX_POLICIES_APPROVED=true`
- `NUXT_PUBLIC_POLICY_EFFECTIVE_DATE=2026-12-25`
- Umami Cloud script `https://cloud.umami.is/script.js`, collector origin `https://gateway.umami.is`, allowed host `pixprepkit.com`

The site ID is a public tracking identifier. It is not an admin credential. Local `npm run generate` still keeps indexing and analytics off. Do not paste the raw Umami snippet into `nuxt.config.ts`; the client plugin loads the tracker only after the hostname, DNT, GPC and opt-out gates pass.

## Live production record (25 December 2026)

The owner reported a successful deploy and a configured custom domain. Observed public state:

- Production URL: `https://pixprepkit.com`
- Host: GitHub Pages, fronted by Cloudflare proxy
- Source: `akshat-triv/PixPrepKit` `main`, commit `21cf8bb`
- Pages workflow: [Deploy GitHub Pages run 51779012227](https://github.com/akshat-triv/PixPrepKit/actions/runs/51779012227) succeeded
- Public nameservers: `june.ns.cloudflare.com`, `salvador.ns.cloudflare.com`
- Public apex A records: `104.21.19.106`, `172.67.185.246` (Cloudflare proxy addresses)
- HTTPS homepage: 200, `index,follow`, canonical `https://pixprepkit.com/`
- Tool and policy URLs: GitHub Pages 301s `/compress-image` to `/compress-image/`; the followed pages returned 200 with matching canonicals
- Missing path `/not-a-tool`: 404
- `robots.txt` and `sitemap.xml`: canonical `https://pixprepkit.com` URLs for the eleven routes
- Policy pages: effective date `2026-12-25`; Privacy Policy describes GitHub Pages and Umami Cloud
- `https://akshat-triv.github.io/PixPrepKit/` redirects to the custom domain
- Open items: Search Console, live download/phone checks, Umami dashboard confirmation, HTTP-to-HTTPS redirect (`http://pixprepkit.com/` returned 200), and `www` (`https://www.pixprepkit.com/` returned 404)

Owner steps that remain outside the repository:

1. Keep GitHub Pages Source set to GitHub Actions and the custom domain set to `pixprepkit.com`.
2. Keep Cloudflare as the DNS host. Apex records currently resolve through the Cloudflare proxy rather than the GitHub Pages origin IPs.
3. After each production deploy, smoke-test `https://pixprepkit.com`, every tool URL, `/privacy-policy`, `/terms-of-use`, a missing path, downloads, canonical tags and the sitemap. Then verify Umami on the canonical host only.
4. Add Search Console, HTTPS redirect and `www` handling when ready.

If the host later moves to Cloudflare Workers Static Assets, keep one public origin and reuse the same `generate:release` output. Do not serve GitHub Pages and Workers as two indexable copies of the same site.

## 8. Public release and indexing checklist

Before requesting indexing:
- [ ] Homepage, all 8 tool URLs, two legal URLs load with 200, direct page refresh and download work. Random invalid path returns HTTP 404. Mobile CTAs, keyboard workflows, full image/PDF exports work on actual host.
- [ ] Canonical HTTPS hostname redirects consistently from secondary hostname; no endless loops/mixed content; generated asset paths all load. No exposed env secrets or placeholders.
- [ ] Real policy identity/contact/effective date, owner approved, actual analytics/hosting details; production config and page data match. Preview does not accidentally become indexable.
- [ ] In live HTML inspect view-source H1, descriptive page content, metadata, canonical and robots; no `noindex` on intended live pages; no wrong host or duplicate canonical.
- [ ] Fetch robots.txt and sitemap.xml, confirm expected canonical paths, no 404/preview host, no fake lastmod. Ensure crawler can fetch required assets; access rules don't inadvertently block legitimate crawler or user.
- [ ] Verify no network requests for image bytes/metadata/filenames. Inspect ordinary site telemetry. No ads or scripts if not authorized and accounted for. Umami disabled until next step.

Search Console:
1. Open https://search.google.com/search-console/ and add a Domain property for the confirmed apex. Verify with Google-provided DNS TXT in Cloudflare DNS (not proxy; TXT has no proxy), keep it for ongoing verification. Do not modify unrelated DNS.
2. Submit actual canonical `https://<owned-domain>/sitemap.xml`. Use URL Inspection for home and important tool pages to check rendered content and request indexing if eligible. Given only eleven routes, inspect each as needed. Crawling/indexing are not guaranteed or instant; no repeated daily requests.
3. Monitor Page Indexing reports and Performance (impressions, clicks, CTR, queries, geography). Fix actual crawl/canonical/404/robots issues; do not fabricate signals.

### Activate Umami after review
- The Pages workflow enables Umami Cloud for `https://pixprepkit.com` using the public script URL, website ID, collector origin and hostname allowlist. Confirm the Umami Cloud plan, data region and retention in the account, then check that the Privacy Policy still matches. The tracker loads only on the canonical host and stays off for DNT, GPC and the privacy-page opt-out. Verify one pageview per approved route and that tool events contain no filenames or image data. Do not install session replay or ad tracking. If privacy or consent readiness is unresolved, set `NUXT_PUBLIC_ANALYTICS_ENABLED=false` in the Pages workflow and rebuild.

## 9. Low-maintenance experiment and AdSense

Review briefly every 2 weeks for first 3–6 months. Record actual monthly organic impressions/clicks, indexed pages, traffic by route/country, genuine pageviews and (if available) tool completion/download counts; do not confuse these metrics. Fix bugs, improve relevant pages with real queries. No artificial clicks, paid low-quality traffic, spam backlinks or generated doorway pages. Aging without search demand/quality does not guarantee ranking.

Apply for AdSense only once comfortable with site value/quality and owner's preferred threshold is sustained: 300–500 genuine daily pageviews over meaningful period (e.g. 28 days, not a one-day spike). That equals about 9,000–15,000 monthly views at 30 days; actual revenue uncertain and depends on RPM. 300–500 is **not** a stated Google traffic minimum or approval guarantee.
1. Review current requirements/publisher policies and site readiness, ownership, valid traffic.
2. Add new site to owner's existing eligible AdSense account, verify as directed. Update policies about actual third-party ad data, cookies/web beacons, vendors, opt-out links and consent as required before loading script. Configure Google-certified CMP for applicable personalized ads markets including EEA/UK/Switzerland and review applicable laws for other visitors. Owner verifies concrete obligations.
3. Add actual ads.txt publisher line when provided by AdSense (never fake ID); verify root served. Ad implementation is a separate future code change, not Phase 1–4. Keep advertising away from upload/download/copy/generate controls; no deceptive placements, no induced or artificial clicks, no automatic refresh unless specifically allowed and configured. Prefer isolate sensitive file processing from third-party code; if cannot assure privacy keep such pages ad-free. No raw inputs available to ad/analytics integrations.
4. Request review when site qualifies, monitor status; approval not assured. Start restrained placements, measure actual RPM/UX and update monthly costs. Do not add more tools automatically. Decide whether to maintain, refine or launch second niche site based on observed revenue vs time.

## 10. Official references (checked guidance may change)

- Nuxt static prerendering: https://nuxt.com/docs/4.x/getting-started/prerendering
- GitHub Pages limits: https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits
- GitHub Pages custom domains: https://docs.github.com/en/pages/configuring-a-custom-domain-for-your-github-pages-site
- Cloudflare Workers Static Assets: https://developers.cloudflare.com/workers/static-assets/get-started/
- Cloudflare assets routing: https://developers.cloudflare.com/workers/static-assets/routing/
- Cloudflare Workers Git: https://developers.cloudflare.com/workers/ci-cd/builds/git-integration/
- Workers custom domains: https://developers.cloudflare.com/workers/configuration/routing/custom-domains/
- Cloudflare Pages static HTML: https://developers.cloudflare.com/pages/framework-guides/deploy-anything/
- Pages custom domains: https://developers.cloudflare.com/pages/configuration/custom-domains/
- Google Search recrawl: https://developers.google.com/search/docs/crawling-indexing/ask-google-to-recrawl
- AdSense eligibility: https://support.google.com/adsense/answer/9724
- AdSense required privacy content: https://support.google.com/adsense/answer/1348695
- Google consent management: https://support.google.com/adsense/answer/13554116

## Developer handoff record

- Final brand/domain: PixPrepKit, `https://pixprepkit.com`
- Owner-approved privacy/terms revision and date: production pages use effective date `2026-12-25`
- Hosting selection and production URL: GitHub Pages with Cloudflare DNS/proxy, `https://pixprepkit.com`
- Release commit/build: `21cf8bb`, [Pages run 51779012227](https://github.com/akshat-triv/PixPrepKit/actions/runs/51779012227)
- Preview verified nonindexable: local `npm run generate` remains `noindex,nofollow`
- Search Console verification/sitemap date: not submitted
- Analytics enabled (yes/no; provider settings): yes, Umami Cloud on `pixprepkit.com`; plan/region/retention still need owner confirmation
- Baseline date and traffic: not recorded
- 28-day average pageviews/AdSense decision: not started
