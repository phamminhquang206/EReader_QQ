import { describe, expect, it } from 'vitest'
import { splitSpeech } from '../src/reader/spokenText'

describe('splitSpeech', () => {
  it('retains sentence punctuation and pauses longer at paragraph breaks', () => {
    expect(splitSpeech('Bạn nghe thấy không? Tôi nghe thấy.\nCánh cửa mở ra…')).toEqual([
      { text: 'Bạn nghe thấy không?', pause: 180 },
      { text: 'Tôi nghe thấy.', pause: 360 },
      { text: 'Cánh cửa mở ra…', pause: 360 },
    ])
  })

  it('uses a clause boundary in a sentence too long for the synthesizer', () => {
    const clause = 'Gió thổi qua những con phố, '
    const sentence = `${clause.repeat(5)}rồi lặng đi.`
    const chunks = splitSpeech(sentence)
    expect(chunks.length).toBeGreaterThan(1)
    expect(chunks[0].pause).toBe(100)
    expect(chunks.every(({ text }) => text.length <= 140)).toBe(true)
    expect(chunks.map(({ text }) => text).join(' ')).toBe(sentence)
  })
})
