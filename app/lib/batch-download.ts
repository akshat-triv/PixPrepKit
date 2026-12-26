/** Package eligible local outputs as one image or one stored ZIP. */
import { uniqueDownloadName } from './download-names'
import { downloadBlob } from './image-io'
import { buildStoredZip, sanitizeArchiveName } from './zip-export'

export const ARCHIVE_NAMES = {
  compressed: 'pixprepkit-compressed.zip',
  resized: 'pixprepkit-resized.zip',
  converted: 'pixprepkit-converted.zip',
  watermarked: 'pixprepkit-watermarked.zip',
} as const

export interface DownloadableOutput {
  blob: Blob
  name: string
}

export function resolveDownloadNames(names: string[]) {
  const used = new Set<string>()
  return names.map((name) => uniqueDownloadName(sanitizeArchiveName(name), used))
}

export async function downloadEligibleOutputs(
  outputs: DownloadableOutput[],
  archiveName: string,
  signal?: AbortSignal,
) {
  signal?.throwIfAborted()
  const eligible = outputs.filter((item) => item.blob && item.blob.size > 0 && item.name)
  if (!eligible.length) throw new Error('No files are ready to download.')
  const names = resolveDownloadNames(eligible.map((item) => item.name))
  if (eligible.length === 1) {
    downloadBlob(eligible[0]!.blob, names[0]!)
    return { count: 1, archive: false as const }
  }
  const entries = []
  for (const [index, item] of eligible.entries()) {
    signal?.throwIfAborted()
    entries.push({ name: names[index]!, bytes: new Uint8Array(await item.blob.arrayBuffer()) })
  }
  const zipped = await buildStoredZip(entries, signal)
  signal?.throwIfAborted()
  downloadBlob(new Blob([zipped], { type: 'application/zip' }), archiveName)
  return { count: entries.length, archive: true as const }
}
