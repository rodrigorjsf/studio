// `novo-projeto` and `aprovar-kit`: create a Projeto (briefing, Kit with the defaults,
// assets folder) — or complete one an interruption left without them — and close its Kit
// approval Gate. Neither ever overwrites the Criadora's answers.
import fs from 'node:fs';
import path from 'node:path';
import { briefingTemplate, unansweredSections } from './briefing.mjs';
import { estado, nfc, subfolders } from './estado.mjs';
import { channelAnswerProblems, defaultKit } from './kit.mjs';
import { KIT, KIT_ASSETS, MARKER, MUSICA, PERSONAGENS, PROJETO_DOC, PROJETOS, SERIES, VIDEO_KIT, VIDEOS } from './layout.mjs';
import { layoutsWithoutApproval } from './miniatura-aprovacao.mjs';
import { DEFAULT_TIPO, briefingTipo, tipoProblem } from './tipo.mjs';

// A Projeto is a folder named as she calls it ("Minha Empresa"), so the name must be a
// single, portable folder name on Mac and Windows.
const FORBIDDEN = /[<>:"/\\|?*\u0000-\u001f]/;
export function nameProblem(nome) {
  if (typeof nome !== 'string' || nome.trim() === '') return 'empty';
  if (nome !== nome.trim() || nome.startsWith('.') || nome.endsWith('.')) return 'leading or trailing dot or space';
  if (FORBIDDEN.test(nome)) return 'contains a character a folder name cannot hold';
  return null;
}

const FOLDERS_BY_TIPO = { narrado: [MUSICA], ficcao: [SERIES, PERSONAGENS] };

// The Projeto's folder name as stored on disk (a Mac may store it decomposed), or null.
export function findProjeto(folder, nome) {
  const dir = path.join(folder, PROJETOS);
  if (!fs.existsSync(dir)) return null;
  return fs.readdirSync(dir, { withFileTypes: true })
    .find((entry) => entry.isDirectory() && nfc(entry.name) === nfc(nome))?.name ?? null;
}

export function novoProjeto(folder, nome, requestedTipo) {
  if (!fs.existsSync(path.join(folder, MARKER))) return { created: false, reason: 'not-estudio' };
  const problem = nameProblem(nome);
  if (problem) return { created: false, reason: 'invalid-name', message: problem };
  if (requestedTipo !== undefined && tipoProblem(requestedTipo)) {
    return { created: false, reason: 'invalid-tipo', message: tipoProblem(requestedTipo) };
  }
  const existing = findProjeto(folder, nome);
  const projeto = nfc(existing ?? nome);
  const dir = path.join(folder, PROJETOS, existing ?? projeto);
  const briefingFile = path.join(dir, PROJETO_DOC);
  const tipoOnDisk = fs.existsSync(briefingFile) ? briefingTipo(briefingFile) : null;
  if (tipoOnDisk && requestedTipo && tipoOnDisk !== requestedTipo) {
    return { created: false, reason: 'tipo-differs', projeto, tipo: tipoOnDisk };
  }
  const tipo = requestedTipo ?? tipoOnDisk ?? DEFAULT_TIPO;
  // Each file is written only when absent: an interrupted Projeto is completed, never reset.
  const files = [
    [briefingFile, () => briefingTemplate(projeto, new Date().toISOString(), tipo)],
    [path.join(dir, KIT), () => `${JSON.stringify(defaultKit(tipo), null, 2)}\n`],
  ];
  const missing = files.filter(([file]) => !fs.existsSync(file));
  const folders = [KIT_ASSETS, ...(FOLDERS_BY_TIPO[tipo] ?? [])];
  const foldersMissing = folders.filter((name) => !fs.existsSync(path.join(dir, name)));
  if (existing && missing.length === 0 && foldersMissing.length === 0) return { created: false, reason: 'already-exists', projeto };

  for (const name of folders) fs.mkdirSync(path.join(dir, name), { recursive: true });
  for (const [file, content] of missing) fs.writeFileSync(file, content());
  return { created: true, ...(existing && { resumed: true }), projeto, tipo, path: `${PROJETOS}/${projeto}` };
}

// Before an approved Kit changes, every Vídeo of the Projeto that has no Kit of its own gets
// a copy of the current one, so it keeps the Kit it started with. Returns every Vídeo that
// now follows its own Kit.
export function freezeVideoKits(projetoDir) {
  const videos = subfolders(path.join(projetoDir, VIDEOS));
  for (const video of videos) {
    const own = path.join(projetoDir, VIDEOS, video, VIDEO_KIT);
    if (!fs.existsSync(own)) fs.copyFileSync(path.join(projetoDir, KIT), own);
  }
  return videos.map(nfc);
}

// Closes the Kit approval Gate: stamps `aprovadoEm` only on a Projeto whose documents
// `estado` finds valid and whose briefing has every section answered.
export function aprovarKit(folder, nome) {
  const state = estado(folder);
  const projeto = state.isEstudio && state.projetos?.find((p) => p.id === nfc(nome));
  if (!projeto) return { approved: false, reason: 'unknown-projeto' };
  const prefix = `${PROJETOS}/${projeto.id}/`;
  const errors = state.errors
    .filter((e) => e.file === `${prefix}${PROJETO_DOC}` || e.file === `${prefix}${KIT}`)
    .map((e) => `${e.file.slice(prefix.length)}: ${e.message}`);
  if (projeto.kit === 'pendente') errors.push(`${KIT}: missing`);
  const dir = path.join(folder, PROJETOS, findProjeto(folder, nome));
  if (projeto.tipo === 'narrado' && ['aguardando-aprovacao', 'ok'].includes(projeto.kit)) {
    const kitToApprove = JSON.parse(fs.readFileSync(path.join(dir, KIT), 'utf8'));
    channelAnswerProblems(kitToApprove).forEach((message) => errors.push(`${KIT}: ${message}`));
    layoutsWithoutApproval(dir, null, kitToApprove).forEach((layout) => errors.push(`${KIT}: canal.miniatura.layouts lists ${layout}, which has no approved example: draw it with exemplo-de-miniatura and record her choice with aprovar-layout`));
  }
  const briefingFile = path.join(dir, PROJETO_DOC);
  const unanswered = fs.existsSync(briefingFile) ? unansweredSections(fs.readFileSync(briefingFile, 'utf8')) : 0;
  if (unanswered > 0) errors.push(`${PROJETO_DOC}: ${unanswered} sections still to fill in the interview`);
  if (errors.length > 0) return { approved: false, reason: 'invalid', projeto: projeto.id, errors };

  const kitFile = path.join(dir, KIT);
  const kit = JSON.parse(fs.readFileSync(kitFile, 'utf8'));
  if (kit.aprovadoEm) freezeVideoKits(dir);
  kit.aprovadoEm = new Date().toISOString();
  fs.writeFileSync(kitFile, `${JSON.stringify(kit, null, 2)}\n`);
  return { approved: true, projeto: projeto.id, aprovadoEm: kit.aprovadoEm };
}
