import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  PROJECT, VIDEO, clockOf, dataFolderWithNode, estudioWithVideos, eventsOf, openPainel, reportAll, stopPainel,
} from './support/painel.mjs';
import { sessionOf } from './support/painel-sessao.mjs';
import { browserMissing, openBrowser, wait } from './support/navegador.mjs';
import {
  TEXT_SELECTORS, accessibleTree, inThePage, measureLayout, measureMotion, measureReadability,
} from './support/painel-pagina.mjs';
import { newTemporaryFolder } from './support/temporary-folder.mjs';

const PLAIN_TITLE = 'Painel do Estúdio';
const WAITING_TITLE = 'Esperando por você · Painel do Estúdio';
const PHONE_WIDTH = 360;
const READABLE_CONTRAST = 4.5;
const LONG_VIDEO = 'um_video_com_um_nome_tao_comprido_que_nenhuma_linha_de_360_pixels_o_comporta_sozinho';
const SPACED_VIDEO = 'Vídeo número dois com espaços';

const PERSONAS_SHOWN = "JSON.stringify([...document.querySelectorAll('#personas > li')].map((item) => [...item.children].map((child) => child.textContent)))";
const EVENTS_SHOWN = "JSON.stringify([...document.querySelectorAll('#eventos > li')].map((item) => item.textContent.replace(/^\\d\\d:\\d\\d:\\d\\d · /, '')))";
const text = (id) => `document.getElementById('${id}').textContent`;
const PERSONA_COUNT = "document.querySelectorAll('#personas > li').length";

const personasOf = async (page) => JSON.parse(await page.evaluate(PERSONAS_SHOWN));
const eventsOnPage = async (page) => JSON.parse(await page.evaluate(EVENTS_SHOWN));
const indexOfEvent = (events, name, tool) => events.findIndex((event) => event.hook_event_name === name && (tool === undefined || event.tool_name === tool));

async function livePainel(videos = []) {
  const estudio = estudioWithVideos(...videos);
  const data = dataFolderWithNode();
  const painel = openPainel(estudio, data);
  const page = await openBrowser();
  return {
    estudio,
    painel,
    page,
    scene: { estudio, data, clock: clockOf(Date.now(), 50) },
    async close() {
      await page.close();
      stopPainel(painel);
    },
  };
}

test('the text list of the page changes as the recorded events of a Crítico that rejects arrive, and a screen reader is given the same words', { skip: browserMissing() }, async () => {
  const live = await livePainel();
  const { page, scene } = live;
  const events = eventsOf('critic-rejects');
  const launch = indexOfEvent(events, 'PreToolUse', 'Agent');
  const started = indexOfEvent(events, 'SubagentStart');
  const stopped = indexOfEvent(events, 'SubagentStop');
  try {
    await page.open(live.painel.address);
    await page.until(text('notice'), 'Nenhuma persona trabalhou ainda.');
    assert.deepEqual([await personasOf(page), await eventsOnPage(page)], [[], []]);
    assert.equal(await page.evaluate("document.getElementById('eventos-titulo').hidden"), true);

    reportAll(events.slice(0, launch), scene);
    await page.until(text('diretores'), 'DiretorConduzindo o estúdio');
    assert.deepEqual(await personasOf(page), []);

    reportAll(events.slice(launch, started + 1), scene);
    await page.until(PERSONA_COUNT, 1);
    const [working] = await personasOf(page);
    assert.deepEqual(working.slice(0, 2), ['Crítico de roteiro', `Vídeo: ${VIDEO}`]);
    assert.match(working[3], /^Trabalhando há \d+ segundos?$/);
    assert.equal(await page.evaluate(text('notice')), '');
    assert.deepEqual(await eventsOnPage(page), [`Crítico de roteiro · Vídeo: ${VIDEO} · começou`]);

    reportAll(events.slice(started + 1, stopped), scene);
    await page.until("document.querySelector('#personas > li').children[2].textContent", 'Lendo o roteiro para julgá-lo');

    reportAll(events.slice(stopped, stopped + 1), scene);
    await page.until(`document.querySelector('#personas .resultado')?.textContent ?? ''`, 'Resultado: reprovou: sem gancho');
    const [finished] = await personasOf(page);
    assert.deepEqual(finished.slice(0, 3), ['Crítico de roteiro', `Vídeo: ${VIDEO}`, 'Lendo o roteiro para julgá-lo']);
    assert.match(finished[3], /^Terminou às \d\d:\d\d:\d\d, depois de \d+ segundos?$/);
    assert.deepEqual(await eventsOnPage(page), [`Crítico de roteiro · Vídeo: ${VIDEO} · começou`, `Crítico de roteiro · Vídeo: ${VIDEO} · reprovou: sem gancho`]);
    assert.equal(await page.evaluate("document.getElementById('eventos-titulo').hidden"), false);

    const tree = await accessibleTree(page);
    assert.equal(tree.levelOf(tree.named('heading', PLAIN_TITLE)), 1);
    assert.deepEqual(tree.textUnder(tree.named('list', 'Personas')), [...finished.slice(0, 3), finished[3], 'Resultado: reprovou: sem gancho']);
    assert.deepEqual(tree.textUnder(tree.named('list', 'Últimos acontecimentos')).map((line) => line.replace(/^\d\d:\d\d:\d\d · /, '')), await eventsOnPage(page));
    assert.deepEqual(tree.textUnder(tree.named('list', 'Diretor')), ['Diretor', 'Conduzindo o estúdio']);
    assert.equal(tree.levelOf(tree.named('heading', 'Crítico de roteiro')), 2);

    reportAll(events.slice(stopped + 1), scene);
    await page.until("document.querySelectorAll('#diretores > li').length", 0);
    assert.deepEqual((await personasOf(page)).map((persona) => persona[0]), ['Crítico de roteiro']);
  } finally {
    await live.close();
  }
});

test('the title of the page and its announcement say when the studio waits for her, from the recorded events of a question, and go back when she answers', { skip: browserMissing() }, async () => {
  const live = await livePainel();
  const { page, scene } = live;
  const events = eventsOf('question-to-her');
  const asked = indexOfEvent(events, 'PermissionRequest');
  const answered = indexOfEvent(events, 'PostToolUse');
  try {
    await page.open(live.painel.address);
    await page.until('document.title', PLAIN_TITLE);

    reportAll(events.slice(0, asked), scene);
    await page.until(text('diretores'), 'DiretorConduzindo o estúdio');
    assert.equal(await page.evaluate('document.title'), PLAIN_TITLE);
    assert.equal(await page.evaluate("document.getElementById('need').hidden"), true);

    reportAll(events.slice(asked, answered), scene);
    await page.until('document.title', WAITING_TITLE);
    assert.equal(await page.evaluate(text('need')), 'O estúdio está esperando por você.');
    assert.equal(await page.evaluate(text('diretores')), 'DiretorEsperando a sua resposta');
    const waiting = await accessibleTree(page);
    assert.ok(waiting.named('RootWebArea', WAITING_TITLE));
    assert.ok(waiting.withRole('status').some((node) => waiting.textUnder(node).includes('O estúdio está esperando por você.')));

    reportAll(events.slice(answered), scene);
    await page.until('document.title', PLAIN_TITLE);
    assert.equal(await page.evaluate("document.getElementById('need').hidden"), true);
    assert.ok((await accessibleTree(page)).named('RootWebArea', PLAIN_TITLE));
  } finally {
    await live.close();
  }
});

function busyStudio({ estudio, scene }) {
  fs.writeFileSync(path.join(estudio, 'projetos', PROJECT, 'videos', LONG_VIDEO, 'video.md'), '---\nstatus: Revisão\nnivel: 1\n---\n# Um vídeo\n');
  const first = sessionOf(1);
  const second = sessionOf(2);
  const promptFor = (video) => `Trabalhe no vídeo projetos/${PROJECT}/videos/${video}`;
  const launch = (session, call, agent, persona, video) => [
    session.launching(call, persona, promptFor(video)), session.launched(call, agent, persona, promptFor(video)), session.personaStarted(agent, persona),
  ];
  reportAll([
    first.started(), first.prompted(),
    ...launch(first, 1, 1, 'critico-de-roteiro', LONG_VIDEO),
    ...launch(first, 2, 2, 'motion-designer', SPACED_VIDEO),
    first.toolStarted(3, 'Bash', { command: 'npx remotion render src/index.ts Video out.mp4' }, 2, 'motion-designer'),
    first.personaStopped(1, 'critico-de-roteiro', 'reprovado\nsem-gancho: "Olá" the opening greets\nsem-promessa: "Hoje" no promise'),
    second.started(), second.prompted(),
    ...launch(second, 1, 1, 'verificador-de-fatos', LONG_VIDEO),
    second.ended(),
    first.permissionRequested('AskUserQuestion', { questions: [] }),
  ], scene);
}

test('at 360 px wide the page fits with nothing wider than the window, and in the light and the dark theme its text is readable', { skip: browserMissing() }, async () => {
  const live = await livePainel([[PROJECT, LONG_VIDEO], [PROJECT, SPACED_VIDEO]]);
  const { page } = live;
  try {
    await page.command('Emulation.setDeviceMetricsOverride', {
      width: PHONE_WIDTH, height: 640, deviceScaleFactor: 1, mobile: false,
    });
    await page.open(live.painel.address);
    await page.until('document.title', PLAIN_TITLE);
    busyStudio(live);
    await page.until(PERSONA_COUNT, 3);
    await page.until(text('need'), 'O estúdio está esperando por você.');
    await page.until("document.querySelectorAll('#esperando > li').length", 1, 8000);
    const statuses = await page.evaluate("JSON.stringify([...document.querySelectorAll('#personas > li')].map((item) => item.className).sort())");
    assert.equal(statuses, JSON.stringify(['persona cut-off', 'persona finished', 'persona working']));

    for (const theme of ['light', 'dark']) {
      await page.command('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: theme }] });
      const layout = await inThePage(page, measureLayout);
      assert.deepEqual(layout, {
        innerWidth: PHONE_WIDTH, viewport: layout.viewport, pageWidth: layout.viewport, sticking: [],
      }, `the ${theme} theme at ${PHONE_WIDTH} px`);
      assert.ok(layout.viewport > PHONE_WIDTH - 30 && layout.viewport <= PHONE_WIDTH, `the window is ${layout.viewport} px wide`);

      const readability = await inThePage(page, measureReadability, TEXT_SELECTORS);
      assert.deepEqual(readability.selectorsChecked.sort(), [...TEXT_SELECTORS].sort(), `the ${theme} theme shows every kind of text`);
      assert.ok(readability.lowest.ratio >= READABLE_CONTRAST, `${theme}: "${readability.lowest.selector}" has a contrast of ${readability.lowest.ratio.toFixed(2)}`);
      assert.ok(theme === 'light' ? readability.pageBackground > 0.8 && readability.pageText < 0.1 : readability.pageBackground < 0.1 && readability.pageText > 0.5, `the ${theme} theme paints the page ${JSON.stringify(readability)}`);
    }
  } finally {
    await live.close();
  }
});

const MOTION_SAMPLES = 8;
const SAMPLE_GAP_MS = 100;
const BEYOND_ONE_CLOCK_TICK_MS = 1300;

async function runningAnimationsOver(page, samples) {
  const seen = [];
  for (let sample = 0; sample < samples; sample += 1) {
    seen.push((await inThePage(page, measureMotion)).running);
    await wait(SAMPLE_GAP_MS);
  }
  return seen;
}

test('with reduced motion asked nothing on the page moves, while it works and when a persona arrives, and the check does see a motion that is let in', { skip: browserMissing() }, async () => {
  const live = await livePainel();
  const { page, scene } = live;
  const session = sessionOf(1);
  const prompt = `Trabalhe no vídeo projetos/${PROJECT}/videos/${VIDEO}`;
  try {
    await page.command('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
    await page.open(live.painel.address);
    await page.until('document.title', PLAIN_TITLE);
    reportAll([
      session.started(), session.prompted(),
      session.launching(1, 'motion-designer', prompt), session.launched(1, 1, 'motion-designer', prompt), session.personaStarted(1, 'motion-designer'),
      session.toolStarted(2, 'Bash', { command: 'npx remotion render src/index.ts Video out.mp4' }, 1, 'motion-designer'),
    ], scene);
    await page.until(PERSONA_COUNT, 1);

    const before = await inThePage(page, measureMotion);
    assert.equal(before.reducedMotionAsked, true);
    assert.deepEqual(await runningAnimationsOver(page, MOTION_SAMPLES), Array(MOTION_SAMPLES).fill(0));
    await wait(BEYOND_ONE_CLOCK_TICK_MS);
    assert.equal((await inThePage(page, measureMotion)).boxes, before.boxes);

    reportAll([session.personaStopped(1, 'motion-designer'), session.launching(3, 'critico-de-roteiro', prompt), session.launched(3, 2, 'critico-de-roteiro', prompt), session.personaStarted(2, 'critico-de-roteiro')], scene);
    await page.until(PERSONA_COUNT, 2);
    assert.deepEqual(await runningAnimationsOver(page, MOTION_SAMPLES), Array(MOTION_SAMPLES).fill(0));

    const settled = await inThePage(page, measureMotion);
    await page.evaluate("document.querySelector('.persona').animate([{ transform: 'translateX(0)' }, { transform: 'translateX(40px)' }], { duration: 1000, iterations: Infinity, direction: 'alternate' }).currentTime = 400");
    await wait(SAMPLE_GAP_MS);
    const moving = await inThePage(page, measureMotion);
    assert.ok(moving.running > 0, 'the check never saw the motion that was let in');
    assert.notEqual(moving.boxes, settled.boxes);
  } finally {
    await live.close();
  }
});

test('the page makes no request beyond its own address, nor tries one that its policy blocks, however the state changes and whichever the theme', { skip: browserMissing() }, async () => {
  const live = await livePainel();
  const { page, scene } = live;
  const requested = page.heard('Network.requestWillBeSent');
  const sockets = page.heard('Network.webSocketCreated');
  const logged = page.heard('Log.entryAdded');
  const session = sessionOf(1);
  try {
    await page.command('Network.enable');
    await page.command('Log.enable');
    await page.command('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'dark' }, { name: 'prefers-reduced-motion', value: 'reduce' }] });
    await page.open(live.painel.address);
    await page.until('document.title', PLAIN_TITLE);
    reportAll([session.started(), session.prompted(), session.launching(1, 'critico-de-roteiro', `projetos/${PROJECT}/videos/${VIDEO}`), session.permissionRequested('AskUserQuestion', { questions: [] })], scene);
    await page.until('document.title', WAITING_TITLE);
    reportAll([session.personaStarted(1, 'critico-de-roteiro'), session.ended()], scene);
    await page.until(PERSONA_COUNT, 1);
    await page.until(text('diretores'), '');

    const address = new URL(live.painel.address);
    const urls = requested.map(({ request }) => request.url);
    assert.deepEqual(urls.map((url) => new URL(url).origin).filter((origin) => origin !== address.origin), []);
    assert.deepEqual(urls.map((url) => new URL(url).pathname.replace(address.pathname, '')).sort(), ['', 'fluxo', 'painel.css', 'painel.js']);
    assert.deepEqual(sockets, []);
    assert.deepEqual(logged.map(({ entry }) => entry).filter(({ level, source }) => level === 'error' || source === 'security').map(({ text }) => text), []);
  } finally {
    await live.close();
  }
});

test('without the headless browser the page tests skip and say why, and on a platform the helper does not drive they say so', () => {
  const nowhere = newTemporaryFolder('estudio-sem-navegador-');
  assert.match(browserMissing(nowhere, 'linux'), /headless browser of the Remotion template is not installed \(npx remotion browser ensure installs it\)/);
  assert.match(browserMissing(nowhere, 'darwin'), /Linux only, not on darwin/);
  assert.match(browserMissing(path.join(nowhere, 'not-there'), 'linux'), /not installed/);
});

test('the page names the art it is drawn with: pixel-agents and its licence, and the MetroCity pack and its licence, in the footer of the page', { skip: browserMissing() }, async () => {
  const live = await livePainel();
  try {
    await live.page.open(live.painel.address);
    await live.page.until(text('notice'), 'Nenhuma persona trabalhou ainda.');
    const credit = await live.page.evaluate(text('creditos'));
    for (const named of ['pixel-agents', 'Pablo De Lucca', 'MIT', 'MetroCity', 'JIK-A-4', 'CC0']) assert.ok(credit.includes(named), named);
    const tree = await accessibleTree(live.page);
    const [footer] = tree.withRole('contentinfo');
    assert.ok(footer, 'the credit sits in a footer landmark');
    assert.match(tree.textUnder(footer).join(' '), /pixel-agents.*MetroCity/);
  } finally {
    await live.close();
  }
});
