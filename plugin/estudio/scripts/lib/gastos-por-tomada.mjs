// `aprovar-gasto`, `gastar-tomada`, `avaliar-tomada` and `gastos`: money spent take by take. Her yes names
// what it pays for and never reaches anything else; each take is cleared before it is paid, says what
// changed since the last one, and is judged, with the charge that was read, before the next one.
import fs from 'node:fs';
import path from 'node:path';
import { OVERSPEND_MARGIN, stopLimit } from './creditos.mjs';
import { nfc } from './estado.mjs';
import { GASTOS } from './layout.mjs';
import { isApprovedNow, parecerDe } from './pareceres.mjs';
import { semRecurso, tem } from './perspectiva.mjs';
import { readiness } from './prontidao.mjs';
import { contextOf, isCurrent, itemsOf } from './registros.mjs';
import {
  ACABAMENTO, BASE, MOEDAS, estimateOf, methodOf, roleItem, shotsOf,
} from './registros-de-geracao.mjs';
import { isMade, openBeforeMaking, requestOf } from './registros-de-trilha.mjs';
import {
  ACEITA, VEREDITOS_DA_TOMADA, acceptedTakeOf, isUnreadable, ledgerFileOf, ledgerOf, paidFor, shotTarget, spentOn, takesOf, toCents,
} from './tomadas.mjs';
import {
  isFile, isLine, isNonNegativeNumber, isObject, isPositiveCount, isPositiveNumber, isText, nowOf, parseJsonObject,
} from './valores.mjs';

const TARGET = /^(plano|acabamento|tema|voz|imagem|teste):(.+)$/;
const TARGET_FORM = 'as plano:P001, acabamento:P001, tema:<tema>/<versão>, voz:<personagem>, voz:<personagem>/<candidata>, voz:<personagem>/<fala>, imagem:<name> or teste:<name>';
const APPROVAL_INPUTS = ['para', 'alvos', 'estimado', 'moeda', 'tentativas', 'palavrasDela'];
const TAKE_INPUTS = ['aprovacao', 'alvo', 'arquivo', 'valor', 'saldo', 'mudou', 'papel', 'segundos', 'pedido', 'parametros'];
const VERDICT_INPUTS = ['tomada', 'veredito', 'cobrado', 'nota', 'idNoServico'];
const CLIPS = ['plano', ACABAMENTO];
const INSIDE = /^(?!\/)(?!.*(?:^|\/)\.\.(?:\/|$))[^\\:]+\.[a-z0-9]{2,4}$/i;
const PRICE_DIFFERENCE = 0.1;
const CENT = 1e-9;

const kindOf = (alvo) => TARGET.exec(alvo)[1];
const nameOf = (alvo) => nfc(TARGET.exec(alvo)[2]);

// A yes to the voice of a character covers each voice she is to hear for it and each of its lines, and
// each of them is a take of its own.
const voiceOf = (name) => name.split('/')[0];
const candidateOf = ({ candidatas = {} }, name) => (Object.hasOwn(candidatas, name) ? candidatas[name] : null);
const covers = ({ alvos }, alvo) => alvos.includes(alvo) || (kindOf(alvo) === 'voz' && alvos.includes(`voz:${voiceOf(nameOf(alvo))}`));

function readInput(text, accepted, needed) {
  const { value: input, problem } = parseJsonObject(text, accepted.join(', '));
  if (problem) return { problem };
  const other = Object.keys(input).find((key) => !accepted.includes(key));
  if (other) return { problem: `${other} is not an input here (${accepted.join(', ')})` };
  const missing = needed.find((key) => !(key in input));
  return missing ? { problem: `${missing} is missing` } : { input };
}

function located(folder, projetoNome, videoNome) {
  const context = contextOf(folder, projetoNome, videoNome);
  if (context.refusal) return context;
  const { projeto, tipo, projetoDir } = context;
  if (!tem(tipo, 'tomadas-pagas')) return { refusal: { reason: semRecurso(tipo, 'tomadas-pagas'), projeto, tipo } };
  return isUnreadable(ledgerFileOf(projetoDir)) ? { refusal: { reason: 'damaged', projeto, arquivo: GASTOS } } : { context, projeto };
}

const saveLedger = ({ projetoDir }, ledger) => fs.writeFileSync(ledgerFileOf(projetoDir), `${JSON.stringify(ledger, null, 2)}\n`);

const nextId = (prefix, count) => `${prefix}${String(count + 1).padStart(3, '0')}`;

// Whether a target exists, so a yes is never kept for something no record describes.
const isShot = (name, { video, ler }) => video !== undefined && Object.hasOwn(ler('decupagem').planos, name);
const EXISTS = {
  plano: isShot,
  acabamento: isShot,
  tema(name, { tipo, ler }) {
    if (!tem(tipo, 'trilha-propria')) return false;
    const [tema, versao] = name.split('/');
    return Object.hasOwn(ler('trilha').temas[tema]?.versoes ?? {}, versao);
  },
  voz(name, { ler, roteiro }) {
    const [personagem, part] = name.split('/');
    const { vozes } = ler('vozes');
    if (!Object.hasOwn(vozes, personagem)) return false;
    const line = (roteiro?.cenas ?? []).flatMap(({ falas = [] }) => falas).find(({ id }) => id === part);
    return part === undefined || candidateOf(vozes[personagem], part) !== null || line?.quem === personagem;
  },
  imagem: () => true,
  teste: () => true,
};

function approvalProblem({
  para, alvos, estimado, moeda, tentativas = 1, palavrasDela,
}) {
  if (!isLine(para)) return 'para must say in one line what the money is for';
  if (!Array.isArray(alvos) || alvos.length === 0 || !alvos.every((alvo) => isLine(alvo) && TARGET.test(alvo))) return `alvos must list what the yes covers, ${TARGET_FORM}`;
  if (!isNonNegativeNumber(estimado)) return 'estimado must be the total she said yes to, 0 when her plan already covers it';
  if (!MOEDAS.includes(moeda)) return `moeda must be one of: ${MOEDAS.join(', ')}`;
  if (!isPositiveCount(tentativas)) return 'tentativas must be how many tries of each target the total covers, 1 or more';
  return isText(palavrasDela) ? null : 'palavrasDela must be her yes to this expense, in her words: the studio never approves one for her';
}

const monthOf = (moment) => moment.slice(0, 7);

function ceilingProblem({ kit, video }, ledger, { moeda, estimado, em }) {
  if (moeda !== 'creditos') return null;
  const { porVideo = null, porMes = null } = kit?.creditos ?? {};
  const approved = Object.values(ledger.aprovacoes).filter((entry) => entry.moeda === moeda);
  const sum = (entries) => entries.reduce((total, entry) => total + entry.estimado, 0);
  const noVideo = sum(approved.filter((entry) => video !== undefined && entry.video === video));
  const noMes = sum(approved.filter((entry) => monthOf(entry.em) === monthOf(em)));
  const over = (porVideo !== null && video !== undefined && noVideo + estimado > porVideo) || (porMes !== null && noMes + estimado > porMes);
  return over ? { orcamento: { porVideo, porMes }, aprovadosNoVideo: noVideo, aprovadosNoMes: noMes } : null;
}

export function aprovarGasto(folder, projetoNome, inputText, videoNome) {
  const { input, problem: unread } = readInput(inputText, APPROVAL_INPUTS, ['para', 'alvos', 'estimado', 'moeda', 'palavrasDela']);
  const problem = unread ?? approvalProblem(input);
  if (problem) return { approved: false, reason: 'invalid-input', message: problem };
  const { refusal, context, projeto } = located(folder, projetoNome, videoNome);
  if (refusal) return { approved: false, ...refusal };
  const refuse = (reason, extra = {}) => ({ approved: false, reason, projeto, ...extra });
  const alvos = [...new Set(input.alvos.map((alvo) => `${kindOf(alvo)}:${nameOf(alvo)}`))];
  const unknown = alvos.filter((alvo) => !EXISTS[kindOf(alvo)](nameOf(alvo), context));
  if (unknown.length > 0) return refuse('unknown-target', { alvos: unknown, message: context.video ? 'no record of the studio describes them' : 'no record describes them; a plano is of one Vídeo: name it' });
  const { tentativas = 1, moeda, estimado } = input;
  const shots = shotsOf(context.video ? context.ler('decupagem') : { planos: {} }).filter(({ id }) => alvos.includes(shotTarget(id)));
  const { total, semPreco, moeda: priced } = estimateOf(shots, context.ler('geracao'));
  if (semPreco.length > 0) return refuse('no-price', { planos: semPreco });
  if (shots.length > 0 && (priced !== moeda || estimado + CENT < total * tentativas)) return refuse('below-estimate', { estimado, moeda, doEstudio: toCents(total * tentativas), moedaDaGeracao: priced });
  const ledger = ledgerOf(context.projetoDir);
  const em = nowOf().toISOString();
  const over = ceilingProblem(context, ledger, { moeda, estimado, em });
  if (over) return refuse('over-budget', { estimado, ...over });
  const id = nextId('G', Object.keys(ledger.aprovacoes).length);
  const entry = {
    para: input.para, alvos, ...(context.video && { video: context.video }), estimado, moeda, tentativas, palavrasDela: input.palavrasDela.trim(), em,
  };
  saveLedger(context, { ...ledger, aprovacoes: { ...ledger.aprovacoes, [id]: entry } });
  return { approved: true, projeto, aprovacao: id, ...entry, limite: stopLimit(estimado, toCents) };
}

const approvedItem = (name, context, wanted) => {
  const found = itemsOf(name, context).find(({ item }) => item === wanted);
  return found !== undefined && isCurrent(found);
};

const notReady = (faltas) => ({ reason: 'not-ready', faltas });

// What each kind of target needs before money goes into it, and the request the ledger keeps of it.
const PREPARED = {
  plano(name, context) {
    const { pronto, itens, shots } = readiness(context);
    if (!pronto) return notReady(itens.filter(({ faltas }) => faltas.length > 0).map(({ item, faltas }) => `${item}: ${faltas[0]}${faltas.length > 1 ? ` (and ${faltas.length - 1} more)` : ''}`));
    const { papeis } = context.ler('geracao');
    const { papel, pedido, evitar, parametros, referencias, quadroInicial, quadroFinal } = shots.find(({ id }) => id === name);
    return {
      pedido: {
        modelo: papeis[papel].modelo, pedido, evitar, parametros: { ...papeis[papel].parametros, ...parametros }, referencias, quadroInicial, quadroFinal,
      },
    };
  },
  // It lifts the take she accepted (an upscale, or the service's own final of a draft) and makes no new one.
  acabamento(name, context, { papel, parametros }) {
    const geracao = context.ler('geracao');
    const role = geracao.papeis[papel];
    if (role?.faz !== ACABAMENTO) return { reason: 'invalid-input', message: `papel must be a role of geracao.json whose faz is ${ACABAMENTO}` };
    if (![BASE, roleItem(papel)].every((item) => approvedItem('geracao', context, item))) return notReady([`${papel} of geracao.json is not approved`]);
    const take = acceptedTakeOf(ledgerOf(context.projetoDir), { alvo: shotTarget(name), video: context.video });
    if (!take) return notReady([`${name} has no accepted take to lift`]);
    const {
      id, arquivo, idNoServico, modelo, pedido, evitar, parametros: sent, referencias, quadroInicial, quadroFinal,
    } = take;
    return {
      pedido: { modelo: role.modelo, papel, parametros: { ...role.parametros, ...parametros }, de: { tomada: id, arquivo, ...(idNoServico && { idNoServico }) } },
      original: {
        modelo, pedido, evitar, parametros: sent, referencias, quadroInicial, quadroFinal,
      },
    };
  },
  tema(name, context) {
    const { temas, motor } = context.ler('trilha');
    const [tema, versao] = name.split('/');
    const found = temas[tema].versoes[versao];
    const faltas = [
      ...(isMade(found) ? [] : ['this version is music of hers: there is nothing to ask for']),
      ...openBeforeMaking(found).map((field) => `${field} is open`),
      ...['identidade', 'motor'].filter((item) => !approvedItem('trilha', context, item)).map((item) => `${item} of trilha.json is not approved`),
      ...(isApprovedNow(parecerDe(context, 'trilha', name)) ? [] : ['the Crítico de ficção has not approved this request as it is now']),
    ];
    return faltas.length > 0 ? notReady(faltas) : { pedido: { modelo: motor.modelo, ...requestOf(found), parametros: { ...motor.parametros, ...found.parametros } } };
  },
  voz(name, context, { pedido, parametros }) {
    const own = context.ler('vozes').vozes[voiceOf(name)];
    const voz = candidateOf(own, name.split('/')[1]) ?? own;
    const faltas = ['servico', 'voz'].filter((key) => !isText(voz[key])).map((key) => `${key} is open`);
    if (faltas.length > 0) return notReady(faltas);
    return isText(pedido) ? { pedido: { modelo: voz.modelo, voz: voz.voz, pedido, parametros: { ...voz.parametros, ...parametros } } } : { reason: 'invalid-input', message: 'pedido must be the words to be said' };
  },
  imagem: (name, context, input) => ofRole(context, input, { approved: true }),
  teste: (name, context, input) => ofRole(context, input, { approved: false }),
};

function ofRole(context, { papel, pedido, parametros, segundos }, { approved }) {
  const geracao = context.ler('geracao');
  const role = geracao.papeis[papel];
  if (!role || !isText(pedido)) return { reason: 'invalid-input', message: `papel must be a role of geracao.json (${Object.keys(geracao.papeis).join(', ') || 'none yet'}) and pedido the whole request` };
  if (approved && role.faz !== 'imagem') return { reason: 'invalid-input', message: `${papel} makes ${role.faz}, and this is a picture` };
  if (approved && ![BASE, roleItem(papel)].every((item) => approvedItem('geracao', context, item))) return notReady([`${papel} of geracao.json is not approved`]);
  const longest = methodOf(geracao).rascunhoSegMax;
  if (!approved && role.faz === 'video' && !(isPositiveNumber(segundos) && segundos <= longest)) return { reason: 'invalid-input', message: `segundos must say how long the test is, up to ${longest} s` };
  return { pedido: { modelo: role.modelo, papel, pedido, parametros: { ...role.parametros, ...parametros }, ...(segundos && { segundos }) } };
}

function takeProblem({
  aprovacao, alvo, arquivo, valor, saldo, mudou, parametros,
}) {
  if (!isLine(aprovacao)) return 'aprovacao must be the id aprovar-gasto gave';
  if (!isLine(alvo) || !TARGET.test(alvo)) return `alvo must be one target, ${TARGET_FORM}`;
  if (!isLine(arquivo) || !INSIDE.test(arquivo)) return "arquivo must be where the take is saved, from the Projeto's folder, with its extension";
  if (!isNonNegativeNumber(valor)) return 'valor must be what the service quoted for this take';
  if (saldo !== undefined && !isNonNegativeNumber(saldo)) return 'saldo must be her balance, 0 or more';
  if (parametros !== undefined && !isObject(parametros)) return 'parametros must be an object';
  return mudou === undefined || isText(mudou) ? null : 'mudou must say the one thing that changed since the last take';
}

export function gastarTomada(folder, projetoNome, inputText) {
  const { input, problem: unread } = readInput(inputText, TAKE_INPUTS, ['aprovacao', 'alvo', 'arquivo', 'valor']);
  const problem = unread ?? takeProblem(input);
  if (problem) return { authorized: false, reason: 'invalid-input', message: problem };
  const first = located(folder, projetoNome);
  if (first.refusal) return { authorized: false, ...first.refusal };
  const ledger = ledgerOf(first.context.projetoDir);
  const { projeto } = first;
  const refuse = (reason, extra = {}) => ({ authorized: false, reason, projeto, ...extra });
  const approval = Object.hasOwn(ledger.aprovacoes, input.aprovacao) ? ledger.aprovacoes[input.aprovacao] : null;
  if (!approval) return refuse('no-approval', { aprovacoes: Object.keys(ledger.aprovacoes) });
  const alvo = `${kindOf(input.alvo)}:${nameOf(input.alvo)}`;
  if (!covers(approval, alvo)) return refuse('not-covered', { alvo, alvos: approval.alvos, message: 'one yes never reaches another expense: ask her for this one' });
  const { video } = approval;
  const context = video === undefined ? first.context : contextOf(folder, projetoNome, video);
  if (context.refusal) return refuse(context.refusal.reason);
  if (!EXISTS[kindOf(alvo)](nameOf(alvo), context)) return refuse('unknown-target', { alvo });

  const earlier = takesOf(ledger, { alvo, video });
  const waiting = earlier.find(({ veredito }) => veredito === null);
  if (waiting) return refuse('take-not-judged', { tomada: waiting.id });
  const accepted = acceptedTakeOf(ledger, { alvo, video });
  if (accepted) return refuse('already-accepted', { tomada: accepted.id, arquivo: accepted.arquivo });
  const judged = earlier.filter(({ veredito }) => veredito === 'recusada');
  if (judged.length > 0 && !input.mudou) return refuse('needs-mudou', { ultima: judged.at(-1).id, nota: judged.at(-1).nota, message: 'say in mudou the one thing that changes, or the next take teaches nothing' });
  const under = judged.filter(({ aprovacao }) => aprovacao === input.aprovacao).length;
  const { tentativasMax } = methodOf(context.ler('geracao'));
  if (under >= tentativasMax) return refuse('too-many-takes', { recusadas: under, tentativasMax, message: 'stop and take it to her: another way of making it, or a new yes' });

  const prepared = PREPARED[kindOf(alvo)](nameOf(alvo), context, input);
  if (prepared.reason) return refuse(prepared.reason, { alvo, ...prepared });
  const arquivo = nfc(input.arquivo);
  const destino = path.join(context.projetoDir, ...arquivo.split('/'));
  if (ledger.tomadas.some((take) => take.arquivo === arquivo) || fs.existsSync(destino)) return refuse('duplicate-file', { arquivo });
  if (input.saldo !== undefined && input.saldo < input.valor) return refuse('insufficient-balance', { saldo: input.saldo, valor: input.valor });
  const gasto = spentOn(ledger.tomadas.filter((take) => take.aprovacao === input.aprovacao));
  const limite = stopLimit(approval.estimado, toCents);
  if (gasto + input.valor > limite + CENT) return refuse('over-limit', { gasto, valor: input.valor, estimado: approval.estimado, limite, message: `past the approved estimate by more than ${OVERSPEND_MARGIN * 100}%: ask her again` });

  const expected = kindOf(alvo) === 'plano' ? estimateOf(shotsOf(context.ler('decupagem')), context.ler('geracao')).porPlano[nameOf(alvo)] : undefined;
  const take = {
    id: nextId('T', ledger.tomadas.length),
    aprovacao: input.aprovacao,
    alvo,
    ...(video !== undefined && { video }),
    tentativa: earlier.length + 1,
    ...(input.mudou && { mudou: input.mudou }),
    ...prepared.pedido,
    arquivo,
    valor: input.valor,
    cobrado: null,
    veredito: null,
    em: nowOf().toISOString(),
  };
  fs.mkdirSync(path.dirname(destino), { recursive: true });
  saveLedger(context, { ...ledger, tomadas: [...ledger.tomadas, take] });
  return {
    authorized: true,
    projeto,
    ...(video !== undefined && { video }),
    tomada: take.id,
    tentativa: take.tentativa,
    pedido: prepared.pedido,
    ...(prepared.original && { original: prepared.original }),
    destino,
    gasto: toCents(gasto + input.valor),
    limite,
    avisos: expected !== undefined && Math.abs(input.valor - expected) > expected * PRICE_DIFFERENCE ? [{ code: 'price-differs', cotado: input.valor, noRegistro: expected }] : [],
  };
}

function verdictProblem({
  tomada, veredito, cobrado, nota, idNoServico,
}) {
  if (idNoServico !== undefined && !isLine(idNoServico)) return 'idNoServico must be the id the service gave this generation';
  if (!isLine(tomada)) return 'tomada must be the id gastar-tomada gave';
  if (!VEREDITOS_DA_TOMADA.includes(veredito)) return `veredito must be one of: ${VEREDITOS_DA_TOMADA.join(', ')}`;
  if (!isNonNegativeNumber(cobrado)) return "cobrado must be what the service charged, read in her account's history";
  return veredito === ACEITA || isText(nota) ? null : 'nota must say what is wrong with the take, so the next one changes that';
}

export function avaliarTomada(folder, projetoNome, inputText) {
  const { input, problem: unread } = readInput(inputText, VERDICT_INPUTS, ['tomada', 'veredito', 'cobrado']);
  const problem = unread ?? verdictProblem(input);
  if (problem) return { judged: false, reason: 'invalid-input', message: problem };
  const { refusal, context, projeto } = located(folder, projetoNome);
  if (refusal) return { judged: false, ...refusal };
  const refuse = (reason, extra = {}) => ({ judged: false, reason, projeto, tomada: input.tomada, ...extra });
  const ledger = ledgerOf(context.projetoDir);
  const take = ledger.tomadas.find(({ id }) => id === input.tomada);
  if (!take) return refuse('unknown-take');
  const {
    veredito, cobrado, nota, idNoServico,
  } = input;
  const made = isFile(path.join(context.projetoDir, ...take.arquivo.split('/')));
  if (veredito === ACEITA && !made) return refuse('no-file', { arquivo: take.arquivo });
  if (veredito === ACEITA && CLIPS.includes(kindOf(take.alvo)) && !isApprovedNow(parecerDe(context, 'tomada', take.id))) return refuse('not-reviewed', { message: 'the Crítico de ficção looks at a shot before it is accepted' });
  const entry = {
    ...take, veredito, cobrado, ...(nota && { nota }), ...(idNoServico && { idNoServico }),
  };
  const tomadas = ledger.tomadas.map((other) => (other.id === take.id ? entry : other));
  saveLedger(context, { ...ledger, tomadas });
  const gasto = spentOn(tomadas.filter(({ aprovacao }) => aprovacao === take.aprovacao));
  return {
    judged: true, projeto, tomada: take.id, alvo: take.alvo, veredito, gasto, avisos: cobrado > take.valor + CENT ? [{ code: 'charged-more', cotado: take.valor, cobrado }] : [],
  };
}

// What was spent and under which yes, to answer her and to plan the next Vídeo from real numbers.
export function gastos(folder, projetoNome, videoNome) {
  const { refusal, context, projeto } = located(folder, projetoNome, videoNome);
  if (refusal) return { read: false, ...refusal };
  const ledger = ledgerOf(context.projetoDir);
  const mine = ({ video }) => context.video === undefined || video === context.video;
  const tomadas = ledger.tomadas.filter(mine);
  const totalOf = (moeda) => spentOn(tomadas.filter(({ aprovacao }) => ledger.aprovacoes[aprovacao]?.moeda === moeda));
  return {
    read: true,
    projeto,
    ...(context.video && { video: context.video }),
    aprovacoes: Object.entries(ledger.aprovacoes).filter(([, approval]) => mine(approval)).map(([id, approval]) => ({
      id, ...approval, gasto: spentOn(ledger.tomadas.filter(({ aprovacao }) => aprovacao === id)), limite: stopLimit(approval.estimado, toCents),
    })),
    total: Object.fromEntries(MOEDAS.map((moeda) => [moeda, totalOf(moeda)])),
    aceitas: tomadas.filter(({ veredito }) => veredito === ACEITA).length,
    semVeredito: tomadas.filter(({ veredito }) => veredito === null).map(({ id }) => id),
    tomadas: tomadas.map((take) => ({
      id: take.id, alvo: take.alvo, tentativa: take.tentativa, modelo: take.modelo ?? null, veredito: take.veredito, custo: paidFor(take), mudou: take.mudou ?? null, nota: take.nota ?? null, arquivo: take.arquivo,
    })),
  };
}
