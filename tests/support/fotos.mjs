import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  PROJETO, VIDEO, planoNarrado, recordAsset, shotList, videoComRender, writePlano,
} from './construcao.mjs';
import {
  LONG_SECONDS, SHORT, folderOf, novoCurto, readJsonFile, stretchOf,
} from './curto.mjs';
import { run } from './narrado.mjs';
import { texturedImage, tools } from './tools.mjs';

export const SHOT_SECONDS = 2;
const EXIF_HEADER = Buffer.from('Exif\0\0', 'latin1');
const LITTLE_ENDIAN_TIFF_HEADER = [0x49, 0x49, 0x2a, 0x00, 0x08, 0x00, 0x00, 0x00];
const ORIENTATION_TAG = [0x12, 0x01, 0x03, 0x00, 0x01, 0x00, 0x00, 0x00];
const QUIET_KIT = { legendas: { ativas: false } };

export function withExifOrientation(file, orientation) {
  const jpeg = fs.readFileSync(file);
  const directory = Buffer.from([0x01, 0x00, ...ORIENTATION_TAG, orientation, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00]);
  const body = Buffer.concat([EXIF_HEADER, Buffer.from(LITTLE_ENDIAN_TIFF_HEADER), directory]);
  const segment = Buffer.from([0xff, 0xe1, (body.length + 2) >> 8, (body.length + 2) & 0xff]);
  fs.writeFileSync(file, Buffer.concat([jpeg.subarray(0, 2), segment, body, jpeg.subarray(2)]));
}

export function photoShot(name, index) {
  return {
    tipo: 'arquivo',
    inicio: index * SHOT_SECONDS,
    fim: (index + 1) * SHOT_SECONDS,
    visual: 'fotografia',
    fonte: 'wikimedia-commons',
    busca: 'foto',
    ativo: `ativos/${name}`,
    gatilho: { indice: index * 4, palavra: `palavra${index * 4}` },
  };
}

export function videoWithPhotos(photos, { framing = null, cenas = null } = {}) {
  const shots = cenas ?? photos.map(({ name }, index) => photoShot(name, index));
  const prepared = videoComRender({
    duracao: shots.length * SHOT_SECONDS, cenas: shots, assets: {}, recorded: false, kit: QUIET_KIT,
  });
  photos.forEach(({ name, size, orientation }, index) => {
    const file = path.join(prepared.video, 'ativos', name);
    texturedImage(file, size);
    if (orientation) withExifOrientation(file, orientation);
    recordAsset(prepared.dir, `ativos/${name}`, index + 1);
  });
  if (framing) {
    fs.mkdirSync(path.join(prepared.video, 'construcao'), { recursive: true });
    fs.writeFileSync(path.join(prepared.video, 'construcao', 'enquadramento.json'), JSON.stringify(framing));
  }
  assert.equal(run('mixar-audio', prepared.dir, PROJETO, VIDEO, tools.ffmpeg, tools.ffprobe).out.mixed, true);
  return prepared;
}

export const planParts = (dir, video = VIDEO, ...request) => run('partes-do-render', dir, PROJETO, video, tools.ffmpeg, tools.ffprobe, ...request).out;

const STAMPS = { aprovadoEm: '2026-11-30T12:00:00.000Z', quadrosAprovadosEm: '2026-11-30T12:00:00.000Z' };

export function shortWithPhoto(size) {
  const photoShots = [
    { ...photoShot('grande.jpg', 0), fim: 60 },
    {
      tipo: 'cartao', inicio: 60, fim: 120, visual: 'cartão', texto: 'Dia 1', gatilho: { indice: 120, palavra: 'palavra120' },
    },
  ];
  const long = videoComRender({
    duracao: LONG_SECONDS, cenas: photoShots, assets: {}, recorded: false, kit: QUIET_KIT,
  });
  texturedImage(path.join(long.video, 'ativos', 'grande.jpg'), size);
  recordAsset(long.dir, 'ativos/grande.jpg', 1);
  const created = novoCurto(long.dir, SHORT, stretchOf(long.palavras, 20, 130));
  const video = folderOf(long.dir, SHORT);
  const words = readJsonFile(path.join(video, 'transcricao', 'palavras.json'));
  const cenas = shotList({ duracao: created.duracaoSeg, palavras: words, shots: 28 }).map((shot) => (shot.tipo === 'arquivo'
    ? { ...shot, ativo: 'ativos/grande.jpg' }
    : { tipo: 'cartao', inicio: shot.inicio, fim: shot.fim, visual: 'cartão', texto: 'Dia', gatilho: shot.gatilho }));
  writePlano(video, { ...planoNarrado({ duracao: created.duracaoSeg, palavras: words, cenas }), ...STAMPS });
  assert.equal(run('registrar-video', long.dir, PROJETO, SHORT, JSON.stringify({ status: 'Construção' })).out.recorded, true);
  assert.equal(run('mixar-audio', long.dir, PROJETO, SHORT, tools.ffmpeg, tools.ffprobe).out.mixed, true);
  return { dir: long.dir, video };
}
