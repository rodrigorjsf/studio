import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  APOSTAS_NA_LISTA_MAX, FRASE_MAX_PALAVRAS, FRASE_MIN_PALAVRAS, TITULO_MAX_CARACTERES, TITULOS_POR_APOSTA_MAX, TITULOS_POR_APOSTA_MIN,
} from '../plugin/estudio/scripts/lib/limites.mjs';
import {
  canalAprovado, cleanup, projetoDir, run,
} from './support/narrado.mjs';
import { pluginText, sectionOf } from './support/shipped.mjs';
import {
  APOSTA, documento, ESCOLHA, FONTES, json, NICHO, PROJETO, videoEm, videoEmIdeia,
} from './support/tema.mjs';

after(cleanup);

const escolher = (dir, escolha, video = 'Pompeia') => run('escolher-tema', dir, PROJETO, video, json(escolha)).out;
const comAposta = (parte) => ({ ...ESCOLHA, aposta: { ...APOSTA, ...parte } });
const semParte = (parte) => {
  const { [parte]: omitted, ...resto } = APOSTA;
  return { ...ESCOLHA, aposta: resto };
};
const palavras = (quantas) => Array.from({ length: quantas }, (_, i) => `palavra${i}`).join(' ');
const tituloDe = (caracteres) => 'a'.repeat(caracteres);

function assertRefusedByName(dir, escolha, name) {
  const before = documento(dir, 'Pompeia');
  const out = escolher(dir, escolha);
  assert.equal(out.chosen, false, json(escolha.aposta));
  assert.equal(out.reason, 'invalid-input', json(escolha.aposta));
  assert.ok(out.message.includes(name), `${name}: ${out.message}`);
  assert.equal(documento(dir, 'Pompeia'), before);
  assert.equal(videoEm(dir, 'Pompeia').status, 'Ideia');
}

test('choosing a topic with an Aposta moves the Vídeo to Pesquisa and answers with the four parts of the Aposta', () => {
  const dir = videoEmIdeia();
  const out = escolher(dir, ESCOLHA);
  assert.deepEqual([out.chosen, out.status, out.aposta], [true, 'Pesquisa', APOSTA]);
  assert.deepEqual(run('estado', dir).out.errors, []);
});

test('the Vídeo keeps the Aposta in its record and the channel history returns it', () => {
  const dir = videoEmIdeia();
  escolher(dir, ESCOLHA);
  const record = documento(dir, 'Pompeia');
  assert.ok(record.includes(APOSTA.promessa), 'the promise is not in the Vídeo document');
  for (const titulo of APOSTA.titulos) assert.ok(record.includes(titulo), `the title ${titulo} is not in the Vídeo document`);
  const [entry] = run('historico', dir, PROJETO).out.videos;
  assert.deepEqual(entry.aposta, APOSTA);
});

test('the topic Gate refuses an Aposta that is missing, or is not an object, by the name aposta, and changes nothing', () => {
  const dir = videoEmIdeia();
  const { aposta, ...semAposta } = ESCOLHA;
  for (const escolha of [semAposta, { ...ESCOLHA, aposta: null }, { ...ESCOLHA, aposta: 'uma promessa' }, { ...ESCOLHA, aposta: [APOSTA] }]) {
    assertRefusedByName(dir, escolha, 'aposta');
  }
});

for (const [name, parte, field] of [
  ['no promise', undefined, 'aposta.promessa'],
  ['a promise on two lines', 'primeira\nsegunda', 'aposta.promessa'],
  ['an empty promise', '  ', 'aposta.promessa'],
  ['a promise that is not text', 42, 'aposta.promessa'],
]) {
  test(`the topic Gate refuses ${name} by its field and changes nothing`, () => {
    const dir = videoEmIdeia();
    assertRefusedByName(dir, parte === undefined ? semParte('promessa') : comAposta({ promessa: parte }), field);
  });
}

for (const [name, titulos] of [
  ['no titles', undefined],
  ['a single title', ['Só um título']],
  ['four titles', ['Um título', 'Outro título', 'Mais um título', 'E ainda outro título']],
  ['titles that are not a list', 'Um título, Outro título'],
  ['an empty list of titles', []],
  ['a title that is not text', ['Um título', 7]],
  ['a title on two lines', ['Um título', 'duas\nlinhas']],
]) {
  test(`the topic Gate refuses ${name} by its field and changes nothing`, () => {
    const dir = videoEmIdeia();
    assertRefusedByName(dir, titulos === undefined ? semParte('titulos') : comAposta({ titulos }), 'aposta.titulos');
  });
}

for (const [name, parte, field] of [
  ['no phrase', undefined, 'aposta.frase'],
  ['an empty phrase', '', 'aposta.frase'],
  ['a phrase on two lines', 'Eles\nsabiam?', 'aposta.frase'],
]) {
  test(`the topic Gate refuses ${name} by its field and changes nothing`, () => {
    const dir = videoEmIdeia();
    assertRefusedByName(dir, parte === undefined ? semParte('frase') : comAposta({ frase: parte }), field);
  });
}

for (const [name, parte, field] of [
  ['no scene', undefined, 'aposta.cena'],
  ['an empty scene', '', 'aposta.cena'],
  ['a scene on two lines', 'um morador\nolhando o vulcão', 'aposta.cena'],
]) {
  test(`the topic Gate refuses ${name} by its field and changes nothing`, () => {
    const dir = videoEmIdeia();
    assertRefusedByName(dir, parte === undefined ? semParte('cena') : comAposta({ cena: parte }), field);
  });
}

test('the topic Gate refuses a part of the Aposta that is not one of its four, by name', () => {
  const dir = videoEmIdeia();
  assertRefusedByName(dir, comAposta({ descricao: 'texto longo' }), 'aposta.descricao');
});

test('a title over YouTube\'s 100 characters is refused, 100 are accepted, and the count is of characters, not of bytes', () => {
  assert.equal(TITULO_MAX_CARACTERES, 100);
  const dir = videoEmIdeia();
  assertRefusedByName(dir, comAposta({ titulos: [tituloDe(TITULO_MAX_CARACTERES + 1), 'Outro título'] }), 'aposta.titulos');
  assertRefusedByName(dir, comAposta({ titulos: ['Um título', tituloDe(TITULO_MAX_CARACTERES + 1)] }), 'aposta.titulos');
  const accented = 'é'.repeat(TITULO_MAX_CARACTERES);
  const out = escolher(dir, comAposta({ titulos: [tituloDe(TITULO_MAX_CARACTERES), accented] }));
  assert.deepEqual([out.chosen, out.aposta.titulos], [true, [tituloDe(TITULO_MAX_CARACTERES), accented]]);
});

test('the refusal of a title or a phrase says which one is wrong and how', () => {
  const dir = videoEmIdeia();
  const messageOf = (aposta) => escolher(dir, { ...ESCOLHA, aposta: { ...APOSTA, ...aposta } }).message;
  assert.match(messageOf({ titulos: ['Um título', tituloDe(TITULO_MAX_CARACTERES + 1)] }), /^aposta\.titulos title 2 has 101 characters/);
  assert.match(messageOf({ titulos: ['Um título', 'Outro título', 'Mais um', 'E mais um'] }), /^aposta\.titulos is a list of 4 /);
  assert.match(messageOf({ titulos: ['Um título', 'um TITULO'] }), /^aposta\.titulos title 1 is equal to another title/);
  assert.match(messageOf({ frase: palavras(FRASE_MAX_PALAVRAS + 1) }), /^aposta\.frase is 5 words long /);
});

test('two equal titles are refused, whatever the case, the accents or the punctuation', () => {
  const dir = videoEmIdeia();
  for (const titulos of [
    ['O último dia de Pompeia', 'O último dia de Pompeia'],
    ['O último dia de Pompeia', 'o ULTIMO dia de pompeia'],
    ['O último dia de Pompeia', 'O último dia de Pompeia!'],
    ['Um título', 'Outro título', '  Um título  '],
  ]) assertRefusedByName(dir, comAposta({ titulos }), 'aposta.titulos');
});

test('two or three different titles are accepted', () => {
  assert.deepEqual([TITULOS_POR_APOSTA_MIN, TITULOS_POR_APOSTA_MAX], [2, 3]);
  const dir = videoEmIdeia();
  const tres = ['O último dia de Pompeia', 'Pompeia: o aviso ignorado', 'Quem ficou em Pompeia e por quê'];
  const out = escolher(dir, comAposta({ titulos: tres }));
  assert.deepEqual([out.chosen, out.aposta.titulos], [true, tres]);
});

for (const [name, frase] of [
  ['one word', 'Pompeia'],
  ['five words', palavras(FRASE_MAX_PALAVRAS + 1)],
  ['a dash that stands for a word', 'Pompeia —'],
]) {
  test(`a phrase of ${name} is refused by its field and changes nothing`, () => {
    const dir = videoEmIdeia();
    assertRefusedByName(dir, comAposta({ frase }), 'aposta.frase');
  });
}

test('a phrase of two to four words is accepted, the limits being the ones named with the other limits', () => {
  assert.deepEqual([FRASE_MIN_PALAVRAS, FRASE_MAX_PALAVRAS], [2, 4]);
  const dir = videoEmIdeia();
  for (const [video, frase] of [['Pompeia', palavras(FRASE_MIN_PALAVRAS)], ['Titanic', palavras(FRASE_MAX_PALAVRAS)], ['Chernobyl', 'Eles sabiam? Quem avisou']]) {
    if (video !== 'Pompeia') videoEmIdeia(video, dir);
    const out = escolher(dir, { ...comAposta({ frase }), tema: `Tema ${video}` }, video);
    assert.deepEqual([out.chosen, out.aposta.frase], [true, frase], video);
  }
});

test('a phrase equal to one of the titles is refused, whatever the case and the punctuation', () => {
  const dir = videoEmIdeia();
  for (const [titulos, frase] of [
    [['Eles sabiam?', 'Pompeia: o aviso ignorado'], 'Eles sabiam?'],
    [['Eles sabiam?', 'Pompeia: o aviso ignorado'], 'eles SABIAM'],
    [['O último dia de Pompeia', 'Quem avisou Pompeia'], 'QUEM AVISOU, POMPEIA!'],
  ]) assertRefusedByName(dir, comAposta({ titulos, frase }), 'aposta.frase');
});

test('the niche class, the sources and the covered topic are judged beside the Aposta as before', () => {
  const dir = videoEmIdeia();
  const fora = { ...ESCOLHA, nicho: 'fora', nichoMotivo: 'Outro assunto.' };
  assert.equal(escolher(dir, fora).reason, 'outside-niche');
  assert.equal(escolher(dir, { ...fora, nichoConfirmado: true }).chosen, true);
  const semFontes = escolher(videoEmIdeia('Titanic', dir), { ...ESCOLHA, tema: 'O naufrágio do Titanic', fontes: [FONTES[0]] }, 'Titanic');
  assert.equal(semFontes.reason, 'not-documented');
});

test('a Vídeo sent back to Ideia that chooses again keeps only the new Aposta', () => {
  const dir = videoEmIdeia();
  escolher(dir, ESCOLHA);
  run('registrar-video', dir, PROJETO, 'Pompeia', json({ status: 'Ideia' }));
  const nova = {
    promessa: 'Você vai ver por que a última carta de Plínio mudou o que se sabe sobre Pompeia.',
    titulos: ['A carta de Plínio, o Jovem', 'O que Plínio viu de Miseno', 'Plínio, testemunha de Pompeia'],
    frase: 'A carta que sobreviveu',
    cena: 'Uma carta de pergaminho aberta sobre uma mesa, com a baía de Nápoles ao fundo.',
  };
  const out = escolher(dir, { ...ESCOLHA, aposta: nova });
  assert.deepEqual(out.aposta, nova);
  assert.deepEqual(run('historico', dir, PROJETO).out.videos[0].aposta, nova);
  assert.ok(!documento(dir, 'Pompeia').includes(APOSTA.promessa));
});

function canalComVideoAntigo() {
  const dir = canalAprovado();
  assert.equal(run('novo-video', dir, PROJETO, 'Titanic').out.created, true);
  const registro = run('registrar-video', dir, PROJETO, 'Titanic', json({
    status: 'Roteiro', tema: 'O naufrágio do Titanic', foco: 'O rádio que ninguém ouviu', fontes: FONTES, ...NICHO,
  })).out;
  assert.equal(registro.recorded, true);
  return dir;
}

test('a Vídeo from before the Aposta reads without an error, has no Aposta in the history and goes on without being asked for one', () => {
  const dir = canalComVideoAntigo();
  assert.deepEqual(run('estado', dir).out.errors, []);
  const [entry] = run('historico', dir, PROJETO).out.videos;
  assert.equal(entry.aposta, null);
  const moved = run('registrar-video', dir, PROJETO, 'Titanic', json({ status: 'Narração' })).out;
  assert.deepEqual([moved.recorded, moved.status], [true, 'Narração']);
  assert.deepEqual(run('estado', dir).out.errors, []);
});

test('the Aposta cannot be written through registrar-video, which keeps no part of it', () => {
  const dir = videoEmIdeia();
  for (const key of ['promessa', 'titulos', 'frase', 'cena', 'aposta']) {
    const out = run('registrar-video', dir, PROJETO, 'Pompeia', json({ [key]: APOSTA[key] ?? APOSTA })).out;
    assert.equal(out.recorded, false, key);
    assert.equal(out.reason, 'invalid-record', key);
  }
});

test('an Aposta damaged in the Vídeo document is reported by estado with the field, and the history reads it as none', () => {
  const dir = videoEmIdeia();
  escolher(dir, ESCOLHA);
  const file = path.join(projetoDir(dir, PROJETO), 'videos', 'Pompeia', 'video.md');
  const text = fs.readFileSync(file, 'utf8');
  const titulos = APOSTA.titulos.map((titulo) => `  - ${titulo}`).join('\n');
  assert.ok(text.replace(/\r\n/g, '\n').includes(`titulos:\n${titulos}\n`));
  fs.writeFileSync(file, text.replace(/\r\n/g, '\n').replace(titulos, `${titulos}\n  - Um terceiro\n  - Um quarto`));
  const { errors } = run('estado', dir).out;
  assert.equal(errors.length, 1);
  assert.match(errors[0].message, /^titulos /);
  assert.equal(run('historico', dir, PROJETO).out.videos[0].aposta, null);
});

test('with Autonomia alta the automatic approval of the topic takes the Aposta of her choice and refuses a choice without one', () => {
  const dir = videoEmIdeia();
  const perfil = path.join(dir, 'perfil.md');
  fs.writeFileSync(perfil, fs.readFileSync(perfil, 'utf8').replace(/^autonomia: .*$/m, 'autonomia: alta'));
  const decisao = 'Escolhi Pompeia pela promessa mais clara; a alternativa era o Titanic.';
  const { aposta, ...semAposta } = ESCOLHA;
  const refused = run('aprovar-automatico', dir, PROJETO, 'Pompeia', 'tema', json({ escolha: semAposta, decisao })).out;
  assert.deepEqual([refused.approved, refused.reason], [false, 'invalid-input']);
  assert.match(refused.message, /aposta/);
  assert.equal(videoEm(dir, 'Pompeia').status, 'Ideia');
  const approved = run('aprovar-automatico', dir, PROJETO, 'Pompeia', 'tema', json({ escolha: ESCOLHA, decisao })).out;
  assert.deepEqual([approved.approved, approved.aposta], [true, APOSTA]);
});

const checkApostas = (dir, list) => run('conferir-apostas', dir, json(list)).out;
const entrada = (tema, aposta = APOSTA) => ({ tema, foco: 'O ângulo do tema', aposta });

test('the limit of Apostas on the shortlist is named with the other limits and is three', () => {
  assert.equal(APOSTAS_NA_LISTA_MAX, 3);
  assert.match(pluginText('scripts', 'lib', 'limites.mjs'), /APOSTAS_NA_LISTA_MAX = 3;/);
});

test('conferir-apostas accepts one to three Apostas and says which of them the Gate may show', () => {
  const dir = videoEmIdeia();
  for (const quantas of [1, 2, 3]) {
    const list = Array.from({ length: quantas }, (_, i) => entrada(`Tema ${i}`));
    const out = checkApostas(dir, list);
    assert.deepEqual([out.checked, out.pronto, out.maximo], [true, true, APOSTAS_NA_LISTA_MAX], `${quantas}`);
    assert.deepEqual(out.apostas.map(({ tema, valida }) => [tema, valida]), list.map(({ tema }) => [tema, true]));
  }
});

test('conferir-apostas refuses a fourth Aposta, naming the limit, and an empty or badly formed list', () => {
  const dir = videoEmIdeia();
  const quatro = Array.from({ length: APOSTAS_NA_LISTA_MAX + 1 }, (_, i) => entrada(`Tema ${i}`));
  const tooMany = checkApostas(dir, quatro);
  assert.deepEqual([tooMany.checked, tooMany.reason, tooMany.maximo, tooMany.recebidas], [false, 'too-many-apostas', APOSTAS_NA_LISTA_MAX, 4]);
  for (const input of ['not json', '{}', '[]', '["Pompeia"]', json([{ aposta: APOSTA }]), json([{ tema: 'Pompeia', aposta: APOSTA, status: 'Pesquisa' }])]) {
    const out = run('conferir-apostas', dir, input).out;
    assert.deepEqual([out.checked, out.reason], [false, 'invalid-input'], input);
    assert.equal(typeof out.message, 'string', input);
  }
});

test('conferir-apostas judges each Aposta by the rules of the topic Gate and says what is wrong with each one that fails', () => {
  const dir = videoEmIdeia();
  const out = checkApostas(dir, [
    entrada('Pompeia'),
    entrada('Titanic', { ...APOSTA, titulos: ['Só um'] }),
    entrada('Chernobyl', { ...APOSTA, frase: 'Eles' }),
  ]);
  assert.deepEqual([out.checked, out.pronto], [true, false]);
  assert.deepEqual(out.apostas.map(({ valida }) => valida), [true, false, false]);
  assert.equal(out.apostas[0].problema, null);
  assert.match(out.apostas[1].problema, /^aposta\.titulos /);
  assert.match(out.apostas[2].problema, /^aposta\.frase /);
  for (const aposta of [{ ...APOSTA, titulos: ['Só um'] }, { ...APOSTA, frase: 'Eles' }]) {
    assert.equal(escolher(dir, { ...ESCOLHA, aposta }).chosen, false);
  }
});

test('the Ideia section hands the shortlist to the Estrategista de embalagem, checks its Apostas and keeps them at the limit before the topic Gate', () => {
  const ideia = sectionOf(pluginText('skills', 'novo-video', 'SKILL.md'), 'Ideia: the outliers and the topic');
  const positions = ['estudio.mjs" conferir-temas', 'estrategista-de-embalagem', 'estudio.mjs" conferir-apostas', 'estudio.mjs" escolher-tema'].map((needle) => ideia.indexOf(needle));
  assert.ok(positions.every((position) => position >= 0), `a step is missing from the Ideia section: ${positions}`);
  assert.deepEqual(positions, [...positions].sort((a, b) => a - b));
  assert.ok(ideia.includes('"aposta"'), 'the Ideia section never passes the aposta to escolher-tema');
  assert.ok(ideia.includes('maximo'), 'the Ideia section never reads the limit from the answer of conferir-apostas');
});
