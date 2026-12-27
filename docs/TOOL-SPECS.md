# PixPrepKit — Detailed tool specifications (Phase 1)

Scope: **eight tool pages**, local browser processing only. Add two distinct capabilities: visual image signing and browser-local background removal. Keep signing and watermarking as two modes under the existing seventh tool page to respect the owner's maximum of eight tool pages. These specs are binding for behavior and acceptance; choose implementation details after verifying browser/library support. No processing API calls, remote AI inference, Supabase Edge Functions, hosted processing, accounts or database. Keep the UX simple, but never silently corrupt data or misrepresent outputs.

## Route and editor contract

These are production acceptance requirements. The ZIP supplies working previews of the core paths. Check docs/PLAN.md and the current task brief for the difference between the preview and the unfinished work. Preserve the existing interface, URLs and tool order. A visual signature shares the watermark route.

| Step | Tool | Route |
|---:|---|---|
| 1 | Image Compressor | /compress-image |
| 2 | Image Resizer | /resize-image |
| 3 | Image Converter | /convert-image |
| 4 | Image Cropper | /crop-image |
| 5 | Image to PDF | /image-to-pdf |
| 6 | Image Combiner | /combine-images |
| 7 | Sign & Watermark Image | /watermark-image |
| 8 | Background Remover | /remove-background |

- Phase 1: complete all eight tool pages in this order. Finish both Sign and Watermark modes in Step 7; then implement Step 8 with on-device AI background removal (U²-NetP via WebAssembly) alongside Canvas colour removal and brush correction. No remote inference API or fallback to server processing. Do not turn the signature mode into a ninth route or create a duplicate landing page. Preserve all six prior tool specifications and the original watermark route/behavior.
- Phase 2: Privacy Policy and Terms of Use (describe actual local image/signature/background processing and Umami configuration; add visual signature use/authority clarification). Phase 3: homepage with exactly eight cards, full nav and footer. Phase 4: SEO, required Umami integration per analytics-spec.md, static verification and final QA. Phase 5: developer-only launch/deployment as previously specified.
- Use app/config/tools.json as the registry. Eleven core routes include home, eight tools and two policies. The event allowlist in analytics-spec.md is authoritative. Do not add a mode field for signatures.
- The signature and background tool share only pure, bounded local helpers for mask/alpha operations (e.g., signature paper-background cleanup, canvas compositing, transparent output). Do not make the signature tool depend on loading OpenCV.js, and do not load that optional bundle on other routes.


## A. Shared processing contract

### A1. Supported input and capability

Launch baseline: static JPEG/JPG, PNG, WebP. Decode and encode support are different: test actual capabilities, not only user-agent strings. Only show formats that are actually supported by the current engine/browser. For output, verify returned Blob MIME and signature; some browsers may silently return PNG for unsupported canvas encoders. Never label that output WebP/JPEG. Optional HEIC for converter only if a small, local, commercially compatible decoder is validated against real, licensed/synthetic fixtures and successfully works with static routing. Otherwise omit and document it, not a fake option. GIF/APNG/animated WebP, SVG, TIFF, RAW, AVIF and other unverified formats out of launch scope. Reject unsupported animations; where detection is unreliable in a browser, implement safe signature/container check or reject that format variant rather than silently export one frame.

Check header/magic bytes and actual decode; tolerate empty or misleading MIME if valid supported signature and decoder succeeds, with user-visible format. Detect alpha and orientation accurately; normalize JPEG EXIF orientation exactly once. Do not set `innerHTML` to user-controlled values, use untrusted SVG, or parse image content as code. Use safe DOM/text bindings. Output is a new file, not a modification of the source. Pixel-based transforms typically omit source metadata, GPS and color profile metadata; test and document actual behavior, not universal guarantees. Use standard sRGB canvas behavior where available; do not claim professional color-managed output.

### A2. Resource defaults (central configuration; justify measured changes)

- Max per input: 25 MB (define MB consistently as decimal 1,000,000 bytes), maximum decoded 32,000,000 pixels, max width/height 8192; reject zero or negative dimensions. Define maximum output pixels and side same as input; validate *before* canvas allocation.
- Batch: at most 20 files and 100 MB total raw input; queue serially. Limits are ceilings, not guaranteed safe capacity on every device. Guard decoded dimensions before allocation where headers permit; use supported decode safeguards and catch errors. For mobile/low-resource cases allow user to reduce files/dimensions, cancel or retry; test limits with generated fixtures and mocked dimension guards rather than dangerous memory allocation.
- PDFs up to 20 pages; estimate total encoded PDF memory/output and apply a configurable lower cap (e.g. 50 MB). ZIP export likewise bounded (e.g. 100 MB). If cap reached, explicitly offer individual downloads or smaller batch. No forced unlimited processing.
- Use preview downsampling as necessary but process original at its intended final size. Release source Blob references when reset, decoded bitmaps/canvas after use, object URLs after safe use. Avoid duplicating full-resolution arrays; don't serialize images to persistent stores or data URLs for analytics. If using Data URL briefly for a library, justify and bound it.
- Process on user action or deliberate preview update, not every keystroke. For long operations show determinate progress where available, otherwise indeterminate status. Cancel queued steps or terminate worker if possible; if an uninterruptible browser operation is running, make cancel prevent committing late results and enable UI once safe. Use stable job IDs/cancellation tokens and clear stale outputs whenever inputs/settings change. No fake progress.

### A3. Shared UI contract

Input: file picker + drop area, valid types/limits, image preview or list, file size/dimensions, remove/replace/reorder where relevant, clear messages. For batch show per-file validation and processing results; valid files may continue when another fails (never silently skip). For one-file tools reject selection of more than one or give an explicit choose-one path. Controls are labeled, numeric input has validation, step/range, meaningful preset names and reset. Disabled submit until valid. Keyboard alternatives for dragging, file order, crop and position. Download supports individual results and, where multiple images, ZIP with safe filenames and no silent overrides. ZIP is optional if library/limit compatibility prevents it; always individual downloads. Duplicate source names get deterministic suffixes. Sanitized base name strips path/control characters and length bound; append tool-specific suffix and correct actual extension.

States: empty, loaded, invalid, processing, cancelled, completed/partial error; reset fully releases in-memory assets. Original preview unchanged; output result shows true byte size and dimensions, actual format, applicable quality/target status. On tool route change clear session. No external sources or URLs from user input. Never collect filenames or image content via analytics. Test using synthetic fixtures and inspect downloaded files, not just toast text.

Shared pure helpers recommended:
- `validateInput(file)`, signature/container inspection, `decodeImage` (with oriented pixel dimensions), `detectEncoderSupport`.
- `validateDimensions`, `fitDimensions`, aspect-ratio/percent calculations, bounded canvas allocation.
- `encodeRaster(canvas, options)` with return MIME/signature validation; quality in supported range; transparent JPEG background selected explicitly.
- `runBatch`, `releaseImageResources`, `createPreviewUrl`, cancellation/job ID, safe download naming.
- `formatBytes` (decimal KB/MB consistent across UI and target presets), compare sizes; ensure target 100 KB means no more than 100,000 bytes.
- `useToolSession` only if it genuinely removes duplication; per-tool settings remain separate.

### A4. Testing baseline

Fixtures: 400×200 colored-quadrant JPEG, transparent PNG, valid WebP, JPEG EXIF orientation 6, corrupt JPEG-like input, unsupported formats/animated fixture, high/invalid header dimensions, duplicate names, small/large images (safe synthetic), two differently sized pictures, text/logo sample, synthetic non-personal signature strokes on white paper and transparent background, colored-background foreground cutouts containing same-colored interior details, alpha masks and gradient/shadow fixtures. Never use a real person’s signature in tests. Source license or synthetic generation documented. Test data not copied into production public files unless used as specifically licensed user-facing sample.

Test logic with Vitest, full pipeline/browser canvas/PDF downloads with Playwright. For source-specific pixels test PNG or tolerant ranges on lossy formats. Validate header/MIME + decoded pixels/dimensions; PDF via safe parser in test environment with page count/page boxes and robust representative render inspection. Check resize/crop alpha and orientation through fixture. Intercept network during processing; assert no image content, file names, output data or unrelated third-party requests. Test keyboard, touch emulation, invalid input, repeated reset, stale async results. Use Chromium as primary; Firefox and WebKit if available; report actual coverage. Browser capability/limits can differ and must be surfaced accurately.

## 1. Image Compressor — /compress-image

**Purpose:** Make photos smaller for forms, attachments, websites. "Compress to 100 KB" means a maximum byte budget, not exact length. Never claim "without quality loss" for lossy re-encoding.

**Controls**
- Multiple-file input (1–20); original preview, dimensions, size.
- Mode A: quality (e.g. 10–100 displayed; map to encoder's accepted 0–1 range, sane default ~80) and output format. Keep input format by default when valid.
- Mode B: maximum target size, selectable KB or MB with presets 20, 50, 100, 200, 500 KB and 1 MB, positive numeric custom size. Keep dimensions by default; explicit optional resize-to-fit fallback with minimum dimension/cap and warning that dimensions change. Do not silently reduce dimensions or switch format.
- PNG uses a dedicated local path: Lossless optimization of the original bytes, or Smart adaptive palette reduction. Canvas PNG re-encode is not compression. If JPEG selected for transparent input, show background choice (white default after explicit JPEG selection).
- Output: actual format, original/output sizes, positive savings or honest growth, dimensions, target met/not met per file, preview, individual downloads. Never label a larger file as “% saved”. One result downloads directly. Several eligible results download as `pixprepkit-compressed.zip`. Missed targets stay out of the ZIP unless the visitor includes them.

**Implementation**
For lossy encode use bounded iterative search (e.g. test quality high/low, sample/binary search between them for best output under target; cap attempts at 10–12 per size; do not assume monotonic bytes or claim mathematical optimality). Track all sampled results; choose best observed under budget, else smallest observed. PNG target search tries lossless first, then Smart palettes, and only then optional resizing down to a 128 px longest-side guard. If target impossible at allowed quality/dimensions, show not met; offer explicit reduce dimensions or change output kind. If original already meets target and keep-format/dimensions requested, return original unchanged, clearly label no re-encoding and warn original metadata remains. If same-format compression cannot beat the original, keep the original. Never pad a file to meet exact KB. If an explicit conversion grows, report “% larger” and offer the original separately. Full compressor acceptance is in docs/Compressor-tool-updated-SPEC.md.

**Acceptance**
- For fixture with feasible target, actual output bytes ≤ target and dimensions unchanged; for unreachable target show not-met, not successful. PNG quality not falsely honored. Verify transparent PNG → WebP alpha when supported and explicit JPEG flattening.
- Quality mode generates readable chosen-format file. For deterministic fixtures, verify metrics match bytes. Batch containing a corrupt file reports that file and continues valid ones. An entirely invalid batch stays on the input screen. Cancel/reset not replaced by late results. Start over restores compressor defaults. Verify preset labels/units and ZIP contents for multi-file downloads.

## 2. Image Resizer — /resize-image

**Purpose:** Change pixel dimensions. No AI enhancement or invented detail when enlarging.

**Controls**
- One/multiple files; mode Pixels or Percentage.
- Pixels: width/height positive integers. Lock aspect ratio default; for single image derive dependent side with rounding. For batch default fit-within same maximum width/height maintaining each aspect ratio (no unintended stretch). Exact width/height only when user explicitly unlocks/selects Stretch and sees preview warning.
- Percentage: positive bounded percent (default 100); compute each original size, round consistently, minimum 1. Default no automatic upscaling in fit mode; allow explicit enlargement, respecting caps. Display estimated output dimensions for each file.
- Output default input format if supported; allow JPEG/PNG/WebP selection and quality for lossy format; transparency background if applicable.
- Process, download/reset; before/after dimensions and byte sizes.

**Implementation**
Use oriented source dimensions. Fit factor = min(maxW/sourceW, maxH/sourceH), clamp to at most 1 unless enlargement enabled; for single locked width change use corresponding aspect ratio. Rounding preserves within requested fit bounds. Choose browser high quality smoothing supported by Canvas; verify output. Validate final dimensions before canvas allocation. Do not destroy source.

**Acceptance**
400×200 at 50% -> 200×100. Fit within 150×150 -> 150×75. Explicit unlocked 150×150 -> exact 150×150. 1-pixel narrow source produces ≥1 pixel. JPEG orientation correct; transparent PNG preserved; excessive dimension/error checked before allocation. Batch mixed ratios maintain each proportion. Real download dimensions match preview.

## 3. Image Converter — /convert-image

**Purpose:** Convert local image files to another file format. A single page supports related format pairs; no extra pages, fake codec, or arbitrary filename renaming.

**Controls**
- Multiple supported input images; detect real source formats per file.
- Target JPG / PNG / WebP only where verified encoders present. Optional HEIC input decode only as described in A1; no HEIC output.
- Quality for JPEG/WebP, hidden for PNG. Explicit fill color for transparent to JPEG (white by default with clear warning).
- Format conversion and batch download; result actual type/size/extension/dimensions.

**Implementation**
Re-encode original oriented image at same pixel dimensions; no resizing unless separately requested through another tool. If format already target, allow re-encode only when settings justify it or offer unchanged file (state metadata remains). Validate actual returned Blob and magic bytes, preserve alpha for alpha-capable output on supported browsers. Test HEIC with actual local offline decoder before inclusion; if unavailable omit from copy and options. Reject unsupported inputs and animations visibly rather than converting one frame.

**Acceptance**
PNG → JPEG bytes start valid JPEG signature, actual decoded dimensions same, transparent pixels filled selected color; JPEG → PNG valid PNG; WebP conversions valid RIFF/WEBP signature when supported; quality control not shown for PNG. Simulate unsupported encoder returning PNG fallback: do not present it as WebP. Ensure filename extension correct and no network request. Multi-file mixed input, corrupt/error and reset.

## 4. Image Cropper — /crop-image

**Purpose:** Crop a single image accurately, with small rotate/flip operations integrated rather than separate tools.

**Controls**
- One image, freeform crop, aspect ratio presets Original, 1:1, 4:3, 3:2, 16:9, 9:16, 4:5 (ratios, not guaranteed platform specifications).
- Draggable/resizable selection with numeric x/y/width/height controls in transformed image pixel coordinates and keyboard alternative. Clamp bounds; positive width/height; locked ratio applies to manual/visual interaction. Show preview dimensions.
- Rotate left/right 90°, flip horizontal/vertical, reset to original. Define transformations relative to currently displayed oriented image. When rotation/flip changes crop, either transform crop consistently or explicitly reset selection with feedback; no invisible mismatch.
- Download chosen supported format; quality/background where necessary.

**Implementation**
Use well-tested crop component if it genuinely helps, otherwise bounded coordinate math. Map display/touch CSS positions to actual image pixel dimensions, account for aspect-fit letterboxing, transforms and orientation. Define transformation pipeline (normalize EXIF → apply rotation/flip in user operation order → crop transformed source → encode). Round deterministically; output crop bounds fully inside source. UI must not allocate massive intermediary previews every drag frame. Export full-res actual cropped pixels, not screenshot of preview.

**Acceptance**
Crop colored-quadrant PNG at known coordinates and verify expected pixels/dimensions; 90° rotation swaps width/height, flip mirrors expected color order; ratio lock correct within pixel rounding; selection cannot exceed bounds or become empty; zoom/display scaling doesn't change export. Keyboard/numeric controls usable without dragging and on touch. Test orientation fixture, cancel/reset.

## 5. Image to PDF — /image-to-pdf

**Purpose:** Convert photos/scans to one PDF file, not a PDF editor or document scanner.

**Controls**
- 1–20 valid images, ordered list with thumbnails; drag reorder and Move Up/Down buttons, remove, rotation handled by oriented source normalization.
- Page size: A4, US Letter, Fit image. Orientation: Portrait, Landscape or Auto (per-page based on image when applicable). Margin presets 0, 5, 10, 20 mm or bounded custom; ensure positive printable area. Fit image mode define scale/page dimensions predictably (e.g. 96 CSS pixels per inch, capped reasonable PDF page size, preserve aspect, add margins; label chosen convention). For fixed pages default contain/no crop, centered. White page background, no transparent holes.
- Show page count/order/layout preview; export one PDF only after successful assembly. If one image fails, block silent omission; highlight item and let user remove or retry.

**Implementation**
Use maintained client-side PDF library (e.g. pdf-lib or jsPDF only after evaluating current docs/licenses/size); no service. Convert images to safe embeddable JPEG/PNG bytes as needed, flatten transparency to chosen white page for PDF composition. For fixed page convert mm to points (72 pt/in, 25.4 mm/in) or use library consistent unit. Compute fit factor = min(usableWidth/imageWidth, usableHeight/imageHeight), no distortion; center. For Fit image, ensure PDF page size within library/spec/browser limits or prompt reduce; label actual physical dimensions, no claim about print resolution. Bind appropriate image orientation. Bound total estimated/export bytes and memory; yield status and cancellation. Export PDF Blob with correct MIME and .pdf name. No OCR, metadata extraction, passwords, embedded JS or external links.

**Acceptance**
1 file -> 1 page, 3 files -> 3 pages in UI order; reorder changes PDF page sequence. PDF file begins valid %PDF header and opens in a real parser/viewer; A4/Letter portrait/landscape dimensions match specified tolerances; margin and contain keep image inside page; no stretching, no crop. Invalid file not silently dropped. Ensure local PDF processing, correct name and reset.

## 6. Image Combiner — /combine-images

**Purpose:** Merge 2–20 images into one static image with horizontal, vertical, grid or collage layouts.

**Controls**
- Multiple image list, reorder with buttons and drag, remove, append up to 20; at least two valid items. Start over restores defaults.
- Layouts: Horizontal, Vertical, Grid, Collage. Horizontal/Vertical support Auto-fit (default) and Original size. Auto-fit uses a common height or width, preserves aspect ratio and does not stretch. Original size keeps oriented pixels and shows alignment only when images differ on the cross axis.
- Grid: suggested columns, derived rows, cell ratios, Fit/Fill, incomplete last row centred or expanded. Collage: deterministic suggestions from image count, orientation and canvas ratio. Canvas aspect applies to Grid and Collage.
- Gap/padding nonnegative whole pixels with bounded max 0–200. Background transparent for PNG/WebP or a solid colour. JPEG disables transparency and uses the solid colour. Show exact combined dimensions before process. Invalidate download status after edits.
- Preview and download JPG/PNG/WebP as supported. Export omits selection outlines, handles and checkerboards.

**Implementation**
Keep `combine()` for Original size: horizontal W = sum widths + gap*(n-1) + 2*padding, H = max heights + 2*padding; vertical analog. Auto-fit, grid and collage geometry live in `combineGeometry.ts` and drive both preview and export. Validate output dimensions/pixels before canvas allocation. Draw in order with the same placement math. Decode serially; cache preview bitmaps; do not re-encode during pointer moves.

**Acceptance**
Given 100×50 and 60×80, gap 10, padding 5, Original horizontal → 180×90; vertical → 110×150. 800×400, 300×600 and 200×200 Original horizontal → 1300×600; vertical → 800×1200. Auto-fit height 200 → 700×200; width 200 → 200×700. Grid and collage include every image. Transparent background preserved in PNG and flattened for JPEG. Bounds/caps, remove to one item disables process; invalid settings disable download; valid output decoded.

## 7. Sign & Watermark Image — /watermark-image

**Purpose:** Provide two distinct visual-overlay modes on one page: Watermark (original behavior) and Sign (place the user's own or authorized handwritten/typed signature on one or more images). An image signature is a visible raster overlay, not a cryptographic digital signature, identity verification, or proof of consent. Do not claim legal validity or legal/IP protection. Never offer tools for imitating another person's signature, fabricating authorization or removing existing signatures/watermarks.

Use a simple accessible segmented control or tabs: Watermark / Sign. Preserve original watermark features below, add the separate Sign functionality as specified in Section 7B. Use the same target image session, local preview and bounded batch/export engine; switching modes must safely reset or isolate inapplicable settings and stale result previews. Do not combine multiple overlay modes in one operation unless separately requested in future.

### 7A. Watermark mode (existing specification)

**Controls**
- 1–20 input images; choose Text or Logo (one at a time).
- Text: input plain text with length cap (e.g. 120 characters), local font (system sans preferred), color, relative font size, opacity 0–100%. Logo: one validated local JPG/PNG/WebP, size as percentage of source width, retain logo aspect ratio, opacity. Support at least 9 position presets (3×3) and edge margin as a percentage; optional numeric x/y or drag only if accessible and correctly mapped. Preview first image and allow selection of batch preview if useful.
- Bounds check watermark; shrink to fit or display clear warning when too large rather than clipping unintentionally. Default bottom-right with sensible margin and semitransparent style. Reset settings; choose output format where supported, export without changing dimensions.
- Output dimensions and per-file preview/download; original remains unchanged.

**Implementation**
Draw source oriented pixels on full-size output canvas. Compute font/logo size relative to source width and margin relative to shorter edge so placement is consistent across batch and different ratios. Use text measurement and actual baseline/bounds, guard long text on narrow image. Draw with save/restore and globalAlpha isolated from source draw. For alpha-capable output preserve source transparency; logo itself may be transparent. Handle transparent JPEG background per shared contract. Watermark preview may be downscaled but exports original-relative positions. Use literal text rendering, no HTML injection. Do not persist watermark text or image.

**Acceptance**
Text and logo rendered visibly in expected relative region on synthetic image. Output dimensions match oriented source, unwatermarked regions remain identical for lossless output, opacity 0 leaves pixels unchanged, opacity 100 shows watermark. Batch differently sized images, top-left/bottom-right/center, long text, logo alpha and invalid logo handled. Download bytes valid and preview consistent.

### 7B. Signature mode — visual signing of local images

**Purpose:** Place a user-created or user-authorized signature on one or several images without uploading the images or the signature to any server. Use Canvas API, Pointer Events and shared compositing helpers; do not depend on OpenCV.js for ordinary signing. No PKI, certificates, audit trails, document workflow, identity authentication, signature recognition, signature cloning, PDF signing service or legal verification.

**Inputs and controls**
- Target images: 1–20 supported raster files under existing per-image and aggregate limits. Show a thumbnail/list; select target for preview. Each target has its own oriented width/height and retains original resolution on export.
- Signature creation modes: **Draw** using mouse/touch/stylus; **Upload** one supported local JPG/PNG/WebP signature; **Type** text using a small set of local/system font styles. Show one active source at a time; validate nonblank signature and limit typed string length (e.g. 80 characters). No cloud fonts or signature templates based on real people. Render text as literal text, not HTML.
- Draw mode: responsive drawing pad with transparent backing and clear visible contrast; pointer capture and pointercancel handling, touch-action restricted to pad, brush color and thickness, undo last stroke, clear, retry, confirmation/use signature. Account for device pixel ratio and normalized coordinates on resize without clearing existing drawing. Single taps may produce a dot; blank pad must be invalid. Use a keyboard-accessible alternative via Type or Upload; pad instructions and controls clearly labeled.
- Upload mode: preview an approved signature file; optional white/solid paper background cleanup via shared Canvas color/alpha helper. Default preserve original uploaded pixels and alpha. Never discard background automatically without opt-in. Use color sampling/default white, adjustable tolerance and preview; separate option to remove near-white everywhere (including holes/loops) specifically for dark ink on light paper versus edge-connected removal for general image subjects. Warn pale strokes and shadows can be lost; show before/after and undo/reset. Do not attempt to decipher, alter or reproduce another person's signature.
- Type mode: input plain text, available local font style, ink color and optional size; render using Canvas and safe measurement/bounds. Label clearly as a typed visual signature, not verified signature.
- After selecting signature, support a transparent signature asset preview and trim excess empty alpha bounds safely with a small margin if desired. Never accidentally crop visible ink. If all pixels become transparent, reject with actionable warning and allow restore/adjust.
- Placement: default bottom-right; 9 position presets (3×3), relative scale (% of target width with aspect ratio preserved), opacity (default 100%), margin, and drag positioning plus precise manual X/Y or equivalent keyboard controls. Preview exact final position on selected image. Optional rotation only if tested; no mandatory extra design editor. Bounds and scale guard prevent unintentionally clipped signature. When selected asset changes, preserve sensible positioning or clearly reset.
- Batch signing: same signature applied to each target, with documented relative placement and size (normalized coordinates or anchor presets) so different aspect ratios behave predictably. If per-image override implemented, show clear per-file state; otherwise same placement rule for all with preview available for each. Do not silently stretch signature.
- Original target stays unchanged; signed output uses original oriented dimensions and default supported target format where appropriate. Retain alpha for PNG/WebP; explicit background if exporting transparent target to JPEG. Show actual type/size/dimensions, individual downloads and ZIP if existing shared ZIP implementation permits. Use a safe suffix such as -signed; do not include signature text in filename. Reset/route exit clears signature and images.

**Implementation**
- Draw a bounded offscreen/local transparent raster from pointer strokes; map CSS/pointer coordinates to backing canvas using its client rect and device pixel ratio, clamp to drawing bounds. Keep stroke vectors or immutable bounded checkpoints only in session memory for undo; enforce limits to prevent heap growth. Crop to nonzero alpha bounds with safe padding or use fixed canvas, then render signature to target with Canvas drawImage. For Type use measured text metrics; for Upload decode as a separate validated raster under a tighter limit (e.g. 4 MP/2048 px per side, 5 MB), downsample on explicit request if outside limits. No data URLs or storage for signatures except temporary bounded conversion if necessary for encoding.
- Background cleanup: operate on a fresh copy of RGBA data, calculate distance to sampled paper color, generate soft foreground alpha mask using bounded thresholds and feather transition; multiply by original alpha, do not increase original alpha. Preserve ink pixels and color as much as possible. Do not promise true deskew/shadow removal. Handle transparent inputs and preview threshold changes without destructively editing the source.
- Use full target image canvas with original orientation, draw target first, then transformed signature with isolated save/restore and globalAlpha, matching scaled preview math. Account for display letterboxing and pointer positions; export source-size output, not UI screenshots. No overdraw outside chosen bounds unless user explicitly requests clipping; resizing invalid values blocked.
- User must own or have authorization to apply the signature. Include short visible note near controls: "Add a visual signature to images you are authorized to sign. This does not create a cryptographically verified digital signature." Add appropriate use/authority clarification in Terms draft. Never claim the tool makes a document signed or legally binding by itself.
- Treat signature as sensitive, even when target image is not. Never collect signature pixels, strokes, text, identifier or filenames in logs, request payloads, analytics, cookies, local/session storage, IndexedDB, URLs or error telemetry. Do not persist as a reusable signature profile. Revoke object URLs and dispose of canvases/typed arrays on clear, replace, completion where possible and unmount. Do not enable ads on sensitive signing surfaces unless privacy is separately reviewed; existing launch no-ads rule remains.

**Acceptance**
- Draw with mouse and touch-like Pointer Events; visible stroke exports as transparent image asset; DPR/resizing and undo/clear work without clipping, stretching or phantom strokes. Blank pad, blank typed input, transparent asset and corrupt/unsupported upload reject gracefully. Pointercancel does not leave UI stuck. Type and Upload usable without dragging.
- Upload a synthetic dark stroke on white; opt-in cleanup removes paper within chosen tolerance and preserves dark strokes, interior loops transparent, no increase of existing alpha. Original source bytes unchanged; invert/undo/reset restore source preview. Test dark/colored and partially transparent input; pale ink warnings honest.
- Apply known test signature to 400×200 target. At default bottom-right it appears inside correct margin; center/top-left and manual positioning match expected output pixels. Test opacity 0 and 100; unaffected lossless pixels remain unchanged. Drag mapping matches full-res result under responsive layout/letterbox. Target output dimensions and orientation unchanged.
- Batch sign 2+ mixed-aspect targets; relative position/margins/scale correct and no cross-file state corruption. Downloads valid MIME/signature/dimensions, safe names, correct per-file results; ZIP if supported. Cancel/reset while processing ignores stale output; opening another tool releases assets. Switching watermark/sign does not accidentally apply previous overlay.
- Test keyboard navigation and touch/numeric placement, mobile viewport, corrupt and oversized inputs, no network transfer of target/signature/personal data, no storage persistence, no raw signature content in any Umami event. Tests use generated fictitious strokes only. Watermark tests in 7A must still pass.

## 8. Background Remover — /remove-background

**Purpose:** Remove an image background automatically using an on-device U²-NetP model via WebAssembly, or manually by matching a solid/uniform background colour with Canvas, generating a transparent image or replacing the removed area with a solid colour, custom image or blur. Browser-local processing only; no third-party inference, external API, paid endpoint, Supabase, server, permanent image storage or user registration. Do not promise perfect one-click cutouts for arbitrary photos.

**Supported workflows**
- **Color removal (required):** user picks a background color from image preview or via color input. Optionally suggest a color from corners/edges if consistent; label as suggestion, not subject detection. Scope selector: "Connected to edges / selected background" (default, protects similar-colored objects not connected to border) and "All matching pixels" (explicit, useful for uniform backgrounds/paper cleanup, warn may remove subject colors). If click seed is inside image, allow explicit seed-connected removal, clearly preview affected area. Provide adjustable color tolerance and edge softness/feather radius; reset and undo all adjustments.
- **Guided selection (conditional enhancement):** use interactive rectangle and/or foreground/background strokes with OpenCV.js if the selected pinned build actually exposes a suitable supported segmentation method (e.g. GrabCut) and passes performance/static hosting tests. Show before/after mask and user corrections. Do not advertise GrabCut if unavailable; do not pass off color thresholding as AI. If advanced method infeasible, release required color modes plus manual mask brush, and record omission/limitations. User-assisted edge corrections are essential for complex scenes; never call this automatically identifies all subjects.
- **Manual refine (required):** erase/restore brush edits on mask via pointer gestures, adjustable brush size, undo last edit/reset; use keyboard accessible mode controls and numeric input/seed selection alternative, instructions and clear cursor. Provide mask preview or overlay switch with a checkerboard transparency preview. Apply edits to mask, not original pixels, so restore can recover actual original opacity. Keep bounded stroke history; confirm reset.
- **Output background:** choose Transparent (PNG default; WebP only if verified alpha support), or Replace color (explicit color picker; opaque output; JPEG/WebP/PNG as supported). If user selects a lossy format without alpha, require visible background selection; never show fake transparency. Preview original/result toggle or side by side as space permits. Retain oriented original dimensions unless user explicitly chooses downsize because cap applies. Output name suffix -background-removed (or -background-replaced), actual format/size/dimensions, Download and Reset.
- Single image at launch; no batch background removal (memory/performance and UX tradeoff). Accept shared JPEG/PNG/WebP still-image baseline with alpha preexisting. No arbitrary URL imports, tiny "hair-perfect" or "transparent quality guaranteed" promises, no watermark-removal capability.

**Canvas implementation approach (required)**
1. Decode validated input, normalize EXIF orientation and create an in-memory bounded ImageData representation. Sample selected RGB/RGBA from actual oriented pixel coordinates, account for preview letterbox/dpr/fit and clamp click to image; never sample empty UI padding. Use source RGB (with declared color space) for a stable normalized color distance, define threshold/tolerance units clearly. Treat originally fully transparent pixels appropriately (ignore for picking or already transparent). Prefer squared Euclidean RGB initially (or documented perceptual color mapping only if tested); clamp thresholds. Tolerance slider is understandable and deterministic; no black-box inference.
2. Generate color candidate mask. Global mode marks matching pixels anywhere; connected mode uses flood fill through eligible pixels from image border and/or explicit seed(s) (define behavior and choose 4- or 8-connectivity consistently). Use iterative queue/stack with typed arrays or bounded scanline fill, no recursive per-pixel call stack. Avoid queue memory proportional to multiple full buffers unnecessarily. Protect disjoint foreground regions sharing background color by default connected mode; user can opt in to global removal or add/remove seed. Keep a foreground mask as alpha [0,255] or normalized [0,1] clearly defined. Include zero tolerance exact match behavior and very high tolerance warnings if all becomes transparent.
3. Optional bounded soft edge transition (color-based soft threshold, mask blur/morphology or distance feather) produces partial alpha only near intended boundary. Do not indiscriminately remove semitransparent foreground or blur RGB image. Compose final alpha = original alpha × foreground mask (normalized), and preserve original RGB for surviving pixels. For replacement, alpha-composite foreground onto chosen solid RGB and output opaque canvas. For blur replacement, blur the untouched original in a worker with clamped edges and alpha-weighted colour, use the same code for preview (intensity scaled to preview size) and export, and never rely on `CanvasRenderingContext2D.filter`. Opaque sources stay opaque and existing transparency is kept. If the blur fails, save nothing and report it. Brush edits adjust foreground mask locally and restore original image alpha when mask recovered.
4. Keep one source of truth for settings and mask. Downsample preview when needed but final export must be full resolution under limits; map normalized coordinates and replay/regenerate mask deterministically for full resolution or explicitly display/export downscaled output when resource budget requires. Rather than applying low-res mask blindly with poor edges, regenerate or resample with documented quality limitations. Recompute when settings change deliberately/debounced; preserve user corrections or explicitly reset with feedback. No silent destructive changes.
5. Execute CPU-intensive mask calculation using a web worker/OffscreenCanvas where available (no required host cross-origin isolation; use single-threaded WASM if optional OpenCV.js needs it). Tested cooperative/chunked fallback if worker unavailable, progress/loading during work, cancel/stale job guard. Transfer typed buffers where safe, avoid unnecessary deep copies. Use central caps stricter than shared maximum for background removal (initial suggested ≤8 MP, ≤4096 side, benchmark mobile before adjusting; validate pixel/dimension/output allocations in advance). Preview downsample and allow explicit lower-resolution processing for larger images; don't silently downscale. Release allocations, worker, temporary object URLs and source references on reset/unmount.
6. Export from actual processed output canvas using common encoder verification. Preserve the original image at all times. No per-pixel data logging or analytics. If all foreground removed, mark result empty and warn/remove download disabled until user confirms intended behavior; if no match, report no background removed rather than false success.

**Optional OpenCV.js guided mode — feasibility gate**
- Choose a pinned maintained, commercially compatible OpenCV.js build and verify software license/distribution notices (including bundled WASM/assets). Confirm actual `cv.grabCut` or alternative required APIs in selected build; do not assume native C++ API exported in JS. No AI model/weights, native Node modules, GPU requirement or remote script. Verify Nuxt SSR guard, client-only lazy-loading, exact local asset path/static routes, WASM loading on host and compatibility without special cross-origin isolation. Keep load/error/fallback UI. Do not download OpenCV.js when visiting homepage, signature or other tools. Host verified version locally if size and terms permit; record asset size and avoid huge artifacts/host file limits; if can't fit within static host constraints, omit guided mode.
- For GrabCut-like workflow: initialize from rectangle or foreground/background strokes; transform oriented RGB/RGBA to expected color space/type, maintain mask classes distinguishing definite/probable foreground/background, refine via limited iterations. Only show "guided" UI and do not claim automatic semantic segmentation. Keep thresholds and iterations capped, test on representative synthetic and licensed complex fixture. Convert resulting mask to foreground alpha, preserve original alpha, support manual correction and replacement output from Canvas pipeline.
- Ensure every allocated `cv.Mat`, mask/model/temp buffer deleted in finally on success, failure or cancellation where possible; terminate worker when resetting long work. Do not grow Emscripten heap across repeated runs. Advanced controls disabled with actionable message if unsupported, initialization error or resource limit; baseline color/manual tools remain usable.
- If native-style semantics/quality cannot be realized within reasonable mobile time/memory, do not implement a server or ML fallback. Record measured results and why guided mode omitted in implementation report. Required color removal and manual refinement must still pass and be marketed accurately.
- Consult official docs for selected version: https://docs.opencv.org/4.x/d0/d84/tutorial_js_usage.html and Canvas ImageData documentation at https://developer.mozilla.org/en-US/docs/Web/API/ImageData. Use actual verified browser functions, not guessed API names.

**Acceptance tests (required baseline)**
- Synthetic red or colored foreground on uniform white: selecting white with low tolerance removes only background, target dimensions/foreground RGBA correct. Test exact match, near-color tolerance, soft boundary alpha, transparent input (original alpha not increased), zero matching/all matched feedback, reset/reprocessing from pristine source, actual transparent PNG and replacement with selected solid background.
- Test same-color enclosed foreground island/disconnected patch: border-connected mode keeps island while global explicitly removes it; custom seed removes intended connected region and leaves unrelated candidates. No recursion overflow or pixel index wrap across row boundaries; 4/8-connectivity behavior matches documented choice.
- Manual erase/restore at known coordinates: output mask updates correct pixels, restored pixels use original alpha, undo/reset works; touch/keyboard alternatives and normal browser scroll accessible. Preview-to-output coordinate scaling and letterboxing correct for orientation fixture. Verify feather limited to intended boundary and output doesn't introduce opacity where source was transparent.
- Single input only, corrupt/animated/unsupported/oversized image errors actionable; bounded allocation/worker cancellation/stale result; if explicit downsize selected, displayed result dimensions match actual. Repeated run/reset no unbounded retained buffers, no browser crash at safe test sizes. Complex gradient/shadow/hair fixture: honest limited output and ability to refine, no quality guarantee. If guided mode included, tests for selection rectangle/strokes, nontrivial segmentation mask, resource release, unsupported build and lazy-load behavior.
- Validate downloaded PNG/WebP actual signature, dimensions, decoded alpha, replacement opaque JPG/PNG correct pixels within tolerance; no faux checkerboard encoded into transparent result. Test clear/remove and reopen; existing compressor etc. remain functional. OpenCV/WASM assets if used same-origin local static resources, no image-related uploads/third-party API calls or model downloads. Umami payload only allowlisted route/events without colors, masks, filenames, dimensions, selected coordinates or image bytes.
- Run complete lint/typecheck/unit/browser/static generation and mobile/desktop regression; report actual performance observations, browser support and any optional guided mode omitted. Never mark untested advanced behavior complete. Owner reviews once finished.

**Related tools:** Cropper, Image Converter (format/transparency), Sign & Watermark (shared paper cleanup for signatures), Image Resizer (resource-limited large inputs). Only baseline color/guided capabilities that actually ship and pass tests should appear in homepage, SEO metadata, examples and Privacy Policy. No additional landing pages.
