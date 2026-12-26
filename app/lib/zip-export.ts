/** Lazy ZIP export for already-encoded image bytes. Store mode avoids recompression. */
import { uniqueDownloadName } from './download-names'

export const COMPRESSED_ZIP_NAME = 'pixprepkit-compressed.zip'

export function sanitizeArchiveName(name: string) {
  const base =
    name
      .replace(/^.*[/\\]/, '')
      .replace(/\0/g, '')
      .replace(/[:*?"<>|]+/g, '-')
      .replace(/^\.+$/, '')
      .trim() || 'image'
  return base.replace(/^\.+/, '') || 'image'
}

export async function buildStoredZip(
  entries: { name: string; bytes: Uint8Array }[],
  signal?: AbortSignal,
) {
  signal?.throwIfAborted()
  const { zipSync } = await import('fflate')
  signal?.throwIfAborted()
  const used = new Set<string>()
  const files: Record<string, [Uint8Array, { level: 0 }]> = {}
  for (const entry of entries) {
    signal?.throwIfAborted()
    const name = uniqueDownloadName(sanitizeArchiveName(entry.name), used)
    files[name] = [entry.bytes, { level: 0 }]
  }
  const zipped = zipSync(files, { level: 0 })
  signal?.throwIfAborted()
  return zipped
}
