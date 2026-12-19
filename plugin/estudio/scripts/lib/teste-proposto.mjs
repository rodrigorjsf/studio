import { hypothesisOf } from './hipotese.mjs';
import { isLine, isObject, parseJson } from './valores.mjs';
import {
  findVideo, readVideoRecord, updateVideoRecord,
} from './video.mjs';

const INPUTS = ['de', 'remover'];

export const TRIED = 'tentado';
export const NOT_TRIED = 'nao-tentado';

export function triedProposalOf(record) {
  return isLine(record.testaTeste) && isLine(record.testaTesteDe) ? { de: record.testaTesteDe, texto: record.testaTeste } : null;
}

const isTryingProposal = (entry, source, text) => entry.video !== source.video && entry.testaTeste?.de === source.video && entry.testaTeste.texto === text;

function proposedTestOf(entry, entries) {
  const text = entry.hipotese?.teste?.texto;
  if (!text) return null;
  const triedBy = entries.filter((other) => isTryingProposal(other, entry, text)).map((other) => other.video);
  return { texto: text, situacao: triedBy.length > 0 ? TRIED : NOT_TRIED, tentadoPor: triedBy };
}

export const proposedTestsOf = (entries) => entries.map((entry) => (entry.hipotese ? { ...entry.hipotese, teste: proposedTestOf(entry, entries) } : null));

function inputProblem(input) {
  if (!isObject(input)) return `must be a JSON object with ${INPUTS.join(' and ')}`;
  const other = Object.keys(input).find((key) => !INPUTS.includes(key));
  if (other) return `${other} cannot be recorded here (${INPUTS.join(', ')})`;
  if (!isLine(input.de)) return 'de must be the name of the Vídeo whose test this Vídeo tries, in one line';
  return 'remover' in input && input.remover !== true ? 'remover must be true' : null;
}

function sourceProblem(folder, projetoNome, input, video) {
  if (input.de === video) return { reason: 'own-test' };
  const source = findVideo(folder, projetoNome, input.de);
  if (source.refusal) return { reason: 'unknown-source', message: `${input.de} is not a Vídeo of this Projeto` };
  const { record, refusal } = readVideoRecord(source);
  if (refusal) return refusal;
  const test = hypothesisOf(record)?.teste?.texto ?? null;
  return test === null ? { reason: 'no-proposed-test', message: `${source.video} has no test to try: the test is kept with a hypothesis she confirmed or corrected` } : { test, from: source.video };
}

export function registrarTentativa(folder, projetoNome, videoNome, inputText) {
  const { value: input, problem: notJson } = parseJson(inputText);
  if (notJson) return { recorded: false, reason: 'invalid-input', message: notJson };
  const problem = inputProblem(input);
  if (problem) return { recorded: false, reason: 'invalid-input', message: problem };
  const found = findVideo(folder, projetoNome, videoNome);
  if (found.refusal) return { recorded: false, ...found.refusal };
  const { projeto, video, dir } = found;
  if (found.tipo !== 'narrado') return { recorded: false, reason: 'not-narrado', projeto, video };
  const { record, refusal: unreadable } = readVideoRecord(found);
  if (unreadable) return { recorded: false, ...unreadable };

  if (input.remover === true) {
    if (triedProposalOf(record)?.de !== input.de) return { recorded: false, reason: 'not-trying', projeto, video };
    const { data, message } = updateVideoRecord(dir, (current) => {
      current.testaTeste = null;
      current.testaTesteDe = null;
    });
    return data ? { recorded: true, projeto, video, testaTeste: null } : { recorded: false, reason: 'invalid-document', projeto, video, message };
  }
  const source = sourceProblem(folder, projetoNome, input, video);
  if (source.reason) return { recorded: false, projeto, video, ...source };
  const { data, message } = updateVideoRecord(dir, (current) => {
    current.testaTeste = source.test;
    current.testaTesteDe = source.from;
  });
  if (!data) return { recorded: false, reason: 'invalid-document', projeto, video, message };
  return { recorded: true, projeto, video, testaTeste: triedProposalOf(data) };
}
