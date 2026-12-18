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
  CRITICO_DE_ROTEIRO, SEM_GANCHO, critico, criticosAprovam, verificador, verificadorAprova,
} from './support/roteiro.mjs';

after(cleanup);

const GOOGLE = VOICE_PROVIDERS.find((spec) => spec.id === 'google-tts');
const KEY = 'sk-curto-NEVER-LEAK-0123456789';
const OWN_AUDIO = 'roteiro-curto.wav';

const ownScriptShort = () => {
  const { dir } = longWithDossie();
  assert.equal(novoCurto(dir, SHORT, ownScript()).created, true);
  return dir;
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

test('a Short\'s own script is not narrated before both Críticos of its script have approved it: no provider is called and no file is written', async () => {
  const dir = ownScriptShort();

  const unjudged = await narrateInto(dir);
  assert.equal(unjudged.result.isError, true);
  assert.deepEqual([unjudged.result.structuredContent.reason, unjudged.result.structuredContent.critico], ['no-verdict', 'verificador-de-fatos']);

  verificadorAprova(dir, SHORT);
  const half = await narrateInto(dir);
  assert.deepEqual([half.result.structuredContent.reason, half.result.structuredContent.critico], ['no-verdict', CRITICO_DE_ROTEIRO]);

  for (const refused of [unjudged, half]) {
    assert.deepEqual(refused.provider.requests, []);
    assert.equal(fs.existsSync(refused.file), false);
  }
});

test('a rejection, a doubt and a script changed after its verdicts each stop the narration with their own reason', async () => {
  const dir = ownScriptShort();
  verificadorAprova(dir, SHORT);
  critico(dir, 'reprovado', [SEM_GANCHO], SHORT);
  const rejected = await narrateInto(dir);
  assert.deepEqual([rejected.result.structuredContent.reason, rejected.result.structuredContent.critico], ['verdict-rejected', CRITICO_DE_ROTEIRO]);

  criticosAprovam(dir, SHORT);
  fs.appendFileSync(path.join(folderOf(dir, SHORT), 'roteiro.md'), 'Ninguém voltou.\n');
  const outdated = await narrateInto(dir);
  assert.equal(outdated.result.structuredContent.reason, 'verdict-outdated');
  assert.deepEqual([outdated.result.structuredContent.critico, outdated.result.structuredContent.mudou], ['verificador-de-fatos', ['roteiro']]);

  verificador(dir, 'duvidas', ['a data não está na fonte'], SHORT);
  const doubted = await narrateInto(dir);
  assert.deepEqual([doubted.result.structuredContent.reason, doubted.result.structuredContent.motivos], ['verdict-doubts', ['a data não está na fonte']]);

  for (const refused of [rejected, outdated, doubted]) {
    assert.deepEqual(refused.provider.requests, []);
    assert.equal(fs.existsSync(refused.file), false);
  }
});

test('with both verdicts standing on the script as it is, the Short\'s own script is narrated, from the Vídeo folder or from its narracao folder', async () => {
  const dir = ownScriptShort();
  criticosAprovam(dir, SHORT);

  const fromNarracao = await narrateInto(dir);
  assert.notEqual(fromNarracao.result.isError, true, JSON.stringify(fromNarracao.result));
  assert.equal(fs.existsSync(fromNarracao.file), true);
  assert.deepEqual(fromNarracao.provider.heardTexts, [OWN_SCRIPT]);

  const fromVideoFolder = await narrateInto(dir, { folder: folderOf(dir, SHORT) });
  assert.notEqual(fromVideoFolder.result.isError, true, JSON.stringify(fromVideoFolder.result));
});

test('the hold is on a Short\'s own script alone: its hook line and another take in its folder are narrated as before', async () => {
  const { dir, palavras } = longVideo();
  assert.equal(novoCurto(dir, SHORT, withHook(palavras)).created, true);

  for (const [fileName, text] of [['gancho.wav', HOOK], ['outra-fala.wav', 'Uma outra fala.']]) {
    const narrated = await narrateInto(dir, { fileName, text });
    assert.notEqual(narrated.result.isError, true, JSON.stringify(narrated.result));
    assert.equal(fs.existsSync(narrated.file), true);
  }
});

test('when a fact of one Short changes, that Short is judged again before it is narrated and the other Short, untouched, is narrated', async () => {
  const OTHER = 'Pompeia Curto 2';
  const dir = ownScriptShort();
  assert.equal(novoCurto(dir, OTHER, ownScript()).created, true);
  for (const short of [SHORT, OTHER]) criticosAprovam(dir, short);
  const dossier = path.join(folderOf(dir, SHORT), 'dossie.json');
  const claims = JSON.parse(fs.readFileSync(dossier, 'utf8'));
  claims.afirmacoes[0].frase = 'Em 79 a cidade de Pompeia sumiu sob as cinzas em um dia.';
  fs.writeFileSync(dossier, JSON.stringify(claims));

  const changed = await narrateInto(dir);
  const standing = await narrateInto(dir, { short: OTHER });

  assert.deepEqual([changed.result.structuredContent.reason, changed.result.structuredContent.mudou], ['verdict-outdated', ['dossie']]);
  assert.equal(fs.existsSync(changed.file), false);
  assert.notEqual(standing.result.isError, true, JSON.stringify(standing.result));
  assert.equal(fs.existsSync(standing.file), true);

  criticosAprovam(dir, SHORT);
  const judgedAgain = await narrateInto(dir);
  assert.notEqual(judgedAgain.result.isError, true, JSON.stringify(judgedAgain.result));
});
