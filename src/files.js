import {open, mkdir, mkdtemp, rename, rm, writeFile, lstat} from 'node:fs/promises'
import {constants} from 'node:fs'
import {dirname, basename, resolve, join} from 'node:path'
import {createHash} from 'node:crypto'
import {deflateSync} from 'node:zlib'
import {assert} from './ast.js'

export const digest = bytes => createHash('sha256').update(bytes).digest('hex')
export const pretty = value => JSON.stringify(value, null, 2) + '\n'

export async function boundedFile(path, max) {
  const file = await open(path, constants.O_RDONLY | constants.O_NONBLOCK)
  try {
    const stat = await file.stat()
    assert(stat.isFile() && stat.size <= max, path, 'not a bounded regular file', 'WORK_LIMIT')
    const buffer = Buffer.alloc(stat.size + 1)
    let length = 0
    while (length < buffer.length) {
      const chunk = await file.read(buffer, length, buffer.length - length, length)
      if (chunk.bytesRead === 0) break
      length += chunk.bytesRead
    }
    assert(length === stat.size, path, 'file size changed during read', 'INVALID_INPUT')
    return buffer.subarray(0, length)
  } finally { await file.close() }
}

function validateRGB(image) {
  assert(image && Number.isInteger(image.width) && image.width > 0 &&
    Number.isInteger(image.height) && image.height > 0 &&
    image.width * image.height <= 1_048_576 && image.pixels instanceof Uint8Array &&
    image.pixels.length === image.width * image.height * 3,
    'image', 'invalid RGB image dimensions or payload', 'INVALID_INPUT')
}

export function ppm(image) {
  validateRGB(image)
  return Buffer.concat([Buffer.from('P6\n' + image.width + ' ' + image.height + '\n255\n'), image.pixels])
}

export function readPPM(data) {
  let cursor = 0
  const whitespace = byte => byte === 32 || (byte >= 9 && byte <= 13)
  function token() {
    while (cursor < Math.min(2048, data.length)) {
      if (data[cursor] === 35) {
        while (cursor < Math.min(2048, data.length) && data[cursor] !== 10 && data[cursor] !== 13) cursor++
      } else if (whitespace(data[cursor])) {
        cursor++
      } else break
    }
    const start = cursor
    while (cursor < Math.min(2048, data.length) && !whitespace(data[cursor])) cursor++
    // latin1 preserves invalid high-bit bytes so the token grammar rejects them.
    return data.toString('latin1', start, cursor)
  }
  assert(token() === 'P6', 'reference', 'expected binary P6 PPM', 'INVALID_REFERENCE')
  const widthToken = token()
  const heightToken = token()
  const width = Number(widthToken)
  const height = Number(heightToken)
  assert(/^[0-9]+$/.test(widthToken) && /^[0-9]+$/.test(heightToken) && Number.isInteger(width) && width > 0 && Number.isInteger(height) && height > 0 &&
    width * height <= 1_048_576 && token() === '255', 'reference', 'invalid PPM dimensions or max value', 'INVALID_REFERENCE')
  assert(whitespace(data[cursor]), 'reference', 'missing PPM binary separator', 'INVALID_REFERENCE')
  const payloadLength = width * height * 3
  // A lone CR separator followed by a pixel of value LF is indistinguishable
  // in the prefix from CRLF. The exact payload length resolves the boundary.
  cursor += data[cursor] === 13 && data[cursor + 1] === 10 &&
    data.length - cursor === payloadLength + 2 ? 2 : 1
  assert(data.length - cursor === payloadLength, 'reference', 'wrong PPM payload length', 'INVALID_REFERENCE')
  return {width, height, pixels: new Uint8Array(data.subarray(cursor))}
}

const crcTable = Uint32Array.from({length: 256}, (_, index) => {
  let crc = index
  for (let i = 0; i < 8; i++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0)
  return crc
})

function pngChunk(type, bytes) {
  const header = Buffer.alloc(8)
  header.writeUInt32BE(bytes.length)
  header.write(type, 4)
  let crc = 0xffffffff
  for (const chunk of [header.subarray(4), bytes]) {
    for (const byte of chunk) crc = (crc >>> 8) ^ crcTable[(crc ^ byte) & 255]
  }
  const trailer = Buffer.alloc(4)
  trailer.writeUInt32BE((crc ^ 0xffffffff) >>> 0)
  return Buffer.concat([header, bytes, trailer])
}

export function png(image) {
  validateRGB(image)
  const header = Buffer.alloc(13)
  header.writeUInt32BE(image.width)
  header.writeUInt32BE(image.height, 4)
  header[8] = 8
  header[9] = 2
  const stride = image.width * 3 + 1
  const rows = Buffer.alloc(stride * image.height)
  for (let y = 0; y < image.height; y++) {
    rows.set(image.pixels.subarray(y * image.width * 3, (y + 1) * image.width * 3), y * stride + 1)
  }
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), pngChunk('IHDR', header),
    pngChunk('IDAT', deflateSync(rows)), pngChunk('IEND', Buffer.alloc(0))])
}

export async function writeBundle(destination, entries) {
  const out = resolve(destination)
  await mkdir(dirname(out), {recursive: true})
  const lock = out + '.writing'
  await mkdir(lock)
  let stage
  try {
    const found = await lstat(out).catch(error => {
      if (error.code !== 'ENOENT') throw error
    })
    assert(!found, out, 'output already exists', 'OUTPUT_EXISTS')
    stage = await mkdtemp(join(dirname(out), '.' + basename(out) + '-'))
    for (const [name, contents] of Object.entries(entries)) {
      assert(/^[a-z0-9_.-]+$/i.test(name) && !['.', '..'].includes(name), 'output', 'invalid bundle entry')
      await writeFile(join(stage, name), contents, {flag: 'wx'})
    }
    await rename(stage, out)
  } finally {
    if (stage) await rm(stage, {force: true, recursive: true})
    await rm(lock, {force: true, recursive: true})
  }
  return out
}
