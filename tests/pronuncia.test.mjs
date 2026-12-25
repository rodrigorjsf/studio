import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { cleanup, run } from './support/narrado.mjs';
import { callTool, openSession } from './support/mcp-session.mjs';
import { environmentOf } from './support/service-access.mjs';
import { VOICE_PROVIDERS, providerVoicing } from './support/fake-voices.mjs';
import {
  PROJETO, VIDEO, assemble, hasShell, heardByStretch, listarNomes, longSentence, narracaoFile, narrarTudo, pastaDoVideo, speechStandIn, stageOf, videoNarrando,
} from './support/narracao.mjs';
import {
  OWN_SCRIPT, SHORT, folderOf, longWithDossie, montarDoRoteiro, narrateOwnScript, novoCurto, ownScript,
} from './support/curto.mjs';
import { curtoAprovado } from './support/curto-espectador.mjs';
import { criticosAprovam } from './support/roteiro.mjs';

const speech = speechStandIn();
after(() => {
  cleanup();
  speech.remove();
});

const needsShell = hasShell ? {} : { skip: 'needs /bin/sh to stand in for the computer\'s Python' };
const GEMINI = VOICE_PROVIDERS.find((spec) => spec.id === 'gemini');
const GOOGLE = VOICE_PROVIDERS.find((spec) => spec.id === 'google-tts');
const KEY = 'sk-pronuncia-NEVER-LEAK-0123456789';

const SCRIPT = [
  '# O aviso',
  '',
  'Era de tarde em Mariana, no interior de Minas Gerais.',
  '',
  'Um pai, Wesley Izabel, procurava a filha. Segundo Izabel, ninguém avisou.',
  '',
  '# O navio',
  '',
  'Longe dali, Francesco Schettino deixou o navio.',
].join('\n');

const WESLEY = {
  nome: 'Wesley Izabel', tipo: 'pessoa', quem: 'pai de uma vítima', nacionalidade: 'brasileira', som: 'uéslei izabél', fonte: 'nome inglês de um brasileiro: W com som de U',
};
const SCHETTINO = {
  nome: 'Francesco Schettino', tipo: 'pessoa', quem: 'comandante do navio', nacionalidade: 'italiana', idioma: 'italiano', fonte: 'https://example.org/schettino',
};
const COMUNS = ['Mariana', 'Minas Gerais'];

const narrando = (spec, { estilo = '', lista = { nomes: [WESLEY, SCHETTINO], comuns: COMUNS }, roteiro = SCRIPT } = {}) => {
  const dir = videoNarrando({ roteiro, voz: { provedor: spec.id, voz: spec.voice, estilo } });
  if (lista) listarNomes(pastaDoVideo(dir), lista);
  return dir;
};
const narracaoFolder = (dir) => path.join(pastaDoVideo(dir), 'narracao');
const audioIn = (dir) => fs.readdirSync(narracaoFolder(dir)).filter((name) => name.endsWith('.wav'));
const answerOf = (result) => JSON.parse(result.content[0].text);

async function narrate(dir, spec, args = { pendentes: true }) {
  const provider = await providerVoicing(spec, KEY);
  const { server } = await openSession(environmentOf(spec, KEY, provider.url));
  const { estilo } = stageOf(dir).voz ?? {};
  const result = await callTool(server, 'narrate', {
    provider: spec.id, voice: spec.voice, folder: narracaoFolder(dir), ...(estilo ? { style: estilo } : {}), ...args,
  });
  return { result, provider };
}

test('narracao says which names of the script the list does not have yet, with their stretches, and which have a spelling with more than one reading', () => {
  const dir = narrando(GEMINI, { lista: null });

  assert.deepEqual(stageOf(dir).pronuncia, {
    arquivo: 'narracao/pronuncia.json',
    pronta: false,
    faltam: [
      { nome: 'Mariana', trechos: [1] },
      { nome: 'Minas Gerais', trechos: [1] },
      { nome: 'Wesley Izabel', trechos: [2], grafiaEstrangeira: true },
      { nome: 'Francesco Schettino', trechos: [3], grafiaEstrangeira: true },
    ],
    problemas: [],
  });
  listarNomes(pastaDoVideo(dir), { nomes: [WESLEY, SCHETTINO], comuns: COMUNS });
  assert.deepEqual(stageOf(dir).pronuncia, {
    arquivo: 'narracao/pronuncia.json', pronta: true, faltam: [], problemas: [],
  });
});

test('nothing is narrated while a name is missing from the list: neither the batch nor one stretch calls the provider', async () => {
  const dir = narrando(GEMINI, { lista: { comuns: COMUNS } });
  const { trechos } = stageOf(dir);

  const batch = await narrate(dir, GEMINI);
  const single = await narrate(dir, GEMINI, { text: trechos[1].texto, fileName: 'trecho-002.wav' });
  const withoutNames = await narrate(dir, GEMINI, { text: trechos[0].texto, fileName: 'trecho-001.wav' });

  assert.equal(batch.result.structuredContent.reason, 'names-missing');
  assert.deepEqual(batch.result.structuredContent.faltam.map(({ nome }) => nome), ['Wesley Izabel', 'Francesco Schettino']);
  assert.match(batch.result.structuredContent.message, /Wesley Izabel, Francesco Schettino/);
  assert.equal(single.result.structuredContent.reason, 'names-missing');
  assert.deepEqual(single.result.structuredContent.faltam.map(({ nome }) => nome), ['Wesley Izabel']);
  assert.deepEqual([batch.provider.requests, single.provider.requests], [[], []]);
  assert.notEqual(withoutNames.result.isError, true);
  assert.deepEqual(audioIn(dir), ['trecho-001.wav']);
});

test('with a voice that takes an instruction, each stretch asks only for the names it says and the script goes unchanged', async () => {
  const dir = narrando(GEMINI, { estilo: 'calmo.' });
  const texts = stageOf(dir).trechos.map(({ texto }) => texto);

  const { result, provider } = await narrate(dir, GEMINI);

  assert.deepEqual(provider.heardTexts, texts);
  assert.deepEqual(provider.heardRequests.map(({ style }) => style), [
    'calmo.',
    'calmo. Pronúncia dos nomes neste trecho: "Wesley Izabel" soa "uéslei izabél".',
    'calmo. Pronúncia dos nomes neste trecho: "Francesco Schettino" é dito na pronúncia original em italiano, sem aportuguesar.',
  ]);
  assert.deepEqual(answerOf(result).narrados.map(({ nomes }) => nomes), [
    undefined,
    [{ nome: 'Wesley Izabel', como: 'instrucao' }, { nome: 'Izabel', como: 'instrucao' }],
    [{ nome: 'Francesco Schettino', como: 'instrucao' }],
  ]);
});

test('a foreign name with a sound is asked for in its language and by its sound, in the words the listening test approved', async () => {
  const dir = narrando(GEMINI, { lista: { nomes: [WESLEY, { ...SCHETTINO, som: 'frantchésco squetíno' }], comuns: COMUNS } });
  const { provider } = await narrate(dir, GEMINI);
  assert.equal(provider.heardRequests[2].style, 'Pronúncia dos nomes neste trecho: "Francesco Schettino" é dito na pronúncia original em italiano, sem aportuguesar; soa aproximadamente "frantchésco squetíno".');
});

test('a name marked trocarNoTexto is written by its sound only in what the voice hears, and the narration still matches the script', async () => {
  const dir = narrando(GEMINI, { lista: { nomes: [{ ...WESLEY, trocarNoTexto: true }, SCHETTINO], comuns: COMUNS } });

  const { result, provider } = await narrate(dir, GEMINI);

  assert.equal(provider.heardTexts[1], 'Um pai, uéslei izabél, procurava a filha. Segundo izabél, ninguém avisou.');
  assert.equal(provider.heardRequests[1].style, undefined);
  assert.deepEqual(answerOf(result).narrados[1].nomes, [{ nome: 'Wesley Izabel', como: 'texto' }, { nome: 'Izabel', como: 'texto' }]);
  assert.equal(assemble(dir).assembled, true);
  assert.equal(stageOf(dir).montada, true);
  const map = JSON.parse(fs.readFileSync(narracaoFile(dir, 'trechos.json'), 'utf8'));
  assert.equal(map.trechos[1].texto, 'Um pai, Wesley Izabel, procurava a filha. Segundo Izabel, ninguém avisou.');
});

test('a voice that takes no instruction hears a Brazilian name by its sound, and the answer says which name went with no indication', async () => {
  const dir = narrando(GOOGLE);

  const { result, provider } = await narrate(dir, GOOGLE);

  assert.equal(provider.heardTexts[1], 'Um pai, uéslei izabél, procurava a filha. Segundo izabél, ninguém avisou.');
  assert.equal(provider.heardTexts[2], 'Longe dali, Francesco Schettino deixou o navio.');
  assert.deepEqual(answerOf(result).narrados[2].nomes, [{ nome: 'Francesco Schettino', como: 'sem-indicacao' }]);
});

const invalidLists = [
  ['a person with no nationality', { nomes: [{ ...WESLEY, nacionalidade: undefined }] }, /Wesley Izabel: nacionalidade is needed/],
  ['a person whose reading is chosen by hand', { nomes: [{ ...WESLEY, leitura: 'original' }] }, /the nacionalidade decides it/],
  ['a Brazilian name with no sound', { nomes: [{ ...WESLEY, som: undefined }] }, /som is needed/],
  ['a foreign name with no language', { nomes: [{ ...SCHETTINO, idioma: undefined }] }, /idioma is needed/],
  ['a name with no source', { nomes: [{ ...WESLEY, fonte: '' }] }, /fonte must say/],
  ['a name to write by its sound with no sound', { nomes: [{ ...SCHETTINO, trocarNoTexto: true }] }, /trocarNoTexto writes the som/],
  ['a name with W among the common ones', { comuns: ['Wesley Izabel'] }, /goes in nomes/],
  ['a spelling Portuguese does not have among the common ones', { comuns: ['Hiroshi'] }, /goes in nomes/],
  ['a field that does not exist', { nomes: [{ ...WESLEY, pais: 'Brasil' }] }, /pais is not a field/],
];

for (const [name, lista, message] of invalidLists) {
  test(`the list refuses ${name}, and nothing is narrated`, async () => {
    const dir = narrando(GEMINI, { lista });

    const { problemas, pronta } = stageOf(dir).pronuncia;
    const { result, provider } = await narrate(dir, GEMINI);

    assert.equal(pronta, false);
    assert.equal(problemas.length, 1);
    assert.match(problemas[0], message);
    assert.equal(result.structuredContent.reason, 'names-invalid');
    assert.match(result.structuredContent.message, message);
    assert.deepEqual(provider.requests, []);
  });
}

test('a list that is not JSON is refused by name, never read as empty', () => {
  const dir = narrando(GEMINI, { lista: null });
  fs.mkdirSync(narracaoFolder(dir), { recursive: true });
  fs.writeFileSync(narracaoFile(dir, 'pronuncia.json'), '{ nomes: ');
  const { pronta, problemas } = stageOf(dir).pronuncia;
  assert.equal(pronta, false);
  assert.match(problemas[0], /not valid JSON/);
});

const missingIn = (roteiro) => stageOf(narrando(GEMINI, { lista: null, roteiro })).pronuncia.faltam.map(({ nome }) => nome);

test('a word is a name by where it stands: not for opening a sentence, nor for being a century or a unit', () => {
  assert.deepEqual(missingIn('Segundo Helio, foi no século XX. Na Inglaterra, ninguém soube. Fugiram 49 km.'), ['Helio', 'Inglaterra']);
  assert.deepEqual(missingIn('Sandra Lima corria. O software falhou. Ela disse: "Corre, menina."'), ['Sandra Lima', 'software']);
});

test('a name that only opens a sentence is found when the script names it elsewhere', () => {
  assert.deepEqual(missingIn('A moto era de Paula.\n\nPaula desceu a rua.'), ['Paula']);
  const dir = narrando(GEMINI, { lista: null, roteiro: 'A moto era de Paula.\n\nPaula desceu a rua.' });
  assert.deepEqual(stageOf(dir).pronuncia.faltam, [{ nome: 'Paula', trechos: [1, 2] }]);
});

test('a surname said alone is covered by the whole name, and two names joined by e are two', () => {
  assert.deepEqual(missingIn('Augusto Cassaniga subiu. Depois, só Cassaniga desceu, com Ana e Rui da Silva.'), ['Augusto Cassaniga', 'Ana', 'Rui da Silva']);
});

test('a name after a title or an initial is a name, and the title is not', () => {
  assert.deepEqual(missingIn('O capitão, Sr. Schettino, negou tudo. Ninguém acreditou no Dr. Hoffmann, da Av. Paulista.'), ['Schettino', 'Hoffmann', 'Paulista']);
  assert.deepEqual(missingIn('O general George S. Patton falou. Com ele, George H. Bush e J. J. Abrams.'), ['George S. Patton', 'George H. Bush', 'Abrams']);
  assert.deepEqual(missingIn('O Cmte. Schettino negou. Quem escreveu foi J. K. Rowling.'), ['Schettino', 'Rowling']);
  assert.deepEqual(missingIn('Schettino fugiu antes de todos.'), ['Schettino']);
  assert.deepEqual(missingIn('Era o plano B. Hoje ninguém lembra. Tomou vitamina C. Depois dormiu.'), []);
});

const missingWith = (roteiro, lista) => stageOf(narrando(GEMINI, { roteiro, lista })).pronuncia.faltam.map(({ nome }) => nome);
const KENNEDY = {
  ...SCHETTINO, nome: 'John Kennedy', quem: 'presidente', nacionalidade: 'americana', idioma: 'inglês',
};
const SNIPES = { ...KENNEDY, nome: 'Wesley Snipes', quem: 'ator' };

test('a word of a listed name inside another name decides nothing: the other person is missing whole', () => {
  assert.deepEqual(missingWith('O ator Wesley Snipes chegou.', { nomes: [WESLEY], comuns: [] }), ['Wesley Snipes']);
  assert.deepEqual(missingWith('O ator Wesley Snipes chegou.', { nomes: [WESLEY, { ...KENNEDY, nome: 'Snipes' }], comuns: [] }), ['Wesley Snipes']);
  assert.deepEqual(missingWith('O ator Wesley Snipes chegou.', { nomes: [WESLEY, SNIPES], comuns: [] }), []);
  assert.deepEqual(missingWith('O piloto John Silva decolou.', { nomes: [KENNEDY], comuns: ['Maria Silva'] }), ['John Silva']);
  assert.deepEqual(missingWith('O irmão, John da Silva, ficou.', { nomes: [KENNEDY], comuns: ['Silva'] }), ['John da Silva']);
  assert.deepEqual(missingWith('O piloto Carlos Kennedy decolou.', { nomes: [KENNEDY], comuns: ['Carlos'] }), ['Carlos Kennedy']);
  assert.deepEqual(missingWith('Ali, John Kennedy parou.', { nomes: [{ ...KENNEDY, nome: 'John F. Kennedy' }], comuns: [] }), []);
  assert.deepEqual(missingWith('O capitão Schettino da Costa Crociere fugiu.', { nomes: [SCHETTINO], comuns: ['Costa Crociere'] }), []);
});

test('a word that only opens the sentence and is listed as common does not join the name after it', () => {
  assert.deepEqual(missingWith('Fugiram Wesley e a filha.', { nomes: [WESLEY], comuns: [] }), ['Fugiram Wesley']);
  assert.deepEqual(missingWith('Fugiram Wesley e a filha.', { nomes: [WESLEY], comuns: ['Fugiram'] }), []);
});

test('a listed surname beside a listed word that is no part of the name keeps its reading, and one entry for the surname settles the rest', () => {
  assert.deepEqual(missingWith('O PM Wesley atirou.', { nomes: [WESLEY], comuns: ['PM'] }), []);
  assert.deepEqual(missingWith('A Alemanha de Kennedy mudou.', { nomes: [KENNEDY], comuns: ['Alemanha'] }), []);
  assert.deepEqual(missingWith('Na Itália Schettino virou símbolo.', { nomes: [SCHETTINO], comuns: ['Itália'] }), ['Itália Schettino']);
  assert.deepEqual(missingWith('Na Itália Schettino virou símbolo.', { nomes: [SCHETTINO, { ...SCHETTINO, nome: 'Schettino' }], comuns: ['Itália'] }), []);
  assert.deepEqual(missingWith('Carlos Kennedy decolou. Era de Carlos.', { nomes: [KENNEDY], comuns: ['Carlos'] }), ['Carlos Kennedy']);
});

test('a word said alone is missing while the names that hold it disagree, or none gives its sound', () => {
  assert.deepEqual(missingWith('Ali, Wesley parou.', { nomes: [WESLEY, SNIPES], comuns: [] }), ['Wesley']);
  assert.deepEqual(missingWith('Ali, Wesley parou.', { nomes: [WESLEY, SNIPES, { ...WESLEY, nome: 'Wesley', som: 'uéslei' }], comuns: [] }), []);
  assert.deepEqual(missingWith('Ali, Izabel parou.', { nomes: [{ ...WESLEY, som: 'uéslei-izabél' }], comuns: [] }), ['Izabel']);
  assert.deepEqual(missingWith('Ali, Kennedy parou.', { nomes: [KENNEDY, { ...KENNEDY, nome: 'Robert Kennedy' }], comuns: [] }), []);
});

test('a list saved with a byte order mark is read', () => {
  const dir = narrando(GEMINI);
  const file = narracaoFile(dir, 'pronuncia.json');
  fs.writeFileSync(file, `\uFEFF${fs.readFileSync(file, 'utf8')}`);
  assert.equal(stageOf(dir).pronuncia.pronta, true);
});

test('after the alignment, the names of the list come back with the moment each is said, how it is read and what the model heard', needsShell, () => {
  const dir = narrando(GEMINI);
  narrarTudo(dir, [2, 2.4, 1.4]);
  assert.equal(assemble(dir).assembled, true);
  const wordsAt = (words) => words.map((w, index) => ({ w, s: index * 0.2, e: index * 0.2 + 0.15 }));
  const heard = [
    wordsAt(['Era', 'de', 'tarde', 'em', 'Mariana', 'no', 'interior', 'de', 'Minas', 'Gerais']),
    wordsAt(['Um', 'pai', 'Uesli', 'Izabel', 'procurava', 'a', 'filha', 'Segundo', 'Izabel', 'ninguém', 'avisou']),
    wordsAt(['Longe', 'dali', 'Francesco', 'Schettino', 'deixou', 'o', 'navio']),
  ];

  const out = speech.align(dir, heard);

  assert.equal(out.aligned, true);
  const map = JSON.parse(fs.readFileSync(narracaoFile(dir, 'trechos.json'), 'utf8'));
  const clockAt = (stretch, seconds) => `0:${String(Math.floor(map.trechos[stretch].inicio + seconds)).padStart(2, '0')}`;
  assert.deepEqual(out.nomesParaOuvir, [
    {
      trecho: 2, nome: 'Wesley Izabel', momento: clockAt(1, 0.4), leitura: 'brasileira', som: 'uéslei izabél', ouvida: 'Uesli Izabel',
    },
    {
      trecho: 2, nome: 'Izabel', momento: clockAt(1, 1.6), leitura: 'brasileira', som: 'izabél',
    },
    {
      trecho: 3, nome: 'Francesco Schettino', momento: clockAt(2, 0.4), leitura: 'original (italiano)',
    },
  ]);
});

test('a locked Narração asks for no list, and one reopened stretch asks only for its own names', needsShell, async () => {
  const dir = videoNarrando();
  narrarTudo(dir);
  assemble(dir);
  speech.align(dir, heardByStretch());
  assert.equal(run('aprovar-narracao', dir, PROJETO, VIDEO).out.approved, true);
  fs.rmSync(narracaoFile(dir, 'pronuncia.json'));
  assert.deepEqual(stageOf(dir).pronuncia, {
    arquivo: 'narracao/pronuncia.json', pronta: true, faltam: [], problemas: [],
  });

  assert.equal(run('reabrir-trechos', dir, PROJETO, VIDEO, JSON.stringify({ trechos: [3], pedido: 'Regrave o trecho 3.' })).out.reopened, true);
  assert.deepEqual(stageOf(dir).pronuncia.faltam, []);
  run('desfazer-reabertura', dir, PROJETO, VIDEO);

  assert.equal(run('reabrir-trechos', dir, PROJETO, VIDEO, JSON.stringify({ trechos: [2], pedido: 'Regrave o trecho 2.' })).out.reopened, true);
  assert.deepEqual(stageOf(dir).pronuncia.faltam.map(({ nome, trechos }) => [nome, trechos]), [['Jovem', [2]], ['Vesúvio', [2]]]);
  const refused = await narrate(dir, GEMINI);
  assert.equal(refused.result.structuredContent.reason, 'names-missing');
  assert.deepEqual(refused.provider.requests, []);
});

test('a word said twice in a stretch comes back at the first moment, or at the one the model heard differently', needsShell, () => {
  const roteiro = 'Ali, Izabel parou. Então Izabel correu. Depois, Izabel voltou.';
  const align = (heardIn) => {
    const dir = narrando(GEMINI, { roteiro });
    narrarTudo(dir, [2.4]);
    assert.equal(assemble(dir).assembled, true);
    const words = ['Ali', 'Izabel', 'parou', 'Então', 'Izabel', 'correu', 'Depois', 'Izabel', 'voltou'];
    return speech.align(dir, [words.map((w, index) => ({ w: index === heardIn ? 'Isabela' : w, s: index * 0.25, e: index * 0.25 + 0.2 }))]).nomesParaOuvir;
  };
  const izabel = {
    trecho: 1, nome: 'Izabel', leitura: 'brasileira', som: 'izabél',
  };
  assert.deepEqual(align(null), [{ ...izabel, momento: '0:00' }]);
  assert.deepEqual(align(1), [{ ...izabel, momento: '0:00', ouvida: 'Isabela' }]);
  assert.deepEqual(align(4), [{ ...izabel, momento: '0:01', ouvida: 'Isabela' }]);
});

test('a Short starts with the long Vídeo\'s list of names', () => {
  const { dir, video } = longWithDossie();
  assert.equal(novoCurto(dir, SHORT, ownScript()).created, true);
  const listOf = (folder) => fs.readFileSync(path.join(folder, 'narracao', 'pronuncia.json'), 'utf8');
  assert.equal(listOf(folderOf(dir, SHORT)), listOf(video));
  assert.match(OWN_SCRIPT, /Pompeia/);
});

test('a Short with a name its list does not have is not narrated, and its names come back when the take is locked', needsShell, async () => {
  const { dir } = longWithDossie();
  assert.equal(novoCurto(dir, SHORT, ownScript()).created, true);
  criticosAprovam(dir, SHORT);
  assert.equal(curtoAprovado(dir).recorded, true);
  const short = folderOf(dir, SHORT);
  const request = { text: OWN_SCRIPT, folder: path.join(short, 'narracao'), fileName: 'roteiro-curto.wav' };

  listarNomes(short, { comuns: [] });
  const refused = await narrate(dir, GEMINI, request);
  listarNomes(short, {
    nomes: [{
      nome: 'Pompeia', tipo: 'outro', quem: 'cidade', leitura: 'brasileira', som: 'pompéia', fonte: 'uso corrente',
    }],
    comuns: [],
  });
  const narrated = await narrate(dir, GEMINI, request);

  assert.equal(refused.result.structuredContent.reason, 'names-missing');
  assert.deepEqual(refused.result.structuredContent.faltam.map(({ nome }) => nome), ['Pompeia']);
  assert.deepEqual(refused.provider.requests, []);
  assert.deepEqual(answerOf(narrated.result).nomes, [{ nome: 'Pompeia', como: 'instrucao' }]);
  narrateOwnScript(dir, 32);
  const { assembled, nomesParaOuvir } = montarDoRoteiro(dir, speech);
  assert.equal(assembled, true);
  assert.deepEqual(nomesParaOuvir.map(({ nome, momento, leitura }) => [nome, momento, leitura]), [['Pompeia', '0:00', 'brasileira']]);
});

test('a text the voice takes in two pieces names in each piece only the names it says', async () => {
  const dir = narrando(GEMINI);
  const text = `Um pai, Wesley Izabel, chorou. ${longSentence(4100)} Ali, Francesco Schettino fugiu.`;

  const { provider } = await narrate(dir, GEMINI, { text, fileName: 'trecho-009.wav' });

  const styles = provider.heardRequests.map(({ style }) => style ?? '');
  assert.ok(styles.length > 1);
  assert.deepEqual(provider.heardTexts.map((heard) => [heard.includes('Wesley'), heard.includes('Schettino')]), styles.map((style) => [style.includes('Wesley'), style.includes('Schettino')]));
  assert.ok(styles.every((style) => !(style.includes('Wesley') && style.includes('Schettino'))));
});

test('a folder inside the Vídeo asks for the same list', async () => {
  const dir = narrando(GEMINI, { lista: { comuns: COMUNS } });
  const folder = path.join(narracaoFolder(dir), 'testes', 'puck');
  fs.mkdirSync(folder, { recursive: true });
  const { result, provider } = await narrate(dir, GEMINI, { text: 'Wesley Izabel chegou.', folder, fileName: 'puck.wav' });
  assert.equal(result.structuredContent.reason, 'names-missing');
  assert.deepEqual(provider.requests, []);
});

test('a text narrated outside a Vídeo, such as a voice audition, asks for no list', async () => {
  const dir = narrando(GEMINI, { lista: null });
  const folder = path.join(pastaDoVideo(dir), '..', '..', 'vozes');
  fs.mkdirSync(folder);
  const { result, provider } = await narrate(dir, GEMINI, { text: 'Wesley Izabel chegou.', folder, fileName: 'puck.wav' });
  assert.notEqual(result.isError, true);
  assert.deepEqual(provider.heardRequests.map(({ style }) => style), [undefined]);
});

test('the names of the skill\'s example list are a valid list', () => {
  const skill = fs.readFileSync(new URL('../plugin/estudio/skills/estudio/references/pronuncia.md', import.meta.url), 'utf8');
  const example = JSON.parse(/```json\n([\s\S]*?)\n```/.exec(skill)[1]);
  const dir = narrando(GEMINI, { lista: example });
  assert.deepEqual(stageOf(dir).pronuncia.problemas, []);
  assert.equal(run('narracao', dir, PROJETO, VIDEO).code, 0);
});
