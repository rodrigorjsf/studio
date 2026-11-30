import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { nfc } from './estado.mjs';
import { PACOTE } from './layout.mjs';
import { insideVideo, pacoteFolderOf, sha256Of, verdictOf } from './pacote.mjs';
import { audioEntries, measureAudio } from './prova-audio.mjs';
import { speechEntry } from './prova-fala.mjs';
import { frameEntry } from './prova-quadros.mjs';
import { probe } from './qc.mjs';
import { findVideo, readVideoRecord } from './video.mjs';
import { nowOf } from './valores.mjs';

const AUDIO_CHECKS = ['loudness', 'clipping', 'silence'];
const MEASURING_TOOLS_MISSING = 'needs ffmpeg and ffprobe, which are not installed here';

const works = (program, flag) => typeof program === 'string' && program !== ''
  && spawnSync(program, [flag], { stdio: 'ignore' }).status === 0;

const inconclusive = (check, message) => ({ check, status: 'inconclusive', message });

function measuredMaster(tools, dir, record) {
  const file = typeof record.master === 'string' ? path.join(dir, ...record.master.split('/')) : null;
  const media = file && fs.existsSync(file) ? probe(tools.ffprobe, file) : null;
  return media ? measureAudio(tools.ffmpeg, file, media) : null;
}

function audioChecks({ tools, dir, record, renderFile, media }) {
  if (!tools.ffmpeg || !tools.ffprobe) return { entries: AUDIO_CHECKS.map((check) => inconclusive(check, MEASURING_TOOLS_MISSING)), audio: null };
  const audio = measureAudio(tools.ffmpeg, renderFile, media);
  if (!audio) return { entries: AUDIO_CHECKS.map((check) => inconclusive(check, 'ffmpeg could not decode the render\'s audio')), audio: null };
  return { entries: audioEntries(audio, measuredMaster(tools, dir, record), media.duracao), audio };
}

export function prova(folder, projetoNome, videoNome, renderPath, ffmpeg, ffprobe, python, modelos) {
  const { projeto, tipo, video, dir, refusal } = findVideo(folder, projetoNome, videoNome);
  if (refusal) return { passed: false, ...refusal };
  const refuse = (reason, extra = {}) => ({ passed: false, reason, projeto, video, ...extra });
  const { record, refusal: unreadable } = readVideoRecord({ dir, projeto, video });
  if (unreadable) return refuse(unreadable.reason, { message: unreadable.message });
  const renderFile = path.resolve(dir, renderPath);
  const renderRelative = path.relative(dir, renderFile).split(path.sep).join('/');
  if (renderRelative.startsWith('..') || path.isAbsolute(renderRelative)) return refuse('render-outside-video', { render: renderFile });
  if (!fs.statSync(renderFile, { throwIfNoEntry: false })?.isFile()) return refuse('no-render', { render: renderFile });

  const tools = {
    ffmpeg: works(ffmpeg, '-version') ? ffmpeg : null,
    ffprobe: works(ffprobe, '-version') ? ffprobe : null,
    python: works(python, '--version') ? python : null,
    modelos,
  };
  const media = tools.ffprobe ? probe(tools.ffprobe, renderFile) : null;
  if (tools.ffprobe && !media) return refuse('probe-failed', { render: renderFile });

  const pacoteFolder = pacoteFolderOf(renderRelative);
  const { entries: audioEntriesOfRender, audio } = audioChecks({ tools, dir, record, renderFile, media });
  const frames = tools.ffmpeg && tools.ffprobe
    ? frameEntry({ ffmpeg: tools.ffmpeg, renderFile, media, dir, pacoteFolder })
    : inconclusive('frames', MEASURING_TOOLS_MISSING);
  const speech = speechEntry({ python: tools.python, modelos, tipo, dir, renderFile, pacoteFolder });
  const checks = [...audioEntriesOfRender, frames, speech];
  const veredito = verdictOf(checks);
  const pacote = {
    schemaVersion: 1,
    tipo,
    render: nfc(renderRelative),
    sha256: sha256Of(renderFile),
    geradoEm: nowOf().toISOString(),
    veredito,
    checks,
    medidas: { duracao: media?.duracao ?? null, largura: media?.largura ?? null, altura: media?.altura ?? null, ...(audio ?? {}) },
    folhaDeContato: frames.folhaDeContato ?? null,
  };
  fs.mkdirSync(path.join(dir, ...pacoteFolder.split('/')), { recursive: true });
  fs.writeFileSync(path.join(dir, ...pacoteFolder.split('/'), PACOTE), `${JSON.stringify(pacote, null, 2)}\n`);
  return {
    passed: veredito === 'aprovado',
    veredito,
    projeto,
    video,
    render: pacote.render,
    pacote: insideVideo(pacoteFolder, PACOTE),
    folhaDeContato: pacote.folhaDeContato,
    checks,
    problemas: checks.filter((entry) => entry.status === 'failed').map(({ check, message }) => ({ check, message })),
    inconclusivos: checks.filter((entry) => entry.status === 'inconclusive').map(({ check, message }) => ({ check, message })),
    medidas: { render: pacote.medidas },
  };
}
