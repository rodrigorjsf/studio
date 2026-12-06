import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { callTool, openSession } from './support/mcp-session.mjs';
import { BAKE_OFF_SCRIPT, BAKE_OFF_SCRIPT_SPELLED } from './support/bake-off-script.mjs';
import { VOICE_PROVIDERS, providerVoicing } from './support/fake-voices.mjs';
import { environmentOf } from './support/service-access.mjs';
import { KOKORO_VOICE, installKokoroVoice } from './support/kokoro-voice.mjs';
import { newTemporaryFolder } from './support/temporary-folder.mjs';

const narrationOf = (result) => JSON.parse(result.content[0].text);

let sharedSession;

function freeVoiceSession() {
  sharedSession ??= (async () => {
    const installation = installKokoroVoice();
    const { server } = await openSession(installation.environment);
    return { installation, server };
  })();
  return sharedSession;
}

async function narrateFree(text) {
  const { installation, server } = await freeVoiceSession();
  const runsBefore = installation.phonemizeRuns().length;
  const result = await callTool(server, 'narrate', {
    provider: 'kokoro', voice: KOKORO_VOICE, text, folder: newTemporaryFolder('estudio-video-'),
  });
  assert.notEqual(result.isError, true, JSON.stringify(result));
  const heard = installation.phonemizeRuns().slice(runsBefore).map((run) => run.text);
  return { heard: heard.join(' '), narration: narrationOf(result) };
}

const READ_AS_WORDS = [
  ['a year', 'Em 1912 o navio afundou.', 'Em mil novecentos e doze o navio afundou.'],
  ['a year after the 2000s', 'Em 2005 acabou.', 'Em dois mil e cinco acabou.'],
  ['a number with the thousands separator', 'Eram 2.224 passageiros.', 'Eram dois mil duzentos e vinte e quatro passageiros.'],
  ['a hundred and a hundred and one', 'Eram 100 ou 101 bois.', 'Eram cem ou cento e um bois.'],
  ['one thousand five hundred', 'Mais de 1.500 morreram.', 'Mais de mil e quinhentos morreram.'],
  ['a plain 705', 'Resgatou 705 sobreviventes.', 'Resgatou setecentos e cinco sobreviventes.'],
  ['a number that ends in two before a feminine noun', 'Ouviu 82 testemunhas.', 'Ouviu oitenta e duas testemunhas.'],
  ['a number that ends in one before a feminine noun', 'Salvou 21 pessoas.', 'Salvou vinte e uma pessoas.'],
  ['two before a feminine noun that does not end in as', 'Foram 2 vezes.', 'Foram duas vezes.'],
  ['two before a feminine noun that is not a plural in as', 'Eram 2 mulheres.', 'Eram duas mulheres.'],
  ['hundreds before a feminine noun', 'Eram 200 casas.', 'Eram duzentas casas.'],
  ['hundreds and two before a feminine noun', 'Eram 202 casas.', 'Eram duzentas e duas casas.'],
  ['thousands before a feminine noun', 'Eram 2.000 casas.', 'Eram duas mil casas.'],
  ['thousand and hundreds before a feminine noun', 'Eram 1.200 casas.', 'Eram mil e duzentas casas.'],
  ['millions, which stay masculine, before a feminine noun', 'Eram 2.000.000 de casas.', 'Eram dois milhões de casas.'],
  ['two before a masculine noun that ends in as', 'Foram 2 dias.', 'Foram dois dias.'],
  ['two before a masculine noun', 'Foram 2 anos.', 'Foram dois anos.'],
  ['two before no noun at all', 'Foram 2.', 'Foram dois.'],
  ['two before a contraction that ends in as, which is no noun', 'Eram 2 das casas.', 'Eram dois das casas.'],
  ['millions and hundreds of thousands before a feminine noun', 'Eram 2.500.000 casas.', 'Eram dois milhões e quinhentas mil casas.'],
  ['a million', 'Custou 1.000.000 de vidas.', 'Custou um milhão de vidas.'],
  ['millions and a half', 'Eram 2.500.000 bois.', 'Eram dois milhões e quinhentos mil bois.'],
  ['the largest number it reads', 'Contou 999.999.999 grãos.', 'Contou novecentos e noventa e nove milhões novecentos e noventa e nove mil novecentos e noventa e nove grãos.'],
  ['zero', 'Sobrou 0.', 'Sobrou zero.'],
  ['a decimal', 'Media 3,5 metros.', 'Media três vírgula cinco metros.'],
  ['a decimal below one', 'Pesava 0,75 quilo.', 'Pesava zero vírgula setenta e cinco quilo.'],
  ['a decimal with a zero after the comma', 'Subiu 2,05 pontos.', 'Subiu dois vírgula zero cinco pontos.'],
  ['a decimal with the thousands separator', 'Somou 1.234,56 toneladas.', 'Somou mil duzentos e trinta e quatro vírgula cinquenta e seis toneladas.'],
  ['a decimal with more than two digits', 'Valia 3,14159 vezes.', 'Valia três vírgula um quatro um cinco nove vezes.'],
  ['a percentage', 'Cresceu 3,5% em um ano.', 'Cresceu três vírgula cinco por cento em um ano.'],
  ['a whole percentage', 'Perdeu 50% do casco.', 'Perdeu cinquenta por cento do casco.'],
  ['a hundred percent', 'Foi 100% seguro.', 'Foi cem por cento seguro.'],
  ['a percentage with a space', 'Foi 30 % menor.', 'Foi trinta por cento menor.'],
  ['money in millions', 'Custou R$ 1,2 milhão.', 'Custou um vírgula dois milhão de reais.'],
  ['money in plural millions', 'Custou R$ 3 milhões.', 'Custou três milhões de reais.'],
  ['money in thousands', 'Custou R$ 5 mil.', 'Custou cinco mil reais.'],
  ['money with cents', 'Custou R$ 15,90.', 'Custou quinze reais e noventa centavos.'],
  ['money without a space', 'Custou R$15,90.', 'Custou quinze reais e noventa centavos.'],
  ['money with the thousands separator', 'Custou R$ 2.500.', 'Custou dois mil e quinhentos reais.'],
  ['one real', 'Custou R$ 1.', 'Custou um real.'],
  ['one real with zero cents', 'Custou R$ 1,00.', 'Custou um real.'],
  ['one real and one cent', 'Custou R$ 1,01.', 'Custou um real e um centavo.'],
  ['cents only', 'Custou R$ 0,50.', 'Custou cinquenta centavos.'],
  ['exactly a million reais', 'Custou R$ 1.000.000.', 'Custou um milhão de reais.'],
  ['a date with slashes', 'Foi em 15/04/1912.', 'Foi em quinze de abril de mil novecentos e doze.'],
  ['a date with slashes and the first day', 'Foi em 1/5/2020.', 'Foi em primeiro de maio de dois mil e vinte.'],
  ['a date with a leading zero', 'Foi em 01/05/2020.', 'Foi em primeiro de maio de dois mil e vinte.'],
  ['a date written out', 'Foi em 15 de abril de 1912.', 'Foi em quinze de abril de mil novecentos e doze.'],
  ['the first of a month', 'Foi em 1 de maio de 1886.', 'Foi em primeiro de maio de mil oitocentos e oitenta e seis.'],
  ['a one that is not a day', 'Foi 1 de cada 10.', 'Foi um de cada dez.'],
  ['a time with h', 'Foi às 2h20.', 'Foi às duas horas e vinte minutos.'],
  ['a time with a colon', 'Foi às 14:30.', 'Foi às quatorze horas e trinta minutos.'],
  ['an hour on the hour', 'Foi às 15h.', 'Foi às quinze horas.'],
  ['one hour', 'Durou 1h.', 'Durou uma hora.'],
  ['one hour and five minutes', 'Durou 1h05.', 'Durou uma hora e cinco minutos.'],
  ['twenty-one hours and one minute', 'Foi às 21:01.', 'Foi às vinte e uma horas e um minuto.'],
  ['twenty-two hours', 'Foi às 22:00.', 'Foi às vinte e duas horas.'],
  ['a duration of many hours', 'Durou 72h.', 'Durou setenta e duas horas.'],
  ['midnight and a half', 'Foi às 00:30.', 'Foi às zero hora e trinta minutos.'],
  ['a masculine ordinal', 'Foi o 1º lugar.', 'Foi o primeiro lugar.'],
  ['a feminine ordinal', 'Foi a 2ª vez.', 'Foi a segunda vez.'],
  ['a tenth', 'Foi o 10º.', 'Foi o décimo.'],
  ['a composed ordinal', 'Foi a 21ª.', 'Foi a vigésima primeira.'],
  ['a hundredth', 'Foi o 100º.', 'Foi o centésimo.'],
  ['an ordinal with a dot', 'Foi o 3.º lugar.', 'Foi o terceiro lugar.'],
  ['a twentieth century', 'No século XX nasceu.', 'No século vinte nasceu.'],
  ['a twenty-first century', 'No século XXI nasceu.', 'No século vinte e um nasceu.'],
  ['a century up to the tenth, which is an ordinal', 'No século V nasceu.', 'No século quinto nasceu.'],
  ['the tenth century', 'No século X nasceu.', 'No século décimo nasceu.'],
  ['the eleventh century', 'No século XI nasceu.', 'No século onze nasceu.'],
  ['a capitalised century', 'Século IV a.C. foi longo.', 'Século quarto a.C. foi longo.'],
  ['two centuries', 'Nos séculos XV e XVI viajaram.', 'Nos séculos quinze e dezesseis viajaram.'],
  ['a range of centuries', 'Do século XIX ao XX mudou.', 'Do século dezenove ao vinte mudou.'],
  ['every form in one sentence', 'Em 15/04/1912, às 2h20, 1,5% de 2.224 pagaram R$ 15,90 no século XX.', 'Em quinze de abril de mil novecentos e doze, às duas horas e vinte minutos, um vírgula cinco por cento de dois mil duzentos e vinte e quatro pagaram quinze reais e noventa centavos no século vinte.'],
];

for (const [name, text, spoken] of READ_AS_WORDS) {
  test(`the free voice is given ${name} in words: ${JSON.stringify(text)}`, async () => {
    const { heard, narration } = await narrateFree(text);

    assert.equal(heard, spoken);
    assert.deepEqual(narration.numbersLeftAsDigits, []);
  });
}

test('the bake-off script, with its digits, is given to the free voice as the approved take was written, with every number spelled out', async () => {
  const { heard } = await narrateFree(BAKE_OFF_SCRIPT);

  assert.equal(heard, BAKE_OFF_SCRIPT_SPELLED);
});

const LEFT_AS_DIGITS = [
  ['mixed separators', 'O valor foi 1,234.56 hoje.', ['1,234.56']],
  ['a dot that is not a thousands separator', 'Mediu 1.5 metros.', ['1.5']],
  ['a thousands separator with a group of two', 'Mediu 1.50 metros.', ['1.50']],
  ['thousands groups and a stray group', 'Mediu 1.234.56 metros.', ['1.234.56']],
  ['digits stuck to letters', 'Em 3D e H2O.', ['3D', 'H2O']],
  ['a number stuck to a unit', 'Pesava 5kg.', ['5kg']],
  ['a day and a month without a year', 'Em 15/04 chegou.', ['15/04']],
  ['a date with a two-digit year', 'Em 15/04/12 chegou.', ['15/04/12']],
  ['a date that does not exist', 'Em 31/02/2020 chegou.', ['31/02/2020']],
  ['a number with leading zeros', 'Código 0007.', ['0007']],
  ['a time that does not exist', 'Às 25:61 chegou.', ['25:61']],
  ['a time with seconds', 'Às 14:30:15 chegou.', ['14:30:15']],
  ['a ratio', 'Ganhou por 3:1.', ['3:1']],
  ['a minute that does not exist', 'Às 2h75 chegou.', ['2h75']],
  ['money with one digit of cents', 'Custou R$ 15,9.', ['R$ 15,9']],
  ['money with three digits of cents', 'Custou R$ 15,909.', ['R$ 15,909']],
  ['money with a dot that is not a thousands separator', 'Custou R$ 1.5 mil.', ['R$ 1.5 mil']],
  ['a number larger than the largest it reads', 'Eram 1.000.000.000 de pessoas.', ['1.000.000.000']],
  ['a number far larger than the largest it reads', 'Eram 99999999999 pessoas.', ['99999999999']],
  ['an ordinal with a thousands separator', 'Foi o 1.000º.', ['1.000º']],
  ['an ordinal that is zero', 'Foi o 0º.', ['0º']],
  ['an ordinal larger than a thousand', 'Foi o 1000º.', ['1000º']],
  ['a Roman numeral that is not valid', 'No século IIII nasceu.', ['IIII']],
  ['a Roman numeral that is not a century', 'No século DC nasceu.', ['DC']],
  ['a percentage with a mixed separator', 'Foi 1.5% menor.', ['1.5%']],
];

for (const [name, text, listed] of LEFT_AS_DIGITS) {
  test(`${name} stays in digits and is listed: ${JSON.stringify(text)}`, async () => {
    const { heard, narration } = await narrateFree(text);

    assert.equal(heard, text);
    assert.deepEqual(narration.numbersLeftAsDigits, listed);
  });
}

test('a number left as digits does not stop the numbers around it from being read, and one listed twice is listed once', async () => {
  const { heard, narration } = await narrateFree('Em 1912 havia 0007 e 1,234.56 e 0007 e 2.224 bois.');

  assert.equal(heard, 'Em mil novecentos e doze havia 0007 e 1,234.56 e 0007 e dois mil duzentos e vinte e quatro bois.');
  assert.deepEqual(narration.numbersLeftAsDigits, ['0007', '1,234.56']);
});

test('a long script is read in words before it is cut, so the chunks hold what the voice says and stay within 400 characters', async () => {
  const sentence = 'Em 1912 morreram 1.500 das 2.224 pessoas a bordo do navio.';
  const script = Array.from({ length: 12 }, () => sentence).join(' ');

  const { installation, server } = await freeVoiceSession();
  const runsBefore = installation.phonemizeRuns().length;
  const result = await callTool(server, 'narrate', {
    provider: 'kokoro', voice: KOKORO_VOICE, text: script, folder: newTemporaryFolder('estudio-video-'),
  });

  const chunks = installation.phonemizeRuns().slice(runsBefore).map((run) => run.text);
  assert.notEqual(result.isError, true);
  assert.ok(chunks.length >= 2);
  chunks.forEach((chunk) => assert.ok([...chunk].length <= 400, `${[...chunk].length} characters`));
  assert.equal(narrationOf(result).chunks, chunks.length);
  assert.equal(chunks.join(' '), Array.from({ length: 12 }, () => 'Em mil novecentos e doze morreram mil e quinhentos das duas mil duzentas e vinte e quatro pessoas a bordo do navio.').join(' '));
});

test('the characters the call reports are those of the text the voice was given', async () => {
  const { narration } = await narrateFree('Em 1912.');

  assert.equal(narration.characters, 'Em mil novecentos e doze.'.length);
});

const PAID_SCRIPT = 'Em 1912, 2.224 passageiros pagaram R$ 15,90 (3,5%) em 15/04/1912, às 2h20 e 14:30, no 1º e na 2ª vez do século XX.';
const PAID_KEY = 'good-key-123';

for (const spec of VOICE_PROVIDERS) {
  test(`${spec.id}: a paid voice is given the digits exactly as written, and its answer lists no numbers`, async () => {
    const provider = await providerVoicing(spec, PAID_KEY);
    const { server } = await openSession(environmentOf(spec, PAID_KEY, provider.url));
    const folder = newTemporaryFolder('estudio-video-');

    const result = await callTool(server, 'narrate', {
      provider: spec.id, voice: spec.voice, text: PAID_SCRIPT, folder,
    });

    assert.notEqual(result.isError, true, JSON.stringify(result));
    assert.deepEqual(provider.heardTexts, [PAID_SCRIPT]);
    assert.equal('numbersLeftAsDigits' in narrationOf(result), false);
    assert.deepEqual(fs.readdirSync(folder), ['narracao.wav']);
  });
}
