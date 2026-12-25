// A program that answers like Blender when the studio runs it: it reads the request of `animar` and
// writes the files the real one would, and keeps each request so a test can read what was asked.
import fs from 'node:fs';
import path from 'node:path';
import { newTemporaryFolder } from './temporary-folder.mjs';
import { solidImage } from './tools.mjs';

const program = ({ picture, log, version, card }) => `#!${process.execPath}
const fs = require('node:fs');
const path = require('node:path');
const args = process.argv.slice(2);
if (args.includes('--version')) { console.log('Blender ${version}\\n\\tbuild date: 2026-11-01'); process.exit(0); }
const request = JSON.parse(fs.readFileSync(args[args.indexOf('--') + 1], 'utf8'));
fs.appendFileSync(${JSON.stringify(log)}, JSON.stringify({ args, request }) + '\\n');
const say = (event) => console.log('ESTUDIO ' + JSON.stringify(event));
if (request.motor === 'cycles' && ${JSON.stringify(!card)}) { say({ evento: 'sem-placa' }); process.exit(1); }
say({ evento: 'placa', placa: ${JSON.stringify(card)} });
if (!fs.existsSync(request.blend)) { fs.writeFileSync(request.blend, 'model'); say({ evento: 'modelo', segundos: 1 }); }
for (const shot of request.cenas) {
  if (fs.readFileSync(shot.roteiro, 'utf8').includes('raise')) { console.error('RuntimeError: no object named mastro'); process.exit(1); }
  const files = shot.prova ? shot.prova.map(([, file]) => file)
    : Array.from({ length: shot.quadros }, (_, index) => path.join(shot.pasta, String(index + 1).padStart(4, '0') + '.png'));
  for (const file of files) { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.copyFileSync(${JSON.stringify(picture)}, file); }
  say({ evento: 'cena', cena: shot.cena, segundos: 2.5, segundosPorQuadro: 0.5 });
}
say({ evento: 'fim' });
`;

export function standInBlender({ version = '5.3.1', card = 'NVIDIA GeForce RTX 3060 (OPTIX)' } = {}) {
  const folder = newTemporaryFolder('estudio blender ');
  const picture = path.join(folder, 'quadro.png');
  const log = path.join(folder, 'pedidos.jsonl');
  const file = path.join(folder, 'blender');
  solidImage(picture, '#2050A0', '320x180');
  fs.writeFileSync(file, program({ picture, log, version, card }));
  fs.chmodSync(file, 0o755);
  return {
    environment: { ESTUDIO_BLENDER: file, TMPDIR: folder, TEMP: folder, TMP: folder },
    folder,
    requests: () => (fs.existsSync(log) ? fs.readFileSync(log, 'utf8').split('\n').filter(Boolean).map((line) => JSON.parse(line)) : []),
  };
}
