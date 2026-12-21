import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { pluginRoot } from './support/mcp-session.mjs';
import {
  PROJECT, VIDEO, clockOf, dataFolderWithNode, estudioWithVideos, openPainel, reportAll, request, stateAt, stopPainel,
} from './support/painel.mjs';
import { sessionOf } from './support/painel-sessao.mjs';

const T0 = Date.parse('2026-12-20T12:00:00.000Z');
const MINUTE = 60 * 1000;
const NARRATE = 'mcp__plugin_estudio_services__narrate';
const GENERATE_IMAGE = 'mcp__plugin_estudio_services__generate_image';
const PROMPT = `Trabalhe no vídeo projetos/${PROJECT}/videos/${VIDEO}`;

function liveStudio() {
  const estudio = estudioWithVideos();
  const data = dataFolderWithNode();
  const painel = openPainel(estudio, data, { now: T0 + MINUTE });
  return { estudio, data, painel, clock: clockOf(T0) };
}

const directorsOf = async (live) => (await stateAt(live.painel.address)).directors.map(({ status, work, area }) => ({ status, work, area }));

test('the Diretor stands in the area of the stage he works on while a turn is open, keeps it through the work that names no stage, and is back at his desk when the turn ends', async () => {
  const live = liveStudio();
  const session = sessionOf(1);
  const at = async (events) => {
    reportAll(events, live);
    return directorsOf(live);
  };
  try {
    assert.deepEqual(await at([session.started(), session.prompted()]), [{ status: 'working', work: null, area: 'direcao' }]);
    assert.deepEqual(await at([session.toolStarted(1, 'Read', { file_path: '/tmp/a.md' })]), [{ status: 'working', work: 'reading', area: 'direcao' }]);
    assert.deepEqual(await at([session.toolStarted(2, NARRATE, {})]), [{ status: 'working', work: 'narrating', area: 'narracao' }]);
    assert.deepEqual(await at([session.toolEnded(2, NARRATE, {}), session.toolStarted(3, 'Read', { file_path: '/tmp/b.md' })]), [{ status: 'working', work: 'reading', area: 'narracao' }]);
    assert.deepEqual(await at([session.toolStarted(4, 'WebSearch', { query: 'x' })]), [{ status: 'working', work: 'searching', area: 'pesquisa' }]);
    assert.deepEqual(await at([session.toolStarted(5, GENERATE_IMAGE, {})]), [{ status: 'working', work: 'imaging', area: 'arte' }]);
    assert.deepEqual(await at([session.toolStarted(6, 'Bash', { command: 'npx remotion render src/index.ts Video out.mp4' })]), [{ status: 'working', work: 'rendering', area: 'construcao' }]);
    assert.deepEqual(await at([session.toolStarted(7, 'Bash', { command: 'node "/p/scripts/estudio.mjs" qc Video' })]), [{ status: 'working', work: 'checking', area: 'criticos' }]);
    assert.deepEqual(await at([session.stopped()]), [{ status: 'free', work: null, area: 'direcao' }]);
    assert.deepEqual(await at([session.prompted()]), [{ status: 'working', work: null, area: 'direcao' }]);
  } finally {
    stopPainel(live.painel);
  }
});

test('the Diretor waiting for the others or for her is at his desk, whatever the stage he was working on', async () => {
  const live = liveStudio();
  const session = sessionOf(1);
  const at = async (events) => {
    reportAll(events, live);
    return directorsOf(live);
  };
  try {
    assert.deepEqual(await at([session.started(), session.prompted(), session.toolStarted(1, NARRATE, {})]), [{ status: 'working', work: 'narrating', area: 'narracao' }]);
    assert.deepEqual(await at([session.permissionRequested('AskUserQuestion', { questions: [] })]), [{ status: 'waiting-her', work: null, area: 'direcao' }]);
    assert.deepEqual(await at([session.toolEnded(1, NARRATE, {})]), [{ status: 'working', work: 'narrating', area: 'narracao' }]);
    assert.deepEqual(await at([session.toolStarted(2, NARRATE, {}), session.launching(3, 'motion-designer', PROMPT), session.launched(3, 1, 'motion-designer', PROMPT), session.personaStarted(1, 'motion-designer'), session.stopped(1)]), [{ status: 'waiting-others', work: null, area: 'direcao' }]);
  } finally {
    stopPainel(live.painel);
  }
});

test('each persona the state shows is in the area its entry of the cast table gives, and a helper that is no persona of the studio is in the Direção', async () => {
  const live = liveStudio();
  const session = sessionOf(1);
  const everyone = [
    ['analista-do-canal', 'pesquisa'], ['pesquisador-de-arquivo', 'pesquisa'], ['roteirista-estrategista', 'roteiro'], ['estrategista-de-embalagem', 'roteiro'],
    ['artista-generativo', 'arte'], ['diretor-de-arte', 'arte'], ['motion-designer', 'construcao'], ['assistente-de-edicao', 'construcao'],
    ['editor-de-pre-corte', 'construcao'], ['montador-higgsedit', 'construcao'], ['critico-de-roteiro', 'criticos'], ['critico-do-espectador', 'criticos'],
    ['verificador-de-fatos', 'criticos'], ['qc-tecnico', 'criticos'], ['revisor-de-plataforma', 'criticos'], ['guardiao-da-marca', 'criticos'],
    ['finalizador', 'entrega'], ['social-media', 'entrega'],
  ];
  try {
    reportAll([session.started(), session.prompted(), ...everyone.map(([persona], index) => session.personaStarted(index + 1, persona)), session.personaStarted(everyone.length + 1, undefined)], live);
    const state = await stateAt(live.painel.address);
    const areaOf = Object.fromEntries(state.personas.map(({ persona, area }) => [persona, area]));
    assert.deepEqual(areaOf, { ...Object.fromEntries(everyone), helper: 'direcao' });
  } finally {
    stopPainel(live.painel);
  }
});

const paintedFolder = path.join(pluginRoot, 'painel');
const cast = JSON.parse(fs.readFileSync(path.join(paintedFolder, 'elenco.json'), 'utf8'));
const characterIds = ['diretor', 'ajudante', ...Object.keys(cast.personas)];

function rawRequest(address, rawPath, headers = {}) {
  const url = new URL(address);
  return new Promise((resolve, reject) => {
    const asked = http.request({ host: url.hostname, port: url.port, path: rawPath, method: 'GET', headers, agent: false }, (response) => {
      response.resume();
      response.on('end', () => resolve(response.statusCode));
    });
    asked.on('error', reject);
    asked.end();
  });
}

test('the address of the Painel serves the cast table and every image the drawing needs, exactly as shipped, and nothing else under the art folder', async () => {
  const live = liveStudio();
  const { address } = live.painel;
  const shipped = (...parts) => fs.readFileSync(path.join(paintedFolder, ...parts));
  try {
    const table = await request(address, 'elenco.json');
    assert.equal(table.status, 200);
    assert.match(table.headers['content-type'], /^application\/json/);
    assert.deepEqual(JSON.parse(table.body), cast);

    const record = await request(address, 'arte/arte.json');
    assert.equal(record.status, 200);
    assert.match(record.headers['content-type'], /^application\/json/);
    assert.deepEqual(JSON.parse(record.body), JSON.parse(shipped('arte', 'arte.json').toString('utf8')));

    for (const route of ['arte/sala.png', ...characterIds.map((id) => `arte/personagens/${id}.png`)]) {
      const image = await new Promise((resolve, reject) => {
        const url = new URL(route, address);
        http.get({ host: url.hostname, port: url.port, path: url.pathname, agent: false }, (response) => {
          const chunks = [];
          response.on('data', (chunk) => chunks.push(chunk));
          response.on('end', () => resolve({ status: response.statusCode, type: response.headers['content-type'], bytes: Buffer.concat(chunks) }));
        }).on('error', reject);
      });
      assert.equal(image.status, 200, route);
      assert.equal(image.type, 'image/png', route);
      assert.ok(image.bytes.equals(shipped(...route.split('/'))), `${route} is the shipped file`);
    }

    const base = new URL(address).pathname;
    for (const refused of ['arte/personagens/nao-existe.png', 'arte/personagens/..%2F..%2Felenco.json', 'arte/personagens/diretor.png/', 'arte/personagens/', 'arte/', 'arte/unknown.png', 'arte/personagens/diretor.PNG']) {
      assert.equal(await rawRequest(address, `${base}${refused}`), 404, refused);
    }
    assert.equal(await rawRequest(address, `${base}arte/../../../etc/passwd`), 403);
  } finally {
    stopPainel(live.painel);
  }
});

test('the images and the table are served only to the page that has the token and comes from the Painel own address, and its policy lets the page load images from itself and nowhere else', async () => {
  const live = liveStudio();
  const { address, port } = live.painel;
  const base = new URL(address).pathname;
  try {
    const own = await request(address, 'arte/personagens/diretor.png');
    assert.equal(own.status, 200);
    assert.match(own.headers['content-security-policy'], /(^|; )img-src 'self'(;|$)/);
    assert.doesNotMatch(own.headers['content-security-policy'], /img-src[^;]*(https?:|\*|data:)/);
    assert.equal(own.headers['x-content-type-options'], 'nosniff');

    assert.equal(await rawRequest(address, '/wrong-token/arte/personagens/diretor.png', { Host: `127.0.0.1:${port}` }), 403);
    assert.equal(await rawRequest(address, '/wrong-token/elenco.json', { Host: `127.0.0.1:${port}` }), 403);
    assert.equal(await rawRequest(address, `${base}elenco.json`, { Host: 'example.com' }), 403);
    assert.equal(await rawRequest(address, `${base}arte/sala.png`, { Origin: 'http://example.com' }), 403);
  } finally {
    stopPainel(live.painel);
  }
});

test('the state carries the plain sentence of what the studio waits for, so that whatever draws it can say it: null while nothing needs her', async () => {
  const live = liveStudio();
  const session = sessionOf(1);
  try {
    reportAll([session.started(), session.prompted()], live);
    assert.equal((await stateAt(live.painel.address)).neededSentence, null);
    reportAll([session.permissionRequested('AskUserQuestion', { questions: [] })], live);
    assert.equal((await stateAt(live.painel.address)).neededSentence, 'Esperando a sua resposta');
    reportAll([session.toolEnded(1, 'AskUserQuestion', {})], live);
    reportAll([session.permissionRequested('Bash', { command: 'ls' })], live);
    assert.equal((await stateAt(live.painel.address)).neededSentence, 'Esperando a sua permissão');
    reportAll([session.stopped()], live);
    assert.equal((await stateAt(live.painel.address)).neededSentence, null);
  } finally {
    stopPainel(live.painel);
  }
});

test('the state carries the words that end each persona, so that whatever draws it says them as the list does: its result when it finished, that it stopped when its session ended, nothing while it works', async () => {
  const live = liveStudio();
  const first = sessionOf(1);
  const second = sessionOf(2);
  try {
    reportAll([
      first.started(), first.prompted(), first.personaStarted(1, 'critico-de-roteiro'), first.personaStarted(2, 'motion-designer'),
      first.personaStopped(1, 'critico-de-roteiro', 'reprovado\nsem-gancho: "Olá" the opening greets'),
      second.started(), second.prompted(), second.personaStarted(1, 'finalizador'), second.ended(),
    ], live);
    const state = await stateAt(live.painel.address);
    const endOf = Object.fromEntries(state.personas.map(({ persona, status, endText }) => [persona, [status, endText]]));
    assert.deepEqual(endOf, {
      'critico-de-roteiro': ['finished', 'reprovou: sem gancho'],
      'motion-designer': ['working', null],
      finalizador: ['cut-off', 'parou sem terminar'],
    });
  } finally {
    stopPainel(live.painel);
  }
});
