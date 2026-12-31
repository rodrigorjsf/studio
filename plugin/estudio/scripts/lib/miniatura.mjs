import fs from 'node:fs';
import path from 'node:path';
import { sha256Of } from '../../mcp/file-hash.mjs';
import { readInput } from './creditos.mjs';
import { nfc } from './estado.mjs';
import {
  CONSTRUCAO, ENTREGA, GENERATED_FILE, GERADOS, MINIATURA_MAXIMO_BYTES, MINIATURAS_POR_VIDEO, generatedKindOf, miniaturaDoEntrega,
} from './layout.mjs';
import { addPlacement, isRegularFileInside, openProjeto } from './licencas.mjs';
import { drawThumbnailText } from './miniatura-desenho.mjs';
import { styledRequest } from './miniatura-estilo.mjs';
import { DOCUMENT_LAYOUT } from './miniatura-layouts.mjs';
import { recordThumbnail } from './miniaturas-do-video.mjs';
import { videoPath } from './narracao-estagio.mjs';
import { semRecurso, tem } from './perspectiva.mjs';
import { runTool, works } from './programa.mjs';
import { isLine } from './valores.mjs';
import { findVideo } from './video.mjs';

const REQUEST_FIELDS = ['numero', 'origem', 'arquivo', 'layout', 'frase', 'detalhe'];
const REQUIRED_FIELDS = ['numero', 'origem', 'arquivo'];
const ORIGINS = ['gerada', 'arquivo'];
const WIDTH = 1280;
const HEIGHT = 720;
const JPEG_QUALITY = 3;
export const FIT = `scale=${WIDTH}:${HEIGHT}:force_original_aspect_ratio=increase,crop=${WIDTH}:${HEIGHT}`;
const ARCHIVE_TREATMENT = 'eq=contrast=1.12:saturation=1.15,vignette=PI/5';
const KEEP_SHAPE = `scale=w='min(iw,${WIDTH})':h=-2`;

function requestProblem({ numero, origem, arquivo }) {
  if (!Number.isInteger(numero) || numero < 1 || numero > MINIATURAS_POR_VIDEO) return `numero must be the thumbnail's place, a whole number from 1 to ${MINIATURAS_POR_VIDEO}`;
  if (!ORIGINS.includes(origem)) return `origem must be one of: ${ORIGINS.join(', ')}`;
  if (!isLine(arquivo)) return 'arquivo must be the path of the image, in one line';
  if (origem === 'gerada') {
    const [folder, name, ...rest] = arquivo.split('/');
    const generatedImage = folder === GERADOS && rest.length === 0 && GENERATED_FILE.test(name ?? '') && generatedKindOf(name) === 'image';
    if (!generatedImage) return `arquivo must be an image directly inside "${GERADOS}/", like "${GERADOS}/miniatura-1.jpg"`;
  }
  return null;
}

function archiveSource({ folder, projetoNome, projeto, video, request }) {
  const context = openProjeto(folder, projetoNome);
  if (context.refusal) return { refusal: context.refusal };
  if (!isRegularFileInside(context.dir, request.arquivo)) return { refusal: { reason: 'asset-not-found', projeto, video, arquivo: request.arquivo } };
  const file = path.join(context.dir, ...request.arquivo.split('/'));
  const hash = sha256Of(file);
  const entry = context.entradas.find((candidate) => candidate.tipo === 'imagem' && nfc(candidate.arquivo) === nfc(request.arquivo) && candidate.hash === hash);
  if (!entry) return { refusal: { reason: 'unrecorded-asset', projeto, video, arquivo: request.arquivo } };
  const filter = request.layout === DOCUMENT_LAYOUT ? KEEP_SHAPE : `${FIT},${ARCHIVE_TREATMENT}`;
  return { file, filter, entry, context };
}

function sizeOf(ffprobe, file) {
  const probed = runTool(ffprobe, ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height', '-of', 'json', file], { encoding: 'utf8' });
  if (probed.status !== 0) return null;
  try {
    const [stream] = JSON.parse(probed.stdout).streams;
    return stream ? { largura: stream.width, altura: stream.height } : null;
  } catch {
    return null;
  }
}

export function encode({ ffmpeg, ffprobe, source, partial }) {
  const drawn = runTool(ffmpeg, [
    '-v', 'error', '-y', '-i', source.file, '-vf', source.filter, '-pix_fmt', 'yuvj420p', '-frames:v', '1', '-c:v', 'mjpeg', '-q:v', String(JPEG_QUALITY), '-f', 'image2', partial,
  ], { encoding: 'utf8' });
  const size = drawn.status === 0 ? sizeOf(ffprobe, partial) : null;
  if (!size) {
    fs.rmSync(partial, { force: true });
    return { reason: 'not-an-image' };
  }
  const bytes = fs.statSync(partial).size;
  if (bytes > MINIATURA_MAXIMO_BYTES) {
    fs.rmSync(partial, { force: true });
    return { reason: 'thumbnail-too-large', extra: { bytes, limite: MINIATURA_MAXIMO_BYTES } };
  }
  return { size, bytes };
}

function prepareArt({ ffmpeg, source, output }) {
  fs.mkdirSync(path.dirname(output), { recursive: true });
  const made = runTool(ffmpeg, ['-v', 'error', '-y', '-i', source.file, '-vf', source.filter, '-frames:v', '1', '-c:v', 'png', output], { encoding: 'utf8' });
  return made.status === 0 && fs.existsSync(output) ? null : { reason: 'not-an-image' };
}

async function inWorkFolder(dir, use) {
  const construcao = videoPath(dir, CONSTRUCAO);
  const existed = fs.existsSync(construcao);
  const relative = `${CONSTRUCAO}/miniatura-${process.pid}`;
  try {
    return await use(relative);
  } finally {
    fs.rmSync(videoPath(dir, relative), { recursive: true, force: true });
    if (!existed && fs.existsSync(construcao) && fs.readdirSync(construcao).length === 0) fs.rmdirSync(construcao);
  }
}

async function drawnSource({
  folder, found, styled, source, ffmpeg, work,
}) {
  const art = `${work}/arte.png`;
  const prepared = prepareArt({ ffmpeg, source, output: videoPath(found.dir, art) });
  if (prepared) return prepared;
  const output = videoPath(found.dir, `${work}/miniatura.png`);
  const drawn = await drawThumbnailText({
    folder,
    projeto: path.basename(path.resolve(found.dir, '..', '..')),
    video: path.basename(found.dir),
    art,
    layout: styled.layout,
    lines: styled.lines,
    detail: styled.detail,
    output,
  });
  return drawn.reason ? drawn : { source: { file: output, filter: FIT } };
}

function place({
  dir, numero, source, ffmpeg, ffprobe,
}) {
  const relative = `${ENTREGA}/${miniaturaDoEntrega(numero)}`;
  const target = videoPath(dir, relative);
  const partial = `${target}.${process.pid}.partial`;
  fs.mkdirSync(path.dirname(target), { recursive: true });
  const encoded = encode({
    ffmpeg, ffprobe, source, partial,
  });
  if (encoded.reason) return encoded;
  fs.renameSync(partial, target);
  return { relative, ...encoded };
}

export async function miniatura(folder, projetoNome, videoNome, requestText, ffmpeg, ffprobe) {
  const { input, problem } = readInput(requestText, REQUEST_FIELDS, REQUIRED_FIELDS);
  const invalid = problem ?? requestProblem(input ?? {});
  if (invalid) return { made: false, reason: 'invalid-input', message: invalid };
  const found = findVideo(folder, projetoNome, videoNome);
  if (found.refusal) return { made: false, ...found.refusal };
  const { projeto, video, dir, tipo } = found;
  const refuse = (reason, extra = {}) => ({ made: false, reason, projeto, video, ...extra });
  if (!tem(tipo, 'canal')) return refuse(semRecurso(tipo, 'canal'));
  if (!works(ffmpeg, '-version') || !works(ffprobe, '-version')) return refuse('no-ffmpeg');

  const styled = styledRequest(found, input);
  if (styled.refusal) {
    const { reason, ...details } = styled.refusal;
    return refuse(reason, details);
  }
  const source = input.origem === 'arquivo'
    ? archiveSource({ folder, projetoNome, projeto, video, request: input })
    : { file: videoPath(dir, input.arquivo), filter: FIT };
  if (source.refusal) return { made: false, ...source.refusal };
  if (!fs.statSync(source.file, { throwIfNoEntry: false })?.isFile()) return refuse('asset-not-found', { arquivo: input.arquivo });

  const finished = styled.style
    ? await inWorkFolder(dir, async (work) => {
      const drawn = await drawnSource({
        folder, found, styled, source, ffmpeg, work,
      });
      if (drawn.reason) return drawn;
      return place({
        dir, numero: input.numero, source: drawn.source, ffmpeg, ffprobe,
      });
    })
    : place({
      dir, numero: input.numero, source, ffmpeg, ffprobe,
    });
  if (finished.reason) return refuse(finished.reason, { arquivo: input.arquivo, ...finished.extra, ...(finished.message && { message: finished.message }) });
  if (styled.style) recordThumbnail(dir, { numero: input.numero, layout: styled.layout, frase: styled.phrase });
  if (source.entry) addPlacement(source.context, source.entry.id, video, `miniatura ${input.numero}`);
  return {
    made: true,
    projeto,
    video,
    numero: input.numero,
    origem: input.origem,
    arquivo: finished.relative,
    ...(styled.style && { layout: styled.layout, frase: styled.phrase }),
    ...finished.size,
    bytes: finished.bytes,
    ...(source.entry && { registro: source.entry.id }),
  };
}
