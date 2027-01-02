import fs from 'node:fs';
import path from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { jsonDigestOf, sha256Of } from '../../mcp/file-hash.mjs';
import { encodeWav } from '../../mcp/wav.mjs';
import { narradoBuildStage } from './construcao-narrado.mjs';
import { nfc } from './estado.mjs';
import { renderEndIn } from './fim-do-render.mjs';
import { kitOfVideo, loudnessTargetOf } from './kit.mjs';
import {
  AUDIO_MIXADO, AUDIO_MIXADO_REGISTRO, CONSTRUCAO, NARRACAO_AUDIO,
} from './layout.mjs';
import { addPlacement, openProjeto } from './licencas.mjs';
import { PREVIA_SEGUNDOS } from './limites.mjs';
import {
  forgetMeasures, measuresOf, moveMeasures, roundMs,
} from './medidas.mjs';
import { intactLock, videoPath } from './narracao-estagio.mjs';
import { ONE_FRAME } from './plano-narrado.mjs';
import { runTool, works } from './programa.mjs';
import { SOUND_SAMPLE_RATE, soundOf, soundTrack } from './sons-sintese.mjs';
import { soundsOfVideo, withPeaks } from './sons.mjs';
import { nowOf, parseJsonObject, readJson } from './valores.mjs';

export const MIX_SAMPLE_RATE = 48000;
const TRUE_PEAK_DB = -1;
const LOUDNESS_RANGE = 11;
const LOUDNESS_TOLERANCE_LU = 1;
const MUSIC_BED_DB = -14;
const MUSIC_FADE_SECONDS = 3;
const MUSIC_PLACEMENT = 'cama de música';
const RAW_MIX = 'construcao/audio-bruto.wav';
const NEW_MIX = 'construcao/audio-novo.wav';
const SOUNDS_TRACK = 'construcao/sons.wav';
const BUFFER_BYTES = 64 * 1024 * 1024;

const asStereo = `aresample=${MIX_SAMPLE_RATE},aformat=sample_fmts=fltp:channel_layouts=stereo`;

// The voice first, with silence after it until the render ends: the mix lasts as long as it. The
// music is ducked by the voice alone, so a sound effect never pushes the music down.
function mixGraph(seconds, { music, sounds }) {
  const voice = `[0:a]${asStereo},apad=whole_dur=${seconds}`;
  const fadeOutAt = Math.max(0, seconds - MUSIC_FADE_SECONDS);
  const layers = [
    ...(music === null ? [] : [{
      label: '[cama]',
      steps: [
        `[${music}:a]${asStereo},atrim=0:${seconds},asetpts=N/SR/TB,volume=${MUSIC_BED_DB}dB,afade=t=in:d=2,afade=t=out:st=${fadeOutAt}:d=${MUSIC_FADE_SECONDS}[musica]`,
        '[musica][voz1]sidechaincompress=threshold=0.02:ratio=6:attack=20:release=2500[cama]',
      ],
    }]),
    ...(sounds === null ? [] : [{ label: '[sons]', steps: [`[${sounds}:a]${asStereo}[sons]`] }]),
  ];
  if (layers.length === 0) return `${voice}[mix]`;
  return [
    `${voice}${music === null ? '[voz2]' : ',asplit=2[voz1][voz2]'}`,
    ...layers.flatMap(({ steps }) => steps),
    `[voz2]${layers.map(({ label }) => label).join('')}amix=inputs=${layers.length + 1}:duration=first:normalize=0:dropout_transition=0[mix]`,
  ].join(';');
}

function ffmpegRun(ffmpeg, args) {
  return runTool(ffmpeg, ['-hide_banner', '-nostats', '-y', ...args], { encoding: 'utf8', maxBuffer: BUFFER_BYTES });
}

function renderRawMix({
  ffmpeg, narration, music, sounds, seconds, raw,
}) {
  const inputs = [['-i', narration], ...(music === null ? [] : [['-stream_loop', '-1', '-i', music]]), ...(sounds === null ? [] : [['-i', sounds]])];
  const graph = mixGraph(seconds, { music: music === null ? null : 1, sounds: sounds === null ? null : inputs.length - 1 });
  return ffmpegRun(ffmpeg, [...inputs.flat(), '-filter_complex', graph, '-map', '[mix]', '-t', String(seconds), '-c:a', 'pcm_f32le', raw]);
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

function musicOf(context, request) {
  if (request.musica === undefined) return { music: null };
  const entry = context.entradas.find((candidate) => candidate.tipo === 'musica' && nfc(candidate.arquivo) === nfc(request.musica));
  if (!entry) return { refusal: { reason: 'music-not-recorded', arquivo: request.musica } };
  const file = path.join(context.dir, ...entry.arquivo.split('/'));
  if (!fs.statSync(file, { throwIfNoEntry: false })?.isFile() || sha256Of(file) !== entry.hash) return { refusal: { reason: 'music-unavailable', id: entry.id, arquivo: entry.arquivo } };
  return { music: { entry, file } };
}

const REQUEST_FIELDS = ['musica', 'manterMusica'];

function requestProblem(request) {
  const unknown = Object.keys(request).find((name) => !REQUEST_FIELDS.includes(name));
  if (unknown) return `${unknown} is not an input of the mix (${REQUEST_FIELDS.join(', ')})`;
  const { musica, manterMusica } = request;
  if (musica !== undefined && !(typeof musica === 'string' && musica.trim() !== '')) return 'musica must be the path of a recorded track, as `escolher-musica` gives it';
  if (manterMusica !== undefined && manterMusica !== true) return 'manterMusica is true or left out: it mixes again with the track of the last mix';
  return musica !== undefined && manterMusica ? 'musica names a track and manterMusica keeps the last one: send one of them' : null;
}

function parseRequest(text) {
  if (text === undefined) return { request: {} };
  const { value, problem } = parseJsonObject(text, REQUEST_FIELDS.join(' or '));
  const message = problem ?? requestProblem(value);
  return message ? { refusal: { reason: 'invalid-request', message } } : { request: value };
}

// `manterMusica` as the request it stands for: the track the last mix recorded, or none.
function requestedMusic(context, request) {
  if (!request.manterMusica) return musicOf(context, request);
  const last = readJson(videoPath(context.videoDir, AUDIO_MIXADO_REGISTRO));
  if (!last) return { refusal: { reason: 'not-mixed' } };
  if (!last.musica) return { music: null };
  const entry = context.entradas.find(({ id }) => id === last.musica.id);
  return entry ? musicOf(context, { musica: entry.arquivo }) : { refusal: { reason: 'music-not-recorded', id: last.musica.id } };
}

const soundsRecordOf = ({ nivel, sons }) => (sons.length === 0 ? null : { nivel, tocados: sons });

// Why the mixed audio is not the one this Vídeo asks for now, or null: the Narração, the mixed
// file, the end of the render and the sound effects of the framing file all have to be the ones of
// the last mix.
export function mixedAudioProblem(dir, lock) {
  const record = readJson(videoPath(dir, AUDIO_MIXADO_REGISTRO));
  if (!record || !fs.existsSync(videoPath(dir, AUDIO_MIXADO))) return { reason: 'not-mixed' };
  if (record.narracaoSha256 !== lock.sha256 || record.arquivoSha256 !== sha256Of(videoPath(dir, AUDIO_MIXADO))) return { reason: 'stale-mix' };
  if (!(Math.abs(record.duracaoSeg - renderEndIn(dir, lock).segundos) <= ONE_FRAME)) return { reason: 'stale-mix', mudou: ['duracao'] };
  const sounds = soundsOfVideo(dir);
  if (sounds.problemas.length > 0) return { reason: 'invalid-sons', problemas: sounds.problemas };
  return isDeepStrictEqual(record.sons ?? null, soundsRecordOf(sounds)) ? null : { reason: 'stale-mix', mudou: ['sons'] };
}

// The sounds as one track, each as loud as its Kit asks over the measured loudness of the voice.
function writeSounds({
  ffmpeg, dir, end, sounds, target,
}) {
  if (sounds.sons.length === 0) return { file: null };
  const voice = measureLoudnorm(ffmpeg, videoPath(dir, NARRACAO_AUDIO), target);
  if (!voice) return { failure: 'silent-mix' };
  const file = videoPath(dir, SOUNDS_TRACK);
  fs.writeFileSync(file, encodeWav(soundTrack(withPeaks(sounds.sons, sounds.nivel, Number(voice.input_i)), end.segundos), SOUND_SAMPLE_RATE));
  return { file };
}

// The mix takes its place only when it is right: one that fails leaves the last good one there.
function produceMix({
  ffmpeg, ffprobe, dir, end, music, sounds, target,
}) {
  fs.mkdirSync(videoPath(dir, CONSTRUCAO), { recursive: true });
  const raw = videoPath(dir, RAW_MIX);
  let written = null;
  const output = videoPath(dir, NEW_MIX);
  const failed = (reason, extra = {}) => {
    fs.rmSync(raw, { force: true });
    fs.rmSync(output, { force: true });
    forgetMeasures(output);
    if (written?.file) fs.rmSync(written.file, { force: true });
    return { failure: { reason, extra } };
  };
  written = writeSounds({
    ffmpeg, dir, end, sounds, target,
  });
  if (written.failure) return failed(written.failure);
  const mixed = renderRawMix({
    ffmpeg, narration: videoPath(dir, NARRACAO_AUDIO), music: music?.file ?? null, sounds: written.file, seconds: end.segundos, raw,
  });
  if (written.file) fs.rmSync(written.file, { force: true });
  if (mixed.status !== 0) return failed('mix-failed');
  const measured = measureLoudnorm(ffmpeg, raw, target);
  if (!measured) return failed('silent-mix');
  if (normalise({
    ffmpeg, raw, target, measured, output,
  }).status !== 0) return failed('mix-failed');
  fs.rmSync(raw, { force: true });

  const outputMeasures = measuresOf({
    ffmpeg, ffprobe, file: output, videoDir: dir,
  });
  const duracaoSeg = outputMeasures?.media.duracao ?? null;
  if (duracaoSeg === null || Math.abs(duracaoSeg - end.segundos) > ONE_FRAME) return failed('duration-off', { duracaoSeg, render: end.segundos });
  const integrated = outputMeasures.audio.loudnessIntegrado ?? null;
  if (integrated === null || Math.abs(integrated - target) > LOUDNESS_TOLERANCE_LU) {
    return failed('loudness-off-target', { alvo: target, medido: integrated });
  }
  const kept = videoPath(dir, AUDIO_MIXADO);
  fs.renameSync(output, kept);
  moveMeasures({ measures: outputMeasures, from: output, to: kept });
  return {
    duracaoSeg, level: { integrado: integrated, truePeak: outputMeasures.audio.truePeak }, sha256: outputMeasures.sha256,
  };
}

// What the first minute is mixed from. The whole mix is levelled at once, so a sound after the minute
// moves every sample in it, most often by a tenth of a decibel (1.2 at worst, with a voice already
// near the peak limit). That is not a change of the first minute.
function firstMinuteSoundOf({
  lock, music, sounds, target,
}) {
  const heard = sounds.sons.filter(({ som, segundo }) => segundo - soundOf(som).momento < PREVIA_SEGUNDOS);
  return jsonDigestOf([lock.sha256, music?.entry.hash ?? null, target, heard.length === 0 ? null : [sounds.nivel, heard]]);
}

function recordMix({
  dir, lock, music, sounds, target, duracaoSeg, sha256,
}) {
  fs.writeFileSync(videoPath(dir, AUDIO_MIXADO_REGISTRO), `${JSON.stringify({
    schemaVersion: 1,
    geradoEm: nowOf().toISOString(),
    narracaoSha256: lock.sha256,
    arquivoSha256: sha256,
    duracaoSeg: roundMs(duracaoSeg),
    alvoLufs: target,
    musica: music ? { id: music.entry.id, sha256: music.entry.hash } : null,
    sons: soundsRecordOf(sounds),
    primeiroMinuto: firstMinuteSoundOf({
      lock, music, sounds, target,
    }),
  }, null, 2)}\n`);
}

function placeMusic({
  folder, projetoNome, video, music,
}) {
  if (!music) return null;
  const current = openProjeto(folder, projetoNome);
  if (current.refusal) return current.refusal;
  addPlacement(current, music.entry.id, video, MUSIC_PLACEMENT);
  return null;
}

export function mixarAudio(folder, projetoNome, videoNome, ffmpeg, ffprobe, requestText) {
  const stage = narradoBuildStage(folder, projetoNome, videoNome);
  if (stage.refusal) return { mixed: false, ...stage.refusal };
  const { projeto, video, dir } = stage;
  const refuse = (reason, extra = {}) => ({ mixed: false, reason, projeto, video, ...extra });
  const { lock, reason: lockProblem } = intactLock(dir);
  if (lockProblem) return refuse(lockProblem);
  if (!works(ffmpeg, '-version') || !works(ffprobe, '-version')) return refuse('no-ffmpeg');
  const { request, refusal: invalid } = parseRequest(requestText);
  if (invalid) return refuse(invalid.reason, { message: invalid.message });

  const kit = kitOfVideo(dir);
  if (request.musica !== undefined && kit?.musica?.politica === 'sem-musica') return refuse('music-not-allowed');
  const context = openProjeto(folder, projetoNome);
  if (context.refusal) return refuse(context.refusal.reason, { message: context.refusal.message });
  const { music, refusal: missing } = requestedMusic({ ...context, videoDir: dir }, request);
  if (missing) return refuse(missing.reason, missing);
  if (music && kit?.musica?.politica === 'sem-musica') return refuse('music-not-allowed');
  const sounds = soundsOfVideo(dir);
  if (sounds.problemas.length > 0) return refuse('invalid-sons', { problemas: sounds.problemas });

  const target = loudnessTargetOf(kit);
  const made = produceMix({
    ffmpeg, ffprobe, dir, end: renderEndIn(dir, lock), music, sounds, target,
  });
  if (made.failure) return refuse(made.failure.reason, made.failure.extra);
  recordMix({
    dir, lock, music, sounds, target, duracaoSeg: made.duracaoSeg, sha256: made.sha256,
  });
  const placementRefusal = placeMusic({
    folder, projetoNome, video, music,
  });
  if (placementRefusal) return refuse(placementRefusal.reason, { message: placementRefusal.message });
  return {
    mixed: true,
    projeto,
    video,
    arquivo: AUDIO_MIXADO,
    duracaoSeg: roundMs(made.duracaoSeg),
    loudness: { alvo: target, medido: made.level.integrado, truePeak: made.level.truePeak },
    musica: music ? { id: music.entry.id, arquivo: music.entry.arquivo } : null,
    sons: { nivel: sounds.nivel, tocados: sounds.sons.length, porMinuto: Math.round((sounds.sons.length * 600) / lock.duracaoSeg) / 10 },
  };
}
