/** User-facing messages shared by every upload path. Limits come from image-math. */
import { limits } from './image-math'

const megabytes = (bytes: number) => bytes / 1e6 + ' MB'

export const IMAGE_COPY = {
  unsupported: "This file format isn't supported. Choose a JPG, PNG or WebP image.",
  animated: "Animated images aren't supported. Choose a still JPG, PNG or WebP image.",
  damaged: "This image couldn't be opened. It may be damaged or incomplete. Try another file.",
  empty: 'This file is empty. Choose a valid image.',
  tooLarge: 'This image exceeds the ' + megabytes(limits.bytes) + ' limit. Choose a smaller image.',
  dimensions:
    'This image has too many pixels. Choose one up to ' +
    limits.side +
    ' px per side and ' +
    limits.pixels / 1e6 +
    ' megapixels.',
  single: 'This tool supports one image at a time. Choose a single image.',
  batch: 'You can add up to ' + limits.batch + ' images at a time.',
  batchSize:
    'The selected images exceed the combined ' + megabytes(limits.batchBytes) + ' limit. Choose fewer or smaller images.',
  outputFormat: "Your browser doesn't support this output format. Choose another format.",
  processing: "We couldn't process this image. Try a smaller image or a different format.",
  export: "We couldn't prepare your download. Please try again.",
  cancelled: 'Processing cancelled.',
} as const

export type ImageProblem = keyof typeof IMAGE_COPY

interface CheckedFile {
  file: Pick<File, 'name'>
  error?: string
}

/** Explains a selection in which no file could be used. */
export function rejectionMessage(files: CheckedFile[]) {
  if (files.length === 1) return files[0]!.error || IMAGE_COPY.damaged
  const shown = files.slice(0, 3).map(({ file, error }) => file.name + ' — ' + error)
  const rest = files.length - shown.length
  return 'None of these files can be used. ' + shown.join(' ') + (rest ? ' And ' + rest + ' more.' : '')
}

/** Counts for a batch with problem files. Their names and reasons are already in the image list. */
export function mixedBatchMessage(files: CheckedFile[], removeFirst = false) {
  const rejected = files.filter((item) => item.error).length
  if (!rejected) return ''
  const accepted = files.length - rejected
  const one = rejected === 1
  return (
    (accepted ? accepted + (accepted === 1 ? ' image added. ' : ' images added. ') : '') +
    rejected +
    (one ? " file can't be used. The reason is in the list." : " files can't be used. The reasons are in the list.") +
    (removeFirst ? ' Remove ' + (one ? 'it' : 'them') + ' before downloading.' : accepted ? ' You can continue with the rest.' : '')
  )
}
