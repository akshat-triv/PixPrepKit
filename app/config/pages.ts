export interface PageCopy {
  title: string
  description: string
  h1?: string
  /** Structured-data overrides. Defaults come from the tool registry and usePageSeo. */
  appName?: string
  browserRequirements?: string
}

export const OG_IMAGE = {
  path: '/og.png',
  width: 1200,
  height: 630,
  type: 'image/png',
  alt: 'PixPrepKit illustration: photo prints, a citrus sample and the words Image tools, made simple. Free, fast, and private. Right in your browser.',
} as const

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
  },
  '/resize-image': {
    title: 'Resize Images Online by Pixels or Percent — PixPrepKit',
    description: 'Resize images by pixels or percent in your browser. Keep aspect ratio, edit up to 20 files, and download without uploading photos.',
  },
  '/convert-image': {
    title: 'Convert Images Online: JPG, PNG, WebP — PixPrepKit',
    description: 'Convert still JPG, PNG and WebP files in your browser. Transparent images get a fill color when you save as JPEG.',
  },
  '/crop-image': {
    title: 'Crop Images Online by Size or Aspect Ratio — PixPrepKit',
    description: 'Crop images by pixels or aspect ratio, then rotate or flip. Editing happens in your browser and the original file stays unchanged.',
  },
  '/image-to-pdf': {
    title: 'Convert Images to PDF Online — PixPrepKit',
    description: 'Turn one or more photos into a PDF in your browser. Choose page size, orientation and margins. Files stay on your device.',
  },
  '/combine-images': {
    title: 'Combine Images Side by Side or Vertically — PixPrepKit',
    description: 'Join images side by side, vertically, in a grid or collage in your browser. Auto-fit sizes, set gap and padding, then download the combined image.',
  },
  '/watermark-image': {
    title: 'Sign and Watermark Images Online — PixPrepKit',
    description: 'Add text, a logo or an authorized visual signature in your browser. This overlay is not a verified digital signature.',
  },
  '/remove-background': {
    title: 'Free AI Background Remover Online — PixPrepKit',
    description: 'Remove image backgrounds automatically with AI or manually by colour. Create transparent PNG and WebP images for free, directly in your browser. No uploads required.',
    appName: 'AI Background Remover — PixPrepKit',
    browserRequirements: 'Requires a modern browser with JavaScript and Canvas. Automatic AI removal also requires WebAssembly.',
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
