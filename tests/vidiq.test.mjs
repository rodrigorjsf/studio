import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { VIDIQ_CONSULTAS_POR_VIDEO_MAX } from '../plugin/estudio/scripts/lib/limites.mjs';
import {
  cleanup, pluginRoot, projetoDir, run,
} from './support/narrado.mjs';
import { filesUnder } from './support/files-under.mjs';
import { pluginText, sectionOf } from './support/shipped.mjs';
import {
  documento, ESCOLHA, json, PROJETO, videoEmIdeia,
} from './support/tema.mjs';

after(cleanup);

const VOLUME = 'volume-e-concorrencia';
const OUTLIERS = 'outliers';

const liberar = (dir, pergunta = VOLUME, video = 'Pompeia') => run('liberar-consulta-vidiq', dir, PROJETO, video, json({ pergunta }));
const devolver = (dir, video = 'Pompeia') => run('devolver-consulta-vidiq', dir, PROJETO, video);

test('the first four queries of a Vídeo are cleared, counted one by one, and the fifth is refused with the count unchanged', () => {
  const dir = videoEmIdeia();
  assert.equal(VIDIQ_CONSULTAS_POR_VIDEO_MAX, 4);
  assert.match(pluginText('scripts', 'lib', 'limites.mjs'), /VIDIQ_CONSULTAS_POR_VIDEO_MAX = 4;/);
  for (const [index, pergunta] of [VOLUME, VOLUME, OUTLIERS, VOLUME].entries()) {
    const { code, out } = liberar(dir, pergunta);
    assert.equal(code, 0);
    assert.deepEqual(out, {
      cleared: true, projeto: PROJETO, video: 'Pompeia', pergunta, consultas: index + 1, maximo: 4, restantes: 3 - index,
    });
  }
  const before = documento(dir, 'Pompeia');
  const refused = liberar(dir);
  assert.equal(refused.code, 0);
  assert.deepEqual(refused.out, {
    cleared: false, reason: 'limit-reached', projeto: PROJETO, video: 'Pompeia', consultas: 4, maximo: 4,
  });
  assert.equal(documento(dir, 'Pompeia'), before);
  assert.equal(liberar(dir, OUTLIERS).out.reason, 'limit-reached');
});

test('another Vídeo starts from zero, whatever the first one spent', () => {
  const dir = videoEmIdeia();
  for (let count = 0; count < 4; count += 1) assert.equal(liberar(dir).out.cleared, true);
  assert.equal(liberar(dir).out.cleared, false);

  videoEmIdeia('Titanic', dir);
  assert.deepEqual(liberar(dir, VOLUME, 'Titanic').out, {
    cleared: true, projeto: PROJETO, video: 'Titanic', pergunta: VOLUME, consultas: 1, maximo: 4, restantes: 3,
  });
  assert.equal(liberar(dir).out.reason, 'limit-reached');
});

test('a query given back is no longer counted, and the freed place can be cleared again but never a fifth', () => {
  const dir = videoEmIdeia();
  for (let count = 0; count < 4; count += 1) liberar(dir);
  assert.equal(liberar(dir).out.reason, 'limit-reached');

  const { code, out } = devolver(dir);
  assert.equal(code, 0);
  assert.deepEqual(out, {
    returned: true, projeto: PROJETO, video: 'Pompeia', consultas: 3, maximo: 4, restantes: 1,
  });
  assert.equal(liberar(dir, OUTLIERS).out.consultas, 4);
  assert.equal(liberar(dir).out.reason, 'limit-reached');
});

test('a query cannot be given back when none is counted, and the Vídeo stays at zero', () => {
  const dir = videoEmIdeia();
  const before = documento(dir, 'Pompeia');
  assert.deepEqual(devolver(dir).out, {
    returned: false, reason: 'nothing-to-give-back', projeto: PROJETO, video: 'Pompeia', consultas: 0, maximo: 4,
  });
  assert.equal(documento(dir, 'Pompeia'), before);

  liberar(dir);
  assert.equal(devolver(dir).out.consultas, 0);
  assert.equal(devolver(dir).out.reason, 'nothing-to-give-back');
});

test('only the questions of the closed list are cleared: no score of a title or a thumbnail, whatever its name, and nothing is counted', () => {
  const dir = videoEmIdeia();
  const refusals = ['nota-do-titulo', 'nota-da-miniatura', 'title-score', 'thumbnail-score', 'titulo', 'miniatura', '', 'Volume-E-Concorrencia', 7, null];
  for (const pergunta of refusals) {
    const out = liberar(dir, pergunta).out;
    assert.equal(out.cleared, false, json(pergunta));
    assert.equal(out.reason, 'question-not-allowed', json(pergunta));
    assert.deepEqual(out.permitidas, [VOLUME, OUTLIERS], json(pergunta));
  }
  assert.equal(liberar(dir).out.consultas, 1);
});

test('a request that is not a JSON object with a pergunta is refused by its shape and nothing is counted', () => {
  const dir = videoEmIdeia();
  for (const input of ['não é json', '[]', '{}', json({ pergunta: VOLUME, tema: 'Pompeia' })]) {
    const out = run('liberar-consulta-vidiq', dir, PROJETO, 'Pompeia', input).out;
    assert.equal(out.cleared, false, input);
    assert.equal(out.reason, 'invalid-input', input);
    assert.equal(typeof out.message, 'string', input);
  }
  assert.equal(liberar(dir).out.consultas, 1);
});

test('a query is cleared only for a Vídeo of a Projeto that exists, that is in Ideia, and a Vídeo past the topic is refused with its count kept', () => {
  const dir = videoEmIdeia();
  assert.deepEqual(liberar(dir, VOLUME, 'Sem Vídeo').out, { cleared: false, reason: 'unknown-video', projeto: PROJETO });
  assert.deepEqual(run('liberar-consulta-vidiq', dir, 'Sem Projeto', 'Pompeia', json({ pergunta: VOLUME })).out, { cleared: false, reason: 'unknown-projeto' });
  assert.deepEqual(run('devolver-consulta-vidiq', dir, 'Sem Projeto', 'Pompeia').out, { returned: false, reason: 'unknown-projeto' });

  liberar(dir);
  assert.equal(run('escolher-tema', dir, PROJETO, 'Pompeia', json(ESCOLHA)).out.chosen, true);
  assert.deepEqual(liberar(dir).out, {
    cleared: false, reason: 'not-ideia', projeto: PROJETO, video: 'Pompeia', status: 'Pesquisa',
  });
  assert.equal(devolver(dir).out.consultas, 0);
});

test('the count is the Vídeo document\'s own, stays out of the metric counters and cannot be recorded by registrar-video', () => {
  const dir = videoEmIdeia();
  liberar(dir);
  liberar(dir);
  assert.match(documento(dir, 'Pompeia'), /^consultasVidiq: 2$/m);
  assert.deepEqual(run('estado', dir).out.errors, []);

  for (const record of [{ consultasVidiq: 0 }, { somar: { consultasVidiq: -2 } }]) {
    const out = run('registrar-video', dir, PROJETO, 'Pompeia', json(record)).out;
    assert.equal(out.recorded, false, json(record));
    assert.equal(out.reason, 'invalid-record', json(record));
  }
  assert.match(documento(dir, 'Pompeia'), /^consultasVidiq: 2$/m);
});

test('a damaged count is reported by estado and refused by both commands, which change nothing', () => {
  const dir = videoEmIdeia();
  liberar(dir);
  const file = path.join(projetoDir(dir, PROJETO), 'videos', 'Pompeia', 'video.md');
  fs.writeFileSync(file, documento(dir, 'Pompeia').replace(/^consultasVidiq: 1$/m, 'consultasVidiq: muitas'));
  const damaged = documento(dir, 'Pompeia');

  assert.match(run('estado', dir).out.errors[0].message, /consultasVidiq "muitas" must be a whole number/);
  assert.equal(liberar(dir).out.reason, 'invalid-document');
  assert.equal(devolver(dir).out.reason, 'invalid-document');
  assert.equal(documento(dir, 'Pompeia'), damaged);
});

const ideiaSection = () => sectionOf(pluginText('skills', 'novo-video', 'SKILL.md'), 'Ideia: the outliers and the topic');
const VIDIQ_TOOL = /vidiq_[a-z_]+/g;

test('the Ideia section clears every query before it is made, gives a failed one back, and names each question the command accepts', () => {
  const ideia = ideiaSection();
  const permitidas = liberar(videoEmIdeia(), 'nota-do-titulo').out.permitidas;
  assert.deepEqual(permitidas, [VOLUME, OUTLIERS]);
  for (const word of ['liberar-consulta-vidiq', 'devolver-consulta-vidiq', 'limit-reached', 'question-not-allowed', 'no-vidiq-query', 'maximo', ...permitidas]) {
    assert.ok(ideia.includes(word), `the Ideia section never names ${word}`);
  }
  const clear = ideia.indexOf('liberar-consulta-vidiq');
  const firstQuery = ideia.search(/`vidiq_keyword_research` with/);
  const giveBack = ideia.indexOf('devolver-consulta-vidiq');
  const choose = ideia.indexOf('estudio.mjs" escolher-tema');
  assert.ok(clear >= 0 && clear < firstQuery && firstQuery < giveBack && giveBack < choose, `the vidIQ steps are out of order: ${[clear, firstQuery, giveBack, choose]}`);
});

test('the Ideia section names only the vidIQ tools that read demand, the origin it passes on and the one-line fallback, and no tool that scores a title or a thumbnail', () => {
  const ideia = ideiaSection();
  assert.deepEqual([...new Set(ideia.match(VIDIQ_TOOL))].sort(), ['vidiq_balance', 'vidiq_keyword_research', 'vidiq_outliers']);
  for (const word of ['"fonte": "vidiq"', '"fonte": "colada"', 'Without it', 'Sem o vidIQ conectado']) {
    assert.ok(ideia.includes(word), `the Ideia section never names ${word}`);
  }
});

test('nothing the plugin ships names a vidIQ tool that scores, writes or tests a title or a thumbnail', () => {
  const scoring = /vidiq_(score_|generate_titles|generate_thumbnail|refine_thumbnail|title_thumbnail_wins|similar_thumbnails|youtube_ab_test)/;
  for (const folder of ['skills', 'agents', 'mcp']) {
    const base = path.join(pluginRoot, folder);
    for (const file of filesUnder(base)) {
      assert.doesNotMatch(fs.readFileSync(path.join(base, file), 'utf8'), scoring, `${folder}/${file}`);
    }
  }
});
