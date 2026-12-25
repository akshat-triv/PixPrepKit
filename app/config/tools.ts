import items from './tools.json'

export const tools = items.map(item => ({
  ...item,
  path: '/' + item.slug,
  image: '/assets/tool-' + item.index + '.webp'
}))
export type Tool = typeof tools[number]

export const relatedTools: Record<string, string[]> = {
  'compress-image': ['resize-image', 'convert-image'],
  'resize-image': ['crop-image', 'compress-image'],
  'convert-image': ['compress-image', 'image-to-pdf'],
  'crop-image': ['resize-image', 'combine-images'],
  'image-to-pdf': ['combine-images', 'compress-image'],
  'combine-images': ['crop-image', 'resize-image'],
  'watermark-image': ['resize-image', 'convert-image', 'remove-background'],
  'remove-background': ['crop-image', 'convert-image', 'watermark-image'],
}
