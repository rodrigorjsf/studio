import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  PROJECT, VIDEO, eventsOf, livePainel, reportAll, stopPainel,
} from './support/painel.mjs';
import { sessionOf } from './support/painel-sessao.mjs';
import { setTimeout as wait } from 'node:timers/promises';
import { browserMissing, openBrowser } from './support/navegador.mjs';
import {
  TEXT_SELECTORS, accessibleTree, inThePage, measureCanvas, measureLayout, measureMotion, measureReadability,
} from './support/painel-pagina.mjs';
import { pluginRoot } from './support/mcp-session.mjs';
import { newTemporaryFolder } from './support/temporary-folder.mjs';

const PAINEL_FOLDER = path.join(pluginRoot, 'painel');
const CAST = JSON.parse(fs.readFileSync(path.join(PAINEL_FOLDER, 'elenco.json'), 'utf8'));
const SHIPPED_ROUTES = [
  '', 'arte/arte.json', 'arte/sala.png', ...['diretor', 'ajudante', ...Object.keys(CAST.personas)].map((id) => `arte/personagens/${id}.png`), 'cena.mjs', 'desenho.mjs', 'elenco.json', 'fluxo', 'painel.css', 'painel.js',
].sort();
const ATTENTION_COLOR = [232, 137, 12];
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

async function livePage(videos = []) {
  const { estudio, data, painel, clock } = livePainel({ videos, step: 50 });
  const page = await openBrowser();
  return {
    estudio,
    painel,
    page,
    scene: { estudio, data, clock },
    async close() {
      await page.close();
      stopPainel(painel);
    },
  };
}

test('the text list of the page changes as the recorded events of a Crítico that rejects arrive, and a screen reader is given the same words', { skip: browserMissing() }, async () => {
  const live = await livePage();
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
    await page.until(text('diretores'), 'DiretorConduzindo o estúdioÁrea: Direção');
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
    assert.deepEqual(tree.textUnder(tree.named('list', 'Personas')), finished);
    assert.deepEqual([finished[4], finished[5]], ['Resultado: reprovou: sem gancho', 'Área: Sala dos Críticos']);
    assert.deepEqual(tree.textUnder(tree.named('list', 'Últimos acontecimentos')).map((line) => line.replace(/^\d\d:\d\d:\d\d · /, '')), await eventsOnPage(page));
    assert.deepEqual(tree.textUnder(tree.named('list', 'Diretor')), ['Diretor', 'Conduzindo o estúdio', 'Área: Direção']);
    assert.equal(tree.levelOf(tree.named('heading', 'Crítico de roteiro')), 2);

    reportAll(events.slice(stopped + 1), scene);
    await page.until("document.querySelectorAll('#diretores > li').length", 0);
    assert.deepEqual((await personasOf(page)).map((persona) => persona[0]), ['Crítico de roteiro']);
  } finally {
    await live.close();
  }
});

test('the list of personas is no live region: one status line says when a persona starts and when it ends, and the ticking clock is never announced', { skip: browserMissing() }, async () => {
  const live = await livePage();
  const { page, scene } = live;
  const events = eventsOf('critic-rejects');
  const started = indexOfEvent(events, 'SubagentStart');
  const stopped = indexOfEvent(events, 'SubagentStop');
  try {
    await page.open(live.painel.address);
    await page.until(text('notice'), 'Nenhuma persona trabalhou ainda.');
    assert.equal(await page.evaluate("document.getElementById('personas').hasAttribute('aria-live')"), false);
    assert.equal(await page.evaluate("document.getElementById('mudancas').getAttribute('role')"), 'status');

    reportAll(events.slice(0, started + 1), scene);
    await page.until(text('mudancas'), `Crítico de roteiro, Vídeo: ${VIDEO}: começou`);
    await page.evaluate("window.statusChanges = 0; new MutationObserver(() => { window.statusChanges += 1; }).observe(document.getElementById('mudancas'), { childList: true, characterData: true, subtree: true }); 0");
    await wait(2500);
    assert.equal(await page.evaluate('window.statusChanges'), 0);

    reportAll(events.slice(started + 1, stopped + 1), scene);
    await page.until(text('mudancas'), `Crítico de roteiro, Vídeo: ${VIDEO}: terminou`);
  } finally {
    await live.close();
  }
});

test('when the connection drops the page says how to get a new link, and its clocks stop at the last news instead of counting on a dead connection', { skip: browserMissing() }, async () => {
  const live = await livePage();
  const { page, scene } = live;
  const events = eventsOf('critic-rejects');
  const started = indexOfEvent(events, 'SubagentStart');
  const TIME_SHOWN = "document.querySelector('#personas > li').children[3].textContent";
  try {
    await page.open(live.painel.address);
    reportAll(events.slice(0, started + 1), scene);
    await page.until(PERSONA_COUNT, 1);
    stopPainel(live.painel);
    await page.until("document.getElementById('notice').textContent.startsWith('Sem conexão com o Painel')", true);
    assert.match(await page.evaluate(text('notice')), /^Sem conexão com o Painel desde as \d\d:\d\d:\d\d\. A lista mostra a última notícia\. Se o Painel fechou, peça ao Diretor um novo link: "me dá o link do Painel"\.$/);
    const frozen = await page.evaluate(TIME_SHOWN);
    await wait(2500);
    assert.equal(await page.evaluate(TIME_SHOWN), frozen);
  } finally {
    await page.close();
  }
});

test('when the Painel cannot be reached before any news arrives, the page names no moment of a drop and no last news it never had', { skip: browserMissing() }, async () => {
  const PAGE_FILES = { '': 'index.html', 'painel.js': 'painel.js', 'cena.mjs': 'cena.mjs', 'desenho.mjs': 'desenho.mjs', 'painel.css': 'painel.css' };
  const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css' };
  const unreachable = http.createServer((request, response) => {
    const file = PAGE_FILES[request.url.slice(1)];
    if (!file) return response.writeHead(503).end();
    response.writeHead(200, { 'content-type': TYPES[path.extname(file)] });
    return response.end(fs.readFileSync(path.join(PAINEL_FOLDER, 'pagina', file)));
  });
  await new Promise((resolve) => { unreachable.listen(0, '127.0.0.1', resolve); });
  const page = await openBrowser();
  try {
    await page.open(`http://127.0.0.1:${unreachable.address().port}/`);
    await page.until("document.getElementById('notice').textContent.startsWith('Sem conexão com o Painel')", true);
    assert.equal(await page.evaluate(text('notice')), 'Sem conexão com o Painel. Se o Painel fechou, peça ao Diretor um novo link: "me dá o link do Painel".');
  } finally {
    await page.close();
    unreachable.close();
  }
});

test('the title of the page and its announcement say when the studio waits for her, from the recorded events of a question, and go back when she answers', { skip: browserMissing() }, async () => {
  const live = await livePage();
  const { page, scene } = live;
  const events = eventsOf('question-to-her');
  const asked = indexOfEvent(events, 'PermissionRequest');
  const answered = indexOfEvent(events, 'PostToolUse');
  try {
    await page.open(live.painel.address);
    await page.until('document.title', PLAIN_TITLE);

    reportAll(events.slice(0, asked), scene);
    await page.until(text('diretores'), 'DiretorConduzindo o estúdioÁrea: Direção');
    assert.equal(await page.evaluate('document.title'), PLAIN_TITLE);
    assert.equal(await page.evaluate("document.getElementById('need').hidden"), true);

    reportAll(events.slice(asked, answered), scene);
    await page.until('document.title', WAITING_TITLE);
    assert.equal(await page.evaluate(text('need')), 'O estúdio está esperando por você.');
    assert.equal(await page.evaluate(text('diretores')), 'DiretorEsperando a sua respostaÁrea: Direção');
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
  const live = await livePage([[PROJECT, LONG_VIDEO], [PROJECT, SPACED_VIDEO]]);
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
    await page.until("JSON.stringify([...document.querySelectorAll('#personas > li')].map((item) => item.className).sort())", JSON.stringify(['persona cut-off', 'persona finished', 'persona working']), 8000);
    const picture = await inThePage(page, measureCanvas);
    assert.equal(picture.hidden, false);
    assert.ok(picture.shown >= 300 && picture.shown <= PHONE_WIDTH - 32 + 8, `the drawing is ${picture.shown} px wide in a ${PHONE_WIDTH} px window`);
    assert.ok(picture.colors > 50, 'the drawing is painted');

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

async function canvasOver(page, samples) {
  const seen = [];
  for (let sample = 0; sample < samples; sample += 1) {
    seen.push((await inThePage(page, measureMotion)).canvas);
    await wait(SAMPLE_GAP_MS);
  }
  return seen;
}

async function runningAnimationsOver(page, samples) {
  const seen = [];
  for (let sample = 0; sample < samples; sample += 1) {
    seen.push((await inThePage(page, measureMotion)).running);
    await wait(SAMPLE_GAP_MS);
  }
  return seen;
}

test('with reduced motion asked nothing on the page moves, while it works and when a persona arrives, and the check does see a motion that is let in', { skip: browserMissing() }, async () => {
  const live = await livePage();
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
    assert.equal(typeof before.canvas, 'number', 'the picture is there to be compared');
    assert.deepEqual(await runningAnimationsOver(page, MOTION_SAMPLES), Array(MOTION_SAMPLES).fill(0));
    assert.deepEqual([...new Set(await canvasOver(page, MOTION_SAMPLES))], [before.canvas], 'the picture of a persona at work is still');
    await wait(BEYOND_ONE_CLOCK_TICK_MS);
    const later = await inThePage(page, measureMotion);
    assert.equal(later.boxes, before.boxes);
    assert.equal(later.canvas, before.canvas);

    reportAll([session.personaStopped(1, 'motion-designer'), session.launching(3, 'critico-de-roteiro', prompt), session.launched(3, 2, 'critico-de-roteiro', prompt), session.personaStarted(2, 'critico-de-roteiro')], scene);
    await page.until(PERSONA_COUNT, 2);
    assert.deepEqual(await runningAnimationsOver(page, MOTION_SAMPLES), Array(MOTION_SAMPLES).fill(0));

    const settled = await inThePage(page, measureMotion);
    await page.evaluate("document.querySelector('h1').animate([{ transform: 'translateX(0)' }, { transform: 'translateX(40px)' }], { duration: 1000, iterations: Infinity, direction: 'alternate' }).currentTime = 400");
    await wait(SAMPLE_GAP_MS);
    const moving = await inThePage(page, measureMotion);
    assert.ok(moving.running > 0, 'the check never saw the motion that was let in');
    assert.notEqual(moving.boxes, settled.boxes);
  } finally {
    await live.close();
  }
});

test('the page makes no request beyond its own address, nor tries one that its policy blocks, however the state changes and whichever the theme', { skip: browserMissing() }, async () => {
  const live = await livePage();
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
    assert.deepEqual(urls.map((url) => new URL(url).pathname.replace(address.pathname, '')).sort(), SHIPPED_ROUTES);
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
  const live = await livePage();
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

const sceneOf = async (page) => (await inThePage(page, measureCanvas)).scene;
const deskOf = (scene, persona) => scene.find((figure) => figure.persona === persona);

test('every persona of the cast table is drawn at the area of its entry when the recorded events of its work arrive, and the ones that do not work rest', { skip: browserMissing() }, async () => {
  const live = await livePage();
  const { page, scene } = live;
  const session = sessionOf(1);
  const prompt = `Trabalhe no vídeo projetos/${PROJECT}/videos/${VIDEO}`;
  const personas = Object.entries(CAST.personas).map(([persona, entry]) => [persona, entry.area]);
  try {
    await page.open(live.painel.address);
    await page.until(`document.getElementById('estudio')?.hidden === false && JSON.parse(document.getElementById('estudio').dataset.cena ?? '[]').length`, personas.length + 2);
    const resting = await sceneOf(page);
    assert.deepEqual(resting.filter((figure) => figure.persona !== 'diretor').map((figure) => figure.place), Array(personas.length + 1).fill('rest'));
    assert.deepEqual(deskOf(resting, 'diretor'), {
      persona: 'diretor', area: 'direcao', place: 'desk', pose: 'seated', activity: 'idle', balloon: null,
    });

    reportAll([
      session.started(), session.prompted(),
      ...personas.flatMap(([persona], index) => [session.launching(index + 1, persona, prompt), session.launched(index + 1, index + 1, persona, prompt), session.personaStarted(index + 1, persona)]),
      session.personaStarted(personas.length + 1, undefined),
    ], scene);
    await page.until(`JSON.parse(document.getElementById('estudio').dataset.cena).filter((figure) => figure.place === 'desk' && figure.persona !== 'diretor').length`, personas.length + 1, 15000);
    const working = await sceneOf(page);
    assert.deepEqual(
      Object.fromEntries(working.filter((figure) => figure.persona !== 'diretor').map((figure) => [figure.persona, [figure.area, figure.place]])),
      { ...Object.fromEntries(personas.map(([persona, area]) => [persona, [area, 'desk']])), helper: [CAST.ajudante.area, 'desk'] },
    );
    const listed = await page.evaluate("JSON.stringify([...document.querySelectorAll('#personas > li')].map((item) => [item.querySelector('h2').textContent, item.dataset.area]).sort())");
    assert.deepEqual(JSON.parse(listed), [...personas.map(([persona, area]) => [CAST.personas[persona].name, area]), [CAST.ajudante.name, CAST.ajudante.area]].sort());
    assert.ok((await inThePage(page, measureCanvas)).colors > 50);
  } finally {
    await live.close();
  }
});

test('a Crítico that rejects sits in the Sala dos Críticos while it works and says its verdict in a balloon when it finishes, and the picture changes with the balloon', { skip: browserMissing() }, async () => {
  const live = await livePage();
  const { page, scene } = live;
  const events = eventsOf('critic-rejects');
  const started = indexOfEvent(events, 'SubagentStart');
  const stopped = indexOfEvent(events, 'SubagentStop');
  try {
    await page.open(live.painel.address);
    await page.until(`document.getElementById('estudio')?.hidden === false && JSON.parse(document.getElementById('estudio').dataset.cena ?? '[]').length`, Object.keys(CAST.personas).length + 2);
    reportAll(events.slice(0, started + 1), scene);
    await page.until(PERSONA_COUNT, 1);
    const working = await inThePage(page, measureCanvas);
    assert.deepEqual(deskOf(working.scene, 'critico-de-roteiro'), {
      persona: 'critico-de-roteiro', area: 'criticos', place: 'desk', pose: 'walking', activity: 'typing', balloon: null,
    });
    assert.ok(working.scene.filter((figure) => figure.persona !== 'critico-de-roteiro' && figure.persona !== 'diretor').every((figure) => figure.place === 'rest'));

    reportAll(events.slice(started + 1, stopped + 1), scene);
    await page.until(`document.querySelector('#personas .resultado')?.textContent ?? ''`, 'Resultado: reprovou: sem gancho');
    await page.until(`JSON.parse(document.getElementById('estudio').dataset.cena).find((figure) => figure.persona === 'critico-de-roteiro').balloon`, 'reprovou: sem gancho');
    const said = await inThePage(page, measureCanvas);
    assert.equal(deskOf(said.scene, 'critico-de-roteiro').area, 'criticos');
    assert.notEqual(said.hash, working.hash, 'the balloon is in the picture');
  } finally {
    await live.close();
  }
});

test('when the studio waits for her the picture stands out with a frame and a balloon on the Diretor, and it goes back to plain when she answers', { skip: browserMissing() }, async () => {
  const live = await livePage();
  const { page, scene } = live;
  const events = eventsOf('question-to-her');
  const asked = indexOfEvent(events, 'PermissionRequest');
  const answered = indexOfEvent(events, 'PostToolUse');
  try {
    await page.command('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
    await page.open(live.painel.address);
    await page.until(`document.getElementById('estudio')?.hidden === false && document.getElementById('estudio').dataset.atencao`, 'false');
    reportAll(events.slice(0, asked), scene);
    await page.until(text('diretores'), 'DiretorConduzindo o estúdioÁrea: Direção');
    const plain = await inThePage(page, measureCanvas);
    assert.equal(plain.needed, false);
    assert.notDeepEqual(plain.corner, ATTENTION_COLOR);

    reportAll(events.slice(asked, answered), scene);
    await page.until(`document.getElementById('estudio').dataset.atencao`, 'true');
    await page.until(`JSON.parse(document.getElementById('estudio').dataset.cena).find((figure) => figure.persona === 'diretor').balloon`, 'Esperando a sua resposta');
    const asking = await inThePage(page, measureCanvas);
    assert.deepEqual(asking.corner, ATTENTION_COLOR);
    assert.deepEqual(deskOf(asking.scene, 'diretor'), {
      persona: 'diretor', area: 'direcao', place: 'desk', pose: 'seated', activity: 'idle', balloon: 'Esperando a sua resposta',
    });
    assert.notEqual(asking.hash, plain.hash);

    reportAll(events.slice(answered), scene);
    await page.until(`document.getElementById('estudio').dataset.atencao`, 'false');
    const answeredPicture = await inThePage(page, measureCanvas);
    assert.notDeepEqual(answeredPicture.corner, ATTENTION_COLOR);
    assert.equal(deskOf(answeredPicture.scene, 'diretor').balloon, null);
  } finally {
    await live.close();
  }
});

test('without reduced motion the picture moves while a persona works, so the stillness the other test finds is the page doing it and not a check that sees nothing', { skip: browserMissing() }, async () => {
  const live = await livePage();
  const { page, scene } = live;
  const session = sessionOf(1);
  const prompt = `Trabalhe no vídeo projetos/${PROJECT}/videos/${VIDEO}`;
  try {
    await page.open(live.painel.address);
    await page.until(`document.getElementById('estudio')?.hidden === false && document.getElementById('estudio').dataset.cena !== undefined`, true);
    reportAll([
      session.started(), session.prompted(),
      session.launching(1, 'motion-designer', prompt), session.launched(1, 1, 'motion-designer', prompt), session.personaStarted(1, 'motion-designer'),
    ], scene);
    await page.until(PERSONA_COUNT, 1);
    assert.equal((await inThePage(page, measureMotion)).reducedMotionAsked, false);
    const seen = new Set(await canvasOver(page, MOTION_SAMPLES * 2));
    assert.ok(seen.size > 3, `the picture took ${seen.size} different looks in ${MOTION_SAMPLES * 2} samples`);
    await page.until(`JSON.parse(document.getElementById('estudio').dataset.cena).find((figure) => figure.persona === 'motion-designer').pose`, 'seated', 30000);
    const sitting = new Set(await canvasOver(page, MOTION_SAMPLES * 2));
    assert.ok(sitting.size > 1, 'the persona at its desk keeps working in the picture');
  } finally {
    await live.close();
  }
});

test('when the art cannot be loaded the page still lists the whole studio as text, and shows no picture, so that the drawing is never what the page depends on', { skip: browserMissing() }, async () => {
  const live = await livePage();
  const { page, scene } = live;
  const events = eventsOf('critic-rejects');
  try {
    await page.command('Network.enable');
    await page.command('Network.setBlockedURLs', { urls: ['*sala.png'] });
    await page.open(live.painel.address);
    await page.until(text('notice'), 'Nenhuma persona trabalhou ainda.');
    reportAll(events, scene);
    await page.until(PERSONA_COUNT, 1);
    await page.until(`document.querySelector('#personas .resultado')?.textContent ?? ''`, 'Resultado: reprovou: sem gancho');
    assert.equal(await page.evaluate("document.getElementById('estudio').hidden"), true);
    const [critic] = await personasOf(page);
    assert.deepEqual([critic[0], critic.at(-2)], ['Crítico de roteiro', 'Resultado: reprovou: sem gancho']);
    assert.equal(await page.evaluate("document.getElementById('estudio').dataset.cena === undefined"), true);
  } finally {
    await live.close();
  }
});

test('pointing at a character names it: at rest, and at its desk with the Vídeo and what it does', { skip: browserMissing() }, async () => {
  const live = await livePage();
  const { page, scene } = live;
  const session = sessionOf(1);
  const prompt = `Trabalhe no vídeo projetos/${PROJECT}/videos/${VIDEO}`;
  const { layoutOf, TILE } = await import(pathToFileURL(path.join(PAINEL_FOLDER, 'pagina', 'cena.mjs')).href);
  const layout = layoutOf(CAST);
  const point = async (tile) => {
    const box = JSON.parse(await page.evaluate("JSON.stringify(document.getElementById('estudio').getBoundingClientRect())"));
    const x = box.left + ((tile.col * TILE + TILE / 2) / layout.width) * box.width;
    const y = box.top + (((tile.row + 1) * TILE - TILE / 2) / layout.height) * box.height;
    await page.command('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 1, y: 1 });
    await page.command('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
  };
  try {
    await page.command('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
    await page.open(live.painel.address);
    await page.until(`document.getElementById('estudio')?.hidden === false && document.getElementById('estudio').dataset.cena !== undefined`, true);
    await point(layout.rests['motion-designer']);
    await page.until("document.getElementById('estudio').title", 'Motion designer · descansando');

    reportAll([
      session.started(), session.prompted(),
      session.launching(1, 'motion-designer', prompt), session.launched(1, 1, 'motion-designer', prompt), session.personaStarted(1, 'motion-designer'),
    ], scene);
    await page.until(PERSONA_COUNT, 1);
    await point(layout.stations.find((station) => station.home === 'motion-designer').seat);
    await page.until("document.getElementById('estudio').title", `Motion designer · Vídeo: ${VIDEO} · Construindo a edição do Vídeo`);

    await page.command('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 1, y: 1 });
    await page.until("document.getElementById('estudio').title", '');
  } finally {
    await live.close();
  }
});
