/** Shared Image to PDF defaults, layout, margin validation and copy. */
import { convertFriendlyUploadError } from './convert'
import { pageBox, type Size } from './image-math'

export const PDF_MAX_PAGES = 20

export const PDF_DEFAULTS = {
  paper: 'a4',
  orientation: 'auto',
  marginMm: 10,
  marginText: '10',
} as const

export type PdfPaper = 'a4' | 'letter' | 'fit'
export type PdfOrientation = 'auto' | 'portrait' | 'landscape'

export const PDF_COPY = {
  marginNegative: 'Margin cannot be negative.',
  marginInvalid: 'Enter a valid margin in millimetres.',
  marginExcessive: 'This margin is too large for the selected page size.',
  fitHelper: 'Page size and orientation automatically match each image.',
  whitePage: 'Pages use a white background.',
  maxPages: 'You can add up to 20 images.',
} as const

export interface PdfPageLayout {
  pageWidth: number
  pageHeight: number
  imageX: number
  imageY: number
  imageWidth: number
  imageHeight: number
  margin: number
}

export type MarginParse =
  | { ok: true; value: number }
  | { ok: false; empty: boolean; message: string }

const MARGIN_NUMBER = /^-?(?:\d+\.?\d*|\.\d+)$/

export function countLabel(count: number, singular: string, plural = singular + 's') {
  return count + ' ' + (count === 1 ? singular : plural)
}

export function paperLabel(paper: PdfPaper) {
  if (paper === 'letter') return 'US Letter'
  if (paper === 'fit') return 'Fit image at 96 ppi'
  return 'A4'
}

export function resolvedPageOrientation(
  image: Size,
  paper: PdfPaper,
  orientation: PdfOrientation,
): 'portrait' | 'landscape' {
  if (paper === 'fit' || orientation === 'auto') return image.w > image.h ? 'landscape' : 'portrait'
  return orientation
}

export function pdfPageLayout(
  image: Size,
  paper: PdfPaper,
  orientation: PdfOrientation,
  marginMm: number,
): PdfPageLayout {
  const box = pageBox(image, paper, paper === 'fit' ? 'auto' : orientation, marginMm)
  return {
    pageWidth: box.w,
    pageHeight: box.h,
    imageX: box.photo.x,
    imageY: box.photo.y,
    imageWidth: box.photo.w,
    imageHeight: box.photo.h,
    margin: (marginMm * 72) / 25.4,
  }
}

export function parseMarginInput(raw: string): MarginParse {
  const text = raw.trim()
  if (!text) return { ok: false, empty: true, message: PDF_COPY.marginInvalid }
  if (!MARGIN_NUMBER.test(text)) return { ok: false, empty: false, message: PDF_COPY.marginInvalid }
  const value = Number(text)
  if (!Number.isFinite(value)) return { ok: false, empty: false, message: PDF_COPY.marginInvalid }
  if (value < 0) return { ok: false, empty: false, message: PDF_COPY.marginNegative }
  return { ok: true, value }
}

function layoutFits(image: Size, paper: PdfPaper, orientation: PdfOrientation, marginMm: number) {
  try {
    pdfPageLayout(image, paper, orientation, marginMm)
    return true
  } catch {
    return false
  }
}

function probeImages(paper: PdfPaper, images: Size[]) {
  if (images.length) return images
  return paper === 'fit' ? [{ w: 96, h: 96 }] : [{ w: 100, h: 100 }]
}

export function maxMarginMm(paper: PdfPaper, orientation: PdfOrientation, images: Size[]) {
  const targets = probeImages(paper, images)
  let allowed = 500
  for (const image of targets) {
    let low = 0
    let high = 500
    if (!layoutFits(image, paper, orientation, 0)) return 0
    for (let i = 0; i < 40; i++) {
      const mid = (low + high) / 2
      if (layoutFits(image, paper, orientation, mid)) low = mid
      else high = mid
    }
    allowed = Math.min(allowed, low)
  }
  return allowed
}

export function formatMarginMm(value: number) {
  const rounded = Math.floor(value * 10 + 1e-6) / 10
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1)
}

export function marginLimitMessage(paper: PdfPaper, orientation: PdfOrientation, images: Size[]) {
  return (
    PDF_COPY.marginExcessive +
    ' Enter a margin from 0 to ' +
    formatMarginMm(maxMarginMm(paper, orientation, images)) +
    ' mm.'
  )
}

export function validatePdfMargin(
  marginMm: number,
  paper: PdfPaper,
  orientation: PdfOrientation,
  images: Size[],
) {
  if (!Number.isFinite(marginMm)) return PDF_COPY.marginInvalid
  if (marginMm < 0) return PDF_COPY.marginNegative
  const targets = probeImages(paper, images)
  for (const image of targets) {
    if (!layoutFits(image, paper, orientation, marginMm)) {
      return marginLimitMessage(paper, orientation, images)
    }
  }
  return ''
}

export function marginFieldError(
  raw: string,
  paper: PdfPaper,
  orientation: PdfOrientation,
  images: Size[],
  options: { showEmpty: boolean },
) {
  const parsed = parseMarginInput(raw)
  if (!parsed.ok) {
    if (parsed.empty && !options.showEmpty) return ''
    return parsed.message
  }
  return validatePdfMargin(parsed.value, paper, orientation, images)
}

export function pdfCapacityMessage(existing: number, incoming: number) {
  const space = PDF_MAX_PAGES - existing
  if (incoming <= space) return ''
  if (space <= 0) return PDF_COPY.maxPages
  return PDF_COPY.maxPages + ' There is space for ' + countLabel(space, 'more image') + '.'
}

export function invalidPagesMessage(count: number) {
  return 'Remove ' + countLabel(count, 'invalid image') + ' before downloading your PDF.'
}

export function pdfPageCaption(
  page: number,
  total: number,
  image: Size | undefined,
  paper: PdfPaper,
  orientation: PdfOrientation,
) {
  const prefix = 'Page ' + page + ' of ' + total
  if (paper === 'fit') return prefix + ' · ' + paperLabel(paper)
  const resolved = image
    ? resolvedPageOrientation(image, paper, orientation)
    : orientation === 'landscape'
      ? 'landscape'
      : 'portrait'
  const orient = resolved === 'landscape' ? 'Landscape' : 'Portrait'
  return prefix + ' · ' + paperLabel(paper) + ' ' + orient
}

export function pdfFriendlyUploadError(fileSize: number, error: string | undefined, sniffed?: 'jpeg' | 'png' | 'webp') {
  return convertFriendlyUploadError(fileSize, error, sniffed)
}
