#!/usr/bin/env node
// WHAT  Fact 1 of issue #223: does gemini-nano-banana-2.1 accept the studio's whole image request
//       (text with the Kit's style, a reference image, JPEG, aspect ratio and size)?
// WHY   The services server moves a Vídeo's images to 2.1 on Nano Banana 3's daily limit. Only a
//       minimal request to 2.1 was seen to work (2026-12-06); this sends the request the server
//       sends, through the server's own code, so a refused field shows here first.
// HOW   One paid image (about USD 0.034 at 1K, USD 0.05 at 2K). The key is the maintainer's own,
//       typed in his terminal and never passed to an agent:
//         read -s -x -P "Gemini key: " GEMINI_API_KEY      (fish)
//         node scripts/provar-nano-banana.mjs [--size 1K|2K|4K] [--aspect 16:9] [--model 3]
//       It prints the answer (model, bytes, cost) or the refusal, with the key masked, and keeps
//       the image in a temporary folder it names.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { parseArgs } from 'node:util';
import { FALLBACK_IMAGE_MODEL, IMAGE_MODEL, generateImage } from '../plugin/estudio/mcp/imagery.mjs';
import { MODELO_DE_IMAGEM } from '../plugin/estudio/scripts/lib/layout.mjs';

const { values } = parseArgs({
  options: {
    size: { type: 'string', default: '1K' },
    aspect: { type: 'string', default: '16:9' },
    model: { type: 'string', default: '2.1' },
  },
});

// A small solid-colour PNG, standing in for a Kit's reference image.
function referencePng(width = 64, height = 64, [red, green, blue] = [32, 64, 96]) {
  const crcTable = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const crc = (bytes) => {
    let c = 0xffffffff;
    for (const byte of bytes) c = crcTable[(c ^ byte) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type, data) => {
    const length = Buffer.alloc(4);
    length.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
    const sum = Buffer.alloc(4);
    sum.writeUInt32BE(crc(body));
    return Buffer.concat([length, body, sum]);
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([8, 2, 0, 0, 0], 8);
  const row = Buffer.concat([Buffer.from([0]), Buffer.from(Array.from({ length: width }, () => [red, green, blue]).flat())]);
  const pixels = zlib.deflateSync(Buffer.concat(Array.from({ length: height }, () => row)));
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', header), chunk('IDAT', pixels), chunk('IEND', Buffer.alloc(0))]);
}

const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'provar-nano-banana-'));
const reference = path.join(folder, 'referencia.png');
fs.writeFileSync(reference, referencePng());
if (values.model === '2.1') {
  fs.writeFileSync(path.join(folder, MODELO_DE_IMAGEM), JSON.stringify({ schemaVersion: 1, modelo: FALLBACK_IMAGE_MODEL, motivo: 'probe' }));
}

try {
  const answer = await generateImage({
    prompt: 'A lighthouse on a rocky cliff at dusk, waves breaking below, seen from the sea',
    shows: 'place',
    era: 'today',
    people: 0,
    style: 'Dark cinematic, film grain, teal and amber palette.',
    folder,
    fileName: 'probe.jpg',
    references: [reference],
    aspectRatio: values.aspect,
    imageSize: values.size,
  }, process.env);
  console.log(JSON.stringify({ asked: values.model === '2.1' ? FALLBACK_IMAGE_MODEL : IMAGE_MODEL, ...answer }, null, 2));
} catch (error) {
  console.log(JSON.stringify({ refused: true, reason: error.reason, message: error.message, folder }, null, 2));
  process.exitCode = 1;
}
