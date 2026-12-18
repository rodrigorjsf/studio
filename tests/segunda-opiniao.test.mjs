import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { parseFrontmatter } from '../plugin/estudio/scripts/lib/frontmatter.mjs';
import { callTool, openSession } from './support/mcp-session.mjs';
import { SERVICE_ACCESS, environmentOf } from './support/service-access.mjs';
import {
  mp4Of, providerReviewing, reviewAnswer, standInAgy, withoutAgy,
} from './support/fake-review.mjs';
import {
  addVideo, canalAprovado, cleanup, gravadoAprovado, projetoDir, run,
} from './support/narrado.mjs';

after(cleanup);

const PLUGIN_VERSION = JSON.parse(fs.readFileSync(new URL('../plugin/estudio/.claude-plugin/plugin.json', import.meta.url), 'utf8')).version;
const PROJETO = 'Minutos Finais';
const VIDEO = 'Pompeia';
const RENDER = 'revisao/v01/final.mp4';
const GOOD_KEY = 'good-key-123';
const GEMINI = SERVICE_ACCESS.gemini;
const PLANO_APROVADO = {
  schemaVersion: 1,
  tempoEstimadoMin: 30,
  creditosEstimados: 0,
  custoEstimado: {
    voz: 1, imagens: 0, clipes: 0, revisao: 0.5,
  },
  aprovadoEm: '2026-11-30T10:00:00.000Z',
  quadrosAprovadosEm: '2026-11-30T10:00:00.000Z',
};

const videoDir = (dir) => path.join(projetoDir(dir, PROJETO), 'videos', VIDEO);
const pacoteFile = (dir, render = RENDER) => path.join(videoDir(dir), path.dirname(render), 'prova', path.basename(render), 'pacote.json');
const pacoteOf = (dir, render) => JSON.parse(fs.readFileSync(pacoteFile(dir, render), 'utf8'));
const registro = (dir) => parseFrontmatter(fs.readFileSync(path.join(videoDir(dir), 'video.md'), 'utf8'));
const opinionOf = (dir) => pacoteOf(dir).checks.find((entry) => entry.check === 'second-opinion');

const claude = (overrides = {}) => ({
  juiz: 'claude-critico',
  motivo: 'no-key',
  veredito: 'aprovado',
  resumo: 'The frames match the shot list, the transcript matches the script and the audio numbers are in range.',
  motivos: [],
  custo: { tokens: 1500, segundos: 40 },
  ...overrides,
});
const segunda = (dir, input, render = RENDER) => run('segunda-opiniao', dir, PROJETO, VIDEO, render, typeof input === 'string' ? input : JSON.stringify(input)).out;
const prova = (dir, render = RENDER) => run('prova', dir, PROJETO, VIDEO, render, '', '', '', '').out;

function narradoComProva({ segundaOpiniao = true, bytes = mp4Of(600) } = {}) {
  const dir = canalAprovado(PROJETO);
  if (segundaOpiniao) assert.equal(run('editar-kit', dir, PROJETO, JSON.stringify({ canal: { segundaOpiniaoGemini: true } })).out.edited, true);
  assert.equal(run('novo-video', dir, PROJETO, VIDEO).out.created, true);
  assert.equal(run('registrar-video', dir, PROJETO, VIDEO, '{"nivel": 1, "status": "Construção"}').out.recorded, true);
  const { out: version } = run('nova-versao', dir, PROJETO, VIDEO);
  fs.writeFileSync(path.join(version.pasta, '01-abertura.png'), 'still');
  fs.writeFileSync(path.join(videoDir(dir), ...RENDER.split('/')), bytes);
  const aprovado = { veredito: 'aprovado', motivos: [] };
  const vereditos = { 'qc-tecnico': aprovado, 'guardiao-da-marca': aprovado, 'revisor-de-plataforma': aprovado };
  assert.equal(run('qc-interno', dir, PROJETO, VIDEO, JSON.stringify({ vereditos, custo: { tokens: 0, segundos: 0 } })).out.recorded, true);
  assert.equal(prova(dir).veredito, 'inconclusivo');
  return dir;
}

test('without a Gemini key a Claude Crítico\'s verdict joins the Pacote as the second opinion', () => {
  const dir = narradoComProva();

  const out = segunda(dir, claude());

  assert.equal(out.recorded, true, JSON.stringify(out));
  assert.equal(out.juiz, 'claude-critico');
  assert.equal(out.status, 'passed');
  assert.equal(out.veredito, 'inconclusivo');
  assert.equal(out.pacote, 'revisao/v01/prova/final.mp4/pacote.json');
  assert.deepEqual(opinionOf(dir), {
    check: 'second-opinion',
    status: 'passed',
    judge: 'claude-critico',
    instrument: 'claude-critico',
    fallbackFrom: 'gemini',
    fallbackReason: 'no-key',
    message: claude().resumo,
    findings: [],
    cost: { tokens: 1500, segundos: 40 },
    versaoDoPlugin: PLUGIN_VERSION,
  });
});

test('a rejection by the Claude Crítico fails the Pacote with its reasons word for word, and blocks her review', () => {
  const dir = narradoComProva();
  const motivos = ['frame-judgement: scene 3: the map shows the wrong coast', 'transcript: the narration skips the second paragraph'];

  const out = segunda(dir, claude({ veredito: 'reprovado', motivos, resumo: 'Two problems.' }));

  assert.equal(out.recorded, true);
  assert.equal(out.status, 'failed');
  assert.equal(out.veredito, 'reprovado');
  assert.equal(pacoteOf(dir).veredito, 'reprovado');
  assert.deepEqual(opinionOf(dir).findings, motivos.map((message) => ({ message })));
  assert.equal(opinionOf(dir).message, `Two problems. ${motivos.join(' ')}`);
  const blocked = run('abrir-revisao', dir, PROJETO, VIDEO).out;
  assert.deepEqual([blocked.opened, blocked.reason], [false, 'prova-failed']);
  assert.deepEqual(blocked.problemas.map(({ render, check }) => [render, check]), [['final.mp4', 'second-opinion']]);
});

test('an approval by the Claude Crítico does not block her review, and what could not be proved is still said', () => {
  const dir = narradoComProva();
  assert.equal(segunda(dir, claude()).recorded, true);

  const opened = run('abrir-revisao', dir, PROJETO, VIDEO).out;

  assert.equal(opened.opened, true, JSON.stringify(opened));
  assert.ok(opened.provasInconclusivas.length > 0);
  assert.ok(opened.provasInconclusivas.every(({ check }) => check !== 'second-opinion'));
});

test('what the Claude Crítico\'s run cost is added to the Vídeo\'s internal costs, once per run', () => {
  const dir = narradoComProva();
  const before = registro(dir);

  segunda(dir, claude());
  const afterFirst = registro(dir);
  const second = segunda(dir, claude({ custo: { tokens: 700, segundos: 15 } }));
  const afterSecond = registro(dir);

  assert.equal(afterFirst.tokensInternos - before.tokensInternos, 1500);
  assert.equal(afterFirst.segundosInternos - before.segundosInternos, 40);
  assert.equal(afterSecond.tokensInternos - before.tokensInternos, 2200);
  assert.equal(afterSecond.segundosInternos - before.segundosInternos, 55);
  assert.equal(afterSecond.turnosInternos, before.turnosInternos);
  assert.equal(second.tokensInternos, afterSecond.tokensInternos);
  assert.equal(second.segundosInternos, afterSecond.segundosInternos);
});

test('a second run of the Claude Crítico replaces its first opinion instead of adding one', () => {
  const dir = narradoComProva();
  segunda(dir, claude({ veredito: 'reprovado', motivos: ['frame-judgement: scene 1: blank'] }));

  segunda(dir, claude());

  assert.equal(pacoteOf(dir).checks.filter((entry) => entry.check === 'second-opinion').length, 1);
  assert.equal(opinionOf(dir).status, 'passed');
  assert.equal(pacoteOf(dir).veredito, 'inconclusivo');
});

test('the Prova run again on the same render keeps the second opinion, and on a changed render starts without one', () => {
  const dir = narradoComProva();
  segunda(dir, claude({ veredito: 'reprovado', motivos: ['frame-judgement: scene 1: blank'] }));

  const again = prova(dir);

  assert.equal(again.veredito, 'reprovado');
  assert.equal(opinionOf(dir).judge, 'claude-critico');
  fs.writeFileSync(path.join(videoDir(dir), ...RENDER.split('/')), mp4Of(601));
  const changed = prova(dir);
  assert.equal(changed.veredito, 'inconclusivo');
  assert.equal(opinionOf(dir), undefined);
});

function assertRefused(dir, out, reason, extra = {}) {
  assert.equal(out.recorded, false, JSON.stringify(out));
  assert.equal(out.reason, reason);
  Object.entries(extra).forEach(([key, value]) => assert.deepEqual(out[key], value));
}

test('a Kit that does not turn the second opinion on refuses it, and changes nothing', () => {
  const dir = narradoComProva({ segundaOpiniao: false });
  const before = fs.readFileSync(pacoteFile(dir), 'utf8');

  assertRefused(dir, segunda(dir, claude()), 'not-enabled');

  assert.equal(fs.readFileSync(pacoteFile(dir), 'utf8'), before);
  assert.equal(registro(dir).tokensInternos, 0);
});

test('a Gravado Projeto has no second opinion to turn on', () => {
  const dir = canalAprovado(PROJETO);
  gravadoAprovado(dir, 'Minha Empresa');
  addVideo(dir, 'Minha Empresa', 'Dica rápida', 'Construção');

  const out = run('segunda-opiniao', dir, 'Minha Empresa', 'Dica rápida', RENDER, JSON.stringify(claude())).out;

  assertRefused(dir, out, 'not-enabled');
});

test('a Vídeo or a Projeto the studio does not know is refused with the usual reason', () => {
  const dir = narradoComProva();

  assertRefused(dir, run('segunda-opiniao', dir, PROJETO, 'Outro', RENDER, JSON.stringify(claude())).out, 'unknown-video');
  assertRefused(dir, run('segunda-opiniao', dir, 'Outro', VIDEO, RENDER, JSON.stringify(claude())).out, 'unknown-projeto');
});

test('a render with no Pacote, or a Pacote made on other bytes, is refused until the Prova runs', () => {
  const dir = narradoComProva();
  fs.writeFileSync(path.join(videoDir(dir), 'revisao', 'v01', 'sem-prova.mp4'), mp4Of(603));

  assertRefused(dir, segunda(dir, claude(), 'revisao/v01/sem-prova.mp4'), 'no-prova');
  fs.writeFileSync(path.join(videoDir(dir), ...RENDER.split('/')), mp4Of(602));
  assertRefused(dir, segunda(dir, claude()), 'prova-stale');
  assert.equal(opinionOf(dir), undefined);
});

test('a byte-for-byte copy of a proved render carries its Pacote, and the second opinion is recorded there', () => {
  const dir = narradoComProva();
  const copy = 'revisao/v01/copia.mp4';
  fs.copyFileSync(path.join(videoDir(dir), ...RENDER.split('/')), path.join(videoDir(dir), ...copy.split('/')));

  const out = segunda(dir, claude(), copy);

  assert.equal(out.recorded, true, JSON.stringify(out));
  assert.equal(out.render, copy);
  assert.equal(out.pacote, 'revisao/v01/prova/final.mp4/pacote.json');
  assert.equal(opinionOf(dir).judge, 'claude-critico');
  assert.equal(fs.existsSync(path.dirname(pacoteFile(dir, copy))), false);
});

test('a Pacote that cannot be read is refused', () => {
  const dir = narradoComProva();
  fs.writeFileSync(pacoteFile(dir), '{"checks": ');

  assertRefused(dir, segunda(dir, claude()), 'invalid-pacote');
});

test('a render that is missing or outside the Vídeo is refused', () => {
  const dir = narradoComProva();

  assertRefused(dir, segunda(dir, claude(), 'revisao/v01/nao-existe.mp4'), 'no-render');
  assertRefused(dir, segunda(dir, claude(), '../../../../estudio.json'), 'render-outside-video');
});

for (const [label, input] of [
  ['text that is not JSON', 'not json'],
  ['a field it does not take', { ...claude(), extra: 1 }],
  ['no verdict', { ...claude(), veredito: undefined }],
  ['a verdict that is neither aprovado nor reprovado', claude({ veredito: 'talvez' })],
  ['a rejection with no reasons', claude({ veredito: 'reprovado', motivos: [] })],
  ['reasons that are not text', claude({ motivos: [3] })],
  ['an empty summary', claude({ resumo: '  ' })],
  ['a reason for the fallback the studio does not know', claude({ motivo: 'cansaco' })],
  ['a cost with a fraction of a token', claude({ custo: { tokens: 1.5, segundos: 4 } })],
  ['a negative time', claude({ custo: { tokens: 10, segundos: -1 } })],
]) {
  test(`${label} is refused as invalid input, and changes nothing`, () => {
    const dir = narradoComProva();
    const before = fs.readFileSync(pacoteFile(dir), 'utf8');

    assertRefused(dir, segunda(dir, input), 'invalid-input');

    assert.equal(fs.readFileSync(pacoteFile(dir), 'utf8'), before);
    assert.equal(registro(dir).tokensInternos, 0);
  });
}

test('Gemini\'s verdict is not registered here: it enters the Pacote through its own tool', () => {
  const dir = narradoComProva();

  const out = segunda(dir, claude({ juiz: 'gemini' }));

  assertRefused(dir, out, 'invalid-input');
  assert.match(out.message, /review_video/);
});

async function geminiSession(provider) {
  const { server } = await openSession({ ...environmentOf(GEMINI, GOOD_KEY, provider.url), ESTUDIO_POLL_INTERVAL_MS: '10', ...withoutAgy() });
  return server;
}

const resultOf = (result) => JSON.parse(result.content[0].text);

function costApproved(dir) {
  fs.writeFileSync(path.join(videoDir(dir), 'plano.json'), JSON.stringify(PLANO_APROVADO));
  const approved = run('aprovar-custo', dir, PROJETO, VIDEO).out;
  assert.equal(approved.approved, true, JSON.stringify(approved));
}

test('Gemini\'s rejection blocks her review, and its quoted cost is the one the ledger holds', async () => {
  const dir = narradoComProva();
  costApproved(dir);
  const provider = await providerReviewing(GOOD_KEY, {
    answer: reviewAnswer({
      verdict: 'rejected',
      summary: 'One problem.',
      findings: [{ at: '03:12', aspect: 'music-over-voice', message: 'The music drowns the narrator.' }],
    }),
  });
  const server = await geminiSession(provider);
  const folder = videoDir(dir);

  const quote = resultOf(await callTool(server, 'review_video', { folder, render: RENDER, estimateOnly: true }));
  const spent = run('gastar-custo', dir, PROJETO, VIDEO, JSON.stringify({
    categoria: 'revisao', servico: quote.model, usd: quote.cost.usd, descricao: `second opinion on ${RENDER}`,
  })).out;
  const review = resultOf(await callTool(server, 'review_video', { folder, render: RENDER }));

  assert.equal(spent.authorized, true, JSON.stringify(spent));
  assert.equal(review.cost.usd, quote.cost.usd);
  assert.equal(review.veredito, 'reprovado');
  const report = run('custo', dir, PROJETO).out.videos.find((entry) => entry.video === VIDEO);
  assert.equal(report.porCategoria.revisao, review.cost.usd);
  assert.equal(report.custoGasto, review.cost.usd);
  assert.equal(registro(dir).custoGasto, review.cost.usd);
  const blocked = run('abrir-revisao', dir, PROJETO, VIDEO).out;
  assert.deepEqual([blocked.opened, blocked.reason], [false, 'prova-failed']);
  assert.deepEqual(blocked.problemas.map(({ check, message }) => [check, message]), [['second-opinion', 'One problem. 03:12 The music drowns the narrator.']]);
  assertRefused(dir, segunda(dir, claude()), 'gemini-already-judged');
  assert.equal(opinionOf(dir).judge, 'gemini');
});

test('a review Gemini approves lets her review open', async () => {
  const dir = narradoComProva();
  const server = await geminiSession(await providerReviewing(GOOD_KEY));

  const review = resultOf(await callTool(server, 'review_video', { folder: videoDir(dir), render: RENDER }));

  assert.equal(review.status, 'passed');
  const opened = run('abrir-revisao', dir, PROJETO, VIDEO).out;
  assert.equal(opened.opened, true, JSON.stringify(opened));
});

test('with no Gemini key the review is refused as missing, the Claude Crítico judges in its place and the ledger holds no dollars for it', async () => {
  const dir = narradoComProva();
  costApproved(dir);
  const { server } = await openSession(withoutAgy());

  const refused = await callTool(server, 'review_video', { folder: videoDir(dir), render: RENDER, estimateOnly: true });
  const out = segunda(dir, claude({ veredito: 'reprovado', motivos: ['frame-judgement: scene 2: placeholder'], resumo: 'One scene is a placeholder.' }));

  assert.equal(refused.structuredContent.reason, 'missing');
  assert.equal(out.recorded, true, JSON.stringify(out));
  assert.equal(opinionOf(dir).judge, 'claude-critico');
  assert.equal(opinionOf(dir).instrument, 'claude-critico');
  assert.equal(out.instrument, 'claude-critico');
  assert.equal(opinionOf(dir).fallbackReason, 'no-key');
  assert.equal(pacoteOf(dir).veredito, 'reprovado');
  const report = run('custo', dir, PROJETO).out.videos.find((entry) => entry.video === VIDEO);
  assert.equal(report.porCategoria.revisao, 0);
  assert.equal(report.custoGasto, 0);
});

test('agy\'s verdict stands like the Gemini API\'s: it holds no dollars in the ledger and the Claude Crítico cannot replace it', async () => {
  const dir = narradoComProva();
  costApproved(dir);
  const { server } = await openSession(standInAgy({
    opinion: { verdict: 'rejected', summary: 'One problem.', findings: [{ at: '00:05', aspect: 'audio', message: 'A click.' }] },
  }).environment);
  const folder = videoDir(dir);

  const quote = resultOf(await callTool(server, 'review_video', { folder, render: RENDER, estimateOnly: true }));
  const review = resultOf(await callTool(server, 'review_video', { folder, render: RENDER }));

  assert.equal(quote.instrument, 'agy');
  assert.equal(quote.cost.usd, 0);
  assert.equal(review.instrument, 'agy');
  assert.equal(opinionOf(dir).instrument, 'agy');
  assert.equal(pacoteOf(dir).veredito, 'reprovado');
  assertRefused(dir, segunda(dir, claude()), 'gemini-already-judged');
  const report = run('custo', dir, PROJETO).out.videos.find((entry) => entry.video === VIDEO);
  assert.equal(report.custoGasto, 0);
});
