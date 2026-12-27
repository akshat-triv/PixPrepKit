import { test, expect, type Page } from './ready'
import tools from '../../app/config/tools.json' with { type: 'json' }
import { AI_COPY } from '../../app/lib/bg-ai-copy'
import { IMAGE_COPY } from '../../app/lib/image-copy'
import { jpegHeader, pngBytes, webpHeader } from '../unit/fixtures'

interface Upload {
  name: string
  mimeType: string
  buffer: Buffer
}
type Encoded = 'image/jpeg' | 'image/webp' | 'image/png'

const file = (name: string, mimeType: string, bytes: Uint8Array | string): Upload => ({
  name,
  mimeType,
  buffer: Buffer.from(bytes as Uint8Array),
})
const png = (name = 'ok.png', width = 24, height = 18) => file(name, 'image/png', pngBytes(width, height))
const damaged = (name = 'broken.png') => file(name, 'image/png', pngBytes(12, 10, { truncate: true }))
const bytesOf = (...parts: (string | number[])[]) => Buffer.concat(parts.map((part) => Buffer.from(part as string)))

const REJECTED: [Upload, string][] = [
  [file('moving.png', 'image/png', pngBytes(8, 8, { animated: true })), IMAGE_COPY.animated],
  [file('moving.webp', 'image/webp', webpHeader(8, 6, { animated: true })), IMAGE_COPY.animated],
  [file('clip.gif', 'image/gif', 'GIF89a-and-more-bytes'), IMAGE_COPY.unsupported],
  [file('drawing.svg', 'image/svg+xml', '<svg xmlns="http://www.w3.org/2000/svg"/>'), IMAGE_COPY.unsupported],
  [file('phone.heic', 'image/heic', bytesOf([0, 0, 0, 24], 'ftypheic', [0, 0, 0, 0], 'mif1heic')), IMAGE_COPY.unsupported],
  [file('paper.pdf', 'application/pdf', '%PDF-1.7 not an image at all'), IMAGE_COPY.unsupported],
  [file('renamed.png', 'image/png', 'plain text with a png name'), IMAGE_COPY.unsupported],
  [file('empty.jpg', 'image/jpeg', ''), IMAGE_COPY.empty],
  [file('cut.jpg', 'image/jpeg', jpegHeader(40, 20).subarray(0, 8)), IMAGE_COPY.damaged],
  [damaged(), IMAGE_COPY.damaged],
  [png('wide.png', 9000, 2), IMAGE_COPY.dimensions],
  [file('dense.png', 'image/png', pngHeader(8000, 8000)), IMAGE_COPY.dimensions],
  [file('heavy.png', 'image/png', Buffer.alloc(25e6 + 1)), IMAGE_COPY.tooLarge],
]

/** A small PNG whose header claims a large canvas. It must be refused before any pixels are decoded. */
function pngHeader(width: number, height: number) {
  const bytes = Buffer.from(pngBytes(2, 2))
  bytes.writeUInt32BE(width, 16)
  bytes.writeUInt32BE(height, 20)
  return bytes
}

const input = (page: Page) => page.locator('input[type=file]').first()
const notice = (page: Page) => page.locator('#notice')
const preview = (page: Page) => page.locator('#preview')
const multiple = (slug: string) => tools.find((tool) => tool.slug === slug)!.maxFiles > 1

async function encoded(page: Page, type: Encoded, name: string): Promise<Upload> {
  const bytes = await page.evaluate(async (mime) => {
    const canvas = document.createElement('canvas')
    canvas.width = 40
    canvas.height = 30
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = '#c33'
    ctx.fillRect(0, 0, 20, 30)
    const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, mime, 0.9))
    return Array.from(new Uint8Array(await blob!.arrayBuffer()))
  }, type)
  return { name, mimeType: type, buffer: Buffer.from(bytes) }
}

/** Drops or pastes files the way a browser reports them. */
async function deliver(page: Page, kind: 'drop' | 'paste', files: Upload[]) {
  await page.evaluate(
    ({ kind, files }) => {
      const data = new DataTransfer()
      for (const item of files) data.items.add(new File([new Uint8Array(item.bytes)], item.name, { type: item.type }))
      const event =
        kind === 'drop'
          ? new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: data })
          : new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData: data })
      document.body.dispatchEvent(event)
    },
    { kind, files: files.map((item) => ({ name: item.name, type: item.mimeType, bytes: [...item.buffer] })) },
  )
}

for (const { slug } of tools) {
  test('every unusable file gets its own reason in ' + slug, async ({ page }) => {
    await page.goto('/' + slug + '/')
    for (const [upload, reason] of REJECTED) {
      await input(page).setInputFiles(upload)
      // Tools that list rejected files show the reason beside the file, the others in the notice.
      await expect(page.locator('#notice, .item').filter({ hasText: reason }).first(), upload.name).toBeVisible()
      await page.reload()
    }
  })

  test('supported files open from the picker, a drop and a paste in ' + slug, async ({ page }) => {
    await page.goto('/' + slug + '/')
    const uploads = [
      await encoded(page, 'image/jpeg', 'photo.jpg'),
      await encoded(page, 'image/webp', 'photo.webp'),
      await encoded(page, 'image/png', 'clear.png'),
      { ...png('really-a-png.jpg'), mimeType: 'image/jpeg' },
    ]
    for (const [index, upload] of uploads.entries()) {
      if (index % 3 === 0) await input(page).setInputFiles(upload)
      else await deliver(page, index % 3 === 1 ? 'drop' : 'paste', [upload])
      await expect(preview(page), upload.name).toBeVisible()
      await expect(notice(page)).toHaveCount(0)
      await page.getByRole('button', { name: 'Start over' }).click()
      await expect(preview(page)).toHaveCount(0)
    }
  })

  test('unusable drops and pastes are explained in ' + slug, async ({ page }) => {
    await page.goto('/' + slug + '/')
    await deliver(page, 'drop', [REJECTED[2]![0]])
    await expect(page.getByText(IMAGE_COPY.unsupported).first()).toBeVisible()
    await page.reload()
    await deliver(page, 'paste', [damaged()])
    await expect(page.getByText(IMAGE_COPY.damaged).first()).toBeVisible()
  })

  test('too many files are refused and open work is kept in ' + slug, async ({ page }) => {
    await page.goto('/' + slug + '/')
    const batch = multiple(slug)
    await input(page).setInputFiles(png('kept.png'))
    await expect(preview(page)).toBeVisible()
    await deliver(page, 'drop', Array.from({ length: batch ? 21 : 2 }, (_, index) => png('n' + index + '.png', 4, 4)))
    await expect(notice(page)).toHaveText(batch ? IMAGE_COPY.batch : IMAGE_COPY.single)
    await expect(preview(page)).toBeVisible()
    if (batch) await expect(page.locator('.item')).toHaveCount(1)
  })
}

test('twenty images are accepted together', async ({ page }) => {
  await page.goto('/convert-image/')
  await input(page).setInputFiles(Array.from({ length: 20 }, (_, index) => png('n' + index + '.png', 6, 6)))
  await expect(page.locator('.item')).toHaveCount(20)
  await expect(notice(page)).toHaveCount(0)
})

test('a batch over the combined size limit is refused without replacing the list', async ({ page }) => {
  await page.goto('/resize-image/')
  await input(page).setInputFiles(png('kept.png'))
  await expect(preview(page)).toBeVisible()
  // Built in the page because the five files together exceed the test runner's upload limit.
  await page.evaluate(() => {
    const data = new DataTransfer()
    for (let index = 0; index < 5; index++) data.items.add(new File([new Uint8Array(21e6)], 'big' + index + '.png', { type: 'image/png' }))
    document.body.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: data }))
  })
  await expect(notice(page)).toHaveText(IMAGE_COPY.batchSize)
  await expect(page.locator('.item')).toHaveCount(1)
  await expect(page.locator('.item')).toContainText('kept.png')
})

for (const slug of ['compress-image', 'resize-image', 'convert-image']) {
  test('an unusable replacement keeps the open images in ' + slug, async ({ page }) => {
    await page.goto('/' + slug + '/')
    await input(page).setInputFiles([png('one.png'), png('two.png')])
    await expect(page.locator('.item')).toHaveCount(2)
    await deliver(page, 'drop', [damaged('bad-a.png'), REJECTED[2]![0]])
    await expect(notice(page)).toContainText('bad-a.png — ' + IMAGE_COPY.damaged)
    await expect(notice(page)).toContainText('clip.gif — ' + IMAGE_COPY.unsupported)
    await expect(page.locator('.item')).toHaveCount(2)
    await expect(page.locator('.item').first()).toContainText('one.png')
    await expect(preview(page)).toBeVisible()
  })
}

test('finished results survive an unusable replacement', async ({ page }) => {
  await page.goto('/convert-image/')
  await input(page).setInputFiles(png('one.png'))
  await page.getByLabel('Convert to').selectOption('jpeg')
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Download', exact: true }).click()
  await download
  const result = page.locator('.result')
  await expect(result).toBeVisible()
  await deliver(page, 'drop', [damaged()])
  await expect(notice(page)).toHaveText(IMAGE_COPY.damaged)
  await expect(result).toBeVisible()
})

test('a mixed batch says what was added and what to do next', async ({ page }) => {
  const files = [png('one.png'), damaged(), png('two.png')]
  await page.goto('/resize-image/')
  await input(page).setInputFiles(files)
  await expect(notice(page)).toHaveText(
    "2 images added. 1 file can't be used. The reason is in the list. You can continue with the rest.",
  )
  await expect(page.locator('.item').filter({ hasText: 'broken.png' })).toContainText(IMAGE_COPY.damaged)
  await page.goto('/combine-images/')
  await input(page).setInputFiles(files)
  await expect(notice(page)).toContainText('Remove it before downloading.')
})

test('a bad file leaves the current crop and its edits alone', async ({ page }) => {
  await page.goto('/crop-image/')
  await input(page).setInputFiles(png('kept.png', 60, 40))
  await page.locator('input[name=width]').fill('30')
  await page.locator('input[name=width]').blur()
  await deliver(page, 'paste', [damaged()])
  await expect(notice(page)).toHaveText(IMAGE_COPY.damaged)
  await expect(page.locator('input[name=width]')).toHaveValue('30')
  await expect(preview(page)).toBeVisible()
  await deliver(page, 'paste', [png('next.png', 50, 20)])
  await expect(page.locator('input[name=width]')).toHaveValue('50')
})

test('a bad file leaves the current background edit alone', async ({ page }) => {
  await page.goto('/remove-background/')
  await input(page).setInputFiles(png('kept.png', 60, 40))
  await page.getByRole('tab', { name: 'Manual' }).click()
  await expect(preview(page)).toBeVisible()
  const pixels = () => preview(page).evaluate((node) => (node as HTMLCanvasElement).toDataURL())
  await expect(page.locator('.controls button.primary')).toBeEnabled()
  const before = await pixels()
  await deliver(page, 'drop', [damaged()])
  await expect(notice(page)).toHaveText(IMAGE_COPY.damaged)
  expect(await pixels()).toBe(before)
  await expect(page.getByRole('tab', { name: 'Manual' })).toHaveAttribute('aria-selected', 'true')
  await expect(page.locator('.controls button.primary')).toBeEnabled()
  await deliver(page, 'drop', [png('wide.png', 4100, 4)])
  await expect(notice(page)).toContainText('4096 px per side')
  await deliver(page, 'drop', [png('dense.png', 3000, 2800)])
  await expect(notice(page)).toContainText('8 megapixels')
  expect(await pixels()).toBe(before)
})

test('the same file can be chosen again after it was refused', async ({ page }) => {
  await page.goto('/crop-image/')
  await input(page).setInputFiles(damaged())
  await expect(notice(page)).toHaveText(IMAGE_COPY.damaged)
  await input(page).setInputFiles(png())
  await expect(preview(page)).toBeVisible()
  await expect(notice(page)).toHaveCount(0)
  await input(page).setInputFiles(damaged())
  await expect(notice(page)).toHaveText(IMAGE_COPY.damaged)
})

test('only the latest of two quick selections is opened', async ({ page }) => {
  await page.goto('/resize-image/')
  const many = Array.from({ length: 12 }, (_, index) => png('old' + index + '.png', 300, 200))
  await deliver(page, 'drop', many)
  await deliver(page, 'drop', [png('latest.png', 31, 17)])
  await expect(page.locator('.item')).toHaveCount(1)
  await expect(page.locator('.item')).toContainText('latest.png')
  await expect(page.locator('input[name=width]')).toHaveValue('31')
})

test('the homepage checks files before offering tools', async ({ page }) => {
  await page.goto('/')
  const dialog = page.locator('dialog[aria-labelledby=choose-title]')
  for (const [upload, reason] of REJECTED) {
    await input(page).setInputFiles(upload)
    await expect(notice(page), upload.name).toHaveText(reason)
    await expect(dialog).toBeHidden()
  }
  await input(page).setInputFiles([png('one.png'), damaged(), png('two.png')])
  await expect(dialog).toBeVisible()
  await expect(dialog.locator('.skip-summary')).toContainText('2 images added · 1 file skipped')
  await expect(dialog.locator('.skip-summary')).toContainText('broken.png — ' + IMAGE_COPY.damaged)
  await page.keyboard.press('Escape')
  await input(page).setInputFiles({ ...png('untyped'), mimeType: '' })
  await expect(dialog).toBeVisible()
  await expect(dialog.locator('.skip-summary')).toHaveCount(0)
})

test('a failed model download is explained, retried and recoverable', async ({ page }) => {
  await page.goto('/remove-background/')
  await input(page).setInputFiles(png('photo.png', 40, 30))
  const run = page.getByRole('button', { name: /^Remove background$/ })
  await page.route('**/assets/models/*.onnx', (route) => route.fulfill({ status: 503, body: '' }))
  await run.click()
  const alert = page.locator('.bg-error-box')
  await expect(alert).toContainText(AI_COPY.download)
  await expect(page.locator('main')).not.toContainText(/HTTP|TypeError|\.onnx/)
  await alert.getByRole('button', { name: 'Switch to Manual' }).click()
  await expect(alert).toHaveCount(0)
  await expect(preview(page)).toBeVisible()
})
