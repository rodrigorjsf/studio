import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { sha256Of } from '../../plugin/estudio/mcp/file-hash.mjs';
import {
  PROJETO, VIDEO, inVideo, videoComRender,
} from './construcao.mjs';
import { CUSTO_DO_ESPECTADOR, ESPECTADOR } from './espectador.mjs';
import { run } from './narrado.mjs';
import { ffmpeg, tools } from './tools.mjs';

export const PREVIA_FRAMES = 1800;
export const PREVIA_SECONDS = 60;
export const LONG_SECONDS = 75;
export const PREVIA_FILE = `previa/${VIDEO} previa.mp4`;

const wordRef = (second) => ({ indice: second * 2, palavra: `palavra${second * 2}` });

export const MINUTE_AND_A_HALF = [
  {
    tipo: 'arquivo', inicio: 0, fim: 20, visual: 'foto verde', fonte: 'wikimedia-commons', busca: 'verde', ativo: 'ativos/verde.png', gatilho: wordRef(0),
  },
  {
    tipo: 'cartao', inicio: 20, fim: 40, visual: 'cartão do dia 2', texto: 'Dia 2', gatilho: wordRef(20),
  },
  {
    tipo: 'cartao', inicio: 40, fim: 61, visual: 'cartão do dia 3', texto: 'Dia 3', gatilho: wordRef(40),
  },
  {
    tipo: 'arquivo', inicio: 61, fim: 75, visual: 'foto azul', fonte: 'wikimedia-commons', busca: 'azul', ativo: 'ativos/azul.png', gatilho: wordRef(61),
  },
];

const QUIET_KIT = { canal: { template: { planosPorMinuto: 3, loudnessLufs: -16 } }, legendas: { ativas: false } };

export { changePlano, inVideo } from './construcao.mjs';

function changeMixRecord(prepared, change) {
  const registro = inVideo(prepared.video, 'construcao/audio.json');
  const record = JSON.parse(fs.readFileSync(registro, 'utf8'));
  change(record);
  fs.writeFileSync(registro, JSON.stringify(record));
}

export function replaceMixedAudio(prepared, change) {
  const file = inVideo(prepared.video, 'construcao/audio.wav');
  const wav = fs.readFileSync(file);
  change(wav);
  fs.writeFileSync(file, wav);
  changeMixRecord(prepared, (record) => { record.arquivoSha256 = sha256Of(file); });
}

export const mix = (dir, ...extra) => run('mixar-audio', dir, PROJETO, VIDEO, tools.ffmpeg, tools.ffprobe, ...extra).out;

export function mixWithSounds(prepared, cenas) {
  fs.mkdirSync(inVideo(prepared.video, 'construcao'), { recursive: true });
  fs.writeFileSync(inVideo(prepared.video, 'construcao/enquadramento.json'), `${JSON.stringify({ cenas })}\n`);
  const mixed = mix(prepared.dir, '{"manterMusica": true}');
  assert.equal(mixed.mixed, true, JSON.stringify(mixed));
}

export const planPreview = (dir) => run('previa-do-render', dir, PROJETO, VIDEO, tools.ffmpeg, tools.ffprobe).out;

export const joinPreview = (dir) => run('juntar-previa', dir, PROJETO, VIDEO, tools.ffmpeg, tools.ffprobe).out;

const constantBitrateArguments = (megabitsPerSecond) => {
  const rate = `${megabitsPerSecond}M`;
  return ['-b:v', rate, '-minrate', rate, '-maxrate', rate, '-bufsize', `${megabitsPerSecond * 2}M`, '-x264-params', 'nal-hrd=cbr'];
};

export function fakeMutedPreview(prepared, planned, {
  frames = planned.quadros, rate = 30, size = '320x180', megabitsPerSecond = null,
} = {}) {
  const file = inVideo(prepared.video, planned.mudo);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  ffmpeg(
    '-f', 'lavfi', '-i', `testsrc2=s=${size}:r=${rate}`, '-frames:v', String(frames), '-c:v', 'libx264', '-preset', 'ultrafast',
    ...(megabitsPerSecond ? constantBitrateArguments(megabitsPerSecond) : []), '-pix_fmt', 'yuv420p', file,
  );
}

export const heavyMutedPreview = (prepared, planned) => fakeMutedPreview(prepared, planned, { size: '640x360', megabitsPerSecond: 4 });

// `oldMix`: the audio was mixed before the studio recorded what its first minute is made of.
export function longVideo({ oldMix = false, ...options } = {}) {
  const prepared = videoComRender({
    duracao: LONG_SECONDS, cenas: MINUTE_AND_A_HALF, kit: QUIET_KIT, ...options,
  });
  assert.equal(mix(prepared.dir).mixed, true);
  if (oldMix) changeMixRecord(prepared, (record) => { delete record.primeiroMinuto; });
  return prepared;
}

export function previewMade({ draw = fakeMutedPreview, ...options } = {}) {
  const prepared = longVideo(options);
  const planned = planPreview(prepared.dir);
  assert.equal(planned.planned, true, JSON.stringify(planned));
  draw(prepared, planned);
  const joined = joinPreview(prepared.dir);
  assert.equal(joined.joined, true, JSON.stringify(joined));
  return { ...prepared, planned, joined };
}

export const previaMotivo = (codigo = 'trecho-parado', segundo = 23, texto = 'a imagem fica parada sem nada de novo por onze segundos') => ({ codigo, segundo, motivo: texto });

export const previewVerdict = (dir, veredito, motivos = [], extra = {}) => run('registrar-veredito', dir, PROJETO, VIDEO, JSON.stringify({
  critico: ESPECTADOR, etapa: 'previa', veredito, motivos, custo: CUSTO_DO_ESPECTADOR, ...extra,
})).out;

export const previewApproved = (dir, extra = {}) => previewVerdict(dir, 'aprovado', [], extra);

export const previewRejected = (dir, motivos = [previaMotivo()], extra = {}) => previewVerdict(dir, 'reprovado', motivos, extra);

export const planFullRender = (dir) => run('partes-do-render', dir, PROJETO, VIDEO, tools.ffmpeg, tools.ffprobe).out;

export const askFullRender = (dir) => run('comandos-de-render', dir, PROJETO, VIDEO, JSON.stringify({ partes: true })).out;

export const previewVerdictRecord = (prepared) => inVideo(prepared.video, 'previa-vereditos.json');

export const previewTurns = (prepared) => JSON.parse(fs.readFileSync(previewVerdictRecord(prepared), 'utf8')).turnos;

export const videoStateOf = (dir) => run('estado', dir).out.projetos.find((projeto) => projeto.id === PROJETO).videos.find((video) => video.id === VIDEO);
