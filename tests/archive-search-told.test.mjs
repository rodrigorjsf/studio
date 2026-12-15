import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {
  asInstalled, callTool, openSession, placePortableNode, pluginRoot,
} from './support/mcp-session.mjs';
import {
  DOSSIE, KIT, SHOTS, resultOf,
} from './support/archive-search.mjs';
import { standInAgy, withoutAgy } from './support/fake-review.mjs';
import { newTemporaryFolder } from './support/temporary-folder.mjs';

const START = 'mcp__plugin_estudio_services__start_archive_search';
const CONCLUDE = 'mcp__plugin_estudio_services__conclude_archive_search';

const dataFolder = newTemporaryFolder('estudio-hook-data-');
placePortableNode(dataFolder);

function hookRun(event, data = dataFolder) {
  const { hooks } = JSON.parse(fs.readFileSync(path.join(pluginRoot, 'hooks', 'hooks.json'), 'utf8'));
  const [hook] = hooks[event.hook_event_name].find(({ matcher }) => matcher === event.tool_name).hooks;
  return spawnSync('/bin/bash', ['-c', asInstalled(hook.command, data)], { input: JSON.stringify(event), encoding: 'utf8' });
}

function answerOfHook(event) {
  const ran = hookRun(event);
  assert.equal(ran.status, 0, ran.stderr);
  return ran.stdout === '' ? null : JSON.parse(ran.stdout);
}

function transcriptOf(entries) {
  const file = path.join(newTemporaryFolder('estudio-transcript-'), 'session.jsonl');
  fs.writeFileSync(file, entries.map((entry) => `${JSON.stringify(entry)}\n`).join(''));
  return file;
}

const restingAfter = (entries, lastMessage) => answerOfHook({
  hook_event_name: 'Stop', transcript_path: transcriptOf(entries), last_assistant_message: lastMessage,
});

async function startAnswer(environment) {
  const { server } = await openSession({ ...withoutAgy(), ...environment });
  return resultOf(await callTool(server, 'start_archive_search', {
    folder: newTemporaryFolder('estudio-video-'), range: { from: 4, to: 5 }, shots: SHOTS, kit: KIT, dossie: DOSSIE,
  }));
}

const onClaude = await startAnswer({});
const onAgy = await startAnswer(standInAgy({ opinion: { lista: [] } }).environment);

const assistant = (block) => ({ type: 'assistant', message: { content: [block] } });
const said = (text) => assistant({ type: 'text', text });
const called = (name, id, input = {}) => assistant({ type: 'tool_use', id, name, input });

let starts = 0;
function started(answer) {
  starts += 1;
  const id = `start-${starts}`;
  return [called(START, id), { type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: id, content: JSON.stringify(answer) }] } }];
}

for (const [label, answer] of [['as a Claude agent', onClaude], ['on agy', onAgy]]) {
  test(`with a search running ${label}, the Diretor does not rest on a message without its facts, and is given the one to write`, () => {
    const refused = restingAfter([said('Vou buscar 2 cenas.'), ...started(answer)], 'As buscas estão rodando. Aviso quando terminar.');

    assert.equal(refused.decision, 'block');
    assert.ok(refused.reason.includes(answer.mensagemParaEla), refused.reason);
    assert.equal(restingAfter(started(answer), answer.mensagemParaEla), null);
  });
}

test('what was said before the start, thought, or written in the prompt of an agent is not something she read', () => {
  const message = onClaude.mensagemParaEla;

  for (const entries of [
    [said(message), ...started(onClaude)],
    [...started(onClaude), assistant({ type: 'thinking', thinking: message })],
    [...started(onClaude), called('Agent', 'spawn', { prompt: message })],
  ]) assert.equal(restingAfter(entries, 'Aviso quando terminar.').decision, 'block');
});

for (const [label, answer, text, told] of [
  ['her own words with the four facts', onClaude, 'São **2 cenas**, em **uma busca**, no próprio Claude: não custa dólares, mas usa a sua janela de uso do Claude.', true],
  ['the fallback without its cost', onClaude, 'São 2 cenas, em 1 busca, no próprio Claude.', false],
  ['the fallback told as costing nothing of her window', onClaude, 'São 2 cenas, em 1 busca: não gasta dólares nem a sua janela de uso do Claude.', false],
  ['no number of runs', onClaude, 'São 2 cenas, e a busca gasta a sua janela de uso do Claude.', false],
  ['the Antigravity with its four facts', onAgy, 'São 2 cenas, em 1 busca, no Antigravity, sem gastar dólares.', true],
  ['an agy run told with the words of the fallback', onAgy, onClaude.mensagemParaEla, false],
]) {
  test(`what she was told is judged by its facts: ${label}`, () => {
    assert.equal(restingAfter(started(answer), text) === null, told);
  });
}

test('several starts are told in one message, the messages after it are free, and a later start is told again', () => {
  const together = [...started(onAgy), ...started(onAgy)];
  const told = said('Comecei a procurar 4 cenas, em 2 buscas, no Antigravity: não gasta dólares.');

  assert.match(restingAfter(together, 'Aviso.').reason, /2 starts/);
  assert.equal(restingAfter([...together, told], 'Ainda procurando.'), null);
  assert.equal(restingAfter([...together, told, ...started(onClaude)], 'Ainda procurando.').decision, 'block');
});

let concludes = 0;
function concluded(input, answer) {
  concludes += 1;
  const id = `conclude-${concludes}`;
  return [called(CONCLUDE, id, input), { type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: id, content: JSON.stringify(answer) }] } }];
}
const ACCEPTED = { ok: true };
const REFUSED = { ok: false, reason: 'lista-refused' };

test('once a search is concluded, or with none started or no transcript to read, the Diretor rests freely', () => {
  assert.equal(restingAfter([...started(onClaude), ...concluded({ workFolder: onClaude.folder }, ACCEPTED)], 'Terminei.'), null);
  assert.equal(restingAfter([...started(onAgy), ...concluded({ runId: onAgy.runId }, ACCEPTED)], 'Terminei.'), null);
  assert.equal(restingAfter([], 'Oi!'), null);
  assert.equal(answerOfHook({ hook_event_name: 'Stop', transcript_path: path.join(dataFolder, 'nowhere.jsonl') }), null);
});

const spawning = (input) => answerOfHook({ hook_event_name: 'PreToolUse', tool_name: 'Agent', tool_input: input });

test('the Pesquisador de arquivo always runs in the background, so the turn ends, and she is told, while it searches', () => {
  const input = { subagent_type: 'estudio:pesquisador-de-arquivo', description: 'Busca', prompt: 'A pasta', run_in_background: false };

  assert.deepEqual(spawning(input).hookSpecificOutput, { hookEventName: 'PreToolUse', updatedInput: { ...input, run_in_background: true } });
  assert.equal(spawning({ ...input, run_in_background: true }), null);
  assert.equal(spawning({ ...input, subagent_type: 'estudio:artista-generativo' }), null);
});

test('only an accepted conclude of the same run or folder ends what she must be told of a start', () => {
  const otherRange = { ...onAgy, runId: 'another-run' };

  assert.equal(restingAfter([...started(onAgy), ...concluded({ runId: otherRange.runId }, ACCEPTED)], 'Pronto.').decision, 'block');
  assert.equal(restingAfter([...started(onClaude), ...concluded({ workFolder: '/tmp/estudio-arquivo-other' }, ACCEPTED)], 'Pronto.').decision, 'block');
  assert.equal(restingAfter([...started(onAgy), ...concluded({ runId: onAgy.runId }, REFUSED)], 'Pronto.').decision, 'block');
  assert.equal(restingAfter([...started(onAgy), ...started(otherRange), ...concluded({ runId: onAgy.runId }, ACCEPTED)], 'Pronto.').decision, 'block');
});

for (const [label, answer, follow] of [['as a Claude agent', onClaude, /run_in_background/], ['on agy', onAgy, /wait/]]) {
  test(`the refusal ${label} asks to start what follows the search before the message, and never claims it already runs`, () => {
    const { reason } = restingAfter(started(answer), 'Pronto.');

    assert.match(reason, follow);
    assert.doesNotMatch(reason, /is running|Call no tool/);
  });
}

for (const [label, text, missing, present] of [
  ['numbers in words above ten', 'doze cenas, em duas buscas, no Antigravity: não gasta dólares', /number of shots, in digits/, /number of runs|who searches/],
  ['a cost in other words', '12 cenas, em 2 buscas, no Antigravity: não custa nada', /who searches and what it spends/, /number of shots|number of runs/],
]) {
  test(`the refusal names the fact it did not find and the form it accepts: ${label}`, () => {
    const [, lacking] = restingAfter(started(onAgy), text).reason.match(/lacks ([^.]*)\./);

    assert.match(lacking, missing);
    assert.doesNotMatch(lacking, present);
  });
}

test('before the Preparação places the portable Node, both hooks do nothing, silently', () => {
  const unprepared = newTemporaryFolder('estudio-hook-unprepared-');
  const events = [
    { hook_event_name: 'Stop', transcript_path: transcriptOf(started(onClaude)), last_assistant_message: 'Pronto.' },
    { hook_event_name: 'PreToolUse', tool_name: 'Agent', tool_input: { subagent_type: 'estudio:pesquisador-de-arquivo', run_in_background: false } },
  ];

  for (const event of events) {
    const ran = hookRun(event, unprepared);
    assert.deepEqual([ran.status, ran.stdout, ran.stderr], [0, '', ''], event.hook_event_name);
  }
});
