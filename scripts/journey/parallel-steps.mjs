import { studioCommandPattern } from './commands.mjs';
import { overlapMs } from './intervals.mjs';
import { MAIN_THREAD, readConversation, readTurns } from './transcripts.mjs';

const SERVICES_PREFIX = 'mcp__plugin_estudio_services__';
const REMOTION_RENDER = /remotion-cli\.js"?\s+(render|still)\b|render-driver\.mjs"?\s/;

const commandOf = (call) => call.input?.command ?? '';
const runsCommand = (...commands) => (call) => call.name === 'Bash' && studioCommandPattern(...commands).test(commandOf(call));
const callsService = (...tools) => (call) => tools.some((tool) => call.name === `${SERVICES_PREFIX}${tool}`);
const isPersona = (...names) => (run) => names.some((name) => run.agentType === `estudio:${name}`);
const isAbout = (pattern) => (run) => pattern.test(`${run.description}\n${run.prompt}`);
const allOf = (...matchers) => (subject) => matchers.every((matches) => matches(subject));

const PACKAGING = /packaging|embalagem/i;
const THUMBNAILS = /thumbnail|miniatura/i;
const SHORT = /\bShorts?\b|curto/i;
const judgesAtStage = (...stages) => (call) => callsService('judge_as_viewer')(call) && stages.includes(call.input?.etapa);
const namedShorts = (calls) => new Set(calls
  .filter(runsCommand('novo-curto'))
  .map((call) => /novo-curto\s+"[^"]*"\s+"[^"]*"\s+"[^"]*"\s+"([^"]*)"/.exec(commandOf(call))?.[1])
  .filter(Boolean));
const concernsAShort = (shorts) => (call) => runsCommand('registrar-veredito')(call) && [...shorts].some((name) => commandOf(call).includes(`"${name}"`));

const stepsFor = (shorts) => [
  {
    step: 'archive search',
    neededByTheFirstVersion: true,
    calls: [callsService('start_archive_search', 'poll_archive_search', 'conclude_archive_search'), runsCommand('receber-lista-de-arquivo')],
    personas: [isPersona('pesquisador-de-arquivo')],
  },
  {
    step: 'AI images',
    neededByTheFirstVersion: true,
    calls: [callsService('generate_image'), runsCommand('receber-imagens-geradas')],
    personas: [allOf(isPersona('artista-generativo'), (run) => !isAbout(THUMBNAILS)(run))],
  },
  {
    step: 'audio mix',
    neededByTheFirstVersion: true,
    calls: [runsCommand('mixar-audio')],
    personas: [],
  },
  {
    step: '3D shots',
    neededByTheFirstVersion: true,
    calls: [runsCommand('animar', 'registrar-critica-3d', 'registrar-animador-3d', 'andamento-das-animacoes', 'numeros-da-cena')],
    personas: [isPersona('animador-3d', 'critico-de-3d')],
  },
  {
    step: 'packaging and thumbnails',
    neededByTheFirstVersion: false,
    calls: [runsCommand('registrar-embalagem', 'miniatura'), callsService('generate_thumbnails')],
    personas: [
      isPersona('estrategista-de-embalagem'),
      allOf(isPersona('revisor-de-plataforma'), isAbout(PACKAGING)),
      allOf(isPersona('guardiao-da-marca', 'artista-generativo'), isAbout(THUMBNAILS)),
    ],
  },
  {
    step: "Shorts' scripts",
    neededByTheFirstVersion: false,
    calls: [runsCommand('novo-curto', 'montar-curto'), judgesAtStage('curto'), concernsAShort(shorts)],
    personas: [allOf(isPersona('verificador-de-fatos', 'critico-de-roteiro', 'critico-do-espectador'), isAbout(SHORT))],
  },
  {
    step: 'first version',
    neededByTheFirstVersion: true,
    calls: [runsCommand('nova-versao', 'previa-do-render', 'comandos-de-render', 'juntar-previa', 'partes-do-render', 'juntar-render'), judgesAtStage('previa')],
    personas: [isPersona('motion-designer')],
    endsWith: runsCommand('juntar-render'),
  },
];

const RUNS_THE_COMMAND_OF_THE_STUDIO = /comandos-de-render[\s\S]*&&\s*(bash|sh)\s/;
const isRender = (call) => call.name === 'Bash' && [REMOTION_RENDER, RUNS_THE_COMMAND_OF_THE_STUDIO, studioCommandPattern('miniatura', 'exemplo-de-miniatura')].some((pattern) => pattern.test(commandOf(call)));

function spanOf(intervals) {
  return intervals.length === 0 ? null : [Math.min(...intervals.map(([from]) => from)), Math.max(...intervals.map(([, to]) => to))];
}

function personaIntervals({ events, personas }, matchers) {
  return [...personas]
    .filter(([, run]) => matchers.some((matches) => matches(run)))
    .map(([thread]) => spanOf(events.filter((event) => event.thread === thread).map((event) => [event.atMs, event.atMs])))
    .filter(Boolean);
}

function clippedAt(intervals, cutoffMs) {
  return cutoffMs === undefined ? intervals : intervals.filter(([from]) => from <= cutoffMs).map(([from, to]) => [from, Math.min(to, cutoffMs)]);
}

function stepSpans(conversation) {
  const { calls, resultAt } = conversation;
  return stepsFor(namedShorts(calls)).map((definition) => {
    const callIntervals = calls
      .filter((call) => definition.calls.some((matches) => matches(call)))
      .map((call) => [call.atMs, resultAt.get(call.id) ?? call.atMs]);
    const endings = definition.endsWith ? calls.filter(definition.endsWith).map((call) => resultAt.get(call.id) ?? call.atMs) : [];
    const cutoffMs = endings.length > 0 ? Math.min(...endings) : undefined;
    const span = spanOf(clippedAt([...callIntervals, ...personaIntervals(conversation, definition.personas)], cutoffMs));
    return { definition, span };
  });
}

function overlapsOf(ran) {
  return ran.flatMap((first, index) => ran.slice(index + 1).map((second) => ({
    steps: [first.step, second.step],
    ms: overlapMs([first.span], second.span),
  }))).filter(({ ms }) => ms > 0);
}

function rendersOf(conversation, originMs) {
  const intervals = conversation.calls
    .filter(isRender)
    .map((call) => [call.atMs, conversation.resultAt.get(call.id) ?? call.atMs])
    .sort((a, b) => a[0] - b[0]);
  const overlapping = intervals.flatMap((first, index) => intervals.slice(index + 1)
    .filter((second) => second[0] < first[1])
    .map((second) => {
      const [from, to] = [second[0], Math.min(first[1], second[1])];
      return { from: from - originMs, to: to - originMs, ms: to - from };
    }));
  return { count: intervals.length, overlapping };
}

function sinceTheTurnEnded(turns, atMs) {
  const endings = turns.map(([, endedAt]) => endedAt).filter((endedAt) => endedAt <= atMs);
  return endings.length === 0 ? null : atMs - Math.max(...endings);
}

function conversationOf({ events }, ran, originMs, turns) {
  const messages = events.filter((event) => event.fromCreator).slice(1);
  return messages.map((message) => ({
    atMs: message.atMs - originMs,
    sinceTheTurnEndedMs: sinceTheTurnEnded(turns, message.atMs),
    runningSteps: ran.filter(({ span }) => span[0] <= message.atMs && message.atMs <= span[1]).map(({ step }) => step),
    answeredAfterMs: (events.find((event) => event.speaks && event.thread === MAIN_THREAD && event.atMs > message.atMs)?.atMs ?? NaN) - message.atMs,
  }));
}

const amountIn = (text, field) => Number(new RegExp(`"${field}"\\s*:\\s*([0-9.]+)`).exec(text)?.[1] ?? 0);

const GATES = [
  { kind: 'custo', approves: runsCommand('aprovar-custo') },
  { kind: 'creditos', approves: runsCommand('aprovar-creditos') },
];

function spendingOf(call) {
  if (call.name === `${SERVICES_PREFIX}generate_image` || call.name === `${SERVICES_PREFIX}generate_thumbnails`) return { kind: 'custo', call: call.name.slice(SERVICES_PREFIX.length) };
  if (runsCommand('gastar-custo')(call) && amountIn(commandOf(call), 'usd') > 0) return { kind: 'custo', call: 'gastar-custo' };
  if (runsCommand('gastar-creditos')(call) && amountIn(commandOf(call), 'creditos') > 0) return { kind: 'creditos', call: 'gastar-creditos' };
  return null;
}

function paymentsOf({ calls }, originMs) {
  const spending = calls
    .map((call) => ({ ...spendingOf(call), atMs: call.atMs - originMs }))
    .filter((entry) => entry.kind)
    .map(({ kind, atMs, call }) => ({ kind, atMs, call }));
  const gates = Object.fromEntries(GATES.map(({ kind, approves }) => [kind, calls.filter(approves).map((call) => call.atMs - originMs).sort((a, b) => a - b)[0] ?? null]));
  const beforeTheGate = spending.filter(({ kind, atMs }) => gates[kind] === null || atMs < gates[kind]);
  return { spending, gates, beforeTheGate };
}

export function parallelStepsOf(evidenceFolder) {
  const conversation = readConversation(evidenceFolder);
  const spans = stepSpans(conversation);
  const ran = spans.filter(({ span }) => span).map(({ definition, span }) => ({ ...definition, span }));
  const originMs = ran.length > 0 ? Math.min(...ran.map(({ span }) => span[0])) : (conversation.events[0]?.atMs ?? 0);
  const steps = ran.map(({ step, span }) => ({
    step, startedAtMs: span[0] - originMs, endedAtMs: span[1] - originMs, durationMs: span[1] - span[0],
  }));
  const passedMs = steps.length === 0 ? 0 : Math.max(...steps.map((step) => step.endedAtMs));
  const sumMs = steps.reduce((total, step) => total + step.durationMs, 0);
  const firstVersionStep = steps.find(({ step }) => step === 'first version');
  const oneAfterTheOtherMs = ran.filter(({ neededByTheFirstVersion }) => neededByTheFirstVersion).reduce((total, { span }) => total + span[1] - span[0], 0);
  return {
    steps,
    firstVersion: firstVersionStep ? { readyAtMs: firstVersionStep.endedAtMs, oneAfterTheOtherMs, savedMs: oneAfterTheOtherMs - firstVersionStep.endedAtMs } : null,
    notRun: spans.filter(({ span }) => !span).map(({ definition }) => definition.step),
    passedMs,
    sumMs,
    savedMs: sumMs - passedMs,
    overlaps: overlapsOf(ran),
    renders: rendersOf(conversation, originMs),
    conversation: conversationOf(conversation, ran, originMs, readTurns(evidenceFolder)),
    payments: paymentsOf(conversation, originMs),
  };
}
