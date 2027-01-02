import fs from 'node:fs';
import path from 'node:path';
import {
  approvedInMonth, readInput, stopLimit, videoRecordsIn, videoWithKit,
} from './creditos.mjs';
import { curtoJudgement } from './espectador.mjs';
import { nfc, subfolders } from './estado.mjs';
import {
  CUSTO_REGISTRO, GENERATED_FILE, GERADOS, KIT, PLANO, PROJETOS, VIDEOS,
} from './layout.mjs';
import { wasCleaned } from './limpeza-registro.mjs';
import { isFinished } from './perspectiva.mjs';
import { priceTableState } from './precos.mjs';
import { refusedWith } from './turnos.mjs';
import {
  isNonNegativeNumber, isObject, nowOf, readJson,
} from './valores.mjs';
import { findProjetoVideos, updateVideoRecord } from './video.mjs';

export const COST_PARTS = ['voz', 'imagens', 'clipes', 'revisao'];

const LEDGER_VERSION = 1;
const MICRODOLLARS = 1e6;
const USD_TOLERANCE = 1e-9;
const CATEGORIES = ['voz', 'imagem', 'clipe', 'revisao'];
const GENERATED_CATEGORIES = new Set(['imagem', 'clipe']);
const SPEND_FIELDS = ['categoria', 'servico', 'usd', 'arquivo', 'descricao'];
const SPEND_REQUIRED = ['categoria', 'servico', 'usd'];
// A clearance whose paid call was refused is voided (`anular-custo`); these categories leave a
// file when the call succeeds, so their file on disk means the call was made and charged.
const OUTPUT_CATEGORIES = new Set(['imagem', 'clipe', 'voz']);
const VOID_FIELDS = ['arquivo', 'motivo'];

const roundUsd = (amount) => Math.round(amount * MICRODOLLARS) / MICRODOLLARS;
const amountOr0 = (value) => (isNonNegativeNumber(value) ? value : 0);
const monthOf = (now) => now.toISOString().slice(0, 7);
const sum = (amounts) => roundUsd(amounts.reduce((total, amount) => total + amount, 0));

const viewerRefusal = (viewer, refuse) => (viewer.refusal ? refusedWith(refuse, viewer.refusal) : null);

export function estimateProblem(estimate) {
  const exact = isObject(estimate) && Object.keys(estimate).length === COST_PARTS.length && COST_PARTS.every((part) => isNonNegativeNumber(estimate[part]));
  return exact ? null : `custoEstimado must be the dollars this Vídeo expects to spend, {${COST_PARTS.join(', ')}}, each 0 or more`;
}

export const estimateTotal = (estimate) => sum(COST_PARTS.map((part) => estimate[part]));

export const ceilingsOf = (kit) => {
  const ceiling = (value) => (isNonNegativeNumber(value) ? value : null);
  return { porVideo: ceiling(kit?.canal?.custo?.porVideo), porMes: ceiling(kit?.canal?.custo?.porMes) };
};

function readLedger(dir) {
  const file = path.join(dir, CUSTO_REGISTRO);
  if (!fs.existsSync(file)) return { ledger: { schemaVersion: LEDGER_VERSION, aprovacoes: [], gastos: [] } };
  const ledger = readJson(file);
  if (!isObject(ledger) || !Array.isArray(ledger.aprovacoes) || !Array.isArray(ledger.gastos)) {
    return { problem: `${CUSTO_REGISTRO} is not a cost ledger, and the studio leaves it as it is` };
  }
  return { ledger };
}

const writeLedger = (dir, ledger) => fs.writeFileSync(path.join(dir, CUSTO_REGISTRO), `${JSON.stringify(ledger, null, 2)}\n`);

// A voided entry stays in the ledger, with when and why, and counts for nothing.
const standing = (ledger) => ledger.gastos.filter((entry) => isObject(entry) && !entry.anuladoEm);

const spentIn = (ledger, month, category) => sum(standing(ledger)
  .filter((entry) => typeof entry.registradoEm === 'string' && entry.registradoEm.startsWith(month) && (category === undefined || entry.categoria === category))
  .map((entry) => amountOr0(entry.usd)));

const spentOn = (ledger, category) => sum(standing(ledger).filter((entry) => entry.categoria === category).map((entry) => amountOr0(entry.usd)));

const videoCostRecords = (videosDir) => videoRecordsIn(videosDir)
  .map(({ name, record }) => ({ name, record, ledger: readLedger(path.join(videosDir, name)).ledger ?? { gastos: [] } }));

// Every payment that stands in the whole Estúdio, whatever its Projeto (a provider's limits are the
// account's), and the Vídeos whose ledger cannot be read, so a count can say what it lacks.
export function standingSpends(estudio) {
  const ledgers = subfolders(path.join(estudio, PROJETOS)).flatMap((projeto) => {
    const videosDir = path.join(estudio, PROJETOS, projeto, VIDEOS);
    return subfolders(videosDir).map((video) => ({ name: `${nfc(projeto)}/${nfc(video)}`, ...readLedger(path.join(videosDir, video)) }));
  });
  return {
    spends: ledgers.flatMap(({ ledger }) => (ledger ? standing(ledger) : [])),
    unread: ledgers.filter(({ ledger }) => !ledger).map(({ name }) => name),
  };
}

// The monthly spend cap she told the studio she set on her Google project, or null.
export const googleCapOf = (kit) => {
  const cap = kit?.canal?.custo?.tetoDoGoogle;
  return isNonNegativeNumber(cap) ? cap : null;
};

// What is left of the approved estimate and its margin. The Kit's ceilings, which can stop the Vídeo
// earlier, are not looked at. Null while no cost is approved.
export const leftToSpend = (record) => (costApproved(record)
  ? roundUsd(Math.max(0, stopLimit(record.custoEstimado, roundUsd) - amountOr0(record.custoGasto)))
  : null);

const otherVideos = (dir) => videoCostRecords(path.dirname(dir)).filter(({ name }) => name !== path.basename(dir));

const committedByOthers = (dir, month) => sum(otherVideos(dir)
  .map(({ record, ledger }) => Math.max(approvedInMonth(record, 'custoAprovadoEm', month) ? amountOr0(record.custoEstimado) : 0, spentIn(ledger, month))));

const spentByOthers = (dir, month) => sum(otherVideos(dir).map(({ ledger }) => spentIn(ledger, month)));

export function aprovarCusto(folder, projetoNome, videoNome, inputText = '{}') {
  const { input, problem } = readInput(inputText, ['custoEstimado'], []);
  const invalid = problem ?? ('custoEstimado' in input ? estimateProblem(input.custoEstimado) : null);
  if (invalid) return { approved: false, reason: 'invalid-input', message: invalid };
  const found = videoWithKit(folder, projetoNome, videoNome);
  if (found.refusal) return { approved: false, ...found.refusal };
  const { projeto, video, dir, record, kit, status } = found;
  const refuse = (reason, extra = {}) => ({ approved: false, reason, projeto, video, ...extra });

  if (isFinished(status)) return refuse('finished', { status });
  const plano = readJson(path.join(dir, PLANO));
  if (!plano?.aprovadoEm) return refuse('plano-not-approved');
  const estimate = input.custoEstimado ?? plano.custoEstimado;
  if (estimateProblem(estimate)) return refuse('no-estimate');
  const paysForImages = estimate.imagens + estimate.clipes > 0;
  if (paysForImages && record.nivel !== 2) return refuse('not-nivel-2');
  const viewer = paysForImages ? curtoJudgement(dir, record) : { judged: false };
  const held = viewerRefusal(viewer, refuse);
  if (held) return held;
  const total = estimateTotal(estimate);
  const porCategoria = Object.fromEntries(COST_PARTS.map((part) => [part, estimate[part]]));
  const spent = amountOr0(record.custoGasto);
  if (total < spent) return refuse('below-spent', { custoEstimado: total, custoGasto: spent });
  const { ledger, problem: unreadable } = readLedger(dir);
  if (unreadable) return refuse('invalid-ledger', { message: unreadable });

  const now = nowOf();
  const orcamento = ceilingsOf(kit);
  const aprovadosNoMes = committedByOthers(dir, monthOf(now));
  if ((orcamento.porVideo !== null && total > orcamento.porVideo + USD_TOLERANCE)
    || (orcamento.porMes !== null && aprovadosNoMes + total > orcamento.porMes + USD_TOLERANCE)) {
    return refuse('over-budget', { custoEstimado: total, orcamento, aprovadosNoMes });
  }

  const { data, message } = updateVideoRecord(dir, (current) => {
    current.custoEstimado = total;
    current.custoGasto = spent;
    current.custoAprovadoEm = now.toISOString();
    if (current.custoParadoEm) {
      delete current.custoParadoEm;
      if (!current.creditosParadosEm && !current.higgseditParadoEm) current.gate = null;
    }
    current.gates = (current.gates ?? 0) + 1;
  });
  if (!data) return refuse('invalid-document', { message });
  ledger.aprovacoes.push({ aprovadoEm: data.custoAprovadoEm, custoEstimado: total, porCategoria });
  writeLedger(dir, ledger);
  return {
    approved: true,
    projeto,
    video,
    custoEstimado: total,
    porCategoria,
    limite: stopLimit(total, roundUsd),
    custoGasto: spent,
    orcamento,
    gates: data.gates,
    aprovadoEm: data.custoAprovadoEm,
    precos: priceTableState(now),
    ...(viewer.judged && { pontoEmAberto: viewer.pontoEmAberto }),
  };
}

function spendProblem(input) {
  if (!CATEGORIES.includes(input.categoria)) return `categoria must be one of: ${CATEGORIES.join(', ')}`;
  if (typeof input.servico !== 'string' || input.servico.trim() === '') return 'servico must name the provider or model that was paid';
  if (!isNonNegativeNumber(input.usd)) return 'usd must be the cost in dollars, 0 or more';
  if ('descricao' in input && typeof input.descricao !== 'string') return 'descricao must be text';
  const { arquivo } = input;
  if (GENERATED_CATEGORIES.has(input.categoria)) {
    const [folder, name, ...rest] = typeof arquivo === 'string' ? arquivo.split('/') : [];
    return folder === GERADOS && rest.length === 0 && GENERATED_FILE.test(name ?? '')
      ? null
      : `arquivo must be an image or clip directly inside "${GERADOS}/", like "${GERADOS}/03_porto.png"`;
  }
  if ('arquivo' in input && (typeof arquivo !== 'string' || arquivo === '' || path.isAbsolute(arquivo) || arquivo.split('/').includes('..') || arquivo.includes('\\'))) {
    return 'arquivo must be a path inside the Vídeo folder';
  }
  return null;
}

function ceilingBreach(orcamento, { spent, monthSpent, usd }) {
  if (orcamento.porVideo !== null && spent + usd > orcamento.porVideo + USD_TOLERANCE) {
    return { reason: 'over-video-ceiling', details: { usd, custoGasto: spent, orcamento } };
  }
  if (orcamento.porMes !== null && monthSpent + usd > orcamento.porMes + USD_TOLERANCE) {
    return { reason: 'over-monthly-ceiling', details: { usd, gastoNoMes: monthSpent, orcamento } };
  }
  return null;
}

const stopForApproval = (dir, now) => updateVideoRecord(dir, (current) => {
  current.gate = 'aberto';
  current.custoParadoEm = now.toISOString();
});

function remainingOf({ limite, orcamento, spent, monthSpent }) {
  const amounts = [
    limite === null ? null : limite - spent,
    orcamento.porVideo === null ? null : orcamento.porVideo - spent,
    orcamento.porMes === null ? null : orcamento.porMes - monthSpent,
  ].filter((amount) => amount !== null);
  return amounts.length === 0 ? null : roundUsd(Math.min(...amounts));
}

function limitStop(dir, record, {
  limite, spent, usd, now,
}) {
  if (limite === null || spent + usd <= limite + USD_TOLERANCE) return null;
  const { data, message } = stopForApproval(dir, now);
  if (!data) return { reason: 'invalid-document', details: { message } };
  return {
    reason: 'over-limit',
    details: {
      usd, custoGasto: spent, custoEstimado: record.custoEstimado, limite,
    },
  };
}

const costApproved = (record) => Boolean(record.custoAprovadoEm) && isNonNegativeNumber(record.custoEstimado);

function gateRefusal(record, categoria) {
  if (GENERATED_CATEGORIES.has(categoria) && record.nivel !== 2) return 'not-nivel-2';
  if (!costApproved(record) && categoria !== 'voz') return 'no-cost-approval';
  if (record.custoParadoEm || (categoria !== 'voz' && record.gate === 'aberto')) return 'awaiting-approval';
  return null;
}

function recordSpend(dir, ledger, {
  input, arquivo, newSpent, now,
}) {
  const { data, message } = updateVideoRecord(dir, (current) => {
    current.custoGasto = newSpent;
  });
  if (!data) return message;
  ledger.gastos.push({
    categoria: input.categoria,
    servico: input.servico.trim(),
    usd: input.usd,
    ...(arquivo === undefined ? {} : { arquivo }),
    ...(input.descricao === undefined ? {} : { descricao: input.descricao }),
    registradoEm: now.toISOString(),
  });
  writeLedger(dir, ledger);
  return null;
}

export function gastarCusto(folder, projetoNome, videoNome, inputText) {
  const { input, problem } = readInput(inputText, SPEND_FIELDS, SPEND_REQUIRED);
  const invalid = problem ?? spendProblem(input);
  if (invalid) return { authorized: false, reason: 'invalid-input', message: invalid };
  const found = videoWithKit(folder, projetoNome, videoNome);
  if (found.refusal) return { authorized: false, ...found.refusal };
  const { projeto, video, dir, record, kit } = found;
  const refuse = (reason, extra = {}) => ({ authorized: false, reason, projeto, video, ...extra });
  const { categoria, usd } = input;

  const closedGate = gateRefusal(record, categoria);
  if (closedGate) return refuse(closedGate);
  const held = viewerRefusal(GENERATED_CATEGORIES.has(categoria) ? curtoJudgement(dir, record) : { judged: false }, refuse);
  if (held) return held;
  const approved = costApproved(record);
  const { ledger, problem: unreadable } = readLedger(dir);
  if (unreadable) return refuse('invalid-ledger', { message: unreadable });
  const arquivo = typeof input.arquivo === 'string' ? nfc(input.arquivo) : undefined;
  if (GENERATED_CATEGORIES.has(categoria) && standing(ledger).some((entry) => entry.arquivo === arquivo)) return refuse('duplicate-file', { arquivo });

  const now = nowOf();
  const month = monthOf(now);
  const spent = amountOr0(record.custoGasto);
  const orcamento = ceilingsOf(kit);
  const monthSpent = sum([spentByOthers(dir, month), spentIn(ledger, month)]);
  const breach = ceilingBreach(orcamento, { spent, monthSpent, usd });
  if (breach) return refuse(breach.reason, breach.details);
  const limite = approved ? stopLimit(record.custoEstimado, roundUsd) : null;
  const stop = limitStop(dir, record, {
    limite, spent, usd, now,
  });
  if (stop) return refuse(stop.reason, stop.details);

  const newSpent = roundUsd(spent + usd);
  const unrecorded = recordSpend(dir, ledger, {
    input, arquivo, newSpent, now,
  });
  if (unrecorded) return refuse('invalid-document', { message: unrecorded });

  const newMonthSpent = roundUsd(monthSpent + usd);
  return {
    authorized: true,
    projeto,
    video,
    categoria,
    usd,
    custoGasto: newSpent,
    custoEstimado: approved ? record.custoEstimado : null,
    limite,
    restante: remainingOf({
      limite, orcamento, spent: newSpent, monthSpent: newMonthSpent,
    }),
    gastoNoMes: newMonthSpent,
    orcamento,
  };
}

// `anular-custo`: voids the latest standing clearance of `arquivo` when the paid call it cleared
// was refused and nothing was charged, so a failed attempt never counts as spending. The entry
// stays in the ledger with `anuladoEm` and `motivoDaAnulacao`, `custoGasto` goes back by its
// amount, and the same file can be cleared again. A file of an image, a clip or a narration that
// exists, or that the cleanup after the publication deleted, was made, so it was charged: that is refused
// with file-exists. A stop the clearance
// caused (`custoParadoEm`) stays: only her approval closes it.
export function anularCusto(folder, projetoNome, videoNome, inputText) {
  const { input, problem } = readInput(inputText, VOID_FIELDS, VOID_FIELDS);
  const blank = VOID_FIELDS.find((key) => typeof input?.[key] !== 'string' || input[key].trim() === '');
  if (problem || blank) return { voided: false, reason: 'invalid-input', message: problem ?? `${blank} must be text: the cleared file and the reason the call was refused` };
  const found = videoWithKit(folder, projetoNome, videoNome);
  if (found.refusal) return { voided: false, ...found.refusal };
  const { projeto, video, dir, record } = found;
  const refuse = (reason, extra = {}) => ({ voided: false, reason, projeto, video, ...extra });
  const { ledger, problem: unreadable } = readLedger(dir);
  if (unreadable) return refuse('invalid-ledger', { message: unreadable });
  const arquivo = nfc(input.arquivo.trim());
  const entry = standing(ledger).findLast((candidate) => candidate.arquivo === arquivo);
  if (!entry) return refuse('not-cleared', { arquivo });
  if (OUTPUT_CATEGORIES.has(entry.categoria) && (fs.existsSync(path.join(dir, ...arquivo.split('/'))) || wasCleaned(dir, arquivo))) return refuse('file-exists', { arquivo });

  const custoGasto = roundUsd(Math.max(0, amountOr0(record.custoGasto) - amountOr0(entry.usd)));
  const { data, message } = updateVideoRecord(dir, (current) => {
    current.custoGasto = custoGasto;
  });
  if (!data) return refuse('invalid-document', { message });
  entry.anuladoEm = nowOf().toISOString();
  entry.motivoDaAnulacao = input.motivo.trim();
  writeLedger(dir, ledger);
  return {
    voided: true, projeto, video, arquivo, categoria: entry.categoria, usd: entry.usd, custoGasto,
  };
}

export function custo(folder, projetoNome) {
  const { projeto, videosDir, refusal } = findProjetoVideos(folder, projetoNome);
  if (refusal) return refusal;
  const now = nowOf();
  const month = monthOf(now);
  const orcamento = ceilingsOf(readJson(path.join(videosDir, '..', KIT)));
  const videos = videoCostRecords(videosDir).map(({ name, record, ledger }) => ({
    video: nfc(name),
    status: typeof record.status === 'string' ? nfc(record.status) : null,
    custoEstimado: record.custoEstimado ?? null,
    custoGasto: amountOr0(record.custoGasto),
    porCategoria: Object.fromEntries(CATEGORIES.map((category) => [category, spentOn(ledger, category)])),
    gastoNoMes: spentIn(ledger, month),
  }));
  const gastoNoMes = sum(videos.map((entry) => entry.gastoNoMes));
  return {
    projeto: projeto.id,
    mes: month,
    orcamento,
    gastoNoMes,
    restanteNoMes: orcamento.porMes === null ? null : roundUsd(orcamento.porMes - gastoNoMes),
    videos,
    precos: priceTableState(now),
  };
}
