import { hypothesisOf } from './hipotese.mjs';
import { semRecurso, tem } from './perspectiva.mjs';
import { TEST_SOURCE_RULE } from './registro.mjs';
import { isLine, isObject, parseJson } from './valores.mjs';
import {
  findVideo, readVideoRecord, updateVideoRecord,
} from './video.mjs';

const INPUTS = ['de', 'remover'];

export const TRIED = 'tentado';
export const NOT_TRIED = 'nao-tentado';

export function triedProposalOf(record) {
  return isLine(record.testaTesteTexto) && isLine(record.testaTesteDe) ? { de: record.testaTesteDe, texto: record.testaTesteTexto } : null;
}

const isTryingProposal = (entry, source, text) => entry.video !== source.video && entry.testaTeste?.de === source.video && entry.testaTeste.texto === text;

function proposedTestOf(entry, entries) {
  const text = entry.hipotese?.teste?.texto;
  if (!text) return null;
  const triedBy = entries.filter((other) => isTryingProposal(other, entry, text)).map((other) => other.video);
  return { texto: text, situacao: triedBy.length > 0 ? TRIED : NOT_TRIED, tentadoPor: triedBy };
}

export const hypothesesWithTestsOf = (entries) => entries.map((entry) => (entry.hipotese ? { ...entry.hipotese, teste: proposedTestOf(entry, entries) } : null));

function inputProblem(input) {
  if (!isObject(input)) return `must be a JSON object with ${INPUTS.join(' and ')}`;
  const other = Object.keys(input).find((key) => !INPUTS.includes(key));
  if (other) return `${other} cannot be recorded here (${INPUTS.join(', ')})`;
  if (!isLine(input.de)) return `de ${TEST_SOURCE_RULE}`;
  return 'remover' in input && input.remover !== true ? 'remover must be true' : null;
}

function sourceTestOf(folder, projetoNome, source, video) {
  if (source === video) return { refusal: { reason: 'own-test' } };
  const found = findVideo(folder, projetoNome, source);
  if (found.refusal) return { refusal: { reason: 'unknown-source', message: `${source} is not a Vídeo of this Projeto` } };
  const { record, refusal } = readVideoRecord(found);
  if (refusal) return { refusal };
  const text = hypothesisOf(record)?.teste?.texto ?? null;
  if (text === null) return { refusal: { reason: 'no-proposed-test', message: `${found.video} has no test to try: the test is kept with a hypothesis she confirmed or corrected` } };
  return { text, from: found.video };
}

function takeAttemptBack({ dir, projeto, video, record }, source) {
  if (triedProposalOf(record)?.de !== source) return { recorded: false, reason: 'not-trying', projeto, video };
  const { data, message } = updateVideoRecord(dir, (current) => {
    current.testaTesteTexto = null;
    current.testaTesteDe = null;
  });
  return data ? { recorded: true, projeto, video, testaTeste: null } : { recorded: false, reason: 'invalid-document', projeto, video, message };
}

function recordAttempt(folder, projetoNome, { dir, projeto, video }, source) {
  const { text, from, refusal } = sourceTestOf(folder, projetoNome, source, video);
  if (refusal) return { recorded: false, projeto, video, ...refusal };
  const { data, message } = updateVideoRecord(dir, (current) => {
    current.testaTesteTexto = text;
    current.testaTesteDe = from;
  });
  if (!data) return { recorded: false, reason: 'invalid-document', projeto, video, message };
  return { recorded: true, projeto, video, testaTeste: triedProposalOf(data) };
}

export function registrarTentativa(folder, projetoNome, videoNome, inputText) {
  const { value: input, problem: notJson } = parseJson(inputText);
  if (notJson) return { recorded: false, reason: 'invalid-input', message: notJson };
  const problem = inputProblem(input);
  if (problem) return { recorded: false, reason: 'invalid-input', message: problem };
  const found = findVideo(folder, projetoNome, videoNome);
  if (found.refusal) return { recorded: false, ...found.refusal };
  if (!tem(found.tipo, 'canal')) return { recorded: false, reason: semRecurso(found.tipo, 'canal'), projeto: found.projeto, video: found.video };
  const { record, refusal: unreadable } = readVideoRecord(found);
  if (unreadable) return { recorded: false, ...unreadable };
  return input.remover === true ? takeAttemptBack({ ...found, record }, input.de) : recordAttempt(folder, projetoNome, found, input.de);
}
