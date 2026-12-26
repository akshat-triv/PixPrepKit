import { expect, test } from 'vitest'
import { pageBox } from '../../app/lib/image-math'
import { previewLayout } from '../../app/lib/pdf-export'
import {
  PDF_DEFAULTS,
  countLabel,
  invalidPagesMessage,
  marginFieldError,
  parseMarginInput,
  pdfCapacityMessage,
  pdfPageCaption,
  pdfPageLayout,
  resolvedPageOrientation,
  validatePdfMargin,
} from '../../app/lib/pdf-layout'

test('A4 and letter boxes honor orientation and reject impossible margins', () => {
  const a4 = pageBox({ w: 400, h: 200 }, 'a4', 'landscape', 10)
  expect(a4.w).toBeGreaterThan(a4.h)
  const letter = pageBox({ w: 400, h: 200 }, 'letter', 'portrait', 0)
  expect(letter).toMatchObject({ w: 612, h: 792 })
  expect(() => pageBox({ w: 400, h: 200 }, 'a4', 'portrait', 200)).toThrow()
})

test('PDF defaults and shared layout match export preview calculations', () => {
  expect(PDF_DEFAULTS).toEqual({
    paper: 'a4',
    orientation: 'auto',
    marginMm: 10,
    marginText: '10',
  })
  const image = { w: 800, h: 400 }
  const layout = pdfPageLayout(image, 'a4', 'auto', 10)
  expect(previewLayout(image, 'a4', 'auto', 10)).toEqual(layout)
  expect(layout.pageWidth).toBeGreaterThan(layout.pageHeight)
  expect(layout.imageX).toBeCloseTo(layout.margin, 5)
  expect(layout.imageY).toBeGreaterThan(layout.margin - 0.01)
  const portrait = pdfPageLayout({ w: 300, h: 600 }, 'letter', 'auto', 0)
  expect(portrait).toMatchObject({ pageWidth: 612, pageHeight: 792 })
  const fit = pdfPageLayout({ w: 800, h: 400 }, 'fit', 'portrait', 0)
  expect(fit.pageWidth).toBeCloseTo(600, 5)
  expect(fit.pageHeight).toBeCloseTo(300, 5)
  const fitMargin = pdfPageLayout({ w: 800, h: 400 }, 'fit', 'landscape', 10)
  expect(fitMargin.pageWidth).toBeCloseTo(600 + (20 * 72) / 25.4, 5)
  expect(resolvedPageOrientation({ w: 240, h: 240 }, 'a4', 'auto')).toBe('portrait')
  expect(pdfPageCaption(2, 4, { w: 800, h: 400 }, 'a4', 'auto')).toBe('Page 2 of 4 · A4 Landscape')
  expect(pdfPageCaption(1, 1, { w: 240, h: 240 }, 'fit', 'portrait')).toBe('Page 1 of 1 · Fit image at 96 ppi')
})

test('margin validation rejects empty, negative and oversized values', () => {
  expect(parseMarginInput('')).toMatchObject({ ok: false, empty: true })
  expect(parseMarginInput('-5')).toMatchObject({ ok: false, message: 'Margin cannot be negative.' })
  expect(parseMarginInput('abc')).toMatchObject({ ok: false, message: 'Enter a valid margin in millimetres.' })
  expect(parseMarginInput('0')).toEqual({ ok: true, value: 0 })
  expect(parseMarginInput('10')).toEqual({ ok: true, value: 10 })
  expect(parseMarginInput('15')).toEqual({ ok: true, value: 15 })
  const images = [{ w: 400, h: 200 }]
  expect(validatePdfMargin(0, 'a4', 'portrait', images)).toBe('')
  expect(validatePdfMargin(10, 'letter', 'landscape', images)).toBe('')
  expect(validatePdfMargin(15, 'a4', 'portrait', images)).toBe('')
  expect(validatePdfMargin(200, 'a4', 'portrait', images)).toMatch(/too large/)
  expect(validatePdfMargin(106, 'a4', 'portrait', images)).toMatch(/too large/)
  expect(marginFieldError('', 'a4', 'auto', images, { showEmpty: false })).toBe('')
  expect(marginFieldError('', 'a4', 'auto', images, { showEmpty: true })).toBe('Enter a valid margin in millimetres.')
  expect(validatePdfMargin(10, 'letter', 'portrait', images)).toBe('')
})

test('capacity, invalid-page and plural labels stay consistent', () => {
  expect(countLabel(1, 'page')).toBe('1 page')
  expect(countLabel(2, 'page')).toBe('2 pages')
  expect(pdfCapacityMessage(10, 5)).toBe('')
  expect(pdfCapacityMessage(19, 1)).toBe('')
  expect(pdfCapacityMessage(19, 3)).toBe('You can add up to 20 images. There is space for 1 more image.')
  expect(pdfCapacityMessage(20, 1)).toBe('You can add up to 20 images.')
  expect(invalidPagesMessage(1)).toBe('Remove 1 invalid image before downloading your PDF.')
  expect(invalidPagesMessage(2)).toBe('Remove 2 invalid images before downloading your PDF.')
})
