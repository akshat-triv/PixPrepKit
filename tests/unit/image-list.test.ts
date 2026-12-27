import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parse } from '@vue/compiler-sfc'
import { expect, test } from 'vitest'
import {
  countLabel,
  duplicateNameInfo,
  imageListActionLabel,
  imageListMeta,
  imageListMoveLabel,
  imageListPreviewHint,
  queueItemToListItem,
} from '../../app/lib/image-list'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..')

function source(path: string) {
  return readFileSync(resolve(root, path), 'utf8')
}

function descriptor(path: string) {
  const { descriptor, errors } = parse(source(path), { filename: path })
  expect(errors).toEqual([])
  return descriptor
}

test('count labels stay singular and plural', () => {
  expect(countLabel(1, 'image')).toBe('1 image')
  expect(countLabel(3, 'image')).toBe('3 images')
  expect(countLabel(1, 'page')).toBe('1 page')
  expect(countLabel(12, 'page')).toBe('12 pages')
})

test('metadata uses dimensions, the multiplication sign and optional size', () => {
  expect(imageListMeta({ width: 1920, height: 1080, sizeLabel: '2.4 MB' })).toBe('1920 × 1080 px · 2.4 MB')
  expect(imageListMeta({ width: 40, height: 20 })).toBe('40 × 20 px')
  expect(imageListMeta({ sizeLabel: '88.2 KB' })).toBe('88.2 KB')
  expect(imageListMeta({ error: 'damaged', width: 10, height: 10 })).toBe('')
  expect(imageListMeta({ meta: 'WebP · 428 KB' })).toBe('WebP · 428 KB')
})

test('action labels distinguish pages, duplicates and missing names', () => {
  expect(imageListActionLabel({ verb: 'Preview', name: 'a.png', index: 1, noun: 'page' })).toBe('Preview page 2, a.png')
  expect(imageListActionLabel({ verb: 'Remove', name: 'a.png', index: 0 })).toBe('Remove a.png')
  expect(imageListActionLabel({ verb: 'Preview', name: 'same.png', index: 1, duplicate: true, occurrence: 2 })).toBe(
    'Preview same.png (2)',
  )
  expect(imageListActionLabel({ verb: 'Preview', name: 'wide.png', index: 1, noun: 'image', nameInLabel: false })).toBe(
    'Preview image 2',
  )
  expect(imageListMoveLabel({ direction: 'up', name: 'b.png', index: 1, noun: 'page' })).toBe('Move page 2 up, b.png')
  expect(duplicateNameInfo(['a.png', 'a.png', 'b.png'], 1)).toEqual({ duplicate: true, occurrence: 2 })
})

test('preview hints add the action, position and duplicate count', () => {
  expect(imageListPreviewHint({ index: 1, noun: 'page', duplicate: true, occurrence: 2 })).toBe('Preview page 2')
  expect(imageListPreviewHint({ index: 0, noun: 'image' })).toBe('Preview image 1')
  expect(imageListPreviewHint({ index: 3 })).toBe('Preview image')
  expect(imageListPreviewHint({ index: 3, duplicate: true, occurrence: 2 })).toBe('Preview image (2)')
})

test('queue adapters keep stable ids and do not use filenames as keys', () => {
  const file = new File([new Uint8Array([1, 2, 3])], 'photo.png', { type: 'image/png' })
  const item = queueItemToListItem(
    { id: 'q12', file, thumbUrl: 'blob:thumb', width: 12, height: 8 },
    { sizeLabel: '3 B' },
  )
  expect(item.id).toBe('q12')
  expect(item.name).toBe('photo.png')
  expect(item.thumbnailUrl).toBe('blob:thumb')
  expect(item).not.toHaveProperty('file')
})

test('shared image list components stay presentational and tool-agnostic', () => {
  for (const path of [
    'app/components/ImageList.vue',
    'app/components/ImageListItem.vue',
    'app/components/ImageListToolbar.vue',
  ]) {
    const sfc = descriptor(path)
    const script = sfc.scriptSetup?.content || ''
    const template = sfc.template?.content || ''
    expect(script + template).not.toMatch(/tool\s*===\s*['"]compress|isWatermarkTool|currentTool/)
    expect(script).not.toMatch(/compressOne|buildPdf|planResize|encodeRaster/)
  }
  const list = descriptor('app/components/ImageList.vue')
  expect(list.template?.content).toContain(':key="item.id"')
  expect(list.template?.content).not.toContain(':key="index"')
  expect(list.template?.content).toContain("emit('select'")
  expect(list.template?.content).toContain("emit('remove'")
  expect(list.scriptSetup?.content).toContain("emit('reorder'")
  const item = descriptor('app/components/ImageListItem.vue')
  expect(item.template?.content).toContain('image-list-thumb')
  expect(item.template?.content).toContain('data-remove')
  expect(item.scriptSetup?.content).toContain('imageListActionLabel')
})
