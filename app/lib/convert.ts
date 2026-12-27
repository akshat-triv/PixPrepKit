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

export function convertDownloadName(source: string, format: StillFormat) {
  return safeDownloadName(source, '-pixprep', format)
}

export function convertDownloadNames(rows: Array<{ name: string; format: StillFormat }>) {
  return resolveDownloadNames(rows.map((row) => convertDownloadName(row.name, row.format)))
}

export function convertActionLabel(action: string, filename: string, occurrence: number, duplicate: boolean) {
  return duplicate ? action + ' ' + filename + ' (' + occurrence + ')' : action + ' ' + filename
}
