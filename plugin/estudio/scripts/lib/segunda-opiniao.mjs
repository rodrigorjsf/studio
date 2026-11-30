import fs from 'node:fs';
import path from 'node:path';
import { readInput, videoWithKit } from './creditos.mjs';
import { wholeCount } from './estado.mjs';
import { PACOTE } from './layout.mjs';
import { sha256Of } from './licencas.mjs';
import { locateRender, pacoteFolderOf } from './pacote.mjs';
import { updateVideoRecord } from './video.mjs';
import { isObject, readJson } from './valores.mjs';
import { SECOND_OPINION, findingsText, withSecondOpinion } from '../../mcp/pacote.mjs';

const JUDGE = 'claude-critico';
const FALLBACK_REASONS = ['no-key', 'unavailable'];
const VERDICTS = ['aprovado', 'reprovado'];
const FIELDS = ['juiz', 'motivo', 'veredito', 'resumo', 'motivos', 'custo'];

const isText = (value) => typeof value === 'string' && value.trim() !== '';

function opinionOf(input) {
  if (input.juiz !== JUDGE) return { problem: `juiz must be ${JUDGE}: Gemini's verdict enters the Pacote through its own tool, review_video` };
  if (!FALLBACK_REASONS.includes(input.motivo)) return { problem: `motivo must be one of: ${FALLBACK_REASONS.join(', ')}` };
  if (!VERDICTS.includes(input.veredito)) return { problem: 'veredito must be aprovado or reprovado' };
  if (!isText(input.resumo)) return { problem: 'resumo must say in a sentence what the Crítico judged and found' };
  if (!Array.isArray(input.motivos) || !input.motivos.every(isText)) return { problem: 'motivos must be a list of text' };
  if (input.veredito === 'reprovado' && input.motivos.length === 0) return { problem: 'a rejection needs its reasons (motivos)' };
  if (!isObject(input.custo) || !wholeCount(input.custo.tokens) || !wholeCount(input.custo.segundos)) {
    return { problem: 'custo must be {tokens, segundos}, whole numbers, 0 or more' };
  }
  const findings = input.motivos.map((motivo) => ({ message: motivo.trim() }));
  const status = input.veredito === 'aprovado' ? 'passed' : 'failed';
  return {
    entry: {
      check: SECOND_OPINION,
      status,
      judge: JUDGE,
      fallbackFrom: 'gemini',
      fallbackReason: input.motivo,
      message: status === 'passed' ? input.resumo.trim() : findingsText(input.resumo.trim(), findings),
      findings,
      cost: { tokens: input.custo.tokens, segundos: input.custo.segundos },
    },
  };
}

export function segundaOpiniao(folder, projetoNome, videoNome, renderPath, inputText) {
  const { input, problem } = readInput(inputText, FIELDS, FIELDS);
  const { entry, problem: invalid } = problem ? { problem } : opinionOf(input);
  if (invalid) return { recorded: false, reason: 'invalid-input', message: invalid };
  const found = videoWithKit(folder, projetoNome, videoNome);
  if (found.refusal) return { recorded: false, ...found.refusal };
  const { projeto, video, dir, kit } = found;
  const refuse = (reason, extra = {}) => ({ recorded: false, reason, projeto, video, ...extra });
  if (kit?.canal?.segundaOpiniaoGemini !== true) return refuse('not-enabled');
  const located = locateRender(dir, renderPath);
  if (located.reason) return refuse(located.reason, { render: located.file });

  const pacoteRelative = path.posix.join(pacoteFolderOf(located.relative), PACOTE);
  const pacoteFile = path.join(dir, ...pacoteRelative.split('/'));
  if (!fs.existsSync(pacoteFile)) return refuse('no-prova', { render: located.relative });
  const pacote = readJson(pacoteFile);
  if (!Array.isArray(pacote?.checks) || typeof pacote.sha256 !== 'string') return refuse('invalid-pacote', { pacote: pacoteRelative });
  if (pacote.sha256 !== sha256Of(located.file)) return refuse('prova-stale', { render: located.relative });
  if (pacote.checks.some((own) => own.check === SECOND_OPINION && own.judge === 'gemini')) return refuse('gemini-already-judged', { render: located.relative });

  const { data, message } = updateVideoRecord(dir, (current) => {
    current.tokensInternos = (current.tokensInternos ?? 0) + entry.cost.tokens;
    current.segundosInternos = (current.segundosInternos ?? 0) + entry.cost.segundos;
  });
  if (!data) return refuse('invalid-document', { message });
  const next = withSecondOpinion(pacote, entry);
  fs.writeFileSync(pacoteFile, `${JSON.stringify(next, null, 2)}\n`);
  return {
    recorded: true,
    projeto,
    video,
    render: located.relative,
    juiz: JUDGE,
    status: entry.status,
    veredito: next.veredito,
    pacote: pacoteRelative,
    tokensInternos: data.tokensInternos,
    segundosInternos: data.segundosInternos,
  };
}
