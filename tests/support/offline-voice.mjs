import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after } from 'node:test';

export const OFFLINE_VOICE = 'pt_BR-cadu-medium';
export const OFFLINE_SAMPLE_RATE = 22050;
export const OFFLINE_TONE_HERTZ = 450;

const temporaryFolders = [];
after(() => {
  temporaryFolders.forEach((folder) => fs.rmSync(folder, { recursive: true, force: true }));
});

export function newTemporaryFolder(prefix) {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  temporaryFolders.push(folder);
  return folder;
}

const standInEngine = `#!${process.execPath}
const fs = require('node:fs');
const args = process.argv.slice(2);
const log = process.env.STAND_IN_LOG;
const heard = fs.readFileSync(0, 'utf8').split('\\n').filter((line) => line.trim() !== '');
if (log) fs.appendFileSync(log, JSON.stringify({ args, heard, environment: Object.keys(process.env) }) + '\\n');
if (process.env.STAND_IN_FAILS) {
  process.stderr.write(process.env.STAND_IN_FAILS);
  process.exit(1);
}
const model = args[args.indexOf('-m') + 1];
const rate = JSON.parse(fs.readFileSync(model + '.json', 'utf8')).audio.sample_rate;
const samples = new Int16Array(rate * heard.length);
for (let index = 0; index < samples.length; index += 1) samples[index] = Math.round(12000 * Math.sin((2 * Math.PI * ${OFFLINE_TONE_HERTZ} * index) / rate));
process.stdout.write(Buffer.from(samples.buffer));
`;

export function installOfflineVoice({ engine = true, voice = OFFLINE_VOICE, sampleRate = OFFLINE_SAMPLE_RATE } = {}) {
  const data = newTemporaryFolder('estudio-dados-');
  if (engine) {
    const bin = path.join(data, 'runtime', 'python', 'bin');
    fs.mkdirSync(bin, { recursive: true });
    fs.writeFileSync(path.join(bin, 'piper'), standInEngine, { mode: 0o755 });
  }
  if (voice) {
    const folder = path.join(data, 'modelos', 'voz', voice);
    fs.mkdirSync(folder, { recursive: true });
    fs.writeFileSync(path.join(folder, `${voice}.onnx`), 'onnx');
    fs.writeFileSync(path.join(folder, `${voice}.onnx.json`), JSON.stringify({ audio: { sample_rate: sampleRate } }));
  }
  const log = path.join(data, 'engine.log');
  const runs = () => (fs.existsSync(log) ? fs.readFileSync(log, 'utf8').trim().split('\n').map((line) => JSON.parse(line)) : []);
  return { data, log, runs, environment: { CLAUDE_PLUGIN_DATA: data, STAND_IN_LOG: log } };
}

export function frequencyOf(samples, sampleRate) {
  let crossings = 0;
  for (let index = 1; index < samples.length; index += 1) {
    if (samples[index - 1] < 0 !== samples[index] < 0) crossings += 1;
  }
  return crossings / 2 / (samples.length / sampleRate);
}
