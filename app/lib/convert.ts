/** Convert Image defaults, control state, messages and download names. */
import { resolveDownloadNames } from './batch-download'
import { safeDownloadName, type StillFormat } from './image-io'

export const CONVERT_DEFAULTS = {
  format: 'png' as StillFormat,
  quality: 90,
  background: '#ffffff',
  keepOriginal: false,
} as const

export const CONVERT_COPY = {
  damaged: 'This image appears to be damaged or unreadable.',
  animated: "Animated images aren't supported. Please select a still image.",
  unsupported: 'Only JPG, PNG and WebP images are supported.',
  empty: 'This file is empty. Please select another image.',
  convertFailed: "We couldn't convert this image. Please try another image.",
  browserFormat: "Your browser doesn't support this output format.",
  allKept: "Original files will be kept unchanged. Quality settings won't apply.",
  someKept: 'Images already in the selected format will be kept unchanged. Conversion settings apply to the remaining images.',
} as const

export function convertFormatLabel(format?: StillFormat) {
  if (format === 'jpeg') return 'JPG'
  return format ? format.toUpperCase() : ''
}

export function convertNeedsReencode(source: StillFormat | undefined, output: StillFormat, keepOriginal: boolean) {
  if (!keepOriginal) return true
  return source !== output
}

export function convertControlState(
  sources: Array<StillFormat | undefined>,
  output: StillFormat,
  keepOriginal: boolean,
) {
  const kept = keepOriginal ? sources.filter((source) => source === output).length : 0
  const reencode = sources.length - kept
  const allKept = sources.length > 0 && kept === sources.length
  const someKept = kept > 0 && reencode > 0
  return {
    kept,
    reencode,
    allKept,
    someKept,
    qualityVisible: output !== 'png',
    qualityEnabled: output !== 'png' && reencode > 0,
    backgroundVisible: output === 'jpeg',
    backgroundEnabled: output === 'jpeg' && reencode > 0,
    helper: keepOriginal && allKept ? CONVERT_COPY.allKept : keepOriginal && someKept ? CONVERT_COPY.someKept : '',
  }
}

export function convertFriendlyUploadError(fileSize: number, error: string | undefined, sniffed?: StillFormat) {
  if (fileSize === 0) return CONVERT_COPY.empty
  if (!error) return ''
  if (/under 25 MB/i.test(error) || /8192/.test(error) || /megapixels/i.test(error) || /smaller batch/i.test(error)) {
    return error
  }
  if (/still image/i.test(error)) return CONVERT_COPY.animated
  if (sniffed) return CONVERT_COPY.damaged
  if (/JPG, PNG or WebP/i.test(error) || /could not read/i.test(error) || /still JPG/i.test(error)) {
    return fileSize < 12 ? CONVERT_COPY.damaged : CONVERT_COPY.unsupported
  }
  return error
}

export function convertFriendlyProcessError(message: string) {
  if (/under 25 MB/i.test(message) || /8192/.test(message) || /megapixels/i.test(message)) return message
  if (/could not export this format|cannot export that format|doesn't support this output/i.test(message)) {
    return CONVERT_COPY.browserFormat
  }
  if (/Cancelled/i.test(message) || /Something went wrong/i.test(message)) return message
  if (/still image/i.test(message)) return CONVERT_COPY.animated
  if (/could not read/i.test(message) || /damaged/i.test(message)) return CONVERT_COPY.damaged
  return CONVERT_COPY.convertFailed
}

export function convertDownloadName(source: string, format: StillFormat) {
  return safeDownloadName(source, '-pixprep', format)
}

export function convertDownloadNames(rows: Array<{ name: string; format: StillFormat }>) {
  return resolveDownloadNames(rows.map((row) => convertDownloadName(row.name, row.format)))
}

export function convertActionLabel(action: string, filename: string, occurrence: number, duplicate: boolean) {
  return duplicate ? action + ' ' + filename + ' (' + occurrence + ')' : action + ' ' + filename
}
