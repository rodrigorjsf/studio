import { apostaProblem, tidyAposta } from './aposta.mjs';
import { nfc } from './estado.mjs';
import {
  EVIDENCE_FIELDS, evidenceInput, isEvidenceKey, readsVidiq, validationOf,
} from './evidencia.mjs';
import { historico } from './publicado.mjs';
import { isNichoClass, NICHO_RULE } from './registro.mjs';
import {
  isHttpUrl, isLine, normalizedWords, parseJson, parseJsonObject,
} from './valores.mjs';
import { clearedQueries } from './vidiq.mjs';
import { findVideo, readVideoRecord, registrarVideo } from './video.mjs';

const SMALL_WORDS = new Set([
  'a', 'o', 'as', 'os', 'um', 'uma', 'de', 'do', 'da', 'dos', 'das', 'e', 'em', 'no', 'na', 'nos', 'nas', 'ao', 'aos', 'por', 'para', 'com', 'que',
  'the', 'of', 'and', 'in', 'on', 'an',
]);

const CHOICE_FIELDS = ['tema', 'foco', 'fontes', 'nicho', 'nichoMotivo', 'aposta', 'mesmoAssim', 'nichoConfirmado'];
const MIN_SOURCES = 2;
const ADDRESS = /https?:\/\/\S+/;

const contentWords = (text) => new Set(normalizedWords(text).filter((word) => !SMALL_WORDS.has(word)));
const includesAll = (words, wanted) => wanted.size > 0 && [...wanted].every((word) => words.has(word));

function coveringVideos(tema, videos) {
  const wanted = contentWords(tema);
  return videos
    .filter((entry) => entry.tema !== null)
    .filter((entry) => {
      const covered = contentWords(entry.tema);
      return includesAll(covered, wanted) || includesAll(wanted, covered);
    })
    .map(({ video, status, tema: coveredTema, foco }) => ({ video, status, tema: coveredTema, foco }));
}

export function conferirTemas(folder, projetoNome, temasText) {
  const { value: temas, problem: notJson } = parseJson(temasText);
  if (notJson) return { checked: false, reason: 'invalid-input', message: notJson };
  if (!Array.isArray(temas) || temas.length === 0 || !temas.every(isLine)) {
    return { checked: false, reason: 'invalid-input', message: 'must be a JSON list of topics, each one line of text' };
  }
  const { read, ...history } = historico(folder, projetoNome);
  if (!read) return { checked: false, ...history };
  return {
    checked: true,
    projeto: history.projeto,
    temas: temas.map((tema) => {
      const em = coveringVideos(tema, history.videos);
      return { tema, repetido: em.length > 0, em };
    }),
  };
}

function choiceProblem(input) {
  const other = Object.keys(input).find((key) => !CHOICE_FIELDS.includes(key) && !isEvidenceKey(key));
  if (other) return `${other} cannot be recorded here (${[...CHOICE_FIELDS, ...EVIDENCE_FIELDS].join(', ')})`;
  if (!isLine(input.tema)) return 'tema must be one line of text, the topic she chose';
  if (!isLine(input.foco)) return 'foco must be one line of text, the angle of the topic';
  if (!Array.isArray(input.fontes) || !input.fontes.every(isLine)) return 'fontes must be a list of one-line sources';
  if (!isNichoClass(input.nicho)) return `nicho ${NICHO_RULE}: your judgment of the topic against the channel's niche`;
  if (!isLine(input.nichoMotivo)) return 'nichoMotivo must be one line of text, the reason for the niche class';
  const apostaIssue = apostaProblem(input.aposta);
  if (apostaIssue) return apostaIssue;
  if ('mesmoAssim' in input && typeof input.mesmoAssim !== 'boolean') return 'mesmoAssim must be true or false';
  if ('nichoConfirmado' in input && typeof input.nichoConfirmado !== 'boolean') return 'nichoConfirmado must be true or false';
  return evidenceInput(input).problem ?? null;
}

function sourceAddresses(fontes) {
  const addresses = fontes
    .map((line) => ADDRESS.exec(line)?.[0].replace(/[.,;:)\]]+$/, ''))
    .filter(isHttpUrl)
    .map((address) => new URL(address).href.replace(/\/$/, ''));
  return new Set(addresses);
}

export function escolherTema(folder, projetoNome, videoNome, choiceText) {
  const { value: input, problem: notObject } = parseJsonObject(choiceText, 'tema, foco and fontes');
  if (notObject) return { chosen: false, reason: 'invalid-input', message: notObject };
  const problem = choiceProblem(input);
  if (problem) return { chosen: false, reason: 'invalid-input', message: problem };
  if (sourceAddresses(input.fontes).size < MIN_SOURCES) {
    return { chosen: false, reason: 'not-documented', message: `a topic needs at least ${MIN_SOURCES} different sources, each a line with its web address` };
  }
  const found = findVideo(folder, projetoNome, videoNome);
  if (found.refusal) return { chosen: false, ...found.refusal };
  const { projeto, video } = found;
  const { record, refusal } = readVideoRecord(found);
  if (refusal) return { chosen: false, ...refusal };
  const status = typeof record.status === 'string' ? nfc(record.status) : null;
  if (status !== 'Ideia') return { chosen: false, reason: 'not-ideia', projeto, video, status };

  const { read, ...history } = historico(folder, projetoNome);
  if (!read) return { chosen: false, ...history };
  const repetidos = coveringVideos(input.tema, history.videos.filter((entry) => entry.video !== video));
  if (repetidos.length > 0 && input.mesmoAssim !== true) return { chosen: false, reason: 'topic-covered', projeto, video, repetidos };
  if (input.nicho === 'fora' && input.nichoConfirmado !== true) {
    return {
      chosen: false,
      reason: 'outside-niche',
      projeto,
      video,
      nichoMotivo: input.nichoMotivo,
      message: 'the topic is outside the niche of the channel and only she can choose it: ask her, and only when she says yes, run escolher-tema with nichoConfirmado true',
    };
  }

  const {
    tema, foco, fontes, nicho, nichoMotivo,
  } = input;
  const { evidence, recordFields, originFields } = evidenceInput(input);
  if (readsVidiq(evidence.origem) && !(clearedQueries(record) >= 1)) {
    return {
      chosen: false,
      reason: 'no-vidiq-query',
      projeto,
      video,
      message: 'the evidence says vidIQ gave it, but no vidIQ query is counted on this Vídeo: clear each query with liberar-consulta-vidiq before it is made',
    };
  }
  const aposta = tidyAposta(input.aposta);
  const moved = registrarVideo(folder, projetoNome, videoNome, JSON.stringify({
    status: 'Pesquisa', gate: null, tema, foco, fontes, nicho, nichoMotivo, ...recordFields, somar: { gates: 1 },
  }), { ...aposta, ...originFields });
  if (!moved.recorded) {
    const { recorded, ...failure } = moved;
    return { chosen: false, ...failure };
  }
  return {
    chosen: true, projeto, video, status: moved.status, tema, foco, fontes, nicho, nichoMotivo, aposta, ...evidence, ...validationOf(evidence), gates: moved.gates,
  };
}
