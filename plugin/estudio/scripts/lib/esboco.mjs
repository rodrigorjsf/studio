// `montar-esboco`: the whole story in time, before any of it is paid for. Each shot holds a drawing for
// as long as it lasts, with the recorded lines and the cues of the music in their places, so she judges
// rhythm, story and music by watching. With `previa` the shots already accepted play in place of their
// drawings, to see how far the episode is. It is a draft to watch, never a version to deliver.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { PASTA_DO_ESBOCO } from './layout.mjs';
import { mediaOf } from './medidas.mjs';
import { semRecurso, tem } from './perspectiva.mjs';
import { runTool, tail } from './programa.mjs';
import { contextOf, gravarRegistro } from './registros.mjs';
import { methodOf, shotsOf } from './registros-de-geracao.mjs';
import { cuesOf, usesMusic } from './registros-de-trilha.mjs';
import { acceptedTakeOf, ledgerOf, shotTarget } from './tomadas.mjs';
import { isFile, isNonNegativeNumber } from './valores.mjs';

const PREVIA = 'previa';
const PICTURES = ['.png', '.jpg', '.jpeg', '.webp'];
const CLIPS = ['.mp4', '.mov', '.webm'];
const NO_DRAWING = '0x6f6f6f';
const FORCE_DB = {
  1: -20, 2: -16, 3: -12, 4: -8, 5: -4,
};
const UNDER_LINES = 0.5;
const FADE_SECONDS = 0.25;
const RATE = 48000;
const BUFFER_BYTES = 16 * 1024 * 1024;

const extension = (file) => path.extname(file).toLowerCase();

// What stands for a shot, the nearest to the final picture first: its accepted take, its own drawing in
// `esboco/`, its first frame, one of its references, and a plain card when nothing was drawn.
function pictureOf(shot, { projetoDir, videoDir, video }, ledger) {
  const drawn = PICTURES.map((ext) => path.join(videoDir, PASTA_DO_ESBOCO, `${shot.id}${ext}`));
  const named = [shot.quadroInicial, ...(shot.referencias ?? []).map(({ arquivo }) => arquivo)].filter(Boolean).map((file) => path.join(projetoDir, file));
  const take = acceptedTakeOf(ledger, { alvo: shotTarget(shot.id), video });
  return [...(take ? [path.join(projetoDir, take.arquivo)] : []), ...drawn, ...named]
    .find((file) => [...PICTURES, ...CLIPS].includes(extension(file)) && isFile(file)) ?? null;
}

const framesUntil = (seconds, rate) => Math.round(seconds * rate);

function drawShot(shot, picture, { ffmpeg, size, rate, target }) {
  const [width, height] = size;
  const frames = framesUntil(shot.fim, rate) - framesUntil(shot.inicio, rate);
  const isClip = picture !== null && CLIPS.includes(extension(picture));
  const source = picture === null
    ? ['-f', 'lavfi', '-i', `color=c=${NO_DRAWING}:s=${width}x${height}:r=${rate}`]
    : [...(isClip ? [] : ['-loop', '1', '-framerate', String(rate)]), '-i', picture];
  const fit = [
    `scale=${width}:${height}:force_original_aspect_ratio=decrease`, `pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2`, 'setsar=1', `fps=${rate}`,
    ...(isClip ? ['tpad=stop=-1:stop_mode=clone'] : []), 'format=yuv420p',
  ].join(',');
  return runTool(ffmpeg, ['-v', 'error', '-y', ...source, '-map', '0:v:0', '-an', '-vf', fit, '-frames:v', String(frames), '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '26', target], { encoding: 'utf8', maxBuffer: BUFFER_BYTES });
}

const spokenIn = (script) => script.cenas.flatMap(({ falas = [] }) => falas).filter(({ modo }) => modo !== 'efeito');

function linesOf({ roteiro, videoDir, ler }) {
  const { falas } = ler('falas');
  return spokenIn(roteiro).map(({ id, inicio, fim }) => {
    const { arquivo, duracaoSeg } = falas[id] ?? {};
    const file = arquivo ? path.join(videoDir, arquivo) : null;
    return {
      id, inicio, fim: inicio + (duracaoSeg ?? fim - inicio), file: file && isFile(file) ? file : null,
    };
  });
}

function musicOf({ projetoDir, kit, ler }) {
  if (!usesMusic(kit)) return [];
  const { temas } = ler('trilha');
  return cuesOf(ler('trilha-do-video')).map(({
    id, inicio, fim, tema, versao, forca,
  }) => {
    const { arquivo, medidas } = temas[tema]?.versoes?.[versao] ?? {};
    const file = arquivo ? path.join(projetoDir, arquivo) : null;
    return {
      id, inicio, fim, forca: forca ?? 3, duracao: medidas?.duracaoSeg, file: file && isFile(file) ? file : null,
    };
  });
}

const delayed = (seconds) => `adelay=${Math.round(seconds * 1000)}:all=1`;

function soundGraph(lines, cues, duration) {
  const heard = [...lines, ...cues];
  const lower = lines.map(({ inicio, fim }) => `between(t,${inicio},${fim})`).join('+') || '0';
  const steps = heard.map((entry, index) => {
    const base = `[${index + 1}:a:0]aformat=sample_rates=${RATE}:channel_layouts=stereo`;
    if (index < lines.length) return `${base},${delayed(entry.inicio)}[s${index}]`;
    const length = entry.fim - entry.inicio;
    return `${base},atrim=0:${length},afade=t=in:d=${FADE_SECONDS},afade=t=out:st=${Math.max(0, length - FADE_SECONDS)}:d=${FADE_SECONDS},volume=${FORCE_DB[entry.forca]}dB,${delayed(entry.inicio)},volume='if(${lower},${UNDER_LINES},1)':eval=frame[s${index}]`;
  });
  const inputs = heard.map((entry, index) => `[s${index}]`).join('');
  return [
    `anullsrc=r=${RATE}:cl=stereo:d=${duration}[bed]`, ...steps,
    `[bed]${inputs}amix=inputs=${heard.length + 1}:normalize=0:duration=first,alimiter=limit=0.9[sound]`,
  ].join(';');
}

function nextFile(dir, prefix) {
  const numbers = fs.readdirSync(dir).map((name) => new RegExp(`^${prefix}-(\\d+)\\.mp4$`).exec(name)?.[1]).filter(Boolean).map(Number);
  return `${prefix}-${String(Math.max(0, ...numbers) + 1).padStart(2, '0')}.mp4`;
}

const sizeOf = (tamanho) => /^(\d{2,4})x(\d{2,4})$/.exec(tamanho)?.slice(1).map(Number);

export function montarEsboco(folder, projetoNome, videoNome, ffmpeg, ffprobe, mode) {
  const refuse = (reason, extra = {}) => ({ built: false, reason, ...extra });
  if (mode !== undefined && mode !== PREVIA) return refuse('invalid-input', { message: `the last argument is "${PREVIA}" or nothing` });
  const context = contextOf(folder, projetoNome, videoNome);
  if (context.refusal) return { built: false, ...context.refusal };
  const {
    projeto, tipo, video, videoDir, roteiro, kit,
  } = context;
  if (!tem(tipo, 'video-gerado')) return refuse(semRecurso(tipo, 'video-gerado'), { projeto, tipo });
  if (!roteiro) return refuse('no-script', { projeto, video });
  const shots = shotsOf(context.ler('decupagem'));
  const untimed = shots.filter(({ inicio, fim }) => !(isNonNegativeNumber(inicio) && fim > inicio)).map(({ id }) => id);
  if (shots.length === 0 || untimed.length > 0) return refuse('no-shots', { projeto, video, planos: untimed, message: 'the sketch follows the shots of decupagem.json, each with inicio and fim' });
  const method = methodOf(context.ler('geracao'));
  const size = sizeOf(method.tamanho);
  if (!size) return refuse('invalid-size', { projeto, tamanho: method.tamanho });

  const ledger = ledgerOf(context.projetoDir);
  const pictures = shots.map((shot) => ({ shot, picture: pictureOf(shot, context, ledger) }));
  const lines = linesOf(context);
  const cues = musicOf(context);
  const dir = path.join(videoDir, PASTA_DO_ESBOCO);
  fs.mkdirSync(dir, { recursive: true });
  const name = nextFile(dir, mode === PREVIA ? PREVIA : 'esboco');
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'estudio-esboco-'));
  try {
    for (const [index, { shot, picture }] of pictures.entries()) {
      const drawn = drawShot(shot, picture, {
        ffmpeg, size, rate: method.quadrosPorSegundo, target: path.join(temp, `${index}.mp4`),
      });
      if (drawn.status !== 0) return refuse('ffmpeg-failed', { projeto, video, plano: shot.id, message: tail(drawn.stderr) });
    }
    const list = path.join(temp, 'planos.txt');
    fs.writeFileSync(list, pictures.map((entry, index) => `file '${index}.mp4'\n`).join(''));
    const spoken = lines.filter(({ file }) => file);
    const played = cues.filter(({ file }) => file);
    const joined = runTool(ffmpeg, [
      '-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', list, ...[...spoken, ...played].flatMap(({ file }) => ['-i', file]),
      '-filter_complex', soundGraph(spoken, played, shots.at(-1).fim), '-map', '0:v:0', '-map', '[sound]', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '160k', '-movflags', '+faststart', path.join(dir, name),
    ], { encoding: 'utf8', maxBuffer: BUFFER_BYTES });
    if (joined.status !== 0) {
      fs.rmSync(path.join(dir, name), { force: true });
      return refuse('ffmpeg-failed', { projeto, video, message: tail(joined.stderr) });
    }
  } finally {
    fs.rmSync(temp, { recursive: true, force: true });
  }

  const arquivo = `${PASTA_DO_ESBOCO}/${name}`;
  const duracaoSeg = Math.round((mediaOf(ffprobe, path.join(dir, name))?.duracao ?? shots.at(-1).fim) * 100) / 100;
  const semVoz = lines.filter(({ file }) => !file).map(({ id }) => id);
  const semMusica = cues.filter(({ file }) => !file).map(({ id }) => id);
  const comVozes = lines.length > 0 && semVoz.length === 0;
  const comTrilha = cues.length > 0 && semMusica.length === 0;
  const saved = mode === PREVIA ? null : gravarRegistro(folder, projetoNome, 'esboco', JSON.stringify({
    arquivo, duracaoSeg, comVozes, comTrilha,
  }), videoNome);
  return {
    built: true,
    projeto,
    video,
    arquivo,
    duracaoSeg,
    comVozes,
    comTrilha,
    ...(saved && { registrado: saved.saved }),
    gerados: pictures.filter(({ picture }) => picture && CLIPS.includes(extension(picture))).map(({ shot }) => shot.id),
    semDesenho: pictures.filter(({ picture }) => !picture).map(({ shot }) => shot.id),
    semVoz,
    ...(usesMusic(kit) && { semMusica }),
    avisos: cues.filter(({ file, duracao, inicio, fim }) => file && duracao && duracao < fim - inicio - FADE_SECONDS)
      .map(({ id, duracao, inicio, fim }) => ({ code: 'music-shorter-than-its-cue', entrada: id, musica: duracao, entradaSeg: Math.round((fim - inicio) * 100) / 100 })),
  };
}
