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
  private frame = document.createElement('iframe')
  private ready: Promise<void>

  constructor() {
    // Unlock from the play button's gesture, before loading the model.
    const unlocked = this.context.resume()
    this.frame.hidden = true
    this.frame.title = 'Bộ tạo giọng đọc'
    this.frame.src = `${import.meta.env.BASE_URL}speech/engine.html`
    const loaded = new Promise<void>(resolve => { this.frame.onload = () => resolve() })
    this.ready = Promise.all([unlocked, loaded]).then(() => {})
    document.body.append(this.frame)
  }

  private async synthesize(text: string, rate: number, signal: AbortSignal) {
    await this.ready
    signal.throwIfAborted()
    return new Promise<AudioData>((resolve, reject) => {
      const channel = new MessageChannel()
      const abort = () => { channel.port1.close(); reject(signal.reason) }
      signal.addEventListener('abort', abort, { once: true })
      channel.port1.onmessage = ({ data }: MessageEvent<AudioData | null>) => {
        channel.port1.close()
        signal.removeEventListener('abort', abort)
        if (data) resolve(data)
        else reject(new Error('Speech synthesis failed'))
      }
      this.frame.contentWindow!.postMessage({ text, rate }, location.origin, [channel.port2])
    })
  }

  async play(text: string, rate: number, signal: AbortSignal, started: () => void) {
    const { samples, sampleRate } = await this.synthesize(text, rate, signal)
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
    })
  }

  close() {
    this.frame.remove()
    void this.context.close().catch(() => {})
  }
}
