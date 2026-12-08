import { describe, expect, it } from 'vitest'
import { splitSpeech } from '../src/reader/spokenText'

describe('splitSpeech', () => {
  it('pauses at commas, sentence endings and line breaks without stacking pauses', () => {
    expect(splitSpeech('Tôi nghe thấy, nhưng chưa rõ. Bạn nghe được không?\r\nCánh cửa mở ra.')).toEqual([
      { text: 'Tôi nghe thấy,', pause: 300 },
      { text: 'nhưng chưa rõ.', pause: 500 },
      { text: 'Bạn nghe được không?', pause: 800 },
      { text: 'Cánh cửa mở ra.', pause: 800 },
    ])
  })

  it('uses silent pauses for hesitations and scene breaks without stacking paragraph pauses', () => {
    expect(splitSpeech('Tôi... không biết…\r\nĐể tôi xem.\n o0o \nSáng hôm sau.')).toEqual([
      { text: 'Tôi', pause: 1000 },
      { text: 'không biết', pause: 1000 },
      { text: 'Để tôi xem.', pause: 2000 },
      { text: 'Sáng hôm sau.', pause: 800 },
    ])
    expect(splitSpeech('O0O\nMột ngày mới.')).toEqual([
      { text: '', pause: 2000 },
      { text: 'Một ngày mới.', pause: 800 },
    ])
    expect(splitSpeech('… (7)\no0o')).toEqual([])
  })

  it('drops note markers and normalizes Vietnamese words while preserving other numbers', () => {
    expect(splitSpeech('Tôi(1) nghe tiếng go\u0323i (7) năm 2026.\nHôm(12)qua có 2 người.\n(3)')).toEqual([
      { text: 'Tôi nghe tiếng gọi năm 2026.', pause: 800 },
      { text: 'Hôm qua có 2 người.', pause: 800 },
    ])
    expect(splitSpeech('Một khoảng lă\u00ad\u0323ng.')[0].text).toBe('Một khoảng lặng.')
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
