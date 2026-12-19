import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { callTool } from './support/mcp-session.mjs';
import {
  AFTER_28_DAYS, CLIENT_SECRET, DEFAULT_AUDIENCE, DEFAULT_RELATIVE, OWN_CHANNEL, OWN_VIDEO_LENGTH, answerOf, filesUnder, openGoogleSession, readNumbers, readReach, readRetention, reachReport, removeTemporaryFolders, retentionRows, signIn, startFakeGoogle, switchOnReach,
} from './support/fake-google.mjs';
import {
  canalAprovado, cleanup, run, runWithEnv,
} from './support/narrado.mjs';
import { URL_DO_VIDEO, json, publishedVideo } from './support/publicado.mjs';
import { publishedNarrado } from './support/retencao.mjs';

after(() => {
  removeTemporaryFolders();
  cleanup();
});

const NARRADO = 'Minutos Finais';
const NOW = { ESTUDIO_NOW: AFTER_28_DAYS };

async function connectedStudio() {
  const dir = canalAprovado(NARRADO);
  publishedVideo(dir, 'Pompeia');
  const entry = () => run('historico', dir, NARRADO).out.videos[0];
  const fake = await startFakeGoogle();
  fake.state.videos.set(entry().url.split('v=')[1], OWN_CHANNEL);
  fake.state.analytics.set(entry().url.split('v=')[1], { 7: [[1240, 38.5]], 28: [[5800, 41.5]] });
  const session = await openGoogleSession(fake, { environment: NOW });
  const signedIn = await signIn(fake, session.server, { code: 'journey-authorization-code-SECRET' });
  return {
    dir, entry, fake, ...session, signedIn,
  };
}

const secretsOf = (fake) => [...fake.secrets(), CLIENT_SECRET, 'journey-authorization-code-SECRET'];

function textsUnder(folder) {
  return filesUnder(folder).map((file) => [file, fs.readFileSync(file, 'latin1')]);
}

test('a reading goes from YouTube into the Vídeo\'s record with its origin, ends its reminder, and leaves no credential in the Estúdio', async () => {
  const { dir, entry, fake, server } = await connectedStudio();
  const dueNow = () => runWithEnv(NOW, 'estado', dir).out.lembretesDeNumeros;
  assert.equal(dueNow().length, 1);

  const reading = await readNumbers(server, { video: entry().url, publicadoEm: entry().publicadoEm });
  const { retencaoDoMarco: _mark, ...numbers } = reading.leitura;
  const recorded = runWithEnv(NOW, 'registrar-desempenho', dir, NARRADO, 'Pompeia', json({ ...numbers, fonte: 'lida', em: reading.lidoEm })).out;

  assert.equal(recorded.recorded, true);
  assert.deepEqual(recorded.desempenho, {
    visualizacoes7dias: 1240, visualizacoes28dias: 5800, retencao: 41.5, ctr: null,
  });
  assert.deepEqual(entry().desempenhoOrigem.retencao, { fonte: 'lida', em: AFTER_28_DAYS });
  assert.deepEqual(dueNow(), []);
  assert.deepEqual(run('estado', dir).out.errors, []);
  const everything = [JSON.stringify(run('estado', dir).out), JSON.stringify(run('historico', dir, NARRADO).out), ...textsUnder(dir).map(([, text]) => text)].join('\n');
  for (const secret of secretsOf(fake)) assert.ok(!everything.includes(secret), `the Estúdio holds ${secret.slice(0, 8)}`);
});

test('a reading that fails records nothing and the reminder stands', async () => {
  const { dir, entry, fake, server } = await connectedStudio();
  fake.state.quotaEnded = true;

  const refusal = answerOf(await callTool(server, 'youtube_read_numbers', { video: entry().url, publicadoEm: entry().publicadoEm }));

  assert.equal(refusal.reason, 'quota-ended');
  assert.deepEqual(entry().desempenho, {
    visualizacoes7dias: null, visualizacoes28dias: null, retencao: null, ctr: null,
  });
  assert.equal(runWithEnv(NOW, 'estado', dir).out.lembretesDeNumeros.length, 1);
});

test('disconnecting and forgetting leaves the Estúdio with her pasted numbers only, nothing that can read the channel, and the reminder back', async () => {
  const { dir, entry, fake, server, home } = await connectedStudio();
  const reading = await readNumbers(server, { video: entry().url, publicadoEm: entry().publicadoEm });
  run('registrar-desempenho', dir, NARRADO, 'Pompeia', json({ visualizacoes7dias: reading.leitura.visualizacoes7dias, retencao: reading.leitura.retencao, fonte: 'lida', em: reading.lidoEm }));
  run('registrar-desempenho', dir, NARRADO, 'Pompeia', json({ ctr: 5.2 }));

  const disconnected = answerOf(await callTool(server, 'youtube_disconnect', {}));
  const forgotten = run('esquecer-leituras', dir).out;

  assert.equal(disconnected.esquecerLeituras, true);
  assert.equal(forgotten.total, 2);
  assert.deepEqual(entry().desempenho, {
    visualizacoes7dias: null, visualizacoes28dias: null, retencao: null, ctr: 5.2,
  });
  assert.equal(runWithEnv(NOW, 'estado', dir).out.lembretesDeNumeros.length, 1);
  assert.deepEqual(filesUnder(home), []);
  const refreshToken = fake.secrets().find((secret) => secret.startsWith('1//'));
  assert.equal(fake.state.refreshTokens.has(refreshToken), false);
});

test('a curve goes from YouTube into the Vídeo\'s folder with its drops and their scenes, and disconnecting forgets it', async () => {
  const { dir } = publishedNarrado({ duracao: 600, seconds: 30 });
  const videoId = URL_DO_VIDEO.split('v=')[1];
  const fake = await startFakeGoogle();
  fake.state.videos.set(videoId, OWN_CHANNEL);
  fake.state.lengths.set(videoId, OWN_VIDEO_LENGTH);
  fake.state.retention.set(videoId, retentionRows(DEFAULT_AUDIENCE, DEFAULT_RELATIVE));
  const { server, home } = await openGoogleSession(fake, { environment: NOW });
  await signIn(fake, server);
  const entry = () => run('historico', dir, NARRADO).out.videos[0];

  const reading = await readRetention(server, { video: entry().url, publicadoEm: entry().publicadoEm });
  const recorded = run('registrar-retencao', dir, NARRADO, 'Pompeia', json({ ...reading.leitura, em: reading.lidoEm })).out;

  assert.equal(recorded.recorded, true);
  const [drop] = entry().curvaDeRetencao.quedas;
  assert.deepEqual([drop.segundo, drop.marca, drop.cena.numero, drop.cena.visual], [264, '4:24', 9, 'fotografia 9']);
  assert.equal(entry().curvaDeRetencao.lidaEm, AFTER_28_DAYS);
  assert.deepEqual(run('estado', dir).out.errors, []);

  const disconnected = answerOf(await callTool(server, 'youtube_disconnect', {}));
  const forgotten = run('esquecer-leituras', dir).out;

  assert.equal(disconnected.esquecerLeituras, true);
  assert.equal(forgotten.curvas, 1);
  assert.equal(entry().curvaDeRetencao, null);
  assert.deepEqual(filesUnder(home), []);
  const secrets = [...fake.secrets(), CLIENT_SECRET];
  for (const [, text] of textsUnder(dir)) for (const secret of secrets) assert.ok(!text.includes(secret));
});

test('the daily impressions go from YouTube into the Vídeo\'s folder with no double counting, a change is compared on them, and disconnecting forgets the days and keeps her date', async () => {
  const { dir } = publishedNarrado();
  const videoId = URL_DO_VIDEO.split('v=')[1];
  const fake = await startFakeGoogle();
  fake.state.videos.set(videoId, OWN_CHANNEL);
  const { server, home } = await openGoogleSession(fake, { environment: NOW });
  await signIn(fake, server);
  const entry = () => run('historico', dir, NARRADO).out.videos[0];
  const own = (impressions, ctr) => ({ video: videoId, impressions, ctr });
  const record = (reading) => {
    const { expirados: _expired, ...recorded } = reading.leitura;
    return run('registrar-alcance', dir, NARRADO, 'Pompeia', json({ ...recorded, em: reading.lidoEm })).out;
  };
  assert.equal((await switchOnReach(server)).reason, 'switched-on');
  fake.state.reports.push(reachReport('2026-12-01', [own(1000, 4)]), reachReport('2026-12-02', [own(500, 8)]));

  const first = await readReach(server, { video: entry().url, publicadoEm: entry().publicadoEm });
  assert.equal(record(first).recorded, true);
  assert.equal(record(first).recorded, true);
  fake.state.reports.push(reachReport('2026-12-03', [own(500, 8)]));
  const later = await readReach(server, { video: entry().url, publicadoEm: entry().publicadoEm, criadosApos: first.leitura.relatoriosAte });
  record(later);

  assert.deepEqual(later.leitura.dias.map(({ dia }) => dia), ['2026-12-03']);
  assert.deepEqual(entry().alcance.dias.map(({ dia }) => dia), ['2026-12-01', '2026-12-02', '2026-12-03']);
  assert.equal(entry().alcance.total.impressoes, 2000);
  assert.equal(entry().alcance.total.ctrPonderado, 6);
  assert.equal(entry().alcance.faltam.length, 27);

  assert.equal(run('registrar-mudanca', dir, NARRADO, 'Pompeia', json({ mudou: 'miniatura', em: '2026-12-02' })).out.recorded, true);
  const [comparison] = entry().alcance.antesEDepois;
  assert.deepEqual([comparison.antes.impressoes, comparison.antes.ctrPonderado, comparison.diaDaMudanca.impressoes, comparison.depois.impressoes, comparison.depois.ctrPonderado], [1000, 4, 500, 500, 8]);
  assert.deepEqual(run('estado', dir).out.errors, []);

  const disconnected = answerOf(await callTool(server, 'youtube_disconnect', {}));
  const forgotten = run('esquecer-leituras', dir).out;

  assert.equal(disconnected.esquecerLeituras, true);
  assert.equal(forgotten.alcances, 1);
  assert.equal(entry().alcance, null);
  assert.deepEqual(entry().mudancas, [{ mudou: 'miniatura', em: '2026-12-02' }]);
  assert.deepEqual(filesUnder(home), []);
  const secrets = [...fake.secrets(), CLIENT_SECRET];
  for (const [, text] of textsUnder(dir)) for (const secret of secrets) assert.ok(!text.includes(secret));
});
