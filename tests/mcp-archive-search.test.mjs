import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { callTool, openSession as openAnySession, pluginRoot } from './support/mcp-session.mjs';
import { AGY_MODEL, standInAgy, withoutAgy } from './support/fake-review.mjs';
import {
  DOSSIE, KIT, NO_SOURCE_ENTRY, PHOTO_ENTRY, SHOTS, resultOf, untilAsked, untilSettled, withoutOrder,
} from './support/archive-search.mjs';
import { personaBodyOf, shipped } from './support/shipped.mjs';
import { newTemporaryFolder } from './support/temporary-folder.mjs';

const SERVER_TEMPORARY_FOLDER = newTemporaryFolder('estudio-search-tmp-');

const LISTA = [PHOTO_ENTRY, NO_SOURCE_ENTRY];

const openSession = (environment) => openAnySession({ ...withoutAgy(), TMPDIR: SERVER_TEMPORARY_FOLDER, ...environment });

const personaText = () => shipped('plugin', 'estudio', 'agents', 'pesquisador-de-arquivo.md');
const personaBody = () => personaBodyOf(personaText());

function startArguments(overrides = {}) {
  return {
    folder: newTemporaryFolder('estudio-video-'),
    range: { from: 4, to: 5 },
    shots: SHOTS,
    kit: KIT,
    dossie: DOSSIE,
    ...overrides,
  };
}

async function startSearch(agy, overrides = {}, environment = {}) {
  const { server } = await openSession({ ...agy.environment, ...environment });
  const args = startArguments(overrides);
  const answer = resultOf(await callTool(server, 'start_archive_search', args));
  return {
    server, args, answer, poll: async (runId) => resultOf(await callTool(server, 'poll_archive_search', { runId })),
  };
}

const argumentOf = (call, flag) => call.args[call.args.indexOf(flag) + 1];

test('with agy ready, start answers a run id, the instrument agy, the shots and the zero-dollar cost, and does not wait for agy to finish', async () => {
  const agy = standInAgy({ holdUntilReleased: true, opinion: { lista: LISTA } });
  try {
    const { answer, poll } = await startSearch(agy);

    assert.equal(answer.ok, true);
    assert.equal(answer.instrumento, 'agy');
    assert.equal(typeof answer.runId, 'string');
    assert.notEqual(answer.runId, '');
    assert.deepEqual(answer.range, { from: 4, to: 5 });
    assert.equal(answer.shotCount, 2);
    assert.equal(answer.cost.usd, 0);
    assert.match(answer.mensagemParaEla, /2 cenas, em 1 busca/);
    assert.match(answer.mensagemParaEla, /no Antigravity/);
    assert.match(answer.mensagemParaEla, /não gasta dólares nem a sua janela de uso do Claude/);
    assert.equal((await poll(answer.runId)).status, 'running');
    agy.release();
    await untilSettled({ poll }, answer.runId);
  } finally {
    agy.release();
  }
});

test('agy receives the persona file\'s body followed by the run\'s inputs, in a work folder outside the Vídeo that holds those inputs and never names the Vídeo', async () => {
  const agy = standInAgy({ opinion: { lista: LISTA } });

  const { answer, args, poll } = await startSearch(agy);
  await untilSettled({ poll }, answer.runId);

  const [asked] = agy.tasks();
  const prompt = argumentOf(asked, '-p');
  assert.ok(prompt.startsWith(personaBody()), 'the prompt opens with the persona body');
  for (const text of [KIT, DOSSIE, ...SHOTS.map((shot) => shot.narracao), ...SHOTS.map((shot) => shot.busca)]) {
    assert.ok(prompt.includes(text), `the prompt carries "${text}"`);
  }
  assert.ok(!prompt.includes(args.folder), 'the prompt never names the Vídeo folder');
  const workFolder = fs.realpathSync(asked.folder);
  assert.ok(!workFolder.startsWith(`${fs.realpathSync(args.folder)}${path.sep}`), 'the work folder is outside the Vídeo');
  assert.ok(asked.files.includes('inputs.json'));
  const inputs = JSON.parse(fs.readFileSync(path.join(workFolder, 'inputs.json'), 'utf8'));
  assert.deepEqual(withoutOrder(inputs.shots), SHOTS);
  assert.deepEqual(inputs.range, { from: 4, to: 5 });
  assert.equal(inputs.kit, KIT);
  assert.equal(inputs.dossie, DOSSIE);
  assert.ok(!JSON.stringify(inputs).includes(args.folder), 'the inputs never name the Vídeo folder');
  assert.deepEqual(fs.readdirSync(args.folder), [], 'the Vídeo folder is untouched');
});

test('the inputs carry the media catalogue: its sources with their hosts, its search categories and the allowed licences', async () => {
  const agy = standInAgy({ opinion: { lista: LISTA } });
  const catalogue = JSON.parse(fs.readFileSync(path.join(pluginRoot, 'fontes-de-midia.json'), 'utf8'));

  const { answer, poll } = await startSearch(agy);
  await untilSettled({ poll }, answer.runId);

  const [asked] = agy.tasks();
  const inputs = JSON.parse(fs.readFileSync(path.join(asked.folder, 'inputs.json'), 'utf8'));
  assert.deepEqual(inputs.catalogo.licencasPermitidas, catalogue.licencasPermitidas);
  assert.deepEqual(inputs.catalogo.busca, catalogue.busca);
  assert.deepEqual(inputs.catalogo.fontes, catalogue.fontes);
});

test('agy is asked for the Lista in the CLI\'s default mode, with the Gemini model and no print timeout', async () => {
  const agy = standInAgy({ opinion: { lista: LISTA } });

  const { answer, poll } = await startSearch(agy);
  await untilSettled({ poll }, answer.runId);

  const [asked] = agy.tasks();
  assert.equal(asked.args.includes('--mode'), false);
  assert.equal(asked.args.includes('--print-timeout'), false);
  assert.equal(argumentOf(asked, '--model'), AGY_MODEL);
  const schema = JSON.parse(argumentOf(asked, '--json-schema'));
  assert.equal(schema.type, 'object');
  assert.deepEqual(schema.required, ['lista']);
  assert.deepEqual(schema.properties.lista.items.properties.status.enum, ['encontrado', 'nenhum']);
});

test('the search runs on while the review\'s time limit has long passed, and finishes with the Lista when agy answers', async () => {
  const agy = standInAgy({ holdUntilReleased: true, opinion: { lista: LISTA } });
  const reviewLimitMs = 300;
  const killGraceMs = 2000;

  try {
    const { answer, poll } = await startSearch(agy, {}, { ESTUDIO_AGY_TIMEOUT_MS: String(reviewLimitMs) });
    await sleep(reviewLimitMs + killGraceMs + 600);

    const running = await poll(answer.runId);
    assert.equal(running.status, 'running');
    assert.ok(running.elapsedSeconds >= 2, `the run says how long it has been going: ${running.elapsedSeconds}`);
    agy.release();
    const finished = await untilSettled({ poll }, answer.runId);
    assert.equal(finished.status, 'finished');
    assert.deepEqual(finished.lista, LISTA);
  } finally {
    agy.release();
  }
});

for (const [label, agy, reason] of [
  ['an agy that is not installed', { environment: withoutAgy(), tasks: () => [] }, 'absent'],
  ['an agy that is not signed in', standInAgy({ signedIn: false }), 'not-signed-in'],
  ['an agy whose plan has no Gemini model', standInAgy({ model: 'claude-opus-5-5-high' }), 'no-gemini-model'],
]) {
  test(`${label} makes start answer the instrument claude with a work folder that exists and the reason, and launches nothing`, async () => {
    const { answer, args } = await startSearch(agy);

    assert.equal(answer.ok, true);
    assert.equal(answer.instrumento, 'claude');
    assert.equal(answer.reason, reason);
    assert.equal(typeof answer.message, 'string');
    assert.equal(answer.runId, undefined);
    assert.deepEqual(answer.range, { from: 4, to: 5 });
    assert.equal(answer.shotCount, 2);
    assert.match(answer.mensagemParaEla, /2 cenas, em 1 busca/);
    assert.match(answer.mensagemParaEla, /no próprio Claude/);
    assert.match(answer.mensagemParaEla, /mas gasta a sua janela de uso do Claude/);
    assert.equal(fs.statSync(answer.folder).isDirectory(), true);
    assert.ok(!path.resolve(answer.folder).startsWith(`${path.resolve(args.folder)}${path.sep}`), 'the work folder is outside the Vídeo');
    const inputs = JSON.parse(fs.readFileSync(path.join(answer.folder, 'inputs.json'), 'utf8'));
    assert.deepEqual(withoutOrder(inputs.shots), SHOTS);
    assert.equal(inputs.kit, KIT);
    assert.equal(inputs.dossie, DOSSIE);
    assert.equal(agy.tasks().length, 0);
  });
}

test('the persona file names every input the run gives it, so the rules and the inputs never drift apart', async () => {
  const { answer } = await startSearch(standInAgy({ signedIn: false }));
  const inputs = JSON.parse(fs.readFileSync(path.join(answer.folder, 'inputs.json'), 'utf8'));
  const names = [...Object.keys(inputs), ...inputs.shots.flatMap((shot) => Object.keys(shot)), ...Object.keys(inputs.catalogo), ...Object.keys(inputs.catalogo.fontes[0])];

  const persona = personaText();

  for (const name of names) assert.ok(persona.includes(`\`${name}\``), `the persona names ${name}`);
});

test('the persona file describes every field of a Lista entry that agy is asked to answer, busca included', async () => {
  const agy = standInAgy({ opinion: { lista: LISTA } });
  const { answer, poll } = await startSearch(agy);
  await untilSettled({ poll }, answer.runId);
  const [asked] = agy.tasks();
  const entryFields = Object.keys(JSON.parse(argumentOf(asked, '--json-schema')).properties.lista.items.properties);

  const persona = personaText();

  assert.ok(entryFields.includes('busca'));
  for (const name of entryFields) assert.ok(persona.includes(`\`${name}\``), `the persona describes ${name}`);
});

test('what agy writes into its work folder is still there when the run has finished, for the Lista to be checked against', async () => {
  const agy = standInAgy({ writes: { 'cena-4.jpg': 'pretend jpeg bytes' }, opinion: { lista: LISTA } });

  const { answer, poll } = await startSearch(agy);
  const finished = await untilSettled({ poll }, answer.runId);

  assert.equal(finished.status, 'finished');
  const [asked] = agy.tasks();
  assert.equal(fs.readFileSync(path.join(asked.folder, 'cena-4.jpg'), 'utf8'), 'pretend jpeg bytes');
  assert.ok(fs.existsSync(path.join(asked.folder, 'inputs.json')));
});

test('poll answers failed with the reason when agy stops without an answer', async () => {
  const agy = standInAgy({ review: 'fails' });

  const { answer, poll } = await startSearch(agy);
  const settled = await untilSettled({ poll }, answer.runId);

  assert.equal(settled.ok, true);
  assert.equal(settled.status, 'failed');
  assert.equal(settled.reason, 'failed');
  assert.match(settled.message, /stopped without an answer \(exit 3, status none\): quota exhausted for this plan/);
});

test('a running poll counts the files agy has put in its work folder so far, so a working search shows progress', async () => {
  const agy = standInAgy({ writes: { 'cena-4.jpg': 'pretend jpeg bytes', 'cena-5.mp4': 'pretend film' }, holdUntilReleased: true, opinion: { lista: LISTA } });
  try {
    const { answer, poll } = await startSearch(agy);
    let running = await poll(answer.runId);
    for (let attempt = 0; attempt < 200 && running.filesInWorkFolder < 2; attempt += 1) {
      await sleep(25);
      running = await poll(answer.runId);
    }

    assert.equal(running.status, 'running');
    assert.equal(running.filesInWorkFolder, 2);
  } finally {
    agy.release();
  }
});

test('a range agy failed on is started again with afterAgyFailed, which skips a ready agy and answers the instrument claude with a work folder', async () => {
  const agy = standInAgy({ review: 'fails' });
  const { server, args, answer, poll } = await startSearch(agy);
  const { reason } = await untilSettled({ poll }, answer.runId);

  const again = resultOf(await callTool(server, 'start_archive_search', { ...args, afterAgyFailed: reason }));

  assert.equal(again.instrumento, 'claude');
  assert.equal(again.reason, 'agy-failed');
  assert.match(again.mensagemParaEla, /gasta a sua janela de uso do Claude/);
  assert.deepEqual(withoutOrder(JSON.parse(fs.readFileSync(path.join(again.folder, 'inputs.json'), 'utf8')).shots), SHOTS);
  assert.equal(agy.tasks().length, 1);
});

for (const [label, behaviour, expectedMessage] of [
  ['without any structured answer', { review: 'no-output', deniedActions: [{ display_name: 'Bash' }, { action: 'write_file' }] }, /answered without a structured answer the studio can read \(it was refused the tools Bash, write_file\)/],
  ['with a structured answer that is not a Lista', { opinion: { found: 'a harbour' } }, /answered without a Lista de arquivo the studio can read/],
]) {
  test(`poll answers failed as unreadable when agy answers ${label}`, async () => {
    const agy = standInAgy(behaviour);

    const { answer, poll } = await startSearch(agy);
    const settled = await untilSettled({ poll }, answer.runId);

    assert.equal(settled.status, 'failed');
    assert.equal(settled.reason, 'unreadable');
    assert.match(settled.message, expectedMessage);
  });
}

test('poll answers unknown-run for an id the server never started', async () => {
  const { server } = await openSession({});

  const polled = resultOf(await callTool(server, 'poll_archive_search', { runId: 'never-started' }));

  assert.equal(polled.ok, true);
  assert.equal(polled.status, 'unknown-run');
  assert.match(polled.message, /relaunch/);
});

test('a run lives in the memory of its server only: a new session answers unknown-run for it', async () => {
  const agy = standInAgy({ opinion: { lista: LISTA } });
  const { server, answer, poll } = await startSearch(agy);
  assert.equal((await untilSettled({ poll }, answer.runId)).status, 'finished');
  await server.stop();

  const { server: restarted } = await openSession(agy.environment);
  const polled = resultOf(await callTool(restarted, 'poll_archive_search', { runId: answer.runId }));

  assert.equal(polled.status, 'unknown-run');
});

test('several runs at once each get their own id and work folder and finish on their own', async () => {
  const agy = standInAgy({ holdUntilReleased: true, opinion: { lista: LISTA } });
  try {
    const { server } = await openSession(agy.environment);
    const poll = async (runId) => resultOf(await callTool(server, 'poll_archive_search', { runId }));
    const started = [];
    for (const range of [{ from: 4, to: 4 }, { from: 5, to: 5 }, { from: 4, to: 5 }]) {
      const shots = SHOTS.filter((shot) => shot.cena >= range.from && shot.cena <= range.to);
      started.push(resultOf(await callTool(server, 'start_archive_search', startArguments({ range, shots }))));
    }
    await untilAsked(agy, 3);

    assert.equal(new Set(started.map((answer) => answer.runId)).size, 3);
    for (const answer of started) assert.equal((await poll(answer.runId)).status, 'running');
    assert.equal(new Set(agy.tasks().map((call) => fs.realpathSync(call.folder))).size, 3);
    agy.release();
    for (const answer of started) assert.equal((await untilSettled({ poll }, answer.runId)).status, 'finished');
  } finally {
    agy.release();
  }
});

const isAlive = (pid) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};

test('when the session ends the server stops the runs in flight, so no agy outlives it', async () => {
  const agy = standInAgy({ holdUntilReleased: true, opinion: { lista: LISTA } });
  try {
    const { server } = await startSearch(agy);
    await untilAsked(agy, 1);
    const [{ pid }] = agy.tasks();
    assert.equal(isAlive(pid), true);

    const stopped = await Promise.race([server.stop().then(() => true), sleep(5000).then(() => false)]);

    assert.equal(stopped, true, 'the server exits when its session ends');
    for (let attempt = 0; attempt < 80 && isAlive(pid); attempt += 1) await sleep(25);
    assert.equal(isAlive(pid), false, 'agy was stopped with the server');
  } finally {
    agy.release();
  }
});

const OVERSIZED_DOSSIE = 'Pliny the Younger, letters VI.16 and VI.20. '.repeat(3500);

test('with agy ready, a range whose inputs are too large for the command line of agy still runs on agy, which is told to read them from inputs.json', async () => {
  const agy = standInAgy({ opinion: { lista: LISTA } });

  const { answer, poll } = await startSearch(agy, { dossie: OVERSIZED_DOSSIE });
  await untilSettled({ poll }, answer.runId);

  assert.equal(answer.instrumento, 'agy');
  const [asked] = agy.tasks();
  const prompt = argumentOf(asked, '-p');
  assert.ok(prompt.startsWith(personaBody()), 'the prompt opens with the persona body');
  assert.match(prompt, /read the file `inputs\.json` in your work folder/);
  assert.ok(!prompt.includes(OVERSIZED_DOSSIE.slice(0, 200)), 'the Dossiê is not in the prompt');
  assert.ok(Buffer.byteLength(prompt) < 30000, 'the prompt fits the shortest command line');
  assert.equal(JSON.parse(fs.readFileSync(path.join(asked.folder, 'inputs.json'), 'utf8')).dossie, OVERSIZED_DOSSIE);
});

test('a range of any size goes to the Claude agent, which reads the inputs from the work folder', async () => {
  const { answer } = await startSearch(standInAgy({ signedIn: false }), { dossie: OVERSIZED_DOSSIE });

  assert.equal(answer.instrumento, 'claude');
  assert.equal(JSON.parse(fs.readFileSync(path.join(answer.folder, 'inputs.json'), 'utf8')).dossie, OVERSIZED_DOSSIE);
});

const INVALID_STARTS = [
  ['a Vídeo folder that is not absolute', { folder: 'videos/pompeia' }],
  ['a Vídeo folder that does not exist', { folder: path.join(newTemporaryFolder('estudio-missing-'), 'nowhere') }],
  ['no shots', { shots: [] }],
  ['a range that ends before it starts', { range: { from: 5, to: 4 } }],
  ['a shot outside the range', { range: { from: 4, to: 4 } }],
  ['a scene answered twice', { shots: [SHOTS[0], { ...SHOTS[1], cena: 4 }] }],
  ['a shot that ends before it starts', { shots: [{ ...SHOTS[0], inicio: 20, fim: 12 }, SHOTS[1]] }],
  ['a shot with no narration words', { shots: [{ ...SHOTS[0], narracao: '' }, SHOTS[1]] }],
  ['a shot with a source the catalogue does not know', { shots: [{ ...SHOTS[0], fonte: 'google-images' }, SHOTS[1]] }],
  ['a shot that is neither a photo nor a clip', { shots: [{ ...SHOTS[0], midia: 'audio' }, SHOTS[1]] }],
  ['a clip that does not say whether it is the event or an illustration', { shots: [SHOTS[0], { ...SHOTS[1], registro: undefined }] }],
  ['a clip whose page is not a web address', { shots: [SHOTS[0], { ...SHOTS[1], pagina: 'File:Ash.webm' }] }],
  ['no Kit rules', { kit: '' }],
  ['no Dossiê de fontes', { dossie: undefined }],
  ['an afterAgyFailed that is not a reason a poll gives', { afterAgyFailed: 'bored' }],
  ['an empty refusedRunId', { refusedRunId: '' }],
];

for (const [label, overrides] of INVALID_STARTS) {
  test(`start refuses ${label} and launches nothing`, async () => {
    const agy = standInAgy();
    const { server } = await openSession(agy.environment);

    const result = await callTool(server, 'start_archive_search', startArguments(overrides));

    assert.equal(result.isError, true);
    assert.equal(result.structuredContent.ok, false);
    assert.equal(result.structuredContent.reason, 'invalid');
    assert.equal(agy.tasks().length, 0);
  });
}

test('poll refuses a request with no run id', async () => {
  const { server } = await openSession({});

  const result = await callTool(server, 'poll_archive_search', {});

  assert.equal(result.isError, true);
  assert.equal(result.structuredContent.reason, 'invalid');
});

test('a shot that asks for a clip carries the page the research found, and both carry what the Plano says they show', async () => {
  const shots = [{ ...SHOTS[0], visual: 'gravura do Vesúvio em 1822' }, { ...SHOTS[1], registro: 'acontecimento', pagina: 'https://commons.wikimedia.org/wiki/File:Ash.webm' }];
  const { answer } = await startSearch(standInAgy({ signedIn: false }), { shots });
  const inputs = JSON.parse(fs.readFileSync(path.join(answer.folder, 'inputs.json'), 'utf8'));

  assert.deepEqual(withoutOrder(inputs.shots), shots);
});

test('each shot of the inputs carries its sources in the order to search them: its own, its first category, then the rest of the catalogue; a clip, only the sources of footage', async () => {
  const shots = [SHOTS[0], { ...SHOTS[1], fonte: 'nasa' }];
  const { answer } = await startSearch(standInAgy({ signedIn: false }), { shots });
  const inputs = JSON.parse(fs.readFileSync(path.join(answer.folder, 'inputs.json'), 'utf8'));

  assert.deepEqual(inputs.shots.map(({ ordem }) => ordem), [
    ['wikimedia-commons', 'smithsonian', 'the-met', 'internet-archive', 'pexels', 'pixabay', 'nasa', 'esa-eso', 'natural-earth'],
    ['nasa', 'wikimedia-commons', 'pexels', 'pixabay', 'internet-archive'],
  ]);
  assert.deepEqual(inputs.shots.map(({ ordemDaFotografia }) => ordemDaFotografia), [
    undefined,
    ['nasa', 'esa-eso', 'wikimedia-commons', 'pexels', 'pixabay', 'internet-archive', 'smithsonian', 'the-met', 'natural-earth'],
  ]);
});
