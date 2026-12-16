import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { sha256Of } from '../../mcp/file-hash.mjs';
import { NARRADO_FPS } from './entradas.mjs';
import { directoriesIn, foldersNamedIn } from './pastas.mjs';
import { isObject, nowOf, readJson } from './valores.mjs';
import { runTool } from './programa.mjs';

const SCHEMA_VERSION = 1;
const STORE = 'medidas';
const ENTRY = 'medidas.json';
const STORE_SEARCH_DEPTH = 2;
const BLACK_MIN_SECONDS = 0.5;
const FROZEN_MIN_SECONDS = 2;
const SILENCE_FLOOR_DB = -50;
const CUT_SCORE = 0.1;
export const GRAY_SIDE = 32;
const GRAY_FRAMES_NAME = 'cinza.gz';
export const SILENCE_MIN_SECONDS = 3;
const SPEECH_SAMPLE_RATE = 16000;
const BUFFER_BYTES = 64 * 1024 * 1024;
const PACKET_BUFFER_BYTES = 256 * 1024 * 1024;
const PROBED_ENTRIES = 'format=duration:stream=codec_type,codec_name,profile,level,width,height,pix_fmt,avg_frame_rate,r_frame_rate,start_time,duration,channels,nb_frames';

export const roundMs = (v) => Math.round(v * 1000) / 1000;

const rate = (fraction) => {
  const [num, den] = (fraction ?? '0/0').split('/').map(Number);
  return num / den > 0 ? num / den : 0;
};

export function streamsOf(ffprobe, file) {
  const run = runTool(ffprobe, ['-v', 'error', '-show_entries', PROBED_ENTRIES, '-of', 'json', file], { encoding: 'utf8' });
  if (run.status !== 0) return null;
  try {
    const { streams = [], format = {} } = JSON.parse(run.stdout);
    return {
      picture: streams.find((stream) => stream.codec_type === 'video'),
      audio: streams.filter((stream) => stream.codec_type === 'audio'),
      format,
    };
  } catch {
    return null;
  }
}

export function mediaOf(ffprobe, file) {
  const probed = streamsOf(ffprobe, file);
  if (!probed) return null;
  const { picture, audio } = probed;
  const fps = rate(picture?.avg_frame_rate);
  const duracao = Number(picture?.duration ?? probed.format.duration);
  if (!(duracao > 0) || (picture && !(fps > 0)) || (!picture && audio.length === 0)) return null;
  const audioStart = Number.parseFloat(audio[0]?.start_time);
  return {
    duracao,
    hasPicture: Boolean(picture),
    largura: picture?.width ?? null,
    altura: picture?.height ?? null,
    fps: picture ? Math.round(fps * 1000) / 1000 : null,
    fpsConstante: picture ? Math.abs(rate(picture.r_frame_rate) - fps) < 0.01 : false,
    faixasDeAudio: audio.length,
    canaisDeAudio: audio[0]?.channels ?? 0,
    audioStart: Number.isFinite(audioStart) ? audioStart : 0,
  };
}

export function packetTimesOf(ffprobe, file, stream) {
  const run = runTool(ffprobe, ['-v', 'error', '-select_streams', stream, '-show_entries', 'packet=pts_time', '-of', 'csv=p=0', file], { encoding: 'utf8', maxBuffer: PACKET_BUFFER_BYTES });
  if (run.status !== 0) return null;
  return run.stdout.split('\n').filter(Boolean).map(Number).filter(Number.isFinite).sort((a, b) => a - b);
}

function stretches(log, startKey, endKey, fim) {
  const found = [];
  for (const [, key, value] of log.matchAll(new RegExp(`(${startKey}|${endKey})[:=]\\s*(-?[\\d.]+)`, 'g'))) {
    if (key === startKey) found.push({ inicio: Number(value), fim });
    else if (found.length > 0) found[found.length - 1].fim = Number(value);
  }
  return found.map((s) => ({ inicio: roundMs(s.inicio), fim: roundMs(s.fim) }));
}

const summaryLevel = (log, label) => {
  const m = log.match(new RegExp(`${label}:\\s+(-?[\\d.]+|-inf)`));
  const value = m && m[1] !== '-inf' ? Number(m[1]) : null;
  return value !== null && value > -70 ? value : null;
};

function statisticAfterOverall(log, label) {
  const overall = log.slice(log.search(/\]\s+Overall\s*$/m));
  const found = overall.match(new RegExp(`${label}:\\s+(-?inf|-?[\\d.]+)`));
  if (!found || found[1].endsWith('inf')) return null;
  return Number(found[1]);
}

const cutsIn = (log) => [...log.matchAll(/pts_time:(-?[\d.]+)\s+lavfi\.scene_score=([\d.]+)/g)]
  .map(([, time, score]) => ({ tempo: Number(time), pontuacao: Number(score) }));

const rawGrayFramesOf = (grayFrames) => `${grayFrames}.bruto`;

function keepGrayFrames(grayFrames) {
  const raw = rawGrayFramesOf(grayFrames);
  try {
    fs.writeFileSync(grayFrames, zlib.gzipSync(fs.readFileSync(raw), { level: zlib.constants.Z_BEST_SPEED }));
    return true;
  } catch {
    fs.rmSync(grayFrames, { force: true });
    return false;
  } finally {
    fs.rmSync(raw, { force: true });
  }
}

const DETECTORS = `blackdetect=d=${BLACK_MIN_SECONDS}:pix_th=0.10,freezedetect=n=-60dB:d=${FROZEN_MIN_SECONDS}`;

const DETECTING_PASS = { graph: `[0:v:0]${DETECTORS}[v]`, outputs: ['-map', '[v]', '-f', 'null', '-'] };

const detectingAndChangesPass = (grayFrames) => ({
  graph: `[0:v:0]split=3[detect][cuts][gray];[detect]${DETECTORS}[v];[cuts]select='gt(scene,${CUT_SCORE})',metadata=print:file=-,nullsink;[gray]fps=${NARRADO_FPS},scale=${GRAY_SIDE}:${GRAY_SIDE}:flags=area,format=gray[small]`,
  outputs: ['-map', '[v]', '-f', 'null', '-', '-map', '[small]', '-f', 'rawvideo', rawGrayFramesOf(grayFrames)],
});

function pictureOf(ffmpeg, file, media, grayFrames) {
  const { graph, outputs } = grayFrames ? detectingAndChangesPass(grayFrames) : DETECTING_PASS;
  const run = runTool(ffmpeg, ['-hide_banner', '-nostats', '-y', '-i', file, '-an', '-filter_complex', graph, ...outputs], { encoding: 'utf8', maxBuffer: BUFFER_BYTES });
  if (run.status !== 0) return null;
  const picture = {
    pretos: stretches(run.stderr, 'black_start', 'black_end', media.duracao),
    congelados: stretches(run.stderr, 'lavfi.freezedetect.freeze_start', 'lavfi.freezedetect.freeze_end', media.duracao),
  };
  return grayFrames && keepGrayFrames(grayFrames) ? { ...picture, cortes: cutsIn(run.stdout) } : picture;
}

function audioOf(ffmpeg, file, media, speechCopy) {
  if (media.faixasDeAudio === 0) return { semAudio: true };
  const upmix = media.canaisDeAudio === 1 ? 'pan=stereo|c0=c0|c1=c0,' : '';
  const graph = `${upmix}silencedetect=n=${SILENCE_FLOOR_DB}dB:d=${SILENCE_MIN_SECONDS},astats,ebur128=peak=true`;
  const copyOutput = speechCopy
    ? ['-map', '0:a:0', '-vn', '-ac', '1', '-ar', String(SPEECH_SAMPLE_RATE), '-c:a', 'pcm_s16le', '-f', 'wav', speechCopy]
    : [];
  const run = runTool(ffmpeg, ['-hide_banner', '-nostats', '-y', '-i', file, '-vn', '-map', '0:a:0', '-af', graph, '-f', 'null', '-', ...copyOutput], { encoding: 'utf8', maxBuffer: BUFFER_BYTES });
  if (run.status !== 0) return null;
  const log = run.stderr;
  const summary = log.slice(log.lastIndexOf('Summary:'));
  return {
    loudnessIntegrado: summaryLevel(summary, 'I'),
    truePeak: summaryLevel(summary, 'Peak'),
    picoDeAmostra: statisticAfterOverall(log, 'Peak level dB'),
    fatorDeAchatamento: statisticAfterOverall(log, 'Flat factor'),
    silencios: stretches(log, 'silence_start', 'silence_end', media.duracao),
  };
}

function keptMeasures(folder, sha256, withPictureChanges) {
  const entry = readJson(path.join(folder, ENTRY));
  const valid = isObject(entry) && entry.schemaVersion === SCHEMA_VERSION && entry.sha256 === sha256
    && isObject(entry.media) && isObject(entry.audio) && (entry.picture === null || isObject(entry.picture));
  if (!valid) return null;
  const speechCopy = typeof entry.speechCopy === 'string' ? path.join(folder, entry.speechCopy) : null;
  if (speechCopy && !fs.existsSync(speechCopy)) return null;
  const grayFrames = typeof entry.grayFrames === 'string' ? path.join(folder, entry.grayFrames) : null;
  const keptGrayFrames = grayFrames && fs.existsSync(grayFrames) ? grayFrames : null;
  if (withPictureChanges && entry.picture && !(Array.isArray(entry.picture.cortes) && keptGrayFrames)) return null;
  return {
    sha256, media: entry.media, picture: entry.picture, audio: entry.audio, speechCopy, grayFrames: keptGrayFrames,
  };
}

function keep(folder, measures) {
  const { speechCopy, grayFrames, ...rest } = measures;
  const entry = {
    schemaVersion: SCHEMA_VERSION,
    ...rest,
    speechCopy: speechCopy ? path.basename(speechCopy) : null,
    grayFrames: grayFrames ? path.basename(grayFrames) : null,
    medidoEm: nowOf().toISOString(),
  };
  try {
    fs.mkdirSync(folder, { recursive: true });
    fs.writeFileSync(path.join(folder, ENTRY), `${JSON.stringify(entry, null, 2)}\n`);
  } catch {
    fs.rmSync(path.join(folder, ENTRY), { force: true });
  }
}

const speechCopyNameOf = (file) => `${path.basename(file, path.extname(file))}.wav`;

function speechCopyOf(folder, file, media) {
  if (!media.hasPicture || media.faixasDeAudio === 0) return null;
  try {
    fs.mkdirSync(folder, { recursive: true });
  } catch {
    return null;
  }
  return path.join(folder, speechCopyNameOf(file));
}

function freshGrayFramesFile(folder, media, withPictureChanges) {
  const file = path.join(folder, GRAY_FRAMES_NAME);
  fs.rmSync(file, { force: true });
  if (!withPictureChanges || !media.hasPicture) return null;
  try {
    fs.mkdirSync(folder, { recursive: true });
  } catch {
    return null;
  }
  return file;
}

const storeFoldersIn = (videoDir) => foldersNamedIn(videoDir, STORE, STORE_SEARCH_DEPTH)
  .flatMap(directoriesIn)
  .sort();

function measuresCopiedInto(folder, file, measures) {
  const own = {
    ...measures,
    speechCopy: measures.speechCopy && path.join(folder, speechCopyNameOf(file)),
    grayFrames: measures.grayFrames && path.join(folder, GRAY_FRAMES_NAME),
  };
  const copies = [[measures.speechCopy, own.speechCopy], [measures.grayFrames, own.grayFrames]].filter(([from]) => from);
  try {
    if (copies.length > 0) fs.mkdirSync(folder, { recursive: true });
    for (const [from, to] of copies) fs.copyFileSync(from, to, fs.constants.COPYFILE_FICLONE);
  } catch {
    for (const [, to] of copies) fs.rmSync(to, { force: true });
    return null;
  }
  keep(folder, own);
  return own;
}

function measuresKeptElsewhere({
  videoDir, sha256, folder, file, withPictureChanges,
}) {
  for (const other of storeFoldersIn(videoDir).filter((candidate) => candidate !== folder)) {
    const kept = keptMeasures(other, sha256, withPictureChanges);
    const own = kept && measuresCopiedInto(folder, file, kept);
    if (own) return own;
  }
  return null;
}

export function measuresOf({
  ffmpeg, ffprobe, file, videoDir = null, withPictureChanges = false,
}) {
  if (!fs.statSync(file, { throwIfNoEntry: false })?.isFile()) return null;
  const sha256 = sha256Of(file);
  const folder = path.join(path.dirname(file), STORE, path.basename(file));
  const kept = keptMeasures(folder, sha256, withPictureChanges) ?? (videoDir && measuresKeptElsewhere({
    videoDir, sha256, folder, file, withPictureChanges,
  }));
  if (kept) return kept;
  const media = mediaOf(ffprobe, file);
  if (!media) return null;
  const grayFramesFile = freshGrayFramesFile(folder, media, withPictureChanges);
  const picture = media.hasPicture ? pictureOf(ffmpeg, file, media, grayFramesFile) : null;
  const speechCopyFile = speechCopyOf(folder, file, media);
  const audio = audioOf(ffmpeg, file, media, speechCopyFile);
  if (!audio || (media.hasPicture && !picture)) return null;
  const measures = {
    sha256,
    media,
    picture,
    audio,
    speechCopy: speechCopyFile && fs.existsSync(speechCopyFile) ? speechCopyFile : null,
    grayFrames: picture?.cortes ? grayFramesFile : null,
  };
  keep(folder, measures);
  return measures;
}
