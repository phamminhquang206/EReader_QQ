import { useCallback, useEffect, useRef, useState } from 'react'
import type { ReadAloudText } from '../types'
import { splitSpeech } from './spokenText'

type Playback = 'idle' | 'playing' | 'paused'
interface Session {
  parts: string[]
  index: number
  offset: number
  voice: SpeechSynthesisVoice
  rate: number
}

const localVoices = () => window.speechSynthesis.getVoices().filter(voice => voice.localService)
const baseLanguage = (lang: string) => lang.toLowerCase().split('-')[0]

export function useReadAloud() {
  const supported = 'speechSynthesis' in window && 'SpeechSynthesisUtterance' in window
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([])
  const [voiceId, setVoiceId] = useState('')
  const [rate, setRate] = useState(1)
  const [playback, setPlayback] = useState<Playback>('idle')
  const [error, setError] = useState('')
  const session = useRef<Session | null>(null)
  const active = useRef<SpeechSynthesisUtterance | null>(null)

  const cancel = useCallback(() => {
    if (!active.current) return
    active.current = null
    window.speechSynthesis.cancel()
  }, [])
  const stop = useCallback(() => {
    session.current = null
    cancel()
    setPlayback('idle')
  }, [cancel])

  useEffect(() => {
    if (!supported) return
    const synth = window.speechSynthesis
    const refresh = () => setVoices(localVoices())
    refresh()
    synth.addEventListener('voiceschanged', refresh)
    window.addEventListener('pagehide', stop)
    return () => {
      synth.removeEventListener('voiceschanged', refresh)
      window.removeEventListener('pagehide', stop)
      session.current = null
      cancel()
    }
  }, [supported, cancel, stop])

  const speak = (current: Session) => {
    const part = current.parts[current.index]
    if (!part) { stop(); return }
    const offset = current.offset
    const utterance = new SpeechSynthesisUtterance(part.slice(offset))
    utterance.voice = current.voice
    utterance.lang = current.voice.lang
    utterance.rate = current.rate
    utterance.onboundary = event => {
      if (active.current === utterance && event.name === 'word' && event.charIndex < utterance.text.length) {
        current.offset = offset + event.charIndex
      }
    }
    utterance.onend = () => {
      if (active.current !== utterance) return
      active.current = null
      current.index += 1
      current.offset = 0
      speak(current)
    }
    utterance.onerror = () => {
      if (active.current !== utterance) return
      active.current = null
      stop()
      setError('Không phát được giọng đọc này. Hãy thử chọn một giọng khác.')
    }
    active.current = utterance
    window.speechSynthesis.speak(utterance)
  }

  const start = (getText: () => ReadAloudText | undefined) => {
    setError('')
    const available = localVoices()
    setVoices(available)
    if (!available.length) {
      setError('Thiết bị chưa cung cấp giọng đọc trên máy cho trình duyệt.')
      return
    }
    const content = getText()
    const parts = splitSpeech(content?.text ?? '')
    if (!content || !parts.length) {
      setError('Không tìm thấy văn bản để đọc từ vị trí này.')
      return
    }
    const chosen = available.find(voice => voice.voiceURI === voiceId)
      ?? available.find(voice => baseLanguage(voice.lang) === baseLanguage(content.language))
    if (!chosen) {
      setError('Thiết bị chưa có giọng phù hợp với ngôn ngữ của sách. Hãy chọn giọng đọc có sẵn.')
      return
    }
    const current = { parts, index: 0, offset: 0, voice: chosen, rate }
    session.current = current
    setPlayback('playing')
    speak(current)
  }

  const toggle = (getText: () => ReadAloudText | undefined) => {
    if (!supported) return
    const current = session.current
    if (!current) start(getText)
    else if (active.current) {
      cancel()
      setPlayback('paused')
    } else {
      setPlayback('playing')
      speak(current)
    }
  }

  return { supported, voices, voiceId, setVoiceId, rate, setRate, playback, error, stop, toggle }
}
