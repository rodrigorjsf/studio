// `limpar-publicado`: frees the disk after a Vídeo is published. It deletes files for good, so it
// always runs twice: first without `confirmar`, which deletes nothing and answers the list, the total
// and a `confirmacao` code; then with that code, which deletes that list and no other. A list that
// changed in between is refused and shown again.
//
// What leaves and when is in limpeza-arquivos.mjs and limpeza-etapas.mjs. Before anything is deleted
// the images are drawn on one small sheet and `limpeza.json` is written with every file, so the
// history stays: scripts, sources, prompts, credits, costs, verdicts, captions and thumbnails are
// never on the list.
//
// Input: {"etapas": ["rascunhos", "midias", "final"], "confirmar": "<confirmacao>", "autorizadoPor": "ela" | "estudio", "noArConfirmado": true}
import fs from 'node:fs';
import path from 'node:path';
import { jsonDigestOf, sha256Of } from '../../mcp/file-hash.mjs';
import { writeAtomically } from '../../mcp/outputs.mjs';
import { estado } from './estado.mjs';
import { COLUMNS, drawImageSheet } from './folha-de-imagens.mjs';
import { ENTREGA, LIMPEZA, folhaDeImagensOf } from './layout.mjs';
import {
  ETAPAS, FINAL, GRUPOS, RASCUNHOS, hasSomethingToClean, isMainVideo, mediaToClean,
} from './limpeza-arquivos.mjs';
import { recordedVideosOf, releasedOf, stagesOf } from './limpeza-etapas.mjs';
import { cleanedNamesIn, readCleanings } from './limpeza-registro.mjs';
import { usesIn } from './limpeza-usos.mjs';
import { insideWslDisk } from './navegador.mjs';
import { FORA_DO_AR, NO_AR, onAirOf } from './no-ar.mjs';
import { LIMPEZA_AUTOMATICA } from './perfil.mjs';
import { works } from './programa.mjs';
import {
  isObject, isText, nowOf, parseJsonObject,
} from './valores.mjs';
import { findVideo, readVideoRecord } from './video.mjs';

const SCHEMA_VERSION = 1;
const INPUTS = ['etapas', 'confirmar', 'autorizadoPor', 'noArConfirmado'];
const HER = 'ela';
const THE_STUDIO = 'estudio';
const LARGEST_SHOWN = 8;
const FOLDER_LEVELS = 2;

function inputProblem(input) {
  const unknown = Object.keys(input).find((key) => !INPUTS.includes(key));
  if (unknown) return `${unknown} is not an input of this command (${INPUTS.join(', ')})`;
  const { etapas, confirmar, autorizadoPor, noArConfirmado } = input;
  if (etapas !== undefined && !(Array.isArray(etapas) && etapas.length > 0 && etapas.every((etapa) => ETAPAS.includes(etapa)))) {
    return `etapas must be a list with at least one of ${ETAPAS.join(', ')}`;
  }
  if (confirmar === undefined) {
    return autorizadoPor === undefined && noArConfirmado === undefined ? null : 'autorizadoPor and noArConfirmado go with confirmar, the code of the list that was shown';
  }
  if (!isText(confirmar)) return 'confirmar must be the confirmacao of the list that was shown';
  if (![HER, THE_STUDIO].includes(autorizadoPor)) return `autorizadoPor must be "${HER}" (she said yes to this list) or "${THE_STUDIO}" (her Perfil lets the studio clean by itself)`;
  if (noArConfirmado !== undefined && noArConfirmado !== true) return 'noArConfirmado is true when she said the Vídeo is on air, or absent';
  return noArConfirmado && autorizadoPor !== HER ? 'noArConfirmado is her word, so it goes only with autorizadoPor "ela"' : null;
}

function readRequest(text) {
  if (text === undefined) return { input: {} };
  const { value, problem } = parseJsonObject(text, INPUTS.join(', '));
  const message = problem ?? inputProblem(value);
  return message ? { problem: message } : { input: value };
}

const bytesOf = (files) => files.reduce((sum, { bytes }) => sum + bytes, 0);
const sizeOf = (files) => ({ arquivos: files.length, bytes: bytesOf(files) });
const folderOf = ({ arquivo }) => arquivo.split('/').slice(0, -1).slice(0, FOLDER_LEVELS).join('/') || '.';

function byKey(files, keyOf) {
  const groups = new Map();
  for (const file of files) {
    const key = keyOf(file);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(file);
  }
  return [...groups];
}

const foldersOf = (files) => byKey(files, folderOf)
  .map(([pasta, inside]) => ({ pasta, ...sizeOf(inside) }))
  .sort((a, b) => b.bytes - a.bytes);

const groupsOf = (files) => Object.entries(GRUPOS).flatMap(([grupo, { etapa, descricao }]) => {
  const inside = files.filter((file) => file.grupo === grupo);
  if (inside.length === 0) return [];
  return [{
    grupo,
    etapa,
    descricao,
    ...sizeOf(inside),
    pastas: foldersOf(inside),
    maiores: [...inside].sort((a, b) => b.bytes - a.bytes).slice(0, LARGEST_SHOWN).map(({ arquivo, bytes }) => ({ arquivo, bytes })),
  }];
});

const holdsShown = (files) => byKey(files, ({ motivo, usadoPor }) => JSON.stringify([motivo, usadoPor ?? null])).map(([, inside]) => ({
  motivo: inside[0].motivo, ...(inside[0].usadoPor && { usadoPor: inside[0].usadoPor }), ...sizeOf(inside), pastas: foldersOf(inside),
}));

const keptBySheet = (limpezas) => new Set(limpezas.flatMap(({ mantidos }) => (Array.isArray(mantidos) ? mantidos.filter(isObject) : [])).map(({ arquivo }) => arquivo));

const finalIsGone = (dir) => cleanedNamesIn(dir, ENTREGA).some(isMainVideo);

// What keeps a file of this Vídeo on disk whatever the stage: the same rules for the list and for `estado`.
const protectionsOf = ({ dir, record, descartado, limpezas }, usedBy) => ({
  usedBy,
  kept: keptBySheet(limpezas),
  miniatura: record.miniatura,
  finalIsGone: descartado || finalIsGone(dir),
});

function plannedOf(folder, found, input, now) {
  const videos = recordedVideosOf(path.resolve(found.dir, '..', '..'));
  const { reason, extra, stages, descartado, link } = stagesOf(found, videos, now);
  if (reason) return { reason, extra };
  const { limpezas, problem } = readCleanings(found.dir);
  if (problem) return { reason: 'invalid-record', extra: { message: problem } };
  const released = releasedOf(stages);
  const early = (input.etapas ?? []).find((etapa) => !released.includes(etapa));
  if (early) {
    const { liberada, ...waiting } = stages.find(({ etapa }) => etapa === early) ?? { etapa: early, motivo: 'never-delivered' };
    return { reason: 'stage-not-released', extra: { espera: waiting } };
  }
  const chosen = input.etapas ?? released;
  const lists = mediaToClean({
    dir: found.dir, stages: chosen, ...protectionsOf({ ...found, descartado, limpezas }, usesIn(folder, now)(found)),
  });
  const confirmacao = jsonDigestOf([found.projeto, found.video, lists.sai.map(({ arquivo, bytes, modificadoEm }) => [arquivo, bytes, modificadoEm])]).slice(0, 16);
  return {
    stages, chosen, lists, confirmacao, limpezas, descartado, link,
  };
}

const waitingShown = (stages, files) => stages
  .filter(({ etapa, liberada }) => !liberada || files.some((file) => file.etapa === etapa))
  .map(({ liberada, ...stage }) => ({ ...stage, ...(liberada && { motivo: 'not-asked' }), ...sizeOf(files.filter(({ etapa }) => etapa === stage.etapa)) }));

const reportOf = (folder, { stages, chosen, lists, confirmacao, descartado }, noAr) => ({
  descartado,
  noAr,
  etapas: chosen,
  sai: { ...sizeOf(lists.sai), grupos: groupsOf(lists.sai) },
  espera: waitingShown(stages, lists.espera),
  retidos: holdsShown(lists.retidos),
  naoReconhecidos: foldersOf(lists.desconhecidos),
  confirmacao: lists.sai.length > 0 ? confirmacao : null,
  discoDoWsl: insideWslDisk(folder),
});

const DAY_ALONE = /^\d{4}-\d{2}-\d{2}$/;
const localDayOf = (moment) => {
  const date = new Date(moment);
  return [date.getFullYear(), date.getMonth() + 1, date.getDate()].map((part) => String(part).padStart(2, '0')).join('-');
};
// A date with no time may be any moment of its day, so it is older only when her yes came on a later day.
const cameBefore = (publicadoEm, moment) => (DAY_ALONE.test(publicadoEm) ? publicadoEm < localDayOf(moment) : Date.parse(publicadoEm) < Date.parse(moment));

// Her standing yes is for the Vídeos she publishes from then on. An older one is covered only after
// she said yes to a cleanup of its own.
const isOlderThanHerYes = ({ publicadoEm }, limpezas, desde) => !limpezas.some(({ autorizadoPor }) => autorizadoPor === HER)
  && (desde === null || cameBefore(publicadoEm, desde));

function authorityRefusal(folder, input, { record }, { lists, limpezas, descartado }) {
  if (input.autorizadoPor === HER) return null;
  const { perfil } = estado(folder);
  if (perfil?.limpeza !== LIMPEZA_AUTOMATICA) return 'not-authorized';
  // Nothing of a discarded Short went out, so its versions exist nowhere else.
  if (descartado) return 'discarded-needs-her-word';
  if (isOlderThanHerYes(record, limpezas, perfil.limpezaDesde)) return 'older-needs-her-word';
  return lists.sai.some(({ etapa }) => etapa === FINAL) ? 'final-needs-her-word' : null;
}

const recordFile = (dir) => path.join(dir, LIMPEZA);
const writeRecord = (dir, limpezas) => writeAtomically(recordFile(dir), `${JSON.stringify({ schemaVersion: SCHEMA_VERSION, limpezas }, null, 2)}\n`, 'the record of the cleanup');

const recorded = ({ arquivo, grupo, bytes, caminho, etapa }) => ({
  arquivo, grupo, bytes, ...(etapa !== RASCUNHOS && { sha256: sha256Of(caminho) }),
});

// Deletes the listed file only while it is still the regular file that was listed.
function deleteListed({ arquivo, caminho, bytes, modificadoEm }) {
  try {
    const now = fs.lstatSync(caminho);
    if (!now.isFile() || now.size !== bytes || Math.trunc(now.mtimeMs) !== modificadoEm) return { arquivo, motivo: 'changed' };
    fs.rmSync(caminho);
    return null;
  } catch (error) {
    return error.code === 'ENOENT' ? null : { arquivo, motivo: error.code ?? error.message };
  }
}

// An earlier sheet is the only picture of images already deleted, so a new one never takes its name.
function nextSheetOf(dir) {
  let number = 1;
  while (fs.existsSync(path.join(dir, folhaDeImagensOf(number)))) number += 1;
  return folhaDeImagensOf(number);
}

async function sheetFor(dir, ffmpeg, images) {
  if (images.length === 0) return { mantidos: [] };
  const arquivo = nextSheetOf(dir);
  const { ordem, semQuadro, problem } = await drawImageSheet(ffmpeg, images, path.join(dir, arquivo));
  if (problem) return { problem };
  return {
    folhaDeImagens: ordem.length > 0 ? { arquivo, colunas: COLUMNS, ordem } : null,
    mantidos: semQuadro.map((name) => ({ arquivo: name, motivo: 'not-on-the-sheet' })),
  };
}

async function clean({ dir }, ffmpeg, input, plan, noAr, planNow) {
  const images = plan.lists.sai.filter(({ grupo }) => grupo === 'imagens');
  if (images.length > 0 && !works(ffmpeg, '-version')) return { reason: 'no-ffmpeg' };
  const sheet = await sheetFor(dir, ffmpeg, images);
  if (sheet.problem) return { reason: 'sheet-failed', extra: { message: sheet.problem } };
  // Drawing takes minutes: a file another Vídeo came to use meanwhile is no longer free to go.
  const current = planNow();
  if (current.confirmacao !== plan.confirmacao) {
    if (sheet.folhaDeImagens) fs.rmSync(path.join(dir, sheet.folhaDeImagens.arquivo), { force: true });
    return { changed: current };
  }
  const kept = new Set(sheet.mantidos.map(({ arquivo }) => arquivo));
  const leaving = plan.lists.sai.filter(({ arquivo }) => !kept.has(arquivo));

  const entry = {
    iniciadaEm: nowOf().toISOString(),
    concluidaEm: null,
    autorizadoPor: input.autorizadoPor,
    noAr: input.noArConfirmado && noAr.situacao !== NO_AR ? { ...noAr, confirmadoPor: HER } : noAr,
    etapas: plan.chosen,
    bytes: bytesOf(leaving),
    ...(sheet.folhaDeImagens && { folhaDeImagens: sheet.folhaDeImagens }),
    mantidos: sheet.mantidos,
    falhas: [],
    arquivos: leaving.map(recorded),
  };
  writeRecord(dir, [...plan.limpezas, entry]);
  const falhas = leaving.map(deleteListed).filter(Boolean);
  const failed = new Set(falhas.map(({ arquivo }) => arquivo));
  const gone = leaving.filter(({ arquivo }) => !failed.has(arquivo));
  writeRecord(dir, [...plan.limpezas, {
    ...entry, concluidaEm: nowOf().toISOString(), bytes: bytesOf(gone), falhas, arquivos: entry.arquivos.filter(({ arquivo }) => !failed.has(arquivo)),
  }]);
  return {
    apagados: { ...sizeOf(gone), grupos: groupsOf(gone).map(({ pastas, maiores, ...group }) => group) },
    folhaDeImagens: sheet.folhaDeImagens?.arquivo ?? null,
    mantidos: sheet.mantidos,
    falhas,
    registro: LIMPEZA,
  };
}

export async function limparPublicado(folder, projetoNome, videoNome, ffmpeg, inputText) {
  const { input, problem } = readRequest(inputText);
  if (problem) return { cleaned: false, reason: 'invalid-input', message: problem };
  const located = findVideo(folder, projetoNome, videoNome);
  if (located.refusal) return { cleaned: false, ...located.refusal };
  const { projeto, video } = located;
  const refuse = (reason, extra = {}) => ({
    cleaned: false, reason, projeto, video, ...extra,
  });
  const { record, refusal } = readVideoRecord(located);
  if (refusal) return { cleaned: false, ...refusal };
  const found = { ...located, record };
  const planNow = () => plannedOf(folder, found, input, nowOf());
  const plan = planNow();
  if (plan.reason) return refuse(plan.reason, plan.extra);
  const noAr = await onAirOf(plan.link);
  if (noAr.situacao === FORA_DO_AR) return refuse('not-on-air', { url: plan.link, noAr });

  const report = reportOf(folder, plan, noAr);
  if (input.confirmar === undefined) return { cleaned: false, simulacao: true, projeto, video, ...report };
  if (plan.lists.sai.length === 0) return refuse('nothing-to-clean', report);
  if (input.confirmar !== plan.confirmacao) return refuse('list-changed', report);
  if (noAr.situacao !== NO_AR && !input.noArConfirmado) return refuse('on-air-unverified', { url: plan.link, noAr });
  const notAllowed = authorityRefusal(folder, input, found, plan);
  if (notAllowed) return refuse(notAllowed);
  const { reason, extra, changed, ...done } = await clean(found, ffmpeg, input, plan, noAr, planNow);
  if (changed) return changed.reason ? refuse(changed.reason, changed.extra) : refuse('list-changed', reportOf(folder, changed, noAr));
  if (reason) return refuse(reason, extra);
  return {
    cleaned: true, projeto, video, etapas: plan.chosen, ...done, espera: report.espera, discoDoWsl: report.discoDoWsl,
  };
}

// For `estado`: the published Vídeos of a Projeto that still hold files a released stage lets go,
// [{video, etapas}]. It hashes nothing and stops at the first such file. A notice never breaks the
// state: a Vídeo whose folder cannot be read now is left out, and the command itself says why.
export function releasedCleanupsOf(folder, { projeto, dir: projetoDir, tipo }, now, usersOf = usesIn(folder, now)) {
  const videos = recordedVideosOf(projetoDir);
  return videos.flatMap(({ video, dir, record }) => {
    try {
      const { reason, stages, descartado } = stagesOf({
        video, dir, record, tipo,
      }, videos, now);
      if (reason) return [];
      const { limpezas } = readCleanings(dir);
      const protections = protectionsOf({
        dir, record, descartado, limpezas,
      }, usersOf({ projeto, video, dir }));
      const etapas = releasedOf(stages).filter((etapa) => hasSomethingToClean({ dir, stages: [etapa], ...protections }));
      return etapas.length > 0 ? [{ video, etapas }] : [];
    } catch {
      return [];
    }
  });
}
