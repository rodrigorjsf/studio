import fs from 'node:fs';
import path from 'node:path';
import { sha256Of } from '../../mcp/file-hash.mjs';
import { decodeAudio, edgeSilence, fadedEdges } from '../../mcp/wav.mjs';
import { aprovarAutomatico } from './autonomia.mjs';
import {
  NARRACAO, NARRACAO_ALINHAMENTO, NARRACAO_ANTERIOR, NARRACAO_AUDIO, NARRACAO_MAPA, NARRACAO_REABERTURA,
} from './layout.mjs';
import { roundMs } from './medidas.mjs';
import {
  assemblyProblem, intactLock, narracaoStage, videoPath,
} from './narracao-estagio.mjs';
import {
  isText, nowOf, parseJsonObject, readJson,
} from './valores.mjs';

// A Narração is locked once she approves it, and everything after it (the Plano's Palavras-gatilho,
// the mix, the render) is timed on it. A word the voice got wrong is found later, often by the
// second opinion on the finished render. Reopening lets only the named stretches be narrated again,
// on her words (`pedido`) or, under Autonomia alta, on the Diretor's recorded `decisao`: each new take is fitted into the place its stretch had, so every other stretch keeps its
// exact samples and seconds, and the Narração is locked again on her approval.

// Statuses where the edit is still open: once she approved a version, the narration under it stays.
const REOPENABLE = new Set(['Planejamento', 'Construção', 'QC interno', 'Revisão', 'Ajustes']);
// The least silence a new take leaves before the next stretch and after the previous one.
const MIN_GAP_SECONDS = 0.25;

const anteriorOf = (arquivo) => `${NARRACAO_ANTERIOR}/${path.posix.basename(arquivo)}`;
const KEPT = [NARRACAO_AUDIO, NARRACAO_MAPA, NARRACAO_ALINHAMENTO];

// Who asked for a reopening, as its record keeps it: her words, or the Diretor's decision.
export const whoReopened = ({ pedido, decisao }) => (decisao ? { decisao } : { pedido });

const WHO_ASKS = 'pedido (her own words asking for it) or, under Autonomia alta, decisao (one pt-BR line: what you chose and the alternative)';

function requestOf(text, trechos) {
  const { value, problem } = parseJsonObject(text, `trechos (the ids of the stretches to narrate again) and ${WHO_ASKS}`);
  if (problem) return { problem };
  const ids = value.trechos;
  if (!Array.isArray(ids) || ids.length === 0 || !ids.every(Number.isInteger)) return { problem: 'trechos must be a list of stretch ids, as narracao lists them' };
  if (new Set(ids).size !== ids.length) return { problem: 'trechos names a stretch twice' };
  if (isText(value.pedido) === isText(value.decisao)) return { problem: `say who asks, in exactly one of the two: ${WHO_ASKS}` };
  const desconhecidos = ids.filter((id) => !trechos.some((trecho) => trecho.id === id));
  if (desconhecidos.length > 0) return { problem: `no stretch with the id ${desconhecidos.join(', ')}` };
  const quem = isText(value.pedido) ? { pedido: value.pedido.trim() } : { decisao: value.decisao.trim() };
  return { ids: [...ids].sort((a, b) => a - b), quem };
}

const copy = (dir, from, to) => {
  if (!fs.existsSync(videoPath(dir, from))) return;
  fs.mkdirSync(path.dirname(videoPath(dir, to)), { recursive: true });
  fs.copyFileSync(videoPath(dir, from), videoPath(dir, to));
};

export function reabrirTrechos(folder, projetoNome, videoNome, requestText) {
  const {
    refusal, projeto, video, dir, status, locked, reaberta, trechos,
  } = narracaoStage(folder, projetoNome, videoNome);
  if (refusal) return { reopened: false, ...refusal };
  const refuse = (reason, extra = {}) => ({
    reopened: false, reason, projeto, video, ...extra,
  });
  if (!locked) return refuse('narracao-not-locked');
  if (reaberta) return refuse('already-reopened', { trechos: reaberta.trechos });
  if (!REOPENABLE.has(status)) return refuse('not-reopenable', { status });
  const { reason } = intactLock(dir);
  if (reason) return refuse(reason);
  if (assemblyProblem(dir, trechos)) return refuse('stale-assembly');
  const { ids, quem, problem } = requestOf(requestText, trechos);
  if (problem) return refuse('invalid-request', { message: problem });
  if (quem.decisao) {
    const { approved, ...refusal } = aprovarAutomatico(folder, projetoNome, videoNome, 'decisao', JSON.stringify(quem));
    if (!approved) return { reopened: false, ...refusal };
  }

  const chosen = trechos.filter(({ id }) => ids.includes(id));
  for (const kept of KEPT) copy(dir, kept, anteriorOf(kept));
  for (const { arquivo } of chosen) copy(dir, arquivo, anteriorOf(arquivo));
  const abertaEm = nowOf().toISOString();
  fs.writeFileSync(videoPath(dir, NARRACAO_REABERTURA), `${JSON.stringify({
    schemaVersion: 1,
    abertaEm,
    ...quem,
    trechos: ids,
    arquivos: chosen.map(({ arquivo }) => arquivo),
    travaAnterior: { aprovadoEm: locked.aprovadoEm, sha256: locked.sha256 },
  }, null, 2)}\n`);
  return {
    reopened: true,
    projeto,
    video,
    abertaEm,
    pasta: NARRACAO,
    trechos: chosen.map(({ id, arquivo, texto }) => ({ id, arquivo, texto })),
  };
}

function removeReopening(dir) {
  fs.rmSync(videoPath(dir, NARRACAO_ANTERIOR), { recursive: true, force: true });
  fs.rmSync(videoPath(dir, NARRACAO_REABERTURA), { force: true });
}

export function desfazerReabertura(folder, projetoNome, videoNome) {
  const {
    refusal, projeto, video, dir, reaberta,
  } = narracaoStage(folder, projetoNome, videoNome);
  if (refusal) return { undone: false, ...refusal };
  if (!reaberta) return { undone: false, reason: 'not-reopened', projeto, video };
  for (const kept of [...KEPT, ...reaberta.arquivos]) copy(dir, anteriorOf(kept), kept);
  removeReopening(dir);
  const { reason } = intactLock(dir);
  return reason
    ? { undone: false, reason, projeto, video }
    : { undone: true, projeto, video, trechos: reaberta.trechos };
}

export const closeReopening = removeReopening;

// Stretch states for the Narração stage while it is reopened: which ones she asked for, and
// which of them already has a new take.
export function reopenedStretches(dir, reaberta, trechos) {
  return trechos.filter(({ id }) => reaberta.trechos.includes(id)).map(({ id, arquivo, texto }) => {
    const file = videoPath(dir, arquivo);
    const before = videoPath(dir, anteriorOf(arquivo));
    const narradoDeNovo = fs.existsSync(file) && (!fs.existsSync(before) || sha256Of(file) !== sha256Of(before));
    return {
      id, arquivo, texto, narradoDeNovo,
    };
  });
}

const framesOf = (seconds, sampleRate) => Math.round(seconds * sampleRate);
const secondsOf = (frames, sampleRate) => roundMs(frames / sampleRate);

function speechOf(samples, from, to) {
  const { lead, trail } = edgeSilence(samples.subarray(from, to));
  return { start: from + lead, end: to - trail };
}

function newTakeOf(dir, arquivo, sampleRate) {
  let clip;
  try {
    clip = decodeAudio(fs.readFileSync(videoPath(dir, arquivo)));
  } catch {
    return { reason: 'unreadable-audio', details: { arquivo } };
  }
  if (clip.sampleRate !== sampleRate) return { reason: 'mixed-sample-rates', details: { taxas: [sampleRate, clip.sampleRate] } };
  const { lead, trail } = edgeSilence(clip.samples);
  const speech = clip.samples.subarray(lead, clip.samples.length - trail);
  return speech.length === 0 ? { reason: 'silent-trecho', details: { arquivo } } : { take: fadedEdges(speech, sampleRate) };
}

// The locked narration with each reopened stretch's new take in its place. A take is trimmed of
// its edge silence and placed where the old one started to speak, moved only as far as it must to
// leave MIN_GAP_SECONDS before the next stretch speaks; a take longer than that room is refused
// with the seconds it runs over, so no other stretch ever moves.
export function fittedNarration(dir, reaberta) {
  const base = decodeAudio(fs.readFileSync(videoPath(dir, anteriorOf(NARRACAO_AUDIO))));
  const baseMap = readJson(videoPath(dir, anteriorOf(NARRACAO_MAPA)));
  const { sampleRate } = base;
  const gap = framesOf(MIN_GAP_SECONDS, sampleRate);
  const samples = Int16Array.from(base.samples);
  const slots = baseMap.trechos.map(({ inicio, fim }) => ({ from: framesOf(inicio, sampleRate), to: Math.min(framesOf(fim, sampleRate), base.samples.length) }));
  const spoken = slots.map(({ from, to }) => speechOf(base.samples, from, to));
  const mapa = [];
  for (const [index, entry] of baseMap.trechos.entries()) {
    if (!reaberta.trechos.includes(entry.id)) {
      mapa.push(entry);
      continue;
    }
    const { take, reason, details } = newTakeOf(dir, entry.arquivo, sampleRate);
    if (reason) return { reason, details };
    const earliest = index === 0 ? 0 : spoken[index - 1].end + gap;
    const latest = index + 1 === slots.length ? samples.length : spoken[index + 1].start - gap;
    if (take.length > latest - earliest) {
      return { reason: 'trecho-longo', details: { trecho: entry.id, excessoSeg: secondsOf(take.length - (latest - earliest), sampleRate) } };
    }
    const start = Math.min(Math.max(spoken[index].start, earliest), latest - take.length);
    samples.fill(0, slots[index].from, slots[index].to);
    samples.set(take, start);
    spoken[index] = { start, end: start + take.length };
    mapa.push({
      ...entry, sha256: sha256Of(videoPath(dir, entry.arquivo)), inicio: secondsOf(start, sampleRate), fim: secondsOf(start + take.length, sampleRate),
    });
  }
  return { samples, sampleRate, mapa, duracaoSeg: baseMap.duracaoSeg };
}
