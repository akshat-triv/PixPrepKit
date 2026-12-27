export interface PageOgImage {
  path: string
  alt: string
}

export interface PageCopy {
  title: string
  description: string
  h1?: string
  /** Structured-data overrides. Defaults come from the tool registry and usePageSeo. */
  appName?: string
  browserRequirements?: string
  ogImage?: PageOgImage
}

export const OG_IMAGE = {
  path: '/og.png',
  width: 1200,
  height: 630,
  type: 'image/png',
  alt: 'PixPrepKit illustration: photo prints, a citrus sample and the words Image tools, made simple. Free, fast, and private. Right in your browser.',
} as const

export function pageOgImage(path: string) {
  const custom = pages[pageKey(path)]?.ogImage
  return custom ? { ...OG_IMAGE, ...custom } : OG_IMAGE
}

const FILE_PATH = /\.[a-z0-9]+$/i

export function pageKey(path: string) {
  if (!path) return '/'
  const clean = path.split('?')[0]!.split('#')[0]!.replace(/\/+$/, '')
  return clean || '/'
}

export function publicPath(input: string) {
  if (!input) return '/'
  if (input.startsWith('#') || input.startsWith('mailto:') || input.startsWith('tel:') || /^[a-z][a-z0-9+.-]*:/i.test(input) || input.startsWith('//'))
    return input

  const hashIndex = input.indexOf('#')
  const hash = hashIndex === -1 ? '' : input.slice(hashIndex)
  const withoutHash = hashIndex === -1 ? input : input.slice(0, hashIndex)
  const queryIndex = withoutHash.indexOf('?')
  const query = queryIndex === -1 ? '' : withoutHash.slice(queryIndex)
  let path = (queryIndex === -1 ? withoutHash : withoutHash.slice(0, queryIndex)).replace(/\/{2,}/g, '/')
  if (!path.startsWith('/')) return input

  const leaf = path.split('/').pop() || ''
  if (path !== '/' && (FILE_PATH.test(leaf) || path.startsWith('/_nuxt/') || path.startsWith('/assets/')))
    return path + query + hash

  if (path !== '/' && !path.endsWith('/')) path += '/'
  return (path || '/') + query + hash
}

export const pages: Record<string, PageCopy> = {
  '/': {
    title: 'Free Online Image Tools — PixPrepKit',
    description: 'Free image tools that run in your browser. Compress, resize, convert, crop, combine, sign and remove backgrounds. Files stay on your device.',
  },
  '/compress-image': {
    title: 'Compress Images Online to a Target Size — PixPrepKit',
    description: 'Compress JPG, PNG or WebP in your browser, including a 100 KB maximum. Processing stays on your device, with no account required.',
    ogImage: {
      path: '/og/compress-image.png',
      alt: 'PixPrepKit Compress Image tool card showing a photo compressed from 2.4 MB to 98 KB with a 100 KB target size bar.',
    },
  },
  '/resize-image': {
    title: 'Resize Images Online by Pixels or Percent — PixPrepKit',
    description: 'Resize images by pixels or percent in your browser. Keep aspect ratio, edit up to 20 files, and download without uploading photos.',
    ogImage: {
      path: '/og/resize-image.png',
      alt: 'PixPrepKit Resize Image tool card showing a photo resized from 1920 by 1080 pixels to 1200 by 675 pixels with locked aspect ratio.',
    },
  },
  '/convert-image': {
    title: 'Convert Images Online: JPG, PNG, WebP — PixPrepKit',
    description: 'Convert still JPG, PNG and WebP files in your browser. Transparent images get a fill color when you save as JPEG.',
    ogImage: {
      path: '/og/convert-image.png',
      alt: 'PixPrepKit Convert Image tool card showing PNG and WebP photo cards with JPG, PNG and WebP format options.',
    },
  },
  '/crop-image': {
    title: 'Crop Images Online by Size or Aspect Ratio — PixPrepKit',
    description: 'Crop images by pixels or aspect ratio, then rotate or flip. Editing happens in your browser and the original file stays unchanged.',
    ogImage: {
      path: '/og/crop-image.png',
      alt: 'PixPrepKit Crop Image tool card showing a 16:9 rule-of-thirds crop frame over a photo.',
    },
  },
  '/image-to-pdf': {
    title: 'Convert Images to PDF Online — PixPrepKit',
    description: 'Turn one or more photos into a PDF in your browser. Choose page size, orientation and margins. Files stay on your device.',
    ogImage: {
      path: '/og/image-to-pdf.png',
      alt: 'PixPrepKit Image to PDF tool card showing stacked A4 PDF pages containing photo prints.',
    },
  },
  '/combine-images': {
    title: 'Combine Images Side by Side or Vertically — PixPrepKit',
    description: 'Join images side by side, vertically, in a grid or collage in your browser. Auto-fit sizes, set gap and padding, then download the combined image.',
    ogImage: {
      path: '/og/combine-images.png',
      alt: 'PixPrepKit Combine Images tool card showing four photos arranged in a 2 by 2 grid collage.',
    },
  },
  '/watermark-image': {
    title: 'Sign and Watermark Images Online — PixPrepKit',
    description: 'Add text, a logo or an authorized visual signature in your browser. This overlay is not a verified digital signature.',
    ogImage: {
      path: '/og/watermark-image.png',
      alt: 'PixPrepKit Sign and Watermark tool card showing a photo with a diagonal text watermark and a visual signature overlay.',
    },
  },
  '/remove-background': {
    title: 'Free AI Background Remover Online — PixPrepKit',
    description: 'Remove image backgrounds automatically with AI or manually by colour. Create transparent PNG and WebP images for free, directly in your browser. No uploads required.',
    appName: 'AI Background Remover — PixPrepKit',
    browserRequirements: 'Requires a modern browser with JavaScript and Canvas. Automatic AI removal also requires WebAssembly.',
    ogImage: {
      path: '/og/remove-background.png',
      alt: 'PixPrepKit Remove Background tool card showing a citrus cutout on a transparent checkerboard with an on-device AI badge.',
    },
  },
  '/about': {
    title: 'About PixPrepKit — Free Online Image Tools',
    description: 'Learn about PixPrepKit, a collection of free, privacy-focused image tools built and maintained by Akshat Trivedi. Your images are processed in your browser.',
  },
  '/privacy-policy': {
    title: 'Privacy Policy — PixPrepKit',
    description: 'How PixPrepKit processes images in your browser, stores preferences and handles analytics. Edited files stay on your device.',
  },
  '/terms-of-use': {
    title: 'Terms of Use — PixPrepKit',
    description: 'Terms for using PixPrepKit image tools, including ownership, acceptable use and limitations.',
  },
}
