// Runs Blender for one `animacao` shot (scripts/blender/animar.py) and turns the frames it drew into a
// clip and a sheet. The model of a Vídeo is built once and kept as a `.blend` beside the frames, in the
// temporary folder: every shot of one object opens the same file.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { jsonDigestOf, sha256IfPresent, sha256Of } from '../../mcp/file-hash.mjs';
import { modelDigestOf, modelScript, shotScript } from './animacao-cena.mjs';
import { pathForBlender } from './blender.mjs';
import { roundMs, streamsOf } from './medidas.mjs';
import { videoPath } from './narracao-estagio.mjs';
import { NARRADO_FPS } from './plano-narrado.mjs';
import { runTool, tail } from './programa.mjs';
import { isAlive } from './render-bundle.mjs';

const BLENDER_SCRIPTS = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'blender');
const RUNNER = path.join(BLENDER_SCRIPTS, 'animar.py');
const WORK_FOLDER = path.join(os.tmpdir(), 'estudio-animacoes');
const REQUEST_FILE = /^pedido-(\d+)\.json$/;
const SHEET = { columns: 4, rows: 3, width: 480 };
const LOG_BYTES = 256 * 1024 * 1024;
const EVENT = /^ESTUDIO (\{.*\})\s*$/gm;

const studioDigest = () => jsonDigestOf(fs.readdirSync(BLENDER_SCRIPTS).filter((name) => name.endsWith('.py')).sort()
  .map((name) => [name, sha256Of(path.join(BLENDER_SCRIPTS, name))]));

const kitDigest = ({ cores, fonte }) => [cores, fonte && sha256IfPresent(fonte)];

const buildDigest = (context, modelo) => jsonDigestOf([studioDigest(), modelDigestOf(context.dir, modelo), kitDigest(context), context.tamanho]).slice(0, 16);

// Everything a picture of the shot depends on: the same source draws the same frames.
export const sourceDigest = (context, { desenho }, execucao) => jsonDigestOf([studioDigest(), execucao, kitDigest(context), context.tamanho, desenho]);

const workFolderOf = (dir) => path.join(WORK_FOLDER, jsonDigestOf([dir]).slice(0, 16));
export const framesFolder = ({ dir }, origem) => path.join(workFolderOf(dir), origem.slice(0, 24));

// The built model, with the builds of earlier scripts of the same model taken away.
function builtModel(context, modelo) {
  const folder = workFolderOf(context.dir);
  fs.mkdirSync(folder, { recursive: true });
  const name = `${modelo}@${buildDigest(context, modelo)}.blend`;
  fs.readdirSync(folder).filter((file) => file.startsWith(`${modelo}@`) && file !== name)
    .forEach((file) => fs.rmSync(path.join(folder, file), { force: true }));
  return path.join(folder, name);
}

// animar.py stops when its request is gone, so a Blender whose studio process died does not go on
// holding the graphics card.
function abandonRequestsOfTheDead() {
  fs.readdirSync(WORK_FOLDER)
    .filter((name) => REQUEST_FILE.test(name) && !isAlive(Number(REQUEST_FILE.exec(name)[1])))
    .forEach((name) => fs.rmSync(path.join(WORK_FOLDER, name), { force: true }));
}

const eventsOf = (stdout) => Object.fromEntries([...stdout.matchAll(EVENT)].map(([, json]) => JSON.parse(json)).map((event) => [event.evento, event]));

// `frames` are single pictures ([frame, file from the Vídeo folder]), `pasta` the folder of the whole
// movement or of the `trecho` of it that is asked, and `inteiro` one frame at the size and the samples of
// the clip. `medir` is what Blender says of the scene in numbers (animacao-numeros.mjs), in `numeros`.
// `segundos` is how long it all took, with the opening of Blender and the build of the model.
export function runBlender(context, shot, {
  frames, pasta, trecho, inteiro, medir,
}) {
  const {
    blender, dir, cores, fonte, tamanho,
  } = context;
  const unreachable = [];
  const inBlender = (file) => {
    const converted = pathForBlender(blender, file);
    if (converted === null) unreachable.push(file);
    return converted;
  };
  const inVideo = (file) => inBlender(videoPath(dir, file));
  const request = {
    ...tamanho,
    ...shot.desenho,
    fps: NARRADO_FPS,
    cores,
    fonte: fonte && inBlender(fonte),
    blend: inBlender(builtModel(context, shot.modelo)),
    modelo: inVideo(modelScript(shot.modelo)),
    medir,
    cena: {
      cena: shot.cena,
      roteiro: inVideo(shotScript(shot.modelo, shot.cena)),
      quadros: shot.quadros,
      segundos: shot.segundos,
      palavras: shot.palavras,
      ...(frames && { soltos: frames.map(([frame, file]) => [frame, inVideo(file)]) }),
      ...(pasta && { pasta: inBlender(pasta), trecho }),
      ...(inteiro && { inteiro: { ...inteiro, arquivo: inBlender(inteiro.arquivo) } }),
    },
  };
  abandonRequestsOfTheDead();
  const requestFile = path.join(WORK_FOLDER, `pedido-${process.pid}.json`);
  const args = ['-b', '--factory-startup', '--offline-mode', '--python-exit-code', '1', '-P', inBlender(RUNNER), '--', inBlender(requestFile)];
  if (unreachable.length > 0) {
    return { refusal: { reason: 'blender-failed', cena: shot.cena, modelo: shot.modelo, message: `the Blender of Windows cannot reach these files of WSL (wslpath gave them no Windows name): ${unreachable.join(', ')}` } };
  }
  fs.writeFileSync(requestFile, JSON.stringify(request));
  const started = performance.now();
  const run = runTool(blender.programa, args, { encoding: 'utf8', maxBuffer: LOG_BYTES, windowsHide: true });
  fs.rmSync(requestFile, { force: true });
  const events = eventsOf(run.stdout ?? '');
  const segundos = Math.round((performance.now() - started) / 100) / 10;
  if (run.status === 0 && events.fim) return { placa: events.placa?.placa ?? null, medida: events.cena, numeros: events.numeros, semNumeros: events['sem-numeros']?.motivo, segundos };
  const message = tail(`${run.stderr ?? ''}\n${run.error?.message ?? ''}`, 1500).trim() || tail(run.stdout, 1500);
  return { refusal: { reason: events['sem-placa'] ? 'no-graphics-card' : 'blender-failed', cena: shot.cena, modelo: shot.modelo, message } };
}

const framesOf = (pasta, fps = NARRADO_FPS) => ['-v', 'error', '-y', '-framerate', String(fps), '-i', path.join(pasta, '%04d.png')];

// Blender names a frame by its number in the shot; a clip of some of them needs 1, 2, 3 with none missing.
export function numberFrames(pasta) {
  const frames = fs.readdirSync(pasta).filter((name) => /^\d+\.png$/.test(name)).sort();
  frames.forEach((name, index) => fs.renameSync(path.join(pasta, name), path.join(pasta, `${String(index + 1).padStart(4, '0')}.png`)));
}

// Answers what is wrong with the clip, or null.
export function encodeClip({ ffmpeg, ffprobe }, { quadros }, { pasta, target, fps }) {
  const partial = path.join(pasta, 'clipe.mp4');
  const run = runTool(ffmpeg, [
    ...framesOf(pasta, fps),
    '-vf', 'scale=out_color_matrix=bt709:out_range=tv,format=yuv420p', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709',
    '-c:v', 'libx264', '-preset', 'medium', '-crf', '16', '-an', '-movflags', '+faststart', partial,
  ], { encoding: 'utf8' });
  if (run.status !== 0) return `the frames could not be made into a clip: ${tail(run.stderr)}`;
  const frames = Number(streamsOf(ffprobe, partial)?.picture?.nb_frames);
  if (frames !== quadros) return `the clip has ${frames} frames and the shot needs ${quadros}`;
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.copyFileSync(partial, target);
  return null;
}

// Moments of the frames on one picture, in order, so the movement can be read without playing it.
export function contactSheet({ ffmpeg }, { noQuadro }, { pasta, target, fps = NARRADO_FPS }) {
  const step = Math.max(1, Math.ceil(noQuadro / (SHEET.columns * SHEET.rows)));
  fs.mkdirSync(path.dirname(target), { recursive: true });
  const run = runTool(ffmpeg, [
    ...framesOf(pasta),
    '-vf', `select=lt(n\\,${noQuadro})*not(mod(n\\,${step})),scale=${SHEET.width}:-2,tile=${SHEET.columns}x${SHEET.rows}`, '-frames:v', '1', '-q:v', '3', target,
  ], { encoding: 'utf8' });
  if (run.status !== 0) return { problem: `the contact sheet could not be made: ${tail(run.stderr)}` };
  return { momentos: Array.from({ length: Math.ceil(noQuadro / step) }, (_, index) => roundMs((index * step) / fps)) };
}
