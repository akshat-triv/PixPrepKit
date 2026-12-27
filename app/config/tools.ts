import items from './tools.json'
import { publicPath } from './pages'

/** Smaller decorative copies come from scripts/make-decor.mjs. The original stays the largest candidate. */
export function decorSet(name: string, widths: number[], original: number) {
  return [...widths.map(width => '/assets/decor/' + name + '-' + width + '.webp ' + width + 'w'), '/assets/' + name + '.webp ' + original + 'w'].join(', ')
}

export const tools = items.map(item => ({
  ...item,
  path: publicPath('/' + item.slug),
  image: '/assets/tool-' + item.index + '.webp',
  imageSet: decorSet('tool-' + item.index, [80, 112], 160)
}))
/** Cards, menus and the tool dialog share one value so they reuse the same download. */
export const TOOL_ICON_SIZES = '(max-width: 600px) 37px, 50px'
export type Tool = typeof tools[number]
export type ToolSlug = Tool['slug']

export const relatedTools: Record<ToolSlug, ToolSlug[]> = {
  'compress-image': ['resize-image', 'convert-image'],
  'resize-image': ['crop-image', 'compress-image'],
  'convert-image': ['compress-image', 'image-to-pdf'],
  'crop-image': ['resize-image', 'combine-images'],
  'image-to-pdf': ['combine-images', 'compress-image'],
  'combine-images': ['crop-image', 'resize-image'],
  'watermark-image': ['resize-image', 'remove-background'],
  'remove-background': ['crop-image', 'convert-image'],
}
