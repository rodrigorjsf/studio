import fs from 'node:fs';
import path from 'node:path';
import { NARRACAO_AUDIO, PACOTE } from './layout.mjs';
import {
  checksWithStatus, inconclusive, insideVideo, locateRender, pacoteFolderOf, writePacote,
} from './pacote.mjs';
import { works } from './programa.mjs';
import { measuresOf } from './medidas.mjs';
import { audioEntries } from './prova-audio.mjs';
import { speechEntry } from './prova-fala.mjs';
import { frameEntry } from './prova-quadros.mjs';
import { secondListener, syncEntry } from './prova-sincronia.mjs';
import {
  WORDING, masterFileOf, pictureMedia, probe,
} from './qc.mjs';
import { findVideo, readVideoRecord } from './video.mjs';

const AUDIO_CHECKS = ['loudness', 'clipping', 'silence'];
const MEASURING_TOOLS_MISSING = 'needs ffmpeg and ffprobe, which are not installed here';

function referenceFile(dir, record, tipo) {
  return tipo === 'narrado' ? path.join(dir, ...NARRACAO_AUDIO.split('/')) : masterFileOf(dir, record);
}

function measuredReference(tools, dir, record, tipo) {
  const file = referenceFile(dir, record, tipo);
  if (!file || !fs.existsSync(file)) return null;
  return measuresOf({
    ffmpeg: tools.ffmpeg, ffprobe: tools.ffprobe, file, videoDir: dir,
  })?.audio ?? null;
}

function audioChecks({
  tools, tipo, dir, record, measures, media,
}) {
  if (!tools.ffmpeg || !tools.ffprobe) return { entries: AUDIO_CHECKS.map((check) => inconclusive(check, MEASURING_TOOLS_MISSING)), audio: null };
  const audio = measures?.audio ?? null;
  if (!audio) return { entries: AUDIO_CHECKS.map((check) => inconclusive(check, 'ffmpeg could not decode the render\'s audio')), audio: null };
  return { entries: audioEntries(audio, measuredReference(tools, dir, record, tipo), media.duracao, (WORDING[tipo] ?? WORDING.gravado).source), audio };
}

async function runChecks({
  tools, modelos, tipo, dir, record, renderFile, media, measures, pacoteFolder,
}) {
  const { entries, audio } = audioChecks({
    tools, tipo, dir, record, measures, media,
  });
  const measuring = tools.ffmpeg && tools.ffprobe;
  const frames = measuring
    ? await frameEntry({
      ffmpeg: tools.ffmpeg, renderFile, media, dir, pacoteFolder, tipo,
    })
    : inconclusive('frames', MEASURING_TOOLS_MISSING);
  const hearSecond = tipo === 'narrado' && measuring ? secondListener({
    tools, modelos, dir, media, measures, pacoteFolder,
  }) : null;
  const speech = speechEntry({
    python: tools.python, modelos, tipo, dir, renderFile, pacoteFolder, hearSecond,
  });
  const sync = tipo === 'narrado' ? [hearSecond ? syncEntry({ dir, measures, hearSecond }) : inconclusive('sync', MEASURING_TOOLS_MISSING)] : [];
  return { checks: [...entries, frames, speech, ...sync], audio, folhaDeContato: frames.folhaDeContato ?? null };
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
  const measures = tools.ffmpeg && tools.ffprobe ? measuresOf({
    ffmpeg: tools.ffmpeg, ffprobe: tools.ffprobe, file: located.file, videoDir: dir, withPictureChanges: tipo === 'narrado',
  }) : null;
  const media = measures ? pictureMedia(measures.media) : (tools.ffprobe ? probe(tools.ffprobe, located.file) : null);
  if (tools.ffprobe && !media) return refuse('probe-failed', { render: located.file });

  const pacoteFolder = pacoteFolderOf(located.relative);
  const ran = await runChecks({
    tools, modelos, tipo, dir, record, renderFile: located.file, media, measures, pacoteFolder,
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
