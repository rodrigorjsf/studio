import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  addVideo, answerChannel, cleanup, gravadoAprovado, readKit, run,
} from './support/narrado.mjs';
import {
  PROJETO, VIDEO, planoNarrado, recordAsset, writePlano,
} from './support/construcao.mjs';
import {
  FROM, HOOK, HOOK_WORDS, LONG_CLAIM, LONG_SECONDS, OWN_SCRIPT, RESTATED, SAMPLE_RATE, SHORT, TO, curtoJulgado, folderOf, longVideo, longWithDossie, montar, montarDoRoteiro, narrateHook,
  narrateOwnScript, novoCurto, ownScript, readJsonFile, stretchOf, wavSamples, withPromise, wordRef, withHook,
} from './support/curto.mjs';
import { heardWords, hasShell, speechStandIn } from './support/narracao.mjs';
import { toneSamples } from './support/narracao.mjs';
import { WORD_SECONDS, wordsOf } from './support/construcao.mjs';

after(cleanup);


const refusalOf = (dir, request, name = SHORT) => {
  const out = novoCurto(dir, name, request);
  assert.equal(out.created, false, JSON.stringify(out));
  return out;
};
const videosOf = (dir) => run('estado', dir).out.projetos.find(({ id }) => id === PROJETO).videos.map(({ id }) => id);
const createShorts = (dir, count) => Array.from({ length: count }, (_, index) => `Curto ${index + 1}`).forEach((name) => {
  assert.equal(novoCurto(dir, name, stretchOf(readJsonFile(path.join(folderOf(dir, VIDEO), 'transcricao', 'palavras.json')), FROM, TO)).created, true);
});

test('a Short is created from a stretch of the long Narração, locked and ready for its Plano', () => {
  const { dir, palavras } = longVideo();
  const out = novoCurto(dir, SHORT, stretchOf(palavras, FROM, TO));
  assert.equal(out.created, true, JSON.stringify(out));
  assert.deepEqual([out.projeto, out.video, out.videoLongo, out.status, out.narracao], [PROJETO, SHORT, VIDEO, 'Planejamento', 'travada']);
  assert.equal(out.duracaoSeg, 55.5);
  assert.equal(out.palavras, 111);

  const short = folderOf(dir, SHORT);
  assert.equal(wavSamples(path.join(short, 'narracao', 'narracao.wav')), 55.5 * SAMPLE_RATE);
  const words = readJsonFile(path.join(short, 'transcricao', 'palavras.json'));
  assert.equal(words.length, 111);
  assert.deepEqual(words[0], { w: 'palavra20', s: 0, e: 0.45 });
  assert.deepEqual(words.at(-1), { w: 'palavra130', s: 55.05, e: 55.45 });

  const lock = readJsonFile(path.join(short, 'narracao', 'narracao.json'));
  assert.equal(typeof lock.aprovadoEm, 'string');
  assert.equal(lock.duracaoSeg, 55.5);
  assert.deepEqual(lock.voz, { provedor: 'gemini', voz: 'Charon', estilo: '' });
});

test('the Short names the stretch it reuses and the fingerprint of the long Narração', () => {
  const { dir, palavras } = longVideo();
  novoCurto(dir, SHORT, stretchOf(palavras, FROM, TO));
  const reference = readJsonFile(path.join(folderOf(dir, SHORT), 'narracao', 'curto.json'));
  const longLock = readJsonFile(path.join(folderOf(dir, VIDEO), 'narracao', 'narracao.json'));
  assert.deepEqual([reference.videoLongo, reference.inicio, reference.fim], [VIDEO, wordRef(palavras, FROM), wordRef(palavras, TO)]);
  assert.deepEqual([reference.deSeg, reference.ateSeg, reference.narracaoSha256], [9.95, 65.45, longLock.sha256]);
});

test('where the first word of the stretch touches the word before it, the cut falls in the quiet between them, not on the aligner\'s border', () => {
  const palavras = wordsOf(LONG_SECONDS / WORD_SECONDS);
  palavras[FROM - 1] = { ...palavras[FROM - 1], e: palavras[FROM].s };
  palavras[TO + 1] = { ...palavras[TO + 1], s: palavras[TO].e };
  const samples = toneSamples(LONG_SECONDS, 440, SAMPLE_RATE);
  const silence = (center) => samples.fill(0, Math.round((center - 0.015) * SAMPLE_RATE), Math.round((center + 0.015) * SAMPLE_RATE));
  // The voice really leaves the word before 80 ms after the border the aligner drew, and the
  // last word ends 60 ms before its border: each cut must land inside that 30 ms of quiet.
  silence(palavras[FROM].s + 0.08);
  silence(palavras[TO].e - 0.06);
  const { dir } = longVideo({ palavras, samples });
  const out = novoCurto(dir, SHORT, stretchOf(palavras, FROM, TO));
  assert.equal(out.created, true, JSON.stringify(out));
  const reference = readJsonFile(path.join(folderOf(dir, SHORT), 'narracao', 'curto.json'));
  assert.ok(Math.abs(reference.deSeg - (palavras[FROM].s + 0.08)) <= 0.016, `cut in at ${reference.deSeg}`);
  assert.ok(Math.abs(reference.ateSeg - (palavras[TO].e - 0.06)) <= 0.016, `cut out at ${reference.ateSeg}`);
});

test('the Short keeps its link to the long Vídeo in estado and in the history, and follows the long Vídeo\'s Kit', () => {
  const { dir, palavras } = longVideo();
  assert.equal(novoCurto(dir, SHORT, stretchOf(palavras, FROM, TO)).created, true);
  const projeto = run('estado', dir).out.projetos.find(({ id }) => id === PROJETO);
  const byId = Object.fromEntries(projeto.videos.map((video) => [video.id, video]));
  assert.equal(byId[SHORT].videoLongo, VIDEO);
  assert.equal(byId[SHORT].status, 'Planejamento');
  assert.equal(byId[VIDEO].videoLongo, null);
  const rows = Object.fromEntries(run('historico', dir, PROJETO).out.videos.map((row) => [row.video, row]));
  assert.equal(rows[SHORT].videoLongo, VIDEO);
  assert.equal(rows[SHORT].status, 'Planejamento');
  assert.equal(rows[VIDEO].videoLongo, null);
  const { legendas: ofShort, ...shortKit } = readJsonFile(path.join(folderOf(dir, SHORT), 'kit.json'));
  const { legendas: ofLong, ...longKit } = readJsonFile(path.join(folderOf(dir, VIDEO), '..', '..', 'kit.json'));
  assert.deepEqual(shortKit, longKit);
  assert.equal(ofShort.posicao, ofLong.posicao);
});

test('a stretch outside the Narração, backwards or on other words is refused and nothing is created', () => {
  const { dir, palavras } = longVideo();
  const outside = [
    [{ inicio: wordRef(palavras, FROM), fim: { indice: palavras.length, palavra: 'palavra240' } }, /word 240 is not in the Narração \(its words are 0 to 239\)/],
    [{ inicio: { indice: -1, palavra: 'palavra0' }, fim: wordRef(palavras, TO) }, /word -1 is not in the Narração/],
    [stretchOf(palavras, TO, FROM), /ends at word 20, before it starts at word 130/],
    [{ inicio: { indice: FROM, palavra: 'palavra21' }, fim: wordRef(palavras, TO) }, /word 20 of the Narração is "palavra20", not "palavra21"/],
  ];
  for (const [request, message] of outside) {
    const out = refusalOf(dir, request);
    assert.equal(out.reason, 'stretch-outside-narracao');
    assert.match(out.message, message);
  }
  assert.deepEqual(videosOf(dir), [VIDEO]);
});

test('a stretch that makes a Short shorter than 45 s or longer than 60 s is refused with its length', () => {
  const { dir, palavras } = longVideo();
  const tooShort = refusalOf(dir, stretchOf(palavras, FROM, 80));
  assert.equal(tooShort.reason, 'stretch-length');
  assert.equal(tooShort.duracaoSeg, 30.5);
  assert.match(tooShort.message, /lasts 30\.5 s; a Short lasts 45 to 60 s/);
  const tooLong = refusalOf(dir, stretchOf(palavras, FROM, 150));
  assert.equal(tooLong.reason, 'stretch-length');
  assert.equal(tooLong.duracaoSeg, 65.5);
  assert.deepEqual(videosOf(dir), [VIDEO]);
});

test('a Short is refused before the long Narração is locked, and after the long Narração changed', () => {
  const { dir, video, palavras } = longVideo();
  const lockFile = path.join(video, 'narracao', 'narracao.json');
  const lock = fs.readFileSync(lockFile, 'utf8');
  fs.rmSync(lockFile);
  assert.equal(refusalOf(dir, stretchOf(palavras, FROM, TO)).reason, 'narracao-not-locked');
  fs.writeFileSync(lockFile, lock);
  fs.appendFileSync(path.join(video, 'narracao', 'narracao.wav'), Buffer.from([0, 0]));
  assert.equal(refusalOf(dir, stretchOf(palavras, FROM, TO)).reason, 'narracao-changed');
  assert.deepEqual(videosOf(dir), [VIDEO]);
});

test('a Vídeo with no Narração yet, a Short of a Short and a Gravado Projeto cannot have a Short', () => {
  const { dir, palavras } = longVideo();
  assert.equal(novoCurto(dir, SHORT, stretchOf(palavras, FROM, TO)).created, true);
  const ofShort = run('novo-curto', dir, PROJETO, SHORT, 'Neto', JSON.stringify(withPromise('Neto', stretchOf(palavras, FROM, TO)))).out;
  assert.deepEqual([ofShort.created, ofShort.reason, ofShort.videoLongo], [false, 'not-long-video', VIDEO]);
  const unknown = run('novo-curto', dir, PROJETO, 'Nada', 'Curto', JSON.stringify(withPromise('Curto', stretchOf(palavras, FROM, TO)))).out;
  assert.deepEqual([unknown.created, unknown.reason], [false, 'unknown-video']);
  gravadoAprovado(dir);
  addVideo(dir, 'Minha Empresa', 'Gravado', 'Planejamento');
  const gravado = run('novo-curto', dir, 'Minha Empresa', 'Gravado', 'Curto', JSON.stringify(withPromise('Curto', stretchOf(palavras, FROM, TO)))).out;
  assert.deepEqual([gravado.created, gravado.reason], [false, 'not-narrado']);
});

test('a topic has three Shorts: the fourth is refused until one is archived, and a name is never used twice', () => {
  const { dir, palavras } = longVideo();
  createShorts(dir, 3);
  const fourth = refusalOf(dir, stretchOf(palavras, FROM, TO), 'Curto 4');
  assert.deepEqual([fourth.reason, fourth.curtos], ['shorts-limit', ['Curto 1', 'Curto 2', 'Curto 3']]);
  assert.equal(refusalOf(dir, stretchOf(palavras, FROM, TO), 'Curto 2').reason, 'already-exists');
  assert.equal(run('registrar-video', dir, PROJETO, 'Curto 3', JSON.stringify({ status: 'Arquivado' })).out.recorded, true);
  assert.equal(novoCurto(dir, 'Curto 4', stretchOf(palavras, FROM, TO)).created, true);
  assert.equal(refusalOf(dir, stretchOf(palavras, FROM, TO), 'a/b').reason, 'invalid-name');
});

test('a request that is not a stretch is refused with what it must hold', () => {
  const { dir, palavras } = longVideo();
  const bad = [
    ['not json', /not valid JSON/],
    [JSON.stringify({ inicio: wordRef(palavras, FROM) }), /fim must be \{indice, palavra\}/],
    [JSON.stringify({ ...stretchOf(palavras, FROM, TO), cortar: true }), /cortar is not an input of a Short/],
    [JSON.stringify(stretchOf(palavras, FROM, TO, { gancho: 'Uma linha.\nOutra linha.' })), /gancho must be one line/],
  ];
  for (const [text, message] of bad) {
    const out = run('novo-curto', dir, PROJETO, VIDEO, SHORT, text).out;
    assert.deepEqual([out.created, out.reason], [false, 'invalid-request']);
    assert.match(out.message, message);
  }
});

test('the Plano of a Short is checked against the Short\'s own Narração', () => {
  const { dir, palavras } = longVideo();
  novoCurto(dir, SHORT, stretchOf(palavras, FROM, TO));
  const short = folderOf(dir, SHORT);
  const words = readJsonFile(path.join(short, 'transcricao', 'palavras.json'));
  writePlano(short, planoNarrado({ duracao: 55.5, palavras: words, shots: 14 }));
  const ready = run('plano', dir, PROJETO, SHORT).out;
  assert.deepEqual([ready.checked, ready.pronto.plano, ready.problemas.plano], [true, true, []]);

  const past = planoNarrado({ duracao: 55.5, palavras: words, shots: 14 });
  past.cenas.at(-1).fim = 70;
  writePlano(short, past);
  assert.match(run('plano', dir, PROJETO, SHORT).out.problemas.plano.join('\n'), /after the Narração \(55\.5 s\)/);
});

test('the Short brings the assets the long Vídeo shows over its stretch, and their credits follow', () => {
  const { dir, video } = longVideo();
  const files = { 'ativos/a.png': 'a', 'ativos/b.png': 'b', 'gerados/c.png': 'c' };
  for (const [name, content] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(video, name)), { recursive: true });
    fs.writeFileSync(path.join(video, name), content);
  }
  recordAsset(dir, 'ativos/a.png', 1);
  recordAsset(dir, 'ativos/b.png', 2);
  const shot = (tipo, inicio, fim, ativo) => ({ tipo, inicio, fim, visual: 'cena', ativo });
  writePlano(video, { cenas: [shot('arquivo', 0, 30, 'ativos/a.png'), shot('arquivo', 30, 70, 'ativos/b.png'), shot('ia', 70, 120, 'gerados/c.png')] });
  const palavras = readJsonFile(path.join(video, 'transcricao', 'palavras.json'));
  const out = novoCurto(dir, SHORT, stretchOf(palavras, FROM, TO));
  assert.deepEqual(out.ativos, [
    { arquivo: 'ativos/a.png', tipo: 'arquivo', daCena: 1, registrado: true },
    { arquivo: 'ativos/b.png', tipo: 'arquivo', daCena: 2, registrado: true },
  ]);
  assert.equal(fs.readFileSync(path.join(folderOf(dir, SHORT), 'ativos', 'b.png'), 'utf8'), 'b');
  assert.equal(fs.existsSync(path.join(folderOf(dir, SHORT), 'gerados', 'c.png')), false);
  const credits = run('bloco-de-creditos', dir, PROJETO, SHORT).out;
  assert.deepEqual([credits.generated, credits.entradas], [true, 2]);
});

test('a clip the Short shows again comes with what it is, when it was filmed and how long it lasts', () => {
  const { dir, video } = longVideo();
  fs.mkdirSync(path.join(video, 'ativos'), { recursive: true });
  for (const name of ['voo.mp4', 'mar.mp4']) fs.writeFileSync(path.join(video, 'ativos', name), name);
  const filmed = (inicio, fim, ativo, footage) => ({
    tipo: 'arquivo', midia: 'video', inicio, fim, visual: 'cena', ativo, ...footage,
  });
  writePlano(video, { cenas: [filmed(0, 30, 'ativos/voo.mp4', { registro: 'acontecimento', gravadoEm: 'janeiro de 2016' }), filmed(30, 70.5, 'ativos/mar.mp4', { registro: 'ilustracao' })] });
  const palavras = readJsonFile(path.join(video, 'transcricao', 'palavras.json'));

  const { ativos } = novoCurto(dir, SHORT, stretchOf(palavras, FROM, TO));

  assert.deepEqual(ativos.map(({ midia, registro, gravadoEm, segundos }) => [midia, registro, gravadoEm, segundos]), [
    ['video', 'acontecimento', 'janeiro de 2016', 30], ['video', 'ilustracao', undefined, 40.5],
  ]);
});

test('a 3D shot the Short shows again comes with its level, its model and what it explains', () => {
  const { dir, video } = longVideo();
  const ativo = 'animacoes/01_barco.mp4';
  const facts = { nivel: 'explicativa', modelo: 'barco', entende: 'o peso no alto vira o barco', medidas: ['24 m de comprimento (laudo)'] };
  const card = (inicio, fim) => ({ tipo: 'cartao', inicio, fim, visual: 'a data', texto: 'Dia 1' });
  fs.mkdirSync(path.join(video, 'animacoes'), { recursive: true });
  fs.writeFileSync(path.join(video, ...ativo.split('/')), 'clipe');
  writePlano(video, { cenas: [card(0, 20), { tipo: 'animacao', inicio: 20, fim: 30, visual: 'o barco', ativo, ...facts }, card(30, 70.5)] });
  const palavras = readJsonFile(path.join(video, 'transcricao', 'palavras.json'));

  const { ativos } = novoCurto(dir, SHORT, stretchOf(palavras, FROM, TO));

  assert.deepEqual(ativos.map(({ arquivo, nivel, modelo, entende, medidas, segundos }) => ({ arquivo, nivel, modelo, entende, medidas, segundos })), [{ arquivo: ativo, ...facts, segundos: 10 }]);
  assert.equal(fs.readFileSync(path.join(folderOf(dir, SHORT), ...ativo.split('/')), 'utf8'), 'clipe');
});

test('a stretch that does not stand alone gets one narrated hook line before it, timed word by word', { skip: !hasShell && 'needs /bin/sh' }, () => {
  const speech = speechStandIn();
  try {
    const { dir, palavras } = longVideo();
    const created = novoCurto(dir, SHORT, withHook(palavras));
    assert.deepEqual([created.created, created.narracao], [true, 'aguardando-gancho']);
    assert.deepEqual(created.gancho, {
      texto: HOOK, pasta: 'narracao', arquivo: 'narracao/gancho.wav', nomeDoArquivo: 'gancho.wav', voz: { provedor: 'gemini', voz: 'Charon', estilo: '' },
    });
    const waiting = run('plano', dir, PROJETO, SHORT).out;
    assert.deepEqual([waiting.checked, waiting.reason], [false, 'no-plano']);

    const early = montar(dir, speech.hearing(heardWords(HOOK_WORDS)), speech.python, speech.modelos);
    assert.deepEqual([early.assembled, early.reason, early.texto], [false, 'gancho-not-narrated', HOOK]);

    narrateHook(dir);
    const out = montar(dir, speech.hearing(heardWords(HOOK_WORDS)), speech.python, speech.modelos);
    assert.equal(out.assembled, true, JSON.stringify(out));
    assert.deepEqual([out.duracaoSeg, out.ganchoSeg, out.palavras], [58.5, 3, 116]);

    const short = folderOf(dir, SHORT);
    const words = readJsonFile(path.join(short, 'transcricao', 'palavras.json'));
    assert.deepEqual(words.slice(0, 5).map(({ w }) => w), HOOK_WORDS);
    assert.deepEqual(words[5], { w: 'palavra20', s: 3.05, e: 3.45 });
    assert.equal(words.at(-1).e, 58.45);
    assert.equal(wavSamples(path.join(short, 'narracao', 'narracao.wav')), 58.5 * SAMPLE_RATE);
    assert.equal(readJsonFile(path.join(short, 'narracao', 'narracao.json')).duracaoSeg, 58.5);

    const planned = planoNarrado({ duracao: 58.5, palavras: words, shots: 14 });
    writePlano(short, planned);
    assert.deepEqual(run('plano', dir, PROJETO, SHORT).out.problemas.plano, []);
    const again = montar(dir, speech.hearing(heardWords(HOOK_WORDS)), speech.python, speech.modelos);
    assert.deepEqual([again.assembled, again.reason], [false, 'narracao-locked']);
  } finally {
    speech.remove();
  }
});

test('a hook line that states a fact the Dossiê does not carry is refused, one that restates a claim is not', () => {
  const { dir, video, palavras } = longVideo();
  const factual = 'Em 79 a cidade sumiu.';
  const refused = refusalOf(dir, withHook(palavras, factual));
  assert.equal(refused.reason, 'gancho-claimless');
  assert.deepEqual(refused.frases, [{ frase: factual, indicio: 'number' }]);
  assert.deepEqual(videosOf(dir), [VIDEO]);
  fs.writeFileSync(path.join(video, 'dossie.json'), JSON.stringify({ schemaVersion: 1, afirmacoes: [{ id: 'a1', frase: factual, fontes: [] }] }));
  assert.equal(novoCurto(dir, SHORT, withHook(palavras, factual)).created, true);
});

test('the hook line of a Short is refused when it is too long, misheard, or the speech model is missing', { skip: !hasShell && 'needs /bin/sh' }, () => {
  const speech = speechStandIn();
  try {
    const { dir, palavras } = longVideo();
    novoCurto(dir, SHORT, withHook(palavras));
    narrateHook(dir, 11);
    const long = montar(dir, speech.hearing(heardWords(HOOK_WORDS)), speech.python, speech.modelos);
    assert.deepEqual([long.reason, long.maximoSeg], ['gancho-too-long', 10]);
    narrateHook(dir, 7);
    const over = montar(dir, speech.hearing(heardWords(HOOK_WORDS)), speech.python, speech.modelos);
    assert.deepEqual([over.reason, over.duracaoSeg], ['short-length', 62.5]);
    narrateHook(dir, 3);
    const misheard = montar(dir, speech.hearing(heardWords(['Outra', 'frase', 'qualquer', 'bem', 'diferente'])), speech.python, speech.modelos);
    assert.deepEqual([misheard.reason, misheard.problemas.map(({ codigo }) => codigo)], ['not-ready', ['speech-differs']]);
    const noModel = montar(dir, speech.hearing(heardWords(HOOK_WORDS)), speech.pythonWithoutModel, speech.modelos);
    assert.equal(noModel.reason, 'speech-model-missing');
    assert.equal(fs.existsSync(path.join(folderOf(dir, SHORT), 'narracao', 'narracao.json')), false);
  } finally {
    speech.remove();
  }
});

test('montar-curto leaves a long Vídeo and a Short with no hook line alone', () => {
  const { dir, palavras } = longVideo();
  novoCurto(dir, SHORT, stretchOf(palavras, FROM, TO));
  const ofLong = run('montar-curto', dir, PROJETO, VIDEO, 'python', 'modelos').out;
  assert.deepEqual([ofLong.assembled, ofLong.reason], [false, 'not-curto']);
  const locked = run('montar-curto', dir, PROJETO, SHORT, 'python', 'modelos').out;
  assert.deepEqual([locked.assembled, locked.reason], [false, 'narracao-locked']);
});

const shortScriptOf = (words) => `${OWN_SCRIPT} ${Array(words - 11).fill('fim').join(' ')}.`;

function dossieOfShort(words, template) {
  const { dir } = longWithDossie();
  answerChannel(dir, PROJETO, { template: { ...readKit(dir, PROJETO).canal.template, ...template } });
  const created = novoCurto(dir, SHORT, ownScript({ roteiro: shortScriptOf(words) }));
  assert.equal(created.created, true, JSON.stringify(created));
  const { tamanho, problemas } = run('dossie', dir, PROJETO, SHORT).out;
  return { tamanho, size: problemas.filter(({ codigo }) => codigo === 'script-size').map(({ mensagem }) => mensagem) };
}

test('the script of a Short is held to what a Short may last at the channel\'s pace, never to the long Vídeo\'s length', () => {
  const template = { duracaoMin: 12.5, palavrasPorMinuto: 140.8 };
  const range = { alvo: null, minimo: 47, maximo: 140 };
  for (const words of [47, 105, 140]) assert.deepEqual(dossieOfShort(words, template), { tamanho: { palavras: words, ...range }, size: [] });
  for (const words of [46, 141]) {
    assert.deepEqual(dossieOfShort(words, template).size, [`the script has ${words} words; a Short of 20 to 60 s at the template's pace asks for 47 to 140`]);
  }
});

test('a Short\'s script needs only the channel\'s pace to be measured, and with no pace it has no length to meet', () => {
  assert.deepEqual(dossieOfShort(105, { duracaoMin: null, palavrasPorMinuto: 140.8 }).tamanho, { palavras: 105, alvo: null, minimo: 47, maximo: 140 });
  assert.deepEqual(dossieOfShort(12, { duracaoMin: 12.5, palavrasPorMinuto: null }), { tamanho: { palavras: 12, alvo: null, minimo: null, maximo: null }, size: [] });
});

test('a Short with a script of its own is narrated whole, shows the long Plano\'s scenes it names and has its own Dossiê', { skip: !hasShell && 'needs /bin/sh' }, () => {
  const speech = speechStandIn();
  try {
    const { dir } = longWithDossie();
    const created = novoCurto(dir, SHORT, ownScript());
    assert.deepEqual([created.created, created.narracao, created.trecho], [true, 'aguardando-roteiro', null], JSON.stringify(created));
    assert.deepEqual(created.roteiro, {
      texto: OWN_SCRIPT, pasta: 'narracao', arquivo: 'narracao/roteiro-curto.wav', nomeDoArquivo: 'roteiro-curto.wav', voz: { provedor: 'gemini', voz: 'Charon', estilo: '' }, afirmacoesProprias: 1,
    });
    assert.deepEqual(created.ativos.map(({ arquivo, daCena }) => [arquivo, daCena]), [['ativos/b.png', 2]]);

    const short = folderOf(dir, SHORT);
    assert.equal(fs.readFileSync(path.join(short, 'roteiro.md'), 'utf8'), `${OWN_SCRIPT}\n`);
    const dossie = readJsonFile(path.join(short, 'dossie.json'));
    assert.deepEqual(dossie.afirmacoes, [{
      id: 'c1', frase: RESTATED.frase, fontes: LONG_CLAIM.fontes, divergencia: null, reafirma: ['a1'],
    }]);
    const checked = run('dossie', dir, PROJETO, SHORT).out;
    assert.deepEqual(checked.frasesSemAfirmacao, []);
    assert.equal(checked.problemas.some(({ codigo }) => codigo === 'claim-not-in-script'), false);

    curtoJulgado(dir);
    const early = montarDoRoteiro(dir, speech);
    assert.deepEqual([early.assembled, early.reason, early.texto], [false, 'roteiro-not-narrated', OWN_SCRIPT]);

    narrateOwnScript(dir, 32);
    const out = montarDoRoteiro(dir, speech);
    assert.equal(out.assembled, true, JSON.stringify(out));
    assert.deepEqual([out.duracaoSeg, out.ganchoSeg, out.palavras], [32, null, 11]);
    assert.equal(wavSamples(path.join(short, 'narracao', 'narracao.wav')), 32 * SAMPLE_RATE);
    const words = readJsonFile(path.join(short, 'transcricao', 'palavras.json'));
    assert.deepEqual(words.map(({ w }) => w).slice(0, 3), ['Em', '79', 'Pompeia']);
    assert.equal(words.length, 11);

    writePlano(short, planoNarrado({ duracao: 32, palavras: words }));
    const plano = run('plano', dir, PROJETO, SHORT).out;
    assert.equal(plano.checked, true, JSON.stringify(plano));
  } finally {
    speech.remove();
  }
});

test('a Short\'s take is held against the script the Críticos judged, not the one the Short was created with, and a title line is not spoken', { skip: !hasShell && 'needs /bin/sh' }, () => {
  const speech = speechStandIn();
  try {
    const { dir } = longWithDossie();
    novoCurto(dir, SHORT, ownScript({ roteiro: `${OWN_SCRIPT} E esta frase saiu na revisão.` }));
    const roteiro = path.join(folderOf(dir, SHORT), 'roteiro.md');
    fs.writeFileSync(roteiro, `# Gancho\n\n${OWN_SCRIPT}\n`);
    curtoJulgado(dir);
    assert.equal(montarDoRoteiro(dir, speech).texto, OWN_SCRIPT);
    narrateOwnScript(dir, 32);
    const out = montarDoRoteiro(dir, speech);
    assert.deepEqual([out.assembled, out.palavras], [true, 11], JSON.stringify(out));
  } finally {
    speech.remove();
  }
});

test('a new take of the long Narração leaves a Short with a script of its own as it is, and refuses one cut from the old take', { skip: !hasShell && 'needs /bin/sh' }, () => {
  const speech = speechStandIn();
  const retake = (dir) => {
    const audio = path.join(folderOf(dir, VIDEO), 'narracao', 'narracao.wav');
    const lockFile = path.join(folderOf(dir, VIDEO), 'narracao', 'narracao.json');
    fs.appendFileSync(audio, Buffer.from([0, 0]));
    fs.writeFileSync(lockFile, JSON.stringify({ ...readJsonFile(lockFile), sha256: createHash('sha256').update(fs.readFileSync(audio)).digest('hex') }));
  };
  try {
    const own = longWithDossie();
    novoCurto(own.dir, SHORT, ownScript());
    curtoJulgado(own.dir);
    retake(own.dir);
    narrateOwnScript(own.dir, 32);
    assert.equal(montarDoRoteiro(own.dir, speech).assembled, true);

    const cut = longVideo();
    novoCurto(cut.dir, SHORT, withHook(cut.palavras));
    retake(cut.dir);
    assert.equal(montar(cut.dir, speech).reason, 'narracao-changed');
  } finally {
    speech.remove();
  }
});

test('a Short\'s own narration lasts 20 to 60 seconds', { skip: !hasShell && 'needs /bin/sh' }, () => {
  const speech = speechStandIn();
  try {
    const { dir } = longWithDossie();
    novoCurto(dir, SHORT, ownScript());
    curtoJulgado(dir);
    for (const [seconds, reason] of [[15, 'short-length'], [61, 'short-length']]) {
      narrateOwnScript(dir, seconds);
      const out = montarDoRoteiro(dir, speech);
      assert.deepEqual([out.assembled, out.reason, out.duracaoSeg], [false, reason, seconds]);
    }
    narrateOwnScript(dir, 20);
    const misheard = montar(dir, speech.hearing(heardWords(['Outra', 'frase', 'qualquer'])), speech.python, speech.modelos);
    assert.equal(misheard.reason, 'not-ready');
    assert.ok(misheard.problemas.some(({ codigo }) => codigo === 'speech-differs'));
    assert.equal(fs.existsSync(path.join(folderOf(dir, SHORT), 'narracao', 'narracao.json')), false);
  } finally {
    speech.remove();
  }
});

test('a Short\'s own script is refused when a fact has no claim, a restated claim is unknown or unsaid, or a scene is not in the long Plano', () => {
  const { dir } = longWithDossie();
  const cases = [
    [ownScript({ afirmacoes: [] }), 'roteiro-claimless'],
    [ownScript({ afirmacoes: [{ ...RESTATED, de: ['zz'] }] }), 'afirmacao-unknown'],
    [ownScript({ afirmacoes: [RESTATED, { id: 'c2', frase: 'Pompeia virou cinza.', de: ['a1'] }] }), 'afirmacao-not-in-roteiro'],
    [ownScript({ cenas: [3] }), 'cenas-outside-plano'],
    [ownScript({ afirmacoes: [{ ...RESTATED, id: 'a1' }] }), 'invalid-request'],
    [{ ...ownScript(), inicio: { indice: 1, palavra: 'x' } }, 'invalid-request'],
    [{ roteiro: OWN_SCRIPT }, 'invalid-request'],
    [{ ...stretchOf(readJsonFile(path.join(folderOf(dir, VIDEO), 'transcricao', 'palavras.json')), FROM, TO), cenas: [1] }, 'invalid-request'],
  ];
  for (const [request, reason] of cases) assert.equal(refusalOf(dir, request).reason, reason, JSON.stringify(request));
  assert.deepEqual(videosOf(dir), [VIDEO]);
});

test('a Short keeps a pace of its own, a new image every 3 to 5 seconds, whatever the long Vídeo\'s template', () => {
  const { dir, palavras } = longVideo();
  novoCurto(dir, SHORT, stretchOf(palavras, FROM, TO));
  const short = folderOf(dir, SHORT);
  const words = readJsonFile(path.join(short, 'transcricao', 'palavras.json'));
  const paceOf = (shots) => {
    writePlano(short, planoNarrado({ duracao: 55.5, palavras: words, shots }));
    const out = run('plano', dir, PROJETO, SHORT).out;
    return [out.ritmo, out.problemas.plano.filter((problem) => problem.includes('shots a minute'))];
  };
  const [steady, none] = paceOf(14);
  assert.deepEqual([steady.alvo, steady.faixa, none], [null, { minimo: 12, maximo: 20 }, []]);
  for (const shots of [8, 28]) {
    const [, slow] = paceOf(shots);
    assert.equal(slow.length, 1, `${shots} shots`);
    assert.match(slow[0], /a Short asks for 12 to 20/);
  }
});
