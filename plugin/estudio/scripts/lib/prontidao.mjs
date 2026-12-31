// `prontidao`: whether everything a Vídeo of generated clips needs is closed, before the first paid
// shot. Nothing is generated while a line is not ready, because a story closed on paper costs nothing to
// change and a generated one is paid for twice. "Recommended" is not closed: only her approval is.
import { APPROVAL_STATES } from './conferencia.mjs';
import { isApproved, missingViews } from './ficha.mjs';
import { isApprovedNow, parecerDe } from './pareceres.mjs';
import { semRecurso, tem } from './perspectiva.mjs';
import { contextOf, isCurrent, itemsOf } from './registros.mjs';
import {
  BASE, SEQUENCIA, estimateOf, priceIsOld, roleItem, shotsOf,
} from './registros-de-geracao.mjs';
import { episodeOfVideo } from './registros-de-historia.mjs';
import { cuesOf, usesMusic } from './registros-de-trilha.mjs';
import {
  inspectScript, readScript, scriptState,
} from './roteiro-de-ficcao.mjs';
import {
  acceptedTakeOf, ledgerOf, shotTarget, spentOn,
} from './tomadas.mjs';

const PRONTO = 'pronto';
const FALTA = 'falta';
const DESATUALIZADO = 'desatualizado';
const NAO_SE_APLICA = 'nao-se-aplica';

const line = (item, faltas, stale = false) => ({ item, situacao: faltas.length === 0 ? PRONTO : stale ? DESATUALIZADO : FALTA, faltas });

const why = ({ item, abertos, situacao }) => (abertos.length > 0
  ? `${item}: open (${abertos.join('; ')})`
  : `${item}: ${situacao === APPROVAL_STATES.stale ? 'changed after she approved it' : 'not approved by her yet'}`);

// The items of a record named in `wanted`, each held to her approval of it as it is now.
function approvalLine(name, items, wanted) {
  const faltas = [];
  const pending = [];
  for (const item of wanted) {
    const found = items.find((entry) => entry.item === item);
    if (!found) faltas.push(`${item}: not in the record`);
    else if (!isCurrent(found)) {
      faltas.push(why(found));
      pending.push(found);
    }
  }
  const onlyStale = pending.length === faltas.length && pending.every(({ situacao, abertos }) => abertos.length === 0 && situacao === APPROVAL_STATES.stale);
  return line(name, faltas, onlyStale);
}

const spokenIn = (script) => (script?.cenas ?? []).flatMap(({ falas = [] }) => falas).filter(({ modo }) => modo !== 'efeito');

function scriptLine(context) {
  const read = readScript(context.videoDir);
  const state = scriptState(read);
  if (!read.script) return line('roteiro', [`the script is ${state}`]);
  const { problemas } = inspectScript(read.script, context);
  const faltas = [...problemas.map(({ mensagem }) => mensagem), ...(state === APPROVAL_STATES.current ? [] : [`the script is ${state}`])];
  return line('roteiro', faltas, problemas.length === 0 && state === APPROVAL_STATES.stale);
}

const castOf = ({ roteiro, fichas }) => {
  const names = new Set((roteiro?.cenas ?? []).flatMap(({ personagens = [], falas = [] }) => [...personagens, ...falas.map(({ quem }) => quem)]));
  return fichas.filter(({ nome }) => names.has(nome));
};

const sheetsLine = (context) => line('fichas', castOf(context).flatMap((entry) => [
  ...(entry.ficha && isApproved(entry) ? [] : [`${entry.nome}: the sheet is not approved`]),
  ...(entry.ficha ? missingViews(entry.ficha).map((vista) => `${entry.nome}: no official picture of ${vista}`) : []),
]));

function continuityLine(context) {
  const { roteiro, video, ler } = context;
  const episode = episodeOfVideo(ler('continuidade'), roteiro?.serie, video);
  if (!episode) return line('continuidade', [`no episode of ${roteiro?.serie ?? 'the series'} names this Vídeo in continuidade.json`]);
  return approvalLine('continuidade', itemsOf('continuidade', context), [roteiro.serie, `${roteiro.serie}/${episode.episodio}`]);
}

const voicesLine = (context) => approvalLine('vozes', itemsOf('vozes', context), [...new Set(spokenIn(context.roteiro).map(({ quem }) => quem))]);

const linesLine = (context) => (spokenIn(context.roteiro).length === 0 ? line('falas', []) : approvalLine('falas', itemsOf('falas', context), ['tudo']));

const notApplied = (item) => ({ item, situacao: NAO_SE_APLICA, faltas: [] });

function musicLines(context) {
  if (!usesMusic(context.kit)) return [notApplied('trilha'), notApplied('trilha-do-video')];
  const used = [...new Set(cuesOf(context.ler('trilha-do-video')).map(({ tema, versao }) => `${tema}/${versao}`))];
  return [
    approvalLine('trilha', itemsOf('trilha', context), ['identidade', ...used]),
    approvalLine('trilha-do-video', itemsOf('trilha-do-video', context), ['tudo']),
  ];
}

function generationLine(context, shots) {
  const geracao = context.ler('geracao');
  const roles = [...new Set(shots.map(({ papel }) => papel).filter((papel) => geracao.papeis[papel]))];
  const approval = approvalLine('geracao', itemsOf('geracao', context), [BASE, ...roles.map(roleItem)]);
  const old = roles.filter((papel) => priceIsOld(geracao.papeis[papel])).map((papel) => `${papel}: read its price and limits again`);
  return old.length === 0 ? approval : line('geracao', [...approval.faltas, ...old]);
}

function verdictLine(context) {
  const parecer = parecerDe(context, 'prontidao', 'tudo');
  if (isApprovedNow(parecer)) return line('parecer', []);
  if (!parecer) return line('parecer', ['the Crítico de ficção has not read the shots, the sketch and the cues']);
  if (!parecer.atual) return line('parecer', ['something changed after the Crítico de ficção read it'], true);
  return line('parecer', parecer.motivos);
}

export function readiness(context) {
  const shots = shotsOf(context.ler('decupagem'));
  const itens = [
    scriptLine(context),
    sheetsLine(context),
    continuityLine(context),
    voicesLine(context),
    linesLine(context),
    ...musicLines(context),
    approvalLine('esboco', itemsOf('esboco', context), ['tudo']),
    generationLine(context, shots),
    approvalLine('decupagem', itemsOf('decupagem', context), [SEQUENCIA, ...shots.map(({ id }) => id)]),
    verdictLine(context),
  ];
  return { pronto: itens.every(({ faltas }) => faltas.length === 0), itens, shots };
}

// How far the paid shots of a Vídeo are: which have a take she can use and which do not.
export function progressOf(context, shots) {
  const ledger = ledgerOf(context.projetoDir);
  const { video } = context;
  const aceitos = shots.filter(({ id }) => acceptedTakeOf(ledger, { alvo: shotTarget(id), video })).map(({ id }) => id);
  return {
    planos: shots.length,
    aceitos: aceitos.length,
    faltam: shots.map(({ id }) => id).filter((id) => !aceitos.includes(id)),
    gasto: spentOn(ledger.tomadas.filter((take) => take.video === video)),
  };
}

export function prontidao(folder, projetoNome, videoNome) {
  const context = contextOf(folder, projetoNome, videoNome);
  if (context.refusal) return { read: false, ...context.refusal };
  const { projeto, tipo, video } = context;
  if (!tem(tipo, 'video-gerado')) return { read: false, reason: semRecurso(tipo, 'video-gerado'), projeto, tipo };
  const { pronto, itens, shots } = readiness(context);
  return {
    read: true, projeto, video, pronto, itens, estimativa: estimateOf(shots, context.ler('geracao')), tomadas: progressOf(context, shots),
  };
}
