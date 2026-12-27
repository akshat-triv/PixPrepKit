/** Sign & Watermark defaults, fonts, validation and download names. */
import { resolveDownloadNames } from './batch-download'
import { safeDownloadName, type StillFormat } from './image-io'
import { limits } from './image-math'

export type OverlayTab = 'watermark' | 'sign'
export type MarkMode = 'text' | 'logo'
export type SignMode = 'draw' | 'upload' | 'type'
export type PatternMode = 'single' | 'repeated'
export type TextAlign = 'left' | 'center' | 'right'
export type EditScope = 'all' | 'current'
export type PositionPreset =
  | 'tl'
  | 'tc'
  | 'tr'
  | 'ml'
  | 'c'
  | 'mr'
  | 'bl'
  | 'bc'
  | 'br'
  | 'custom'

export type WatermarkFontId = 'sans' | 'serif' | 'mono' | 'hand' | 'script'
export type SignatureFontId = 'greatvibes' | 'allura' | 'sacramento' | 'homemade' | 'satisfy'

export interface OverlayFont {
  id: string
  label: string
  family: string
  stack: string
}

export const WATERMARK_FONTS: OverlayFont[] = [
  { id: 'sans', label: 'Sans-serif', family: 'DM', stack: 'DM, Arial, sans-serif' },
  { id: 'serif', label: 'Serif', family: 'Libre Baskerville', stack: '"Libre Baskerville", Georgia, serif' },
  { id: 'mono', label: 'Monospace', family: 'Source Code Pro', stack: '"Source Code Pro", ui-monospace, monospace' },
  { id: 'hand', label: 'Handwritten', family: 'Caveat', stack: 'Caveat, "Segoe Print", cursive' },
  { id: 'script', label: 'Elegant script', family: 'Great Vibes', stack: '"Great Vibes", "Snell Roundhand", cursive' },
]

export const SIGNATURE_FONTS: OverlayFont[] = [
  { id: 'greatvibes', label: 'Great Vibes', family: 'Great Vibes', stack: '"Great Vibes", cursive' },
  { id: 'allura', label: 'Allura', family: 'Allura', stack: 'Allura, cursive' },
  { id: 'sacramento', label: 'Sacramento', family: 'Sacramento', stack: 'Sacramento, cursive' },
  { id: 'homemade', label: 'Homemade Apple', family: 'Homemade Apple', stack: '"Homemade Apple", cursive' },
  { id: 'satisfy', label: 'Satisfy', family: 'Satisfy', stack: 'Satisfy, cursive' },
]

export const POSITION_PRESETS: { id: Exclude<PositionPreset, 'custom'>; name: string; x: number; y: number }[] = [
  { id: 'tl', name: 'Top left', x: 0, y: 0 },
  { id: 'tc', name: 'Top centre', x: 0.5, y: 0 },
  { id: 'tr', name: 'Top right', x: 1, y: 0 },
  { id: 'ml', name: 'Middle left', x: 0, y: 0.5 },
  { id: 'c', name: 'Centre', x: 0.5, y: 0.5 },
  { id: 'mr', name: 'Middle right', x: 1, y: 0.5 },
  { id: 'bl', name: 'Bottom left', x: 0, y: 1 },
  { id: 'bc', name: 'Bottom centre', x: 0.5, y: 1 },
  { id: 'br', name: 'Bottom right', x: 1, y: 1 },
]

export const WATERMARK_DEFAULTS = {
  tab: 'watermark' as OverlayTab,
  markMode: 'text' as MarkMode,
  signMode: 'type' as SignMode,
  caption: '© Your name',
  typed: '',
  ink: '#ffffff',
  signInk: '#141414',
  opacity: 88,
  signOpacity: 100,
  scale: 32,
  margin: 5,
  rotation: 0,
  thickness: 4,
  pattern: 'single' as PatternMode,
  patternRotation: -30,
  patternOpacity: 25,
  gapX: 22,
  gapY: 28,
  stagger: true,
  format: 'png' as StillFormat,
  quality: 90,
  background: '#ffffff',
  cleanup: false,
  paperTol: 18,
  bold: true,
  italic: false,
  align: 'left' as TextAlign,
  font: 'sans' as WatermarkFontId,
  signFont: 'greatvibes' as SignatureFontId,
  outline: false,
  outlineColor: '#141414',
  outlineWidth: 8,
  shadow: false,
  shadowColor: '#141414',
  shadowBlur: 12,
  shadowOffset: 4,
  anchorX: 1,
  anchorY: 1,
  preset: 'br' as PositionPreset,
  scope: 'all' as EditScope,
}

export const WATERMARK_COPY = {
  emptyText: 'Enter watermark text.',
  missingLogo: 'Upload a logo to continue.',
  emptyTyped: 'Enter your signature.',
  emptyDraw: 'Draw your signature first.',
  missingSignature: 'Upload a signature image.',
  noImages: 'Add at least one image.',
  loading: 'The overlay is still loading.',
  invalidSettings: 'Check the overlay settings.',
  invisible: 'The overlay is fully transparent. The downloaded image will look unmarked.',
  settingsChanged: 'Settings changed. Download again to update the result.',
  overlayTooLarge: 'Use a logo or signature up to 2048 px per side and 4 megapixels.',
  overlayFileSize: 'This logo or signature exceeds the 5 MB limit. Choose a smaller file.',
  overlayInvalid: 'Choose a still JPG, PNG or WebP overlay.',
  cleanupLost: 'Paper cleanup removed the signature. Lower the tolerance or turn cleanup off.',
  paleCleanup: 'A high cleanup tolerance can remove light signature strokes.',
  capacity: 'You can add up to ' + limits.batch + ' images.',
} as const

export const OVERLAY_LIMITS = {
  side: 2048,
  pixels: 4_000_000,
  bytes: 5_000_000,
  caption: 120,
  typed: 80,
} as const

export function watermarkFont(id: string) {
  return WATERMARK_FONTS.find((font) => font.id === id) || WATERMARK_FONTS[0]!
}

export function signatureFont(id: string) {
  return SIGNATURE_FONTS.find((font) => font.id === id) || SIGNATURE_FONTS[0]!
}

export function overlayDownloadName(source: string, tab: OverlayTab, format: StillFormat) {
  return safeDownloadName(source, tab === 'sign' ? '-signed' : '-pixprep', format)
}

export function overlayDownloadNames(
  rows: Array<{ name: string }>,
  tab: OverlayTab,
  format: StillFormat,
) {
  return resolveDownloadNames(rows.map((row) => overlayDownloadName(row.name, tab, format)))
}

export function overlayActionLabel(action: string, filename: string, occurrence: number, duplicate: boolean) {
  return duplicate ? action + ' ' + filename + ' (' + occurrence + ')' : action + ' ' + filename
}

export function watermarkCapacityMessage(existing: number, incoming: number) {
  const space = limits.batch - existing
  if (incoming <= space) return ''
  if (space <= 0) return WATERMARK_COPY.capacity
  return WATERMARK_COPY.capacity + ' There is space for ' + space + ' more.'
}

export interface OverlayValidityInput {
  tab: OverlayTab
  markMode: MarkMode
  signMode: SignMode
  caption: string
  typed: string
  hasLogo: boolean
  hasSignatureImage: boolean
  hasStrokes: boolean
  validImages: number
  overlayLoading: boolean
  overlayError: string
  scale: number
  margin: number
  rotation: number
  opacity: number
}

export function overlayIssue(input: OverlayValidityInput) {
  if (input.validImages < 1) return WATERMARK_COPY.noImages
  if (input.overlayLoading) return WATERMARK_COPY.loading
  if (input.overlayError) return input.overlayError
  if (!(input.scale >= 5 && input.scale <= 90 && input.margin >= 0 && input.margin <= 20)) {
    return WATERMARK_COPY.invalidSettings
  }
  if (!(input.rotation >= -180 && input.rotation <= 180 && input.opacity >= 0 && input.opacity <= 100)) {
    return WATERMARK_COPY.invalidSettings
  }
  if (input.tab === 'watermark' && input.markMode === 'text' && !input.caption.trim()) return WATERMARK_COPY.emptyText
  if (input.tab === 'watermark' && input.markMode === 'logo' && !input.hasLogo) return WATERMARK_COPY.missingLogo
  if (input.tab === 'sign' && input.signMode === 'type' && !input.typed.trim()) return WATERMARK_COPY.emptyTyped
  if (input.tab === 'sign' && input.signMode === 'draw' && !input.hasStrokes) return WATERMARK_COPY.emptyDraw
  if (input.tab === 'sign' && input.signMode === 'upload' && !input.hasSignatureImage) {
    return WATERMARK_COPY.missingSignature
  }
  return ''
}
