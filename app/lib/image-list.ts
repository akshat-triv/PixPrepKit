/** Presentation helpers for the shared image list. Parent tools own files and URLs. */

import { formatByteSize } from './byte-format'
import type { QueueItem } from './queue'

export type ImageListStatus = 'ready' | 'processing' | 'success' | 'error'

export interface ImageListItem {
  id: string
  name: string
  thumbnailUrl?: string
  width?: number
  height?: number
  size?: number
  sizeLabel?: string
  meta?: string
  error?: string
  status?: ImageListStatus
  disabled?: boolean
}

export interface ImageListMove {
  id: string
  fromIndex: number
  toIndex: number
}

export function countLabel(count: number, singular: string, plural = singular + 's') {
  return count + ' ' + (count === 1 ? singular : plural)
}

export function imageListMeta(item: Pick<ImageListItem, 'width' | 'height' | 'size' | 'sizeLabel' | 'meta' | 'error'>) {
  if (item.meta) return item.meta
  if (item.error) return ''
  const dims = item.width && item.height ? item.width + ' × ' + item.height + ' px' : ''
  const size = item.sizeLabel || (item.size != null ? formatByteSize(item.size) : '')
  if (dims && size) return dims + ' · ' + size
  return dims || size
}

export function duplicateNameInfo(names: string[], index: number) {
  const name = names[index] || ''
  const matches = names.filter((entry) => entry === name)
  return {
    duplicate: matches.length > 1,
    occurrence: names.slice(0, index + 1).filter((entry) => entry === name).length,
  }
}

export function imageListActionLabel(options: {
  verb: string
  name: string
  index: number
  noun?: string
  nameInLabel?: boolean
  duplicate?: boolean
  occurrence?: number
}) {
  const nameInLabel = options.nameInLabel !== false
  if (options.noun && nameInLabel) {
    return options.verb + ' ' + options.noun + ' ' + (options.index + 1) + ', ' + options.name
  }
  if (options.noun && !nameInLabel) {
    return options.verb + ' ' + options.noun + ' ' + (options.index + 1)
  }
  if (options.duplicate) {
    return options.verb + ' ' + options.name + ' (' + (options.occurrence || 1) + ')'
  }
  return options.verb + ' ' + options.name
}

/** Follows the visible number, filename and details in the select button's accessible name. */
export function imageListPreviewHint(options: {
  index: number
  noun?: string
  duplicate?: boolean
  occurrence?: number
}) {
  if (options.noun) return 'Preview ' + options.noun + ' ' + (options.index + 1)
  return options.duplicate ? 'Preview image (' + (options.occurrence || 1) + ')' : 'Preview image'
}

export function imageListMoveLabel(options: {
  direction: 'up' | 'down'
  name: string
  index: number
  noun?: string
  nameInLabel?: boolean
  duplicate?: boolean
  occurrence?: number
}) {
  const nameInLabel = options.nameInLabel !== false
  if (options.noun && nameInLabel) {
    return 'Move ' + options.noun + ' ' + (options.index + 1) + ' ' + options.direction + ', ' + options.name
  }
  if (options.noun && !nameInLabel) {
    return 'Move ' + options.noun + ' ' + (options.index + 1) + ' ' + options.direction
  }
  const named = options.duplicate
    ? options.name + ' (' + (options.occurrence || 1) + ')'
    : options.name
  return 'Move ' + named + ' ' + options.direction
}

export function queueItemToListItem(
  item: QueueItem,
  extra: Partial<ImageListItem> = {},
): ImageListItem {
  return {
    id: item.id,
    name: item.file.name,
    thumbnailUrl: item.thumbUrl || undefined,
    width: item.width,
    height: item.height,
    size: item.file.size,
    error: extra.error ?? item.error,
    ...extra,
  }
}
