export interface PageCopy {
  title: string
  description: string
  h1?: string
  steps?: string[]
  example?: string
  limits?: string
  faqs?: { q: string; a: string }[]
}

export const pages: Record<string, PageCopy> = {
  '/': {
    title: 'Free Online Image Tools — PixPrepKit',
    description: 'Compress, resize, convert, crop and prepare images in your browser. Files stay on your device.',
  },
  '/compress-image': {
    title: 'Compress Images Online to a Target Size — PixPrepKit',
    description: 'Reduce JPG, PNG or WebP size, including a 100 KB maximum. Processing stays in your browser.',
    steps: ['Open one or more still images.', 'Choose quality or a maximum size such as 100 KB.', 'Download the new files and keep your originals.'],
    example: 'A 100 KB target means no more than 100,000 bytes. If that budget cannot be met, the tool reports that the target was not met.',
    limits: 'Lossy JPEG or WebP export can change appearance. PNG stays lossless. Large batches may exceed device memory.',
    faqs: [
      { q: 'Does 100 KB mean exactly 100,000 bytes?', a: 'It means a maximum of 100,000 bytes. The downloaded file can be smaller.' },
      { q: 'Are files uploaded?', a: 'No. Compression runs in your browser.' },
    ],
  },
  '/resize-image': {
    title: 'Resize Images Online by Pixels or Percent — PixPrepKit',
    description: 'Change image width, height or percentage, including batches. Files stay on your device.',
    steps: ['Open a still image.', 'Choose pixels, percent, fit or stretch.', 'Download a copy at the displayed size.'],
    example: 'A 400 × 200 image at 50% becomes 200 × 100 when aspect ratio is kept.',
    limits: 'Resizing does not add new detail. Stretch can change proportions if you choose it.',
  },
  '/convert-image': {
    title: 'Convert Images Online: JPG, PNG, WebP — PixPrepKit',
    description: 'Convert still JPG, PNG and WebP files. Transparent images need a fill when saving as JPEG.',
    steps: ['Open a supported still image.', 'Choose JPG, PNG or WebP.', 'Pick a fill color if a transparent image is saved as JPEG.'],
    example: 'A transparent PNG converted to JPEG uses the chosen background color and becomes opaque.',
    limits: 'HEIC and animated files are not supported. The encoder is checked before download.',
  },
  '/crop-image': {
    title: 'Crop Images Online by Size or Aspect Ratio — PixPrepKit',
    description: 'Crop with pixels, ratios, rotation and flips. The original file stays unchanged.',
    steps: ['Open one image.', 'Set the crop box, ratio, rotation or flip.', 'Download the cropped copy.'],
    example: 'A 40 × 20 quadrant image cropped to 20 × 10 from the origin keeps the top-left pixels.',
    limits: 'Changing rotation or flip resets the crop and shows a message.',
  },
  '/image-to-pdf': {
    title: 'Convert Images to PDF Online — PixPrepKit',
    description: 'Place one or more images on PDF pages with size, orientation and margins.',
    steps: ['Add still images in the order you want.', 'Choose page size, orientation and margins.', 'Download one PDF after every page is valid.'],
    example: 'A 400 × 200 image on a landscape letter page keeps its aspect ratio inside the margins.',
    limits: 'A corrupt page blocks export. Very large batches can exceed memory.',
  },
  '/combine-images': {
    title: 'Combine Images Side by Side or Vertically — PixPrepKit',
    description: 'Join images horizontally or vertically with gap, padding and alignment.',
    steps: ['Add two or more images.', 'Choose direction, gap, padding and alignment.', 'Download the combined image.'],
    example: 'Two images of 100 × 50 and 60 × 80 with a 10 px gap keep their original sizes unless you choose otherwise.',
    limits: 'Transparent output needs PNG or WebP. JPEG uses the chosen background.',
  },
  '/watermark-image': {
    title: 'Sign and Watermark Images Online — PixPrepKit',
    description: 'Add text, a logo or an authorized visual signature. This is an image overlay, not a verified digital signature.',
    steps: ['Open the target images.', 'Choose Watermark or Sign.', 'Place the overlay and download a copy.'],
    example: 'Opacity 0 leaves a lossless PNG unchanged. A typed signature is drawn as text on the image.',
    limits: 'Only sign images you are authorized to sign. Paper cleanup is optional and can remove pale strokes.',
  },
  '/remove-background': {
    title: 'Remove Solid Image Backgrounds — PixPrepKit',
    description: 'Match a background color from the edges, a click or the whole image, then export PNG or a solid fill.',
    steps: ['Open one still image.', 'Pick the background color and selection mode.', 'Refine with the brush if needed, then download.'],
    example: 'A white island inside a red ring stays in edge mode and is removed in all-matching-pixels mode.',
    limits: 'This is color matching, not subject recognition. Images above 4096 px per side or 8 megapixels are rejected.',
  },
  '/privacy-policy': {
    title: 'Privacy Policy — PixPrepKit',
    description: 'How PixPrepKit processes images in your browser, stores preferences and handles analytics.',
  },
  '/terms-of-use': {
    title: 'Terms of Use — PixPrepKit',
    description: 'Terms for using PixPrepKit image tools, including ownership, acceptable use and limitations.',
  },
}
