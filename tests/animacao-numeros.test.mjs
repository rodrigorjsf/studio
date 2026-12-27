import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  EXPLANATORY, REALISTIC, andamento, animar, critique, draw, evolve, judge, lastFileOf, numbers, numbersFile, point, reachClip, receber, registrarCritica, registroOf, scriptOf, standingOf, videoComAnimacoes, write, writeNumbers,
} from './support/animacao.mjs';
import { PROJETO, VIDEO } from './support/construcao.mjs';
import { cleanup, runWithEnv } from './support/narrado.mjs';
import { standInBlender } from './support/stand-in-blender.mjs';
import {
  colourDistance, gridOf, highlightMeasure, lightMeasures, rgbOf, sceneMeasures, smallSizeOf,
} from '../plugin/estudio/scripts/lib/animacao-medidas.mjs';
import { compared, learnApproved, learnRefused, standardsFor } from '../plugin/estudio/scripts/lib/animacao-padroes.mjs';
import {
  isDoubted, measuredPoints, measuredProblem, pointNumbersProblem, reaches, withHighlight, withReading,
} from '../plugin/estudio/scripts/lib/animacao-pontos.mjs';

after(cleanup);

const tamanho = { largura: 1920, altura: 1080 };
const { wide, high } = smallSizeOf(tamanho);
const FPS = 30;

// A small picture, `colourAt(x, y)` of each point in parts of the width and of the height.
function picture(colourAt) {
  const bytes = Buffer.alloc(wide * high * 3);
  for (let row = 0; row < high; row += 1) for (let column = 0; column < wide; column += 1) bytes.set(colourAt(column / wide, row / high), (row * wide + column) * 3);
  return bytes;
}
const grey = (value) => [value, value, value];
const isInside = ([left, top, width, height]) => (x, y) => x >= left && x < left + width && y >= top && y < top + height;
const byName = (measures) => Object.fromEntries(measures.map((measure) => [measure.parametro, measure]));
const measured = (pictures, more = {}) => byName(lightMeasures(pictures, {
  tamanho, segundos: pictures.map((_, index) => index / FPS), fps: FPS, isRealistic: true, ...more,
}));

test('the brightness, the burnt and the black area of a shot are read from its pictures', () => {
  const burnt = isInside([0, 0, 0.1, 1]);
  const light = measured([picture(() => grey(100)), picture((x, y) => (burnt(x, y) ? grey(255) : grey(0)))]);

  assert.equal(light['claridade.media'].valor, 62.8);
  assert.deepEqual([light['estouro.area'].valor, light['estouro.area'].segundo], [10, 1 / FPS]);
  assert.equal(light['preto.area'].valor, 90);
  assert.equal(measured([picture(() => [255, 0, 0])])['claridade.media'].valor, 54, 'green weighs the most and blue the least');
  assert.deepEqual(lightMeasures([], { tamanho, segundos: [], fps: FPS }), []);
});

test('white that lights up in place is told from white that runs across the picture', () => {
  const pictures = (whereAt) => Array.from({ length: 24 }, (_, index) => {
    const isWhite = isInside(whereAt(index));
    return picture((x, y) => (isWhite(x, y) ? grey(220) : grey(30)));
  });
  const inPlace = measured(pictures((index) => (index < 12 ? [0, 0, 0.02, 0.02] : [0.6, 0.4, 0.25, 0.2])))['branco.nasceNoLugar'];
  const running = measured(pictures((index) => [0.02 * Math.floor(index / 2), 0.4, 0.2, 0.2]))['branco.nasceNoLugar'];
  const still = measured(pictures(() => [0.3, 0.4, 0.25, 0.2]))['branco.nasceNoLugar'];

  assert.ok(inPlace.valor > 50, `${inPlace.valor}`);
  assert.equal(inPlace.onde, 'a meia altura, à direita');
  assert.ok(Math.abs(inPlace.segundo - 0.2) <= 0.25, `${inPlace.segundo}`);
  assert.equal(running.valor, 0);
  assert.equal(still.valor, 0);
  assert.equal(measured(pictures(() => [0, 0, 1, 1]), { isRealistic: false })['branco.nasceNoLugar'], undefined);

  const entering = measured(pictures((index) => [0.007 * index - 0.2, 0.4, 0.2, 0.2]))['branco.nasceNoLugar'];
  assert.equal(entering.valor, 0, 'a white hull that comes in from the side was not born there');
  const dawning = measured(Array.from({ length: 24 }, (_, index) => picture(() => grey(144 + Math.floor(index / 2)))))['branco.nasceNoLugar'];
  assert.equal(dawning.valor, 0, 'a sky that gets light little by little is no foam');
});

test('a highlight is measured against what is beside it, by the name Blender found or by its place', () => {
  const box = [0.4, 0.4, 0.1, 0.1];
  const shown = picture((x, y) => {
    if (isInside(box)(x, y)) return rgbOf('#B3261E');
    return x < 0.5 ? rgbOf('#586E71') : grey(250);
  });
  const [cellsWide, cellsHigh] = gridOf(tamanho);
  const cell = (at) => [((at % cellsWide) + 0.5) / cellsWide, (Math.floor(at / cellsWide) + 0.5) / cellsHigh];
  const mascara = Array.from({ length: cellsWide * cellsHigh }, (_, at) => {
    if (isInside(box)(...cell(at))) return '1';
    return cell(at)[0] < 0.5 ? '2' : '0';
  }).join('');
  const measure = (one, mask = mascara) => highlightMeasure(shown, { segundo: 1, ...one }, { mascara: mask, tamanho });
  const expected = Math.round(colourDistance(rgbOf('#B3261E'), rgbOf('#586E71')) * 10) / 10;

  assert.equal(measure({ objeto: 'caixas', contra: 'mar' }).valor, expected);
  assert.equal(measure({ objeto: box, contra: [0, 0, 0.4, 1] }, null).valor, expected);
  assert.deepEqual([measure({ objeto: 'caixas', contra: 'mar' }).onde, measure({ objeto: 'caixas' }).onde], ['caixas contra mar', 'caixas']);
  assert.ok(measure({ objeto: 'caixas' }).valor > 26);
  assert.equal(measure({ objeto: ['caixa 1', 'caixa 2'] }).onde, 'caixa 1 e caixa 2');

  const hidden = measure({ objeto: 'caixas', contra: 'mar' }, '0'.repeat(mascara.length));
  assert.deepEqual([hidden.valor, hidden.motivo], [null, 'caixas não aparece neste segundo']);
  assert.equal(measure({ objeto: 'caixas', contra: 'mar' }, mascara.replaceAll('2', '0')).motivo, 'mar não aparece neste segundo');
  assert.equal(measure({ objeto: 'mar' }, '1'.repeat(mascara.length)).motivo, 'mar ocupa o quadro inteiro, sem nada ao lado');
});

test('the distance between two colours is the one the first standards were measured with', () => {
  const distance = (one, other) => Math.round(colourDistance(one, other));

  assert.equal(distance([88, 97, 103], [67, 76, 82]), 9, 'the concrete the Crítico could not tell from the hull');
  assert.equal(distance([133, 150, 160], [125, 144, 166]), 7);
  assert.equal(distance([107, 124, 133], [172, 188, 206]), 25);
});

test('the numbers Blender reads get the names of the standards', () => {
  const camera = [
    { quadro: 1, lente: 37, posicao: [0, -20, 0], distancia: 20, altura: 16.04, giro: 9 },
    { quadro: 61, lente: 37, posicao: [0, -18, 0], distancia: 18, altura: 16.04, giro: 9 },
  ];
  const seen = sceneMeasures({ camera, luz: { ceu: 0.74, exposicao: 0, sol: { energia: 3.3, altura: 40, disco: 3.4, cor: '#FFF1DC' } } }, FPS);

  assert.deepEqual(seen.map(({ parametro, valor, segundo }) => [parametro, valor, segundo]), [
    ['lente', 37, 0], ['distancia', 20, 0], ['distancia', 18, 2], ['altura', 16, 0], ['movimento', 5, undefined], ['luz.giroEmRelacaoACamera', 9, 0],
    ['sol.energia', 3.3, undefined], ['sol.altura', 40, undefined], ['sol.disco', 3.4, undefined], ['sol.cor', '#FFF1DC', undefined], ['ceu.forca', 0.74, undefined], ['exposicao', 0, undefined],
  ]);
  assert.deepEqual(sceneMeasures(undefined, FPS), []);
});

const STANDARDS = {
  padroes: [
    { parametro: 'claridade.media', contexto: { nivel: 'explicativa', luz: 'dia' }, unidade: '0 a 255', padrao: 114, faixaAprovada: [99, 119], reprovados: [], origem: [{ video: '04', cena: 36 }] },
    { parametro: 'claridade.media', contexto: { nivel: 'explicativa', luz: 'noite' }, unidade: '0 a 255', padrao: 63, faixaAprovada: [62, 64], reprovados: [{ valor: 104, codigo: 'luz', cena: 75 }], origem: [{ video: '04', cena: 12 }] },
    { parametro: 'destaque.contraste', contexto: { nivel: 'explicativa' }, unidade: 'delta E', padrao: 30, faixaAprovada: [26, 79], reprovados: [{ valor: 9, codigo: 'leitura', cena: 12 }, { valor: 25, codigo: 'leitura', cena: 75 }], origem: [] },
    { parametro: 'mar.cor', contexto: { nivel: 'explicativa' }, unidade: 'sRGB', padrao: '#586E71', faixaAprovada: null, reprovados: [{ valor: '#61798C', codigo: 'luz' }], origem: [] },
  ],
};

test('each measure is told from what was approved, what was refused and what nobody tried', () => {
  const night = { nivel: 'explicativa', luz: 'noite', plano: 'barco inteiro' };
  const situation = (parametro, valor, contexto = night) => compared(STANDARDS, contexto, [{ parametro, valor }])[0].situacao;

  assert.deepEqual([63, 64, 80, 104, 130, 20].map((valor) => situation('claridade.media', valor)), ['dentro', 'dentro', 'nunca-usado', 'reprovado', 'reprovado', 'nunca-usado']);
  assert.equal(situation('claridade.media', 104, { ...night, luz: 'dia' }), 'dentro', 'the light of the shot picks the standard');
  assert.deepEqual([30, 25.5, 25, 7].map((valor) => situation('destaque.contraste', valor)), ['dentro', 'nunca-usado', 'reprovado', 'reprovado']);
  assert.deepEqual(['#586E71', '#596F72', '#61798C', '#FF0000'].map((valor) => situation('mar.cor', valor)), ['dentro', 'dentro', 'reprovado', 'nunca-usado']);
  const twoColours = { padroes: [{ ...STANDARDS.padroes[3], origem: [{ valor: '#586E71' }, { valor: '#778899' }] }] };
  assert.equal(compared(twoColours, night, [{ parametro: 'mar.cor', valor: '#778899' }])[0].situacao, 'dentro');
  assert.equal(situation('lente', 37), undefined, 'a measure with no standard goes as it is');
  assert.equal(situation('claridade.media', 63, { nivel: 'realista', luz: 'noite' }), undefined);
  const refusedInside = { padroes: [{ ...STANDARDS.padroes[0], reprovados: [{ valor: 106, codigo: 'luz' }], origem: [{ valor: 112 }] }] };
  assert.deepEqual([106, 107, 109, 112].map((valor) => compared(refusedInside, { ...night, luz: 'dia' }, [{ parametro: 'claridade.media', valor }])[0].situacao), ['reprovado', 'reprovado', 'dentro', 'dentro']);
  assert.deepEqual(standardsFor(STANDARDS, { nivel: 'explicativa' }).length, 4, 'a shot that does not say its light yet sees them all');
  assert.deepEqual(standardsFor(STANDARDS, night).length, 3);
});

test('a grave point that can be measured has its value, its target and its unit', () => {
  const grave = (more) => pointNumbersProblem({ codigo: 'luz', ...more }, true);
  const numbersOf = { parametro: 'claridade.media', medido: 104, alvo: [60, 70], unidade: '0 a 255' };

  assert.match(grave({}), /needs its numbers: medido .* alvo .* unidade; or semMedida/);
  assert.equal(grave({ semMedida: 'a sombra não existe' }), null);
  assert.equal(grave(numbersOf), null);
  for (const codigo of ['leitura', 'fatos', 'fisica', 'geometria', 'material']) assert.equal(pointNumbersProblem({ codigo }, true), null, codigo);
  assert.equal(pointNumbersProblem({ codigo: 'luz' }, false), null, 'a light point may stay in words');
  assert.match(grave({ ...numbersOf, medido: '104' }), /medido must be what you measured/);
  assert.match(grave({ ...numbersOf, alvo: [70, 60] }), /alvo must be/);
  assert.match(grave({ ...numbersOf, alvo: [null, null] }), /alvo must be/);
  assert.match(grave({ ...numbersOf, alvo: '#FFFFFF' }), /alvo must be/);
  assert.match(grave({ ...numbersOf, unidade: undefined }), /unidade must name/);
  assert.match(grave({ ...numbersOf, medido: 65 }), /already answers alvo/);
  assert.match(grave({ medido: '#8C8C8C', alvo: [60, 70], unidade: 'sRGB' }), /alvo must be/, 'a colour never enters a range');
  assert.equal(grave({ medido: '#8C8C8C', alvo: '#F2F0EA', unidade: 'sRGB' }), null);

  assert.deepEqual([reaches(26, [26, null]), reaches(25.9, [26, null]), reaches(9, [null, 10]), reaches(24.9, 24), reaches(26, 24), reaches('#F2F0EA', '#F1F0EA')], [true, false, true, true, false, true]);
});

const highlight = (more) => ({
  parametro: 'destaque.contraste', segundo: 1, medido: 9, alvo: [26, null], unidade: 'delta E', ...more,
});

test('a point closes when the measure of the same thing enters the target', () => {
  const lens = [{ parametro: 'lente', valor: 37, segundo: 0 }, { parametro: 'lente', valor: 55, segundo: 2 }];
  const asked = (segundo) => measuredPoints([{
    parametro: 'lente', segundo, medido: 37, alvo: [50, 60], unidade: 'mm',
  }], lens);

  assert.deepEqual(asked(0.4), [{
    parametro: 'lente', segundo: 0.4, antes: 37, alvo: [50, 60], unidade: 'mm', agora: 37, fechado: false,
  }]);
  assert.equal(asked(1.6)[0].fechado, true, 'the measure nearest to its second');
  assert.deepEqual(measuredPoints([{ parametro: 'onda.altura', medido: 1, alvo: 2 }, { ponto: 'sem número' }], lens), []);
  assert.deepEqual(measuredPoints([{ parametro: 'mar.rugosidade', medido: 0.5, alvo: [0.1, 0.2] }], [{ parametro: 'mar.rugosidade', valor: 0.15, declarado: true }]), [], 'what the Animador wrote is no measure');
});

test('a point about one highlight is never answered by the measure of another', () => {
  const at = (segundo, valor, onde = 'caixas contra mar') => ({
    parametro: 'destaque.contraste', segundo, valor, onde,
  });
  const closed = (medidas, more) => measuredPoints([highlight(more)], medidas).map(({ agora, fechado }) => [agora, fechado]);

  assert.deepEqual(closed([at(1, null), at(3, 40)]), [[null, false]], 'one that is not seen any more is not cured');
  assert.deepEqual(closed([at(3, 40)]), [], 'a still of another second says nothing of it');
  const together = [at(1, 77.6), at(1, 0, 'concreto contra casco')];
  assert.deepEqual(closed(together, { onde: 'Concreto contra casco' }), [[0, false]]);
  assert.deepEqual(closed(together, { onde: 'no convés' }), [], 'with two at one second, words that name neither say nothing');
  const recorded = withHighlight(highlight({ onde: 'concreto contra casco' }), together);
  assert.deepEqual(closed([at(1, 77.6)], recorded), [], 'the one it was about left the file, and the other answers nothing');
  assert.deepEqual(closed([at(1.4, 30, 'concreto contra casco')], recorded), [[30, true]]);

  const problem = (point, medidas, before = []) => measuredProblem({ cena: 4, ...highlight(point) }, { medidas, before }, true);
  assert.equal(problem({ medido: 0, onde: 'concreto contra casco' }, together), null);
  assert.equal(problem({ segundo: 3, medido: 30, alvo: [40, null] }, [at(1, 12), at(3, 30)], [highlight()]), null, 'the 26 asked at 1 s was asked of another highlight');
  assert.match(problem({ medido: 30, alvo: [40, null] }, [at(1, 30)], [highlight()]), /that point is closed/);
});

test('the number of a point is the one the studio read', () => {
  const problem = (point, ...medidas) => measuredProblem({ cena: 4, unidade: 'x', ...point }, { medidas, before: [] }, true);
  const light = { parametro: 'claridade.media', valor: 65 };

  assert.match(problem({ parametro: 'claridade.media', medido: 90, alvo: [40, 50] }, light), /measured claridade.media 65 in this file and medido says 90/);
  assert.match(problem({ parametro: 'claridade.media', medido: 71, alvo: [60, 70] }, light), /which already answers alvo/);
  assert.match(problem({ parametro: 'branco.nasceNoLugar', medido: 1, alvo: 0 }, { parametro: 'branco.nasceNoLugar', valor: 0.2 }), /medido says 1/, 'a small number is held as closely as a large one');
  assert.equal(problem({ parametro: 'claridade.media', medido: 67, alvo: [40, 50] }, light), null);
  assert.equal(withReading({ parametro: 'claridade.media', medido: 67 }, [light]).medido, 65);
  assert.equal(withReading({ parametro: 'onda.altura', medido: 2 }, [light]).medido, 2);
});

const standardsFile = ({ video }) => path.join(video, '..', '..', 'padroes-3d.json');
const writeStandards = (prepared, content = STANDARDS) => fs.writeFileSync(standardsFile(prepared), JSON.stringify(content));
const standardsOf = (prepared) => JSON.parse(fs.readFileSync(standardsFile(prepared), 'utf8')).padroes;
const numbersOfShot = ({ dir }, cena) => runWithEnv({}, 'numeros-da-cena', dir, PROJETO, VIDEO, String(cena)).out;
const scriptWith = (prepared, cena, more) => write(prepared.video, scriptOf(cena), `def animar(palco): pass  # ${more}\n`);

test('no shot is drawn in motion before its numbers are written, and stills never wait for them', () => {
  const prepared = videoComAnimacoes();
  const blender = standInBlender();
  const draft = () => animar(prepared, blender, { cenas: [EXPLANATORY], rascunho: true });
  const problems = (content) => {
    writeNumbers(prepared, EXPLANATORY, content);
    return draft().problemas?.join('; ');
  };
  fs.rmSync(path.join(prepared.video, numbersFile(EXPLANATORY)));

  assert.deepEqual([draft().reason, draft().arquivo], ['numbers-not-written', numbersFile(EXPLANATORY)]);
  assert.equal(draw(prepared, blender, EXPLANATORY, { prova: true }).medidas.some(({ parametro }) => parametro === 'claridade.media'), true);
  assert.match(problems(numbers({ contexto: { luz: 'escuro', plano: 'x' } })), /contexto.luz must be one of/);
  assert.match(problems(numbers({ contexto: { luz: 'dia' } })), /contexto.plano must say/);
  assert.match(problems(numbers({ contexto: { luz: 'dia', plano: 'x', nivel: 'realista' } })), /nivel is not a field of contexto/);
  assert.match(problems(numbers({ destaques: [] })), /at least one thing the viewer has to see/);
  assert.match(problems(numbers({ destaques: [{ objeto: 'caixas', segundo: 9 }] })), /0 to 2/);
  assert.match(problems(numbers({ destaques: [{ objeto: [0.5, 0.5, 2, 1], segundo: 1 }] })), /in parts from 0 to 1/);
  assert.match(problems(numbers({ valores: [{ parametro: 'mar.rugosidade', valor: 'pouca', unidade: '0 a 1' }] })), /valores must list/);
  assert.match(problems(numbers({ destaque: [] })), /destaque is not one of its fields/);

  writeNumbers(prepared, REALISTIC, numbers({ destaques: [] }));
  assert.equal(animar(prepared, blender, { cenas: [REALISTIC], rascunho: true }).drawn, true, 'a realista shot may have none');
  writeNumbers(prepared, EXPLANATORY);
  assert.equal(draft().drawn, true);
});

test('a draft is measured beside the standards of the Projeto, and writing numbers leaves it judged', () => {
  const prepared = videoComAnimacoes();
  const blender = standInBlender();
  writeStandards(prepared);
  scriptWith(prepared, EXPLANATORY, 'claridade 63 destaque 70 60 60');
  writeNumbers(prepared, EXPLANATORY, numbers({ contexto: { luz: 'noite', plano: 'barco inteiro' }, valores: [{ parametro: 'mar.cor', valor: '#61798C', unidade: 'sRGB' }], motivos: { 'mar.cor': 'a água do canal é mais azul' } }));

  const { medidas } = draw(prepared, blender, EXPLANATORY, { rascunho: true });
  const found = byName(medidas);

  assert.deepEqual([found['claridade.media'].situacao, found['claridade.media'].padrao, found['claridade.media'].faixaAprovada], ['dentro', 63, [62, 64]]);
  assert.deepEqual([found['destaque.contraste'].situacao, found['destaque.contraste'].onde], ['reprovado', 'caixas contra mar']);
  assert.deepEqual([found['mar.cor'].situacao, found['mar.cor'].motivo], ['reprovado', 'a água do canal é mais azul']);
  assert.deepEqual([found.lente.valor, found.movimento.valor > 0, found['sol.cor'].valor], [37, true, '#FFF1DC']);
  assert.deepEqual(registroOf(prepared).rascunhos[0].medidas, medidas, 'the numbers stay with the drawing');

  const { medir } = blender.requests().at(-1).request;
  assert.deepEqual([medir.grade, medir.quadros, medir.destaques], [[160, 90], [1, 60], [{ quadro: 31, objeto: ['caixas'], contra: ['mar'] }]]);

  writeNumbers(prepared, EXPLANATORY, numbers({ motivos: { lente: 'outra' } }));
  assert.equal(animar(prepared, blender, { cenas: [EXPLANATORY], rascunho: true }).cenas[0].reaproveitada, true);
});

test('stills and rehearsals are measured at the seconds they show', () => {
  const prepared = videoComAnimacoes();
  const blender = standInBlender();
  const secondsOf = ({ medidas }) => medidas.filter(({ parametro }) => parametro === 'destaque.contraste').map(({ segundo }) => segundo);

  assert.deepEqual(secondsOf(draw(prepared, blender, EXPLANATORY, { prova: [0.2, 1] })), [1]);
  assert.deepEqual(secondsOf(draw(prepared, blender, EXPLANATORY, { prova: [0.2] })), [], 'the highlight is not in this still');
  assert.deepEqual(secondsOf(draw(prepared, blender, EXPLANATORY, { ensaio: [0.4, 1.4] })), [1]);
  assert.deepEqual(secondsOf(draw(prepared, blender, EXPLANATORY, { ensaio: [1.2, 1.9] })), []);

  writeNumbers(prepared, EXPLANATORY, numbers({ destaques: [{ objeto: 'caixas', segundo: 2 }] }));
  assert.deepEqual(secondsOf(draw(prepared, blender, EXPLANATORY, { ensaio: [1.4, 2] })), [2], 'the last frame of the shot is two after the last of the rehearsal');
});

const CONTRAST = { codigo: 'leitura', parametro: 'destaque.contraste', medido: 0, alvo: [26, null], unidade: 'delta E', segundo: 1, semMedida: undefined, ponto: 'as caixas somem no mar' };

test('the next draft says which points its measures close, and a closed point is not asked again', () => {
  const prepared = videoComAnimacoes();
  const blender = standInBlender();
  draw(prepared, blender, REALISTIC, { rascunho: true });
  const say = (more) => registrarCritica(prepared, critique(lastFileOf(prepared, REALISTIC, 'rascunho'), 'rascunho', 'fatos', [point(REALISTIC, { ...CONTRAST, ...more })]));

  assert.match(say({ medido: 15 }).message, /the studio measured destaque.contraste 0 in this file and medido says 15/);
  judge(prepared, REALISTIC, 'rascunho', [{ olhar: 'fatos', ...point(REALISTIC, CONTRAST) }]);

  evolve(prepared, REALISTIC);
  const [still] = draw(prepared, blender, REALISTIC, { prova: [1] }).pontos;
  assert.deepEqual([still.antes, still.alvo, still.agora, still.fechado], [0, [26, null], 0, false]);

  draw(prepared, blender, REALISTIC, { rascunho: true });
  assert.deepEqual(standingOf(prepared, REALISTIC).pontosAbertos.map(({ parametro, fechado }) => [parametro, fechado]), [['destaque.contraste', false]]);
  assert.equal(say({}).recorded, true, 'it is still open, so it may be said again');

  scriptWith(prepared, REALISTIC, 'destaque 200 30 30');
  const drawn = draw(prepared, blender, REALISTIC, { rascunho: true });
  assert.deepEqual(drawn.pontos.map(({ fechado }) => fechado), [true]);
  assert.equal(standingOf(prepared, REALISTIC).pontosAbertos, undefined);
  const { agora } = drawn.pontos[0];
  assert.match(say({ medido: agora, alvo: [agora + 20, null] }).message, /inside the \[26,null\] that was asked before, so that point is closed/);
  assert.equal(say({ parametro: undefined, medido: undefined, alvo: undefined, unidade: undefined, ponto: 'não se entende o que são' }).recorded, true, 'what has no measure stays in words');
});

test('only a clip that enters the Plano gives its values to the standards, and a refused value is kept apart', () => {
  const prepared = videoComAnimacoes();
  const blender = standInBlender();
  writeStandards(prepared);
  const contexto = { luz: 'dia', plano: 'barco inteiro' };
  writeNumbers(prepared, EXPLANATORY, numbers({ contexto, valores: [{ parametro: 'casco.rugosidade', valor: 0.48, unidade: '0 a 1' }] }));
  scriptWith(prepared, EXPLANATORY, 'claridade 130');
  draw(prepared, blender, EXPLANATORY, { rascunho: true });
  judge(prepared, EXPLANATORY, 'rascunho', [{ olhar: 'fatos', ...point(EXPLANATORY, { codigo: 'luz', parametro: 'claridade.media', medido: 130, alvo: [99, 119], unidade: '0 a 255', semMedida: undefined, ponto: 'parecia estourado' }) }]);

  const [refused] = standardsOf(prepared)[0].reprovados;
  assert.deepEqual([refused.valor, refused.codigo, refused.video, refused.cena, refused.palavras], [130, 'luz', VIDEO, EXPLANATORY, 'parecia estourado']);
  assert.deepEqual(standardsOf(prepared)[0].faixaAprovada, [99, 119]);

  scriptWith(prepared, EXPLANATORY, 'claridade 95 destaque 200 30 30');
  draw(prepared, blender, EXPLANATORY, { rascunho: true });
  const clip = draw(prepared, blender, EXPLANATORY);
  assert.equal(standardsOf(prepared).length, STANDARDS.padroes.length, 'a clip nobody judged teaches nothing');
  judge(prepared, EXPLANATORY, 'clipe', [{ olhar: 'fatos', ...point(EXPLANATORY, { peso: 'enfraquece', codigo: 'camera', parametro: 'lente', medido: 37, alvo: [50, 60], unidade: 'mm', semMedida: undefined }) }]);
  const received = receber(prepared, { [EXPLANATORY]: clip.arquivo });

  assert.deepEqual([received.received, received.padroes[0].cena, received.padroes[0].novos.includes('casco.rugosidade')], [true, EXPLANATORY, true]);
  const learned = (parametro) => standardsOf(prepared).find((entry) => entry.parametro === parametro);
  const [brightness] = standardsOf(prepared);
  assert.deepEqual([brightness.faixaAprovada, brightness.padrao, brightness.origem.length], [[brightness.origem[1].valor, 119], 114, 2], 'the value somebody chose stays');
  assert.deepEqual([learned('casco.rugosidade').contexto, learned('casco.rugosidade').padrao, learned('casco.rugosidade').faixaAprovada], [{ nivel: 'explicativa', luz: 'dia' }, 0.48, [0.48, 0.48]]);
  assert.deepEqual([learned('distancia').contexto, learned('distancia').faixaAprovada, learned('distancia').padrao], [{ nivel: 'explicativa', plano: 'barco inteiro' }, [18, 20], 19]);
  assert.equal(learned('lente'), undefined, 'a value with a point still on it is no standard');
  assert.deepEqual(andamento(prepared).cenas[1].proximoPasso, 'pronta');
});

const DAY = { nivel: 'explicativa', luz: 'dia', plano: 'barco inteiro' };
const brightness = (valor) => ({ parametro: 'claridade.media', valor, unidade: '0 a 255' });
const learn = ({ video }, contexto, medidas, cena = EXPLANATORY) => learnApproved(video, { contexto, medidas }, { video: VIDEO, cena });

test('a clip that takes the place of another takes the place of its values, and what was written by hand stays', () => {
  const prepared = videoComAnimacoes();
  learn(prepared, DAY, [brightness(41)]);
  learn(prepared, DAY, [brightness(115)]);
  const [learned] = standardsOf(prepared);
  assert.deepEqual([learned.faixaAprovada, learned.padrao, learned.origem.length], [[115, 115], 115, 1], 'the value she complained about is approved no more');

  learn(prepared, DAY, [brightness(105)], REALISTIC);
  assert.deepEqual([standardsOf(prepared)[0].faixaAprovada, standardsOf(prepared)[0].padrao], [[105, 115], 110]);

  writeStandards(prepared, { padroes: [{ parametro: 'claridade.media', contexto: { nivel: 'explicativa' }, unidade: '0 a 255', padrao: 114, faixaAprovada: [99, 119], reprovados: null }] });
  learn(prepared, DAY, [brightness(60)]);
  learn(prepared, DAY, [brightness(125)]);
  const [chosen] = standardsOf(prepared);
  assert.deepEqual([standardsOf(prepared).length, chosen.padrao, chosen.faixaAprovada, chosen.escolhido], [1, 114, [99, 125], { padrao: 114, faixaAprovada: [99, 119] }]);

  writeStandards(prepared, { padroes: [{ parametro: 'claridade.media', contexto: { nivel: 'explicativa' }, padrao: 114, faixaAprovada: [99, 119], origem: [{ video: VIDEO, cena: EXPLANATORY, valor: 114 }] }] });
  learn(prepared, DAY, [brightness(130)]);
  assert.deepEqual([standardsOf(prepared)[0].padrao, standardsOf(prepared)[0].faixaAprovada], [114, [99, 130]], 'a range wider than its shots was written by hand');

  learn(prepared, DAY, []);
  assert.deepEqual(standardsOf(prepared)[0].faixaAprovada, [99, 119], 'a clip with nothing to teach takes away what the one before it taught');
});

test('the values of shots of different light, framing or subject never share a standard', () => {
  const prepared = videoComAnimacoes();
  const rough = (valor) => ({ parametro: 'mar.rugosidade', valor, unidade: '0 a 1', declarado: true });
  learn(prepared, DAY, [rough(0.05)], 2);
  learn(prepared, { ...DAY, assunto: 'mar agitado' }, [rough(0.6)], 3);
  learn(prepared, { ...DAY, assunto: 'mar calmo' }, [rough(0.1)], 4);
  assert.deepEqual(standardsOf(prepared).map(({ contexto, faixaAprovada }) => [contexto.assunto, faixaAprovada]), [[undefined, [0.05, 0.05]], ['mar agitado', [0.6, 0.6]], ['mar calmo', [0.1, 0.1]]]);

  learnRefused(prepared.video, { nivel: 'explicativa' }, [{ parametro: 'claridade.media', medido: 104, codigo: 'luz', ponto: 'claro demais' }], { video: VIDEO, cena: 4 });
  assert.equal(standardsOf(prepared).length, 3, 'a drawing that never said its light teaches nothing');
});

test('a point with no measure puts in doubt what it may be about', () => {
  const doubted = (codigo, medida, parametro) => isDoubted(medida, [{ codigo, parametro }]);

  assert.deepEqual(['claridade.media', 'sol.energia', 'lente', 'destaque.contraste'].map((parametro) => doubted('luz', { parametro })), [true, true, false, false]);
  assert.deepEqual([doubted('material', { parametro: 'mar.rugosidade', declarado: true }), doubted('camera', { parametro: 'mar.rugosidade', declarado: true })], [true, false]);
  assert.deepEqual([doubted('luz', { parametro: 'sol.energia' }, 'claridade.media'), doubted('luz', { parametro: 'claridade.media' }, 'claridade.media')], [false, true], 'one that names its measure is of that measure alone');
});

test('a clip let through with a grave point after the last round teaches nothing', () => {
  const prepared = videoComAnimacoes();
  const blender = standInBlender();
  const grave = { olhar: 'fatos', ...point(EXPLANATORY, { codigo: 'composicao', semMedida: 'a cena está vazia' }) };
  draw(prepared, blender, EXPLANATORY, { rascunho: true });
  let next = judge(prepared, EXPLANATORY, 'rascunho', [grave]);
  for (let round = 0; next.proximoPasso === 'nova-execucao' && round < 9; round += 1) {
    evolve(prepared, EXPLANATORY);
    draw(prepared, blender, EXPLANATORY, { rascunho: true });
    draw(prepared, blender, EXPLANATORY);
    next = judge(prepared, EXPLANATORY, 'clipe', [grave]);
  }
  assert.deepEqual([next.proximoPasso, next.ressalvas.length], ['receber', 1]);
  const received = receber(prepared, { [EXPLANATORY]: next.arquivo });
  assert.deepEqual([received.received, received.padroes, fs.existsSync(standardsFile(prepared))], [true, undefined, false]);
});

test('the Crítico is not kept waiting for a point nothing could have cured, or for a light one', () => {
  const prepared = videoComAnimacoes();
  const blender = standInBlender();
  const dark = { olhar: 'luz', ...point(REALISTIC, { peso: 'enfraquece', parametro: 'claridade.media', medido: 100, alvo: [80, 90], unidade: '0 a 255', semMedida: undefined }) };
  scriptWith(prepared, REALISTIC, 'claridade 100');
  draw(prepared, blender, REALISTIC, { rascunho: true });
  judge(prepared, REALISTIC, 'rascunho', [dark]);
  scriptWith(prepared, REALISTIC, 'claridade 100, de novo');
  draw(prepared, blender, REALISTIC, { rascunho: true });
  assert.equal(standingOf(prepared, REALISTIC).pontosAbertos, undefined, 'a light point holds nobody back');
  judge(prepared, REALISTIC, 'rascunho', [dark]);

  const clip = draw(prepared, blender, REALISTIC);
  assert.equal(clip.pontos, undefined, 'the clip comes from the scripts of the draft that was approved');
  assert.deepEqual([standingOf(prepared, REALISTIC).proximoPasso, standingOf(prepared, REALISTIC).pontosAbertos], ['criticar-clipe', undefined]);
});

test('what is corrected in the numbers of a shot counts at once, and what has no measure is named', () => {
  const prepared = videoComAnimacoes();
  const blender = standInBlender();
  writeStandards(prepared);
  scriptWith(prepared, EXPLANATORY, 'claridade 115');
  writeNumbers(prepared, EXPLANATORY, numbers({ contexto: { luz: 'noite', plano: 'barco inteiro' } }));
  const light = ({ medidas }) => byName(medidas)['claridade.media'];
  assert.equal(light(draw(prepared, blender, EXPLANATORY, { rascunho: true })).situacao, 'reprovado');

  writeNumbers(prepared, EXPLANATORY, numbers({ destaques: [{ objeto: 'escada', segundo: 1.5 }] }));
  const again = draw(prepared, blender, EXPLANATORY, { rascunho: true });
  assert.deepEqual([again.reaproveitada, light(again).situacao], [true, 'dentro']);
  assert.match(again.aviso, /no measure of escada \(1.5 s\): a still of that second/);
  assert.equal(numbersOfShot(prepared, EXPLANATORY).aviso, again.aviso);
  assert.equal(numbersOfShot(prepared, EXPLANATORY).contexto.luz, 'dia');

  writeNumbers(prepared, EXPLANATORY, numbers({ valores: [{ parametro: 'mar.cor', valor: '#61798C', unidade: 'sRGB' }] }));
  const color = numbersOfShot(prepared, EXPLANATORY).medidas.filter(({ parametro }) => parametro === 'mar.cor');
  assert.deepEqual(color.map(({ valor, situacao, declarado }) => [valor, situacao, declarado]), [['#61798C', 'reprovado', true]]);
  judge(prepared, EXPLANATORY, 'rascunho', [{ olhar: 'fatos', ...point(EXPLANATORY, { codigo: 'luz', parametro: 'claridade.media', medido: light(again).valor, alvo: [60, 70], unidade: '0 a 255', semMedida: undefined }) }]);
  assert.deepEqual(standardsOf(prepared).slice(0, 2).map(({ contexto, reprovados }) => [contexto.luz, reprovados.length]), [['dia', 1], ['noite', 1]], 'the refused value goes to the light the file says now');
});

test('numeros-da-cena gives the standards of the shot, what is missing and what the last drawing measured', () => {
  const prepared = videoComAnimacoes();
  const blender = standInBlender();
  fs.rmSync(path.join(prepared.video, numbersFile(EXPLANATORY)));

  const none = numbersOfShot(prepared, EXPLANATORY);
  assert.deepEqual([none.checked, none.padroes, none.numeros.falta.length, none.medidas], [true, [], 1, undefined]);

  writeStandards(prepared);
  assert.equal(numbersOfShot(prepared, EXPLANATORY).padroes.length, 4);
  writeNumbers(prepared, EXPLANATORY);
  draw(prepared, blender, EXPLANATORY, { rascunho: true });
  const shown = numbersOfShot(prepared, EXPLANATORY);
  assert.deepEqual(shown.padroes.map(({ parametro }) => parametro), ['claridade.media', 'destaque.contraste', 'mar.cor']);
  assert.deepEqual(shown.padroes[1].reprovados, [9, 25]);
  assert.deepEqual([shown.desenho, shown.medidas.length > 10, shown.pontos], [lastFileOf(prepared, EXPLANATORY, 'rascunho'), true, []]);

  judge(prepared, EXPLANATORY, 'rascunho', [{ olhar: 'fatos', ...point(EXPLANATORY, CONTRAST) }]);
  assert.deepEqual(numbersOfShot(prepared, EXPLANATORY).pontos.map(({ antes, alvo, fechado }) => [antes, alvo, fechado]), [[0, [26, null], false]], 'what was said of the last drawing is what comes next to cure');

  assert.equal(numbersOfShot(prepared, 1).reason, 'not-animacao-shot');
  fs.writeFileSync(standardsFile(prepared), '{"padroes": 3}');
  assert.equal(numbersOfShot(prepared, EXPLANATORY).reason, 'invalid-padroes');
  reachClip(prepared, blender, REALISTIC);
  assert.equal(fs.readFileSync(standardsFile(prepared), 'utf8'), '{"padroes": 3}', 'a damaged file is never written over');
});
