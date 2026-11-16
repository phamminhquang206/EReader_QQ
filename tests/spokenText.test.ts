import { describe, expect, it } from 'vitest'
import { splitSpeech } from '../src/reader/spokenText'

describe('splitSpeech', () => {
  it('pauses at commas, sentence endings and line breaks without stacking pauses', () => {
    expect(splitSpeech('Tôi nghe thấy, nhưng chưa rõ. Bạn nghe được không?\r\nCánh cửa mở ra…')).toEqual([
      { text: 'Tôi nghe thấy,', pause: 300 },
      { text: 'nhưng chưa rõ.', pause: 500 },
      { text: 'Bạn nghe được không?', pause: 800 },
      { text: 'Cánh cửa mở ra…', pause: 800 },
    ])
  })

  it('keeps decimal commas within their numbers', () => {
    expect(splitSpeech('Mất 1,5 giây, rồi dừng.')).toEqual([
      { text: 'Mất 1,5 giây,', pause: 300 },
      { text: 'rồi dừng.', pause: 800 },
    ])
  })

  it('breaks long clauses at word boundaries', () => {
    const sentence = `${'Gió thổi qua những con phố '.repeat(6)}rồi lặng đi.`
    const chunks = splitSpeech(sentence)
    expect(chunks.length).toBeGreaterThan(1)
    expect(chunks[0].pause).toBe(0)
    expect(chunks.every(({ text }) => text.length <= 140)).toBe(true)
    expect(chunks.map(({ text }) => text).join(' ')).toBe(sentence)
  })
})
