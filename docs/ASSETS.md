# Asset inventory

The files below were taken directly from the approved homepage. Use the public paths under /assets/. No image API, paid asset library or font request is needed. The original HTML is frozen outside public.

| Files | Use |
|---|---|
| mark.svg | Orange aperture mark and favicon |
| DM-Regular.woff and DM-Bold.woff | Local DM Sans, 400 and 700 |
| OFL.txt | Font license, keep with the font files |
| print-0.webp | Alpine cover photograph |
| print-2.webp | Coastline, rear print on first render |
| print-1.webp and print-3.webp | Poppies and parasol, subsequent photos |
| mandarin.webp | Transparent citrus cutout. Render the checkerboard, handles and cursor separately. |
| tool-0.webp through tool-3.webp | Compress, resize, convert, crop |
| tool-4.webp through tool-7.webp | PDF, combine, sign and watermark, remove background |
| decor/*.webp | Smaller copies of the photos, citrus and tool icons for `srcset`. Written by `node scripts/make-decor.mjs`. Display only |
| app/components/SiteSymbols.vue, PhotoHero.vue | Navigation glyphs, rays, cursor and in-page UI vectors |

The sample imagery and editor icons were generated specifically for this design. The mark and UI vectors are local artwork. DM Sans is bundled with its OFL notice. The shipped dependencies have their own licenses. Review added libraries before release. Do not claim trademark availability based on the presence of a logo.

The tools load print-0.webp, print-1.webp and mandarin.webp as sample images, so those originals keep their full resolution. After changing artwork, run `node scripts/make-decor.mjs` and check the approved-pixel tests.

The file reference/manifest.json records the SHA-256 digests of the original design files and the offline reference. Run `node scripts/check-assets.mjs` from the root to detect substitutions. If the owner approves a redesign, review it separately before deliberately updating the visual baseline.
