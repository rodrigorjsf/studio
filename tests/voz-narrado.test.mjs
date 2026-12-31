import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  PIPER_KIT_VOICE, addVideo, canalAprovado, canalNarrado, cleanup, errorMessages, estudio, grillingStep, kitFile, pluginRoot, readKit, run, writeKit,
} from './support/narrado.mjs';

after(cleanup);

const PROJETO = 'Minutos Finais';
const PROVIDERS = ['google-tts', 'azure-speech', 'elevenlabs', 'gemini', 'kokoro'];
const PROVIDER_MESSAGE = 'must be one of: google-tts, azure-speech, elevenlabs, gemini, kokoro';

const escolher = (dir, request, nome = PROJETO) => run('escolher-voz', dir, nome, typeof request === 'string' ? request : JSON.stringify(request));
const kitText = (dir) => fs.readFileSync(kitFile(dir, PROJETO), 'utf8');
const skillText = (...segments) => fs.readFileSync(path.join(pluginRoot, 'skills', ...segments), 'utf8').replace(/\r\n/g, '\n');

test('escolher-voz records the chosen provider, voice and style in a Kit that waits for approval, and the Kit then approves', () => {
  const dir = canalNarrado();

  const { code, out } = escolher(dir, { provedor: 'azure-speech', voz: 'pt-BR-FranciscaNeural', estilo: 'grave, pausado' });

  assert.equal(code, 0);
  assert.deepEqual(out, {
    chosen: true,
    projeto: PROJETO,
    voz: { provedor: 'azure-speech', voz: 'pt-BR-FranciscaNeural', estilo: 'grave, pausado' },
  });
  const kit = readKit(dir, PROJETO);
  assert.deepEqual(kit.canal.voz, { provedor: 'azure-speech', voz: 'pt-BR-FranciscaNeural', estilo: 'grave, pausado' });
  assert.equal(kit.aprovadoEm, null);
  assert.equal(kit.canal.nicho, 'História');
  assert.deepEqual(errorMessages(dir), []);
  assert.equal(run('aprovar-kit', dir, PROJETO).out.approved, true);
  assert.equal(readKit(dir, PROJETO).canal.voz.voz, 'pt-BR-FranciscaNeural');
});

test('escolher-voz on an approved Kit is a Kit edit: Vídeos already started keep the voice they began with', () => {
  const dir = canalAprovado();
  addVideo(dir, PROJETO, 'Pompeia', 'Planejamento');
  const before = readKit(dir, PROJETO);

  const { out } = escolher(dir, { provedor: 'gemini', voz: 'Kore', estilo: 'documentário sóbrio' });

  assert.equal(out.chosen, true);
  assert.deepEqual(out.voz, { provedor: 'gemini', voz: 'Kore', estilo: 'documentário sóbrio' });
  assert.deepEqual(out.videosKeepingTheirKit, ['Pompeia']);
  const after = readKit(dir, PROJETO);
  assert.equal(after.aprovadoEm, out.aprovadoEm);
  assert.deepEqual(after.canal.voz, { provedor: 'gemini', voz: 'Kore', estilo: 'documentário sóbrio' });
  assert.deepEqual({ ...after.canal, voz: null }, { ...before.canal, voz: null });
  assert.deepEqual(readKit(dir, PROJETO, 'Pompeia'), before);
  assert.deepEqual(errorMessages(dir), []);
});

test('a later choice replaces the whole voice: the style of the old voice does not stay', () => {
  const dir = canalAprovado();
  escolher(dir, { provedor: 'gemini', voz: 'Kore', estilo: 'documentário sóbrio' });

  const { out } = escolher(dir, { provedor: 'elevenlabs', voz: 'JBFqnCBsd6RMkjVDRZzb' });

  assert.deepEqual(out.voz, { provedor: 'elevenlabs', voz: 'JBFqnCBsd6RMkjVDRZzb', estilo: '' });
  assert.deepEqual(readKit(dir, PROJETO).canal.voz, { provedor: 'elevenlabs', voz: 'JBFqnCBsd6RMkjVDRZzb', estilo: '' });
});

test('every provider the narration offers can be chosen', () => {
  const dir = canalNarrado();

  const chosen = PROVIDERS.map((provedor) => escolher(dir, { provedor, voz: 'uma-voz' }).out.chosen);

  assert.deepEqual(chosen, PROVIDERS.map(() => true));
  assert.equal(readKit(dir, PROJETO).canal.voz.provedor, PROVIDERS.at(-1));
});

test('a Kit with the free voice, kokoro and pm_alex, validates and is approved', () => {
  const dir = canalNarrado();

  const { out } = escolher(dir, { provedor: 'kokoro', voz: 'pm_alex' });

  assert.deepEqual(out.voz, { provedor: 'kokoro', voz: 'pm_alex', estilo: '' });
  assert.deepEqual(readKit(dir, PROJETO).canal.voz, { provedor: 'kokoro', voz: 'pm_alex', estilo: '' });
  assert.deepEqual(errorMessages(dir), []);
  assert.equal(run('aprovar-kit', dir, PROJETO).out.approved, true);
});

for (const [state, make] of [['waits for approval', canalNarrado], ['is approved', canalAprovado]]) {
  test(`an unknown provider is refused and the Kit that ${state} is left as it was`, () => {
    const dir = make();
    const before = kitText(dir);

    const refusal = { chosen: false, reason: 'invalid-provedor', message: PROVIDER_MESSAGE };
    assert.deepEqual(escolher(dir, { provedor: 'openai', voz: 'alloy' }).out, refusal);
    assert.deepEqual(escolher(dir, { provedor: 'piper', voz: 'pt_BR-cadu-medium' }).out, refusal);
    assert.deepEqual(escolher(dir, { provedor: 'Azure-Speech', voz: 'pt-BR-FranciscaNeural' }).out, refusal);
    assert.deepEqual(escolher(dir, { provedor: null, voz: 'alloy' }).out, refusal);
    assert.deepEqual(escolher(dir, { voz: 'alloy' }).out, refusal);
    assert.equal(kitText(dir), before);
  });
}

test('a voice that is not a name, a style that is not text and a request that is not a JSON object are refused', () => {
  const dir = canalNarrado();
  const before = kitText(dir);

  const noVoice = { chosen: false, reason: 'invalid-voz', message: 'must be the name of the voice, as the provider calls it' };
  assert.deepEqual(escolher(dir, { provedor: 'gemini' }).out, noVoice);
  assert.deepEqual(escolher(dir, { provedor: 'gemini', voz: '   ' }).out, noVoice);
  assert.deepEqual(escolher(dir, { provedor: 'gemini', voz: 7 }).out, noVoice);
  assert.deepEqual(escolher(dir, { provedor: 'gemini', voz: 'Kore', estilo: 3 }).out, { chosen: false, reason: 'invalid-estilo', message: 'must be text' });
  assert.equal(escolher(dir, 'not json').out.reason, 'invalid-request');
  assert.equal(escolher(dir, '["gemini", "Kore"]').out.reason, 'invalid-request');
  assert.equal(kitText(dir), before);
});

test('a Gravado Projeto, a Projeto that does not exist and a Projeto without a Kit have no voice to choose', () => {
  const dir = estudio();
  run('novo-projeto', dir, 'Minha Empresa', 'gravado');
  run('novo-projeto', dir, 'Canal', 'narrado');
  fs.rmSync(kitFile(dir, 'Canal'));
  const request = { provedor: 'gemini', voz: 'Kore' };

  assert.deepEqual(escolher(dir, request, 'Minha Empresa').out, { chosen: false, reason: 'not-narrado', projeto: 'Minha Empresa', tipo: 'gravado' });
  assert.deepEqual(escolher(dir, request, 'Nenhum').out, { chosen: false, reason: 'unknown-projeto' });
  assert.deepEqual(escolher(dir, request, 'Canal').out, { chosen: false, reason: 'kit-unusable', projeto: 'Canal', kit: 'pendente' });
});

test('a Kit written by hand with a provider nobody offers, or half a voice, is reported with the field and what it must be', () => {
  const dir = canalNarrado();
  const kit = readKit(dir, PROJETO);

  kit.canal.voz = { provedor: 'openai', voz: 'alloy', estilo: '' };
  writeKit(dir, PROJETO, kit);
  assert.deepEqual(errorMessages(dir), ['canal.voz.provedor must be one of: google-tts, azure-speech, elevenlabs, gemini, kokoro, or null']);

  kit.canal.voz = { provedor: 'gemini', voz: null, estilo: '' };
  writeKit(dir, PROJETO, kit);
  assert.deepEqual(errorMessages(dir), ['canal.voz must set provedor and voz together, or neither']);

  kit.canal.voz = { provedor: null, voz: 'Kore', estilo: '' };
  writeKit(dir, PROJETO, kit);
  assert.deepEqual(errorMessages(dir), ['canal.voz must set provedor and voz together, or neither']);

  kit.canal.voz = { provedor: null, voz: null, estilo: '' };
  writeKit(dir, PROJETO, kit);
  assert.deepEqual(errorMessages(dir), []);
});

test('a Kit written by hand with the retired provider piper stays valid and approvable, and no choice can bring piper back', () => {
  const dir = canalNarrado();
  const kit = readKit(dir, PROJETO);
  kit.canal.voz = PIPER_KIT_VOICE;
  writeKit(dir, PROJETO, kit);

  assert.deepEqual(errorMessages(dir), []);
  assert.equal(run('aprovar-kit', dir, PROJETO).out.approved, true);
  assert.equal(escolher(dir, { provedor: 'piper', voz: 'pt_BR-cadu-medium' }).out.chosen, false);
  assert.equal(readKit(dir, PROJETO).canal.voz.provedor, 'piper');
  assert.equal(escolher(dir, { provedor: 'kokoro', voz: 'pm_alex' }).out.chosen, true);
  assert.deepEqual(readKit(dir, PROJETO).canal.voz, { provedor: 'kokoro', voz: 'pm_alex', estilo: '' });
});

test('the Grilling and the Kit edit skills name the key test, the narration, the voice command and every provider', () => {
  const grilling = skillText('novo-projeto', 'SKILL.md');
  const edit = skillText('editar-projeto', 'SKILL.md');

  for (const name of ['key_status', 'test_key', 'narrate', 'escolher-voz', ...PROVIDERS]) {
    assert.ok(grilling.includes(name), `the Grilling skill never names ${name}`);
  }
  assert.ok(edit.includes('escolher-voz'), 'the Kit edit skill never names escolher-voz');
});

test('the keys step looks at what is registered before it asks for any key, and an absent server is never read as an absent key', () => {
  const grilling = skillText('novo-projeto', 'SKILL.md');
  const step = grilling.slice(grilling.indexOf("### The channel's keys"), grilling.indexOf("#### When Gemini's money stops"));
  assert.ok(step.indexOf('Call `key_status`') < step.indexOf('Quais destes serviços de voz você já tem conta?'));
  assert.match(step, /never that she has to register a key/);
  const keys = skillText('estudio', 'references', 'chaves.md');
  assert.match(keys, /never ask her to register one/);
  assert.match(keys, /Never write "chave do Higgsfield"/);
});

const MAC_FALLBACK = /On a Mac it downloads about 115 MB more[^\n]*?plainer offline voice\./;

test('the voice step offers the free voice at its measured quality, and offers Piper only as the fallback of a Mac, which keeps it', () => {
  const whole = grillingStep("The channel's voice (Narrado only)");
  const [macFallback] = MAC_FALLBACK.exec(whole) ?? [''];
  const step = whole.replace(macFallback, '');
  assert.match(macFallback, /`piper`/);
  assert.match(macFallback, /`pt_BR-cadu-medium`/);

  assert.match(step, /\| Free, offline \| `kokoro` \| `pm_alex`/);
  assert.match(step, /rated it 4 of 5, publishable/);
  assert.ok(!/\| `piper` \|/.test(step));
  assert.ok(!step.includes('pt_BR-cadu-medium'));
  assert.ok(!step.includes('voz offline'));
});

test('a Kit that still names Piper goes through the voice step again: the Diretor plays pm_alex, she approves it and the choice is recorded', () => {
  const step = grillingStep("The channel's voice (Narrado only)");
  const retired = step.split('**A Kit that still names Piper.**')[1]?.split('\n\nThe voice is independent')[0] ?? '';

  assert.ok(retired.includes('`vozAposentada`'));
  assert.ok(retired.includes('Before that Projeto\'s next Narração'));
  assert.ok(retired.includes('`kokoro` and `pm_alex`'));
  assert.ok(retired.includes('"aprovar a voz pm_alex"'));
  assert.ok(retired.includes('"Decide você" never approves it'));
  assert.ok(retired.includes('`escolher-voz`'));
  assert.ok(retired.includes('A locked Narração made with Piper stays as it is'));
});

test('the Diretor and the Narração step send a Projeto or a Vídeo with the retired voice to that step, and the Kit schema says the field is reported', () => {
  const diretor = skillText('estudio', 'SKILL.md');
  const narracao = skillText('novo-video', 'SKILL.md');
  const schema = skillText('novo-projeto', 'references', 'kit-schema.md');

  assert.ok(diretor.includes('`vozAposentada` (`{provedor, voz}`'));
  assert.ok(diretor.includes('when a Projeto has `vozAposentada`'));
  assert.ok(diretor.includes('A Vídeo with a locked Narração made with Piper stays as it is'));
  assert.ok(narracao.includes('`retired`, which means `voz.provedor` is `piper`'));
  assert.ok(narracao.includes('`atualizar-kit-video`'));
  assert.ok(narracao.includes('When that `voz` is `piper`, `narrate` refuses it as `retired`'));
  assert.ok(schema.includes('which `estado` reports as `vozAposentada`'));
});

test('the voice command the Grilling shows runs as written and records the voice', () => {
  const request = /escolher-voz "\." "<projeto>" '(\{.+\})'/.exec(grillingStep("The channel's voice (Narrado only)"))[1];
  const dir = canalNarrado();

  const { out } = escolher(dir, request);

  assert.equal(out.chosen, true);
  assert.deepEqual(readKit(dir, PROJETO).canal.voz, out.voz);
  assert.deepEqual(errorMessages(dir), []);
});
