import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { CRITICO_DO_ESPECTADOR_PROXIMIDADE_SEGUNDOS, VIDEOS_MEDIDOS_PARA_PESAR, VIDEOS_MEDIDOS_PARA_PROPOR_AO_KIT } from '../plugin/estudio/scripts/lib/limites.mjs';
import {
  canalAprovado, cleanup, cli, projetoDir, run, runWithEnv,
} from './support/narrado.mjs';
import {
  gravadoComVideo, historyOf, json, URL_DO_VIDEO,
} from './support/publicado.mjs';
import { CODIGOS_DO_ESPECTADOR } from './support/espectador.mjs';
import { ALL_LAYOUTS } from './support/miniatura.mjs';
import { NO_EVIDENCE, NO_ORIGEM } from './support/tema.mjs';

after(cleanup);

const NARRADO = 'Minutos Finais';
const GRAVADO = 'Minha Empresa';

const statusOf = (dir, projeto, video) => run('estado', dir).out.projetos.find((p) => p.id === projeto).videos.find((v) => v.id === video).status;
const record = (dir, projeto, video, fields) => assert.equal(run('registrar-video', dir, projeto, video, json(fields)).out.recorded, true);

function narradoComVideo(video, status) {
  const dir = canalAprovado(NARRADO);
  assert.equal(run('novo-video', dir, NARRADO, video).out.created, true);
  record(dir, NARRADO, video, { status });
  return dir;
}

test('publicar moves a delivered Narrado Vídeo to Publicado, holding its URL and the date she gave', () => {
  const dir = narradoComVideo('Pompeia', 'Entregue');
  const { code, out } = run('publicar', dir, NARRADO, 'Pompeia', json({ url: URL_DO_VIDEO, publicadoEm: '2026-12-01T15:30:00.000Z' }));
  assert.equal(code, 0);
  assert.deepEqual(out, {
    published: true, projeto: NARRADO, video: 'Pompeia', status: 'Publicado', url: URL_DO_VIDEO, publicadoEm: '2026-12-01T15:30:00.000Z',
  });
  assert.equal(statusOf(dir, NARRADO, 'Pompeia'), 'Publicado');
  assert.deepEqual(run('estado', dir).out.errors, []);
});

test('publicar dates the publication now when she gives no date', () => {
  const dir = narradoComVideo('Pompeia', 'Entregue');
  const before = Date.now();
  const { out } = run('publicar', dir, NARRADO, 'Pompeia', json({ url: URL_DO_VIDEO }));
  const after = Date.now();
  assert.equal(out.published, true);
  assert.ok(Date.parse(out.publicadoEm) >= before && Date.parse(out.publicadoEm) <= after, out.publicadoEm);
});

test('a delivered Gravado Vídeo can be Publicado too, with the link of any platform', () => {
  const dir = gravadoComVideo('Dica rápida', 'Entregue');
  const url = 'https://www.instagram.com/reel/C0ffee12345/';
  const { out } = run('publicar', dir, GRAVADO, 'Dica rápida', json({ url, publicadoEm: '2026-12-02' }));
  assert.deepEqual(out, { published: true, projeto: GRAVADO, video: 'Dica rápida', status: 'Publicado', url, publicadoEm: '2026-12-02' });
  assert.equal(statusOf(dir, GRAVADO, 'Dica rápida'), 'Publicado');
  assert.deepEqual(run('estado', dir).out.errors, []);
});

const MALFORMED_URLS = [
  ['an empty text', ''],
  ['plain words', 'o link do vídeo'],
  ['an address without its scheme', 'youtube.com/watch?v=dQw4w9WgXcQ'],
  ['a scheme that is not http or https', 'ftp://www.youtube.com/watch?v=dQw4w9WgXcQ'],
  ['a host without a dot', 'https://youtube/watch?v=dQw4w9WgXcQ'],
  ['a site address with no video in it', 'https://www.youtube.com/'],
  ['a link with a space in it', 'https://www.youtube.com/watch?v=dQw4w9WgXcQ e mais'],
  ['a number', 42],
  ['nothing', null],
];

for (const [name, url] of MALFORMED_URLS) {
  test(`publicar refuses ${name} as the URL and leaves the Vídeo Entregue`, () => {
    const dir = narradoComVideo('Pompeia', 'Entregue');
    const { code, out } = run('publicar', dir, NARRADO, 'Pompeia', json({ url }));
    assert.equal(code, 0);
    assert.equal(out.published, false);
    assert.equal(out.reason, 'invalid-url');
    assert.equal(statusOf(dir, NARRADO, 'Pompeia'), 'Entregue');
  });
}

test('publicar refuses a call that gives no URL', () => {
  const dir = narradoComVideo('Pompeia', 'Entregue');
  assert.equal(run('publicar', dir, NARRADO, 'Pompeia', json({ publicadoEm: '2026-12-01' })).out.reason, 'invalid-url');
  assert.equal(statusOf(dir, NARRADO, 'Pompeia'), 'Entregue');
});

test('publicar refuses an input that is not a record of url and publicadoEm, changing nothing', () => {
  const dir = narradoComVideo('Pompeia', 'Entregue');
  for (const input of ['not json', '[]', json({ url: URL_DO_VIDEO, status: 'Arquivado' }), json({ url: URL_DO_VIDEO, publicadoEm: 'ontem à noite' })]) {
    const { out } = run('publicar', dir, NARRADO, 'Pompeia', input);
    assert.equal(out.published, false);
    assert.equal(out.reason, 'invalid-input');
    assert.equal(typeof out.message, 'string');
  }
  assert.equal(statusOf(dir, NARRADO, 'Pompeia'), 'Entregue');
});

test('publicar refuses a Vídeo that is not delivered yet, naming its Status', () => {
  const dir = narradoComVideo('Pompeia', 'Aprovado');
  assert.deepEqual(run('publicar', dir, NARRADO, 'Pompeia', json({ url: URL_DO_VIDEO })).out, {
    published: false, reason: 'not-delivered', projeto: NARRADO, video: 'Pompeia', status: 'Aprovado',
  });
  assert.equal(statusOf(dir, NARRADO, 'Pompeia'), 'Aprovado');
});

test('publicar names an unknown Projeto and an unknown Vídeo', () => {
  const dir = narradoComVideo('Pompeia', 'Entregue');
  assert.deepEqual(run('publicar', dir, 'Outro canal', 'Pompeia', json({ url: URL_DO_VIDEO })).out, { published: false, reason: 'unknown-projeto' });
  assert.deepEqual(run('publicar', dir, NARRADO, 'Vesúvio', json({ url: URL_DO_VIDEO })).out, { published: false, reason: 'unknown-video', projeto: NARRADO });
});

test('publicar on a Publicado Vídeo corrects its URL and date', () => {
  const dir = narradoComVideo('Pompeia', 'Entregue');
  run('publicar', dir, NARRADO, 'Pompeia', json({ url: 'https://www.youtube.com/watch?v=errado000000', publicadoEm: '2026-12-01' }));
  const { out } = run('publicar', dir, NARRADO, 'Pompeia', json({ url: URL_DO_VIDEO, publicadoEm: '2026-12-03' }));
  assert.deepEqual(out, { published: true, projeto: NARRADO, video: 'Pompeia', status: 'Publicado', url: URL_DO_VIDEO, publicadoEm: '2026-12-03' });
});

test('publicar keeps the date of the publication when she corrects only the link, unless that date is still to come', () => {
  const dir = narradoComVideo('Pompeia', 'Entregue');
  const publicar = (input) => run('publicar', dir, NARRADO, 'Pompeia', json(input)).out;
  publicar({ url: 'https://www.youtube.com/watch?v=errado000000', publicadoEm: '2026-12-01' });
  assert.equal(publicar({ url: URL_DO_VIDEO }).publicadoEm, '2026-12-01');
  publicar({ url: URL_DO_VIDEO, publicadoEm: '2126-12-01' });
  assert.ok(Date.parse(publicar({ url: URL_DO_VIDEO }).publicadoEm) <= Date.now());

  // Delivered again after changes, it goes out again: a new publication, not a correction.
  publicar({ url: URL_DO_VIDEO, publicadoEm: '2026-12-01' });
  record(dir, NARRADO, 'Pompeia', { status: 'Entregue' });
  assert.notEqual(publicar({ url: URL_DO_VIDEO }).publicadoEm, '2026-12-01');
});

test('publicar on an Arquivado Vídeo records where it went up and keeps it Arquivado', () => {
  const dir = narradoComVideo('Pompeia', 'Arquivado');
  const { out } = run('publicar', dir, NARRADO, 'Pompeia', json({ url: URL_DO_VIDEO, publicadoEm: '2026-12-04' }));
  assert.deepEqual(out, { published: true, projeto: NARRADO, video: 'Pompeia', status: 'Arquivado', url: URL_DO_VIDEO, publicadoEm: '2026-12-04' });
  assert.equal(statusOf(dir, NARRADO, 'Pompeia'), 'Arquivado');
  assert.deepEqual(run('estado', dir).out.errors, []);
});

test('registrar-video never moves a Vídeo to Publicado: only publicar does, with its URL', () => {
  const dir = narradoComVideo('Pompeia', 'Entregue');
  const { out } = run('registrar-video', dir, NARRADO, 'Pompeia', json({ status: 'Publicado' }));
  assert.equal(out.recorded, false);
  assert.equal(out.reason, 'invalid-record');
  assert.match(out.message, /publicar/);
  assert.equal(statusOf(dir, NARRADO, 'Pompeia'), 'Entregue');
});

test('estado reports a Publicado Vídeo document that holds no URL or date', () => {
  const dir = narradoComVideo('Pompeia', 'Entregue');
  fs.writeFileSync(path.join(projetoDir(dir, NARRADO), 'videos', 'Pompeia', 'video.md'), '---\nstatus: Publicado\nrodada: 0\nnivel: 1\n---\n# Pompeia\n');
  const { errors } = run('estado', dir).out;
  assert.equal(errors.length, 1);
  assert.equal(errors[0].file, 'projetos/Minutos Finais/videos/Pompeia/video.md');
  assert.match(errors[0].message, /Publicado.*url.*publicadoEm/);
});

test('a Publicado Vídeo is finished and its Kit learnings still wait for her, then arquivar closes it keeping the URL', () => {
  const dir = narradoComVideo('Pompeia', 'Entregue');
  run('publicar', dir, NARRADO, 'Pompeia', json({ url: URL_DO_VIDEO, publicadoEm: '2026-12-01' }));
  assert.equal(statusOf(dir, NARRADO, 'Pompeia'), 'Publicado');
  const state = run('estado', dir).out;
  assert.deepEqual(state.aprendizadosPendentes, [{ projeto: NARRADO, video: 'Pompeia' }]);
  assert.deepEqual(state.waiting, []);
  assert.deepEqual(state.nextStep, { action: 'novo-video' });

  const { out } = run('arquivar', dir, NARRADO, 'Pompeia', json({ aprendizados: [] }));
  assert.equal(out.archived, true);
  assert.equal(out.status, 'Arquivado');
  assert.equal(statusOf(dir, NARRADO, 'Pompeia'), 'Arquivado');
  assert.deepEqual(run('estado', dir).out.errors, []);
});

test('the three new commands take their arguments in the documented order', () => {
  const dir = narradoComVideo('Pompeia', 'Entregue');
  for (const command of ['publicar', 'registrar-desempenho']) {
    const r = spawnSync(process.execPath, [cli, command, dir, NARRADO, 'Pompeia'], { encoding: 'utf8' });
    assert.equal(r.status, 2);
    assert.match(JSON.parse(r.stdout).error, new RegExp(`${command} "<folder>" "<projeto>" "<vídeo>" '<json>'`));
  }
  const r = spawnSync(process.execPath, [cli, 'historico', dir], { encoding: 'utf8' });
  assert.equal(r.status, 2);
  assert.match(JSON.parse(r.stdout).error, /historico "<folder>" "<projeto>"/);
});

function narradoPublicado(video = 'Pompeia', publicadoEm = '2026-12-01') {
  const dir = narradoComVideo(video, 'Entregue');
  assert.equal(run('publicar', dir, NARRADO, video, json({ url: URL_DO_VIDEO, publicadoEm })).out.published, true);
  return dir;
}

const NO_PERFORMANCE = { visualizacoes7dias: null, visualizacoes28dias: null, retencao: null, ctr: null };
const NO_PERFORMANCE_ORIGIN = NO_PERFORMANCE;
const PASTED_AT = '2026-12-05T10:00:00.000Z';
const pastedAt = (...keys) => ({ ...NO_PERFORMANCE_ORIGIN, ...Object.fromEntries(keys.map((key) => [key, { fonte: 'colada', em: PASTED_AT }])) });
const pastedBeforeOrigins = Object.fromEntries(Object.keys(NO_PERFORMANCE).map((key) => [key, { fonte: 'colada', em: null }]));
const ALL_MISSING = ['outlier', 'volume', 'concorrencia'];
const NO_TRACOS = {
  abertura: null, arco: null, formulaDoTitulo: null, layouts: null, mix: null,
};
const NOT_MEASURED = {
  comparavel: false, motivo: 'not-measured', medida: null, formato: 'longo',
};
const ONE_MEASURED = {
  minimoParaPesar: VIDEOS_MEDIDOS_PARA_PESAR,
  minimoParaPropor: VIDEOS_MEDIDOS_PARA_PROPOR_AO_KIT,
  longo: { medidos: 1, podemPesar: false },
  curto: { medidos: 0, podemPesar: false },
};
const NONE_MEASURED = { ...ONE_MEASURED, longo: { medidos: 0, podemPesar: false } };
const NO_NOTES_COUNTED = {
  videos: 0,
  podemJulgar: false,
  proximas: 0,
  semQueda: 0,
  naoNomeadas: 0,
  porCodigo: CODIGOS_DO_ESPECTADOR.map((codigo) => ({ codigo, proximas: 0, semQueda: 0 })),
};
const nothingCompared = (deFora = []) => ({
  minimoParaJulgar: VIDEOS_MEDIDOS_PARA_PESAR,
  proximidadeSegundos: CRITICO_DO_ESPECTADOR_PROXIMIDADE_SEGUNDOS,
  assistiu: NO_NOTES_COUNTED,
  semAssistir: NO_NOTES_COUNTED,
  comparados: [],
  deFora,
  calculadoPeloEstudio: ['proximas', 'semQueda', 'naoNomeadas'],
});
const NO_LAYOUT_TESTED = {
  minimoParaPesar: VIDEOS_MEDIDOS_PARA_PESAR,
  porLayout: ALL_LAYOUTS.map((layout) => ({
    layout, testes: 0, vitorias: 0, semVencedor: 0, podemPesar: false,
  })),
};

test('registrar-desempenho records the views at 7 days, the retention and the CTR she pasted, and leaves the rest empty', () => {
  const dir = narradoPublicado();
  const { code, out } = runWithEnv({ ESTUDIO_NOW: PASTED_AT }, 'registrar-desempenho', dir, NARRADO, 'Pompeia', json({ visualizacoes7dias: 12400, retencao: 41.5, ctr: 5.2 }));
  assert.equal(code, 0);
  assert.deepEqual(out, {
    recorded: true,
    projeto: NARRADO,
    video: 'Pompeia',
    status: 'Publicado',
    url: URL_DO_VIDEO,
    desempenho: { visualizacoes7dias: 12400, visualizacoes28dias: null, retencao: 41.5, ctr: 5.2 },
    desempenhoOrigem: pastedAt('visualizacoes7dias', 'retencao', 'ctr'),
    lembretesDispensados: [],
  });
  assert.deepEqual(run('estado', dir).out.errors, []);
});

test('registrar-desempenho updates what she pastes again and keeps what she does not mention', () => {
  const dir = narradoPublicado();
  run('registrar-desempenho', dir, NARRADO, 'Pompeia', json({ visualizacoes7dias: 12400, retencao: 41.5, ctr: 5.2 }));
  const { out } = run('registrar-desempenho', dir, NARRADO, 'Pompeia', json({ visualizacoes28dias: 58000, retencao: 44 }));
  assert.deepEqual(out.desempenho, { visualizacoes7dias: 12400, visualizacoes28dias: 58000, retencao: 44, ctr: 5.2 });
});

test('registrar-desempenho clears a number she gives as null, and accepts a zero', () => {
  const dir = narradoPublicado();
  run('registrar-desempenho', dir, NARRADO, 'Pompeia', json({ visualizacoes7dias: 12400, ctr: 5.2 }));
  const { out } = run('registrar-desempenho', dir, NARRADO, 'Pompeia', json({ visualizacoes7dias: null, ctr: 0 }));
  assert.deepEqual(out.desempenho, { ...NO_PERFORMANCE, ctr: 0 });
});

const BAD_PERFORMANCE = [
  ['a negative number of views', { visualizacoes7dias: -1 }],
  ['a fraction of a view', { visualizacoes28dias: 10.5 }],
  ['views as text', { visualizacoes7dias: '12 mil' }],
  ['a retention above 100', { retencao: 101 }],
  ['a negative CTR', { ctr: -0.1 }],
  ['a CTR as text', { ctr: '5%' }],
  ['a metric the studio does not keep', { curtidas: 300 }],
  ['no number at all', {}],
];

for (const [name, input] of BAD_PERFORMANCE) {
  test(`registrar-desempenho refuses ${name} and records nothing`, () => {
    const dir = narradoPublicado();
    run('registrar-desempenho', dir, NARRADO, 'Pompeia', json({ visualizacoes7dias: 100 }));
    const { out } = run('registrar-desempenho', dir, NARRADO, 'Pompeia', json(input));
    assert.equal(out.recorded, false);
    assert.equal(out.reason, 'invalid-input');
    assert.equal(typeof out.message, 'string');
    assert.deepEqual(run('historico', dir, NARRADO).out.videos[0].desempenho, { ...NO_PERFORMANCE, visualizacoes7dias: 100 });
  });
}

test('registrar-desempenho records nothing of a call that has one good number and one bad', () => {
  const dir = narradoPublicado();
  const { out } = run('registrar-desempenho', dir, NARRADO, 'Pompeia', json({ visualizacoes7dias: 500, ctr: 140 }));
  assert.equal(out.recorded, false);
  assert.deepEqual(run('historico', dir, NARRADO).out.videos[0].desempenho, NO_PERFORMANCE);
});

test('registrar-desempenho refuses a text that is not a JSON object', () => {
  const dir = narradoPublicado();
  for (const input of ['not json', '[]', '12400']) {
    assert.equal(run('registrar-desempenho', dir, NARRADO, 'Pompeia', input).out.reason, 'invalid-input');
  }
});

test('registrar-desempenho refuses a Vídeo that was never published, naming its Status', () => {
  const dir = narradoComVideo('Pompeia', 'Entregue');
  assert.deepEqual(run('registrar-desempenho', dir, NARRADO, 'Pompeia', json({ ctr: 5 })).out, {
    recorded: false, reason: 'not-published', projeto: NARRADO, video: 'Pompeia', status: 'Entregue',
  });
});

test('registrar-desempenho names an unknown Projeto and an unknown Vídeo', () => {
  const dir = narradoPublicado();
  assert.deepEqual(run('registrar-desempenho', dir, 'Outro canal', 'Pompeia', json({ ctr: 5 })).out, { recorded: false, reason: 'unknown-projeto' });
  assert.deepEqual(run('registrar-desempenho', dir, NARRADO, 'Vesúvio', json({ ctr: 5 })).out, { recorded: false, reason: 'unknown-video', projeto: NARRADO });
});

test('registrar-desempenho still takes the numbers of a Vídeo archived after it was published', () => {
  const dir = narradoPublicado();
  assert.equal(run('arquivar', dir, NARRADO, 'Pompeia', json({ aprendizados: [] })).out.archived, true);
  const { out } = run('registrar-desempenho', dir, NARRADO, 'Pompeia', json({ visualizacoes28dias: 90000 }));
  assert.equal(out.recorded, true);
  assert.equal(out.status, 'Arquivado');
  assert.equal(out.desempenho.visualizacoes28dias, 90000);
});

test('a Gravado Vídeo takes its performance too', () => {
  const dir = gravadoComVideo('Dica rápida', 'Entregue');
  run('publicar', dir, GRAVADO, 'Dica rápida', json({ url: 'https://www.tiktok.com/@minhaempresa/video/7312345678901234567' }));
  const { out } = run('registrar-desempenho', dir, GRAVADO, 'Dica rápida', json({ visualizacoes7dias: 800 }));
  assert.equal(out.recorded, true);
  assert.equal(out.desempenho.visualizacoes7dias, 800);
});

test('estado reports a performance number a hand edit left out of range', () => {
  const dir = narradoPublicado();
  const doc = path.join(projetoDir(dir, NARRADO), 'videos', 'Pompeia', 'video.md');
  fs.writeFileSync(doc, fs.readFileSync(doc, 'utf8').replace('\n---\n#', '\nctr: 250\n---\n#'));
  const { errors } = run('estado', dir).out;
  assert.equal(errors.length, 1);
  assert.match(errors[0].message, /ctr 250 must be a percentage/);
});

const videoFolder = (dir, projeto, video) => path.join(projetoDir(dir, projeto), 'videos', video);

test('registrar-video records the topic, focus, sources, title and thumbnail of a Vídeo, and historico reads them back', () => {
  const dir = narradoComVideo('Pompeia', 'Pesquisa');
  const entrega = path.join(videoFolder(dir, NARRADO, 'Pompeia'), 'entrega');
  fs.mkdirSync(entrega);
  fs.writeFileSync(path.join(entrega, 'miniatura-b.png'), 'imagem');
  const fontes = ['https://pt.wikipedia.org/wiki/Pompeia', 'Plínio, o Jovem, Cartas VI.16 e VI.20'];
  const { out } = run('registrar-video', dir, NARRADO, 'Pompeia', json({
    tema: 'A erupção do Vesúvio em Pompeia', foco: 'As últimas 24 horas dos moradores', fontes, titulo: 'O dia em que Pompeia parou: "tudo era cinza"', miniatura: 'entrega/miniatura-b.png',
  }));
  assert.equal(out.recorded, true);
  assert.equal(out.status, 'Pesquisa');

  const [entry] = historyOf(dir).videos;
  assert.equal(entry.tema, 'A erupção do Vesúvio em Pompeia');
  assert.equal(entry.foco, 'As últimas 24 horas dos moradores');
  assert.deepEqual(entry.fontes, fontes);
  assert.equal(entry.titulo, 'O dia em que Pompeia parou: "tudo era cinza"');
  assert.equal(entry.miniatura, 'entrega/miniatura-b.png');
  assert.deepEqual(run('estado', dir).out.errors, []);
});

test('estado reports a niche class a hand edit left unknown, and a Vídeo with no niche reads without an error', () => {
  const dir = narradoComVideo('Pompeia', 'Pesquisa');
  assert.deepEqual(run('estado', dir).out.errors, []);
  const doc = path.join(projetoDir(dir, NARRADO), 'videos', 'Pompeia', 'video.md');
  fs.writeFileSync(doc, fs.readFileSync(doc, 'utf8').replace('\n---\n#', '\nnicho: perto\n---\n#'));
  const { errors } = run('estado', dir).out;
  assert.equal(errors.length, 1);
  assert.match(errors[0].message, /nicho "perto" must be one of dentro, borda, fora/);
});

test('estado reports evidence a hand edit left unreadable, and the history counts it as missing', () => {
  const dir = narradoComVideo('Pompeia', 'Pesquisa');
  record(dir, NARRADO, 'Pompeia', { tema: 'Pompeia', foco: 'O último dia', volume: 12000 });
  const doc = path.join(projetoDir(dir, NARRADO), 'videos', 'Pompeia', 'video.md');
  fs.writeFileSync(doc, fs.readFileSync(doc, 'utf8').replace('volume: 12000', 'volume: alto\nconcorrencia: 180\noutlierInscritos: 1.5'));
  const { errors } = run('estado', dir).out;
  assert.deepEqual(errors.map((e) => e.message.split(' ')[0]).sort(), ['concorrencia', 'outlierInscritos', 'volume']);
  assert.ok(errors.some((e) => /^volume "alto" must be a whole number of monthly searches/.test(e.message)));

  const [entry] = historyOf(dir).videos;
  assert.deepEqual([entry.volume, entry.concorrencia, entry.validacao, entry.faltam], [null, null, 'sem validação', ALL_MISSING]);
});

test('registrar-video changes one of those fields without touching the others, and null clears one', () => {
  const dir = narradoComVideo('Pompeia', 'Pesquisa');
  run('registrar-video', dir, NARRADO, 'Pompeia', json({ tema: 'Pompeia', foco: 'O último dia', fontes: ['https://exemplo.com.br/fonte'] }));
  run('registrar-video', dir, NARRADO, 'Pompeia', json({ foco: 'A fuga que falhou', fontes: null }));
  const [entry] = historyOf(dir).videos;
  assert.equal(entry.tema, 'Pompeia');
  assert.equal(entry.foco, 'A fuga que falhou');
  assert.deepEqual(entry.fontes, []);
});

const BAD_HISTORY = [
  ['an empty topic', { tema: '' }],
  ['a topic on two lines', { tema: 'Pompeia\nHerculano' }],
  ['a focus that is not text', { foco: 7 }],
  ['a niche class that is not dentro, borda or fora', { nicho: 'perto' }],
  ['a niche reason on two lines', { nichoMotivo: 'É do nicho\ne também não' }],
  ['an outlier title on two lines', { outlierTitulo: 'Pompeia\n(parte 1)' }],
  ['an outlier multiplier of zero', { outlierMultiplicador: 0 }],
  ['an outlier channel that is not text', { outlierCanal: 7 }],
  ['outlier subscribers that are not whole', { outlierInscritos: 1.5 }],
  ['a volume that is not a number', { volume: 'alto' }],
  ['a negative volume', { volume: -1 }],
  ['a competition above 100', { concorrencia: 101 }],
  ['sources that are not a list', { fontes: 'https://exemplo.com.br/fonte' }],
  ['a source that is empty', { fontes: ['https://exemplo.com.br/fonte', ''] }],
  ['a title on two lines', { titulo: 'Pompeia\n(parte 1)' }],
  ['a thumbnail that is not a file of the Vídeo', { miniatura: 'entrega/nao-existe.png' }],
  ['a thumbnail outside the Vídeo folder', { miniatura: '../Outro/miniatura.png' }],
  ['an absolute thumbnail path', { miniatura: path.join(path.parse(process.cwd()).root, 'miniatura.png') }],
];

for (const [name, fields] of BAD_HISTORY) {
  test(`registrar-video refuses ${name} and records nothing`, () => {
    const dir = narradoComVideo('Pompeia', 'Pesquisa');
    const { out } = run('registrar-video', dir, NARRADO, 'Pompeia', json({ tema: 'Pompeia', ...fields, status: 'Roteiro' }));
    assert.equal(out.recorded, false);
    assert.equal(out.reason, 'invalid-record');
    assert.equal(statusOf(dir, NARRADO, 'Pompeia'), 'Pesquisa');
    assert.equal(historyOf(dir).videos[0].tema, null);
  });
}

test('historico lists every Vídeo of the Projeto with what the brainstorm needs, oldest started first', () => {
  const dir = canalAprovado(NARRADO);
  const published = ['---', 'status: Publicado', 'rodada: 3', 'nivel: 1', 'tema: A erupção do Vesúvio', 'foco: As últimas 24 horas', 'fontes:', '  - https://pt.wikipedia.org/wiki/Pompeia', '  - Plínio, o Jovem, Cartas VI.16',
    'titulo: O dia em que Pompeia parou', 'miniatura: entrega/miniatura-a.png', 'url: https://www.youtube.com/watch?v=dQw4w9WgXcQ', 'publicadoEm: 2026-12-01', 'visualizacoes7dias: 12400', 'visualizacoes28dias: 58000', 'retencao: 41.5', 'ctr: 5.2',
    'iniciadoEm: 2026-11-20T10:00:00.000Z', '---', '# Zeta', ''].join('\n');
  const inProgress = ['---', 'status: Roteiro', 'tema: Chernobyl', 'foco: A decisão do teste', 'nicho: borda', 'nichoMotivo: Uma tragédia de 1986, no limite do século XX.', 'outlierTitulo: Chernobyl, hora a hora', 'outlierCanal: Canal Cinza', 'outlierMultiplicador: 12', 'volume: 8400', 'iniciadoEm: 2026-11-28T10:00:00.000Z', '---', '# Alfa', ''].join('\n');
  const fresh = ['---', 'status: Ideia', 'iniciadoEm: 2026-11-29T10:00:00.000Z', '---', '# Beta', ''].join('\n');
  for (const [video, text] of [['Zeta', published], ['Alfa', inProgress], ['Beta', fresh]]) {
    fs.mkdirSync(videoFolder(dir, NARRADO, video), { recursive: true });
    fs.writeFileSync(path.join(videoFolder(dir, NARRADO, video), 'video.md'), text);
  }

  const { code, out } = run('historico', dir, NARRADO);
  assert.equal(code, 0);
  assert.deepEqual(out, {
    read: true,
    projeto: NARRADO,
    tipo: 'narrado',
    videos: [
      {
        video: 'Zeta',
        status: 'Publicado',
        videoLongo: null,
        tema: 'A erupção do Vesúvio',
        foco: 'As últimas 24 horas',
        nicho: null,
        nichoMotivo: null,
        aposta: null,
        promessaConfirmadaEm: null,
        promessasAnteriores: [],
        ...NO_EVIDENCE,
        validacao: 'sem validação',
        faltam: ALL_MISSING,
        fontes: ['https://pt.wikipedia.org/wiki/Pompeia', 'Plínio, o Jovem, Cartas VI.16'],
        titulo: 'O dia em que Pompeia parou',
        miniatura: 'entrega/miniatura-a.png',
        publicadoEm: '2026-12-01',
        url: URL_DO_VIDEO,
        desempenho: { visualizacoes7dias: 12400, visualizacoes28dias: 58000, retencao: 41.5, ctr: 5.2 },
        desempenhoOrigem: pastedBeforeOrigins,
        hipotese: null,
        testaTeste: null,
        testes: null,
        curvaDeRetencao: null,
        alcance: null,
        mudancas: [],
        tracos: NO_TRACOS,
        variedade: null,
        comparacao: {
          comparavel: false, motivo: 'no-other-measured-video', medida: '28dias', formato: 'longo',
        },
        path: 'projetos/Minutos Finais/videos/Zeta',
      },
      {
        video: 'Alfa',
        status: 'Roteiro',
        videoLongo: null,
        tema: 'Chernobyl',
        foco: 'A decisão do teste',
        nicho: 'borda',
        nichoMotivo: 'Uma tragédia de 1986, no limite do século XX.',
        aposta: null,
        promessaConfirmadaEm: null,
        promessasAnteriores: [],
        outlier: {
          titulo: 'Chernobyl, hora a hora', canal: 'Canal Cinza', multiplicador: 12, inscritos: null,
        },
        volume: 8400,
        concorrencia: null,
        origem: NO_ORIGEM,
        validacao: 'parcial',
        faltam: ['concorrencia'],
        fontes: [],
        titulo: null,
        miniatura: null,
        publicadoEm: null,
        url: null,
        desempenho: NO_PERFORMANCE,
        desempenhoOrigem: NO_PERFORMANCE_ORIGIN,
        hipotese: null,
        testaTeste: null,
        testes: null,
        curvaDeRetencao: null,
        alcance: null,
        mudancas: [],
        tracos: NO_TRACOS,
        variedade: null,
        comparacao: NOT_MEASURED,
        path: 'projetos/Minutos Finais/videos/Alfa',
      },
      {
        video: 'Beta',
        status: 'Ideia',
        videoLongo: null,
        tema: null,
        foco: null,
        nicho: null,
        nichoMotivo: null,
        aposta: null,
        promessaConfirmadaEm: null,
        promessasAnteriores: [],
        ...NO_EVIDENCE,
        validacao: null,
        faltam: [],
        fontes: [],
        titulo: null,
        miniatura: null,
        publicadoEm: null,
        url: null,
        desempenho: NO_PERFORMANCE,
        desempenhoOrigem: NO_PERFORMANCE_ORIGIN,
        hipotese: null,
        testaTeste: null,
        testes: null,
        curvaDeRetencao: null,
        alcance: null,
        mudancas: [],
        tracos: NO_TRACOS,
        variedade: null,
        comparacao: NOT_MEASURED,
        path: 'projetos/Minutos Finais/videos/Beta',
      },
    ],
    medicao: ONE_MEASURED,
    layouts: NO_LAYOUT_TESTED,
    calibracao: nothingCompared([{ video: 'Zeta', motivo: 'sem-curva' }]),
  });
});

test('historico of a Projeto with no Vídeo is an empty list', () => {
  const dir = canalAprovado(NARRADO);
  assert.deepEqual(historyOf(dir), {
    read: true, projeto: NARRADO, tipo: 'narrado', videos: [], medicao: NONE_MEASURED, layouts: NO_LAYOUT_TESTED, calibracao: nothingCompared(),
  });
});

test('historico reads what publicar and registrar-desempenho recorded, for a Gravado Projeto too', () => {
  const dir = gravadoComVideo('Dica rápida', 'Entregue');
  run('registrar-video', dir, GRAVADO, 'Dica rápida', json({ titulo: 'Três erros de quem começa' }));
  run('publicar', dir, GRAVADO, 'Dica rápida', json({ url: 'https://youtu.be/abcdefghijk', publicadoEm: '2026-12-02' }));
  runWithEnv({ ESTUDIO_NOW: PASTED_AT }, 'registrar-desempenho', dir, GRAVADO, 'Dica rápida', json({ ctr: 4.1 }));

  const history = historyOf(dir, GRAVADO);
  assert.equal(history.tipo, 'gravado');
  assert.deepEqual(history.videos, [{
    video: 'Dica rápida',
    status: 'Publicado',
    videoLongo: null,
    tema: null,
    foco: null,
    nicho: null,
    nichoMotivo: null,
    aposta: null,
    promessaConfirmadaEm: null,
    promessasAnteriores: [],
    ...NO_EVIDENCE,
    validacao: null,
    faltam: [],
    fontes: [],
    titulo: 'Três erros de quem começa',
    miniatura: null,
    publicadoEm: '2026-12-02',
    url: 'https://youtu.be/abcdefghijk',
    desempenho: { ...NO_PERFORMANCE, ctr: 4.1 },
    desempenhoOrigem: pastedAt('ctr'),
    hipotese: null,
    testaTeste: null,
    testes: null,
    curvaDeRetencao: null,
    alcance: null,
    mudancas: [],
    comparacao: NOT_MEASURED,
    path: 'projetos/Minha Empresa/videos/Dica rápida',
  }]);
  assert.deepEqual(history.medicao, NONE_MEASURED);
  assert.equal('layouts' in history, false);
});

test('historico names an unknown Projeto', () => {
  const dir = canalAprovado(NARRADO);
  assert.deepEqual(run('historico', dir, 'Outro canal').out, { read: false, reason: 'unknown-projeto' });
});

test('historico refuses to guess at a Vídeo document it cannot read', () => {
  const dir = narradoComVideo('Pompeia', 'Pesquisa');
  fs.writeFileSync(path.join(videoFolder(dir, NARRADO, 'Pompeia'), 'video.md'), 'sem frontmatter\n');
  const { out } = run('historico', dir, NARRADO);
  assert.equal(out.read, false);
  assert.equal(out.reason, 'invalid-document');
  assert.equal(out.video, 'Pompeia');
});
