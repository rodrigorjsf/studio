import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { callTool, openSession } from './support/mcp-session.mjs';
import {
  AGY_MODEL, providerReviewing, standInAgy, withoutAgy,
} from './support/fake-review.mjs';
import { SERVICE_ACCESS, environmentOf } from './support/service-access.mjs';
import { cleanup, run } from './support/narrado.mjs';
import { PROJETO, VIDEO, writePlano } from './support/construcao.mjs';
import {
  FROM, OWN_SCRIPT, SHORT, TO, archiveShot, folderOf, longVideo, novoCurto, promiseOf, stretchOf,
} from './support/curto.mjs';
import {
  TOPIC, curtoAprovado, curtoDeRoteiro, curtoDeTrecho, motivoDoCurto, registrarDoCurto, turnoDoCurto, withTopic,
} from './support/curto-espectador.mjs';
import { CODIGOS_DO_ESPECTADOR } from './support/espectador.mjs';
import {
  answerOf, argumentOf, inputsOf, noAgy, personaBody, personaText,
} from './support/viewer-judge.mjs';
import { newTemporaryFolder } from './support/temporary-folder.mjs';

after(cleanup);

const GEMINI = SERVICE_ACCESS.gemini;
const GOOD_KEY = 'good-key-123';
const SERVER_TEMPORARY_FOLDER = newTemporaryFolder('estudio-viewer-curto-tmp-');

const APPROVED = { veredito: 'aprovado', resumo: 'A viewer would stay.', motivos: [], comentarios: ['o final fecha com a abertura'] };
const MARKS = {
  gancho: 6, entenderSozinho: 9, emocao: 7, valor: 8, desfecho: 6.5,
};
const REJECTED = {
  veredito: 'reprovado',
  resumo: 'The Short only points to the long Vídeo.',
  motivos: [motivoDoCurto('sem-valor', 31, 'the Short ends by sending the viewer to the long Vídeo'), motivoDoCurto('promessa-atrasada', 9, 'the promise is made only after nine seconds')],
  comentarios: [],
};


async function judge(agy, { shortOf = curtoDeRoteiro, dir = shortOf(), environment = {}, arguments_ = {}, folder = folderOf(dir, SHORT) } = {}) {
  const provider = await providerReviewing(GOOD_KEY);
  const { server } = await openSession({
    ...withoutAgy(), ...environmentOf(GEMINI, GOOD_KEY, provider.url), TMPDIR: SERVER_TEMPORARY_FOLDER, ...agy.environment, ...environment,
  });
  const result = await callTool(server, 'judge_as_viewer', { folder, etapa: 'curto', ...arguments_ });
  return {
    result, answer: result.isError ? null : answerOf(result), provider, dir, folder,
  };
}

test('with agy ready and answering, the verdict on the Short is agy\'s, at no API charge, and the Short is left as it was', async () => {
  const agy = standInAgy({ opinion: APPROVED });
  const dir = curtoDeRoteiro();
  const before = fs.readdirSync(folderOf(dir, SHORT)).sort();

  const { answer, provider } = await judge(agy, { dir });

  assert.deepEqual([answer.ok, answer.instrumento, answer.etapa, answer.semAssistir, answer.model], [true, 'agy', 'curto', false, AGY_MODEL]);
  assert.deepEqual([answer.veredito, answer.resumo, answer.motivos, answer.comentarios], [APPROVED.veredito, APPROVED.resumo, [], APPROVED.comentarios]);
  assert.equal(answer.cost.usd, 0);
  assert.deepEqual(Object.keys(answer.custo).sort(), ['segundos', 'tokens']);
  assert.equal(provider.requests.length, 0);
  assert.deepEqual(fs.readdirSync(folderOf(dir, SHORT)).sort(), before);
});

test('a rejection of agy keeps its codes and seconds, and the verdict records as the Short\'s own', async () => {
  const dir = curtoDeRoteiro();
  const { answer } = await judge(standInAgy({ opinion: REJECTED }), { dir });

  assert.deepEqual([answer.instrumento, answer.veredito, answer.motivos], ['agy', 'reprovado', REJECTED.motivos]);
  const turn = turnoDoCurto(answer.veredito, answer.motivos, { custo: answer.custo });
  const recorded = registrarDoCurto(dir, turn);
  assert.deepEqual([recorded.recorded, recorded.etapa, recorded.rejeicoesSeguidas], [true, 'curto', 1]);
});

test('agy is asked once, in plan mode, with the persona\'s rules, the Short\'s promise, delivery and script, and never the long Vídeo\'s Aposta, in a work folder outside the Short', async () => {
  const agy = standInAgy({ opinion: APPROVED });
  const dir = curtoDeRoteiro();

  await judge(agy, { dir });

  const [task, ...others] = agy.tasks();
  assert.equal(others.length, 0);
  const prompt = argumentOf(task, '-p');
  assert.ok(prompt.startsWith(personaBody()), 'the prompt opens with the persona body');
  for (const text of [promiseOf(SHORT).promessa, promiseOf(SHORT).entrega, OWN_SCRIPT]) assert.ok(prompt.includes(text), `the prompt names ${text}`);
  assert.equal(argumentOf(task, '--model'), AGY_MODEL);
  assert.equal(argumentOf(task, '--mode'), 'plan');
  assert.ok(!prompt.includes(folderOf(dir, SHORT)), 'the prompt never names the Short folder');
  assert.ok(!task.folder.startsWith(folderOf(dir, SHORT)), 'the work folder is outside the Short');
  assert.equal(fs.existsSync(task.folder), false, 'the work folder is deleted when agy answered');
});

test('agy is asked for a verdict made of the two verdicts, the four codes, a whole second and the five marks', async () => {
  const agy = standInAgy({ opinion: APPROVED });

  await judge(agy);

  const schema = JSON.parse(argumentOf(agy.tasks()[0], '--json-schema'));
  assert.deepEqual(schema.required, ['veredito', 'resumo', 'motivos', 'comentarios', 'notas']);
  assert.deepEqual(schema.properties.notas.required, Object.keys(MARKS));
  assert.deepEqual(schema.properties.veredito.enum, ['aprovado', 'reprovado']);
  const reason = schema.properties.motivos.items.properties;
  assert.deepEqual(reason.codigo.enum, CODIGOS_DO_ESPECTADOR);
  assert.deepEqual([reason.segundo.type, 'cena' in reason], ['integer', false]);
});

test('the five marks of agy come with its verdict and are recorded with it, and marks nobody can read are left out', async () => {
  const dir = curtoDeRoteiro();
  const { answer } = await judge(standInAgy({ opinion: { ...APPROVED, notas: MARKS } }), { dir });
  assert.deepEqual(answer.notas, MARKS);
  const recorded = registrarDoCurto(dir, turnoDoCurto(answer.veredito, answer.motivos, { notas: answer.notas, custo: answer.custo }));
  assert.deepEqual([recorded.notas.total, recorded.notas.melhorarPrimeiro], [7.3, 'gancho']);

  const { answer: unreadable } = await judge(standInAgy({ opinion: { ...APPROVED, notas: { ...MARKS, gancho: 'high' } } }));
  assert.deepEqual([unreadable.instrumento, 'notas' in unreadable], ['agy', false]);
});

test('the inputs of a Short with a script of its own hold its promise, its delivery, its script and the topic of the long Vídeo', async () => {
  const { answer } = await judge(noAgy(), { dir: withTopic(curtoDeRoteiro()) });

  assert.deepEqual(inputsOf(answer), {
    etapa: 'curto',
    ...TOPIC,
    promessa: promiseOf(SHORT).promessa,
    entrega: promiseOf(SHORT).entrega,
    maximoSeg: 60,
    roteiro: OWN_SCRIPT,
    trecho: null,
  });
});

test('the inputs of a Short cut from the long Narração hold the stretch\'s words with the seconds counted from its start', async () => {
  const { answer } = await judge(noAgy(), { shortOf: curtoDeTrecho });

  const inputs = inputsOf(answer);
  assert.deepEqual([inputs.roteiro, inputs.trecho.gancho], [null, null]);
  assert.equal(inputs.trecho.palavras.length, TO - FROM + 1);
  assert.deepEqual(inputs.trecho.palavras[0], { w: `palavra${FROM}`, s: 0.05, e: 0.45 });
  assert.equal(inputs.trecho.palavras.at(-1).w, `palavra${TO}`);
});

test('the persona names every input the run gives it, so the rules and the inputs never drift apart', async () => {
  const { answer } = await judge(noAgy());
  const inputs = inputsOf(answer);

  for (const name of Object.keys(inputs)) assert.ok(personaText().includes(`\`${name}\``), `the persona names ${name}`);
  const { answer: ofStretch } = await judge(noAgy(), { shortOf: curtoDeTrecho });
  const { trecho } = inputsOf(ofStretch);
  for (const name of [...Object.keys(trecho), ...Object.keys(trecho.palavras[0])]) assert.ok(personaText().includes(`\`${name}\``), `the persona names ${name}`);
});

for (const [label, agy, extraEnvironment, reason] of [
  ['agy that stops without an answer', () => standInAgy({ review: 'fails' }), {}, 'failed'],
  ['agy that runs out of time', () => standInAgy({ review: 'hangs' }), { ESTUDIO_AGY_TIMEOUT_MS: '300' }, 'timed-out'],
  ['agy that answers with no verdict the studio can read', () => standInAgy({ review: 'unreadable' }), {}, 'unreadable'],
  ['agy that answers a code outside the closed list', () => standInAgy({ opinion: { ...REJECTED, motivos: [motivoDoCurto('tedioso', 3)] } }), {}, 'unreadable'],
  ['agy that answers a second no Short has', () => standInAgy({ opinion: { ...REJECTED, motivos: [motivoDoCurto('sem-valor', 60)] } }), {}, 'unreadable'],
  ['agy that answers a scene instead of a second', () => standInAgy({ opinion: { ...REJECTED, motivos: [{ codigo: 'sem-valor', cena: 2, motivo: 'a cena' }] } }), {}, 'unreadable'],
  ['agy that is not signed in', () => standInAgy({ signedIn: false }), {}, 'not-signed-in'],
  ['no agy program on the computer', noAgy, {}, 'absent'],
]) {
  test(`${label} gives its own result, Claude judges the Short "sem assistir" on the same inputs, and no request reaches the Gemini API`, async () => {
    const { answer, provider } = await judge(agy(), { environment: extraEnvironment });

    assert.deepEqual([answer.ok, answer.instrumento, answer.semAssistir, answer.reason, answer.etapa], [true, 'claude', true, reason, 'curto']);
    assert.equal(typeof answer.message, 'string');
    assert.ok(fs.existsSync(path.join(answer.folder, 'inputs.json')), 'Claude reads the same inputs.json');
    assert.equal(provider.requests.length, 0, 'the Gemini API heard nothing');
  });
}

test('a long Vídeo and a finished Short are not asked for a verdict at this stage, and agy is never started', async () => {
  const agy = standInAgy({ opinion: APPROVED });
  const dir = curtoDeRoteiro();

  const long = await judge(agy, { dir, folder: folderOf(dir, VIDEO) });
  assert.equal(long.result.structuredContent.reason, 'not-curto');

  assert.equal(run('registrar-video', dir, PROJETO, SHORT, JSON.stringify({ status: 'Arquivado' })).out.recorded, true);
  const finished = await judge(agy, { dir });
  assert.deepEqual([finished.result.structuredContent.reason, finished.result.structuredContent.status], ['finished', 'Arquivado']);
  assert.equal(agy.calls().length, 0);
});

test('a Short with no record of what it says, or with no document, is refused, and agy is never started', async () => {
  const agy = standInAgy({ opinion: APPROVED });
  const noReference = curtoDeRoteiro();
  fs.rmSync(path.join(folderOf(noReference, SHORT), 'narracao', 'curto.json'));
  assert.equal((await judge(agy, { dir: noReference })).result.structuredContent.reason, 'no-referencia');

  const noDocument = curtoDeRoteiro();
  fs.rmSync(path.join(folderOf(noDocument, SHORT), 'video.md'));
  assert.equal((await judge(agy, { dir: noDocument })).result.structuredContent.reason, 'invalid-document');
  assert.equal(agy.calls().length, 0);
});

test('a Short whose long Vídeo has no readable document is refused naming the long Vídeo\'s folder, and agy is never started', async () => {
  const agy = standInAgy({ opinion: APPROVED });
  const dir = curtoDeRoteiro();
  const longFolder = folderOf(dir, VIDEO);
  fs.rmSync(path.join(longFolder, 'video.md'));

  const refused = (await judge(agy, { dir })).result.structuredContent;

  assert.deepEqual([refused.reason, refused.videoLongo, refused.folder], ['no-video-longo', VIDEO, longFolder]);
  assert.ok(refused.message.includes(longFolder), 'the refusal names the long Vídeo\'s folder');
  assert.ok(refused.message.includes('videoLongo'), 'the refusal says the Short points there');
  assert.equal(agy.calls().length, 0);
});

test('the tool lists the stage curto', async () => {
  const { server } = await openSession({ ...withoutAgy() });

  const listed = (await server.request('tools/list', {})).result.tools.find((tool) => tool.name === 'judge_as_viewer');

  assert.deepEqual(listed.inputSchema.properties.etapa.enum, ['plano', 'previa', 'curto', 'render']);
  assert.match(listed.description, /stage curto/);
});

test('a Short cut from the long Narração is judged as soon as its stretch is chosen, while the long Vídeo is still being built and the scenes under it have no file', async () => {
  const { dir, palavras, video } = longVideo();
  writePlano(video, { schemaVersion: 1, cenas: [archiveShot(0, 60), archiveShot(60, 120)], aprovadoEm: '2026-11-30T12:00:00.000Z' });
  assert.equal(run('registrar-video', dir, PROJETO, VIDEO, JSON.stringify({ status: 'Construção' })).out.recorded, true);
  const created = novoCurto(dir, SHORT, stretchOf(palavras, FROM, TO));
  assert.deepEqual([created.created, created.ativos], [true, []]);

  const { answer } = await judge(standInAgy({ opinion: APPROVED }), { dir });
  const recorded = curtoAprovado(dir, { custo: answer.custo });

  assert.deepEqual([answer.ok, answer.instrumento, answer.etapa, answer.veredito], [true, 'agy', 'curto', 'aprovado']);
  assert.deepEqual([recorded.recorded, recorded.etapa, recorded.veredito], [true, 'curto', 'aprovado']);
  assert.equal(fs.existsSync(path.join(folderOf(dir, SHORT), 'plano.json')), false);
});
