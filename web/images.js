function jpegSize(data) {
  if (data.getUint16(0) !== 0xffd8) return null
  let index = 2
  while (index + 4 < data.byteLength && data.getUint8(index) === 255) {
    if (data.getUint8(index + 1) === 255) { index++; continue }
    const kind = data.getUint8(index + 1)
    if (kind === 0xda || kind === 0xd9) break
    const length = data.getUint16(index + 2)
    if (length < 2 || index + 2 + length > data.byteLength) break
    if ([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf].includes(kind) && length >= 8) {
      return [data.getUint16(index + 7), data.getUint16(index + 5)]
    }
    index += length + 2
  }
  return null
}

function webpSize(data) {
  if (data.getUint32(0) !== 0x52494646 || data.getUint32(8) !== 0x57454250) return null
  switch (data.getUint32(12)) {
    case 0x56503858:
      return [24, 27].map(index => 1 + data.getUint16(index, true) + (data.getUint8(index + 2) << 16))
    case 0x5650384c: {
      if (data.getUint8(20) !== 0x2f) return null
      const size = data.getUint32(21, true)
      return [1 + (size & 0x3fff), 1 + ((size >>> 14) & 0x3fff)]
    }
    case 0x56503820:
      if (data.getUint8(23) !== 0x9d || data.getUint16(24) !== 0x012a) return null
      return [data.getUint16(26, true) & 0x3fff, data.getUint16(28, true) & 0x3fff]
    default:
      return null
  }
}

export function imageDimensions(buffer, type) {
  const data = new DataView(buffer)
  let size
  if (data.byteLength >= 30) {
    if (type === 'image/png' && data.getBigUint64(0) === 0x89504e470d0a1a0an && data.getUint32(12) === 0x49484452) {
      size = [data.getUint32(16), data.getUint32(20)]
    }
    if (type === 'image/jpeg') size = jpegSize(data)
    if (type === 'image/webp') size = webpSize(data)
  }
  if (!size) throw Error('The image header is missing or unsupported.')
  return size
}
