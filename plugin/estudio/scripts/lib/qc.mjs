// `qc`: the technical QC. The QC técnico runs it on the full render of a version before the
// Criadora sees its stills, and on every MP4 of the Entrega before it is delivered (`entregar`
// runs the same checks, so a failed QC always blocks delivery). It holds one render against the
// Vídeo's Master and fails it, with one reason per check, when:
//   - duration      it does not last as long as the Master, within one frame of the render (a
//                   Narrado Vídeo: as its Narração and its closing, fim-do-render.mjs);
//   - resolution    its frame is not the canvas of an Estúdio Formato (9:16 1080×1920,
//                   16:9 1920×1080, 1:1 1080×1080), the sizes the Remotion template renders;
//   - frame-rate    it does not run at the edit's 30 frames per second, constant;
//   - audio-tracks  it does not carry exactly one audio track (her original audio, once);
//   - loudness      its integrated loudness is more than 1.5 LU away from the Master's: her voice
//                   was doubled, dropped or re-mixed. Integrated loudness and true peak are
//                   measured and reported for both files and never normalized;
//   - black-frames  it holds black for 0.5 s or more where the Master does not;
//   - frozen-frames its picture stands still for 2 s or more where the Master does not (a black
//                   stretch is reported as black only).
// Photosensitivity (flashes) is not measured: it is always returned as a check left to a person.
import fs from 'node:fs';
import path from 'node:path';
import { nfc } from './estado.mjs';
import { kitOfVideo, loudnessTargetOf } from './kit.mjs';
import { ENQUADRAMENTO, NARRACAO_AUDIO, PLANO } from './layout.mjs';
import { measuresOf, mediaOf, roundMs } from './medidas.mjs';
import { lockOf } from './narracao-estagio.mjs';
import { NARRADO_FPS, arrivalsOf } from './entradas.mjs';
import { madeEndIn } from './fim-do-render.mjs';
import { isNumber } from './gatilho.mjs';
import { DEFAULT_TIPO, tem } from './perspectiva.mjs';
import { readJson } from './valores.mjs';
import { findVideo, readVideoRecord } from './video.mjs';

const EDICAO_FPS = 30;
const CANVASES = ['1080x1920', '1920x1080', '1080x1080'];
const LOUDNESS_TOLERANCE_LU = 1.5;

const pictureMedia = (media) => (media?.hasPicture ? media : null);

export const probe = (ffprobe, file) => pictureMedia(mediaOf(ffprobe, file));

export function measure(ffmpeg, ffprobe, file, videoDir = null, { withPictureChanges = false } = {}) {
  const measures = measuresOf({
    ffmpeg, ffprobe, file, videoDir, withPictureChanges,
  });
  const media = pictureMedia(measures?.media);
  if (!media) return null;
  const { semAudio, loudnessIntegrado, truePeak } = measures.audio;
  return {
    duracao: roundMs(media.duracao),
    largura: media.largura,
    altura: media.altura,
    fps: media.fps,
    fpsConstante: media.fpsConstante,
    faixasDeAudio: media.faixasDeAudio,
    canaisDeAudio: media.canaisDeAudio,
    pretos: measures.picture.pretos,
    congelados: measures.picture.congelados,
    loudnessIntegrado: semAudio ? null : loudnessIntegrado,
    truePeak: semAudio ? null : truePeak,
  };
}

const overlaps = (a, b) => a.inicio < b.fim && b.inicio < a.fim;
export const formatStretch = (s) => `${s.inicio}–${s.fim} s`;
// One frame of slack on each side: blackdetect's edges fall on frames, the Plano's on seconds.
const within = (s, c) => s.inicio >= c.inicio - 1 / EDICAO_FPS - 0.001 && s.fim <= c.fim + 1 / EDICAO_FPS + 0.001;

// Why a file does not last as long as the Master, within one frame of the file itself plus a
// millisecond for the rounding of the timestamps; null when it does.
export function durationProblem(media, reference, ofWhat = 'the Master') {
  const source = reference.fechamentoSeg > 0 ? `${ofWhat} and its closing` : ofWhat;
  if (Math.abs(media.duracao - reference.duracao) <= 1 / media.fps + 0.001) return null;
  return `lasts ${roundMs(media.duracao)} s, ${source} ${roundMs(reference.duracao)} s (more than one frame apart)`;
}

const WORDING = {
  gravacao: {
    source: 'the Master', loudnessAgainst: 'the Master', voice: 'her original audio', playedOnce: 'her voice must play once, as recorded', exception: ', where the Master does not',
  },
  narracao: {
    source: 'the Narração', loudnessAgainst: 'the Kit target', voice: 'the Narração', playedOnce: 'the Narração and its music bed must play once, mixed to the Kit target', exception: '',
  },
};

export const wordingOf = (tipo) => (tem(tipo, 'narracao') ? WORDING.narracao : WORDING.gravacao);

// The stretches of a Narrado Plano's cards, adjacent cards joined: a card is the Kit background
// with its words on it, and a dark Kit background with a short title reads as black to
// blackdetect, so black held inside a card is the planned picture, never a fault. A card's
// stretch takes in the fade to black before it when it comes out of black, and the arrival of the
// shot after it (a dissolve still shows the card under it; a rise out of black is black). A card
// that is the last shot holds until the render ends.
function cardStretches(dir, end) {
  const cenas = readJson(path.join(dir, PLANO))?.cenas;
  if (!Array.isArray(cenas)) return [];
  const arrivals = arrivalsOf(cenas, kitOfVideo(dir), readJson(path.join(dir, ENQUADRAMENTO)));
  const joined = [];
  for (const [index, cena] of cenas.entries()) {
    if (cena?.tipo !== 'cartao' || !isNumber(cena.inicio) || !isNumber(cena.fim) || cena.fim <= cena.inicio) continue;
    const next = arrivals[index + 1];
    const inicio = cena.inicio - arrivals[index].antes / NARRADO_FPS;
    const fim = next ? cena.fim + next.quadros / NARRADO_FPS : Math.max(cena.fim, end.segundos);
    const last = joined[joined.length - 1];
    if (last && inicio <= last.fim + 0.001) last.fim = Math.max(last.fim, fim);
    else joined.push({ inicio, fim });
  }
  return joined;
}

function narradoQcReference(dir) {
  const lock = lockOf(dir);
  if (!lock) return { refusal: { reason: 'narracao-not-locked' } };
  const end = madeEndIn(dir, lock);
  return {
    reference: {
      duracao: end.segundos, fechamentoSeg: roundMs(end.segundos - end.narracaoSeg), faixasDeAudio: 1, loudnessIntegrado: loudnessTargetOf(kitOfVideo(dir)), pretos: [], congelados: [],
      // The closing of a long Vídeo goes to black, planned as on a card. A Short has none.
      cartoes: [...cardStretches(dir, end), ...(end.pretoDesde === null ? [] : [{ inicio: end.pretoDesde, fim: end.segundos }])],
    },
    name: NARRACAO_AUDIO,
  };
}

export const masterFileOf = (dir, record) => (typeof record.master === 'string' ? path.join(dir, ...record.master.split('/')) : null);

export function referenceOf(ffmpeg, ffprobe, dir, record, tipo) {
  if (tem(tipo, 'narracao')) return narradoQcReference(dir);
  const masterFile = masterFileOf(dir, record);
  const master = masterFile && measure(ffmpeg, ffprobe, masterFile, dir);
  return master ? { reference: master, name: record.master } : { refusal: { reason: 'probe-failed', master: record.master ?? null } };
}

// The reasons one measured render fails against the measured Master: [{check, message}].
export function renderProblems(render, reference, tipo = DEFAULT_TIPO) {
  const wording = wordingOf(tipo);
  const problems = [];
  const fail = (check, message) => problems.push({ check, message });
  const duration = durationProblem(render, reference, wording.source);
  if (duration) fail('duration', duration);
  if (!CANVASES.includes(`${render.largura}x${render.altura}`)) {
    fail('resolution', `is ${render.largura}×${render.altura}; a Formato's canvas is 1080×1920 (9:16), 1920×1080 (16:9) or 1080×1080 (1:1)`);
  }
  if (Math.abs(render.fps - EDICAO_FPS) > 0.01 || !render.fpsConstante) {
    fail('frame-rate', `runs at ${render.fps} fps${render.fpsConstante ? '' : ' (variable)'}; the edit runs at a constant ${EDICAO_FPS} fps`);
  }
  if (render.faixasDeAudio !== 1) {
    fail('audio-tracks', `has ${render.faixasDeAudio} audio tracks; ${wording.voice} must play exactly once`);
  } else if (reference.faixasDeAudio > 0) {
    const [heard, recorded] = [render.loudnessIntegrado, reference.loudnessIntegrado];
    // Silence on both sides is her recording as it is; silence on one side only is a fault.
    const same = heard === null || recorded === null ? heard === recorded : Math.abs(heard - recorded) <= LOUDNESS_TOLERANCE_LU;
    if (!same) {
      fail('loudness', `measures ${render.loudnessIntegrado ?? 'silence'} LUFS, ${wording.loudnessAgainst} ${reference.loudnessIntegrado ?? 'silence'} LUFS (more than ${LOUDNESS_TOLERANCE_LU} LU apart): ${wording.playedOnce}`);
    }
  }
  const pretos = render.pretos
    .filter((s) => !reference.pretos.some((m) => overlaps(s, m)))
    .filter((s) => !(reference.cartoes ?? []).some((c) => within(s, c)));
  if (pretos.length > 0) fail('black-frames', `turns black at ${pretos.map(formatStretch).join(', ')}${wording.exception}`);
  const congelados = render.congelados
    .filter((s) => !reference.congelados.some((m) => overlaps(s, m)))
    .filter((s) => !render.pretos.some((p) => overlaps(s, p)));
  if (congelados.length > 0) fail('frozen-frames', `stands still at ${congelados.map(formatStretch).join(', ')}${wording.exception}`);
  return problems;
}

export const PHOTOSENSITIVITY = {
  check: 'photosensitivity',
  message: 'not measured: watch the render for flashes or fast flicker (more than three flashes in any one second) before it reaches her audience',
};

export function qc(folder, projetoNome, videoNome, renderPath, ffmpeg, ffprobe) {
  const { projeto, video, dir, tipo, refusal } = findVideo(folder, projetoNome, videoNome);
  if (refusal) return { passed: false, ...refusal };
  const refuse = (reason, extra = {}) => ({ passed: false, reason, projeto, video, ...extra });
  const { record, refusal: unreadable } = readVideoRecord({ dir, projeto, video });
  if (unreadable) return refuse(unreadable.reason, { message: unreadable.message });
  const renderFile = path.resolve(dir, renderPath);
  if (!fs.existsSync(renderFile)) return refuse('no-render', { render: renderFile });
  const { reference, name: referenceName, refusal: noReference } = referenceOf(ffmpeg, ffprobe, dir, record, tipo);
  if (noReference) return refuse(noReference.reason, noReference);
  const medido = measure(ffmpeg, ffprobe, renderFile, dir, { withPictureChanges: tem(tipo, 'narracao') });
  if (!medido) return refuse('probe-failed', { render: renderFile });
  const problemas = renderProblems(medido, reference, tipo);
  return {
    passed: problemas.length === 0,
    projeto,
    video,
    render: nfc(renderFile),
    master: referenceName,
    problemas,
    medidas: { render: medido, master: reference },
    verificacaoManual: [PHOTOSENSITIVITY],
  };
}
