# PixPrepKit

Image tools, made simple. Compress, resize, convert, crop, combine, sign, watermark, and remove backgrounds in the browser. Files stay on your device.

**Website:** [https://pixprepkit.com](https://pixprepkit.com) (live on GitHub Pages, with Cloudflare DNS)

PixPrepKit is a static Nuxt 4 site with eight image tools, a homepage, and privacy and terms pages. Processing runs locally with Canvas. There is no account, image server, or remote inference.

## Tools

| Tool | Path | What it does |
|---|---|---|
| Compress Image | `/compress-image` | Reduce file size by quality or a maximum byte target such as 100 KB (100,000 bytes). |
| Resize Image | `/resize-image` | Change width and height by pixels, percent, fit, or stretch. |
| Convert Image | `/convert-image` | Convert still JPG, PNG, and WebP files. |
| Crop Image | `/crop-image` | Crop, rotate, and flip to a chosen area. |
| Image to PDF | `/image-to-pdf` | Save one or more photos as a PDF. |
| Combine Images | `/combine-images` | Join photos in a row, stack, grid or collage. |
| Sign & Watermark | `/watermark-image` | Add a visual signature, logo, or text overlay. |
| Remove Background | `/remove-background` | Remove a background with on-device AI or by colour, refine it with brushes, then keep it transparent or replace it. |

Supported input is still JPEG, PNG, and WebP, up to 25 MB per file. Animated images are rejected. Batch tools accept up to 20 files.

## Requirements

- Node.js 24.24.0 (see `.nvmrc`; `package.json` requires `^24.15.0`)
- npm
- A current Chromium-based browser for local preview and Playwright tests

If nvm is installed:

```sh
nvm install
nvm use
```

## Run locally

From the repository root:

```sh
npm ci
npm run dev
```

Open the loopback address printed by Nuxt. No account, API key, or `.env` file is required for development. Stop the server with Ctrl+C.

To inspect the static build:

```sh
npm run generate
npm run preview
```

Then open [http://127.0.0.1:4178](http://127.0.0.1:4178). Stop the preview server before running browser tests.

## Scripts

| Command | Purpose |
|---|---|
| `npm run dev` | Start the Nuxt development server |
| `npm run generate` | Prerender the preview site into `.output/public` |
| `npm run preview` | Serve the generated preview on port 4178 |
| `npm run lint` | Run ESLint |
| `npm run typecheck` | Run Nuxt TypeScript checks |
| `npm test` | Run Vitest unit tests |
| `npm run test:e2e` | Run Playwright tests against the static preview |
| `npm run check` | Assets, lint, typecheck, unit tests, and generate |
| `npm run verify` | Full check plus Playwright |
| `npm run generate:release` | Production static build; requires owner-approved release environment values |

Install the Playwright Chromium build once before browser tests:

```sh
npx playwright install chromium
```

On a bare Linux CI runner, use `npx playwright install --with-deps chromium`. If a compatible Chromium is already installed, set `PIX_CHROMIUM` to that executable.

GitHub Actions runs `npm run verify` and a high-severity dependency audit on push and pull request. See `.github/workflows/check.yml`. Pushes to `main` also run `.github/workflows/pages.yml`, which builds the static release into `.output/public` and deploys that artifact to GitHub Pages.

## Project layout

| Path | Contents |
|---|---|
| `app/` | Vue pages, components, composables, and image-processing libraries |
| `app/components/ImageList.vue` | Shared selected-image rows, actions and optional reordering. See `docs/IMAGE-LIST.md`. |
| `app/config/tools.json` | Stable tool order, names, and routes |
| `public/assets/` | Logo, tool icons, sample photos, local fonts, and Open Graph image |
| `tests/unit/` | Unit tests |
| `tests/browser/` | Playwright tests |
| `scripts/` | Static checks, preview server, and release validation |
| `docs/` | Engineering notes, tool behavior, design, and deployment runbook |

Edit source under `app/`. Generated `.nuxt` and `.output` directories are build output.

## Configuration

`.env.example` lists the public release variables. Preview builds keep indexing and analytics off. `NUXT_PUBLIC_SITE_URL` is `https://pixprepkit.com`. A production release build also needs the owner name, contact email, policy effective date, and `PIX_POLICIES_APPROVED=true`. The GitHub Pages workflow supplies those values and the Umami Cloud public tracker settings. Local preview still leaves analytics off. Deployment steps are in `docs/DEPLOYMENT.md`. Publish `.output/public`, not the repository root.

## Privacy

Image bytes, file names, signatures, watermark text, and masks are processed in the browser. They are not uploaded, written into routes, or stored in analytics. Display preferences such as theme may be saved locally. Local preview keeps analytics off. The production Pages build can load Umami only on `pixprepkit.com`, and only after Do Not Track, Global Privacy Control, and the privacy-page opt-out are checked.

## Maintainer

Akshat Trivedi · [akshattrivedi.dev](https://akshattrivedi.dev) · [akshattriv.iit@gmail.com](mailto:akshattriv.iit@gmail.com)
