// Seam 4 — the services server, against a local fake Gemini API: what would stop a Vídeo halfway
// through its paid work is known before it starts (an empty balance, a reached spend cap, a bad key,
// the narrations left today, the room the work needs under the cap), and a reached spend cap is
// never told as a bad key.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { updateVideoRecord } from '../plugin/estudio/scripts/lib/video.mjs';
import { callTool, openSession, startProvider } from './support/mcp-session.mjs';
import { SERVICE_ACCESS, environmentOf } from './support/service-access.mjs';
import { refusalOf, resultOf } from './support/fake-images.mjs';
import {
  canalAprovado, cleanup, projetoDir, run, runWithEnv,
} from './support/narrado.mjs';
import { pluginText } from './support/shipped.mjs';

after(cleanup);

const SECRET = 'sk-never-leak-THIS-0123456789';
const GEMINI = SERVICE_ACCESS.gemini;
const PROJETO = 'Minutos Finais';
const VIDEO = 'Bateau Mouche';
// 18:00 in Recife and 13:00 in California, in winter: the Pacific day started at 08:00 UTC.
const NOW = '2026-12-24T21:00:00.000Z';
const HER_COMPUTER = { ESTUDIO_NOW: NOW, TZ: 'America/Recife' };

const errorBody = (code, message) => ({ error: { code, message } });
const EMPTY_BALANCE = { status: 402, body: errorBody('payment_required', 'Your prepayment credits are depleted.') };
// The body a real Vídeo met on 2026-12-24, with the project's number left out.
const SPEND_CAP = { status: 403, body: errorBody('permission_denied', 'Spend cap breached for project 000000000000.') };
// What people report for the same caps and balance on an HTTP 429 (Google's developer forum).
const said = (message) => ({ status: 429, body: { error: { code: 429, status: 'RESOURCE_EXHAUSTED', message } } });
const PROJECT_CAP_429 = said('Your project has exceeded its monthly spending cap.');
const ACCOUNT_CAP = said('Your billing account has exceeded its monthly spending cap.');
const ACCOUNT_CAP_403 = { status: 403, body: errorBody('permission_denied', 'Spend cap breached\nfor billing account 000000.') };
const PROJECT_CAP_402 = { status: 402, body: errorBody('payment_required', 'Your project has exceeded its monthly spending cap.') };
const EMPTY_BALANCE_429 = said('Your prepayment credits are depleted.');
const MINUTE = { status: 429, body: errorBody('rate_limit_exceeded', 'Too many requests per minute.') };
const NO_KEY = { status: 401, body: errorBody('authentication', 'The API key is invalid.') };
const BILLING_OFF = { status: 400, body: errorBody('failed_precondition', 'Billing is disabled for the project.') };
const BAD_KEY_400 = {
  status: 400,
  body: { error: { code: 400, status: 'INVALID_ARGUMENT', message: 'API key not valid.', details: [{ '@type': 'type.googleapis.com/google.rpc.ErrorInfo', reason: 'API_KEY_INVALID' }] } },
};
const BAD_REQUEST = { status: 400, body: errorBody('invalid_request', 'The field thinking_level is not known.') };
const BAD_KEY = { status: 403, body: errorBody('permission_denied', `The key ${SECRET} was blocked.`) };
const UNKNOWN_MODEL = { status: 404, body: errorBody('model_not_found', 'The model was not found.') };
const DAY = { status: 429, body: errorBody('quota_exceeded', 'Daily quota exceeded.') };
const TAKEN = { status: 200, body: { steps: [{ type: 'model_output', content: [{ type: 'text', text: 'ok' }] }] } };

async function gemini(answer, environment = HER_COMPUTER) {
  const heard = [];
  const provider = await startProvider((request, response, recorded) => {
    heard.push({ path: request.url, key: request.headers['x-goog-api-key'], body: recorded.body ? JSON.parse(recorded.body) : null });
    response.writeHead(answer.status, { 'content-type': 'application/json' });
    response.end(JSON.stringify(answer.body));
  });
  const { server } = await openSession({ ...environmentOf(GEMINI, SECRET, provider.url), ...environment });
  return { server, heard };
}

const videoDir = (dir, projeto = PROJETO, video = VIDEO) => path.join(projetoDir(dir, projeto), 'videos', video);

function canalComVideo() {
  const dir = canalAprovado(PROJETO);
  assert.equal(run('novo-video', dir, PROJETO, VIDEO).out.created, true);
  return dir;
}

const paid = (categoria, registradoEm, extra = {}) => ({
  categoria, servico: categoria === 'voz' ? 'gemini' : 'gemini-nano-banana-3', usd: categoria === 'voz' ? 0.003 : 0.0336, registradoEm, ...extra,
});
const times = (count, entry) => Array.from({ length: count }, () => entry);

function writeLedger(folder, gastos) {
  fs.writeFileSync(path.join(folder, 'custo.json'), JSON.stringify({ schemaVersion: 1, aprovacoes: [], gastos }));
}

// The three fields `aprovar-custo` and `gastar-custo` leave in video.md.
function approveCost(folder, { estimado, gasto }) {
  const { data, message } = updateVideoRecord(folder, (record) => {
    Object.assign(record, { custoEstimado: estimado, custoGasto: gasto, custoAprovadoEm: '2026-12-24T12:00:00.000Z' });
  });
  assert.ok(data, message);
}

const check = async (server, folder, args = {}) => {
  const result = await callTool(server, 'check_before_spending', { folder, ...args });
  assert.ok(!JSON.stringify(result).includes(SECRET), 'the answer carries the key');
  return result;
};

test('a paid request of a few tokens proves Gemini still takes the money, and says what it does not prove', async () => {
  const dir = canalComVideo();
  const { server, heard } = await gemini(TAKEN);

  const answer = resultOf(await check(server, videoDir(dir)));

  assert.equal(answer.ok, true);
  assert.equal(answer.reason, 'works');
  assert.match(answer.message, /does not prove that it covers/);
  assert.ok(answer.cost.usd > 0 && answer.cost.usd < 0.001, JSON.stringify(answer.cost));
  assert.equal(heard.length, 1);
  assert.equal(heard[0].path, '/v1beta/interactions');
  assert.equal(heard[0].key, SECRET);
  assert.equal(heard[0].body.model, 'gemini-3.8-flash');
  assert.ok(heard[0].body.generation_config.max_output_tokens <= 16);
  assert.equal(fs.existsSync(path.join(videoDir(dir), 'custo.json')), false);
});

for (const [label, answered, reason, limite] of [
  ['an empty balance', EMPTY_BALANCE, 'no-balance', 'saldo'],
  ['a reached spend cap', SPEND_CAP, 'no-balance', 'teto'],
  ['a reached spend cap on an HTTP 429', PROJECT_CAP_429, 'no-balance', 'teto'],
  ['the cap of the billing account', ACCOUNT_CAP, 'no-balance', 'teto-da-conta'],
  ['the cap of the billing account in the other order', ACCOUNT_CAP_403, 'no-balance', 'teto-da-conta'],
  ['a reached spend cap on an HTTP 402', PROJECT_CAP_402, 'no-balance', 'teto'],
  ['an empty balance on an HTTP 429', EMPTY_BALANCE_429, 'no-balance', 'saldo'],
  ['a blocked key', BAD_KEY, 'rejected', undefined],
  ['a key that does not exist', NO_KEY, 'rejected', undefined],
  ['a key refused on an HTTP 400', BAD_KEY_400, 'rejected', undefined],
  ['a project with its billing off', BILLING_OFF, 'rejected', undefined],
  ['a request Google does not understand', BAD_REQUEST, 'unexpected', undefined],
  ['a daily limit of the model asked', DAY, 'daily-limit', 'dia'],
  ['a model Google no longer has', UNKNOWN_MODEL, 'unexpected', undefined],
]) {
  test(`${label} is told before the work starts, with one request and the counts all the same`, async () => {
    const dir = canalComVideo();
    const { server, heard } = await gemini(answered);

    const result = await check(server, videoDir(dir), { narrations: 10 });

    assert.notEqual(result.isError, true);
    const answer = resultOf(result);
    assert.equal(answer.ok, false);
    assert.equal(answer.reason, reason);
    assert.equal(answer.limite, limite);
    assert.equal(answer.narracoes.cabem, true);
    assert.equal(heard.length, 1);
  });
}

test('without a key the counts still come, and nobody is called', async () => {
  const dir = canalComVideo();
  const { server } = await openSession(HER_COMPUTER);

  const answer = resultOf(await check(server, videoDir(dir)));

  assert.equal(answer.ok, false);
  assert.equal(answer.reason, 'missing');
  assert.equal(answer.narracoes.restantes, 100);
});

test('the narrations of today are counted over every Vídeo and Projeto, by Google\'s day', async () => {
  const dir = canalComVideo();
  assert.equal(run('novo-video', dir, PROJETO, 'Joelma').out.created, true);
  canalAprovado('Outro canal', dir);
  assert.equal(run('novo-video', dir, 'Outro canal', 'Vajont').out.created, true);
  // The studio's own command writes the first entry, so the count reads what it really records.
  const recorded = runWithEnv({ ESTUDIO_NOW: '2026-12-24T12:00:00.000Z' }, 'gastar-custo', dir, PROJETO, VIDEO, JSON.stringify({
    categoria: 'voz', servico: 'gemini', usd: 0.003, arquivo: 'narracao/trecho-001.wav',
  })).out;
  assert.equal(recorded.authorized, true, JSON.stringify(recorded));
  writeLedger(videoDir(dir, PROJETO, 'Joelma'), [
    ...times(40, paid('voz', '2026-12-24T08:00:00.000Z')),
    ...times(30, paid('voz', '2026-12-24T07:59:59.000Z')),
    paid('voz', '2026-12-24T10:00:00.000Z', { anuladoEm: '2026-12-24T10:01:00.000Z' }),
    paid('voz', '2026-12-24T10:00:00.000Z', { servico: 'azure-speech' }),
    paid('imagem', '2026-12-24T10:00:00.000Z'),
  ]);
  writeLedger(videoDir(dir, 'Outro canal', 'Vajont'), times(9, paid('voz', '2026-12-24T20:00:00.000Z')));
  const { server } = await gemini(TAKEN);

  const fits = resultOf(await check(server, videoDir(dir), { narrations: 50 }));
  const tooMany = resultOf(await check(server, videoDir(dir), { narrations: 51 }));

  assert.deepEqual(fits.narracoes, {
    hoje: 50, limitePorDia: 100, restantes: 50, pedidas: 50, cabem: true, voltaEm: '25/12, 05:00',
  });
  assert.equal(tooMany.ok, true);
  assert.equal(tooMany.narracoes.cabem, false);
});

test('Google\'s day starts again at its own midnight on the day its clocks change', async () => {
  const dir = canalComVideo();
  const { server } = await gemini(TAKEN, { ESTUDIO_NOW: '2027-03-14T09:30:00.000Z', TZ: 'America/Recife' });

  const { narracoes } = resultOf(await check(server, videoDir(dir)));

  assert.equal(narracoes.voltaEm, '15/03, 04:00');
});

test('the room the work needs under the cap is what the Vídeo may still spend, its margin included, once the cost is approved', async () => {
  const dir = canalComVideo();
  const { server } = await gemini(TAKEN);
  const before = resultOf(await check(server, videoDir(dir)));
  approveCost(videoDir(dir), { estimado: 3.2, gasto: 0.18 });
  const after = resultOf(await check(server, videoDir(dir)));
  approveCost(videoDir(dir), { estimado: 3.2, gasto: 3.84 });
  const spent = resultOf(await check(server, videoDir(dir)));

  assert.equal('faltaNesteVideo' in before, false);
  assert.equal(after.faltaNesteVideo, 3.66);
  assert.equal(spent.faltaNesteVideo, 0);
});

test('the cap she told the studio is held against the month\'s Gemini payments, before the first image', async () => {
  const dir = canalComVideo();
  canalAprovado('Outro canal', dir);
  assert.equal(run('novo-video', dir, 'Outro canal', 'Vajont').out.created, true);
  writeLedger(videoDir(dir, 'Outro canal', 'Vajont'), [
    paid('imagem', '2026-12-02T10:00:00.000Z', { usd: 6.5 }),
    paid('imagem', '2026-12-02T10:00:00.000Z', { usd: 40, anuladoEm: '2026-12-02T10:01:00.000Z' }),
    paid('imagem', '2026-12-02T10:00:00.000Z', { usd: 40, servico: 'elevenlabs' }),
    // Still November for Google, whose month starts at 08:00 UTC.
    paid('imagem', '2026-12-01T07:59:59.000Z', { usd: 40 }),
  ]);
  const { server } = await gemini(TAKEN);
  const setCosts = (custo) => assert.equal(run('editar-kit', dir, PROJETO, JSON.stringify({ canal: { custo } })).out.edited, true);
  const tetoNow = async () => resultOf(await check(server, videoDir(dir))).teto;

  assert.equal(await tetoNow(), undefined);
  setCosts({ tetoDoGoogle: 10 });
  assert.deepEqual(await tetoNow(), { doGoogle: 10, gastoNoMes: 6.5, sobra: 3.5 });
  setCosts({ porVideo: 4, porMes: 32 });
  assert.deepEqual(await tetoNow(), {
    doGoogle: 10, gastoNoMes: 6.5, sobra: 3.5, precisa: 4, cobre: false, tetoMinimo: 11,
  });
  approveCost(videoDir(dir), { estimado: 3, gasto: 0.4 });
  assert.deepEqual(await tetoNow(), {
    doGoogle: 10, gastoNoMes: 6.5, sobra: 3.5, precisa: 3.2, cobre: true,
  });
});

test('a Vídeo whose record cannot be read is named, a broken entry is passed over, and the count goes on', async () => {
  const dir = canalComVideo();
  assert.equal(run('novo-video', dir, PROJETO, 'Joelma').out.created, true);
  assert.equal(run('novo-video', dir, PROJETO, 'Vajont').out.created, true);
  writeLedger(videoDir(dir), [null, 'texto', paid('voz', 'ontem'), paid('voz', '2026-12-24T10:00:00.000Z')]);
  writeLedger(videoDir(dir, PROJETO, 'Joelma'), times(2, paid('voz', '2026-12-24T10:00:00.000Z')));
  fs.rmSync(path.join(videoDir(dir, PROJETO, 'Joelma'), 'video.md'));
  fs.writeFileSync(path.join(videoDir(dir, PROJETO, 'Vajont'), 'custo.json'), '{"gastos": [');
  const { server } = await gemini(TAKEN);

  const { narracoes } = resultOf(await check(server, videoDir(dir)));

  assert.equal(narracoes.hoje, 3);
  assert.deepEqual(narracoes.naoLidos, [`${PROJETO}/Vajont`]);
});

test('a folder that is not the Vídeo itself, or a count that is not whole, is refused and calls nobody', async () => {
  const dir = canalComVideo();
  fs.mkdirSync(path.join(videoDir(dir), 'narracao'), { recursive: true });
  const { server, heard } = await gemini(TAKEN);

  for (const args of [{ folder: path.join(videoDir(dir), 'narracao') }, { folder: dir }, { folder: 'projetos' }, { folder: videoDir(dir), narrations: -1 }]) {
    const result = await callTool(server, 'check_before_spending', args);
    assert.equal(result.isError, true, JSON.stringify(args));
    assert.equal(refusalOf(result).reason, 'invalid');
  }
  assert.equal(heard.length, 0);
});

test('a reached spend cap stops an image as no-balance with the cap named, never as a bad key', async () => {
  const dir = canalComVideo();
  const { server, heard } = await gemini(SPEND_CAP);

  const refusal = refusalOf(await callTool(server, 'generate_image', {
    prompt: 'A pier at night', shows: 'place', era: 'today', people: 0, folder: videoDir(dir), fileName: '01_pier.jpg',
  }));

  assert.equal(refusal.reason, 'no-balance');
  assert.equal(refusal.details.limite, 'teto');
  assert.match(refusal.message, /The key is fine\. Raise the cap/);
  assert.equal(heard.length, 1);
});

test('the key test tells a reached spend cap from a key Google refused', async () => {
  const capped = resultOf(await callTool((await gemini(SPEND_CAP)).server, 'test_key', { service: 'gemini' }));
  const refused = resultOf(await callTool((await gemini(BAD_KEY)).server, 'test_key', { service: 'gemini' }));

  assert.deepEqual([capped.ok, capped.reason, capped.limite, capped.status], [false, 'no-balance', 'teto', 403]);
  assert.match(capped.message, /The key is fine/);
  assert.deepEqual([refused.ok, refused.reason], [false, 'rejected']);

  const account = resultOf(await callTool((await gemini(ACCOUNT_CAP)).server, 'test_key', { service: 'gemini' }));
  const busy = resultOf(await callTool((await gemini(MINUTE)).server, 'test_key', { service: 'gemini' }));
  assert.deepEqual([account.reason, account.limite], ['no-balance', 'teto-da-conta']);
  assert.equal(busy.reason, 'unexpected');
});

test('the Diretor runs the check before the narration and before the images, and never as a proof that the money is enough', () => {
  for (const skill of ['novo-video', 'edicao']) {
    const text = pluginText('skills', skill, 'SKILL.md');
    assert.ok(text.includes('mcp__plugin_estudio_services__check_before_spending'), skill);
  }
  assert.ok(pluginText('skills', 'novo-video', 'SKILL.md').includes('`narrations`'));
  assert.ok(pluginText('skills', 'edicao', 'SKILL.md').includes('`faltaNesteVideo`'));
});

test('each way the money stops has its remedy in one place, and every skill that meets it goes there', () => {
  const [, table] = pluginText('skills', 'novo-projeto', 'SKILL.md').split("#### When Gemini's money stops");
  for (const limite of ['saldo', 'teto', 'teto-da-conta']) assert.ok(table.includes(`| \`${limite}\` |`), limite);
  for (const skill of ['novo-video', 'edicao']) {
    assert.ok(pluginText('skills', skill, 'SKILL.md').includes('novo-projeto/SKILL.md#when-geminis-money-stops'), skill);
  }
});
