// Holds the files of `perspectivas/` against each other and against the package: the Status values,
// the Recursos and the commands of the CLI, the personas and the Críticos, and the guides each stage
// names. What a new Perspectiva forgets is an error here, before any Vídeo of it exists.
import fs from 'node:fs';
import path from 'node:path';
import { isText } from '../../plugin/estudio/scripts/lib/valores.mjs';

export const FOLDER = 'perspectivas';
const SHARED = 'comum.json';
const CLI = 'scripts/estudio.mjs';
const COMMAND = /^ {2}'?([a-z0-9-]+)'?: \{ load/gm;
const TEXTS = ['tipo', 'nome', 'escolha', 'resumo'];
const CRITICOS_AREA = 'criticos';

const duplicatesOf = (list) => [...new Set(list.filter((item, index) => list.indexOf(item) !== index))];
const missingFrom = (list, known) => list.filter((item) => !known.includes(item));

const slugOf = (heading) => heading.toLowerCase().replace(/[^\p{L}\p{N}\s-]/gu, '').trim().replace(/\s/g, '-');

function guideProblem(dir, guide) {
  const [file, anchor] = String(guide).split('#');
  const target = path.join(dir, file);
  if (!fs.existsSync(target)) return `names the guide ${file}, which the package does not have`;
  if (!anchor) return null;
  const headings = [...fs.readFileSync(target, 'utf8').matchAll(/^#+ (.+?)\r?$/gm)].map(([, heading]) => slugOf(heading));
  return headings.includes(anchor) ? null : `names the guide ${guide}, which has no such heading`;
}

function checkCommands(dir, shared, fail) {
  const cli = path.join(dir, CLI);
  const commands = fs.existsSync(cli) ? [...fs.readFileSync(cli, 'utf8').matchAll(COMMAND)].map(([, name]) => name) : [];
  const listed = [...shared.comandosGerais, ...Object.values(shared.recursos).flatMap(({ comandos }) => comandos)];
  for (const name of missingFrom(commands, listed)) fail(SHARED, `does not say which Recurso the command ${name} serves (or list it in comandosGerais)`);
  for (const name of missingFrom(listed, commands)) fail(SHARED, `lists the command ${name}, which ${CLI} does not have`);
  for (const name of duplicatesOf(listed)) fail(SHARED, `lists the command ${name} twice`);
  for (const [id, { descricao, recusa }] of Object.entries(shared.recursos)) {
    if (!isText(descricao) || !isText(recusa)) fail(SHARED, `the Recurso ${id} needs its descricao and its recusa`);
  }
}

function checkStages(dir, name, perspectiva, statusInOrder, fail) {
  const stages = perspectiva.etapas.map(({ status }) => status);
  for (const status of missingFrom(stages, statusInOrder)) fail(name, `has the stage ${status}, which is no Status of ${SHARED}`);
  for (const status of duplicatesOf(stages)) fail(name, `has the stage ${status} twice`);
  const inOrder = statusInOrder.filter((status) => stages.includes(status));
  if (inOrder.join() !== stages.filter((status) => statusInOrder.includes(status)).join()) fail(name, `goes through its stages in another order than the Status list of ${SHARED}`);
  if (!stages.includes('Arquivado')) fail(name, 'has no stage Arquivado, so a Vídeo she gives up could never be closed');
  for (const { status, guia } of perspectiva.etapas) {
    const problem = guideProblem(dir, guia);
    if (problem) fail(name, `the stage ${status} ${problem}`);
  }
}

function checkPersonas(name, perspectiva, personas, criticos, fail) {
  const working = perspectiva.etapas.flatMap(({ fazem }) => fazem);
  const judging = perspectiva.etapas.flatMap(({ julgam }) => julgam);
  const outside = Object.keys(perspectiva.foraDoFluxo);
  const inTheFlow = [...new Set([...working, ...judging])];
  for (const id of missingFrom([...new Set([...inTheFlow, ...outside])], personas)) fail(name, `names the persona ${id}, which the package does not have`);
  for (const id of missingFrom(personas, [...inTheFlow, ...outside])) fail(name, `does not say whether the persona ${id} is in its flow: put it in a stage, or in foraDoFluxo with the reason`);
  for (const id of outside.filter((one) => inTheFlow.includes(one))) fail(name, `has the persona ${id} both in a stage and in foraDoFluxo`);
  for (const [id, reason] of Object.entries(perspectiva.foraDoFluxo)) if (!isText(reason)) fail(name, `leaves the persona ${id} out without a reason`);
  for (const id of new Set(working.filter((one) => criticos.includes(one)))) fail(name, `has the Crítico ${id} making something (fazem): a Crítico only judges`);
  for (const id of new Set(missingFrom(judging, criticos))) fail(name, `has ${id} judging (julgam), which is no Crítico of the Painel's cast`);
}

function checkOne(dir, name, perspectiva, { shared, personas, criticos, layout }, fail) {
  for (const key of TEXTS) if (!isText(perspectiva[key])) fail(name, `needs its ${key}`);
  if (`${perspectiva.tipo}.json` !== name) fail(name, `has the tipo ${perspectiva.tipo}: the file is named by it`);
  for (const id of missingFrom(perspectiva.recursos, Object.keys(shared.recursos))) fail(name, `has the Recurso ${id}, which ${SHARED} does not define`);
  for (const id of perspectiva.recursos) {
    for (const needed of missingFrom(shared.recursos[id]?.requer ?? [], perspectiva.recursos)) fail(name, `has the Recurso ${id} without ${needed}, which it stands on`);
  }
  const canal = perspectiva.kit?.canal;
  if (perspectiva.recursos.includes('canal') !== (canal !== undefined)) fail(name, 'needs both or neither: the Recurso canal and the canal block of its kit, which that Recurso reads');
  if (canal?.pastaDeMusica && !perspectiva.pastas.includes(canal.pastaDeMusica)) fail(name, `keeps its music in ${canal.pastaDeMusica}, which is not one of its pastas`);
  for (const title of duplicatesOf(perspectiva.entrevista)) fail(name, `asks the section ${title} twice`);
  if (perspectiva.entrevista.length === 0) fail(name, 'asks nothing in its entrevista');
  checkStages(dir, name, perspectiva, shared.status.map(({ nome }) => nome), fail);
  checkPersonas(name, perspectiva, personas, criticos, fail);
  const known = [...shared.comandosGerais, ...perspectiva.recursos.flatMap((id) => shared.recursos[id]?.comandos ?? [])];
  for (const { registro, arquivo, comando } of perspectiva.configura) {
    if (!known.includes(comando)) fail(name, `configures ${registro} with ${comando}, which is no command of its Recursos`);
    if (!layout.includes(`'${arquivo}'`)) fail(name, `keeps ${registro} in ${arquivo}, which scripts/lib/layout.mjs does not name`);
  }
}

const readText = (file) => (fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '');

export function checkPerspectivas(dir, pluginName, errors) {
  const folder = path.join(dir, FOLDER);
  if (!fs.existsSync(folder)) return;
  const fail = (name, message) => errors.push(`${pluginName}: ${FOLDER}/${name} ${message}`);
  const read = (name) => {
    try {
      return JSON.parse(fs.readFileSync(path.join(folder, name), 'utf8'));
    } catch (err) {
      return fail(name, `cannot be read (${err.message})`) ?? null;
    }
  };
  const shared = read(SHARED);
  if (!shared || !fs.existsSync(folder)) return;
  checkCommands(dir, shared, fail);
  const cast = JSON.parse(readText(path.join(dir, 'painel', 'elenco.json')) || '{}').personas ?? {};
  const agents = path.join(dir, 'agents');
  const personas = fs.existsSync(agents) ? fs.readdirSync(agents).filter((name) => name.endsWith('.md')).map((name) => name.slice(0, -3)) : [];
  const criticos = personas.filter((id) => cast[id]?.area === CRITICOS_AREA);
  const layout = readText(path.join(dir, 'scripts', 'lib', 'layout.mjs'));
  const names = fs.readdirSync(folder).filter((name) => name.endsWith('.json') && name !== SHARED);
  const perspectivas = names.map((name) => [name, read(name)]).filter(([, perspectiva]) => perspectiva);
  for (const [name, perspectiva] of perspectivas) {
    checkOne(dir, name, perspectiva, { shared, personas, criticos, layout }, fail);
  }
  const all = perspectivas.map(([, perspectiva]) => perspectiva);
  if (all.filter(({ padrao }) => padrao === true).length !== 1) fail('', 'needs exactly one Perspectiva with padrao true');
  if (duplicatesOf(all.map(({ ordem }) => ordem)).length > 0) fail('', 'has two Perspectivas with the same ordem');
  const used = all.flatMap(({ recursos }) => recursos);
  for (const id of missingFrom(Object.keys(shared.recursos), used)) fail(SHARED, `defines the Recurso ${id}, which no Perspectiva has`);
  const stages = all.flatMap(({ etapas }) => etapas.map(({ status }) => status));
  for (const { nome } of shared.status.filter((entry) => !stages.includes(entry.nome))) fail(SHARED, `lists the Status ${nome}, which no Perspectiva goes through`);
}
