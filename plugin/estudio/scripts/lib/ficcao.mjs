// The commands of a Ficção Projeto: its series (`nova-serie`, `editar-serie`), its character sheets
// (`nova-ficha`, `editar-ficha`, `aprovar-ficha`, `elenco`) and the script of its Vídeos
// (`roteiro-de-ficcao`, `aprovar-roteiro-de-ficcao`). None of them spends anything or reaches a service.
//
// An edit is a JSON object holding only the fields that change: objects merge field by field and any
// other value, a list too, replaces the old one whole. An edit is judged by what it leaves, so it may
// repair a record with a problem, and one that leaves a problem changes nothing.
import fs from 'node:fs';
import path from 'node:path';
import { merge } from './editar.mjs';
import { estado, nfc } from './estado.mjs';
import {
  FICHA_FIELDS, fichaFingerprint, fichaProblems, fichaState, fichasOf, isApproved, missingViews, newFicha, openFields,
} from './ficha.mjs';
import {
  FICHA, IMAGENS_DO_PERSONAGEM, PERSONAGENS, PROJETOS, SERIE, SERIES,
} from './layout.mjs';
import { semRecurso, tem } from './perspectiva.mjs';
import { findProjeto, nameProblem } from './projeto.mjs';
import { inspectScript, readScript, scriptFingerprint } from './roteiro-de-ficcao.mjs';
import {
  SERIE_FIELDS, newSerie, openSerieFields, serieProblems, seriesOf,
} from './serie.mjs';
import { nowOf, parseJsonObject } from './valores.mjs';
import { fictionJudgement } from './veredito.mjs';
import {
  findVideoOfAnyKind, readVideoRecord, registrarVideo, statusOf,
} from './video.mjs';

const writeJson = (file, value) => fs.writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`);

function ficcaoProjeto(folder, nome) {
  const state = estado(folder);
  const projeto = state.isEstudio && state.projetos?.find((p) => p.id === nfc(nome));
  if (!projeto) return { refusal: { reason: 'unknown-projeto' } };
  if (!tem(projeto.tipo, 'historia')) return { refusal: { reason: semRecurso(projeto.tipo, 'historia'), projeto: projeto.id, tipo: projeto.tipo } };
  const dir = path.join(folder, PROJETOS, findProjeto(folder, nome));
  return { projeto: projeto.id, dir, series: seriesOf(dir) };
}

const namesOf = (entries) => entries.map(({ nome }) => nome);
// Two folders whose names differ only in capitals are one folder on Windows and on a Mac.
const sameName = (one) => ({ nome }) => nome.toLowerCase() === nfc(one).toLowerCase();

function parseEdit(text, fields) {
  const { value, problem } = parseJsonObject(text, 'only the fields that change');
  if (problem) return { problem };
  const other = Object.keys(value).find((key) => !fields.includes(key));
  return other ? { problem: `${other} cannot be edited here (${fields.join(', ')})` } : { edit: value };
}

export function novaSerie(folder, projetoNome, serieNome) {
  const { projeto, dir, series, refusal } = ficcaoProjeto(folder, projetoNome);
  if (refusal) return { created: false, ...refusal };
  const problem = nameProblem(serieNome);
  if (problem) return { created: false, reason: 'invalid-name', projeto, message: problem };
  const serie = nfc(serieNome);
  if (series.some(sameName(serie))) return { created: false, reason: 'already-exists', projeto, serie };
  fs.mkdirSync(path.join(dir, SERIES, serie), { recursive: true });
  writeJson(path.join(dir, SERIES, serie, SERIE), newSerie(serie));
  return { created: true, projeto, serie, path: `${PROJETOS}/${projeto}/${SERIES}/${serie}` };
}

export function editarSerie(folder, projetoNome, serieNome, editText) {
  const { edit, problem } = parseEdit(editText, SERIE_FIELDS);
  if (problem) return { edited: false, reason: 'invalid-edit', message: problem };
  const { projeto, series, refusal } = ficcaoProjeto(folder, projetoNome);
  if (refusal) return { edited: false, ...refusal };
  const found = series.find(({ nome }) => nome === nfc(serieNome));
  if (!found) return { edited: false, reason: 'unknown-serie', projeto, series: namesOf(series) };
  if (!found.lida) return { edited: false, reason: 'damaged', projeto, serie: found.nome, errors: found.problems };
  const serie = merge(found.lida, edit);
  const errors = serieProblems(serie, found.nome);
  if (errors.length > 0) return { edited: false, reason: 'invalid', projeto, serie: found.nome, errors };
  writeJson(found.file, serie);
  return { edited: true, projeto, serie: found.nome, abertos: openSerieFields(serie) };
}

export function novaFicha(folder, projetoNome, personagemNome) {
  const { projeto, dir, series, refusal } = ficcaoProjeto(folder, projetoNome);
  if (refusal) return { created: false, ...refusal };
  const problem = nameProblem(personagemNome);
  if (problem) return { created: false, reason: 'invalid-name', projeto, message: problem };
  const personagem = nfc(personagemNome);
  if (fichasOf(dir, namesOf(series)).some(sameName(personagem))) return { created: false, reason: 'already-exists', projeto, personagem };
  const ficha = newFicha(personagem);
  const own = path.join(dir, PERSONAGENS, personagem);
  fs.mkdirSync(path.join(own, IMAGENS_DO_PERSONAGEM), { recursive: true });
  writeJson(path.join(own, FICHA), ficha);
  return {
    created: true, projeto, personagem, path: `${PROJETOS}/${projeto}/${PERSONAGENS}/${personagem}`, abertos: openFields(ficha),
  };
}

function findFicha(folder, projetoNome, personagemNome) {
  const { projeto, dir, series, refusal } = ficcaoProjeto(folder, projetoNome);
  if (refusal) return { refusal };
  const fichas = fichasOf(dir, namesOf(series));
  const found = fichas.find(({ nome }) => nome === nfc(personagemNome));
  if (!found) return { refusal: { reason: 'unknown-personagem', projeto, personagens: namesOf(fichas) } };
  if (!found.lida) return { refusal: { reason: 'damaged', projeto, personagem: found.nome, errors: found.problems } };
  return { projeto, found, series: namesOf(series) };
}

export function editarFicha(folder, projetoNome, personagemNome, editText) {
  const { edit, problem } = parseEdit(editText, FICHA_FIELDS);
  if (problem) return { edited: false, reason: 'invalid-edit', message: problem };
  const { projeto, found, series, refusal } = findFicha(folder, projetoNome, personagemNome);
  if (refusal) return { edited: false, ...refusal };
  const ficha = merge(found.lida, edit);
  const errors = fichaProblems(ficha, { nome: found.nome, dir: found.dir, series });
  if (errors.length > 0) return { edited: false, reason: 'invalid', projeto, personagem: found.nome, errors };
  writeJson(found.file, ficha);
  return {
    edited: true,
    projeto,
    personagem: found.nome,
    situacao: fichaState(ficha, found.dir),
    abertos: openFields(ficha),
    propostas: ficha.propostas?.length ?? 0,
    imagensOficiaisFaltando: missingViews(ficha),
  };
}

export function aprovarFicha(folder, projetoNome, personagemNome) {
  const { projeto, found, refusal } = findFicha(folder, projetoNome, personagemNome);
  if (refusal) return { approved: false, ...refusal };
  const { nome: personagem, ficha, abertos, dir, file } = found;
  if (!ficha) return { approved: false, reason: 'damaged', projeto, personagem, errors: found.problems };
  if (abertos.length > 0) return { approved: false, reason: 'open-fields', projeto, personagem, abertos };
  if (isApproved(found)) return { approved: false, reason: 'already-approved', projeto, personagem, aprovadaEm: ficha.aprovacao.em };
  const aprovadaEm = nowOf().toISOString();
  writeJson(file, { ...ficha, aprovacao: { em: aprovadaEm, impressao: fichaFingerprint(ficha, dir) } });
  return { approved: true, projeto, personagem, aprovadaEm, imagensOficiaisFaltando: missingViews(ficha) };
}

export function elenco(folder, projetoNome) {
  const { projeto, dir, series, refusal } = ficcaoProjeto(folder, projetoNome);
  if (refusal) return { read: false, ...refusal };
  return {
    read: true,
    projeto,
    series: series.map(({ nome, serie, problems }) => (serie ? { nome, estilos: namesOf(serie.estilos ?? []), abertos: openSerieFields(serie) } : { nome, problemas: problems })),
    personagens: fichasOf(dir, namesOf(series)).map(({ nome, ficha, problems, abertos, situacao }) => (ficha ? {
      nome, papel: ficha.papel, series: ficha.series, situacao, abertos, propostas: ficha.propostas ?? [], imagensOficiaisFaltando: missingViews(ficha),
    } : { nome, problemas: problems })),
  };
}

function inspect(folder, projetoNome, videoNome) {
  const { projeto, dir: projetoDir, series, refusal } = ficcaoProjeto(folder, projetoNome);
  if (refusal) return { refusal };
  const located = findVideoOfAnyKind(folder, projetoNome, videoNome);
  if (located.refusal) return { refusal: located.refusal };
  const { video, dir } = located;
  const { record, refusal: unreadable } = readVideoRecord(located);
  if (unreadable) return { refusal: unreadable };
  const read = readScript(dir);
  if (read.absent) return { refusal: { reason: 'no-roteiro', projeto, video } };
  if (read.problems) return { refusal: { reason: 'invalid-roteiro', projeto, video, errors: read.problems } };
  const report = inspectScript(read.script, { series, fichas: fichasOf(projetoDir, namesOf(series)) });
  return { ...read, projeto, video, dir, status: statusOf(record), report };
}

export function roteiroDeFiccao(folder, projetoNome, videoNome) {
  const { refusal, projeto, video, status, report } = inspect(folder, projetoNome, videoNome);
  return refusal ? { checked: false, ...refusal } : { checked: true, projeto, video, status, ...report };
}

// Her Gate on the script. The Vídeo stays in Roteiro: no stage after it exists for fiction yet.
export function aprovarRoteiroDeFiccao(folder, projetoNome, videoNome) {
  const {
    refusal, projeto, video, dir, status, report, script, file,
  } = inspect(folder, projetoNome, videoNome);
  if (refusal) return { approved: false, ...refusal };
  const refuse = (reason, extra = {}) => ({ approved: false, reason, projeto, video, ...extra });
  if (status !== 'Roteiro') return refuse('not-roteiro', { status });
  const impressao = scriptFingerprint(script);
  if (script.aprovacao?.impressao === impressao) return refuse('already-approved', { aprovadoEm: script.aprovacao.em });
  if (!report.pronto) return refuse('not-ready', { problemas: report.problemas });
  const { refusal: pending, pontoEmAberto } = fictionJudgement(dir);
  if (pending) return { approved: false, projeto, video, ...pending };
  const moved = registrarVideo(folder, projetoNome, videoNome, JSON.stringify({ gate: null, somar: { gates: 1 } }));
  if (!moved.recorded) return { approved: false, ...moved };
  const aprovadoEm = nowOf().toISOString();
  writeJson(file, { ...script, aprovacao: { em: aprovadoEm, impressao } });
  return {
    approved: true, projeto, video, status: moved.status, gates: moved.gates, aprovadoEm, pontoEmAberto, avisos: report.avisos,
  };
}
