import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { cleanup } from './support/narrado.mjs';
import { callTool, openSession } from './support/mcp-session.mjs';
import { environmentOf } from './support/service-access.mjs';
import { VOICE_PROVIDERS, providerVoicing } from './support/fake-voices.mjs';
import {
  HOOK, OWN_SCRIPT, SHORT, folderOf, longVideo, longWithDossie, novoCurto, ownScript, withHook,
} from './support/curto.mjs';
import {
  changeScript, curtoAprovado, curtoReprovado, withoutPromise,
} from './support/curto-espectador.mjs';
import {
  CRITICO_DE_ROTEIRO, SEM_GANCHO, critico, criticosAprovam, verificador, verificadorAprova,
} from './support/roteiro.mjs';

after(cleanup);

const GOOGLE = VOICE_PROVIDERS.find((spec) => spec.id === 'google-tts');
const KEY = 'sk-curto-NEVER-LEAK-0123456789';
const OWN_AUDIO = 'roteiro-curto.wav';
const HOOK_AUDIO = 'gancho.wav';
const VERIFICADOR = 'verificador-de-fatos';
const ESPECTADOR = 'critico-do-espectador';
const OTHER = 'Pompeia Curto 2';

const ownScriptShort = () => {
  const { dir } = longWithDossie();
  assert.equal(novoCurto(dir, SHORT, ownScript()).created, true);
  return dir;
};

const hookShort = () => {
  const { dir, palavras } = longVideo();
  assert.equal(novoCurto(dir, SHORT, withHook(palavras)).created, true);
  return dir;
};

const viewerApproves = (dir, short = SHORT) => assert.equal(curtoAprovado(dir, {}, short).recorded, true);

const allApprove = (dir, short = SHORT) => {
  criticosAprovam(dir, short);
  viewerApproves(dir, short);
};

async function narrateInto(dir, {
  short = SHORT, fileName = OWN_AUDIO, text = OWN_SCRIPT, folder = path.join(folderOf(dir, short), 'narracao'),
} = {}) {
  const provider = await providerVoicing(GOOGLE, KEY);
  const { server } = await openSession(environmentOf(GOOGLE, KEY, provider.url));
  const result = await callTool(server, 'narrate', {
    provider: GOOGLE.id, voice: GOOGLE.voice, text, folder, fileName,
  });
  return { result, provider, file: path.join(folderOf(dir, short), 'narracao', fileName) };
}

const refusalOf = ({ result }) => [result.structuredContent.reason, result.structuredContent.critico];

const assertNothingNarrated = (...attempts) => {
  for (const attempt of attempts) {
    assert.equal(attempt.result.isError, true);
    assert.deepEqual(attempt.provider.requests, []);
    assert.equal(fs.existsSync(attempt.file), false);
  }
};

test('a Short\'s own script is narrated only after the three Críticos judged it: each missing verdict stops it in turn, and nothing is called or written', async () => {
  const dir = ownScriptShort();

  const unjudged = await narrateInto(dir);
  verificadorAprova(dir, SHORT);
  const afterTheFacts = await narrateInto(dir);
  critico(dir, 'aprovado', [], SHORT);
  const afterTheScript = await narrateInto(dir);

  assert.deepEqual(refusalOf(unjudged), ['no-verdict', VERIFICADOR]);
  assert.deepEqual(refusalOf(afterTheFacts), ['no-verdict', CRITICO_DE_ROTEIRO]);
  assert.deepEqual(refusalOf(afterTheScript), ['no-verdict', ESPECTADOR]);
  assertNothingNarrated(unjudged, afterTheFacts, afterTheScript);
});

test('a rejection, a doubt and a change after the verdicts each stop the narration with their own reason', async () => {
  const dir = ownScriptShort();
  verificadorAprova(dir, SHORT);
  critico(dir, 'reprovado', [SEM_GANCHO], SHORT);
  const rejectedScript = await narrateInto(dir);

  allApprove(dir);
  changeScript(dir);
  const outdated = await narrateInto(dir);

  verificador(dir, 'duvidas', ['a data não está na fonte'], SHORT);
  const doubted = await narrateInto(dir);

  criticosAprovam(dir, SHORT);
  assert.equal(curtoReprovado(dir).recorded, true);
  const rejectedByTheViewer = await narrateInto(dir);

  assert.deepEqual(refusalOf(rejectedScript), ['verdict-rejected', CRITICO_DE_ROTEIRO]);
  assert.deepEqual([...refusalOf(outdated), outdated.result.structuredContent.mudou], ['verdict-outdated', VERIFICADOR, ['roteiro']]);
  assert.deepEqual([...refusalOf(doubted), doubted.result.structuredContent.motivos], ['verdict-doubts', VERIFICADOR, ['a data não está na fonte']]);
  assert.deepEqual(refusalOf(rejectedByTheViewer), ['verdict-rejected', ESPECTADOR]);
  assertNothingNarrated(rejectedScript, outdated, doubted, rejectedByTheViewer);
});

test('with the three verdicts standing on the script as it is, it is narrated, from the narracao folder or from the Vídeo folder', async () => {
  const dir = ownScriptShort();
  allApprove(dir);

  const fromNarracao = await narrateInto(dir);
  const fromVideoFolder = await narrateInto(dir, { folder: folderOf(dir, SHORT) });

  for (const narrated of [fromNarracao, fromVideoFolder]) assert.notEqual(narrated.result.isError, true, JSON.stringify(narrated.result));
  assert.equal(fs.existsSync(fromNarracao.file), true);
  assert.deepEqual(fromNarracao.provider.heardTexts, [OWN_SCRIPT]);
});

test('the hook line of a Short cut from the long Narração is narrated only after the Crítico do espectador judged its stretch', async () => {
  const dir = hookShort();

  const unjudged = await narrateInto(dir, { fileName: HOOK_AUDIO, text: HOOK });
  assert.equal(curtoReprovado(dir).recorded, true);
  const rejected = await narrateInto(dir, { fileName: HOOK_AUDIO, text: HOOK });
  assert.deepEqual(refusalOf(unjudged), ['no-verdict', ESPECTADOR]);
  assert.deepEqual(refusalOf(rejected), ['verdict-rejected', ESPECTADOR]);
  assertNothingNarrated(unjudged, rejected);

  viewerApproves(dir);
  const approved = await narrateInto(dir, { fileName: HOOK_AUDIO, text: HOOK });
  assert.notEqual(approved.result.isError, true, JSON.stringify(approved.result));
  assert.equal(fs.existsSync(approved.file), true);
});

test('another file in a Short\'s folder, and a Short made before it had a promise, are narrated as before', async () => {
  const dir = hookShort();
  const other = await narrateInto(dir, { fileName: 'outra-fala.wav', text: 'Uma outra fala.' });
  assert.notEqual(other.result.isError, true, JSON.stringify(other.result));

  const older = await narrateInto(withoutPromise(dir), { fileName: HOOK_AUDIO, text: HOOK });
  assert.notEqual(older.result.isError, true, JSON.stringify(older.result));
});

test('when a fact of one Short changes, that Short is judged again before it is narrated and the other Short, untouched, is narrated', async () => {
  const dir = ownScriptShort();
  assert.equal(novoCurto(dir, OTHER, ownScript()).created, true);
  for (const short of [SHORT, OTHER]) allApprove(dir, short);
  const dossier = path.join(folderOf(dir, SHORT), 'dossie.json');
  const claims = JSON.parse(fs.readFileSync(dossier, 'utf8'));
  claims.afirmacoes[0].frase = 'Em 79 a cidade de Pompeia sumiu sob as cinzas em um dia.';
  fs.writeFileSync(dossier, JSON.stringify(claims));

  const changed = await narrateInto(dir);
  const standing = await narrateInto(dir, { short: OTHER });

  assert.deepEqual([...refusalOf(changed), changed.result.structuredContent.mudou], ['verdict-outdated', VERIFICADOR, ['dossie']]);
  assertNothingNarrated(changed);
  assert.notEqual(standing.result.isError, true, JSON.stringify(standing.result));
  assert.equal(fs.existsSync(standing.file), true);

  criticosAprovam(dir, SHORT);
  const judgedAgain = await narrateInto(dir);
  assert.notEqual(judgedAgain.result.isError, true, JSON.stringify(judgedAgain.result));
});
