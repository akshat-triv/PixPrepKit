export interface PageCopy {
  title: string
  description: string
  h1?: string
}

export const pages: Record<string, PageCopy> = {
  '/': {
    title: 'Free Online Image Tools — PixPrepKit',
    description: 'Compress, resize, convert, crop and prepare images in your browser. Files stay on your device.',
  },
  '/compress-image': {
    title: 'Compress Images Online to a Target Size — PixPrepKit',
    description: 'Reduce JPG, PNG or WebP size, including a 100 KB maximum. Processing stays in your browser.',
  },
  '/resize-image': {
    title: 'Resize Images Online by Pixels or Percent — PixPrepKit',
    description: 'Change image width, height or percentage, including batches. Files stay on your device.',
  },
  '/convert-image': {
    title: 'Convert Images Online: JPG, PNG, WebP — PixPrepKit',
    description: 'Convert still JPG, PNG and WebP files. Transparent images need a fill when saving as JPEG.',
  },
  '/crop-image': {
    title: 'Crop Images Online by Size or Aspect Ratio — PixPrepKit',
    description: 'Crop with pixels, ratios, rotation and flips. The original file stays unchanged.',
  },
  '/image-to-pdf': {
    title: 'Convert Images to PDF Online — PixPrepKit',
    description: 'Place one or more images on PDF pages with size, orientation and margins.',
  },
  '/combine-images': {
    title: 'Combine Images Side by Side or Vertically — PixPrepKit',
    description: 'Join images horizontally or vertically with gap, padding and alignment.',
  },
  '/watermark-image': {
    title: 'Sign and Watermark Images Online — PixPrepKit',
    description: 'Add text, a logo or an authorized visual signature. This is an image overlay, not a verified digital signature.',
  },
  '/remove-background': {
    title: 'Remove Solid Image Backgrounds — PixPrepKit',
    description: 'Match a background color from the edges, a click or the whole image, then export PNG or a solid fill.',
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
