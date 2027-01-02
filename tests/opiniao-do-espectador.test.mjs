import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { sha256Of } from '../plugin/estudio/mcp/file-hash.mjs';
import { CUSTO_DO_ESPECTADOR, ESPECTADOR } from './support/espectador.mjs';
import { cleanup, run } from './support/narrado.mjs';
import { PROJETO, VIDEO } from './support/construcao.mjs';
import {
  OPINION_FILE, RENDER_SECONDS, buildVersion, decide, documentOf, inVideo, openReview, opinionFileOf, opinionOnDisk, point, recordOpinion, stateOf, videoBeingBuilt,
} from './support/opiniao.mjs';

after(cleanup);

const FIRST = point('trecho-parado', 23, 'a imagem fica parada sem nada de novo por onze segundos');
const SECOND = point('sem-valor', 62, 'a cena só enche o tempo antes do fim');

test('the points are recorded with the version they belong to: the second, the scene it falls in, the code and the reason', () => {
  const prepared = videoBeingBuilt();
  const version = buildVersion(prepared);

  const answer = recordOpinion(prepared.dir, version.render, [FIRST, SECOND], { comentarios: ['o fim poderia ser mais curto'] });

  assert.deepEqual([answer.recorded, answer.etapa, answer.versao, answer.render, answer.semAssistir], [true, 'render', 'v01', version.render, false]);
  assert.deepEqual(answer.pontos, [{ ...FIRST, cena: 2 }, { ...SECOND, cena: 4 }]);
  assert.deepEqual(answer.comentarios, ['o fim poderia ser mais curto']);
  const [kept] = opinionOnDisk(prepared, 'v01').opinioes;
  assert.equal(kept.render, version.render);
  assert.equal(kept.sha256, sha256Of(inVideo(prepared.video, version.render)));
  assert.deepEqual(kept.pontos, answer.pontos);
});

test('a point is refused when its second is outside the Vídeo, is no whole second, or has no second, and nothing is recorded', () => {
  const prepared = videoBeingBuilt();
  const version = buildVersion(prepared);
  const refused = (pontos) => recordOpinion(prepared.dir, version.render, pontos);

  for (const segundo of [RENDER_SECONDS, RENDER_SECONDS + 1, 600, -1, 12.5, '12', null]) {
    const out = refused([point('trecho-parado', segundo)]);
    assert.deepEqual([out.recorded, out.reason], [false, 'invalid-turn'], `segundo ${segundo}: ${JSON.stringify(out)}`);
  }
  assert.match(refused([point('trecho-parado', RENDER_SECONDS)]).message, /segundo 76 is not in the Vídeo, which lasts 76 s/);
  assert.match(refused([{ codigo: 'trecho-parado', motivo: 'parado' }]).message, /pontos\[0\]\.segundo must be the second of the Vídeo/);
  assert.equal(fs.existsSync(opinionFileOf(prepared, 'v01')), false);

  const inTheClosing = refused([point('trecho-parado', RENDER_SECONDS - 1)]);
  assert.deepEqual([inTheClosing.recorded, inTheClosing.pontos[0].cena], [true, 4]);
});

test('a point with a code outside the four, with a scene of its own, or with no reason is refused, and each of the four codes is accepted', () => {
  const prepared = videoBeingBuilt();
  const version = buildVersion(prepared);
  const refused = (pontos) => recordOpinion(prepared.dir, version.render, pontos);

  assert.match(refused([point('muito-longo')]).message, /pontos\[0\]\.codigo must be one of: trecho-parado, promessa-atrasada, repeticao, sem-valor/);
  assert.match(refused([{ ...FIRST, cena: 2 }]).message, /pontos\[0\]\.cena is not a part of a point \(codigo, segundo, motivo\)/);
  assert.match(refused([point('repeticao', 5, '  ')]).message, /pontos\[0\]\.motivo must say in a sentence/);
  assert.equal(fs.existsSync(opinionFileOf(prepared, 'v01')), false);

  for (const codigo of ['trecho-parado', 'promessa-atrasada', 'repeticao', 'sem-valor']) {
    assert.equal(refused([point(codigo, 3)]).recorded, true, codigo);
  }
});

const COUNTERS = ['turnosInternos', 'tokensInternos', 'segundosInternos'];
const countersOf = (prepared) => Object.fromEntries(COUNTERS.map((name) => [name, Number(new RegExp(`^${name}: (\\d+)$`, 'm').exec(documentOf(prepared))[1])]));

test('the opinion only advises: no rejection can be sent, and recording it adds no turn to the internal loop, no Gate and no change of Status', () => {
  const prepared = videoBeingBuilt();
  const version = buildVersion(prepared);
  const turnsFile = inVideo(prepared.video, `revisao/${version.versao}/qc-interno.json`);
  const turnsBefore = fs.readFileSync(turnsFile, 'utf8');
  const before = stateOf(prepared.dir);
  const countersBefore = countersOf(prepared);

  const rejection = run('registrar-veredito', prepared.dir, PROJETO, VIDEO, JSON.stringify({
    critico: ESPECTADOR, etapa: 'render', render: version.render, veredito: 'reprovado', motivos: [FIRST], custo: CUSTO_DO_ESPECTADOR,
  })).out;
  assert.deepEqual([rejection.recorded, rejection.reason], [false, 'invalid-turn']);
  assert.match(rejection.message, /veredito is not an input of the opinion on a render \(render, pontos, comentarios, semAssistir, custo\)/);

  const answer = recordOpinion(prepared.dir, version.render, [FIRST, SECOND]);

  assert.deepEqual([answer.recorded, answer.proximo, answer.gate], [true, 'abrir-revisao', null]);
  assert.equal(fs.readFileSync(turnsFile, 'utf8'), turnsBefore);
  const after = stateOf(prepared.dir);
  assert.deepEqual([after.status, after.waitingForCriadora, after.gates], [before.status, before.waitingForCriadora, before.gates]);
  assert.deepEqual(countersOf(prepared), {
    turnosInternos: countersBefore.turnosInternos,
    tokensInternos: countersBefore.tokensInternos + CUSTO_DO_ESPECTADOR.tokens,
    segundosInternos: countersBefore.segundosInternos + CUSTO_DO_ESPECTADOR.segundos,
  });
  assert.deepEqual([answer.turnosInternos, answer.segundosInternos], [countersBefore.turnosInternos, countersBefore.segundosInternos + CUSTO_DO_ESPECTADOR.segundos]);
});

test('an opinion that did not watch is recorded as one that did not, and a second opinion on the same bytes replaces the first', () => {
  const prepared = videoBeingBuilt();
  const version = buildVersion(prepared);

  assert.equal(recordOpinion(prepared.dir, version.render, [FIRST], { semAssistir: true }).semAssistir, true);
  assert.equal(opinionOnDisk(prepared, 'v01').opinioes[0].semAssistir, true);

  recordOpinion(prepared.dir, version.render, [SECOND]);

  const { opinioes } = opinionOnDisk(prepared, 'v01');
  assert.equal(opinioes.length, 1);
  assert.deepEqual([opinioes[0].semAssistir, opinioes[0].pontos.map(({ segundo }) => segundo)], [false, [62]]);
});

test('a render that is not in a version folder of the Vídeo, or does not exist, is refused, as is a Vídeo not being built', () => {
  const prepared = videoBeingBuilt();
  const version = buildVersion(prepared);
  fs.mkdirSync(inVideo(prepared.video, 'entrega'));
  fs.writeFileSync(inVideo(prepared.video, 'entrega/final.mp4'), 'final');

  assert.equal(recordOpinion(prepared.dir, 'revisao/v01/ausente.mp4', []).reason, 'no-render');
  assert.equal(recordOpinion(prepared.dir, '../fora.mp4', []).reason, 'render-outside-video');
  const outside = recordOpinion(prepared.dir, 'entrega/final.mp4', []);
  assert.deepEqual([outside.recorded, outside.reason], [false, 'invalid-turn']);
  assert.match(outside.message, /render must be an MP4 in a version folder of the Vídeo, such as revisao\/v01\/render\.mp4/);

  assert.equal(openReview(prepared.dir).opened, true);
  const late = recordOpinion(prepared.dir, version.render, []);
  assert.deepEqual([late.recorded, late.reason, late.status], [false, 'not-building', 'Revisão']);
});

test('a damaged record of opinions is refused, never rewritten', () => {
  const prepared = videoBeingBuilt();
  const version = buildVersion(prepared);
  fs.writeFileSync(opinionFileOf(prepared, version.versao), '{ not json');

  const answer = recordOpinion(prepared.dir, version.render, [FIRST]);

  assert.deepEqual([answer.recorded, answer.reason], [false, 'invalid-turns']);
  assert.match(answer.message, new RegExp(`revisao/v01/${OPINION_FILE} is damaged`));
  assert.equal(fs.readFileSync(opinionFileOf(prepared, version.versao), 'utf8'), '{ not json');
});

test('her review opens the same way with many points, with none, and with no opinion at all, and shows the points with their minute and second after the Críticos', () => {
  const many = videoBeingBuilt();
  const manyVersion = buildVersion(many);
  recordOpinion(many.dir, manyVersion.render, [SECOND, FIRST, point('repeticao', 0, 'abre repetindo o título')], { comentarios: ['ritmo bom no meio'] });
  const none = videoBeingBuilt();
  const noneVersion = buildVersion(none);
  recordOpinion(none.dir, noneVersion.render, []);
  const absent = videoBeingBuilt();
  buildVersion(absent);

  const [withMany, withNone, withAbsent] = [many, none, absent].map((prepared) => openReview(prepared.dir));

  for (const opened of [withMany, withNone, withAbsent]) {
    assert.deepEqual([opened.opened, opened.status, opened.rodada, opened.versao, opened.stills.length], [true, 'Revisão', 1, 'v01', 2], JSON.stringify(opened));
  }
  assert.deepEqual(withMany.opiniaoDoEspectador, [{
    arquivo: 'render.mp4',
    semAssistir: false,
    herdadaDe: null,
    pontos: [
      { codigo: 'repeticao', segundo: 0, momento: '0:00', cena: 1, motivo: 'abre repetindo o título' },
      { ...FIRST, momento: '0:23', cena: 2 },
      { ...SECOND, momento: '1:02', cena: 4 },
    ],
    comentarios: ['ritmo bom no meio'],
  }]);
  assert.deepEqual(withNone.opiniaoDoEspectador, [{
    arquivo: 'render.mp4', semAssistir: false, herdadaDe: null, pontos: [], comentarios: [],
  }]);
  assert.deepEqual(withAbsent.opiniaoDoEspectador, []);
});

test('an opinion that did not watch is shown to her as one that did not', () => {
  const prepared = videoBeingBuilt();
  const version = buildVersion(prepared);
  recordOpinion(prepared.dir, version.render, [FIRST], { semAssistir: true });

  const [shown] = openReview(prepared.dir).opiniaoDoEspectador;

  assert.equal(shown.semAssistir, true);
});

test('the opinion follows the bytes of the render: a new version has none, a byte-for-byte copy keeps it, and a render changed after its opinion has none', () => {
  const prepared = videoBeingBuilt();
  const first = buildVersion(prepared, { bytes: 'the first render' });
  recordOpinion(prepared.dir, first.render, [FIRST]);
  assert.equal(openReview(prepared.dir).opiniaoDoEspectador.length, 1);
  assert.equal(decide(prepared.dir, { decisao: 'pedir-mudancas', notas: ['mais ritmo'] }).decided, true);

  const different = buildVersion(prepared, { bytes: 'a new render' });
  assert.equal(different.versao, 'v02');
  assert.deepEqual(openReview(prepared.dir).opiniaoDoEspectador, [], 'a new version needs a new opinion');
  assert.equal(decide(prepared.dir, { decisao: 'pedir-mudancas', notas: ['mais ritmo'] }).decided, true);

  const copy = buildVersion(prepared, { bytes: 'the first render' });
  assert.equal(copy.versao, 'v03');
  const [kept] = openReview(prepared.dir).opiniaoDoEspectador;
  assert.deepEqual([kept.herdadaDe, kept.pontos], ['v01', [{ ...FIRST, momento: '0:23', cena: 2 }]]);
  assert.equal(decide(prepared.dir, { decisao: 'pedir-mudancas', notas: ['mais ritmo'] }).decided, true);

  const again = buildVersion(prepared, { bytes: 'the first render, drawn again' });
  recordOpinion(prepared.dir, again.render, [SECOND]);
  fs.writeFileSync(inVideo(prepared.video, again.render), 'the render changed after its opinion');
  assert.equal(run('prova', prepared.dir, PROJETO, VIDEO, again.render, '', '', '', '').out.veredito, 'inconclusivo');
  assert.deepEqual(openReview(prepared.dir).opiniaoDoEspectador, []);
});

test('a damaged record of opinions never stops her review from opening: it shows no opinion', () => {
  const prepared = videoBeingBuilt();
  const version = buildVersion(prepared);
  fs.writeFileSync(opinionFileOf(prepared, version.versao), '{ not json');

  const opened = openReview(prepared.dir);

  assert.deepEqual([opened.opened, opened.opiniaoDoEspectador], [true, []]);
});
