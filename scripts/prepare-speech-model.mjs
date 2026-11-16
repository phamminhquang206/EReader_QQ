import { createHash } from 'node:crypto'
import { createReadStream, createWriteStream } from 'node:fs'
import { mkdir, rename, rm } from 'node:fs/promises'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'

const directory = new URL('../public/speech/voice/', import.meta.url)
const model = new URL('vais1000-ec7c89e2.onnx', directory)
const sha256 = 'ec7c89e2c85f4d1edc24b6120c18aaf1bda614f06b511567eb9c7c0de15e2dab'
const source = 'https://huggingface.co/rhasspy/piper-voices/resolve/2f8dbe0/vi/vi_VN/vais1000/medium/vi_VN-vais1000-medium.onnx'

async function checksum(file) {
  const hash = createHash('sha256')
  for await (const chunk of createReadStream(file)) hash.update(chunk)
  return hash.digest('hex')
}

const cached = await checksum(model).catch(error => {
  if (error.code !== 'ENOENT') throw error
})
if (cached !== sha256) {
  await mkdir(directory, { recursive: true })
  const temporary = new URL(`vais1000-${process.pid}.tmp`, directory)
  try {
    console.log('Downloading the Vietnamese Piper voice for the static build…')
    const response = await fetch(source, { signal: AbortSignal.timeout(180000) })
    if (!response.ok || !response.body) throw new Error(`Voice download failed: HTTP ${response.status}`)
    await pipeline(Readable.fromWeb(response.body), createWriteStream(temporary))
    if (await checksum(temporary) !== sha256) throw new Error('Unexpected checksum for the Vietnamese voice')
    await rename(temporary, model)
  } finally {
    await rm(temporary, { force: true })
  }
}
