import { expect, test } from '@playwright/test'
import { makeEPUB } from './fixtures'

test('reads the current chapter with a local voice and stops on navigation', async ({ page }) => {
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
          document.body.dataset.spoken = utterance.text
          document.body.dataset.voice = utterance.voice?.voiceURI
          document.body.dataset.rate = String(utterance.rate)
          document.body.addEventListener('finish-utterance', () => utterance.onend?.call(utterance, {} as SpeechSynthesisEvent), { once: true })
        },
        cancel: () => { delete document.body.dataset.spoken },
      }),
    })
  })
  await page.goto('/')
  await page.getByLabel('Chọn file sách', { exact: true }).setInputFiles({
    name: 'truyen.epub', mimeType: 'application/epub+zip', buffer: makeEPUB(),
  })
  await page.getByRole('button', { name: 'Về thư viện', exact: true }).click()
  await page.getByRole('button', { name: 'Đọc Một khoảng lặng', exact: true }).click()
  await page.getByRole('button', { name: 'Nghe sách', exact: true }).click()
  await expect(page.locator('select option')).toHaveText(['Tự động theo ngôn ngữ sách', 'Vietnamese local (vi-VN)'])
  await page.getByRole('slider', { name: 'Tốc độ đọc' }).fill('1.25')
  await page.getByRole('button', { name: 'Phát từ vị trí đọc' }).click()
  const body = page.locator('body')
  await expect(body).toHaveAttribute('data-spoken', 'Một buổi sáng')
  await expect(body).toHaveAttribute('data-voice', 'vi-local')
  await expect(body).toHaveAttribute('data-rate', '1.25')
  await body.dispatchEvent('finish-utterance')
  await expect(body).toHaveAttribute('data-spoken', /Đoạn 1 của chương 1/)
  await page.getByRole('button', { name: 'Tạm dừng' }).click()
  await body.dispatchEvent('finish-utterance')
  await expect(body).not.toHaveAttribute('data-spoken')
  await page.getByRole('button', { name: 'Đọc tiếp' }).click()
  await expect(body).toHaveAttribute('data-spoken', /Đoạn 1 của chương 1/)
  await page.getByRole('button', { name: 'Đóng bảng' }).click()
  await page.getByRole('button', { name: 'Mục lục', exact: true }).click()
  await page.getByRole('button', { name: 'Những con đường', exact: true }).click()
  await expect(body).not.toHaveAttribute('data-spoken')
  await page.getByRole('button', { name: 'Nghe sách', exact: true }).click()
  await page.getByRole('button', { name: 'Phát từ vị trí đọc' }).click()
  await expect(body).toHaveAttribute('data-spoken', 'Những con đường')
  await body.dispatchEvent('finish-utterance')
  await expect(body).toHaveAttribute('data-spoken', /Đoạn 1 của chương 2/)
  const firstParagraph = await body.getAttribute('data-spoken')
  await page.getByRole('button', { name: 'Dừng', exact: true }).click()
  await expect(body).not.toHaveAttribute('data-spoken')
  await page.getByRole('button', { name: 'Đóng bảng' }).click()
  const progress = page.getByRole('slider', { name: 'Tiến độ đọc' })
  const previous = await progress.inputValue()
  await page.getByRole('button', { name: 'Trang sau', exact: true }).click()
  await expect(progress).not.toHaveValue(previous)
  await page.getByRole('button', { name: 'Nghe sách', exact: true }).click()
  await page.getByRole('button', { name: 'Phát từ vị trí đọc' }).click()
  await expect(body).toHaveAttribute('data-spoken', /của chương 2/)
  await expect(body).not.toHaveAttribute('data-spoken', firstParagraph!)
  await page.getByRole('button', { name: 'Đóng bảng' }).click()
  await page.getByRole('button', { name: 'Về thư viện', exact: true }).click()
  await expect(body).not.toHaveAttribute('data-spoken')
})
