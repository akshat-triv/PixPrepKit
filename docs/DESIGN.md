# Approved visual reference

The canonical visual is reference/approved.html. It opens directly and is never included in .output/public. The longer Studio-style concept from early design discussions is obsolete. The Nuxt homepage is already implemented. Preserve its default appearance, text, interactions, route order and both themes.

## Anatomy

- Header with the orange aperture mark, PixPrepKit wordmark, compact Tools popover, How it works dialog and theme switch. Mobile retains the icon menu and moves help into it.
- Centered two-line heading “Image tools, made simple.”, orange final stop, single supporting line and a dark Open image button with an upload glyph. Keep the line break after the comma. The desktop drop hint hides on touch widths.
- Left print stack with a mountain in front and ocean behind. Activate to cycle through photos. Right mandarin on a transparency checkerboard with a blue transform box, four handles and pointer. Activate to switch the sample background. Artwork moves slightly with a mouse and respects reduced motion. No idle animation, model or particle dependency.
- All tools heading, icon-only segmented grid/list control, exactly eight cards and a quiet legal footer. Use the supplied 3D icons in the shipped order. No extra highlights, popular badges, signup panels, advertising placeholders or statistics.

## Dimensions and colors

Read app/assets/main.scss for exact values before touching CSS. Keep DM Sans regular/bold local. The light defaults use #fbfbfa canvas, #181818 ink, #656569 muted ink, #fff cards, #e4e4e2 edges and #ff5b24 accent. Preserve the dark tokens. The wide container caps at 1140px, header at 84px, hero minimum at 425px and cards use 21px corners with 16px gaps. The heading scales from 4.35rem through 6.1vw to 5.55rem before responsive overrides. Preserve widths 1150, 1000, 760, 600, 390 and 355 in descending CSS order. Four cards per row above 1000px, two below, or a single compact list on request. Test 320px independently.

## Parity checks

1. Verify static generation, then run npm run test:e2e -- --grep "approved homepage". Playwright serves the frozen original only in test mode. It compares the bounding rectangles of major elements in the same browser within two CSS pixels at 320, 390, 768 and 1348px.
2. The pixel checks compare full-page screenshots and allow up to 0.5% changed pixels at a channel tolerance of 12. Screenshots are attached to failing reports. These checks cannot detect all visual differences. Check color, photo fidelity, text wrapping, hover, focus, reduced motion, and dark mode. Ensure no flash of large unstyled imagery or outward horizontal scrolling. Do not weaken the tolerance to hide a layout shift.
3. Keep alternate theme and list choices in pix-theme and pix-view. Start with light and grid on a fresh visit. The checkerboard belongs to the UI and must never appear in exported pixels.
4. Keep individual tool pages quiet. Reuse existing preview, settings, button, note, form and text styles. Include only controls relevant to the active operation. Keep the main file action near the top. Preserve tap targets, labels and focus states.

The original is for visual comparison. The product behavior for finished editors is specified in TOOL-SPECS.md. In particular, the original demo's single-file tools, global color eraser, simple PDF and watermark handling are intentionally incomplete.
