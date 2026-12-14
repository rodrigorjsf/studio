import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { callTool, openSession, pluginRoot } from './support/mcp-session.mjs';
import {
  DOSSIE, KIT, SHOTS, resultOf,
} from './support/archive-search.mjs';
import { standInAgy, withoutAgy } from './support/fake-review.mjs';
import { newTemporaryFolder } from './support/temporary-folder.mjs';

const START = 'mcp__plugin_estudio_services__start_archive_search';
const SPAWN = { matcher: 'Agent', condition: 'Agent(estudio:pesquisador-de-arquivo)' };
const POLL = { matcher: 'mcp__plugin_estudio_services__poll_archive_search' };

const dataFolder = newTemporaryFolder('estudio-hook-data-');
fs.mkdirSync(path.join(dataFolder, 'runtime', 'node', 'bin'), { recursive: true });
fs.symlinkSync(process.execPath, path.join(dataFolder, 'runtime', 'node', 'bin', 'node'));

const installed = (text) => text.replaceAll('${CLAUDE_PLUGIN_ROOT}', pluginRoot).replaceAll('${CLAUDE_PLUGIN_DATA}', dataFolder);

function registeredHook({ matcher, condition }) {
  const { hooks } = JSON.parse(fs.readFileSync(path.join(pluginRoot, 'hooks', 'hooks.json'), 'utf8'));
  const [hook] = hooks.PreToolUse.find((entry) => entry.matcher === matcher).hooks;
  assert.equal(hook.if, condition);
  return hook;
}

const lineOf = (entry) => `${JSON.stringify(entry)}\n`;

function transcriptOf(entries) {
  const file = path.join(newTemporaryFolder('estudio-transcript-'), 'session.jsonl');
  fs.writeFileSync(file, entries.map(lineOf).join(''));
  return file;
}

function decisionOn(call, input) {
  const hook = registeredHook(call);
  return new Promise((resolve, reject) => {
    const child = spawn(installed(hook.command), hook.args.map(installed), { stdio: ['pipe', 'pipe', 'inherit'] });
    let stdout = '';
    child.stdout.on('data', (part) => { stdout += part; });
    child.once('error', reject);
    child.once('close', (code) => {
      assert.equal(code, 0);
      resolve(stdout === '' ? { permissionDecision: 'none' } : JSON.parse(stdout).hookSpecificOutput);
    });
    child.stdin.end(JSON.stringify(input));
  });
}

const decisionAfter = (call, entries) => decisionOn(call, { transcript_path: transcriptOf(entries) });

async function startAnswer(agy) {
  const { server } = await openSession({ ...withoutAgy(), ...agy });
  return resultOf(await callTool(server, 'start_archive_search', {
    folder: newTemporaryFolder('estudio-video-'), range: { from: 4, to: 5 }, shots: SHOTS, kit: KIT, dossie: DOSSIE,
  }));
}

const onClaude = await startAnswer({});
const onAgy = await startAnswer(standInAgy({ opinion: { lista: [] } }).environment);

let starts = 0;
function started(answer) {
  starts += 1;
  const id = `start-${starts}`;
  return [
    { type: 'assistant', message: { content: [{ type: 'tool_use', id, name: START, input: {} }] } },
    { type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: id, content: JSON.stringify(answer) }] } },
  ];
}
const said = (text) => ({ type: 'assistant', message: { content: [{ type: 'text', text }] } });

for (const [label, call, answer] of [
  ['spawning the Pesquisador de arquivo', SPAWN, onClaude],
  ['polling an agy run', POLL, onAgy],
]) {
  test(`${label} is refused, with the message to write, until the conversation tells her what the start answered`, async () => {
    const refused = await decisionAfter(call, [said('Vou começar a busca das 2 cenas.'), ...started(answer), said('As buscas estão rodando.')]);
    const allowed = await decisionAfter(call, [...started(answer), said(answer.mensagemParaEla)]);

    assert.equal(refused.hookEventName, 'PreToolUse');
    assert.equal(refused.permissionDecision, 'deny');
    assert.ok(refused.permissionDecisionReason.includes(answer.mensagemParaEla), refused.permissionDecisionReason);
    assert.equal(allowed.permissionDecision, 'none');
  });
}

test('a message said before the start, or only in the prompt of an agent, is not one she read about this search', async () => {
  const prompted = { type: 'assistant', message: { content: [{ type: 'tool_use', id: 'spawn', name: 'Agent', input: { prompt: onClaude.mensagemParaEla } }] } };

  assert.equal((await decisionAfter(SPAWN, [said(onClaude.mensagemParaEla), ...started(onClaude)])).permissionDecision, 'deny');
  assert.equal((await decisionAfter(SPAWN, [...started(onClaude), prompted])).permissionDecision, 'deny');
});

for (const [label, call, answer, text, decision] of [
  ['her own words with the four facts', SPAWN, onClaude, 'São **2 cenas**, em **uma busca**, no próprio Claude: não custa dólares, mas usa a sua janela de uso do Claude.', 'none'],
  ['the fallback without its cost', SPAWN, onClaude, 'São 2 cenas, em 1 busca, no próprio Claude.', 'deny'],
  ['the fallback told as costing nothing of her window', SPAWN, onClaude, 'São 2 cenas, em 1 busca: não gasta dólares nem a sua janela de uso do Claude.', 'deny'],
  ['no number of runs', SPAWN, onClaude, 'São 2 cenas, e a busca gasta a sua janela de uso do Claude.', 'deny'],
  ['the Antigravity with its four facts', POLL, onAgy, 'São 2 cenas, em 1 busca, no Antigravity, sem gastar dólares.', 'none'],
  ['an agy run told with the words of the fallback', POLL, onAgy, onClaude.mensagemParaEla, 'deny'],
]) {
  test(`what she was told is judged by its facts: ${label}`, async () => {
    assert.equal((await decisionAfter(call, [...started(answer), said(text)])).permissionDecision, decision);
  });
}

test('several starts are told in one message, and a later start is told again', async () => {
  const together = [...started(onAgy), ...started(onAgy)];
  const told = said('Comecei a procurar 4 cenas, em 2 buscas, no Antigravity: não gasta dólares.');

  const untold = await decisionAfter(POLL, together);
  assert.match(untold.permissionDecisionReason, /2 starts/);
  assert.equal((await decisionAfter(POLL, [...together, told])).permissionDecision, 'none');
  assert.equal((await decisionAfter(SPAWN, [...together, told, ...started(onClaude)])).permissionDecision, 'deny');
});

test('a message the transcript receives a moment late still counts', async () => {
  const file = transcriptOf(started(onClaude));
  setTimeout(() => fs.appendFileSync(file, lineOf(said(onClaude.mensagemParaEla))), 500);

  assert.equal((await decisionOn(SPAWN, { transcript_path: file })).permissionDecision, 'none');
});

test('with no start in the conversation, or no transcript to read, the call goes on', async () => {
  assert.equal((await decisionAfter(SPAWN, [said('Oi!')])).permissionDecision, 'none');
  assert.equal((await decisionOn(SPAWN, { transcript_path: path.join(dataFolder, 'nowhere.jsonl') })).permissionDecision, 'none');
});
