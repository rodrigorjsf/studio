import fs from 'node:fs';
import path from 'node:path';
import { FOOTAGE_RECORDS, clipSizeRefusal, footageRefusals } from '../scripts/lib/filmagens.mjs';
import { footageOrder, recordabilityRefusal, searchOrder } from '../scripts/lib/licencas.mjs';
import { NOTHING_FOUND, SHOT_MEDIA } from '../scripts/lib/lista.mjs';
import { isHttpUrl } from '../scripts/lib/valores.mjs';
import { sha256Of } from './file-hash.mjs';
import { outputWithoutKeys } from './keyless-program.mjs';

const DECODE_TIMEOUT_MS = 600000;
const PROBE_TIMEOUT_MS = 60000;
const MILLISECONDS = 1000;

const problem = (cena, code, message, details = {}) => ({
  cena, problem: code, message, ...details,
});

const problemOf = (cena, { reason, message, ...details }) => problem(cena, reason, message, details);

const decodes = async (ffmpeg, file, environment) => (await outputWithoutKeys(
  ffmpeg,
  ['-v', 'error', '-xerror', '-nostdin', '-i', file, '-map', '0:v:0', '-f', 'null', '-'],
  { environment, timeoutMs: DECODE_TIMEOUT_MS },
)).code === 0;

async function pictureOf(ffprobe, file, environment) {
  const probe = await outputWithoutKeys(
    ffprobe,
    ['-v', 'error', '-count_packets', '-select_streams', 'v:0', '-show_entries', 'stream=nb_read_packets,duration,width,height:format=duration', '-of', 'json', file],
    { environment, timeoutMs: PROBE_TIMEOUT_MS },
  );
  try {
    const { streams = [], format = {} } = JSON.parse(probe.stdout.toString('utf8'));
    const seconds = Number(streams[0]?.duration ?? format.duration);
    const packets = Number(streams[0]?.nb_read_packets);
    return packets > 0 && seconds > 0 ? {
      isClip: packets > 1, seconds, largura: Number(streams[0].width), altura: Number(streams[0].height),
    } : null;
  } catch {
    return null;
  }
}

const inMilliseconds = (seconds) => Math.round(seconds * MILLISECONDS);

const isFileNameInFolder = (name) => name === path.basename(name) && !name.includes('\\') && !name.startsWith('.');

// What the clip is and who filmed it (`filmagem`) has checks of its own.
const licenceProblem = ({ filmagem, ...entry }) => {
  const refusal = SHOT_MEDIA.includes(entry.tipo)
    ? recordabilityRefusal(entry)
    : { reason: 'invalid-request', message: `tipo must be one of: ${SHOT_MEDIA.join(', ')}` };
  return refusal ? [problemOf(entry.cena, refusal)] : [];
};

async function fileProblems(entry, shot, { folder, programs, environment }) {
  const { cena, arquivo } = entry;
  if (typeof arquivo !== 'string') return { problems: [] };
  const file = path.join(folder, arquivo);
  if (!isFileNameInFolder(arquivo) || fs.lstatSync(file, { throwIfNoEntry: false })?.isFile() !== true) {
    return { problems: [problem(cena, 'file-missing', `arquivo ${JSON.stringify(arquivo)} is not a file directly in the work folder`)] };
  }
  if (!await decodes(programs.ffmpeg, file, environment)) {
    return { file, problems: [problem(cena, 'file-not-decoded', `${arquivo} does not decode as ${entry.tipo === 'video' ? 'a video' : 'an image or a video'}`)] };
  }
  const picture = await pictureOf(programs.ffprobe, file, environment);
  if (!picture) return { file, problems: [problem(cena, 'file-not-decoded', `the picture of ${arquivo} could not be measured`)] };
  if (picture.isClip !== (entry.tipo === 'video')) {
    return { file, problems: [problem(cena, 'tipo-mismatch', `tipo is ${entry.tipo}, but ${arquivo} is ${picture.isClip ? 'a clip' : 'a single picture'}`)] };
  }
  return { file, problems: picture.isClip ? clipProblems(entry, picture, shot) : [] };
}

function clipProblems({ cena, arquivo, filmagem }, picture, shot) {
  const problems = [];
  const shotSeconds = shot.fim - shot.inicio;
  if (inMilliseconds(picture.seconds) < inMilliseconds(shotSeconds)) {
    problems.push(problem(cena, 'clip-too-short', `the clip ${arquivo} lasts ${picture.seconds.toFixed(2)} s and the shot lasts ${shotSeconds.toFixed(2)} s`, { duracao: picture.seconds, duracaoDoPlano: shotSeconds }));
  }
  const small = clipSizeRefusal(picture, filmagem?.registro);
  if (small) problems.push(problemOf(cena, small));
  return problems;
}

function structureProblems(shots, lista) {
  const answers = Map.groupBy(lista, (entry) => entry.cena);
  const asked = new Set(shots.map((shot) => shot.cena));
  const problems = [];
  for (const cena of asked) {
    const count = answers.get(cena)?.length ?? 0;
    if (count === 0) problems.push(problem(cena, 'unanswered', 'the Lista has no entry for this shot'));
    if (count > 1) problems.push(problem(cena, 'answered-twice', `the Lista answers this shot ${count} times`));
  }
  for (const cena of answers.keys()) {
    if (!asked.has(cena)) problems.push(problem(cena, 'not-asked', 'the run did not ask for this shot, so the Lista must not answer it'));
  }
  return problems;
}

function sharedFileProblems(hashed) {
  const cenasOf = Map.groupBy(hashed, ({ hash }) => hash);
  return hashed.flatMap(({ cena, hash }) => {
    const others = [...new Set(cenasOf.get(hash).map((other) => other.cena))].filter((other) => other !== cena);
    return others.length === 0 ? [] : [problem(cena, 'file-shared', `the file of this shot also answers cena ${others.join(', ')}`, { outras: others })];
  });
}

function searchProblem(cena, order, attempts, { code, what }) {
  const tried = [...new Set(attempts.map((attempt) => attempt?.fonte))].filter((source) => order.includes(source));
  const left = order.filter((source) => !tried.includes(source));
  if (left.length > 0) return [problem(cena, code, `${what} was tried for: search ${left.join(', ')}, in this order, then answer the file found or add each one to tentativas`, { fontes: left })];
  if (tried.every((source, index) => source === order[index])) return [];
  return [problem(cena, 'sources-out-of-order', `every source is searched in the order of the shot: search again ${order.join(', ')}, in this order, stop at the first file that fits, and list tentativas in the order you searched`, { fontes: order })];
}

const attemptsOf = ({ tentativas }) => (Array.isArray(tentativas) ? tentativas : []);

// A shot that asks for a clip and is answered with anything else lists the footage sources tried
// for it, so a photograph never takes its place before a clip was looked for.
function clipSearchProblem(entry, shot) {
  if (shot.midia !== 'video' || entry.tipo === 'video') return [];
  return searchProblem(entry.cena, footageOrder(shot.fonte), attemptsOf(entry).filter((attempt) => attempt?.midia === 'video'), {
    code: 'clip-not-searched', what: 'the shot asks for a clip, so a photograph or nenhum is only for one every source of footage (tentativas with midia video)',
  });
}

function photographSearchProblem(entry, shot) {
  const attempts = attemptsOf(entry).filter((attempt) => shot.midia !== 'video' || attempt?.midia !== 'video');
  return searchProblem(entry.cena, searchOrder(shot.fonte), attempts, {
    code: 'sources-not-searched', what: 'nenhum is only for a shot every source of the catalogue',
  });
}

const pageKey = (url) => {
  const { hostname, pathname, search } = new URL(url);
  return `${hostname}${pathname}${search}`.replace(/\/$/, '').toLowerCase();
};

const isIllustration = ({ tipo, filmagem, urls }) => tipo === 'video' && filmagem?.registro === FOOTAGE_RECORDS[1] && isHttpUrl(urls?.pagina);

function repeatedClipProblems(found, clipsShown) {
  const illustrations = found.filter(isIllustration);
  return illustrations.flatMap(({ cena, urls: { pagina } }) => {
    const samePage = (other) => pageKey(other) === pageKey(pagina);
    const shown = clipsShown.find((clip) => samePage(clip.pagina) && (clip.mesmoVideo ? clip.onde !== `cena ${cena}` : !clip.mesmaFamilia));
    const twin = illustrations.find((other) => other.cena !== cena && samePage(other.urls.pagina));
    const where = shown ? `${shown.video}, ${shown.onde}` : twin && `cena ${twin.cena} of this Lista`;
    return where ? [problem(cena, 'clip-already-shown', `the channel already shows this footage (${where}): find another clip, since an illustration is never repeated`, { pagina })] : [];
  });
}

const footageProblems = (entry, shot) => (entry.tipo === 'video' ? footageRefusals(entry, shot).map((refusal) => problemOf(entry.cena, refusal)) : []);

export async function listaProblems({
  shots, lista, folder, programs, environment, clipsShown = [],
}) {
  const problems = structureProblems(shots, lista);
  const shotOf = new Map(shots.map((shot) => [shot.cena, shot]));
  const hashed = [];
  for (const entry of lista.filter((candidate) => candidate.status === NOTHING_FOUND && shotOf.has(candidate.cena))) {
    const shot = shotOf.get(entry.cena);
    problems.push(...clipSearchProblem(entry, shot), ...photographSearchProblem(entry, shot));
  }
  const found = lista.filter((candidate) => candidate.status === 'encontrado' && shotOf.has(candidate.cena));
  for (const entry of found) {
    const shot = shotOf.get(entry.cena);
    const checked = await fileProblems(entry, shot, { folder, programs, environment });
    problems.push(...licenceProblem(entry), ...footageProblems(entry, shot), ...clipSearchProblem(entry, shot), ...checked.problems);
    if (checked.file) hashed.push({ cena: entry.cena, hash: sha256Of(checked.file) });
  }
  problems.push(...sharedFileProblems(hashed), ...repeatedClipProblems(found, clipsShown));
  return problems.sort((first, second) => first.cena - second.cena);
}
