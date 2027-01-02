import fs from 'node:fs';
import path from 'node:path';
import { sha256Of } from '../../mcp/file-hash.mjs';
import { writeAtomically } from '../../mcp/outputs.mjs';
import {
  decodeAudio, edgeSilence, encodeWav, joinWithoutClicks,
} from '../../mcp/wav.mjs';
import { kitOfVideo } from './kit.mjs';
import { hashEvenCleaned, wasCleaned } from './limpeza-registro.mjs';
import {
  NARRACAO, NARRACAO_ALINHAMENTO, NARRACAO_AUDIO, NARRACAO_MAPA, NARRACAO_PENDENTES, NARRACAO_PRONUNCIA, NARRACAO_REGISTRO, PALAVRAS,
} from './layout.mjs';
import {
  alignmentOf, assemblyProblem, narracaoStage, openedOnFirstWord, videoPath,
} from './narracao-estagio.mjs';
import { roundMs } from './medidas.mjs';
import { pendingPlanText } from './narracao-pendentes.mjs';
import { closeReopening, fittedNarration, reopenedStretches, whoReopened } from './narracao-reabertura.mjs';
import { checkPronunciation } from './pronuncia.mjs';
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

// The pause a listener hears before each stretch: a voice returns each stretch with little or no
// silence at its edges, so joined as they are the sentences run into each other. Silence is added
// at the join only up to these lengths, counting the silence both clips already have there.
const PAUSE_SECONDS = { frase: 0.5, paragrafo: 0.9, capitulo: 1.3 };

function pausesOf(trechos, clips, sampleRate) {
  return trechos.map(({ pausaAntes }, index) => {
    if (index === 0 || !pausaAntes) return 0;
    const already = edgeSilence(clips[index - 1].samples).trail + edgeSilence(clips[index].samples).lead;
    return Math.max(0, Math.round(PAUSE_SECONDS[pausaAntes] * sampleRate) - already);
  });
}

function joinedWithPauses(clips, pauses) {
  const pieces = clips.flatMap(({ samples }, index) => (pauses[index] > 0 ? [new Int16Array(pauses[index]), samples] : [samples]));
  return joinWithoutClicks(pieces, clips[0].sampleRate);
}

function stretchMap(dir, trechos, clips, sampleRate, pauses) {
  let frames = 0;
  return trechos.map(({ id, arquivo, texto }, index) => {
    frames += pauses[index];
    const inicio = secondsOf(frames, sampleRate);
    frames += clips[index].samples.length;
    return {
      id, arquivo, sha256: sha256Of(videoPath(dir, arquivo)), texto, inicio, fim: secondsOf(frames, sampleRate),
    };
  });
}

const hasAudioIn = (dir) => ({ arquivo }) => fs.existsSync(videoPath(dir, arquivo));
const hadAudioIn = (dir) => ({ arquivo }) => hasAudioIn(dir)({ arquivo }) || wasCleaned(dir, arquivo);

const hasAudioOfAnotherText = (dir, assembledStretches, { arquivo, texto }) => assembledStretches
  .some((entry) => entry.arquivo === arquivo && entry.texto !== texto && entry.sha256 === sha256Of(videoPath(dir, arquivo)));

function narratedWithItsTextIn(dir) {
  const mapa = readJson(videoPath(dir, NARRACAO_MAPA));
  const assembledStretches = Array.isArray(mapa?.trechos) ? mapa.trechos : [];
  const hasAudio = hasAudioIn(dir);
  return (trecho) => hasAudio(trecho) && !hasAudioOfAnotherText(dir, assembledStretches, trecho);
}

function pendingStretches(dir, { locked, reaberta, trechos }, isNarrated) {
  if (!locked) return trechos.filter((trecho) => !isNarrated(trecho));
  return reaberta ? reopenedStretches(dir, reaberta, trechos).filter(({ narradoDeNovo }) => !narradoDeNovo) : null;
}

const writePendingPlan = (dir, stretches) => fs.writeFileSync(videoPath(dir, NARRACAO_PENDENTES), pendingPlanText(stretches));

// `limpa`: the audio is the locked one and the cleanup after the publication deleted it, which is no damage.
const lockShown = (dir, locked) => ({
  aprovadoEm: locked.aprovadoEm,
  intacta: hashEvenCleaned(dir, NARRACAO_AUDIO) === locked.sha256,
  ...(wasCleaned(dir, NARRACAO_AUDIO) && { limpa: true }),
});

export function narracao(folder, projetoNome, videoNome) {
  const {
    refusal, projeto, video, dir, status, locked, reaberta, trechos,
  } = narracaoStage(folder, projetoNome, videoNome);
  if (refusal) return { checked: false, ...refusal };
  const voz = locked?.voz ?? kitOfVideo(dir)?.canal?.voz;
  if (!voz?.provedor) return { checked: false, reason: 'no-voice', projeto, video };
  if (!locked) fs.mkdirSync(videoPath(dir, NARRACAO), { recursive: true });
  const isNarrated = locked ? hadAudioIn(dir) : narratedWithItsTextIn(dir);
  const listed = trechos.map((trecho) => {
    const { id, arquivo, texto } = trecho;
    const narrado = isNarrated(trecho);
    return {
      id, arquivo, caracteres: [...texto].length, narrado, ...(narrado ? {} : { texto }),
    };
  });
  const pending = pendingStretches(dir, { locked, reaberta, trechos }, isNarrated);
  if (pending) writePendingPlan(dir, pending);
  const { pronta, problemas, faltam } = checkPronunciation(dir, pending ?? []);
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
    pronuncia: {
      arquivo: NARRACAO_PRONUNCIA, pronta, faltam, problemas,
    },
    montada: assembled,
    alinhada: assembled && alignmentOf(dir, trechos).alignment !== undefined,
    travada: locked ? lockShown(dir, locked) : null,
    reaberta: reaberta ? { abertaEm: reaberta.abertaEm, ...whoReopened(reaberta), trechos: reopenedStretches(dir, reaberta, trechos) } : null,
  };
}

function writeAssembly(dir, { samples, sampleRate, mapa, duracaoSeg }) {
  writeAtomically(videoPath(dir, NARRACAO_AUDIO), encodeWav(samples, sampleRate), 'the narration');
  fs.writeFileSync(videoPath(dir, NARRACAO_MAPA), `${JSON.stringify({
    schemaVersion: 1, sampleRate, duracaoSeg, audioSha256: sha256Of(videoPath(dir, NARRACAO_AUDIO)), trechos: mapa,
  }, null, 2)}\n`);
}

export function montarNarracao(folder, projetoNome, videoNome) {
  const {
    refusal, projeto, video, dir, trechos, reaberta,
  } = narracaoStage(folder, projetoNome, videoNome, { changes: true });
  if (refusal) return { assembled: false, ...refusal };
  const refuse = (reason, extra = {}) => ({
    assembled: false, reason, projeto, video, ...extra,
  });
  const isNarrated = reaberta ? hasAudioIn(dir) : narratedWithItsTextIn(dir);
  const ausentes = trechos.filter((trecho) => !isNarrated(trecho)).map(({ id }) => id);
  if (ausentes.length > 0) return refuse('missing-trechos', { ausentes });
  if (reaberta) return montarReaberta(dir, reaberta, { projeto, video, refuse });
  const {
    reason, details, clips, sampleRate,
  } = readClips(dir, trechos);
  if (reason) return refuse(reason, details);

  const pauses = pausesOf(trechos, clips, sampleRate);
  const joined = joinedWithPauses(clips, pauses);
  const mapa = stretchMap(dir, trechos, clips, sampleRate, pauses);
  const duracaoSeg = secondsOf(joined.length, sampleRate);
  try {
    writeAssembly(dir, {
      samples: joined, sampleRate, mapa, duracaoSeg,
    });
  } catch (error) {
    return refuse('unwritable', { message: error.message });
  }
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

// A reopened Narração is assembled on the locked one: only the reopened stretches change.
function montarReaberta(dir, reaberta, { projeto, video, refuse }) {
  const fitted = fittedNarration(dir, reaberta);
  if (fitted.reason) return refuse(fitted.reason, fitted.details);
  try {
    writeAssembly(dir, fitted);
  } catch (error) {
    return refuse('unwritable', { message: error.message });
  }
  return {
    assembled: true,
    projeto,
    video,
    arquivo: NARRACAO_AUDIO,
    mapa: NARRACAO_MAPA,
    duracaoSeg: fitted.duracaoSeg,
    trechos: fitted.mapa.map(({ id, inicio, fim }) => ({ id, inicio, fim })),
    corrigidos: reaberta.trechos,
  };
}

function lockRecord(alignment, duracaoSeg, rest) {
  return `${JSON.stringify({
    schemaVersion: 1,
    aprovadoEm: rest.aprovadoEm,
    arquivo: NARRACAO_AUDIO,
    sha256: alignment.audioSha256,
    duracaoSeg,
    palavras: alignment.palavras.length,
    palavrasEstimadas: alignment.palavrasEstimadas,
    instrumento: alignment.instrumento,
    alinhamento: NARRACAO_ALINHAMENTO,
    voz: rest.voz,
    ...(rest.correcoes ? { correcoes: rest.correcoes } : {}),
  }, null, 2)}\n`;
}

// Her approval of the stretches narrated again locks the Narração anew, in the same Status: the
// Gate is counted, and the lock keeps the history of what was reopened and why.
function relock(folder, names, { dir, locked, reaberta, alignment }) {
  const counted = registrarVideo(folder, names.projetoNome, names.videoNome, JSON.stringify({ somar: { gates: 1 } }));
  if (!counted.recorded) return { approved: false, ...counted };
  const aprovadoEm = nowOf().toISOString();
  const { duracaoSeg } = readJson(videoPath(dir, NARRACAO_MAPA));
  const correcoes = [...(Array.isArray(locked.correcoes) ? locked.correcoes : []), {
    trechos: reaberta.trechos, ...whoReopened(reaberta), abertaEm: reaberta.abertaEm, aprovadoEm, sha256Anterior: locked.sha256,
  }];
  fs.writeFileSync(videoPath(dir, PALAVRAS), `${JSON.stringify(openedOnFirstWord(alignment.palavras), null, 1)}\n`);
  fs.writeFileSync(videoPath(dir, NARRACAO_REGISTRO), lockRecord(alignment, duracaoSeg, { aprovadoEm, voz: locked.voz ?? null, correcoes }));
  closeReopening(dir);
  return {
    approved: true,
    projeto: counted.projeto,
    video: counted.video,
    status: counted.status,
    gates: counted.gates,
    aprovadoEm,
    duracaoSeg,
    palavras: alignment.palavras.length,
    palavrasEstimadas: alignment.palavrasEstimadas,
    arquivo: NARRACAO_AUDIO,
    palavrasArquivo: PALAVRAS,
    corrigidos: reaberta.trechos,
  };
}

export function aprovarNarracao(folder, projetoNome, videoNome) {
  const {
    refusal, projeto, video, dir, trechos, locked, reaberta,
  } = narracaoStage(folder, projetoNome, videoNome, { changes: true, assembled: true });
  if (refusal) return { approved: false, ...refusal };
  const { alignment, reason } = alignmentOf(dir, trechos);
  if (reason) return { approved: false, reason, projeto, video };
  if (!alignment.pronto) return { approved: false, reason: 'not-ready', projeto, video, problemas: alignment.problemas };
  if (reaberta) {
    return relock(folder, { projetoNome, videoNome }, {
      dir, locked, reaberta, alignment,
    });
  }

  const moved = registrarVideo(folder, projetoNome, videoNome, JSON.stringify({ status: 'Planejamento', gate: null, somar: { gates: 1 } }));
  if (!moved.recorded) return { approved: false, ...moved };
  const aprovadoEm = nowOf().toISOString();
  const { duracaoSeg } = readJson(videoPath(dir, NARRACAO_MAPA));
  fs.mkdirSync(path.dirname(videoPath(dir, PALAVRAS)), { recursive: true });
  fs.writeFileSync(videoPath(dir, PALAVRAS), `${JSON.stringify(openedOnFirstWord(alignment.palavras), null, 1)}\n`);
  fs.writeFileSync(videoPath(dir, NARRACAO_REGISTRO), lockRecord(alignment, duracaoSeg, { aprovadoEm, voz: kitOfVideo(dir)?.canal?.voz ?? null }));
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
