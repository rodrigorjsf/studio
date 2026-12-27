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
// The camera goes from 20 m to 18 m of its target in the shot; the highlight is the left half of the picture.
if (request.medir) {
  const [wide, high] = request.medir.grade;
  say({
    evento: 'numeros',
    camera: request.medir.quadros.map((quadro, index) => ({ quadro, lente: 37, posicao: [0, index * 2 - 20, 0], distancia: 20 - index * 2, altura: 16, giro: 9 })),
    luz: { ceu: 0.74, exposicao: 0, sol: { energia: 3.3, altura: 40, disco: 3.4, cor: '#FFF1DC' } },
    mascaras: request.medir.destaques.map(({ objeto }) => (objeto.length > 0 ? Array.from({ length: wide * high }, (_, cell) => (cell % wide < wide / 2 ? '1' : '2')).join('') : null)),
  });
}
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
const input = args[args.indexOf('-i') + 1];
const folder = path.dirname(input);
// Small pictures as bytes: grey, as bright as the script says ("claridade 63"), with the left half in the
// colour it says ("destaque 180 30 30").
if (args.at(-1) === '-') {
  const [, wide, high] = /scale=(\\d+):(\\d+)/.exec(args[args.indexOf('-vf') + 1]).map(Number);
  const asked = Number(args[args.indexOf('-frames:v') + 1]);
  const files = input.includes('%') ? fs.readdirSync(folder).filter((name) => /^\\d{4}\\.png$/.test(name)).sort().slice(0, asked).map((name) => path.join(folder, name)) : [input];
  for (const file of files) {
    const text = fs.readFileSync(file, 'utf8');
    const grey = Number(/claridade (\\d+)/.exec(text)?.[1] ?? 100);
    const left = /destaque (\\d+) (\\d+) (\\d+)/.exec(text)?.slice(1).map(Number) ?? [grey, grey, grey];
    const picture = Buffer.alloc(wide * high * 3, grey);
    for (let at = 0; at < wide * high; at += 1) if (at % wide < wide / 2) picture.set(left, at * 3);
    fs.writeSync(1, picture);
  }
  process.exit(0);
}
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
