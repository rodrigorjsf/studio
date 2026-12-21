import zlib from 'node:zlib';

const SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const COLOR_TYPE = { truecolor: 2, indexed: 3, truecolorAlpha: 6 };
const SAMPLES_PER_PIXEL = { [COLOR_TYPE.truecolor]: 3, [COLOR_TYPE.indexed]: 1, [COLOR_TYPE.truecolorAlpha]: 4 };

function chunksOf(buffer) {
  if (!buffer.subarray(0, SIGNATURE.length).equals(SIGNATURE)) throw new Error('not a PNG file');
  const chunks = [];
  let at = SIGNATURE.length;
  while (at < buffer.length) {
    const length = buffer.readUInt32BE(at);
    chunks.push({ type: buffer.toString('latin1', at + 4, at + 8), data: buffer.subarray(at + 8, at + 8 + length) });
    at += 12 + length;
  }
  return chunks;
}

function paeth(left, up, upLeft) {
  const estimate = left + up - upLeft;
  const toLeft = Math.abs(estimate - left);
  const toUp = Math.abs(estimate - up);
  const toUpLeft = Math.abs(estimate - upLeft);
  if (toLeft <= toUp && toLeft <= toUpLeft) return left;
  return toUp <= toUpLeft ? up : upLeft;
}

function unfilter(raw, rowBytes, rows, bytesPerPixel) {
  const out = Buffer.alloc(rowBytes * rows);
  for (let row = 0; row < rows; row += 1) {
    const filter = raw[row * (rowBytes + 1)];
    for (let column = 0; column < rowBytes; column += 1) {
      const value = raw[row * (rowBytes + 1) + 1 + column];
      const left = column >= bytesPerPixel ? out[row * rowBytes + column - bytesPerPixel] : 0;
      const up = row > 0 ? out[(row - 1) * rowBytes + column] : 0;
      const upLeft = row > 0 && column >= bytesPerPixel ? out[(row - 1) * rowBytes + column - bytesPerPixel] : 0;
      const predictor = [0, left, up, (left + up) >> 1, paeth(left, up, upLeft)][filter];
      if (predictor === undefined) throw new Error(`unknown PNG filter ${filter}`);
      out[row * rowBytes + column] = (value + predictor) & 0xff;
    }
  }
  return out;
}

export function decodePng(buffer) {
  const chunks = chunksOf(buffer);
  const header = chunks.find((chunk) => chunk.type === 'IHDR').data;
  const width = header.readUInt32BE(0);
  const height = header.readUInt32BE(4);
  const [bitDepth, colorType, , , interlace] = header.subarray(8, 13);
  if (bitDepth !== 8 || interlace !== 0 || !(colorType in SAMPLES_PER_PIXEL)) throw new Error('only 8-bit, non-interlaced truecolor, indexed and truecolor-alpha PNGs are read');
  const samples = SAMPLES_PER_PIXEL[colorType];
  const raw = zlib.inflateSync(Buffer.concat(chunks.filter((chunk) => chunk.type === 'IDAT').map((chunk) => chunk.data)));
  const scanlines = unfilter(raw, width * samples, height, samples);
  const palette = chunks.find((chunk) => chunk.type === 'PLTE')?.data;
  const transparency = chunks.find((chunk) => chunk.type === 'tRNS')?.data;
  const data = new Uint8Array(width * height * 4);
  for (let pixel = 0; pixel < width * height; pixel += 1) {
    const source = pixel * samples;
    const target = pixel * 4;
    if (colorType === COLOR_TYPE.indexed) {
      const entry = scanlines[source];
      data.set(palette.subarray(entry * 3, entry * 3 + 3), target);
      data[target + 3] = transparency && entry < transparency.length ? transparency[entry] : 255;
    } else {
      data.set(scanlines.subarray(source, source + 3), target);
      data[target + 3] = colorType === COLOR_TYPE.truecolorAlpha ? scanlines[source + 3] : 255;
    }
  }
  return { width, height, data };
}

function chunk(type, data) {
  const body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const checksum = Buffer.alloc(4);
  checksum.writeUInt32BE(zlib.crc32(body));
  return Buffer.concat([length, body, checksum]);
}

export function encodePng({ width, height, data }) {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([8, COLOR_TYPE.truecolorAlpha, 0, 0, 0], 8);
  const rowBytes = width * 4;
  const scanlines = Buffer.alloc((rowBytes + 1) * height);
  for (let row = 0; row < height; row += 1) {
    Buffer.from(data.buffer, data.byteOffset + row * rowBytes, rowBytes).copy(scanlines, row * (rowBytes + 1) + 1);
  }
  return Buffer.concat([SIGNATURE, chunk('IHDR', header), chunk('IDAT', zlib.deflateSync(scanlines, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}
