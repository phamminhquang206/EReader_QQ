import { useCallback, useEffect, useRef, useState } from 'react'
import type { ReadAloudText } from '../types'
import { splitSpeech } from './spokenText'
import { beginPlaybackAudioSession, BundledVoice, VIETNAMESE_VOICE } from './bundledVoice'

type Playback = 'idle' | 'loading' | 'playing' | 'paused'
interface Session {
  parts: ReturnType<typeof splitSpeech>
  index: number
  offset: number
  remainingPause: number
  rate: number
  follow: ReadAloudText['follow']
  player: { voice: SpeechSynthesisVoice } | { bundled: BundledVoice }
  restoreAudioSession?: () => void
}

const localVoices = () => window.speechSynthesis.getVoices().filter(voice => voice.localService)
const baseLanguage = (lang: string) => lang.toLowerCase().split('-')[0]
const BASE_SPEECH_RATE = 0.68

export function useReadAloud() {
  const systemSupported = 'speechSynthesis' in window && 'SpeechSynthesisUtterance' in window
  const bundledSupported = 'AudioContext' in window && 'WebAssembly' in window && 'Worker' in window
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([])
  const [voiceId, setVoiceId] = useState('')
  const [rate, setRate] = useState(1)
  const [playback, setPlayback] = useState<Playback>('idle')
  const [error, setError] = useState('')
  const session = useRef<Session | null>(null)
  const active = useRef<AbortController | null>(null)

  const cancel = useCallback(() => {
    const playback = active.current
    active.current = null
    playback?.abort()
  }, [])
  const closeSession = useCallback(() => {
    const current = session.current
    session.current = null
    cancel()
    if (current && 'bundled' in current.player) current.player.bundled.close()
    current?.restoreAudioSession?.()
  }, [cancel])
  const stop = useCallback(() => {
    closeSession()
    setPlayback('idle')
    setError('')
  }, [closeSession])

  useEffect(() => {
    const synth = systemSupported ? window.speechSynthesis : undefined
    const refresh = () => { if (synth) setVoices(localVoices()) }
    refresh()
    synth?.addEventListener('voiceschanged', refresh)
    window.addEventListener('pagehide', stop)
    return () => {
      synth?.removeEventListener('voiceschanged', refresh)
      window.removeEventListener('pagehide', stop)
      closeSession()
    }
  }, [systemSupported, closeSession, stop])

  const speak = (current: Session) => {
    const part = current.parts[current.index]
    if (!part) { stop(); return }
    const controller = new AbortController()
    const { signal } = controller
    active.current = controller
    if (current.remainingPause > 0) {
      setPlayback('playing')
      const end = performance.now() + current.remainingPause
      const timer = window.setTimeout(() => {
        current.remainingPause = 0
        speak(current)
      }, current.remainingPause)
      signal.addEventListener('abort', () => {
        clearTimeout(timer)
        current.remainingPause = Math.max(0, end - performance.now())
      }, { once: true })
      return
    }
    const fail = () => {
      if (signal.aborted) return
      stop()
      setError('Không phát được giọng đọc này. Hãy thử lại hoặc chọn giọng khác.')
    }
    const startupTimer = window.setTimeout(fail, 'bundled' in current.player && current.index === 0 ? 180000 : 15000)
    const started = () => {
      clearTimeout(startupTimer)
      if (signal.aborted) return
      current.follow(part.start)
      setPlayback('playing')
    }
    signal.addEventListener('abort', () => clearTimeout(startupTimer), { once: true })
    const finish = () => {
      if (signal.aborted) return
      clearTimeout(startupTimer)
      current.follow(part.end)
      current.index += 1
      current.offset = 0
      current.remainingPause = part.pause
      speak(current)
    }
    const offset = current.offset
    const text = part.text.slice(offset)
    if ('bundled' in current.player) {
      const next = current.parts[current.index + 1]?.text
      void current.player.bundled.play(text, current.rate, signal, started, next).then(finish, fail)
      return
    }
    const utterance = new SpeechSynthesisUtterance(text)
    utterance.voice = current.player.voice
    utterance.lang = current.player.voice.lang
    utterance.rate = current.rate
    utterance.onstart = started
    utterance.onboundary = event => {
      if (!signal.aborted && event.name === 'word' && event.charIndex < utterance.text.length) {
        current.offset = offset + event.charIndex
      }
    }
    const cancelUtterance = () => window.speechSynthesis.cancel()
    utterance.onend = () => {
      signal.removeEventListener('abort', cancelUtterance)
      finish()
    }
    utterance.onerror = fail
    signal.addEventListener('abort', cancelUtterance, { once: true })
    try { window.speechSynthesis.speak(utterance) } catch { fail() }
  }

  const start = (getText: () => ReadAloudText | undefined) => {
    setError('')
    const available = systemSupported ? localVoices() : []
    setVoices(available)
    const content = getText()
    const parts = splitSpeech(content?.text ?? '')
    if (!content || !parts.length) {
      setError('Không tìm thấy văn bản để đọc từ vị trí này.')
      return
    }
    const language = baseLanguage(content.language)
    const explicit = available.find(voice => voice.voiceURI === voiceId)
    const bundled = bundledSupported && (voiceId === VIETNAMESE_VOICE || (!explicit && language === 'vi'))
    const voice = explicit ?? available.find(voice => baseLanguage(voice.lang) === language)
    if (!bundled && !voice) {
      setError('Hãy chọn một giọng đọc có sẵn phù hợp với ngôn ngữ của sách.')
      return
    }
    const restoreAudioSession = beginPlaybackAudioSession()
    try {
      const player = bundled ? { bundled: new BundledVoice() } : { voice: voice! }
      const leadingPause = parts[0].text ? 0 : parts.shift()!.pause
      const current = { parts, index: 0, offset: 0, remainingPause: leadingPause, player, rate: rate * BASE_SPEECH_RATE, follow: content.follow, restoreAudioSession }
      session.current = current
      setPlayback(bundled ? 'loading' : 'playing')
      speak(current)
    } catch {
      if (session.current) stop()
      else restoreAudioSession?.()
      setError('Không mở được trình phát giọng đọc trên thiết bị này.')
    }
  }

  const toggle = (getText: () => ReadAloudText | undefined) => {
    const current = session.current
    if (!current) start(getText)
    else if (active.current) {
      cancel()
      setPlayback('paused')
    } else {
      setPlayback('loading')
      speak(current)
    }
  }

  return { supported: systemSupported || bundledSupported, bundledSupported, voices, voiceId, setVoiceId, rate, setRate, playback, error, stop, toggle }
}
