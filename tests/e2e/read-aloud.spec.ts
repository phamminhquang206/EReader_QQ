import { expect, test, type Page } from '@playwright/test'
import { makeEPUB } from './fixtures'

async function openBook(page: Page) {
  await page.goto('./')
  await page.getByLabel('Chọn file sách', { exact: true }).setInputFiles({
    name: 'truyen.epub', mimeType: 'application/epub+zip', buffer: makeEPUB(),
  })
  await page.getByRole('button', { name: 'Về thư viện', exact: true }).click()
  await page.getByRole('button', { name: 'Đọc Một khoảng lặng', exact: true }).click()
}

async function mockLocalVoice(page: Page) {
  await page.addInitScript(() => {
    const local = { name: 'Vietnamese local', lang: 'vi-VN', voiceURI: 'vi-local', localService: true }
    const remote = { ...local, name: 'Vietnamese remote', voiceURI: 'vi-remote', localService: false }
    Object.defineProperty(window, 'SpeechSynthesisUtterance', {
      value: class { constructor(readonly text: string) {} },
    })
    Object.defineProperty(window, 'speechSynthesis', {
      value: Object.assign(new EventTarget(), {
        getVoices: () => [remote, local],
        speak: (utterance: SpeechSynthesisUtterance) => {
          utterance.onstart?.call(utterance, {} as SpeechSynthesisEvent)
          document.body.dataset.spoken = utterance.text
          document.body.dataset.voice = utterance.voice?.voiceURI
          document.body.dataset.rate = String(utterance.rate)
          document.body.addEventListener('finish-utterance', () => utterance.onend?.call(utterance, {} as SpeechSynthesisEvent), { once: true })
        },
        cancel: () => { delete document.body.dataset.spoken },
      }),
    })
  })
}

test('reads the current chapter with a local voice and stops on navigation', async ({ page }) => {
  await mockLocalVoice(page)
  await openBook(page)
  await page.getByRole('button', { name: 'Nghe sách', exact: true }).click()
  await expect(page.locator('select option[value="vi-remote"]')).toHaveCount(0)
  await expect(page.locator('select option[value="vi-local"]')).toHaveText('Vietnamese local (vi-VN)')
  await page.getByLabel('Giọng đọc').selectOption('vi-local')
  await page.getByRole('slider', { name: 'Tốc độ đọc' }).fill('1.25')
  await page.getByRole('button', { name: 'Phát từ vị trí đọc' }).click()
  const body = page.locator('body')
  await expect(body).toHaveAttribute('data-spoken', 'Một buổi sáng')
  await expect(body).toHaveAttribute('data-voice', 'vi-local')
  expect(Number(await body.getAttribute('data-rate'))).toBeCloseTo(0.85)
  await body.dispatchEvent('finish-utterance')
  await expect(body).toHaveAttribute('data-spoken', 'Trang sách mở ra một khoảng lặng.')
  await page.getByRole('button', { name: 'Tạm dừng' }).click()
  await body.dispatchEvent('finish-utterance')
  await expect(body).not.toHaveAttribute('data-spoken')
  await page.getByRole('button', { name: 'Đọc tiếp' }).click()
  await expect(body).toHaveAttribute('data-spoken', 'Trang sách mở ra một khoảng lặng.')
  await page.getByRole('button', { name: 'Đóng bảng' }).click()
  await page.getByRole('button', { name: 'Mục lục', exact: true }).click()
  await page.getByRole('button', { name: 'Những con đường', exact: true }).click()
  await expect(body).not.toHaveAttribute('data-spoken')
  await page.getByRole('button', { name: 'Nghe sách', exact: true }).click()
  await page.getByRole('button', { name: 'Phát từ vị trí đọc' }).click()
  await expect(body).toHaveAttribute('data-spoken', 'Những con đường')
  await body.dispatchEvent('finish-utterance')
  await expect(body).toHaveAttribute('data-spoken', 'Trang sách mở ra một khoảng lặng.')
  await page.getByRole('button', { name: 'Dừng', exact: true }).click()
  await expect(body).not.toHaveAttribute('data-spoken')
  await page.getByRole('button', { name: 'Đóng bảng' }).click()
  const progress = page.getByRole('slider', { name: 'Tiến độ đọc' })
  const previous = await progress.inputValue()
  await page.getByRole('button', { name: 'Trang sau', exact: true }).click()
  await expect(progress).not.toHaveValue(previous)
  await page.getByRole('button', { name: 'Nghe sách', exact: true }).click()
  await page.getByRole('button', { name: 'Phát từ vị trí đọc' }).click()
  await expect(body).toHaveAttribute('data-spoken')
  await expect(body).not.toHaveAttribute('data-spoken', 'Những con đường')
  await page.getByRole('button', { name: 'Đóng bảng' }).click()
  await page.getByRole('button', { name: 'Về thư viện', exact: true }).click()
  await expect(body).not.toHaveAttribute('data-spoken')
})

test('follows the spoken text to the next page and restores that page after reload', async ({ page }) => {
  await mockLocalVoice(page)
  await page.clock.install()
  await openBook(page)
  const progress = page.getByRole('slider', { name: 'Tiến độ đọc' })
  const initial = Number(await progress.inputValue())
  await page.getByRole('button', { name: 'Nghe sách', exact: true }).click()
  await page.getByLabel('Giọng đọc').selectOption('vi-local')
  await page.getByRole('button', { name: 'Phát từ vị trí đọc' }).click()
  const body = page.locator('body')
  await expect(body).toHaveAttribute('data-spoken', 'Một buổi sáng')
  for (let i = 0; i < 100 && Number(await progress.inputValue()) === initial; i++) {
    await body.dispatchEvent('finish-utterance')
    await page.clock.runFor(850)
  }
  const reached = await progress.inputValue()
  expect(Number(reached)).toBeGreaterThan(initial)
  await expect(page.getByRole('button', { name: 'Tạm dừng' })).toBeVisible()
  await page.reload()
  await page.getByRole('button', { name: 'Đọc Một khoảng lặng', exact: true }).click()
  await expect(progress).toHaveValue(reached)
})

test('synthesizes Vietnamese offline without system voices and requests media playback', async ({ page, context }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'audioSession', { value: { type: 'auto' } })
    Object.defineProperty(window, 'speechSynthesis', {
      value: Object.assign(new EventTarget(), { getVoices: () => [] }),
    })
    // The Windows WebKit test build lacks Web Audio. Keep the real WASM engine
    // and observe its PCM at the audio output boundary on that runner.
    if (!('AudioContext' in window)) Object.defineProperty(window, 'AudioContext', {
      value: class {
        destination = {}
        resume() { return Promise.resolve() }
        close() { return Promise.resolve() }
        createBuffer(_channels: number, length: number) {
          const samples = new Float32Array(length)
          return {
            copyToChannel: (data: Float32Array) => samples.set(data),
            getChannelData: () => samples,
          }
        }
        createBufferSource() {
          return {
            onended: null as (() => void) | null,
            connect() {}, disconnect() {}, start() {}, stop() { this.onended?.() },
          }
        }
      },
    })
    const createSource = AudioContext.prototype.createBufferSource
    AudioContext.prototype.createBufferSource = function () {
      const source = createSource.call(this)
      const start = source.start.bind(source)
      source.start = () => {
        const samples = source.buffer?.getChannelData(0)
        document.body.dataset.audible = String(samples?.some(sample => Math.abs(sample) > 0.01))
        document.body.dataset.segments = String(Number(document.body.dataset.segments ?? 0) + 1)
        document.body.addEventListener('finish-segment', () => source.stop(), { once: true })
        start()
      }
      return source
    }
  })
  await openBook(page)
  await page.evaluate(async () => { await navigator.serviceWorker.ready })
  await page.reload()
  await page.getByRole('button', { name: 'Đọc Một khoảng lặng', exact: true }).click()
  await page.getByRole('button', { name: 'Nghe sách', exact: true }).click()
  await page.getByRole('button', { name: 'Phát từ vị trí đọc' }).click()
  await expect(page.locator('body')).toHaveAttribute('data-audible', 'true', { timeout: 30000 })
  await page.getByRole('button', { name: 'Dừng', exact: true }).click()
  await context.setOffline(true)
  await page.reload()
  await page.getByRole('button', { name: 'Đọc Một khoảng lặng', exact: true }).click()
  await page.getByRole('button', { name: 'Nghe sách', exact: true }).click()
  await page.getByRole('button', { name: 'Phát từ vị trí đọc' }).click()
  const body = page.locator('body')
  await expect(body).toHaveAttribute('data-audible', 'true', { timeout: 30000 })
  const audioType = () => page.evaluate(() => (navigator as Navigator & { audioSession: { type: string } }).audioSession.type)
  expect(await audioType()).toBe('playback')
  await body.dispatchEvent('finish-segment')
  await expect(body).toHaveAttribute('data-segments', /[2-9]/, { timeout: 15000 })
  await page.getByRole('button', { name: 'Dừng', exact: true }).click()
  expect(await audioType()).toBe('auto')
})
