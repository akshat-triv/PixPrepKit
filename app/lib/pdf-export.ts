/** Client-only PDF assembly. Loaded only from the PDF editor. */
import { PDFDocument } from 'pdf-lib'
import { canvas2d, encodeRaster, type DecodedImage } from './image-io'
import { pdfPageLayout, type PdfOrientation, type PdfPaper } from './pdf-layout'
import type { Size } from './image-math'

export async function buildPdf(
  images: DecodedImage[],
  options: {
    paper: PdfPaper
    orientation: PdfOrientation
    marginMm: number
  },
) {
  if (!images.length) throw new Error('Add at least one image.')
  const pdf = await PDFDocument.create()
  for (const image of images) {
    const layout = pdfPageLayout(
      { w: image.width, h: image.height },
      options.paper,
      options.orientation,
      options.marginMm,
    )
    const canvas = canvas2d(image.width, image.height)
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('canvas')
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    ctx.drawImage(image.bitmap, 0, 0)
    const jpg = await encodeRaster(canvas, 'jpeg', 0.92)
    canvas.width = 0
    const embedded = await pdf.embedJpg(await jpg.arrayBuffer())
    const page = pdf.addPage([layout.pageWidth, layout.pageHeight])
    page.drawImage(embedded, {
      x: layout.imageX,
      y: layout.pageHeight - layout.imageY - layout.imageHeight,
      width: layout.imageWidth,
      height: layout.imageHeight,
    })
  }
  const bytes = await pdf.save({ useObjectStreams: false })
  const copy = new Uint8Array(bytes.byteLength)
  copy.set(bytes)
  return new Blob([copy.buffer], { type: 'application/pdf' })
}

export function previewLayout(
  image: Size,
  paper: PdfPaper,
  orientation: PdfOrientation,
  marginMm: number,
) {
  return pdfPageLayout(image, paper, orientation, marginMm)
}
