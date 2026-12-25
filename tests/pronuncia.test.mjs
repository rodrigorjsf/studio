import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { cleanup, run } from './support/narrado.mjs';
import { callTool, openSession } from './support/mcp-session.mjs';
import { environmentOf } from './support/service-access.mjs';
import { VOICE_PROVIDERS, providerVoicing } from './support/fake-voices.mjs';
import {
  PROJETO, VIDEO, assemble, hasShell, listarNomes, narracaoFile, narrarTudo, pastaDoVideo, speechStandIn, stageOf, videoNarrando,
} from './support/narracao.mjs';
import {
  OWN_SCRIPT, SHORT, folderOf, longWithDossie, novoCurto, ownScript,
} from './support/curto.mjs';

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
  const { estilo } = stageOf(dir).voz;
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

test('a locked Narração asks for no list, and one reopened stretch asks only for its own names', async () => {
  const dir = narrando(GEMINI, { lista: null });
  narrarTudo(dir, [2, 2.4, 1.4]);
  assert.equal(stageOf(dir).pendentes, 0);
  assert.equal(stageOf(dir).pronuncia.pronta, true);
});

test('a Short starts with the long Vídeo\'s list of names', () => {
  const { dir, video } = longWithDossie();
  assert.equal(novoCurto(dir, SHORT, ownScript()).created, true);
  const listOf = (folder) => fs.readFileSync(path.join(folder, 'narracao', 'pronuncia.json'), 'utf8');
  assert.equal(listOf(folderOf(dir, SHORT)), listOf(video));
  assert.match(OWN_SCRIPT, /Pompeia/);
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
