import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { between } from './support/edicao-skill.mjs';
import { openSession } from './support/mcp-session.mjs';
import { cli } from './support/narrado.mjs';
import { pluginText, shipped } from './support/shipped.mjs';

const commandsOfTheCli = JSON.parse(spawnSync(process.execPath, [cli], { encoding: 'utf8' }).stdout).error;
const estudio = pluginText('skills', 'estudio', 'SKILL.md');
const reference = between(estudio, '## Connecting her YouTube channel', '## Menu: what to offer');
const edicao = pluginText('skills', 'edicao', 'SKILL.md');
const rascunho = pluginText('skills', 'estudio', 'references', 'rascunho-issue.md');
const performance = between(edicao, '## 8. Publicado: the link and the performance', '## Rules');

const mentions = (text, names, label) => names.forEach((name) => assert.ok(text.includes(name), `${label} never mentions ${name}`));

const toolsOfTheServer = async () => {
  const { server } = await openSession({});
  const names = (await server.request('tools/list', {})).result.tools.map((tool) => tool.name);
  await server.stop();
  return names;
};

const youtubeToolsNamedIn = (text) => [...new Set([...text.matchAll(/\byoutube_[a-z_]+/g)].map(([name]) => name))];

test('the CLI lists the commands that forget, check and offer', () => {
  assert.ok(commandsOfTheCli.includes('esquecer-leituras "<folder>" [\'<json>\']'));
  assert.ok(commandsOfTheCli.includes('conferir-leituras "<folder>"'));
  assert.ok(commandsOfTheCli.includes('oferecer-conexao-youtube "<folder>"'));
});

test('every YouTube tool a skill or the connection section names exists on the services server', async () => {
  const onTheServer = await toolsOfTheServer();
  const named = [...youtubeToolsNamedIn(reference), ...youtubeToolsNamedIn(estudio), ...youtubeToolsNamedIn(edicao)];

  assert.ok(named.length >= 5);
  for (const name of named) assert.ok(onTheServer.includes(name), `${name} is not a tool of the server`);
  for (const name of onTheServer.filter((tool) => tool.startsWith('youtube_'))) assert.ok(named.includes(name), `${name} is never named`);
});

test('the privacy notice carries what the YouTube developer policies ask of it', () => {
  const notice = between(reference, '### The privacy notice she says yes to first', '### Step by step in Google');

  mentions(notice, [
    'YouTube API Services', 'https://www.youtube.com/t/terms', 'http://www.google.com/policies/privacy',
    'https://security.google.com/settings/security/permissions', 'https://github.com/rodrigorjsf/studio/issues',
    'video.md', '.estudio', '~/.config/estudio', 'Application Support/estudio', 'Claude', 'senha',
  ], 'the notice');
});

test('the guide for her names the two permissions, the warning screen and the 7 days of Testing, and starts from Personal mode', () => {
  mentions(reference, [
    'https://www.googleapis.com/auth/youtube.readonly', 'https://www.googleapis.com/auth/yt-analytics.readonly',
    'O Google não verificou este app', 'Voltar à segurança', 'Testando', '7 days', 'Personal mode', 'App para computador', 'YouTube Data API v3', 'YouTube Analytics API',
  ], 'the connection section');
  assert.ok(reference.indexOf('Prefer Personal mode') < reference.indexOf('Fallback, External'));
  assert.ok(reference.indexOf('O Google não verificou este app') < reference.indexOf('### Signing in'));
});

test('the connection section answers every reading refusal of the server', () => {
  const refusals = ['authorization-expired', 'authorization-revoked', 'quota-ended', 'limited', 'other-channel', 'video-not-found', 'no-data', 'too-early', 'not-connected', 'not-youtube', 'unreachable', 'unexpected', 'api-not-enabled', 'forbidden', 'client-rejected', 'missing-client', 'notice-outdated'];

  mentions(reference, refusals.map((reason) => `\`${reason}\``), 'the connection section');
});

test('the estudio skill reads when connected, offers once, tells when the authorization ended and never makes it a Gate', () => {
  mentions(estudio, [
    'youtube_status', 'conferir-leituras', 'oferecer-conexao-youtube', '`offer: true`', '`offer: false`', 'esquecer-leituras', 'youtube_disconnect', '`endedBy`', '`expiresOn`', 'a Gate', '`waiting`',
  ], 'the estudio skill');
});

test('the performance step records read numbers with their origin, asks before replacing a typed one and falls back to the reminder', () => {
  mentions(performance, [
    'youtube_read_numbers', '"fonte": "lida"', '"em"', 'desempenhoOrigem', '`replaces-pasted`', '`substituir`', 'esquecer-leituras', '`lembretesDeNumeros`', '`null`',
  ], 'step 8 of the edicao skill');
});

test('a read number never goes into a Rascunho de issue, and the connection section says where else it never goes', () => {
  mentions(rascunho, ['numbers read from her YouTube channel'], 'the rascunho-issue reference');
  mentions(reference, ['Rascunho de issue', 'Pacote de provas', 'Texto do post'], 'the connection section');
});

test('the connection is optional: the connection section says pasting never stops working', () => {
  mentions(reference, ['Pasting never stops working'], 'the connection section');
  mentions(estudio, ['pasting works with or without it'], 'the estudio skill');
});

test('the README, the developer guide, ADR 0017, the glossary and the wiki name the connection, its commands and its limits', () => {
  const readme = shipped('README.md');
  const guide = shipped('docs', 'developer-guide.md');
  const adr = shipped('docs', 'adr', '0017-the-channel-learns-from-pasted-numbers-as-hypotheses.md');
  const glossary = shipped('CONTEXT.md');
  const lastLogEntry = shipped('wiki', 'log.md').split('\n## [').at(-1);

  mentions(readme, ['youtube.readonly', 'yt-analytics.readonly', 'modo pessoal', 'Testando', '7 dias', 'myaccount.google.com/connections', '`.estudio`', '~/.config/estudio'], 'the README');
  mentions(guide, [
    'youtube_status', 'youtube_connect_start', 'youtube_connect_wait', 'youtube_read_numbers', 'youtube_disconnect',
    'esquecer-leituras', 'conferir-leituras', 'oferecer-conexao-youtube', 'desempenhoOrigem', 'replaces-pasted', 'LEITURA_CONFERIR_APOS_DIAS', 'tests/mcp-youtube-guards.test.mjs',
  ], 'the developer guide');
  mentions(adr, ['Amended 2026-12-19', 'youtube.readonly', '`colada`', '`lida`', 'privacy notice'], 'ADR 0017');
  mentions(glossary, ['**Leitura do canal**'], 'the glossary');
  mentions(lastLogEntry, ['update |', 'youtube_read_numbers', 'registrar-desempenho', 'esquecer-leituras'], 'the last entry of the wiki log');
});

test('the limit of the 30-day check lives with the other limits of the spec', () => {
  assert.match(pluginText('scripts', 'lib', 'limites.mjs'), /LEITURA_CONFERIR_APOS_DIAS = 30;/);
});
