import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { arrivalsOf } from '../plugin/estudio/scripts/lib/entradas.mjs';
import { framingProblems, framingRefusal } from '../plugin/estudio/scripts/lib/enquadramento.mjs';
import {
  LIVING_PARTS, MAQUETTE_COLORS, MAQUETTE_FORMS, STAGE_KINDS, STAGE_STEPS, followsStage, readStage, shotsDrawnAt, stageShotProblem, stagesHash,
} from '../plugin/estudio/scripts/lib/palco.mjs';
import { NARRADO_SCENES, mixOf } from '../plugin/estudio/scripts/lib/plano-narrado.mjs';
import { LOOKS_OF_PURPOSE, looksOf, shotLookProblem } from '../plugin/estudio/scripts/lib/visuais.mjs';
import { cleanup } from './support/narrado.mjs';
import { tempRoot } from './support/stand-in-programs.mjs';

after(cleanup);

const shared = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'plugin', 'estudio', 'template', 'src', '_shared');
const source = (name) => fs.readFileSync(path.join(shared, name), 'utf8');
const quoted = (text) => [...text.matchAll(/'([\w-]+)'/g)].map(([, name]) => name);

const PALAVRAS = ['O', 'prédio', 'tinha', 'vinte', 'andares', 'e', 'uma', 'escada'].map((w, index) => ({ w, s: index, e: index + 0.8 }));
const cue = (indice) => ({ indice, palavra: PALAVRAS[indice].w });
const MAQUETE = 'construcao/maquetes/predio.json';
const DESENHO = 'construcao/desenhos/corte.svg';
const TORRE = { id: 'torre', forma: 'bloco', em: [0, 0], tamanho: [20, 12, 60], andares: 20 };
const CORTE = '<svg viewBox="0 0 1600 900"><g id="escada"><path d="M 0 0 L 100 100" stroke="var(--tinta)" fill="none"/></g><text id="conta" x="10" y="80" font-size="60" fill="var(--tinta)">25</text></svg>';
const shot = (extra) => ({
  tipo: 'maquete', inicio: 0, fim: 8, funcao: 'explicar', ativo: MAQUETE, entende: 'a escada parava antes do fogo', medidas: ['altura 60 m (laudo)'], ...extra,
});

function videoWith(files) {
  const dir = tempRoot();
  for (const [file, content] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
    fs.writeFileSync(path.join(dir, file), typeof content === 'string' ? content : JSON.stringify(content));
  }
  return dir;
}

const stageOf = (tipo, content) => {
  const ativo = tipo === 'maquete' ? MAQUETE : DESENHO;
  return readStage(videoWith({ [ativo]: content }), { tipo, ativo });
};
const problemsOf = (tipo, content) => stageOf(tipo, content).problems;
function stepsAsked({ tipo = 'maquete', passos, cenas, quadros, content = tipo === 'maquete' ? { pecas: [TORRE] } : CORTE }) {
  const own = tipo === 'maquete' ? {} : { tipo, ativo: DESENHO, medidas: undefined };
  const stage = stageOf(tipo, content);
  return framingProblems({
    framing: { cenas: quadros ?? { 1: { passos } } }, cenas: cenas ?? [shot(own)], palavras: PALAVRAS, stageOf: () => stage,
  }).map(({ problema }) => problema);
}

test('the rules name the same forms, colours, steps and living parts as the template draws', () => {
  const pecas = source('maquete-pecas.ts');
  const [, forms] = /export type Peca = Comum & \(([\s\S]*?)\n\);/.exec(pecas);
  const drawn = [...forms.matchAll(/forma: ([^;]+);/g)].flatMap(([, names]) => quoted(names));
  assert.deepEqual(Object.keys(MAQUETTE_FORMS).sort(), [...drawn, 'fumaca', 'fogo', 'poeira'].sort());
  const [, colors] = /const CORES: Record<string, string> = \{([\s\S]*?)\n\};/.exec(pecas);
  assert.deepEqual([...MAQUETTE_COLORS].sort(), [...[...colors.matchAll(/(\w+): '#/g)].map(([, name]) => name), 'destaque'].sort());
  const [, seconds] = /const SECONDS: Record<string, number> = \{(.*?)\};/.exec(source('palco.ts'));
  assert.deepEqual(Object.keys(STAGE_STEPS).sort(), [...seconds.matchAll(/(\w+):/g)].map(([, name]) => name).sort());
  const kinds = /tipo: ((?:'\w+'(?: \| )?)+);\n  inicio/.exec(source('narrado.tsx'))[1];
  assert.deepEqual(quoted(kinds).sort(), [...NARRADO_SCENES].sort());
  for (const kind of LIVING_PARTS) assert.ok(kind === 'agua' || source('desenho.tsx').includes(`kind === '${kind}'`), kind);
});

test('a drawing or a maquette states what the viewer understands, its file and, for a maquette, its measures', () => {
  assert.equal(stageShotProblem(shot()), null);
  assert.equal(stageShotProblem(shot({ tipo: 'desenho', ativo: DESENHO, medidas: undefined })), null);
  assert.match(stageShotProblem(shot({ entende: ' ' })), /needs entende/);
  assert.match(stageShotProblem(shot({ medidas: [] })), /needs its medidas/);
  assert.match(stageShotProblem(shot({ ativo: undefined })), /construcao\/maquetes\/<nome>\.json/);
  assert.match(stageShotProblem(shot({ ativo: 'construcao/maquetes/../x.json' })), /needs its ativo/);
  assert.match(stageShotProblem(shot({ tipo: 'desenho', ativo: MAQUETE })), /construcao\/desenhos\/<nome>\.svg/);
  assert.equal(stageShotProblem({ tipo: 'cartao', texto: 'x' }), null);
});

test('they situate and explain, and never show, prove or make felt', () => {
  for (const tipo of STAGE_KINDS) {
    const purposes = Object.keys(LOOKS_OF_PURPOSE).filter((funcao) => shotLookProblem([shot({ tipo, funcao })], 0, true) === null);
    assert.deepEqual(purposes, ['situar', 'explicar'], tipo);
  }
  assert.deepEqual(looksOf([shot({ fim: 6 }), { tipo: 'cartao', funcao: 'explicar', inicio: 6, fim: 8 }]).porVisual, { maquete: 0.75, cartao: 0.25 });
  assert.deepEqual(mixOf([shot(), { tipo: 'cartao' }]), { arquivo: 0, ia: 0, cartao: 0.5, maquete: 0.5 });
});

test('a shot that goes on with the stage before it arrives with no cut, whatever the Kit says', () => {
  const cenas = [{ tipo: 'cartao' }, shot(), shot(), shot({ ativo: 'construcao/maquetes/outra.json' }), { tipo: 'ia', ativo: 'a.png' }, { tipo: 'ia', ativo: 'a.png' }];
  assert.deepEqual(cenas.map((_, index) => followsStage(cenas, index)), [false, false, true, false, false, false]);
  assert.deepEqual(arrivalsOf(cenas, { movimento: { transicao: 'fusão lenta', entradaMs: 600 } }, null).map(({ entrada }) => entrada), ['corte', 'fusao', 'corte', 'fusao', 'fusao', 'fusao']);
});

test('a maquette file is refused with every piece that cannot be built', () => {
  assert.deepEqual(problemsOf('maquete', { ambiente: 'tarde', sol: [40, 30], terreno: { lado: 200, relevo: [{ em: [0, 0], raio: 20, altura: 4 }] }, pecas: [TORRE, { forma: 'vizinhanca', lado: 260, vazio: [[0, 0, 40]] }] }), []);
  assert.match(problemsOf('maquete', '{"pecas": [')[0], /not valid JSON/);
  assert.match(problemsOf('maquete', { pecas: [] })[0], /needs pecas/);
  const problems = problemsOf('maquete', {
    ambiente: 'noturno', terreno: { relevo: [] },
    pecas: [{ forma: 'cubo' }, { ...TORRE, tamanho: [20, 12] }, { ...TORRE, cor: '#ff0000', altura: 3 }, { forma: 'vizinhanca', lado: 2000 }, { forma: 'escada', de: [0, 0, 0], ate: [0, 30, 0], giro: 40 }],
  });
  for (const expected of [/ambiente must be/, /terreno: needs lado/, /peca 1: forma must be one of/, /peca 2 \(torre\): tamanho must be/, /peca 3 \(torre\): cor must be/, /peca 3 \(torre\): has no field altura/, /peca 4: has too many buildings/, /peca 5: needs largura/, /peca 5: takes no giro/, /the id torre is used more than once/]) {
    assert.ok(problems.some((problem) => expected.test(problem)), `${expected} in ${problems.join(' | ')}`);
  }
});

test('a drawing file is refused for what a drawing never holds, and for lettering no phone can read', () => {
  assert.deepEqual(problemsOf('desenho', CORTE), []);
  assert.deepEqual(problemsOf('desenho', '<svg viewBox="0 0 1600 900"><rect id="fogo" data-vivo="fogo" x="1" y="2" width="30" height="40"/></svg>'), []);
  assert.deepEqual(problemsOf('desenho', CORTE.replaceAll('"', "'")), []);
  assert.match(problemsOf('desenho', '<svg width="10"></svg>')[0], /viewBox/);
  assert.match(problemsOf('desenho', "<svg viewBox='0 0 1600 900'><path fill='red'/></svg>")[0], /path: fill="red" must be/);
  assert.match(problemsOf('desenho', '<svg viewBox="0 0 1600 900"><text id="nome">x</text></svg>')[0], /text nome: font-size must be stated and at least 30/);
  const problems = problemsOf('desenho', '<svg viewBox="0 0 1600 900"><script>1</script><path id="a" fill="#c00" onload="x()"/><text id="a" font-size="14" font-family="Arial">x</text><circle data-vivo="lava" r="3"/></svg>');
  for (const expected of [/holds <script>/, /path a: fill="#c00" must be/, /path a: style and event attributes/, /text a: font-size must be stated and at least 30/, /text a: the lettering is the Kit's/, /circle: data-vivo is/, /the id a is used more than once/]) {
    assert.ok(problems.some((problem) => expected.test(problem)), `${expected} in ${problems.join(' | ')}`);
  }
  assert.equal(readStage(videoWith({}), { tipo: 'desenho', ativo: DESENHO }), null);
});

test('each step says what it needs, acts on a part that exists and lands on a word of its shot', () => {
  const asked = (passo, tipo) => stepsAsked({ tipo, passos: [{ gatilho: cue(1), ...passo }] });
  for (const passo of [{ acao: 'surgir', alvo: 'torre' }, { acao: 'realcar', alvo: 'torre', andares: [13, 14] }, { acao: 'camera', alvo: 'tudo', giro: 30, altura: 12 }, { acao: 'camera', em: [0, 30, 0], raio: 12 }, { acao: 'medir', de: [0, 0, 0], ate: [0, 60, 0], valor: 60, texto: '{n} m' }, { acao: 'medir', de: [0, 0], ate: [0, 2500], texto: '2,5 km de rio' }, { acao: 'medir', de: [0, 0], ate: [0, 30], texto: '300 m² de laje' }, { acao: 'medir', de: [0, 0], ate: [0, 340], valor: 80, texto: '{n} km/h' }, { acao: 'medir', de: [0, 0], ate: [0, 340], texto: '80 km por hora' }, { acao: 'queimar', alvo: 'torre', andares: [12, 18] }]) {
    assert.deepEqual(asked(passo), [], JSON.stringify(passo));
  }
  for (const passo of [{ acao: 'riscar', alvo: 'escada', fica: true }, { acao: 'contar', alvo: 'conta', ate: 25 }, { acao: 'medir', de: [0, 0], ate: [100, 100], texto: '40 m' }, { acao: 'nomear', alvo: 'escada', texto: 'escada' }]) {
    assert.deepEqual(asked(passo, 'desenho'), [], JSON.stringify(passo));
  }
  for (const [passo, expected, tipo] of [
    [{ acao: 'voar', alvo: 'torre' }, /acao must be one of/],
    [{ acao: 'contar', alvo: 'torre', ate: 3 }, /acao must be one of/],
    [{ acao: 'surgir' }, /surgir needs alvo/],
    [{ acao: 'surgir', alvo: 'ponte' }, /alvo "ponte" is not an id of the maquete: torre/],
    [{ acao: 'surgir', alvo: 'torre', zoom: 2 }, /surgir takes no zoom/],
    [{ acao: 'realcar', alvo: 'torre', andares: [19, 22] }, /andares counts the floors/],
    [{ acao: 'medir', de: [0, 0, 0], ate: [0, 30, 0], valor: 60, texto: '{n} m' }, /the measure says 60 m and its line is 30 m long/],
    [{ acao: 'medir', de: [0, 0, 0], ate: [0, 40, 0], texto: '75 metros' }, /the measure says 75 m and its line is 40 m long/],
    [{ acao: 'medir', de: [0, 0, 0], ate: [0, 40, 0], texto: '{n} m' }, /valor is the number written where texto has \{n\}/],
    [{ acao: 'medir', de: [0, 0], ate: [0, 40, 0], texto: '40 m' }, /de and ate must both be/],
    [{ acao: 'medir', de: [0, 0, 0] }, /medir needs ate/],
    [{ acao: 'nomear', texto: 'torre' }, /nomear needs one alvo, or em/],
    [{ acao: 'nomear', alvo: 'torre', texto: 'x'.repeat(41) }, /texto must be one line/],
    [{ acao: 'surgir', alvo: 'torre', gatilho: { indice: 1, palavra: 'escada' } }, /gatilho word 1 is/],
    [{ acao: 'contar', alvo: 'escada', ate: 3 }, /needs the id of a <text>/, 'desenho'],
    [{ acao: 'camera', em: [0, 0, 0] }, /em must be \[x, y\]/, 'desenho'],
  ]) assert.match(asked(passo, tipo).join(' | '), expected, JSON.stringify(passo));
  const late = stepsAsked({ cenas: [shot({ fim: 3 })], passos: [{ acao: 'surgir', alvo: 'torre', gatilho: cue(7) }] });
  assert.match(late[0], /"escada" is said at 7 s, outside this shot/);
});

test('the first shot of a stage makes something happen on a word; the next ones go on from it', () => {
  const opening = { acao: 'camera', alvo: 'tudo' };
  assert.match(stepsAsked({ passos: [opening] })[0], /at least one on a word \(gatilho\) in its first shot/);
  assert.match(stepsAsked({ quadros: {} })[0], /needs passos/);
  const cenas = [shot({ fim: 4 }), shot({ inicio: 4 })];
  const first = { passos: [opening, { acao: 'realcar', alvo: 'torre', gatilho: cue(1) }] };
  assert.deepEqual(stepsAsked({ cenas, quadros: { 1: first, 2: { passos: [opening], rotulo: { titulo: 'São Paulo' }, sons: [{ som: 'impacto' }] } } }), []);
  assert.match(stepsAsked({ cenas, quadros: { 1: first, 2: { passos: [opening], entrada: 'flash' } } })[0], /entrada is for a shot that begins/);
  assert.match(stepsAsked({ cenas, quadros: { 1: { ...first, zoom: 0.2 }, 2: { passos: [opening] } } })[0], /zoom frames a picture/);
});

test('what is wrong with a file is said once, a missing file is left to its own refusal, and passos are for a stage', () => {
  const cenas = [shot({ fim: 4 }), shot({ inicio: 4 }), { tipo: 'arquivo', inicio: 8, fim: 9, ativo: 'a.jpg' }];
  const framing = { cenas: { 3: { passos: [] } } };
  const broken = framingProblems({ framing, cenas, palavras: PALAVRAS, stageOf: () => ({ problems: ['needs pecas'], parts: new Map() }) });
  assert.deepEqual(broken, [{ cena: 1, problema: `${MAQUETE}: needs pecas` }, { cena: 3, problema: 'passos act on a desenho or a maquete: a picture has its camera, marcas and vivo' }]);
  const dir = videoWith({ 'plano.json': { cenas: [shot()] }, 'transcricao/palavras.json': PALAVRAS });
  assert.equal(framingRefusal({ dir, document: { cenas: [shot()] } }), null);
});

test('the digest of the stages changes with a drawing and with a maquette, and is null without them', () => {
  const plano = { cenas: [shot(), { tipo: 'cartao' }] };
  const one = videoWith({ 'plano.json': plano, [MAQUETE]: { pecas: [TORRE] } });
  const before = stagesHash(one);
  fs.writeFileSync(path.join(one, MAQUETE), JSON.stringify({ pecas: [{ ...TORRE, andares: 21 }] }));
  assert.notEqual(stagesHash(one), before);
  assert.equal(stagesHash(videoWith({ 'plano.json': { cenas: [{ tipo: 'cartao' }] } })), null);
});

const reference = fs.readFileSync(path.join(shared, '..', '..', '..', 'skills', 'estudio', 'references', 'desenho-e-maquete.md'), 'utf8').replaceAll('\r\n', '\n');
const namedIn = (heading) => {
  const table = reference.split(`| \`${heading}\` |`)[1].split('\n\n')[0].split('\n').slice(2);
  return table.flatMap((row) => [...row.split('|')[1].matchAll(/`(\w+)`/g)].map(([, name]) => name)).sort();
};

test('the reference the Motion designer reads names every form, colour and step, and its own maquette can be built', () => {
  assert.deepEqual(namedIn('acao'), Object.keys(STAGE_STEPS).sort());
  assert.deepEqual(namedIn('forma'), Object.keys(MAQUETTE_FORMS).sort());
  for (const color of MAQUETTE_COLORS) assert.ok(reference.includes(`\`${color}\``), color);
  for (const [, form] of [...Object.entries(MAQUETTE_FORMS)]) for (const field of Object.keys({ ...form.needs, ...form.takes })) assert.ok(reference.includes(`\`${field}\``), field);
  const [steps, maquette] = [...reference.matchAll(/```json\n([\s\S]*?)```/g)].map(([, json]) => JSON.parse(json));
  assert.deepEqual(problemsOf('maquete', maquette), []);
  assert.ok(steps.cenas['14'].passos.every(({ acao }) => Object.hasOwn(STAGE_STEPS, acao)));
});

test('a step that cannot act on its part is refused', () => {
  const content = { pecas: [TORRE, { ...TORRE, id: 'caixa', janelas: false }, { id: 'escada', forma: 'escada', de: [0, 0, 9], ate: [0, 30, 6], largura: 2 }, { id: 'fumaca', forma: 'fumaca', em: [0, 60, 0], tamanho: [9, 9, 20] }] };
  const asked = (passo) => stepsAsked({ content, passos: [{ gatilho: cue(1), ...passo }] });
  assert.deepEqual(asked({ acao: 'girar', alvo: 'torre', graus: 20 }), []);
  assert.match(asked({ acao: 'girar', alvo: ['torre', 'escada'], graus: 20 })[0], /girar does nothing to a escada/);
  assert.match(asked({ acao: 'realcar', alvo: 'fumaca' })[0], /realcar does nothing to a fumaca/);
  assert.deepEqual(asked({ acao: 'realcar', alvo: 'caixa' }), []);
  for (const acao of ['realcar', 'queimar']) assert.match(asked({ acao, alvo: 'caixa', andares: [2, 3] })[0], /caixa has none/);
  assert.match(problemsOf('maquete', { pecas: [{ ...TORRE, janelas: false, chamas: [2, 3] }] })[0], /chamas needs janelas/);
});

test('a still is drawn from the shot it falls in and from those that share its stage or its collage', () => {
  const OUTRA = 'construcao/maquetes/outra.json';
  const collage = { tipo: 'arquivo', ativo: 'a.png', tratamento: 'colagem' };
  const cenas = [shot(), { tipo: 'cartao' }, shot({ ativo: OUTRA }), shot(), collage, collage].map((cena, n) => ({ ...cena, inicio: n, fim: n + 1 }));
  assert.deepEqual([0, 30, 65, 100, 130].map((frame) => shotsDrawnAt(cenas, frame, 30)), [[0, 3], [1], [2], [0, 3], [4, 5]]);
  assert.equal(shotsDrawnAt(cenas, 180, 30), null);
});
