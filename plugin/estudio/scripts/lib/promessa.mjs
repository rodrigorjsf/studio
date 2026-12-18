import fs from 'node:fs';
import path from 'node:path';
import {
  apostaOf, apostaProblem, readEarlierApostas, tidyAposta,
} from './aposta.mjs';
import { nfc } from './estado.mjs';
import { PROMESSAS_ANTERIORES } from './layout.mjs';
import { isLine, nowOf, parseJsonObject } from './valores.mjs';
import { findVideo, readVideoRecord, updateVideoRecord } from './video.mjs';

const INPUTS = ['aposta', 'motivo'];
const REPLACEABLE_STATUSES = new Set(['Pesquisa', 'Roteiro']);

function inputProblem(input) {
  const other = Object.keys(input).find((key) => !INPUTS.includes(key));
  if (other) return `${other} is not an input of trocar-promessa (${INPUTS.join(', ')})`;
  const apostaIssue = apostaProblem(input.aposta);
  if (apostaIssue) return apostaIssue;
  if (!isLine(input.motivo)) return 'motivo must be one line of text, why the earlier promise fell';
  return null;
}

export function trocarPromessa(folder, projetoNome, videoNome, inputText) {
  const { value: input, problem: notObject } = parseJsonObject(inputText, 'aposta and motivo');
  if (notObject) return { replaced: false, reason: 'invalid-input', message: notObject };
  const problem = inputProblem(input);
  if (problem) return { replaced: false, reason: 'invalid-input', message: problem };
  const found = findVideo(folder, projetoNome, videoNome);
  if (found.refusal) return { replaced: false, ...found.refusal };
  const {
    projeto, video, dir, tipo,
  } = found;
  const refuse = (reason, extra = {}) => ({
    replaced: false, reason, projeto, video, ...extra,
  });
  if (tipo !== 'narrado') return refuse('not-narrado');
  const { record, refusal } = readVideoRecord(found);
  if (refusal) return { replaced: false, ...refusal };
  const status = typeof record.status === 'string' ? nfc(record.status) : null;
  if (!REPLACEABLE_STATUSES.has(status)) return refuse('not-pesquisa-roteiro', { status });
  const earlier = apostaOf(record);
  if (earlier === null) return refuse('no-aposta');
  const { anteriores, problem: damaged } = readEarlierApostas(dir);
  if (damaged) return refuse('invalid-record', { message: damaged });

  const anterior = { ...earlier, motivo: input.motivo.trim(), trocadaEm: nowOf().toISOString() };
  const aposta = tidyAposta(input.aposta);
  const { data, message } = updateVideoRecord(dir, (current) => {
    Object.assign(current, aposta);
    delete current.promessaConfirmadaEm;
  });
  if (!data) return refuse('invalid-document', { message });
  fs.writeFileSync(path.join(dir, PROMESSAS_ANTERIORES), `${JSON.stringify({ promessas: [...anteriores, anterior] }, null, 2)}\n`);
  return {
    replaced: true, projeto, video, status, aposta, anterior, anteriores: anteriores.length + 1,
  };
}
