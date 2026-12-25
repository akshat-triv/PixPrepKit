import items from './tools.json'

export const tools = items.map(item => ({
  ...item,
  path: '/' + item.slug,
  image: '/assets/tool-' + item.index + '.webp'
}))
export type Tool = typeof tools[number]
export type ToolSlug = Tool['slug']

export const relatedTools: Record<ToolSlug, ToolSlug[]> = {
  'compress-image': ['resize-image', 'convert-image'],
  'resize-image': ['crop-image', 'compress-image'],
  'convert-image': ['compress-image', 'remove-background'],
  'crop-image': ['resize-image', 'remove-background'],
  'image-to-pdf': ['compress-image', 'combine-images'],
  'combine-images': ['resize-image', 'image-to-pdf'],
  'watermark-image': ['remove-background', 'image-to-pdf'],
  'remove-background': ['watermark-image', 'convert-image'],
}
