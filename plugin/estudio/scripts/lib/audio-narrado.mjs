import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { sha256Of } from '../../mcp/file-hash.mjs';
import { nfc } from './estado.mjs';
import { kitOfVideo, loudnessTargetOf } from './kit.mjs';
import {
  AUDIO_MIXADO, AUDIO_MIXADO_REGISTRO, CONSTRUCAO, NARRACAO_AUDIO,
} from './layout.mjs';
import { addPlacement, openProjeto } from './licencas.mjs';
import { lockOf, videoPath } from './narracao-estagio.mjs';
import { ONE_FRAME } from './plano-narrado.mjs';
import { works } from './programa.mjs';
import { roundMs, summaryLevel } from './qc.mjs';
import { BUILDING } from './revisao.mjs';
import { nowOf, parseJsonObject, readJson } from './valores.mjs';
import { findVideo, readVideoRecord } from './video.mjs';

export const MIX_SAMPLE_RATE = 48000;
const TRUE_PEAK_DB = -1;
const LOUDNESS_RANGE = 11;
const LOUDNESS_TOLERANCE_LU = 1;
const MUSIC_BED_DB = -14;
const MUSIC_FADE_SECONDS = 3;
const MUSIC_PLACEMENT = 'cama de música';
const RAW_MIX = 'construcao/audio-bruto.wav';
const BUFFER_BYTES = 64 * 1024 * 1024;

function mixGraph(seconds, withMusic) {
  const voice = `[0:a]aresample=${MIX_SAMPLE_RATE},aformat=sample_fmts=fltp:channel_layouts=stereo`;
  if (!withMusic) return `${voice}[mix]`;
  const fadeOutAt = Math.max(0, seconds - MUSIC_FADE_SECONDS);
  return [
    `${voice},asplit=2[voz1][voz2]`,
    `[1:a]aresample=${MIX_SAMPLE_RATE},aformat=sample_fmts=fltp:channel_layouts=stereo,atrim=0:${seconds},asetpts=N/SR/TB,volume=${MUSIC_BED_DB}dB,afade=t=in:d=2,afade=t=out:st=${fadeOutAt}:d=${MUSIC_FADE_SECONDS}[musica]`,
    '[musica][voz1]sidechaincompress=threshold=0.02:ratio=6:attack=20:release=500[cama]',
    '[voz2][cama]amix=inputs=2:duration=first:normalize=0:dropout_transition=0[mix]',
  ].join(';');
}

function ffmpegRun(ffmpeg, args) {
  return spawnSync(ffmpeg, ['-hide_banner', '-nostats', '-y', ...args], { encoding: 'utf8', maxBuffer: BUFFER_BYTES });
}

function renderRawMix({ ffmpeg, narration, music, seconds, raw }) {
  const inputs = music === null ? ['-i', narration] : ['-i', narration, '-stream_loop', '-1', '-i', music];
  return ffmpegRun(ffmpeg, [
    ...inputs, '-filter_complex', mixGraph(seconds, music !== null), '-map', '[mix]', '-t', String(seconds), '-c:a', 'pcm_f32le', raw,
  ]);
}

function measureLoudnorm(ffmpeg, raw, target) {
  const run = ffmpegRun(ffmpeg, ['-i', raw, '-af', `loudnorm=I=${target}:TP=${TRUE_PEAK_DB}:LRA=${LOUDNESS_RANGE}:print_format=json`, '-f', 'null', '-']);
  const block = /\{[^{}]*"input_i"[^{}]*\}/s.exec(run.stderr)?.[0];
  if (run.status !== 0 || !block) return null;
  const measured = JSON.parse(block);
  return Number.isFinite(Number(measured.input_i)) ? measured : null;
}

function normalise({ ffmpeg, raw, target, measured, output }) {
  const filter = [
    `loudnorm=I=${target}`, `TP=${TRUE_PEAK_DB}`, `LRA=${LOUDNESS_RANGE}`,
    `measured_I=${measured.input_i}`, `measured_TP=${measured.input_tp}`, `measured_LRA=${measured.input_lra}`,
    `measured_thresh=${measured.input_thresh}`, `offset=${measured.target_offset}`, 'linear=true',
  ].join(':');
  return ffmpegRun(ffmpeg, ['-i', raw, '-af', filter, '-ar', String(MIX_SAMPLE_RATE), '-c:a', 'pcm_s16le', output]);
}

function measureMix(ffmpeg, file) {
  const run = ffmpegRun(ffmpeg, ['-i', file, '-af', 'ebur128=peak=true', '-f', 'null', '-']);
  if (run.status !== 0) return null;
  const summary = run.stderr.slice(run.stderr.lastIndexOf('Summary:'));
  return { integrado: summaryLevel(summary, 'I'), truePeak: summaryLevel(summary, 'Peak') };
}

function durationOf(ffprobe, file) {
  const run = spawnSync(ffprobe, ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file], { encoding: 'utf8' });
  const seconds = Number(run.stdout.trim());
  return run.status === 0 && seconds > 0 ? seconds : null;
}

function musicOf(context, request) {
  if (request.musica === undefined) return { music: null };
  const entry = context.entradas.find((candidate) => candidate.tipo === 'musica' && nfc(candidate.arquivo) === nfc(request.musica));
  if (!entry) return { refusal: { reason: 'music-not-recorded', arquivo: request.musica } };
  const file = path.join(context.dir, ...entry.arquivo.split('/'));
  if (!fs.statSync(file, { throwIfNoEntry: false })?.isFile() || sha256Of(file) !== entry.hash) return { refusal: { reason: 'music-unavailable', id: entry.id, arquivo: entry.arquivo } };
  return { music: { entry, file } };
}

function parseRequest(text) {
  if (text === undefined) return { request: {} };
  const { value, problem } = parseJsonObject(text, 'musica');
  if (problem) return { refusal: { reason: 'invalid-request', message: problem } };
  const unknown = Object.keys(value).find((key) => key !== 'musica');
  if (unknown) return { refusal: { reason: 'invalid-request', message: `${unknown} is not an input of the mix (musica)` } };
  if ('musica' in value && (typeof value.musica !== 'string' || value.musica.trim() === '')) {
    return { refusal: { reason: 'invalid-request', message: 'musica must be the path of a recorded track, as `escolher-musica` gives it' } };
  }
  return { request: value };
}

export function mixedAudioProblem(dir, lock) {
  const record = readJson(videoPath(dir, AUDIO_MIXADO_REGISTRO));
  if (!record || !fs.existsSync(videoPath(dir, AUDIO_MIXADO))) return 'not-mixed';
  const current = record.narracaoSha256 === lock.sha256 && record.arquivoSha256 === sha256Of(videoPath(dir, AUDIO_MIXADO));
  return current ? null : 'stale-mix';
}

export function mixarAudio(folder, projetoNome, videoNome, ffmpeg, ffprobe, requestText) {
  const found = findVideo(folder, projetoNome, videoNome);
  if (found.refusal) return { mixed: false, ...found.refusal };
  const { projeto, video, dir, tipo } = found;
  const refuse = (reason, extra = {}) => ({ mixed: false, reason, projeto, video, ...extra });
  if (tipo !== 'narrado') return refuse('not-narrado');
  const { record, refusal: unreadable } = readVideoRecord(found);
  if (unreadable) return refuse(unreadable.reason, { message: unreadable.message });
  if (!BUILDING.has(nfc(record.status ?? ''))) return refuse('not-building', { status: record.status ?? null });
  const lock = lockOf(dir);
  if (!lock) return refuse('narracao-not-locked');
  const narration = videoPath(dir, NARRACAO_AUDIO);
  if (!fs.existsSync(narration) || sha256Of(narration) !== lock.sha256) return refuse('narracao-changed');
  if (!works(ffmpeg, '-version') || !works(ffprobe, '-version')) return refuse('no-ffmpeg');
  const { request, refusal: invalid } = parseRequest(requestText);
  if (invalid) return refuse(invalid.reason, { message: invalid.message });

  const kit = kitOfVideo(dir);
  if (request.musica !== undefined && kit?.musica?.politica === 'sem-musica') return refuse('music-not-allowed');
  const context = openProjeto(folder, projetoNome);
  if (context.refusal) return refuse(context.refusal.reason, { message: context.refusal.message });
  const { music, refusal: missing } = musicOf(context, request);
  if (missing) return refuse(missing.reason, missing);

  const target = loudnessTargetOf(kit);
  fs.mkdirSync(videoPath(dir, CONSTRUCAO), { recursive: true });
  const raw = videoPath(dir, RAW_MIX);
  const output = videoPath(dir, AUDIO_MIXADO);
  const discardRaw = () => fs.rmSync(raw, { force: true });
  const failed = (reason, extra = {}) => {
    discardRaw();
    fs.rmSync(output, { force: true });
    return refuse(reason, extra);
  };
  if (renderRawMix({ ffmpeg, narration, music: music?.file ?? null, seconds: lock.duracaoSeg, raw }).status !== 0) return failed('mix-failed');
  const measured = measureLoudnorm(ffmpeg, raw, target);
  if (!measured) return failed('silent-mix');
  if (normalise({ ffmpeg, raw, target, measured, output }).status !== 0) return failed('mix-failed');
  discardRaw();

  const duracaoSeg = durationOf(ffprobe, output);
  if (duracaoSeg === null || Math.abs(duracaoSeg - lock.duracaoSeg) > ONE_FRAME) return failed('duration-off', { duracaoSeg, narracao: lock.duracaoSeg });
  const level = measureMix(ffmpeg, output);
  if (!level || level.integrado === null || Math.abs(level.integrado - target) > LOUDNESS_TOLERANCE_LU) {
    return failed('loudness-off-target', { alvo: target, medido: level?.integrado ?? null });
  }
  fs.writeFileSync(videoPath(dir, AUDIO_MIXADO_REGISTRO), `${JSON.stringify({
    schemaVersion: 1,
    geradoEm: nowOf().toISOString(),
    narracaoSha256: lock.sha256,
    arquivoSha256: sha256Of(output),
    duracaoSeg: roundMs(duracaoSeg),
    alvoLufs: target,
    musica: music ? { id: music.entry.id, sha256: music.entry.hash } : null,
  }, null, 2)}\n`);
  if (music) addPlacement(context, music.entry.id, video, MUSIC_PLACEMENT);
  return {
    mixed: true,
    projeto,
    video,
    arquivo: AUDIO_MIXADO,
    duracaoSeg: roundMs(duracaoSeg),
    loudness: { alvo: target, medido: level.integrado, truePeak: level.truePeak },
    musica: music ? { id: music.entry.id, arquivo: music.entry.arquivo } : null,
  };
}
