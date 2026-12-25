// The rounds of an `animacao` shot (ADR 0034). The Animador 3D draws and never judges; the Crítico de 3D
// judges and never draws; and this file says what comes next, from what is recorded in
// `animacoes/animacoes.json`, so that no clip reaches the Vídeo on anybody's word:
//
// - `realista`: at least two drafts, different from each other, each judged. The clip is drawn from the
//   very files of a draft with no grave point left, and is judged again before it enters the Plano.
// - `explicativa`: one draft, judged; then a new execution, drawn as the clip, and judged.
//
// A wrong fact, size or era keeps a shot out at both levels, whatever the round.
import fs from 'node:fs';
import { REALISTA } from './animacao-plano.mjs';
import { ANIMACOES_REGISTRO } from './layout.mjs';
import { videoPath } from './narracao-estagio.mjs';
import { isObject, readJson } from './valores.mjs';

const REGISTRO_SCHEMA_VERSION = 1;
export const RASCUNHO = 'rascunho';
export const CLIPE = 'clipe';
export const ETAPAS = [RASCUNHO, CLIPE];
export const GRAVE = 'impede';
export const FRACO = 'enfraquece';
export const FATOS = 'fatos';
export const CODES_OF_LOOK = {
  movimento: ['geometria', 'movimento', 'camera', 'ruido'],
  [FATOS]: ['fatos', 'escala', 'fisica', 'tempo', 'leitura'],
  luz: ['material', 'luz', 'composicao', 'cor'],
};
export const OLHARES = Object.keys(CODES_OF_LOOK);
const NOISE = 'ruido';
const FEWEST_REALISTIC_DRAFTS = 2;
export const MOST_ROUNDS = 6;
const ROUNDS_WITH_NO_GAIN = 2;

export const looksNeeded = (nivel) => (nivel === REALISTA ? OLHARES : [FATOS]);

export function readRegistro(dir) {
  const read = readJson(videoPath(dir, ANIMACOES_REGISTRO));
  const listOf = (key) => (Array.isArray(read?.[key]) ? read[key].filter(isObject) : []);
  return { rascunhos: listOf('rascunhos'), criticas: listOf('criticas'), animacoes: listOf('animacoes') };
}

export function addToRegistro(dir, key, entry) {
  const registro = readRegistro(dir);
  fs.writeFileSync(videoPath(dir, ANIMACOES_REGISTRO), `${JSON.stringify({ schemaVersion: REGISTRO_SCHEMA_VERSION, ...registro, [key]: [...registro[key], entry] }, null, 2)}\n`);
}

const isGrave = ({ peso }) => peso === GRAVE;
const isFact = ({ codigo }) => CODES_OF_LOOK[FATOS].includes(codigo);
const uniqueBy = (list, key) => [...new Map(list.map((item) => [item[key], item])).values()];

// Every judgement of one shot, in the order it was made, each with the file it watched.
const judgementsOf = ({ criticas }, cena) => criticas.flatMap(({ olhar, etapa, pontos, naoConferido, cenas }) => cenas
  .filter((judged) => judged.cena === cena)
  .map(({ sha256, execucao }) => ({
    olhar, etapa, sha256, execucao, pontos: pontos.filter((point) => point.cena === cena), naoConferido,
  })));

const latestByLook = (judgements) => uniqueBy(judgements, 'olhar');
const gravesOf = (judgements) => latestByLook(judgements).flatMap(({ pontos }) => pontos.filter(isGrave));

// Who still has to watch a file: every look the level needs, the first time and whenever nobody has a
// grave point standing; in between only the looks that have one, since the others repeat themselves.
function standingOf(file, judgements, { nivel, isFirst }) {
  const own = judgements.filter(({ sha256 }) => sha256 === file.sha256);
  const before = latestByLook(judgements.filter(({ sha256 }) => sha256 !== file.sha256));
  const rejecting = before.filter(({ pontos }) => pontos.some(isGrave)).map(({ olhar }) => olhar);
  const asked = isFirst || rejecting.length === 0 ? looksNeeded(nivel) : rejecting;
  return { olhares: asked.filter((look) => !own.some(({ olhar }) => olhar === look)), graves: gravesOf(own), own };
}

const roundsOf = (judgements) => uniqueBy(judgements, 'execucao').map(({ execucao, etapa }) => ({
  etapa, execucao, graves: gravesOf(judgements.filter((judged) => judged.execucao === execucao && judged.etapa === etapa)).length,
}));

function hasNoGain(rounds) {
  const last = rounds.slice(-(ROUNDS_WITH_NO_GAIN + 1));
  return last.length > ROUNDS_WITH_NO_GAIN && last.slice(1).every(({ graves }, index) => graves >= last[index].graves);
}

function afterRejection(rounds, graves) {
  if (rounds.length < MOST_ROUNDS) return { proximoPasso: 'nova-execucao', ...(hasNoGain(rounds) && { outraAbordagem: true }) };
  return graves.some(isFact) ? { proximoPasso: 'trocar-cena' } : null;
}

function realisticStep({ rascunhos, clips, judgements }) {
  const draft = rascunhos.at(-1);
  if (!draft) return { proximoPasso: 'desenhar-rascunho' };
  const drafts = judgements.filter(({ etapa }) => etapa === RASCUNHO);
  const rounds = roundsOf(drafts);
  const ofDraft = standingOf(draft, judgements, { nivel: REALISTA, isFirst: rascunhos.length === 1 });
  const clip = clips.findLast(({ execucao }) => execucao === draft.execucao);
  if (clip) {
    const { olhares, graves } = standingOf(clip, judgements, { nivel: REALISTA, isFirst: clips.length === 1 });
    if (olhares.length > 0) return { proximoPasso: 'criticar-clipe', arquivo: clip.arquivo, olhares };
    if (graves.length === 0) return { proximoPasso: 'receber', arquivo: clip.arquivo };
    if (graves.every(({ codigo }) => codigo === NOISE)) return { proximoPasso: 'desenhar-clipe', maisAmostras: true };
    return afterRejection(rounds, graves) ?? { proximoPasso: 'receber', arquivo: clip.arquivo, ressalvas: graves };
  }
  if (ofDraft.olhares.length > 0) return { proximoPasso: 'criticar-rascunho', arquivo: draft.arquivo, olhares: ofDraft.olhares };
  if (ofDraft.graves.length > 0) return afterRejection(rounds, ofDraft.graves) ?? { proximoPasso: 'desenhar-clipe', ressalvas: ofDraft.graves };
  return rounds.length < FEWEST_REALISTIC_DRAFTS ? { proximoPasso: 'nova-execucao' } : { proximoPasso: 'desenhar-clipe' };
}

function explanatoryStep({ rascunhos, clips, judgements, nivel }) {
  const draft = rascunhos.at(-1);
  if (!draft) return { proximoPasso: 'desenhar-rascunho' };
  const clip = clips.at(-1);
  if (clip) {
    const { olhares, graves } = standingOf(clip, judgements, { nivel, isFirst: false });
    if (olhares.length > 0) return { proximoPasso: 'criticar-clipe', arquivo: clip.arquivo, olhares };
    if (graves.length === 0) return { proximoPasso: 'receber', arquivo: clip.arquivo };
    return afterRejection(roundsOf(judgements), graves) ?? { proximoPasso: 'receber', arquivo: clip.arquivo, ressalvas: graves };
  }
  const { olhares } = standingOf(draft, judgements, { nivel, isFirst: rascunhos.length === 1 });
  return olhares.length > 0 ? { proximoPasso: 'criticar-rascunho', arquivo: draft.arquivo, olhares } : { proximoPasso: 'desenhar-clipe', novaExecucao: true };
}

// Where a shot stands and what comes next. `registro` holds shots by number and model: a shot that
// took another model starts again.
export function progressOf(registro, { cena, modelo, nivel }) {
  const ofShot = (list) => list.filter((entry) => entry.cena === cena && entry.modelo === modelo);
  const [rascunhos, clips] = [ofShot(registro.rascunhos), ofShot(registro.animacoes)];
  const watched = new Set([...rascunhos, ...clips].map(({ sha256 }) => sha256));
  const judgements = judgementsOf(registro, cena).filter(({ sha256 }) => watched.has(sha256));
  const step = (nivel === REALISTA ? realisticStep : explanatoryStep)({ rascunhos, clips, judgements, nivel });
  return {
    ...step, rodadas: roundsOf(judgements).map(({ etapa, graves }) => ({ etapa, graves })), rascunhos, clips, judgements,
  };
}

// What the Diretor says of a shot that is done: what stayed weak and what nobody could check.
export function reportOf({ judgements, clips }) {
  const ofClip = latestByLook(judgements.filter(({ sha256 }) => sha256 === clips.at(-1)?.sha256));
  return {
    pontosFracos: ofClip.flatMap(({ pontos }) => pontos.filter((point) => !isGrave(point))).map(({ segundo, ponto }) => ({ ...(segundo !== undefined && { segundo }), ponto })),
    naoConferido: [...new Set(ofClip.flatMap(({ naoConferido }) => naoConferido))],
  };
}

export const shownProgress = ({ rascunhos, clips, judgements, ...shown }) => shown;

const judgedExecutions = ({ judgements }) => new Set(judgements.map(({ execucao }) => execucao));

const REFUSALS = {
  'draft-not-judged': 'the Crítico de 3D has not judged the last draft of this shot with every look it needs (olhares): its clip waits for that',
  'draft-not-approved': 'the Crítico de 3D still has a grave point on the last draft of this shot: work every point into a new execution and draw its draft',
  'one-draft-only': 'a realista shot is drawn from its second draft or a later one: work what the Críticos said into a new execution and draw its draft',
  'not-the-judged-draft': 'the scripts, or the words of the shot, changed after the draft the Crítico de 3D approved: draw a draft of them as they are now and have it judged',
  'same-as-draft': 'nothing changed since the Crítico de 3D judged this shot: work its points into a new execution first',
  'clip-rejected': 'the Crítico de 3D rejected the clip of these very scripts: work its points into a new execution first',
};
const refusal = (reason, cena, extra = {}) => ({ reason, cena, message: REFUSALS[reason], ...extra });

// Whether the clip of the edit may be drawn from the shot's scripts as they stand, or why not.
export function clipRefusal(registro, shot, execucao) {
  const progress = progressOf(registro, shot);
  const { cena, nivel } = shot;
  const { proximoPasso, olhares, clips, rascunhos } = progress;
  if (clips.some((clip) => clip.execucao === execucao && gravesOf(progress.judgements.filter(({ sha256 }) => sha256 === clip.sha256)).some(({ codigo }) => codigo !== NOISE)) && !progress.ressalvas) return refusal('clip-rejected', cena);
  if (proximoPasso === 'desenhar-rascunho' || proximoPasso === 'criticar-rascunho') return refusal('draft-not-judged', cena, { olhares: olhares ?? looksNeeded(nivel) });
  if (nivel !== REALISTA) return rascunhos.some((draft) => draft.execucao === execucao) ? refusal('same-as-draft', cena) : null;
  if (rascunhos.at(-1).execucao !== execucao) return refusal('not-the-judged-draft', cena);
  if (proximoPasso === 'trocar-cena') return refusal('draft-not-approved', cena);
  if (proximoPasso === 'nova-execucao') return refusal(progress.rodadas.at(-1).graves > 0 ? 'draft-not-approved' : 'one-draft-only', cena);
  return null;
}

// A draft of an execution that was already judged shows nothing new. One still waiting to be judged is
// answered again, not drawn again.
export function draftAnswer(registro, shot, execucao) {
  const progress = progressOf(registro, shot);
  if (judgedExecutions(progress).has(execucao)) return { refusal: refusal('same-as-draft', shot.cena) };
  const last = progress.rascunhos.at(-1);
  return { before: last?.execucao === execucao ? last : null };
}
