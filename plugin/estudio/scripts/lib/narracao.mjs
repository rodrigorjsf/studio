import fs from 'node:fs';
import path from 'node:path';
import { sha256Of } from '../../mcp/file-hash.mjs';
import { writeAtomically } from '../../mcp/outputs.mjs';
import { decodeAudio, encodeWav, joinWithoutClicks } from '../../mcp/wav.mjs';
import { kitOfVideo } from './kit.mjs';
import {
  NARRACAO, NARRACAO_ALINHAMENTO, NARRACAO_AUDIO, NARRACAO_MAPA, NARRACAO_REGISTRO, PALAVRAS,
} from './layout.mjs';
import {
  alignmentOf, assemblyProblem, narracaoStage, openedOnFirstWord, videoPath,
} from './narracao-estagio.mjs';
import { roundMs } from './medidas.mjs';
import { nowOf, readJson } from './valores.mjs';
import { registrarVideo } from './video.mjs';

const secondsOf = (frames, sampleRate) => roundMs(frames / sampleRate);

function readClips(dir, trechos) {
  const clips = [];
  for (const { arquivo } of trechos) {
    try {
      clips.push(decodeAudio(fs.readFileSync(videoPath(dir, arquivo))));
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
      id, arquivo, sha256: sha256Of(videoPath(dir, arquivo)), texto, inicio, fim: secondsOf(frames, sampleRate),
    };
  });
}

const isIntact = (dir, locked) => fs.existsSync(videoPath(dir, NARRACAO_AUDIO)) && sha256Of(videoPath(dir, NARRACAO_AUDIO)) === locked.sha256;

export function narracao(folder, projetoNome, videoNome) {
  const {
    refusal, projeto, video, dir, status, locked, trechos,
  } = narracaoStage(folder, projetoNome, videoNome);
  if (refusal) return { checked: false, ...refusal };
  const voz = locked?.voz ?? kitOfVideo(dir)?.canal?.voz;
  if (!voz?.provedor) return { checked: false, reason: 'no-voice', projeto, video };
  if (!locked) fs.mkdirSync(videoPath(dir, NARRACAO), { recursive: true });
  const narrado = (arquivo) => fs.existsSync(videoPath(dir, arquivo));
  const listed = trechos.map(({ id, arquivo, texto }) => ({
    id, arquivo, caracteres: [...texto].length, narrado: narrado(arquivo), ...(narrado(arquivo) ? {} : { texto }),
  }));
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
    refusal, projeto, video, dir, trechos,
  } = narracaoStage(folder, projetoNome, videoNome, { changes: true });
  if (refusal) return { assembled: false, ...refusal };
  const refuse = (reason, extra = {}) => ({
    assembled: false, reason, projeto, video, ...extra,
  });
  const ausentes = trechos.filter(({ arquivo }) => !fs.existsSync(videoPath(dir, arquivo))).map(({ id }) => id);
  if (ausentes.length > 0) return refuse('missing-trechos', { ausentes });
  const {
    reason, details, clips, sampleRate,
  } = readClips(dir, trechos);
  if (reason) return refuse(reason, details);

  const joined = joinWithoutClicks(clips.map(({ samples }) => samples), sampleRate);
  try {
    writeAtomically(videoPath(dir, NARRACAO_AUDIO), encodeWav(joined, sampleRate), 'the narration');
  } catch (error) {
    return refuse('unwritable', { message: error.message });
  }
  const mapa = stretchMap(dir, trechos, clips, sampleRate);
  const duracaoSeg = secondsOf(joined.length, sampleRate);
  fs.writeFileSync(videoPath(dir, NARRACAO_MAPA), `${JSON.stringify({
    schemaVersion: 1, sampleRate, duracaoSeg, audioSha256: sha256Of(videoPath(dir, NARRACAO_AUDIO)), trechos: mapa,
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
    refusal, projeto, video, dir, trechos,
  } = narracaoStage(folder, projetoNome, videoNome, { changes: true, assembled: true });
  if (refusal) return { approved: false, ...refusal };
  const { alignment, reason } = alignmentOf(dir, trechos);
  if (reason) return { approved: false, reason, projeto, video };
  if (!alignment.pronto) return { approved: false, reason: 'not-ready', projeto, video, problemas: alignment.problemas };

  const moved = registrarVideo(folder, projetoNome, videoNome, JSON.stringify({ status: 'Planejamento', gate: null, somar: { gates: 1 } }));
  if (!moved.recorded) return { approved: false, ...moved };
  const aprovadoEm = nowOf().toISOString();
  const { duracaoSeg } = readJson(videoPath(dir, NARRACAO_MAPA));
  fs.mkdirSync(path.dirname(videoPath(dir, PALAVRAS)), { recursive: true });
  fs.writeFileSync(videoPath(dir, PALAVRAS), `${JSON.stringify(openedOnFirstWord(alignment.palavras), null, 1)}\n`);
  fs.writeFileSync(videoPath(dir, NARRACAO_REGISTRO), `${JSON.stringify({
    schemaVersion: 1,
    aprovadoEm,
    arquivo: NARRACAO_AUDIO,
    sha256: alignment.audioSha256,
    duracaoSeg,
    palavras: alignment.palavras.length,
    palavrasEstimadas: alignment.palavrasEstimadas,
    instrumento: alignment.instrumento,
    alinhamento: NARRACAO_ALINHAMENTO,
    voz: kitOfVideo(dir)?.canal?.voz ?? null,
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
    palavrasEstimadas: alignment.palavrasEstimadas,
    arquivo: NARRACAO_AUDIO,
    palavrasArquivo: PALAVRAS,
  };
}
