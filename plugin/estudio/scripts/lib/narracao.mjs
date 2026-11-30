import fs from 'node:fs';
import path from 'node:path';
import { sha256Of } from '../../mcp/file-hash.mjs';
import { writeAtomically } from '../../mcp/outputs.mjs';
import { decodeAudio, encodeWav, joinWithoutClicks } from '../../mcp/wav.mjs';
import { kitOfVideo } from './kit.mjs';
import {
  NARRACAO_ALINHAMENTO, NARRACAO_AUDIO, NARRACAO_MAPA, NARRACAO_REGISTRO, NARRACAO, PALAVRAS,
} from './layout.mjs';
import {
  alignmentOf, assemblyProblem, at, narracaoStage,
} from './narracao-estagio.mjs';
import { nowOf, readJson } from './valores.mjs';
import { registrarVideo } from './video.mjs';

const MILLISECONDS = 1000;

const secondsOf = (frames, sampleRate) => Math.round((frames / sampleRate) * MILLISECONDS) / MILLISECONDS;

function readClips(dir, trechos) {
  const clips = [];
  for (const { arquivo } of trechos) {
    try {
      clips.push(decodeAudio(fs.readFileSync(at(dir, arquivo))));
    } catch {
      return { reason: 'unreadable-audio', details: { arquivo } };
    }
  }
  const taxas = [...new Set(clips.map(({ sampleRate }) => sampleRate))];
  return taxas.length > 1 ? { reason: 'mixed-sample-rates', details: { taxas } } : { clips, sampleRate: taxas[0] };
}

function stretchMap(dir, trechos, clips, sampleRate) {
  let frames = 0;
  return trechos.map(({ id, arquivo, texto }, index) => {
    const inicio = secondsOf(frames, sampleRate);
    frames += clips[index].samples.length;
    return {
      id, arquivo, sha256: sha256Of(at(dir, arquivo)), texto, inicio, fim: secondsOf(frames, sampleRate),
    };
  });
}

const isIntact = (dir, locked) => fs.existsSync(at(dir, NARRACAO_AUDIO)) && sha256Of(at(dir, NARRACAO_AUDIO)) === locked.sha256;

export function narracao(folder, projetoNome, videoNome) {
  const {
    refusal, projeto, video, dir, status, locked, trechos,
  } = narracaoStage(folder, projetoNome, videoNome);
  if (refusal) return { checked: false, ...refusal };
  const voz = locked?.voz ?? kitOfVideo(dir)?.canal?.voz;
  if (!voz?.provedor) return { checked: false, reason: 'no-voice', projeto, video };
  const narrado = (arquivo) => fs.existsSync(at(dir, arquivo));
  const listed = trechos.map(({
    id, arquivo, texto,
  }) => ({
    id, arquivo, caracteres: [...texto].length, narrado: narrado(arquivo), ...(narrado(arquivo) ? {} : { texto }),
  }));
  if (!locked) fs.mkdirSync(at(dir, NARRACAO), { recursive: true });
  const assembled = assemblyProblem(dir, trechos) === null;
  return {
    checked: true,
    projeto,
    video,
    status,
    voz: { provedor: voz.provedor, voz: voz.voz, estilo: voz.estilo },
    pasta: NARRACAO,
    trechos: listed,
    pendentes: listed.filter((trecho) => !trecho.narrado).length,
    montada: assembled,
    alinhada: assembled && alignmentOf(dir, trechos).alignment !== undefined,
    travada: locked ? { aprovadoEm: locked.aprovadoEm, intacta: isIntact(dir, locked) } : null,
  };
}

export function montarNarracao(folder, projetoNome, videoNome) {
  const {
    refusal, projeto, video, dir, locked, trechos,
  } = narracaoStage(folder, projetoNome, videoNome);
  if (refusal) return { assembled: false, ...refusal };
  const refuse = (reason, extra = {}) => ({
    assembled: false, reason, projeto, video, ...extra,
  });
  if (locked) return refuse('narracao-locked', { aprovadoEm: locked.aprovadoEm });
  const ausentes = trechos.filter(({ arquivo }) => !fs.existsSync(at(dir, arquivo))).map(({ id }) => id);
  if (ausentes.length > 0) return refuse('missing-trechos', { ausentes });
  const { reason, details, clips, sampleRate } = readClips(dir, trechos);
  if (reason) return refuse(reason, details);

  const joined = joinWithoutClicks(clips.map(({ samples }) => samples), sampleRate);
  try {
    writeAtomically(at(dir, NARRACAO_AUDIO), encodeWav(joined, sampleRate), 'the narration');
  } catch (error) {
    return refuse('unwritable', { message: error.message });
  }
  const mapa = stretchMap(dir, trechos, clips, sampleRate);
  const duracaoSeg = secondsOf(joined.length, sampleRate);
  fs.writeFileSync(at(dir, NARRACAO_MAPA), `${JSON.stringify({
    schemaVersion: 1, sampleRate, duracaoSeg, trechos: mapa,
  }, null, 2)}\n`);
  return {
    assembled: true,
    projeto,
    video,
    arquivo: NARRACAO_AUDIO,
    mapa: NARRACAO_MAPA,
    duracaoSeg,
    trechos: mapa.map(({ id, inicio, fim }) => ({ id, inicio, fim })),
  };
}

export function aprovarNarracao(folder, projetoNome, videoNome) {
  const {
    refusal, projeto, video, dir, locked, trechos,
  } = narracaoStage(folder, projetoNome, videoNome);
  if (refusal) return { approved: false, ...refusal };
  const refuse = (reason, extra = {}) => ({
    approved: false, reason, projeto, video, ...extra,
  });
  if (locked) return refuse('narracao-locked', { aprovadoEm: locked.aprovadoEm });
  const stale = assemblyProblem(dir, trechos);
  if (stale) return refuse(stale);
  const { alignment, reason } = alignmentOf(dir, trechos);
  if (reason) return refuse(reason);
  if (!alignment.pronto) return refuse('not-ready', { problemas: alignment.problemas });

  const moved = registrarVideo(folder, projetoNome, videoNome, JSON.stringify({ status: 'Planejamento', gate: null, somar: { gates: 1 } }));
  if (!moved.recorded) return { approved: false, ...moved };
  const aprovadoEm = nowOf().toISOString();
  const voz = kitOfVideo(dir)?.canal?.voz ?? null;
  const { duracaoSeg } = readJson(at(dir, NARRACAO_MAPA));
  const estimadas = alignment.palavras.filter(({ estimada }) => estimada).length;
  fs.mkdirSync(path.dirname(at(dir, PALAVRAS)), { recursive: true });
  fs.writeFileSync(at(dir, PALAVRAS), `${JSON.stringify(alignment.palavras, null, 1)}\n`);
  fs.writeFileSync(at(dir, NARRACAO_REGISTRO), `${JSON.stringify({
    schemaVersion: 1,
    aprovadoEm,
    arquivo: NARRACAO_AUDIO,
    sha256: alignment.audioSha256,
    duracaoSeg,
    palavras: alignment.palavras.length,
    palavrasEstimadas: estimadas,
    instrumento: alignment.instrumento,
    alinhamento: NARRACAO_ALINHAMENTO,
    voz,
  }, null, 2)}\n`);
  return {
    approved: true,
    projeto,
    video,
    status: moved.status,
    gates: moved.gates,
    aprovadoEm,
    duracaoSeg,
    palavras: alignment.palavras.length,
    palavrasEstimadas: estimadas,
    arquivo: NARRACAO_AUDIO,
    palavrasArquivo: PALAVRAS,
  };
}
