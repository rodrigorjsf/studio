// Programs that answer like Blender, ffmpeg and ffprobe when `animar` runs them, so its rules are tested
// on a computer with none of them. The Blender writes the files the real one would, each different when
// the script, the size or the samples are, and keeps every request so a test can read what was asked. The
// ffmpeg writes how many frames it was given, and the ffprobe reads that back.
import fs from 'node:fs';
import path from 'node:path';
import { newTemporaryFolder } from './temporary-folder.mjs';

const blenderProgram = ({ log, version, card }) => `#!${process.execPath}
const fs = require('node:fs');
const path = require('node:path');
const args = process.argv.slice(2);
if (args.includes('--version')) { console.log('Blender ${version}\\n\\tbuild date: 2026-11-01'); process.exit(0); }
const request = JSON.parse(fs.readFileSync(args[args.indexOf('--') + 1], 'utf8'));
fs.appendFileSync(${JSON.stringify(log)}, JSON.stringify({ args, request }) + '\\n');
const say = (event) => console.log('ESTUDIO ' + JSON.stringify(event));
if (request.motor === 'cycles' && ${JSON.stringify(!card)}) { say({ evento: 'sem-placa' }); process.exit(1); }
say({ evento: 'placa', placa: ${JSON.stringify(card)} });
if (!fs.existsSync(request.blend)) fs.writeFileSync(request.blend, 'model');
const shot = request.cena;
const script = fs.readFileSync(shot.roteiro, 'utf8');
if (script.includes('raise')) { console.error('RuntimeError: no object named mastro'); process.exit(1); }
const draw = (file, frame, amostras) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify([fs.readFileSync(request.modelo, 'utf8'), script, request.motor, request.meia, amostras, frame]));
};
for (const [frame, file] of shot.soltos ?? []) draw(file, frame, request.amostras);
const { de, ate, passo } = shot.trecho ?? { de: 1, ate: shot.quadros, passo: 1 };
if (shot.pasta) for (let frame = de; frame <= ate; frame += passo) draw(path.join(shot.pasta, String(frame).padStart(4, '0') + '.png'), frame, request.amostras);
if (shot.inteiro) draw(shot.inteiro.arquivo, shot.inteiro.quadro, shot.inteiro.amostras);
say({ evento: 'cena', segundos: 2.5, segundosPorQuadro: 0.5, segundosDoInteiro: shot.inteiro ? 10 : null });
say({ evento: 'fim' });
`;

const ffmpegProgram = `#!${process.execPath}
const fs = require('node:fs');
const path = require('node:path');
const args = process.argv.slice(2);
if (args.includes('-version')) process.exit(0);
const folder = path.dirname(args[args.indexOf('-i') + 1]);
const frames = fs.readdirSync(folder).filter((name) => /^\\d{4}\\.png$/.test(name)).sort();
fs.writeFileSync(args.at(-1), JSON.stringify({ frames: frames.length, first: fs.readFileSync(path.join(folder, frames[0]), 'utf8') }));
`;

const ffprobeProgram = `#!${process.execPath}
const fs = require('node:fs');
const args = process.argv.slice(2);
if (args.includes('-version')) process.exit(0);
const { frames } = JSON.parse(fs.readFileSync(args.at(-1), 'utf8'));
console.log(JSON.stringify({ streams: [{ codec_type: 'video', nb_frames: String(frames) }], format: {} }));
`;

function program(folder, name, text) {
  const file = path.join(folder, name);
  fs.writeFileSync(file, text);
  fs.chmodSync(file, 0o755);
  return file;
}

export function standInBlender({ version = '5.3.1', card = 'NVIDIA GeForce RTX 3060 (OPTIX)', freeRamMb = 8000 } = {}) {
  const folder = newTemporaryFolder('estudio blender ');
  const log = path.join(folder, 'pedidos.jsonl');
  return {
    environment: {
      ESTUDIO_BLENDER: program(folder, 'blender', blenderProgram({ log, version, card })), ESTUDIO_FREE_RAM_MB: String(freeRamMb), TMPDIR: folder, TEMP: folder, TMP: folder,
    },
    ffmpeg: program(folder, 'ffmpeg', ffmpegProgram),
    ffprobe: program(folder, 'ffprobe', ffprobeProgram),
    work: path.join(folder, 'estudio-animacoes'),
    requests: () => (fs.existsSync(log) ? fs.readFileSync(log, 'utf8').split('\n').filter(Boolean).map((line) => JSON.parse(line)) : []),
  };
}
