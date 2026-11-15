// SPDX-License-Identifier: GPL-3.0-or-later
import { SanoTTS } from './runtime/index.js'

const assetBase = new URL('./runtime/', import.meta.url).href
const voiceBase = new URL('./model/', import.meta.url).href
let engine

window.addEventListener('message', async event => {
  const [reply] = event.ports
  if (event.origin !== location.origin || event.source !== parent || !reply) return
  try {
    const { text, rate } = event.data
    engine ??= SanoTTS.load({ assetBase }).then(async tts => {
      const { meta } = await tts.loadVoice('vietnamese', { voiceBase })
      return { tts, lengthScale: meta.length_scale }
    })
    const { tts, lengthScale } = await engine
    const { samples, sampleRate } = await tts.synthesize(text.normalize('NFC'), {
      voice: 'vietnamese', voiceBase, lengthScale: lengthScale / rate,
    })
    reply.postMessage({ samples, sampleRate }, [samples.buffer])
  } catch {
    reply.postMessage(null)
  } finally {
    reply.close()
  }
})
