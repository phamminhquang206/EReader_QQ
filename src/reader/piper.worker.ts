// SPDX-License-Identifier: GPL-3.0-or-later
import phonemizer from '@diffusionstudio/piper-wasm'
import { env, InferenceSession, Tensor } from 'onnxruntime-web/wasm'

const runtime = new URL(`${import.meta.env.BASE_URL}speech/runtime/piper1-ort122/`, self.location.origin)
const model = new URL(`${import.meta.env.BASE_URL}speech/voice/vais1000-ec7c89e2.onnx`, self.location.origin)
env.wasm.numThreads = 1
env.wasm.wasmPaths = runtime.href

let engine: ReturnType<typeof loadEngine> | undefined

async function loadEngine() {
  let output = ''
  const [session, phonemes] = await Promise.all([
    InferenceSession.create(model.href, { executionProviders: ['wasm'] }),
    phonemizer({
      noInitialRun: true,
      print: value => { output = value },
      locateFile: name => new URL(name, runtime).href,
    }),
  ])
  return {
    session,
    getIds(text: string): number[] {
      output = ''
      phonemes.callMain(['-l', 'vi', '--input', JSON.stringify([{ text }]), '--espeak_data', '/espeak-ng-data'])
      return JSON.parse(output).phoneme_ids
    },
  }
}

self.addEventListener('message', async ({ data, ports: [reply] }: MessageEvent<{ text: string; rate: number }>) => {
  if (!reply) return
  try {
    engine ??= loadEngine()
    const { session, getIds } = await engine
    const ids = getIds(data.text.normalize('NFC'))
    const { output } = await session.run({
      input: new Tensor('int64', BigInt64Array.from(ids.map(BigInt)), [1, ids.length]),
      input_lengths: new Tensor('int64', BigInt64Array.of(BigInt(ids.length)), [1]),
      // Reduce variation in sound and phoneme duration for more consistent diction.
      scales: new Tensor('float32', [0.55, 1 / data.rate, 0.45], [3]),
    })
    const samples = (output.data as Float32Array).slice()
    reply.postMessage({ samples, sampleRate: 22050 }, [samples.buffer])
  } catch {
    reply.postMessage(null)
  } finally {
    reply.close()
  }
})
