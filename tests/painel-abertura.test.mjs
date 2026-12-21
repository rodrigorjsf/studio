import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  VIDEO, clockOf, dataFolderWithNode, estudioWithVideos, eventsOf, followStream, openPainel, openPainelAsync, painelFolderIn, report, reportAll, request, serversOf, stateAt, stopPainel,
} from './support/painel.mjs';
import { setTimeout as wait } from 'node:timers/promises';
import { browserMissing, openBrowser } from './support/navegador.mjs';
import { sessionOf } from './support/painel-sessao.mjs';
import { pluginRoot } from './support/mcp-session.mjs';
import { newTemporaryFolder } from './support/temporary-folder.mjs';
import {
  QUIET_MS, isQuiet, pageContact, quietFor,
} from '../plugin/estudio/scripts/lib/painel-encerramento.mjs';
import { painelFolderOf } from '../plugin/estudio/scripts/lib/painel-registro.mjs';

const NOW = Date.UTC(2026, 11, 20, 12, 0, 0);
const SECOND = 1000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;
const QUIET = 5 * MINUTE;
const ABANDONED = 6 * HOUR;
const CHECKED_FOR = 2 * SECOND;

const untilPersonaStops = (events) => events.slice(0, events.findIndex((event) => event.hook_event_name === 'SubagentStop'));

async function untilRefused(painel) {
  const deadline = Date.now() + 5000;
  while (Date.now() < deadline) {
    try {
      await request(painel.address, 'estado');
    } catch {
      return;
    }
    await wait(50);
  }
  throw new Error('the server still answers');
}

test('commands that ask at the same moment for the Painel of one Estúdio start one server and answer one address', async () => {
  const estudio = estudioWithVideos();
  const data = dataFolderWithNode();
  const answers = await Promise.all(Array.from({ length: 5 }, () => openPainelAsync(estudio, data)));
  assert.deepEqual(answers.map((answer) => answer.open), Array(5).fill(true));
  assert.equal(new Set(answers.map((answer) => answer.address)).size, 1);
  assert.equal(serversOf(data).length, 1);
  assert.deepEqual((await stateAt(answers[0].address)).personas, []);
  stopPainel(answers[0]);
});

test('a page that connects after the events were logged is sent the work already running, and a reload is sent the same state', async () => {
  const estudio = estudioWithVideos();
  const data = dataFolderWithNode();
  const painel = openPainel(estudio, data, { now: NOW });
  reportAll(untilPersonaStops(eventsOf('persona-in-background')), { estudio, data, clock: clockOf(NOW - 90 * SECOND, SECOND) });

  const first = followStream(painel);
  const shown = await first.until((state) => state.personas.length === 1);
  first.close();
  assert.deepEqual(
    { persona: shown.personas[0].persona, video: shown.personas[0].video, status: shown.personas[0].status, sentence: shown.personas[0].sentence },
    { persona: 'critico-de-roteiro', video: VIDEO, status: 'working', sentence: 'Lendo o roteiro para julgá-lo' },
  );

  const reloaded = followStream(painel);
  assert.deepEqual(await reloaded.until((state) => state.personas.length === 1), shown);
  reloaded.close();
  assert.deepEqual(await stateAt(painel.address), shown);
  assert.deepEqual(await stateAt(painel.address), shown);
  stopPainel(painel);
});

const PERSONAS_SHOWN = "JSON.stringify([...document.querySelectorAll('#personas > .persona')].map((item) => [...item.children].slice(0, 3).map((child) => child.textContent)))";

test('a page opened after the events were logged lists the work already running, and a reloaded page lists the same', { skip: browserMissing() }, async () => {
  const estudio = estudioWithVideos();
  const data = dataFolderWithNode();
  const painel = openPainel(estudio, data, { now: NOW });
  reportAll(untilPersonaStops(eventsOf('persona-in-background')), { estudio, data, clock: clockOf(NOW - 90 * SECOND, SECOND) });
  const running = JSON.stringify([['Crítico de roteiro', `Vídeo: ${VIDEO}`, 'Lendo o roteiro para julgá-lo']]);
  const page = await openBrowser();
  try {
    await page.open(painel.address);
    await page.until(PERSONAS_SHOWN, running);
    await page.evaluate("window.beforeReload = 'yes'");
    await page.open(painel.address);
    await page.until(`String(window.beforeReload) + ${PERSONAS_SHOWN}`, `undefined${running}`);
  } finally {
    await page.close();
    stopPainel(painel);
  }
});

test('the logs a killed server left, with its address and its reasons, are deleted when the Painel is asked for again', async () => {
  const estudio = estudioWithVideos();
  const data = dataFolderWithNode();
  const killed = openPainel(estudio, data);
  reportAll(eventsOf('persona-in-background'), { estudio, data });
  report({ hook_event_name: 'Stop' }, { estudio, data, input: 'não é json' });
  const folder = painelFolderIn(data);
  process.kill(killed.pid, 'SIGKILL');
  await untilRefused(killed);
  assert.deepEqual(fs.readdirSync(folder).sort(), ['motivos.jsonl', 'painel.json', 'sessoes']);
  assert.equal(fs.readdirSync(path.join(folder, 'sessoes')).length, 1);

  const again = openPainel(estudio, data);
  assert.equal(again.open, true);
  assert.notEqual(again.address, killed.address);
  assert.deepEqual(fs.readdirSync(folder), ['painel.json']);
  assert.deepEqual((await stateAt(again.address)).personas, []);
  stopPainel(again);
});

function painelWithSession({ endedAgo, lastNewsAgo, holdEnd = false }) {
  const estudio = estudioWithVideos();
  const data = dataFolderWithNode();
  const session = sessionOf(1);
  const events = endedAgo === undefined ? [session.started(), session.prompted()] : [session.started(), session.prompted(), session.stopped(), session.ended()];
  const clock = clockOf(NOW - (endedAgo ?? lastNewsAgo) - (events.length - 1) * SECOND, SECOND);
  const painel = openPainel(estudio, data, { now: NOW });
  const held = holdEnd ? [events.pop()] : [];
  reportAll(events, { estudio, data, clock });
  return {
    estudio, data, painel, folder: painelFolderIn(data), end: () => reportAll(held, { estudio, data, clock }),
  };
}

async function untilStopped({ folder, data }) {
  const deadline = Date.now() + 6000;
  while (fs.existsSync(path.join(folder, 'painel.json')) && Date.now() < deadline) await wait(50);
  assert.equal(fs.existsSync(path.join(folder, 'painel.json')), false, 'the Painel never stopped');
  assert.deepEqual(serversOf(data), []);
}

const stillOpen = ({ folder, data }) => fs.existsSync(path.join(folder, 'painel.json')) && serversOf(data).length === 1;

test('the server stops by itself when no session is open and no page watches for the quiet period, and deletes its logs and takes its address away', async () => {
  const ended = painelWithSession({ endedAgo: QUIET, holdEnd: true });
  assert.deepEqual(fs.readdirSync(path.join(ended.folder, 'sessoes')), [`${sessionOf(1).id}.jsonl`]);
  assert.equal(stillOpen(ended), true);
  ended.end();
  const abandoned = painelWithSession({ lastNewsAgo: ABANDONED });
  for (const scene of [ended, abandoned]) {
    await untilStopped(scene);
    assert.deepEqual(fs.readdirSync(scene.folder), []);
    await assert.rejects(request(scene.painel.address, 'estado'));
    reportAll(eventsOf('persona-in-background'), scene);
    assert.deepEqual(fs.readdirSync(scene.folder), []);
  }
  const again = openPainel(ended.estudio, ended.data);
  assert.equal(again.open, true);
  assert.notEqual(again.address, ended.painel.address);
  stopPainel(again);
});

test('asking how many pages watch is no contact of a page, so the command that opens the Painel does not keep the server up', async () => {
  const ended = painelWithSession({ endedAgo: QUIET, holdEnd: true });
  assert.equal((await request(ended.painel.address, 'paginas')).status, 200);
  ended.end();
  await untilStopped(ended);
});

test('the server does not stop before the quiet period has passed since the last session ended, while a session is open, or while a page watches or has just asked', async () => {
  const watched = painelWithSession({ endedAgo: HOUR, holdEnd: true });
  const asked = painelWithSession({ endedAgo: HOUR, holdEnd: true });
  const scenes = {
    'a session ended a moment short of the quiet period ago': painelWithSession({ endedAgo: QUIET - 1 }),
    'a session open that gave news an hour ago': painelWithSession({ lastNewsAgo: HOUR }),
    'a session open that gave news a moment short of the limit ago': painelWithSession({ lastNewsAgo: ABANDONED - 1 }),
    'a page watching, an hour after the last session ended': watched,
    'a page that asked for the state, an hour after the last session ended': asked,
  };
  const watching = followStream(watched.painel);
  await watching.until((state) => state.directors.length === 1);
  await stateAt(asked.painel.address);
  watched.end();
  asked.end();
  await wait(CHECKED_FOR);
  for (const [name, scene] of Object.entries(scenes)) {
    assert.equal(stillOpen(scene), true, name);
    assert.ok(fs.existsSync(path.join(scene.folder, 'sessoes')), name);
  }
  watching.close();
  for (const scene of Object.values(scenes)) stopPainel(scene.painel);
});

test('the quiet period is counted from the last news of the sessions, from the last page seen, and from the start of the server only when there was no session', () => {
  assert.equal(QUIET_MS, 5 * MINUTE);
  assert.equal(quietFor([], { now: 10 * MINUTE, startedAt: 4 * MINUTE }), 6 * MINUTE);
  assert.equal(quietFor([], { now: 10 * MINUTE, startedAt: 4 * MINUTE, pageSeenAt: 9 * MINUTE }), MINUTE);
  assert.equal(quietFor([], { now: 10 * MINUTE, startedAt: 4 * MINUTE, pageSeenAt: 2 * MINUTE }), 6 * MINUTE);
  assert.equal(isQuiet([], { now: 5 * MINUTE - 1, startedAt: 0 }), false);
  assert.equal(isQuiet([], { now: 5 * MINUTE, startedAt: 0 }), true);

  const closed = [{ t: MINUTE, session: 's-1', type: 'session-start' }, { t: 2 * MINUTE, session: 's-1', type: 'session-end' }];
  assert.equal(quietFor(closed, { now: 10 * MINUTE, startedAt: 10 * MINUTE }), 8 * MINUTE);
  assert.equal(quietFor(closed, { now: 10 * MINUTE, startedAt: 0, pageSeenAt: 7 * MINUTE }), 3 * MINUTE);

  const open = [{ t: MINUTE, session: 's-1', type: 'session-start' }, { t: 3 * MINUTE, session: 's-1', type: 'prompt' }];
  assert.equal(quietFor(open, { now: 2 * HOUR, startedAt: 0 }), 0);
  assert.equal(quietFor(open, { now: 3 * MINUTE + ABANDONED, startedAt: 0 }), ABANDONED);
  assert.equal(quietFor(closed, { now: 10 * MINUTE, startedAt: 0, pageWatching: true }), 0);

  const second = [...closed, { t: 4 * MINUTE, session: 's-2', type: 'session-start' }];
  assert.equal(quietFor(second, { now: 30 * MINUTE, startedAt: 0 }), 0);
  assert.equal(quietFor([...second, { t: 6 * MINUTE, session: 's-2', type: 'session-end' }], { now: 30 * MINUTE, startedAt: 0 }), 24 * MINUTE);
});

test('a page counts as seen when it asks, when it starts to watch and when it stops watching, and as watching only in between', () => {
  let at = 0;
  const page = pageContact(() => at);
  assert.deepEqual(page.moment(), { pageSeenAt: null, pageWatching: false });
  at = 1000;
  page.opened();
  at = 9000;
  assert.deepEqual(page.moment(), { pageSeenAt: 1000, pageWatching: true });
  at = 20000;
  page.closed();
  assert.deepEqual(page.moment(), { pageSeenAt: 20000, pageWatching: false });
  at = 30000;
  page.asked();
  assert.deepEqual(page.moment(), { pageSeenAt: 30000, pageWatching: false });
});

const refusalOf = (estudio, data, plugin = pluginRoot) => {
  const started = Date.now();
  const ran = spawnSync(process.execPath, [path.join(plugin, 'scripts', 'estudio.mjs'), 'painel', estudio, data], { encoding: 'utf8' });
  return { answer: JSON.parse(ran.stdout), status: ran.status, stderr: ran.stderr, tookMs: Date.now() - started };
};

function pluginWhoseServerExits(code) {
  const copy = newTemporaryFolder('estudio-painel-plugin-');
  fs.cpSync(path.join(pluginRoot, 'scripts'), path.join(copy, 'scripts'), { recursive: true });
  fs.cpSync(path.join(pluginRoot, 'painel'), path.join(copy, 'painel'), { recursive: true });
  fs.writeFileSync(path.join(copy, 'painel', 'servidor.mjs'), `process.exit(${code});\n`);
  return copy;
}

const canMakeFolderUnwritable = process.platform !== 'win32' && process.getuid?.() !== 0;

test('a Painel that cannot start answers at once with the reason: not an Estúdio, no data folder, or a server that ends before it listens', () => {
  const estudio = estudioWithVideos();
  const data = dataFolderWithNode();
  assert.deepEqual(refusalOf(newTemporaryFolder('estudio-fora-'), data).answer, { open: false, reason: 'not-estudio' });
  assert.deepEqual(refusalOf(estudio, path.join(data, 'não existe')).answer, { open: false, reason: 'no-data-folder' });
  for (const [code, reason] of [[3, 'cannot-listen'], [4, 'cannot-write'], [1, 'did-not-start']]) {
    const refused = refusalOf(estudio, data, pluginWhoseServerExits(code));
    assert.deepEqual({ answer: refused.answer, status: refused.status, stderr: refused.stderr }, { answer: { open: false, reason }, status: 0, stderr: '' }, `exit ${code}`);
    assert.ok(refused.tookMs < 5000, `exit ${code} took ${refused.tookMs} ms`);
  }
  assert.deepEqual(fs.readdirSync(painelFolderOf(data, estudio)), []);
});

test('a Painel whose folder cannot be written answers with the reason, and leaves nothing running', { skip: canMakeFolderUnwritable ? false : 'a folder cannot be made unwritable for this user here' }, () => {
  const estudio = estudioWithVideos();
  const data = dataFolderWithNode();
  const folder = painelFolderOf(data, estudio);
  fs.mkdirSync(folder, { recursive: true });
  fs.chmodSync(folder, 0o500);
  try {
    assert.deepEqual(refusalOf(estudio, data).answer, { open: false, reason: 'cannot-write' });
    assert.deepEqual(serversOf(data), []);
  } finally {
    fs.chmodSync(folder, 0o700);
  }
});

const serverFile = path.join(pluginRoot, 'painel', 'servidor.mjs');
const noLoopback = fileURLToPath(new URL('./support/no-loopback.mjs', import.meta.url));

test('the server ends with its own code when it cannot listen on the loopback address and when it cannot write its address', { skip: canMakeFolderUnwritable ? false : 'a folder cannot be made unwritable for this user here' }, () => {
  const estudio = estudioWithVideos();
  const data = dataFolderWithNode();
  const folder = painelFolderOf(data, estudio);
  fs.mkdirSync(folder, { recursive: true });
  assert.equal(spawnSync(process.execPath, ['--import', noLoopback, serverFile, estudio, data], { timeout: 10000 }).status, 3);
  fs.chmodSync(folder, 0o500);
  try {
    assert.equal(spawnSync(process.execPath, [serverFile, estudio, data], { timeout: 10000 }).status, 4);
  } finally {
    fs.chmodSync(folder, 0o700);
  }
});
