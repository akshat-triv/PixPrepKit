/** Client-only PDF assembly. Loaded only from the PDF editor. */
import { PDFDocument } from 'pdf-lib'
import { canvas2d, encodeRaster, type DecodedImage } from './image-io'
import { pageBox, type Size } from './image-math'

export async function buildPdf(
  images: DecodedImage[],
  options: {
    paper: 'a4' | 'letter' | 'fit'
    orientation: 'auto' | 'portrait' | 'landscape'
    marginMm: number
  },
) {
  if (!images.length) throw new Error('Add at least one image.')
  const pdf = await PDFDocument.create()
  for (const image of images) {
    const layout = pageBox({ w: image.width, h: image.height }, options.paper, options.orientation, options.marginMm)
    const canvas = canvas2d(image.width, image.height)
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('canvas')
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    ctx.drawImage(image.bitmap, 0, 0)
    const jpg = await encodeRaster(canvas, 'jpeg', 0.92)
    canvas.width = 0
    const embedded = await pdf.embedJpg(await jpg.arrayBuffer())
    const page = pdf.addPage([layout.w, layout.h])
    page.drawImage(embedded, {
      x: layout.photo.x,
      y: layout.h - layout.photo.y - layout.photo.h,
      width: layout.photo.w,
      height: layout.photo.h,
    })
  }
  const bytes = await pdf.save({ useObjectStreams: false })
  const copy = new Uint8Array(bytes.byteLength)
  copy.set(bytes)
  return new Blob([copy.buffer], { type: 'application/pdf' })
}

export function previewLayout(
  image: Size,
  paper: 'a4' | 'letter' | 'fit',
  orientation: 'auto' | 'portrait' | 'landscape',
  marginMm: number,
) {
  return pageBox(image, paper, orientation, marginMm)
}
