export const VIETNAMESE_VOICE = 'bundled-vi'

export function beginPlaybackAudioSession() {
  const audio = (navigator as Navigator & { audioSession?: { type: string } }).audioSession
  if (!audio) return
  const previous = audio.type
  audio.type = 'playback'
  return () => { audio.type = previous }
}

interface AudioData { samples: Float32Array<ArrayBuffer>; sampleRate: number }

export class BundledVoice {
  private context = new AudioContext()
  private worker: Worker
  private ready: Promise<void>
  private lifetime = new AbortController()
  private prepared?: { text: string; data: Promise<AudioData>; signal: AbortSignal }

  constructor() {
    // Unlock from the play button's gesture, before loading the model.
    this.ready = this.context.resume()
    this.worker = new Worker(new URL('./piper.worker.ts', import.meta.url), { type: 'module' })
  }

  private async synthesize(text: string, rate: number, signal: AbortSignal) {
    await this.ready
    signal.throwIfAborted()
    const stopped = this.lifetime.signal
    stopped.throwIfAborted()
    return new Promise<AudioData>((resolve, reject) => {
      const channel = new MessageChannel()
      const cleanup = () => {
        channel.port1.close()
        signal.removeEventListener('abort', abort)
        stopped.removeEventListener('abort', abort)
        this.worker.removeEventListener('error', fail)
      }
      const abort = () => { cleanup(); reject(signal.reason ?? stopped.reason) }
      const fail = () => { cleanup(); reject(new Error('Speech worker failed')) }
      signal.addEventListener('abort', abort, { once: true })
      stopped.addEventListener('abort', abort, { once: true })
      this.worker.addEventListener('error', fail, { once: true })
      channel.port1.onmessage = ({ data }: MessageEvent<AudioData | null>) => {
        cleanup()
        if (data) resolve(data)
        else reject(new Error('Speech synthesis failed'))
      }
      this.worker.postMessage({ text, rate }, [channel.port2])
    })
  }

  async play(text: string, rate: number, signal: AbortSignal, started: () => void, next?: string) {
    const prepared = this.prepared
    this.prepared = undefined
    const data = prepared?.text === text && !prepared.signal.aborted ? prepared.data : this.synthesize(text, rate, signal)
    const { samples, sampleRate } = await data
    signal.throwIfAborted()
    const buffer = this.context.createBuffer(1, samples.length, sampleRate)
    buffer.copyToChannel(samples, 0)
    const source = this.context.createBufferSource()
    source.buffer = buffer
    source.connect(this.context.destination)
    await new Promise<void>(resolve => {
      const abort = () => source.stop()
      signal.addEventListener('abort', abort, { once: true })
      source.onended = () => {
        signal.removeEventListener('abort', abort)
        source.disconnect()
        resolve()
      }
      source.start()
      started()
      if (next) {
        const data = this.synthesize(next, rate, signal)
        this.prepared = { text: next, data, signal }
        // Playback will handle an error if the next segment is still needed.
        void data.catch(() => {})
      }
    })
  }

  close() {
    this.lifetime.abort()
    this.worker.terminate()
    void this.context.close().catch(() => {})
  }
}
