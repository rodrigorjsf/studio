import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { PRICE_DATE } from '../plugin/estudio/mcp/prices.mjs';
import { parseFrontmatter } from '../plugin/estudio/scripts/lib/frontmatter.mjs';
import {
  canalAprovado, cleanup, projetoDir, run, runWithEnv,
} from './support/narrado.mjs';

after(cleanup);

const PROJETO = 'Minutos Finais';
const ESTIMATE = {
  voz: 1, imagens: 4, clipes: 0, revisao: 0.5,
};
const NOW_IN_NOVEMBER = { ESTUDIO_NOW: '2026-11-15' };
const NOW_IN_DECEMBER = { ESTUDIO_NOW: '2026-12-02' };

function monthsAfterPriceDate(months) {
  const date = new Date(`${PRICE_DATE}T00:00:00Z`);
  date.setUTCMonth(date.getUTCMonth() + months);
  return date.toISOString().slice(0, 10);
}

const videoDir = (dir, video) => path.join(projetoDir(dir, PROJETO), 'videos', video);
const registro = (dir, video) => parseFrontmatter(fs.readFileSync(path.join(videoDir(dir, video), 'video.md'), 'utf8'));
const ledgerOf = (dir, video) => JSON.parse(fs.readFileSync(path.join(videoDir(dir, video), 'custo.json'), 'utf8'));

function canalComTeto(custo) {
  const dir = canalAprovado(PROJETO);
  if (custo) assert.equal(run('editar-kit', dir, PROJETO, JSON.stringify({ canal: { custo } })).out.edited, true);
  return dir;
}

const planoAprovado = (custoEstimado = ESTIMATE) => ({
  schemaVersion: 1,
  tempoEstimadoMin: 30,
  creditosEstimados: 0,
  custoEstimado,
  aprovadoEm: '2026-11-30T10:00:00.000Z',
  quadrosAprovadosEm: '2026-11-30T10:00:00.000Z',
});

function novoVideo(dir, video, { status = 'Construção', nivel = 2, plano } = {}) {
  assert.equal(run('novo-video', dir, PROJETO, video).out.created, true);
  if (plano !== undefined) fs.writeFileSync(path.join(videoDir(dir, video), 'plano.json'), JSON.stringify(plano));
  const record = nivel === null ? { status } : { nivel, status };
  assert.equal(run('registrar-video', dir, PROJETO, video, JSON.stringify(record)).out.recorded, true);
}

function videoAprovado(dir, video, options = {}) {
  novoVideo(dir, video, { plano: planoAprovado(options.estimado), ...options });
  const out = aprovar(dir, video);
  assert.equal(out.approved, true, JSON.stringify(out));
}

const aprovar = (dir, video, input, env = {}) => runWithEnv(env, 'aprovar-custo', dir, PROJETO, video, ...(input === undefined ? [] : [JSON.stringify(input)])).out;
const gastar = (dir, video, input, env = {}) => runWithEnv(env, 'gastar-custo', dir, PROJETO, video, JSON.stringify(input)).out;
const custo = (dir, env = {}) => runWithEnv(env, 'custo', dir, PROJETO).out;
const imagem = (arquivo, usd) => ({
  categoria: 'imagem', servico: 'gemini-nano-banana-2.1', arquivo, usd,
});
const voz = (usd) => ({ categoria: 'voz', servico: 'elevenlabs', usd });

test('her cost Gate records the Plano\'s estimate in dollars, with the limit 20% over it, and counts the Gate', () => {
  const dir = canalComTeto({ porVideo: 10, porMes: 40 });
  novoVideo(dir, 'Pompeia', { plano: planoAprovado() });

  const out = aprovar(dir, 'Pompeia');

  assert.equal(out.approved, true, JSON.stringify(out));
  assert.equal(out.custoEstimado, 5.5);
  assert.equal(out.limite, 6.6);
  assert.deepEqual(out.porCategoria, ESTIMATE);
  assert.equal(out.custoGasto, 0);
  assert.equal(out.gates, 1);
  assert.deepEqual(out.orcamento, { porVideo: 10, porMes: 40 });
  const record = registro(dir, 'Pompeia');
  assert.equal(record.custoEstimado, 5.5);
  assert.equal(record.custoGasto, 0);
  assert.ok(!Number.isNaN(Date.parse(record.custoAprovadoEm)));
  assert.equal(record.gate, null);
  assert.deepEqual(run('estado', dir).out.errors, []);
});

test('a new Narrado Vídeo starts with no estimate and no cost spent', () => {
  const dir = canalComTeto();
  novoVideo(dir, 'Pompeia');

  const record = registro(dir, 'Pompeia');

  assert.equal(record.custoEstimado, null);
  assert.equal(record.custoGasto, 0);
});

test('with Autonomia alta the Diretor approves the cost within the Kit\'s ceilings, and the cost over them stays hers', () => {
  const comAlta = (dir) => {
    const perfil = path.join(dir, 'perfil.md');
    fs.writeFileSync(perfil, fs.readFileSync(perfil, 'utf8').replace(/^autonomia: .*$/m, 'autonomia: alta'));
    return dir;
  };
  const decisao = JSON.stringify({ decisao: 'Aprovei US$ 5,50 de imagens e voz, dentro do teto de US$ 10.' });
  const dentro = comAlta(canalComTeto({ porVideo: 10, porMes: 40 }));
  novoVideo(dentro, 'Pompeia', { plano: planoAprovado() });
  const ok = run('aprovar-automatico', dentro, PROJETO, 'Pompeia', 'custo', decisao).out;
  assert.equal(ok.approved, true, JSON.stringify(ok));
  assert.equal(ok.automatica, true);
  assert.ok(registro(dentro, 'Pompeia').custoAprovadoEm);

  const acima = comAlta(canalComTeto({ porVideo: 4, porMes: 40 }));
  novoVideo(acima, 'Pompeia', { plano: planoAprovado() });
  assert.equal(run('aprovar-automatico', acima, PROJETO, 'Pompeia', 'custo', decisao).out.reason, 'over-budget');
  assert.equal(registro(acima, 'Pompeia').custoAprovadoEm, undefined);

  const semTeto = comAlta(canalComTeto(null));
  novoVideo(semTeto, 'Pompeia', { plano: planoAprovado() });
  assert.equal(run('aprovar-automatico', semTeto, PROJETO, 'Pompeia', 'custo', decisao).out.reason, 'no-ceiling');
  assert.equal(fs.existsSync(path.join(videoDir(semTeto, 'Pompeia'), 'aprovacoes-automaticas.json')), false);
});

test('an estimate she gives replaces the Plano\'s, as after a stop', () => {
  const dir = canalComTeto();
  novoVideo(dir, 'Pompeia', { plano: planoAprovado() });

  const out = aprovar(dir, 'Pompeia', { custoEstimado: { voz: 2, imagens: 8, clipes: 1, revisao: 1 } });

  assert.equal(out.approved, true);
  assert.equal(out.custoEstimado, 12);
  assert.equal(out.limite, 14.4);
});

const REFUSED_APPROVALS = [
  ['a Plano she has not approved', { plano: { ...planoAprovado(), aprovadoEm: null } }, undefined, 'plano-not-approved'],
  ['a Vídeo with no Plano', { plano: undefined }, undefined, 'plano-not-approved'],
  ['a Plano that states no cost', { plano: { ...planoAprovado(), custoEstimado: undefined } }, undefined, 'no-estimate'],
  ['images in a Vídeo that is not Nível 2', { nivel: 1 }, undefined, 'not-nivel-2'],
  ['a Vídeo already delivered', { status: 'Entregue' }, undefined, 'finished'],
  ['an estimate over the Kit\'s ceiling per Vídeo', { plano: planoAprovado({ ...ESTIMATE, imagens: 9 }) }, undefined, 'over-budget'],
];

for (const [label, options, input, reason] of REFUSED_APPROVALS) {
  test(`${label} is refused with "${reason}" and nothing changes`, () => {
    const dir = canalComTeto({ porVideo: 8, porMes: 40 });
    novoVideo(dir, 'Pompeia', { plano: planoAprovado(), ...options });

    const out = aprovar(dir, 'Pompeia', input);

    assert.equal(out.approved, false);
    assert.equal(out.reason, reason);
    const record = registro(dir, 'Pompeia');
    assert.ok(!record.custoAprovadoEm);
    assert.equal(record.gates, 0);
  });
}

test('a Vídeo that is not Nível 2 still approves a cost made only of voice and review', () => {
  const dir = canalComTeto();
  novoVideo(dir, 'Pompeia', { nivel: 1, plano: planoAprovado({ voz: 1, imagens: 0, clipes: 0, revisao: 0.5 }) });

  assert.equal(aprovar(dir, 'Pompeia').approved, true);
});

for (const [label, input] of [
  ['an input that is not JSON', 'not json'],
  ['an input that is not an object', []],
  ['a key nothing reads', { custoEstimado: ESTIMATE, saldo: 100 }],
  ['an estimate missing a part', { custoEstimado: { voz: 1, imagens: 4, clipes: 0 } }],
  ['an estimate with a negative part', { custoEstimado: { ...ESTIMATE, voz: -1 } }],
  ['an estimate with a part that is not a number', { custoEstimado: { ...ESTIMATE, voz: 'muito' } }],
]) {
  test(`${label} is refused as invalid input`, () => {
    const dir = canalComTeto();
    novoVideo(dir, 'Pompeia', { plano: planoAprovado() });

    const out = typeof input === 'string'
      ? run('aprovar-custo', dir, PROJETO, 'Pompeia', input).out
      : aprovar(dir, 'Pompeia', input);

    assert.equal(out.approved, false);
    assert.equal(out.reason, 'invalid-input');
  });
}

test('an estimate below what the Vídeo already spent is refused', () => {
  const dir = canalComTeto();
  videoAprovado(dir, 'Pompeia');
  assert.equal(gastar(dir, 'Pompeia', voz(3)).authorized, true);

  const out = aprovar(dir, 'Pompeia', { custoEstimado: { voz: 1, imagens: 1, clipes: 0, revisao: 0 } });

  assert.equal(out.approved, false);
  assert.equal(out.reason, 'below-spent');
  assert.equal(out.custoGasto, 3);
});

test('the Kit\'s ceiling per month counts what the Projeto\'s other Vídeos spent this month', () => {
  const dir = canalComTeto({ porVideo: 10, porMes: 10 });
  novoVideo(dir, 'Pompeia', { status: 'Narração', plano: planoAprovado() });
  assert.equal(gastar(dir, 'Pompeia', voz(6)).authorized, true);
  novoVideo(dir, 'Herculano', { plano: planoAprovado() });

  const out = aprovar(dir, 'Herculano');

  assert.equal(out.approved, false);
  assert.equal(out.reason, 'over-budget');
  assert.deepEqual(out.orcamento, { porVideo: 10, porMes: 10 });
  assert.equal(out.aprovadosNoMes, 6);
});

test('a cost within the estimate is authorized and recorded in the Vídeo\'s ledger and record', () => {
  const dir = canalComTeto();
  videoAprovado(dir, 'Pompeia');

  const first = gastar(dir, 'Pompeia', imagem('gerados/01_farol.png', 0.0504));
  const second = gastar(dir, 'Pompeia', { ...voz(0.5), descricao: 'Narração, trecho 1' });

  assert.equal(first.authorized, true, JSON.stringify(first));
  assert.equal(first.custoGasto, 0.0504);
  assert.equal(first.custoEstimado, 5.5);
  assert.equal(first.limite, 6.6);
  assert.equal(first.restante, 6.5496);
  assert.equal(second.custoGasto, 0.5504);
  assert.equal(registro(dir, 'Pompeia').custoGasto, 0.5504);
  const { gastos } = ledgerOf(dir, 'Pompeia');
  assert.deepEqual(gastos.map(({ categoria, servico, usd, arquivo, descricao }) => ({ categoria, servico, usd, arquivo, descricao })), [
    { categoria: 'imagem', servico: 'gemini-nano-banana-2.1', usd: 0.0504, arquivo: 'gerados/01_farol.png', descricao: undefined },
    { categoria: 'voz', servico: 'elevenlabs', usd: 0.5, arquivo: undefined, descricao: 'Narração, trecho 1' },
  ]);
  gastos.forEach((entry) => assert.ok(!Number.isNaN(Date.parse(entry.registradoEm))));
  assert.deepEqual(run('estado', dir).out.errors, []);
});

test('spending exactly up to the limit, 20% over the estimate, is still authorized', () => {
  const dir = canalComTeto();
  videoAprovado(dir, 'Pompeia');

  assert.equal(gastar(dir, 'Pompeia', voz(6.6)).authorized, true);
});

test('the cost that would pass the limit stops the work, opens her Gate and changes nothing', () => {
  const dir = canalComTeto();
  videoAprovado(dir, 'Pompeia');
  assert.equal(gastar(dir, 'Pompeia', voz(6)).authorized, true);

  const out = gastar(dir, 'Pompeia', imagem('gerados/02_porto.png', 0.7));

  assert.equal(out.authorized, false);
  assert.equal(out.reason, 'over-limit');
  assert.equal(out.limite, 6.6);
  assert.equal(out.custoGasto, 6);
  const record = registro(dir, 'Pompeia');
  assert.equal(record.custoGasto, 6);
  assert.equal(record.gate, 'aberto');
  assert.ok(!Number.isNaN(Date.parse(record.custoParadoEm)));
  assert.equal(ledgerOf(dir, 'Pompeia').gastos.length, 1);
  assert.deepEqual(run('estado', dir).out.waiting, [{ projeto: PROJETO, video: 'Pompeia', status: 'Construção' }]);
});

test('after a stop nothing is authorized until she approves a new estimate, and then work goes on', () => {
  const dir = canalComTeto();
  videoAprovado(dir, 'Pompeia');
  gastar(dir, 'Pompeia', voz(6));
  gastar(dir, 'Pompeia', imagem('gerados/02_porto.png', 0.7));

  const stopped = gastar(dir, 'Pompeia', imagem('gerados/03_cais.png', 0.01));
  const approved = aprovar(dir, 'Pompeia', { custoEstimado: { voz: 1, imagens: 7, clipes: 0, revisao: 0.5 } });
  const resumed = gastar(dir, 'Pompeia', imagem('gerados/02_porto.png', 0.7));

  assert.equal(stopped.authorized, false);
  assert.equal(stopped.reason, 'awaiting-approval');
  assert.equal(approved.approved, true);
  assert.equal(approved.custoGasto, 6);
  assert.ok(!registro(dir, 'Pompeia').custoParadoEm);
  assert.equal(registro(dir, 'Pompeia').gate, null);
  assert.equal(resumed.authorized, true, JSON.stringify(resumed));
});

test('closing the cost stop leaves open the Gate the credits stop holds', () => {
  const dir = canalComTeto();
  videoAprovado(dir, 'Pompeia');
  const plano = path.join(videoDir(dir, 'Pompeia'), 'plano.json');
  fs.writeFileSync(plano, JSON.stringify({ ...planoAprovado(), creditosEstimados: 10 }));
  assert.equal(run('aprovar-creditos', dir, PROJETO, 'Pompeia', '{"saldo": 100}').out.approved, true);
  const generation = { arquivo: 'gerados/01_clip.mp4', creditos: 50, saldo: 100, modelo: 'kling3_0', prompt: 'A ship. no text' };
  assert.equal(run('gastar-creditos', dir, PROJETO, 'Pompeia', JSON.stringify(generation)).out.reason, 'over-limit');
  gastar(dir, 'Pompeia', voz(7));

  assert.equal(aprovar(dir, 'Pompeia', { custoEstimado: { voz: 9, imagens: 0, clipes: 0, revisao: 0 } }).approved, true);

  assert.equal(registro(dir, 'Pompeia').gate, 'aberto');
});

test('images and clips are not paid before the cost Gate', () => {
  const dir = canalComTeto();
  novoVideo(dir, 'Pompeia', { plano: planoAprovado() });

  const out = gastar(dir, 'Pompeia', imagem('gerados/01_farol.png', 0.05));

  assert.equal(out.authorized, false);
  assert.equal(out.reason, 'no-cost-approval');
  assert.equal(registro(dir, 'Pompeia').custoGasto, 0);
});

test('the narration is paid before the Plano, because the Narração comes first, and counts toward the estimate later', () => {
  const dir = canalComTeto();
  novoVideo(dir, 'Pompeia', { status: 'Narração', nivel: null });

  const out = gastar(dir, 'Pompeia', voz(1.2));
  fs.writeFileSync(path.join(videoDir(dir, 'Pompeia'), 'plano.json'), JSON.stringify(planoAprovado()));
  assert.equal(run('registrar-video', dir, PROJETO, 'Pompeia', '{"nivel": 2, "status": "Construção"}').out.recorded, true);
  assert.equal(aprovar(dir, 'Pompeia').approved, true);
  const withinTheLimit = gastar(dir, 'Pompeia', imagem('gerados/01_farol.png', 5.4));
  const pastTheLimit = gastar(dir, 'Pompeia', imagem('gerados/02_porto.png', 0.01));

  assert.equal(out.authorized, true, JSON.stringify(out));
  assert.equal(out.custoEstimado, null);
  assert.equal(out.limite, null);
  assert.equal(withinTheLimit.authorized, true);
  assert.equal(withinTheLimit.custoGasto, 6.6);
  assert.equal(pastTheLimit.reason, 'over-limit');
});

test('a re-narration while her Narração Gate is open is paid, but an image is not', () => {
  const dir = canalComTeto();
  videoAprovado(dir, 'Pompeia');
  assert.equal(run('registrar-video', dir, PROJETO, 'Pompeia', '{"gate": "aberto"}').out.recorded, true);

  assert.equal(gastar(dir, 'Pompeia', voz(0.3)).authorized, true);
  const image = gastar(dir, 'Pompeia', imagem('gerados/01_farol.png', 0.05));

  assert.equal(image.authorized, false);
  assert.equal(image.reason, 'awaiting-approval');
});

test('an image in a Vídeo that is not Nível 2 is refused even after the cost Gate', () => {
  const dir = canalComTeto();
  novoVideo(dir, 'Pompeia', { nivel: 1, plano: planoAprovado({ voz: 1, imagens: 0, clipes: 0, revisao: 0.5 }) });
  assert.equal(aprovar(dir, 'Pompeia').approved, true);

  const out = gastar(dir, 'Pompeia', imagem('gerados/01_farol.png', 0.05));

  assert.equal(out.authorized, false);
  assert.equal(out.reason, 'not-nivel-2');
});

test('a file that was already paid for is refused', () => {
  const dir = canalComTeto();
  videoAprovado(dir, 'Pompeia');
  gastar(dir, 'Pompeia', imagem('gerados/01_farol.png', 0.05));

  const out = gastar(dir, 'Pompeia', imagem('gerados/01_farol.png', 0.05));

  assert.equal(out.authorized, false);
  assert.equal(out.reason, 'duplicate-file');
  assert.equal(registro(dir, 'Pompeia').custoGasto, 0.05);
});

test('the Kit\'s ceiling per Vídeo stops a cost that is still within the estimate\'s limit', () => {
  const dir = canalComTeto({ porVideo: 5, porMes: 40 });
  videoAprovado(dir, 'Pompeia', { estimado: { voz: 1, imagens: 3.5, clipes: 0, revisao: 0.5 } });

  const out = gastar(dir, 'Pompeia', voz(5.2));

  assert.equal(out.authorized, false);
  assert.equal(out.reason, 'over-video-ceiling');
  assert.deepEqual(out.orcamento, { porVideo: 5, porMes: 40 });
  assert.equal(registro(dir, 'Pompeia').gate, null);
  assert.equal(gastar(dir, 'Pompeia', voz(5)).authorized, true);
});

test('the Kit\'s ceiling per month stops the cost that would pass what the Projeto still has left this month', () => {
  const dir = canalComTeto({ porVideo: 10, porMes: 10 });
  novoVideo(dir, 'Pompeia', { status: 'Narração', plano: planoAprovado() });
  assert.equal(gastar(dir, 'Pompeia', voz(7)).authorized, true);
  videoAprovado(dir, 'Herculano', { estimado: { voz: 1, imagens: 1.5, clipes: 0, revisao: 0.5 } });

  const over = gastar(dir, 'Herculano', voz(3.5));
  const within = gastar(dir, 'Herculano', voz(3));

  assert.equal(over.authorized, false);
  assert.equal(over.reason, 'over-monthly-ceiling');
  assert.equal(over.gastoNoMes, 7);
  assert.equal(within.authorized, true);
  assert.equal(within.gastoNoMes, 10);
  assert.equal(registro(dir, 'Herculano').custoGasto, 3);
});

test('what was spent in an earlier month does not count against this month\'s ceiling', () => {
  const dir = canalComTeto({ porVideo: 10, porMes: 10 });
  novoVideo(dir, 'Pompeia', { status: 'Narração', plano: planoAprovado() });
  assert.equal(gastar(dir, 'Pompeia', voz(7), NOW_IN_NOVEMBER).authorized, true);
  videoAprovado(dir, 'Herculano', { estimado: { voz: 1, imagens: 1.5, clipes: 0, revisao: 0.5 } });

  const out = gastar(dir, 'Herculano', voz(3.5), NOW_IN_DECEMBER);

  assert.equal(out.authorized, true, JSON.stringify(out));
  assert.equal(out.gastoNoMes, 3.5);
});

for (const [label, input] of [
  ['a category that is not one of the four', { ...voz(1), categoria: 'musica' }],
  ['a missing service', { categoria: 'voz', usd: 1 }],
  ['a negative cost', voz(-1)],
  ['a cost that is not a number', voz('um')],
  ['an image with no file', { categoria: 'imagem', servico: 'gemini', usd: 0.05 }],
  ['an image outside the gerados folder', imagem('fora/01.png', 0.05)],
  ['a file that goes up a folder', { ...voz(1), arquivo: '../fora.wav' }],
  ['a key nothing reads', { ...voz(1), saldo: 10 }],
]) {
  test(`${label} is refused as invalid input and nothing is recorded`, () => {
    const dir = canalComTeto();
    videoAprovado(dir, 'Pompeia');

    const out = gastar(dir, 'Pompeia', input);

    assert.equal(out.authorized, false);
    assert.equal(out.reason, 'invalid-input');
    assert.equal(registro(dir, 'Pompeia').custoGasto, 0);
  });
}

test('a ledger that is not readable is never overwritten', () => {
  const dir = canalComTeto();
  videoAprovado(dir, 'Pompeia');
  fs.writeFileSync(path.join(videoDir(dir, 'Pompeia'), 'custo.json'), '{broken');

  const out = gastar(dir, 'Pompeia', voz(1));

  assert.equal(out.authorized, false);
  assert.equal(out.reason, 'invalid-ledger');
  assert.equal(fs.readFileSync(path.join(videoDir(dir, 'Pompeia'), 'custo.json'), 'utf8'), '{broken');
});

test('the report gives each Vídeo\'s actual cost by category and the month against the Kit\'s ceiling', () => {
  const dir = canalComTeto({ porVideo: 10, porMes: 30 });
  videoAprovado(dir, 'Pompeia');
  gastar(dir, 'Pompeia', voz(1.2));
  gastar(dir, 'Pompeia', imagem('gerados/01_farol.png', 0.0504));
  gastar(dir, 'Pompeia', imagem('gerados/02_porto.png', 0.0504));
  novoVideo(dir, 'Herculano', { status: 'Narração', nivel: null });
  gastar(dir, 'Herculano', voz(2));

  const report = custo(dir);

  assert.equal(report.projeto, PROJETO);
  assert.match(report.mes, /^\d{4}-\d{2}$/);
  assert.deepEqual(report.orcamento, { porVideo: 10, porMes: 30 });
  assert.equal(report.gastoNoMes, 3.3008);
  assert.equal(report.restanteNoMes, 26.6992);
  const pompeia = report.videos.find((video) => video.video === 'Pompeia');
  assert.equal(pompeia.custoEstimado, 5.5);
  assert.equal(pompeia.custoGasto, 1.3008);
  assert.deepEqual(pompeia.porCategoria, { voz: 1.2, imagem: 0.1008, clipe: 0, revisao: 0 });
  const herculano = report.videos.find((video) => video.video === 'Herculano');
  assert.equal(herculano.custoEstimado, null);
  assert.deepEqual(herculano.porCategoria, { voz: 2, imagem: 0, clipe: 0, revisao: 0 });
});

test('the report of a Projeto without ceilings says so and a Projeto that does not exist is refused', () => {
  const dir = canalComTeto();

  assert.deepEqual(custo(dir).orcamento, { porVideo: null, porMes: null });
  assert.equal(custo(dir).restanteNoMes, null);
  assert.deepEqual(runWithEnv({}, 'custo', dir, 'Outro').out, { reason: 'unknown-projeto' });
});

test('the price table says the day it was checked and gives no warning while it is recent', () => {
  const dir = canalComTeto();

  const { precos } = custo(dir, { ESTUDIO_NOW: monthsAfterPriceDate(2) });

  assert.equal(precos.data, PRICE_DATE);
  assert.equal(precos.desatualizada, false);
  assert.equal(precos.aviso, null);
});

test('a price table over three months old warns that every estimate is approximate', () => {
  const dir = canalComTeto();
  novoVideo(dir, 'Pompeia', { plano: planoAprovado() });

  const stale = { ESTUDIO_NOW: monthsAfterPriceDate(4) };
  const report = custo(dir, stale);
  const approval = aprovar(dir, 'Pompeia', undefined, stale);

  assert.equal(report.precos.desatualizada, true);
  assert.ok(report.precos.aviso.includes(PRICE_DATE));
  assert.match(report.precos.aviso, /approximate/);
  assert.equal(approval.approved, true);
  assert.deepEqual(approval.precos, report.precos);
});

test('estado reports the price table\'s date and whether it is stale', () => {
  const dir = canalComTeto();

  const fresh = runWithEnv({ ESTUDIO_NOW: monthsAfterPriceDate(2) }, 'estado', dir).out.tabelaDePrecos;
  const stale = runWithEnv({ ESTUDIO_NOW: monthsAfterPriceDate(6) }, 'estado', dir).out.tabelaDePrecos;

  assert.deepEqual(fresh, { data: PRICE_DATE, desatualizada: false, aviso: null });
  assert.equal(stale.desatualizada, true);
});

test('estado holds the cost fields of a Vídeo to numbers and dates', () => {
  const dir = canalComTeto();
  novoVideo(dir, 'Pompeia');
  const doc = path.join(videoDir(dir, 'Pompeia'), 'video.md');
  fs.writeFileSync(doc, fs.readFileSync(doc, 'utf8').replace('custoGasto: 0', 'custoGasto: muito').replace('custoEstimado:', 'custoEstimado: -3'));

  const messages = run('estado', dir).out.errors.map((error) => error.message);

  assert.ok(messages.some((message) => message.includes('custoGasto')), messages.join('; '));
  assert.ok(messages.some((message) => message.includes('custoEstimado')), messages.join('; '));
});

const anular = (dir, video, input, env = {}) => runWithEnv(env, 'anular-custo', dir, PROJETO, video, JSON.stringify(input)).out;

test('an image cleared whose generation was refused is voided: the spending goes back, the entry stays with why, and the same file can be cleared again', () => {
  const dir = canalComTeto();
  videoAprovado(dir, 'Pompeia');
  assert.equal(gastar(dir, 'Pompeia', imagem('gerados/01_farol.jpg', 0.0504)).authorized, true);
  assert.equal(gastar(dir, 'Pompeia', imagem('gerados/02_porto.jpg', 0.0504)).authorized, true);

  const out = anular(dir, 'Pompeia', { arquivo: 'gerados/02_porto.jpg', motivo: 'daily-limit' });

  assert.equal(out.voided, true, JSON.stringify(out));
  assert.equal(out.usd, 0.0504);
  assert.equal(out.custoGasto, 0.0504);
  assert.equal(registro(dir, 'Pompeia').custoGasto, 0.0504);
  const voided = ledgerOf(dir, 'Pompeia').gastos.find(({ arquivo }) => arquivo === 'gerados/02_porto.jpg');
  assert.equal(voided.motivoDaAnulacao, 'daily-limit');
  assert.ok(!Number.isNaN(Date.parse(voided.anuladoEm)));
  assert.equal(custo(dir).videos.find(({ video }) => video === 'Pompeia').porCategoria.imagem, 0.0504);

  const again = gastar(dir, 'Pompeia', imagem('gerados/02_porto.jpg', 0.0504));
  assert.equal(again.authorized, true, JSON.stringify(again));
  assert.equal(again.custoGasto, 0.1008);
});

test('a file that was made cannot be voided: it was charged', () => {
  const dir = canalComTeto();
  videoAprovado(dir, 'Pompeia');
  gastar(dir, 'Pompeia', imagem('gerados/01_farol.jpg', 0.0504));
  fs.mkdirSync(path.join(videoDir(dir, 'Pompeia'), 'gerados'), { recursive: true });
  fs.writeFileSync(path.join(videoDir(dir, 'Pompeia'), 'gerados', '01_farol.jpg'), 'jpeg');

  const out = anular(dir, 'Pompeia', { arquivo: 'gerados/01_farol.jpg', motivo: 'limited' });

  assert.equal(out.voided, false);
  assert.equal(out.reason, 'file-exists');
  assert.equal(registro(dir, 'Pompeia').custoGasto, 0.0504);
});

test('a file never cleared, or already voided, is not-cleared and changes nothing', () => {
  const dir = canalComTeto();
  videoAprovado(dir, 'Pompeia');
  gastar(dir, 'Pompeia', imagem('gerados/01_farol.jpg', 0.0504));
  assert.equal(anular(dir, 'Pompeia', { arquivo: 'gerados/01_farol.jpg', motivo: 'limited' }).voided, true);

  assert.equal(anular(dir, 'Pompeia', { arquivo: 'gerados/01_farol.jpg', motivo: 'limited' }).reason, 'not-cleared');
  assert.equal(anular(dir, 'Pompeia', { arquivo: 'gerados/09_nada.jpg', motivo: 'limited' }).reason, 'not-cleared');
  assert.equal(registro(dir, 'Pompeia').custoGasto, 0);
});

test('a second opinion cleared on a render is voided when the review is refused, though the render exists', () => {
  const dir = canalComTeto();
  videoAprovado(dir, 'Pompeia');
  fs.mkdirSync(path.join(videoDir(dir, 'Pompeia'), 'revisao', 'v01'), { recursive: true });
  fs.writeFileSync(path.join(videoDir(dir, 'Pompeia'), 'revisao', 'v01', 'final.mp4'), 'mp4');
  assert.equal(gastar(dir, 'Pompeia', {
    categoria: 'revisao', servico: 'gemini-3.8-flash', usd: 0.08, arquivo: 'revisao/v01/final.mp4', descricao: 'second opinion on revisao/v01/final.mp4',
  }).authorized, true);

  const out = anular(dir, 'Pompeia', { arquivo: 'revisao/v01/final.mp4', motivo: 'no-balance' });

  assert.equal(out.voided, true, JSON.stringify(out));
  assert.equal(registro(dir, 'Pompeia').custoGasto, 0);
});

test('a voided amount no longer counts against the Kit\'s monthly ceiling', () => {
  const dir = canalComTeto({ porMes: 0.06 });
  videoAprovado(dir, 'Pompeia', {
    estimado: {
      voz: 0, imagens: 0.05, clipes: 0, revisao: 0,
    },
  });
  assert.equal(gastar(dir, 'Pompeia', imagem('gerados/01_farol.jpg', 0.0504)).authorized, true);
  assert.equal(gastar(dir, 'Pompeia', imagem('gerados/02_porto.jpg', 0.0504)).reason, 'over-monthly-ceiling');

  anular(dir, 'Pompeia', { arquivo: 'gerados/01_farol.jpg', motivo: 'daily-limit' });

  assert.equal(gastar(dir, 'Pompeia', imagem('gerados/02_porto.jpg', 0.0504)).authorized, true);
});

test('anular-custo needs the file and the reason', () => {
  const dir = canalComTeto();
  videoAprovado(dir, 'Pompeia');

  assert.equal(anular(dir, 'Pompeia', { arquivo: 'gerados/01_farol.jpg' }).reason, 'invalid-input');
  assert.equal(anular(dir, 'Pompeia', { arquivo: '', motivo: 'limited' }).reason, 'invalid-input');
  assert.equal(anular(dir, 'Pompeia', { arquivo: 'gerados/01_farol.jpg', motivo: 'limited', usd: 1 }).reason, 'invalid-input');
});
