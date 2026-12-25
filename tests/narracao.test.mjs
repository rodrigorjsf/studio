import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  PIPER_KIT_VOICE, PIPER_VOICE_REPORTED, addVideo, cleanup, errorMessages, estudio, gravadoAprovado, readKit, run, writeKit,
} from './support/narrado.mjs';
import { readWavFile, wavBytes } from './support/fake-voices.mjs';
import {
  NARRATED_WORDS, PROJETO, ROTEIRO, VIDEO, VOZ, bytesOf, hasShell, heardByStretch, heardWords, longSentence, narracaoFile, narrar, narrarTudo, pastaDoVideo, plannedStretches, roundMs, speechStandIn, toneSamples, trechoName, unpunctuatedParagraph, videoNarrando,
} from './support/narracao.mjs';

const needsShell = hasShell ? {} : { skip: 'needs /bin/sh to stand in for the computer\'s Python' };
const speech = speechStandIn();

after(() => {
  cleanup();
  speech.remove();
});

const alinhar = (dir, ...rest) => {
  speech.forgetCalls();
  return speech.align(dir, ...rest);
};
const narracao = (dir) => run('narracao', dir, PROJETO, VIDEO);
const montar = (dir) => run('montar-narracao', dir, PROJETO, VIDEO);
const audioOf = (dir) => readWavFile(bytesOf(dir, 'narracao.wav'));
const frames = (seconds) => Math.round(seconds * 24000);

test('the Narração stage lists the stretches of the approved script with the Kit voice, none narrated yet', () => {
  const dir = videoNarrando();
  const { code, out } = narracao(dir);
  assert.equal(code, 0);
  assert.deepEqual(out, {
    checked: true,
    projeto: PROJETO,
    video: VIDEO,
    status: 'Narração',
    voz: VOZ,
    pasta: 'narracao',
    trechos: [
      {
        id: 1, arquivo: 'narracao/trecho-001.wav', caracteres: 89, narrado: false, texto: 'A manhã de 24 de outubro de 79 começou como qualquer outra. O silêncio caiu sobre a baía.',
      },
      {
        id: 2, arquivo: 'narracao/trecho-002.wav', caracteres: 51, narrado: false, texto: 'Plínio, o Jovem, viu a nuvem subir sobre o Vesúvio.',
      },
      {
        id: 3, arquivo: 'narracao/trecho-003.wav', caracteres: 33, narrado: false, texto: 'Ninguém soube o que vinha depois.',
      },
    ],
    pendentes: 3,
    pronuncia: {
      arquivo: 'narracao/pronuncia.json', pronta: true, faltam: [], problemas: [],
    },
    montada: false,
    alinhada: false,
    travada: null,
    reaberta: null,
  });
  assert.equal(fs.statSync(narracaoFile(dir, '')).isDirectory(), true);
});

test('a paragraph longer than 700 characters is split at sentence boundaries, and no sentence is lost or moved', () => {
  const sentences = Array.from({ length: 40 }, (_, index) => `Esta é a frase número ${index + 1} do capítulo.`);
  const dir = videoNarrando({ roteiro: `# Capítulo\n\n${sentences.join(' ')}\n` });
  const { trechos } = narracao(dir).out;
  assert.equal(trechos.length, 3);
  for (const trecho of trechos) assert.ok(trecho.caracteres <= 700, `trecho ${trecho.id} has ${trecho.caracteres} characters`);
  assert.equal(trechos.map((trecho) => trecho.texto).join(' '), sentences.join(' '));
  assert.deepEqual(trechos.map((trecho) => trecho.arquivo), ['narracao/trecho-001.wav', 'narracao/trecho-002.wav', 'narracao/trecho-003.wav']);
});

const STRETCH_LIMIT = 700;

test('a sentence of 4000 characters is cut at its clauses into stretches within the limit, and no word is lost or moved', () => {
  const sentence = longSentence(4000);
  const { trechos } = plannedStretches(sentence);
  assert.ok(sentence.length >= 4000);
  assert.ok(trechos.length >= Math.ceil(sentence.length / STRETCH_LIMIT));
  for (const trecho of trechos) assert.ok(trecho.caracteres <= STRETCH_LIMIT, `trecho ${trecho.id} has ${trecho.caracteres} characters`);
  for (const trecho of trechos.slice(0, -1)) assert.match(trecho.texto, /,$/, `trecho ${trecho.id} does not end at a clause`);
  assert.equal(trechos.map((trecho) => trecho.texto).join(' '), sentence);
});

test('a paragraph of 5000 characters without punctuation is cut at word boundaries into stretches within the limit, and no word is lost or moved', () => {
  const paragraph = unpunctuatedParagraph(5000);
  const { trechos } = plannedStretches(paragraph);
  assert.ok(paragraph.length >= 5000);
  assert.ok(trechos.length >= Math.ceil(paragraph.length / STRETCH_LIMIT));
  for (const trecho of trechos) assert.ok(trecho.caracteres <= STRETCH_LIMIT, `trecho ${trecho.id} has ${trecho.caracteres} characters`);
  assert.equal(trechos.map((trecho) => trecho.texto).join(' '), paragraph);
});

test('a stretch is narrated once its audio file is in the narracao folder, and its text is no longer repeated', () => {
  const dir = videoNarrando();
  narrar(dir, 2, 3);
  const { trechos, pendentes } = narracao(dir).out;
  assert.equal(pendentes, 2);
  assert.deepEqual(trechos.map((trecho) => trecho.narrado), [false, true, false]);
  assert.equal('texto' in trechos[1], false);
  assert.equal(trechos[0].texto.startsWith('A manhã'), true);
});

const pendingPlanOf = (dir) => JSON.parse(fs.readFileSync(narracaoFile(dir, 'pendentes.json'), 'utf8'));

test('the stage writes the list of the pending stretches with each one\'s id, file and exact text, and a stretch leaves it once it is narrated', () => {
  const dir = videoNarrando();
  narracao(dir);
  assert.deepEqual(pendingPlanOf(dir), {
    schemaVersion: 1,
    trechos: [
      { id: 1, arquivo: 'narracao/trecho-001.wav', texto: 'A manhã de 24 de outubro de 79 começou como qualquer outra. O silêncio caiu sobre a baía.' },
      { id: 2, arquivo: 'narracao/trecho-002.wav', texto: 'Plínio, o Jovem, viu a nuvem subir sobre o Vesúvio.' },
      { id: 3, arquivo: 'narracao/trecho-003.wav', texto: 'Ninguém soube o que vinha depois.' },
    ],
  });
  narrar(dir, 2, 3);
  narracao(dir);
  assert.deepEqual(pendingPlanOf(dir).trechos.map(({ id }) => id), [1, 3]);
  narrarTudo(dir);
  narracao(dir);
  assert.deepEqual(pendingPlanOf(dir).trechos, []);
});

test('a stretch of 700 characters or more is listed in the plan with the same text the stage shows, never cut or changed', () => {
  const paragraph = unpunctuatedParagraph(1500);
  const { dir, trechos } = plannedStretches(paragraph);
  assert.ok(trechos.length > 1);
  assert.deepEqual(pendingPlanOf(dir).trechos.map(({ id, arquivo, texto }) => ({ id, arquivo, texto })), trechos.map(({ id, arquivo, texto }) => ({ id, arquivo, texto })));
  assert.equal(pendingPlanOf(dir).trechos.map(({ texto }) => texto).join(' '), paragraph);
});

test('the stage refuses outside Narração, without a voice, without a script and in a Gravado Projeto, changing nothing', () => {
  const refusal = (dir) => narracao(dir).out;
  assert.deepEqual(refusal(videoNarrando({ status: 'Roteiro' })), {
    checked: false, reason: 'not-narracao', projeto: PROJETO, video: VIDEO, status: 'Roteiro',
  });
  assert.deepEqual(refusal(videoNarrando({ voz: null })), {
    checked: false, reason: 'no-voice', projeto: PROJETO, video: VIDEO,
  });
  assert.deepEqual(refusal(videoNarrando({ roteiro: null })), {
    checked: false, reason: 'no-roteiro', projeto: PROJETO, video: VIDEO,
  });
  assert.deepEqual(refusal(videoNarrando({ roteiro: '# Só um título\n' })), {
    checked: false, reason: 'empty-roteiro', projeto: PROJETO, video: VIDEO,
  });
  const gravado = estudio();
  gravadoAprovado(gravado, 'Minha Empresa');
  addVideo(gravado, 'Minha Empresa', 'Dica', 'Briefing');
  assert.deepEqual(run('narracao', gravado, 'Minha Empresa', 'Dica').out, {
    checked: false, reason: 'not-narrado', projeto: 'Minha Empresa', video: 'Dica',
  });
});

test('stretches are joined in order into one narration, with a pause before each as a reader makes it, and the second each one starts and ends at', () => {
  const dir = videoNarrando();
  narrarTudo(dir, [2, 3, 1]);
  const { code, out } = montar(dir);
  assert.equal(code, 0);
  assert.deepEqual(out, {
    assembled: true,
    projeto: PROJETO,
    video: VIDEO,
    arquivo: 'narracao/narracao.wav',
    mapa: 'narracao/trechos.json',
    duracaoSeg: 8.2,
    // 0.9 s before the second paragraph, 1.3 s before the chapter after a heading.
    trechos: [{ id: 1, inicio: 0, fim: 2 }, { id: 2, inicio: 2.9, fim: 5.9 }, { id: 3, inicio: 7.2, fim: 8.2 }],
  });
  const audio = audioOf(dir);
  assert.deepEqual({ channels: audio.channels, sampleRate: audio.sampleRate, bitsPerSample: audio.bitsPerSample }, { channels: 1, sampleRate: 24000, bitsPerSample: 16 });
  // The pause tops up the silence the clips already have at their edges: a tone starts and ends on near-zero samples.
  assert.ok(Math.abs(audio.samples.length - frames(8.2)) <= 24, `${audio.samples.length} frames`);
  assert.ok(audio.samples.slice(frames(2.01), frames(2.89)).every((sample) => sample === 0), 'the pause is silent');
  const map = JSON.parse(fs.readFileSync(narracaoFile(dir, 'trechos.json'), 'utf8'));
  assert.equal(map.trechos[1].texto, 'Plínio, o Jovem, viu a nuvem subir sobre o Vesúvio.');
  assert.equal(narracao(dir).out.montada, true);
});

test('stretches cut from one paragraph are joined with the shorter pause between two sentences', () => {
  const sentences = Array.from({ length: 40 }, (_, index) => `Esta é a frase número ${index + 1} do capítulo.`);
  const dir = videoNarrando({ roteiro: `# Capítulo\n\n${sentences.join(' ')}\n` });
  narrarTudo(dir, [2, 2, 2]);
  assert.deepEqual(montar(dir).out.trechos, [{ id: 1, inicio: 0, fim: 2 }, { id: 2, inicio: 2.5, fim: 4.5 }, { id: 3, inicio: 5, fim: 7 }]);
});

test('a pause only tops up the silence the voice already left at the join, so a stretch that ends in silence gets no more than the pause', () => {
  const dir = videoNarrando();
  narrarTudo(dir, [2, 3, 1]);
  const tone = toneSamples(2, 300);
  const withTail = new Int16Array(tone.length + 0.6 * 24000);
  withTail.set(tone);
  fs.writeFileSync(narracaoFile(dir, trechoName(1)), wavBytes(withTail, 24000));

  const { trechos } = montar(dir).out;

  // 0.6 s of the 0.9 s paragraph pause is already at the end of the first stretch.
  assert.equal(trechos[1].inicio, 2.9);
  assert.equal(trechos[0].fim, 2.6);
});

test('assembling refuses while a stretch is not narrated, naming it, and writes nothing', () => {
  const dir = videoNarrando();
  narrar(dir, 1, 2);
  narrar(dir, 3, 1);
  const { out } = montar(dir);
  assert.deepEqual(out, {
    assembled: false, reason: 'missing-trechos', projeto: PROJETO, video: VIDEO, ausentes: [2],
  });
  assert.equal(fs.existsSync(narracaoFile(dir, 'narracao.wav')), false);
});

test('assembling refuses audio it cannot read and stretches narrated at different sample rates', () => {
  const dir = videoNarrando();
  narrarTudo(dir);
  fs.writeFileSync(narracaoFile(dir, trechoName(2)), 'not audio');
  assert.deepEqual(montar(dir).out, {
    assembled: false, reason: 'unreadable-audio', projeto: PROJETO, video: VIDEO, arquivo: 'narracao/trecho-002.wav',
  });
  narrar(dir, 2, 3, 440, 22050);
  assert.deepEqual(montar(dir).out, {
    assembled: false, reason: 'mixed-sample-rates', projeto: PROJETO, video: VIDEO, taxas: [24000, 22050],
  });
});

test('replacing one stretch before the lock changes only its part of the narration', () => {
  const dir = videoNarrando();
  narrarTudo(dir, [2, 3, 1]);
  montar(dir);
  const before = audioOf(dir).samples;

  narrar(dir, 2, 4, 700);
  const { out } = montar(dir);

  assert.deepEqual(out.trechos, [{ id: 1, inicio: 0, fim: 2 }, { id: 2, inicio: 2.9, fim: 6.9 }, { id: 3, inicio: 8.2, fim: 9.2 }]);
  const after = audioOf(dir).samples;
  assert.equal(after.length - before.length, frames(1));
  assert.deepEqual(after.slice(0, frames(2.85)), before.slice(0, frames(2.85)));
  assert.deepEqual(after.slice(frames(6.95)), before.slice(frames(5.95)));
  assert.notDeepEqual(after.slice(frames(3), frames(3.9)), before.slice(frames(3), frames(3.9)));
});

test('a narration is not current once a stretch is narrated again, until it is assembled again', () => {
  const dir = videoNarrando();
  narrarTudo(dir);
  montar(dir);
  assert.equal(narracao(dir).out.montada, true);
  narrar(dir, 1, 2, 500);
  assert.equal(narracao(dir).out.montada, false);
  montar(dir);
  assert.equal(narracao(dir).out.montada, true);
});

test('a joined narration replaced by another file is not current, so it can be neither aligned nor locked', needsShell, () => {
  const dir = narracaoMontada();
  fs.writeFileSync(narracaoFile(dir, 'narracao.wav'), wavBytes(toneSamples(6, 900)));
  assert.equal(narracao(dir).out.montada, false);
  assert.equal(alinhar(dir, heardWords()).reason, 'stale-assembly');
  assert.equal(run('aprovar-narracao', dir, PROJETO, VIDEO).out.reason, 'stale-assembly');
});

test('the script text is the only thing narrated: the chapter titles stay out of the stretches', () => {
  const dir = videoNarrando();
  const { trechos } = narracao(dir).out;
  assert.equal(trechos.some((trecho) => /Pompeia|O fim/.test(trecho.texto)), false);
});

function narracaoMontada() {
  const dir = videoNarrando();
  narrarTudo(dir);
  montar(dir);
  return dir;
}

test('a faithful narration is aligned word by word to the script, every word with its time', needsShell, () => {
  const dir = narracaoMontada();
  const out = alinhar(dir, heardWords());
  assert.deepEqual(out, {
    aligned: true,
    projeto: PROJETO,
    video: VIDEO,
    pronto: true,
    problemas: [],
    taxaDeErro: 0,
    palavras: 34,
    palavrasEstimadas: 0,
    diferencas: [],
    totalDeDiferencas: 0,
    nomesParaOuvir: [],
    arquivo: 'narracao/alinhamento.json',
  });
  const { palavras } = JSON.parse(fs.readFileSync(narracaoFile(dir, 'alinhamento.json'), 'utf8'));
  assert.deepEqual(palavras[3], { w: '24', s: 0.6, e: 0.75 });
  assert.equal(palavras.length, NARRATED_WORDS.length);
  assert.equal(narracao(dir).out.alinhada, true);
});

test('a word the model misheard keeps the time it was heard at, and a word it never heard is placed between its neighbours', needsShell, () => {
  const dir = narracaoMontada();
  const heard = heardWords().filter((_, index) => index !== 3).map((word) => (word.w === 'Plínio' ? { ...word, w: 'Plinho' } : word));
  const out = alinhar(dir, heard);
  assert.equal(out.pronto, true);
  assert.equal(out.palavrasEstimadas, 1);
  assert.equal(out.taxaDeErro, 0.059);
  assert.deepEqual(out.diferencas, [
    { palavra: '24', ouvida: null, trecho: 1, inicio: 0.55 },
    { palavra: 'Plínio', ouvida: 'Plinho', trecho: 2, inicio: 3.6 },
  ]);
  const { palavras } = JSON.parse(fs.readFileSync(narracaoFile(dir, 'alinhamento.json'), 'utf8'));
  assert.deepEqual(palavras[3], { w: '24', s: 0.55, e: 0.8, estimada: true });
  assert.deepEqual(palavras[18], { w: 'Plínio', s: 3.6, e: 3.75 });
});

test('numbers and units the script spells out match the digits and abbreviations the model writes', needsShell, () => {
  const roteiro = ROTEIRO
    .replace('24 de outubro de 79', 'vinte e quatro de outubro de mil novecentos e noventa e nove')
    .replace('viu a nuvem subir sobre o Vesúvio', 'viu a nuvem subir cento e setenta quilômetros, duzentas e uma vezes');
  const dir = videoNarrando({ roteiro });
  narrarTudo(dir);
  montar(dir);
  const heard = heardByStretch([18, 11, 6], [
    'A', 'manhã', 'de', '24', 'de', 'outubro', 'de', '1.999', 'começou', 'como', 'qualquer', 'outra',
    'O', 'silêncio', 'caiu', 'sobre', 'a', 'baía',
    'Plínio,', 'o', 'Jovem,', 'viu', 'a', 'nuvem', 'subir', '170', 'km,', '201', 'vezes.',
    'Ninguém', 'soube', 'o', 'que', 'vinha', 'depois',
  ]);
  const out = alinhar(dir, heard);
  assert.deepEqual(out.problemas, []);
  assert.deepEqual(out.diferencas, []);
  assert.equal(out.pronto, true);
  const { palavras } = JSON.parse(fs.readFileSync(narracaoFile(dir, 'alinhamento.json'), 'utf8'));
  assert.deepEqual(palavras.slice(9, 15).map(({ w, s }) => ({ w, s })), [
    { w: 'mil', s: 1.4 }, { w: 'novecentos', s: 1.4 }, { w: 'e', s: 1.4 }, { w: 'noventa', s: 1.4 }, { w: 'e', s: 1.4 }, { w: 'nove', s: 1.4 },
  ]);
});

test('a first alignment has the speech model hear the joined narration once, as the whole-track alignment always did', needsShell, () => {
  const dir = narracaoMontada();
  assert.equal(alinhar(dir, heardWords()).pronto, true);
  assert.deepEqual(speech.speechCalls(), ['narracao.wav']);
});

test('a first alignment keeps the whole track\'s timings: a word heard just past the end of its stretch is still its word, and stays so when nothing changed', needsShell, () => {
  const dir = narracaoMontada();
  const heard = heardWords().map((word, index) => (index === 17 ? { w: 'baía', s: 3.65, e: 3.8 } : word));

  const out = alinhar(dir, heard);

  assert.equal(out.pronto, true);
  assert.equal(out.palavrasEstimadas, 0);
  const timings = () => JSON.parse(fs.readFileSync(narracaoFile(dir, 'alinhamento.json'), 'utf8')).palavras;
  assert.deepEqual(timings()[17], { w: 'baía', s: 3.65, e: 3.8 });
  assert.deepEqual(alinhar(dir, heard), out);
  assert.deepEqual(speech.speechCalls(), []);
  assert.deepEqual(timings()[17], { w: 'baía', s: 3.65, e: 3.8 });
});

test('after one stretch is narrated again, aligning has the speech model hear that stretch alone, and the others keep their words and move after it', needsShell, () => {
  const dir = narracaoMontada();
  const [first, , third] = heardByStretch();
  assert.equal(alinhar(dir, heardByStretch()).pronto, true);

  narrar(dir, 2, 3, 900);
  montar(dir);
  const out = alinhar(dir, [first, heardWords(NARRATED_WORDS.slice(18, 28), 0.3), third]);

  assert.deepEqual(speech.speechCalls(), ['trecho-002.wav']);
  assert.equal(out.pronto, true);
  assert.equal(out.palavras, 34);
  const { palavras } = JSON.parse(fs.readFileSync(narracaoFile(dir, 'alinhamento.json'), 'utf8'));
  assert.deepEqual(palavras.slice(17, 21), [
    { w: 'baía', s: 3.4, e: 3.55 },
    { w: 'Plínio', s: 4.5, e: 4.65 },
    { w: 'o', s: 4.8, e: 4.95 },
    { w: 'Jovem', s: 5.1, e: 5.25 },
  ]);
  assert.deepEqual(palavras.slice(28, 30), [{ w: 'Ninguém', s: 8.8, e: 8.95 }, { w: 'soube', s: 9, e: 9.15 }]);
});

test('an alignment cut short after the speech model heard a stretch narrated again leaves no words for it, so the next alignment hears it again', needsShell, () => {
  const dir = narracaoMontada();
  const [first, , third] = heardByStretch();
  alinhar(dir, heardByStretch());
  narrar(dir, 2, 3, 900);
  montar(dir);
  const heard = [first, heardWords(NARRATED_WORDS.slice(18, 28), 0.3), third];

  const cutShort = speech.alignCutShort(dir, heard);
  assert.equal(cutShort.signal ?? cutShort.status, 'SIGKILL');
  speech.forgetCalls();
  const out = speech.align(dir, heard);

  assert.deepEqual(speech.speechCalls(), ['trecho-002.wav']);
  assert.equal(out.pronto, true);
  const { palavras } = JSON.parse(fs.readFileSync(narracaoFile(dir, 'alinhamento.json'), 'utf8'));
  assert.deepEqual(palavras.slice(18, 20), [{ w: 'Plínio', s: 4.5, e: 4.65 }, { w: 'o', s: 4.8, e: 4.95 }]);
});

test('two stretches narrated again are heard in the same run of the speech model, and the stretch between them is not heard', needsShell, () => {
  const dir = narracaoMontada();
  const [, second] = heardByStretch();
  alinhar(dir, heardByStretch());

  narrar(dir, 1, 4, 700);
  narrar(dir, 3, 2, 800);
  montar(dir);
  const out = alinhar(dir, [heardWords(NARRATED_WORDS.slice(0, 18)), second, heardWords(NARRATED_WORDS.slice(28), 0.25)]);

  assert.deepEqual(speech.speechCalls(), ['trecho-001.wav trecho-003.wav']);
  assert.equal(out.pronto, true);
});

test('aligning a narration that has not changed since it was aligned has the speech model hear nothing', needsShell, () => {
  const dir = narracaoMontada();
  const first = alinhar(dir, heardWords());
  const timings = fs.readFileSync(narracaoFile(dir, 'alinhamento.json'), 'utf8');

  assert.deepEqual(alinhar(dir, heardWords()), first);

  assert.deepEqual(speech.speechCalls(), []);
  assert.deepEqual(JSON.parse(fs.readFileSync(narracaoFile(dir, 'alinhamento.json'), 'utf8')).palavras, JSON.parse(timings).palavras);
});

test('the language of the Kit is part of what a stretch was heard in: a Kit that changes it has the joined narration heard again', needsShell, () => {
  const dir = narracaoMontada();
  alinhar(dir, heardWords());
  const kit = readKit(dir, PROJETO);
  writeKit(dir, PROJETO, { ...kit, canal: { ...kit.canal, idioma: 'en-US' } });

  alinhar(dir, heardWords());

  assert.deepEqual(speech.speechCalls(), ['narracao.wav']);
});

test('a passage the narration skips across two stretches is one problem, and it names the stretch where the skipping starts', needsShell, () => {
  const dir = narracaoMontada();
  const out = alinhar(dir, heardWords().filter((_, index) => index < 16 || index > 19));
  assert.equal(out.pronto, false);
  assert.deepEqual(out.problemas, [{
    codigo: 'skipped-words',
    trecho: 1,
    mensagem: 'the narration skips "a baía Plínio o" (4 words, from 3.15 s)',
  }]);
});

test('a narration that skips a stretch of the script is not ready, and the problem names the stretch to narrate again', needsShell, () => {
  const dir = narracaoMontada();
  const out = alinhar(dir, heardWords().filter((_, index) => index < 12 || index > 17));
  assert.equal(out.aligned, true);
  assert.equal(out.pronto, false);
  assert.deepEqual(out.problemas, [{
    codigo: 'skipped-words',
    trecho: 1,
    mensagem: 'the narration skips "O silêncio caiu sobre a baía" (6 words, from 2.35 s)',
  }]);
});

test('a narration that differs from the script in more than a tenth of its words is not ready', needsShell, () => {
  const dir = narracaoMontada();
  const other = heardWords().map((word, index) => (index % 5 === 0 ? { ...word, w: 'xyz' } : word));
  const out = alinhar(dir, other);
  assert.equal(out.pronto, false);
  assert.deepEqual(out.problemas.map((problema) => problema.codigo), ['speech-differs']);
});

test('aligning refuses a narration that is not assembled or no longer current, and a missing speech model, writing nothing', needsShell, () => {
  const dir = videoNarrando();
  narrarTudo(dir);
  assert.equal(alinhar(dir, heardWords()).reason, 'not-assembled');
  montar(dir);
  narrar(dir, 3, 2, 800);
  assert.equal(alinhar(dir, heardWords()).reason, 'stale-assembly');
  montar(dir);
  const refused = alinhar(dir, heardWords(), { withPython: speech.pythonWithoutModel });
  assert.deepEqual({ aligned: refused.aligned, reason: refused.reason }, { aligned: false, reason: 'speech-model-missing' });
  assert.equal(fs.existsSync(narracaoFile(dir, 'alinhamento.json')), false);
});

test('the lock needs an alignment of the narration as it stands now, and one without problems', needsShell, () => {
  const dir = narracaoMontada();
  const lock = () => run('aprovar-narracao', dir, PROJETO, VIDEO).out;
  assert.equal(lock().reason, 'not-aligned');
  alinhar(dir, heardWords().filter((_, index) => index < 12 || index > 17));
  const refused = lock();
  assert.equal(refused.reason, 'not-ready');
  assert.equal(refused.problemas[0].codigo, 'skipped-words');
  alinhar(dir, heardWords());
  narrar(dir, 2, 3, 900);
  assert.equal(lock().reason, 'stale-assembly');
  montar(dir);
  assert.equal(lock().reason, 'stale-alignment');
  assert.equal(narracao(dir).out.status, 'Narração');
  assert.equal(fs.existsSync(narracaoFile(dir, 'narracao.json')), false);
});

function narracaoTravada(options) {
  const dir = options ? videoNarrando(options) : narracaoMontada();
  if (options) {
    narrarTudo(dir);
    montar(dir);
  }
  alinhar(dir, heardWords().filter((_, index) => index !== 3));
  return dir;
}

test('the lock records the word timings as the Palavras-gatilho and moves the Vídeo to Planejamento', needsShell, () => {
  const dir = narracaoTravada();
  const { code, out } = run('aprovar-narracao', dir, PROJETO, VIDEO);
  assert.equal(code, 0);
  assert.equal(out.approved, true);
  assert.equal(out.status, 'Planejamento');
  assert.equal(out.gates, 1);
  assert.equal(out.duracaoSeg, 9);
  assert.equal(out.palavras, 34);
  assert.equal(out.palavrasEstimadas, 1);
  assert.equal(out.palavrasArquivo, 'transcricao/palavras.json');
  const timings = JSON.parse(fs.readFileSync(path.join(pastaDoVideo(dir), 'transcricao', 'palavras.json'), 'utf8'));
  assert.equal(timings.length, 34);
  assert.deepEqual(timings.slice(2, 5), [{ w: 'de', s: 0.4, e: 0.55 }, { w: '24', s: 0.55, e: 0.8, estimada: true }, { w: 'de', s: 0.8, e: 0.95 }]);
  const record = JSON.parse(fs.readFileSync(narracaoFile(dir, 'narracao.json'), 'utf8'));
  assert.equal(record.aprovadoEm, out.aprovadoEm);
  assert.equal(record.duracaoSeg, 9);
  assert.deepEqual(record.voz, VOZ);
  assert.match(record.sha256, /^[0-9a-f]{64}$/);
  const video = run('estado', dir).out.projetos[0].videos[0];
  assert.equal(video.status, 'Planejamento');
  assert.equal(video.waitingForCriadora, false);
  assert.deepEqual(errorMessages(dir), []);
});

test('a Narração whose voice starts after a short lead-in is locked with its first word at 0, so the first shot can start on it', needsShell, () => {
  const dir = narracaoMontada();
  const leadIn = 0.3;
  const [first, ...others] = heardByStretch();
  const afterLeadIn = first.map((word) => ({ ...word, s: roundMs(word.s + leadIn), e: roundMs(word.e + leadIn) }));
  alinhar(dir, [afterLeadIn, ...others]);
  assert.equal(run('aprovar-narracao', dir, PROJETO, VIDEO).out.approved, true);
  const timings = JSON.parse(fs.readFileSync(path.join(pastaDoVideo(dir), 'transcricao', 'palavras.json'), 'utf8'));
  assert.deepEqual(timings.slice(0, 2), [{ w: 'A', s: 0, e: 0.45 }, { w: 'manhã', s: 0.5, e: 0.65 }]);
});

test('after the lock the Narração cannot be assembled, aligned, approved again or replaced, and stays byte for byte as approved', needsShell, () => {
  const dir = narracaoTravada();
  const approved = run('aprovar-narracao', dir, PROJETO, VIDEO).out;
  const audio = bytesOf(dir, 'narracao.wav');
  const timings = fs.readFileSync(path.join(pastaDoVideo(dir), 'transcricao', 'palavras.json'));

  narrar(dir, 2, 5, 600);
  const refusals = [
    montar(dir).out,
    alinhar(dir, heardWords()),
    run('aprovar-narracao', dir, PROJETO, VIDEO).out,
  ];
  for (const refusal of refusals) {
    assert.equal(refusal.reason, 'narracao-locked');
    assert.equal(refusal.aprovadoEm, approved.aprovadoEm);
  }
  assert.deepEqual(bytesOf(dir, 'narracao.wav'), audio);
  assert.deepEqual(fs.readFileSync(path.join(pastaDoVideo(dir), 'transcricao', 'palavras.json')), timings);
  const stage = narracao(dir).out;
  assert.deepEqual(stage.travada, { aprovadoEm: approved.aprovadoEm, intacta: true });
  assert.equal(stage.status, 'Planejamento');

  fs.appendFileSync(narracaoFile(dir, 'narracao.wav'), 'x');
  assert.equal(narracao(dir).out.travada.intacta, false);
});

test('a Narração locked with the retired Piper voice stays locked, intact and byte for byte, and estado reports no error', needsShell, () => {
  const dir = videoNarrando({ voz: null });
  const kit = readKit(dir, PROJETO);
  kit.canal.voz = PIPER_KIT_VOICE;
  writeKit(dir, PROJETO, kit);
  narrarTudo(dir);
  montar(dir);
  alinhar(dir, heardWords().filter((_, index) => index !== 3));
  const approved = run('aprovar-narracao', dir, PROJETO, VIDEO).out;
  const audio = bytesOf(dir, 'narracao.wav');

  const stage = narracao(dir).out;
  const refusal = montar(dir).out;
  const state = run('estado', dir).out;

  assert.equal(approved.approved, true);
  assert.deepEqual(JSON.parse(fs.readFileSync(narracaoFile(dir, 'narracao.json'), 'utf8')).voz, PIPER_KIT_VOICE);
  assert.deepEqual(stage.voz, PIPER_KIT_VOICE);
  assert.deepEqual(stage.travada, { aprovadoEm: approved.aprovadoEm, intacta: true });
  assert.equal(refusal.reason, 'narracao-locked');
  assert.deepEqual(bytesOf(dir, 'narracao.wav'), audio);
  assert.deepEqual(state.errors, []);
  assert.deepEqual(state.projetos[0].vozAposentada, PIPER_VOICE_REPORTED);
  assert.equal(state.projetos[0].videos[0].status, 'Planejamento');
});

test('the Narração Gate cannot be approved before its stage, nor from another Status', needsShell, () => {
  const dir = videoNarrando({ status: 'Roteiro' });
  assert.deepEqual(run('aprovar-narracao', dir, PROJETO, VIDEO).out, {
    approved: false, reason: 'not-narracao', projeto: PROJETO, video: VIDEO, status: 'Roteiro',
  });
});

test('with Autonomia alta the Narração Gate is a recorded automatic approval; with média it stops for her', needsShell, () => {
  const media = narracaoTravada();
  assert.equal(run('aprovar-automatico', media, PROJETO, VIDEO, 'narracao').out.reason, 'not-eligible');
  assert.equal(narracao(media).out.travada, null);

  const dir = videoNarrando({ autonomia: 'alta' });
  narrarTudo(dir);
  montar(dir);
  alinhar(dir, heardWords());
  const { out } = run('aprovar-automatico', dir, PROJETO, VIDEO, 'narracao');
  assert.equal(out.approved, true);
  assert.equal(out.automatica, true);
  assert.equal(out.autonomia, 'alta');
  assert.equal(out.status, 'Planejamento');
  assert.equal(out.aprovacoesAutomaticas, 1);
  const registro = JSON.parse(fs.readFileSync(path.join(pastaDoVideo(dir), 'aprovacoes-automaticas.json'), 'utf8'));
  assert.deepEqual(registro.aprovacoes.map(({ gate, autonomia }) => ({ gate, autonomia })), [{ gate: 'narracao', autonomia: 'alta' }]);
  assert.equal(narracao(dir).out.travada.intacta, true);
});
