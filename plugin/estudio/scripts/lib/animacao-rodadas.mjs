// The rounds of an `animacao` shot (ADR 0035). The Animador 3D draws and never judges, the Crítico de 3D
// judges and never draws, and this file says what comes next from what `animacoes/animacoes.json` holds,
// so no clip reaches the Vídeo on anybody's word:
//
// - `realista`: at least two drafts, different from each other, each judged. The clip is drawn from the
//   very files of a draft with no grave point left, and is judged again before it enters the Plano.
// - `explicativa`: one draft, judged; then a new execution, drawn as a draft that only its Animador looks
//   at, then as the clip, and judged.
//
// A wrong fact, size or era keeps a shot out at both levels, whatever the round. A whole draft is for a
// judgement (ADR 0036): after one that nobody judged, a `realista` shot shows the stretch that changed
// (`ensaio`) before another whole one is drawn.
import fs from 'node:fs';
import { writeAtomically } from '../../mcp/outputs.mjs';
import { REALISTA } from './animacao-plano.mjs';
import { ANIMACOES_REGISTRO } from './layout.mjs';
import { videoPath } from './narracao-estagio.mjs';
import { isObject, isText, readJson } from './valores.mjs';

const REGISTRO_SCHEMA_VERSION = 1;
export const ETAPA_RASCUNHO = 'rascunho';
export const ETAPA_CLIPE = 'clipe';
export const ETAPAS = [ETAPA_RASCUNHO, ETAPA_CLIPE];
export const GRAVE = 'impede';
export const FRACO = 'enfraquece';
export const FATOS = 'fatos';
const NOISE = 'ruido';
export const CODES_OF_LOOK = {
  movimento: ['geometria', 'movimento', 'camera', NOISE],
  [FATOS]: ['fatos', 'escala', 'fisica', 'tempo', 'leitura'],
  luz: ['material', 'luz', 'composicao', 'cor'],
};
export const looksOf = (nivel) => (nivel === REALISTA ? Object.keys(CODES_OF_LOOK) : [FATOS]);

const FEWEST_REALISTIC_DRAFTS = 2;
const MOST_ROUNDS = 6;
const ROUNDS_WITH_NO_GAIN = 2;
export const SAMPLES_OF_CLIP = [48, 96, 192];
export const samplesAfter = (samples) => SAMPLES_OF_CLIP.find((next) => next > samples) ?? null;

const isDrawing = (entry) => isObject(entry) && [entry.arquivo, entry.sha256, entry.execucao].every(isText);
const isJudgement = (entry) => isObject(entry) && [entry.cenas, entry.pontos].every((list) => Array.isArray(list) && list.every(isObject)) && Array.isArray(entry.naoConferido);
const KEPT = { rascunhos: isDrawing, criticas: isJudgement, animacoes: isDrawing };
// What a Vídeo begun before plugin 0.11.0 does not have: the rehearsals, the stills, and what each run of
// the Animador 3D cost.
const KEPT_SINCE = { ensaios: isObject, provas: isObject, trabalhos: isObject };
const LISTS = { ...KEPT, ...KEPT_SINCE };
const emptyLists = (lists) => Object.fromEntries(Object.keys(lists).map((key) => [key, []]));

// Every draft, judgement and clip of the Vídeo, or {refusal} when the file is there and damaged, so a new
// entry never erases the rounds already paid for.
export function readRegistro(dir) {
  const file = videoPath(dir, ANIMACOES_REGISTRO);
  if (!fs.existsSync(file)) return emptyLists(LISTS);
  const onDisk = readJson(file);
  const read = { ...emptyLists(KEPT_SINCE), ...(isObject(onDisk) && onDisk) };
  const isWhole = Object.entries(LISTS).every(([key, isEntry]) => Array.isArray(read[key]) && read[key].every(isEntry));
  if (!isWhole) return { refusal: { reason: 'invalid-animacoes', message: `${ANIMACOES_REGISTRO} is damaged: it holds what every 3D shot went through, so put back a good copy of it before anything else is drawn or judged` } };
  return Object.fromEntries(Object.keys(LISTS).map((key) => [key, read[key]]));
}

export function addToRegistro(dir, key, entry) {
  const { refusal, ...registro } = readRegistro(dir);
  if (refusal) throw new Error(refusal.message);
  const updated = { schemaVersion: REGISTRO_SCHEMA_VERSION, ...registro, [key]: [...registro[key], entry] };
  writeAtomically(videoPath(dir, ANIMACOES_REGISTRO), `${JSON.stringify(updated, null, 2)}\n`, 'the rounds of the 3D shots');
}

const isGrave = ({ peso }) => peso === GRAVE;
const isFact = ({ codigo }) => CODES_OF_LOOK[FATOS].includes(codigo);
const latestBy = (list, key) => [...new Map(list.map((item) => [item[key], item])).values()];
const pointsOf = (judgements) => latestBy(judgements, 'olhar').flatMap(({ pontos }) => pontos);
const gravesOf = (judgements) => pointsOf(judgements).filter(isGrave);

// Every judgement of one shot, in the order it was made, each with the file it watched.
const judgementsOf = ({ criticas }, cena) => criticas.flatMap(({
  olhar, etapa, pontos, naoConferido, cenas,
}) => cenas.filter((judged) => judged.cena === cena).map(({ sha256, execucao }) => ({
  olhar, etapa, sha256, execucao, pontos: pontos.filter((point) => point.cena === cena), naoConferido,
})));

// Whether a judgement is of this drawing. The same picture may come out of another execution, when only
// what the Plano asks of the shot changed, and then it is judged again.
const isOf = ({ sha256, execucao }) => (judged) => judged.sha256 === sha256 && judged.execucao === execucao;

// Who still has to watch a file. The clip of an execution is watched with every look of its level. A
// draft, or a clip drawn again with more samples, goes back only to the looks that still have a grave
// point, since the others repeat what they said; with no grave point standing, to all of them.
function standingOf(drawing, { judgements, nivel, needsEveryLook = false }) {
  const own = judgements.filter(isOf(drawing));
  const before = latestBy(judgements.filter((judged) => !isOf(drawing)(judged)), 'olhar');
  const isOwed = (look) => before.find(({ olhar }) => olhar === look)?.pontos.some(isGrave) ?? true;
  const owed = looksOf(nivel).filter(isOwed);
  const asked = needsEveryLook || owed.length === 0 ? looksOf(nivel) : owed;
  return { olhares: asked.filter((look) => !own.some(({ olhar }) => olhar === look)), graves: gravesOf(own) };
}

// One round for each execution judged, and one more for the clip drawn from a judged draft.
const roundsOf = (judgements) => [...Map.groupBy(judgements, ({ etapa, execucao }) => `${etapa} ${execucao}`).values()]
  .map((round) => ({ etapa: round[0].etapa, graves: gravesOf(round).length }));

function hasNoGain(rounds) {
  const last = rounds.slice(-(ROUNDS_WITH_NO_GAIN + 1));
  return last.length > ROUNDS_WITH_NO_GAIN && last.slice(1).every(({ graves }, index) => graves >= last[index].graves);
}

// After the last round a shot with only defects of finish goes on with them said (`ressalvas`); one that
// says something false never does.
function afterRejection({ rounds, graves, desenhar, goOn }) {
  if (rounds.length < MOST_ROUNDS) return { proximoPasso: 'nova-execucao', desenhar, ...(hasNoGain(rounds) && { outraAbordagem: true }) };
  return graves.some(isFact) ? { proximoPasso: 'trocar-cena' } : { ...goOn, ressalvas: graves };
}

function stepOfClip(clip, { standing: { olhares, graves }, rounds, desenhar }) {
  const { arquivo, amostras } = clip;
  if (olhares.length > 0) return { proximoPasso: 'criticar-clipe', arquivo, olhares };
  if (graves.length === 0) return { proximoPasso: 'receber', arquivo };
  const moreSamples = samplesAfter(amostras);
  if (moreSamples && graves.every(({ codigo }) => codigo === NOISE)) return { proximoPasso: 'desenhar-clipe', amostras: moreSamples };
  return afterRejection({ rounds, graves, desenhar, goOn: { proximoPasso: 'receber', arquivo } });
}

const isFirstOfItsExecution = (clip, clips) => clips.find(({ execucao }) => execucao === clip.execucao) === clip;
const standingOfClip = (clip, { clips, judgements, nivel }) => standingOf(clip, { judgements, nivel, needsEveryLook: isFirstOfItsExecution(clip, clips) });

// The judgements made since the last clip that was let through, `current` apart: a note of hers on a
// finished shot starts the count of its rounds again.
function sinceLetThrough({ clips, judgements, nivel }, current, roundsIn) {
  let from = 0;
  for (const clip of clips.filter(({ execucao }) => execucao !== current?.execucao)) {
    const heard = judgements.slice(0, judgements.findLastIndex(isOf(clip)) + 1);
    const { olhares, graves } = standingOfClip(clip, { clips, judgements: heard, nivel });
    const wentOnWeak = roundsIn(heard.slice(from)).length >= MOST_ROUNDS && !graves.some(isFact);
    if (olhares.length === 0 && (graves.length === 0 || wentOnWeak)) from = heard.length;
  }
  return judgements.slice(from);
}

const draftRounds = (judgements) => roundsOf(judgements.filter(({ etapa }) => etapa === ETAPA_RASCUNHO));

function realisticStep(shot) {
  const {
    rascunhos, clips, judgements, nivel,
  } = shot;
  const draft = rascunhos.at(-1);
  const clip = clips.findLast(({ execucao }) => execucao === draft.execucao);
  const rounds = draftRounds(sinceLetThrough(shot, clip, draftRounds));
  if (clip) return stepOfClip(clip, { standing: standingOfClip(clip, shot), rounds, desenhar: ETAPA_RASCUNHO });
  const { olhares, graves } = standingOf(draft, { judgements, nivel });
  if (olhares.length > 0) return { proximoPasso: 'criticar-rascunho', arquivo: draft.arquivo, olhares };
  if (graves.length > 0) return afterRejection({ rounds, graves, desenhar: ETAPA_RASCUNHO, goOn: { proximoPasso: 'desenhar-clipe' } });
  return draftRounds(judgements).length < FEWEST_REALISTIC_DRAFTS ? { proximoPasso: 'nova-execucao', desenhar: ETAPA_RASCUNHO } : { proximoPasso: 'desenhar-clipe' };
}

function explanatoryStep(shot) {
  const {
    rascunhos, clips, judgements, nivel,
  } = shot;
  const clip = clips.at(-1);
  if (clip) {
    const rounds = roundsOf(sinceLetThrough(shot, clip, roundsOf));
    return stepOfClip(clip, { standing: standingOfClip(clip, shot), rounds, desenhar: ETAPA_CLIPE });
  }
  // One judged draft is enough: the ones after it are the Animador's own look before the clip.
  const owedBy = (draft) => standingOf(draft, { judgements, nivel }).olhares;
  if (rascunhos.some((draft) => owedBy(draft).length === 0)) return { proximoPasso: 'nova-execucao', desenhar: ETAPA_CLIPE };
  const draft = rascunhos.at(-1);
  return { proximoPasso: 'criticar-rascunho', arquivo: draft.arquivo, olhares: owedBy(draft) };
}

// Where a shot stands and what comes next. A shot that takes another model starts again.
export function progressOf(registro, { cena, modelo, nivel }) {
  const ofShot = (list) => list.filter((entry) => entry.cena === cena && entry.modelo === modelo && entry.nivel === nivel);
  const [rascunhos, clips] = [ofShot(registro.rascunhos), ofShot(registro.animacoes)];
  const judgements = judgementsOf(registro, cena).filter((judged) => [...rascunhos, ...clips].some((drawing) => isOf(drawing)(judged)));
  const stepOf = nivel === REALISTA ? realisticStep : explanatoryStep;
  return {
    passo: rascunhos.length === 0 ? { proximoPasso: 'desenhar-rascunho' } : stepOf({
      rascunhos, clips, judgements, nivel,
    }),
    rodadas: roundsOf(judgements),
    rascunhos,
    clips,
    judgements,
  };
}

// The last thing drawn whole of a shot, its own draft before a clip included.
export const lastDrawingOf = ({ rascunhos, clips }) => [...rascunhos, ...clips].sort((one, other) => (one.feitaEm ?? '').localeCompare(other.feitaEm ?? '')).at(-1);

// What each look said last, which is what this drawing had to cure. What was said of the same execution is
// left out: nothing changed since, so no measure of it can have.
export const standingPointsOf = ({ judgements }, { execucao } = {}) => latestBy(judgements, 'olhar').filter((judged) => judged.execucao !== execucao).flatMap(({ pontos }) => pontos);
// Every point of a look on the drawings before this one, in the order they were made.
export const earlierPointsOf = ({ judgements }, drawing, olhar) => judgements.filter((judged) => judged.olhar === olhar && !isOf(drawing)(judged)).flatMap(({ pontos }) => pontos);

const plainPoint = ({ segundo, ponto }) => ({ ...(segundo !== undefined && { segundo }), ponto });

// What was said last of a clip, whatever its samples.
export const pointsOfClip = ({ judgements }, { execucao }) => pointsOf(judgements.filter((judged) => judged.etapa === ETAPA_CLIPE && judged.execucao === execucao));

// What the Diretor says of a finished clip: what stayed weak, and what nobody could check. A clip drawn
// again with more samples was watched only by the look that saw the noise, so what the others said of the
// clip before it, drawn from the same scripts, still holds.
export function reportOf({ judgements }, { execucao }) {
  const own = latestBy(judgements.filter((judged) => judged.etapa === ETAPA_CLIPE && judged.execucao === execucao), 'olhar');
  return { pontosFracos: pointsOf(own).map(plainPoint), naoConferido: [...new Set(own.flatMap(({ naoConferido }) => naoConferido))] };
}

const REFUSALS = {
  'draft-not-judged': 'the clip waits for its draft: draw the draft of this shot (rascunho) and have the Crítico de 3D judge it with every look in olhares',
  'draft-not-approved': 'the Crítico de 3D still has a grave point on the last draft of this shot: work every point into a new execution and draw its draft',
  'one-draft-only': 'a realista shot is drawn from its second draft or a later one: work what the Crítico de 3D said into a new execution and draw its draft',
  'not-the-judged-draft': 'the scripts, or the words of the shot, changed after the draft the Crítico de 3D judged: draw a draft of them as they are now and have it judged',
  'same-as-draft': 'nothing changed since the draft of this shot was judged: work the points of the Crítico de 3D into a new execution first',
  'draft-first': 'the clip of a maquette takes many times longer than its draft: draw the draft of these scripts (rascunho), look at the whole movement, and ask for the clip when nothing is left to change',
  'rehearse-first': 'nobody judged the last whole draft of this shot, and another one would take as long: draw only the stretch that changed with these scripts (ensaio), and the whole draft when it is the one to be judged',
  'clip-rejected': 'the Crítico de 3D rejected the clip of these very scripts: work its points into a new execution first',
  'rounds-spent': `after ${MOST_ROUNDS} rounds this shot still says something false: give it another look in the Plano`,
};
const refusalOf = (reason, { cena }, extra = {}) => ({ reason, cena, message: REFUSALS[reason], ...extra });

// Why the clip of the edit may not be drawn from the shot's scripts as they stand, or null.
export function clipRefusal(registro, shot, execucao) {
  const {
    passo: { proximoPasso, olhares }, rodadas, rascunhos, clips, judgements,
  } = progressOf(registro, shot);
  const refuse = (reason, extra) => refusalOf(reason, shot, extra);
  const isSame = (entry) => entry?.execucao === execucao;
  if (proximoPasso === 'trocar-cena') return refuse('rounds-spent');
  if (proximoPasso === 'desenhar-rascunho' || proximoPasso === 'criticar-rascunho') return refuse('draft-not-judged', { olhares: olhares ?? looksOf(shot.nivel) });
  if (shot.nivel === REALISTA && !isSame(rascunhos.at(-1))) return refuse('not-the-judged-draft');
  if (shot.nivel !== REALISTA && judgements.some((judged) => judged.etapa === ETAPA_RASCUNHO && isSame(judged))) return refuse('same-as-draft');
  if (shot.nivel !== REALISTA && ![...rascunhos, ...clips].some(isSame)) return refuse('draft-first');
  if (proximoPasso !== 'nova-execucao') return null;
  if (isSame(clips.at(-1))) return refuse('clip-rejected');
  if (shot.nivel !== REALISTA) return null;
  return refuse(rodadas.at(-1).graves > 0 ? 'draft-not-approved' : 'one-draft-only');
}

// Why a whole draft would show nothing new, or what a rehearsal shows in a fraction of the time, or null.
export function draftRefusal(registro, shot, execucao) {
  const { passo, judgements, rascunhos } = progressOf(registro, shot);
  if (passo.proximoPasso === 'trocar-cena') return refusalOf('rounds-spent', shot);
  if (judgements.some((judged) => judged.execucao === execucao)) return refusalOf('same-as-draft', shot);
  const last = rascunhos.at(-1);
  const isUnjudged = last !== undefined && last.execucao !== execucao && !judgements.some(isOf(last));
  const isRehearsed = registro.ensaios?.some((entry) => entry.cena === shot.cena && entry.execucao === execucao);
  return shot.nivel === REALISTA && isUnjudged && !isRehearsed ? refusalOf('rehearse-first', shot) : null;
}
