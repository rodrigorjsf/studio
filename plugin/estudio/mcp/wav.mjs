import { Refusal } from './refusal.mjs';

const WAV_HEADER_BYTES = 44;
const FADE_MILLISECONDS = 10;
const BYTES_PER_SAMPLE = 2;

const unreadableAudio = () => new Refusal('unexpected', 'The provider answered with audio the studio cannot read.');

function samplesOf(bytes) {
  const copy = new Uint8Array(bytes);
  return new Int16Array(copy.buffer, 0, copy.length / BYTES_PER_SAMPLE);
}

function decodeWav(buffer) {
  let format = null;
  let offset = 12;
  while (offset + 8 <= buffer.length) {
    const name = buffer.toString('latin1', offset, offset + 4);
    const declaredSize = buffer.readUInt32LE(offset + 4);
    const body = offset + 8;
    if (name === 'fmt ' && body + 16 <= buffer.length) {
      format = {
        tag: buffer.readUInt16LE(body),
        channels: buffer.readUInt16LE(body + 2),
        sampleRate: buffer.readUInt32LE(body + 4),
        bitsPerSample: buffer.readUInt16LE(body + 14),
      };
    }
    if (name === 'data') {
      const size = Math.min(declaredSize, buffer.length - body);
      const isMono16BitPcm = format && format.tag === 1 && format.channels === 1 && format.bitsPerSample === 16;
      if (!isMono16BitPcm || size < BYTES_PER_SAMPLE) throw unreadableAudio();
      return { sampleRate: format.sampleRate, samples: samplesOf(buffer.subarray(body, body + size - (size % BYTES_PER_SAMPLE))) };
    }
    offset = body + declaredSize + (declaredSize % 2);
  }
  throw unreadableAudio();
}

export function decodeAudio(buffer, rawSampleRate = null) {
  if (buffer.length >= 12 && buffer.toString('latin1', 0, 4) === 'RIFF') return decodeWav(buffer);
  if (rawSampleRate === null || buffer.length < BYTES_PER_SAMPLE) throw unreadableAudio();
  return { sampleRate: rawSampleRate, samples: samplesOf(buffer.subarray(0, buffer.length - (buffer.length % BYTES_PER_SAMPLE))) };
}

const fadeLengthOf = (sampleRate, clipLength) => Math.min(Math.round((sampleRate * FADE_MILLISECONDS) / 1000), Math.floor(clipLength / 2));

export function fadedEdges(samples, sampleRate) {
  const faded = Int16Array.from(samples);
  const fade = fadeLengthOf(sampleRate, faded.length);
  for (let position = 0; position < fade; position += 1) {
    const gain = position / fade;
    faded[position] *= gain;
    faded[faded.length - 1 - position] *= gain;
  }
  return faded;
}

export const silence = (seconds, sampleRate) => new Int16Array(Math.round(seconds * sampleRate));

export function joinWithoutClicks(clips, sampleRate) {
  const joined = new Int16Array(clips.reduce((total, clip) => total + clip.length, 0));
  let start = 0;
  clips.forEach((clip, index) => {
    joined.set(clip, start);
    const fade = fadeLengthOf(sampleRate, clip.length);
    if (index > 0) {
      for (let position = 0; position < fade; position += 1) joined[start + position] *= position / fade;
    }
    if (index < clips.length - 1) {
      const end = start + clip.length;
      for (let position = 0; position < fade; position += 1) joined[end - 1 - position] *= position / fade;
    }
    start += clip.length;
  });
  return joined;
}

export function encodeWav(samples, sampleRate) {
  const dataBytes = samples.length * BYTES_PER_SAMPLE;
  const header = Buffer.alloc(WAV_HEADER_BYTES);
  header.write('RIFF', 0, 'latin1');
  header.writeUInt32LE(WAV_HEADER_BYTES - 8 + dataBytes, 4);
  header.write('WAVEfmt ', 8, 'latin1');
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(sampleRate * BYTES_PER_SAMPLE, 28);
  header.writeUInt16LE(BYTES_PER_SAMPLE, 32);
  header.writeUInt16LE(16, 34);
  header.write('data', 36, 'latin1');
  header.writeUInt32LE(dataBytes, 40);
  return Buffer.concat([header, Buffer.from(samples.buffer, samples.byteOffset, dataBytes)]);
}
