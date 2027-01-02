import fs from 'node:fs';
import path from 'node:path';
import { NARRACAO_AUDIO, PACOTE } from './layout.mjs';
import {
  checksWithStatus, inconclusive, insideVideo, locateRender, pacoteFolderOf, writePacote,
} from './pacote.mjs';
import { tem } from './perspectiva.mjs';
import { works } from './programa.mjs';
import { madeEndIn } from './fim-do-render.mjs';
import { SILENCE_MIN_SECONDS, scheduledMeasuresOf } from './medidas.mjs';
import { audioEntries } from './prova-audio.mjs';
import { brightnessEntry, captionsEntry } from './claridade.mjs';
import { listenToRender, speechEntry } from './prova-fala.mjs';
import { frameEntry } from './prova-quadros.mjs';
import { secondListener, syncEntry } from './prova-sincronia.mjs';
import { masterFileOf, probe, wordingOf } from './qc.mjs';
import { schedulerOfThisComputer } from './scheduler.mjs';
import { findVideo, readVideoRecord } from './video.mjs';

const AUDIO_CHECKS = ['loudness', 'clipping', 'silence'];
const MEASURING_TOOLS_MISSING = 'needs ffmpeg and ffprobe, which are not installed here';

function referenceFile(dir, record, tipo) {
  return tem(tipo, 'narracao') ? path.join(dir, ...NARRACAO_AUDIO.split('/')) : masterFileOf(dir, record);
}

async function referenceMeasures({
  scheduler, tools, dir, record, tipo,
}) {
  const file = referenceFile(dir, record, tipo);
  if (!file || !fs.existsSync(file)) return null;
  const measures = await scheduledMeasuresOf({
    scheduler, ffmpeg: tools.ffmpeg, ffprobe: tools.ffprobe, file, videoDir: dir,
  });
  return measures?.audio ? withClosing(dir, tipo, measures.audio) : null;
}

// The closing of a Narrado Vídeo with no music is silent, on top of the silence its Narração ends on.
function withClosing(dir, tipo, audio) {
  const end = tem(tipo, 'narracao') ? madeEndIn(dir) : null;
  if (!end || end.fechamento === 0) return audio;
  return { ...audio, silencios: [...(audio.silencios ?? []), { inicio: end.narracaoSeg - SILENCE_MIN_SECONDS, fim: end.segundos }] };
}

function audioEntriesOf({
  tools, tipo, measures, reference, media,
}) {
  if (!tools.ffmpeg || !tools.ffprobe) return { entries: AUDIO_CHECKS.map((check) => inconclusive(check, MEASURING_TOOLS_MISSING)), audio: null };
  const audio = measures?.audio ?? null;
  if (!audio) return { entries: AUDIO_CHECKS.map((check) => inconclusive(check, 'ffmpeg could not decode the render\'s audio')), audio: null };
  return { entries: audioEntries(audio, reference, media.duracao, wordingOf(tipo).source), audio };
}

async function measuredAudioChecks({
  scheduler, tools, tipo, dir, record, measuring, media,
}) {
  const reference = tools.ffmpeg && tools.ffprobe ? referenceMeasures({
    scheduler, tools, dir, record, tipo,
  }) : null;
  return audioEntriesOf({
    tools, tipo, measures: await measuring, reference: await reference, media,
  });
}

async function runChecks({
  scheduler, tools, modelos, tipo, dir, record, renderFile, media, pacoteFolder,
}) {
  const measurable = tools.ffmpeg && tools.ffprobe;
  const narrated = tem(tipo, 'narracao');
  const listening = listenToRender({
    scheduler, python: tools.python, modelos, tipo, dir, renderFile, pacoteFolder,
  });
  const measuring = measurable ? scheduledMeasuresOf({
    scheduler, ffmpeg: tools.ffmpeg, ffprobe: tools.ffprobe, file: renderFile, videoDir: dir, withPictureChanges: narrated,
  }) : null;
  const hearSecond = narrated && measurable ? secondListener({
    scheduler, tools, modelos, dir, media, measuring, pacoteFolder,
  }) : null;
  const [{ entries, audio }, frames, speech, ...sync] = await Promise.all([
    measuredAudioChecks({
      scheduler, tools, tipo, dir, record, measuring, media,
    }),
    measurable ? frameEntry({
      scheduler, ffmpeg: tools.ffmpeg, renderFile, media, dir, pacoteFolder, tipo,
    }) : inconclusive('frames', MEASURING_TOOLS_MISSING),
    speechEntry({ listening, tipo, hearSecond }),
    ...(narrated ? [hearSecond ? syncEntry({ dir, measuring, hearSecond }) : inconclusive('sync', MEASURING_TOOLS_MISSING)] : []),
  ]);
  const pictures = narrated ? [brightnessEntry({ dir, frames }), await captionsEntry({
    scheduler, ffmpeg: tools.ffmpeg, dir, media, frames,
  })].filter(Boolean) : [];
  return { checks: [...entries, frames, ...pictures, speech, ...sync], audio, folhaDeContato: frames.folhaDeContato ?? null };
}

export async function prova(folder, projetoNome, videoNome, renderPath, ffmpeg, ffprobe, python, modelos) {
  const { projeto, tipo, video, dir, refusal } = findVideo(folder, projetoNome, videoNome);
  if (refusal) return { passed: false, ...refusal };
  const refuse = (reason, extra = {}) => ({ passed: false, reason, projeto, video, ...extra });
  const { record, refusal: unreadable } = readVideoRecord({ dir, projeto, video });
  if (unreadable) return refuse(unreadable.reason, { message: unreadable.message });
  const located = locateRender(dir, renderPath);
  if (located.reason) return refuse(located.reason, { render: located.file });

  const tools = {
    ffmpeg: works(ffmpeg, '-version') ? ffmpeg : null,
    ffprobe: works(ffprobe, '-version') ? ffprobe : null,
    python: works(python, '--version') ? python : null,
  };
  const media = tools.ffprobe ? probe(tools.ffprobe, located.file) : null;
  if (tools.ffprobe && !media) return refuse('probe-failed', { render: located.file });

  const pacoteFolder = pacoteFolderOf(located.relative);
  const ran = await runChecks({
    scheduler: schedulerOfThisComputer(), tools, modelos, tipo, dir, record, renderFile: located.file, media, pacoteFolder,
  });
  const pacote = writePacote({ dir, tipo, renderFile: located.file, renderRelative: located.relative, media, ran });
  return {
    passed: pacote.veredito === 'aprovado',
    veredito: pacote.veredito,
    projeto,
    video,
    render: pacote.render,
    pacote: insideVideo(pacoteFolder, PACOTE),
    folhaDeContato: pacote.folhaDeContato,
    checks: pacote.checks,
    problemas: checksWithStatus(pacote.checks, 'failed'),
    inconclusivos: checksWithStatus(pacote.checks, 'inconclusive'),
    medidas: { render: pacote.medidas },
  };
}
