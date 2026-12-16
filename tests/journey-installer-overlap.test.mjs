import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { newTemporaryFolder } from './support/temporary-folder.mjs';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const overlap = path.join(repoRoot, 'scripts', 'journey-installer-overlap.mjs');

const START = Date.parse('2026-12-01T10:00:00Z');
const at = (seconds) => new Date(START + seconds * 1000).toISOString();
const INSTALLER = 'sh "/plugin/scripts/instalar.sh" tudo "/data" "."; echo "installer-exit=$?"';
const ESTUDIO = '"/node" "/plugin/scripts/estudio.mjs"';

let sequence = 0;
const callOf = (seconds, messageId, name, input) => ({
  type: 'assistant', uuid: `event-${sequence += 1}`, timestamp: at(seconds),
  message: { id: messageId, role: 'assistant', content: [{ type: 'tool_use', id: `call-${sequence}`, name, input }] },
});
const resultOf = (seconds, call, text = 'ok') => ({
  type: 'user', uuid: `event-${sequence += 1}`, timestamp: at(seconds),
  message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: call.message.content[0].id, content: text }] },
});
const noticeOf = (seconds, call) => ({
  type: 'attachment', uuid: `event-${sequence += 1}`, timestamp: at(seconds),
  attachment: { type: 'queued_command', prompt: `<task-notification>\n<tool-use-id>${call.message.content[0].id}</tool-use-id>\n<status>completed</status>\n</task-notification>` },
});
const wakingNoticeOf = (seconds, call) => {
  const notice = `<task-notification>\n<tool-use-id>${call.message.content[0].id}</tool-use-id>\n<status>completed</status>\n</task-notification>`;
  return [
    { type: 'queue-operation', operation: 'enqueue', timestamp: at(seconds), content: notice },
    { type: 'user', uuid: `event-${sequence += 1}`, timestamp: at(seconds), message: { role: 'user', content: notice } },
  ];
};
const bashOf = (seconds, messageId, command, extra = {}) => callOf(seconds, messageId, 'Bash', { command, ...extra });
const skillOf = (seconds, messageId, skill) => callOf(seconds, messageId, 'Skill', { skill });

function journeyOf(build) {
  const root = newTemporaryFolder('estudio-installer-overlap-');
  const sandbox = path.join(root, 'transcripts', 'sandbox');
  fs.mkdirSync(path.join(sandbox, 'session-1', 'subagents'), { recursive: true });
  const events = build();
  fs.writeFileSync(path.join(sandbox, 'session-1.jsonl'), `${events.map((event) => JSON.stringify(event)).join('\n')}\n`);
  return root;
}

const measured = (root) => {
  const r = spawnSync(process.execPath, [overlap, root], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  return JSON.parse(r.stdout);
};

function conversationDuringTheInstaller() {
  const installer = bashOf(0, 'm1', INSTALLER, { run_in_background: true });
  const estado = bashOf(1, 'm2', `${ESTUDIO} estado "."`);
  const criar = bashOf(10, 'm3', `${ESTUDIO} criar "."`);
  const wait = bashOf(100, 'm4', `timeout 90 bash -c 'until grep -q "^installer-exit=" "/output"; do sleep 3; done'; tail -3 "/output"`);
  const ingest = bashOf(130, 'm5', `${ESTUDIO} ingerir "." "P" "V" "/ffmpeg" "/ffprobe" "/python" "/modelos"`);
  return [
    installer, resultOf(1, installer, 'Command running in background'),
    estado, resultOf(2, estado),
    criar, resultOf(11, criar),
    skillOf(12, 'm3b', 'estudio:perfil'),
    skillOf(30, 'm3c', 'estudio:novo-projeto'),
    wait, resultOf(121, wait, 'Computador preparado para editar vídeos.\ninstaller-exit=0'),
    noticeOf(120, installer),
    ingest, resultOf(160, ingest),
  ];
}

test('the Perfil, the Projeto and the Estúdio start while the installer runs, and the first ingest starts after it ended', () => {
  const report = measured(journeyOf(conversationDuringTheInstaller));

  assert.deepEqual(report.installers, [{ startedAtMs: 0, endedAtMs: 120000, durationMs: 120000, exitCode: 0 }]);
  assert.deepEqual(report.startedBeforeTheFirstInstallerEnded.map(({ step, atMs }) => [step, atMs]), [
    ['estado', 1000], ['criar', 10000], ['perfil', 12000], ['novo-projeto', 30000],
  ]);
  assert.equal(report.firstIngest.atMs, 130000);
  assert.equal(report.firstIngest.afterEveryInstallerEnded, true);
  assert.equal(report.firstIngest.checksBeforeIt, 1);
});

test('an ingest that starts while the installer still runs is reported as not waiting', () => {
  const report = measured(journeyOf(() => {
    const installer = bashOf(0, 'm1', INSTALLER, { run_in_background: true });
    const ingest = bashOf(50, 'm2', `${ESTUDIO} ingerir "." "P" "V" "/ffmpeg" "/ffprobe" "/python" "/modelos"`);
    return [installer, resultOf(1, installer), ingest, resultOf(60, ingest), noticeOf(90, installer)];
  }));

  assert.equal(report.firstIngest.afterEveryInstallerEnded, false);
  assert.equal(report.firstIngest.checksBeforeIt, 0);
});

test('a failed installer keeps its exit code and a second installer started after it is waited for too', () => {
  const report = measured(journeyOf(() => {
    const first = bashOf(0, 'm1', INSTALLER, { run_in_background: true });
    const read = callOf(80, 'm2', 'Read', { file_path: '/output' });
    const second = bashOf(100, 'm3', INSTALLER, { run_in_background: true });
    const ingest = bashOf(130, 'm4', `${ESTUDIO} ingerir "." "P" "V" "/ffmpeg" "/ffprobe" "/python" "/modelos"`);
    return [
      first, resultOf(1, first), noticeOf(70, first),
      read, resultOf(81, read, 'Não consegui baixar o arquivo.\ninstaller-exit=1'),
      second, resultOf(101, second), noticeOf(110, second),
      bashOf(112, 'm5', 'tail -1 "/output2"'),
      ingest, resultOf(160, ingest),
    ];
  }));

  assert.deepEqual(report.installers.map(({ startedAtMs, endedAtMs, exitCode }) => [startedAtMs, endedAtMs, exitCode]), [[0, 70000, 1], [100000, 110000, null]]);
  assert.equal(report.firstIngest.afterEveryInstallerEnded, true);
});

test('a journey that never started the installer in the background reports no installer and no overlap', () => {
  const report = measured(journeyOf(() => {
    const foreground = bashOf(0, 'm1', INSTALLER);
    return [foreground, resultOf(5, foreground)];
  }));

  assert.deepEqual(report.installers, []);
  assert.deepEqual(report.startedBeforeTheFirstInstallerEnded, []);
  assert.equal(report.firstIngest, null);
});

test('an installer that ended while the Diretor had ended its turn to wait is read from the notice that woke it', () => {
  const report = measured(journeyOf(() => {
    const installer = bashOf(0, 'm1', INSTALLER, { run_in_background: true });
    const read = callOf(100, 'm2', 'Read', { file_path: '/output' });
    const sentence = {
      type: 'assistant', uuid: `event-${sequence += 1}`, timestamp: at(104),
      message: { id: 'm3', role: 'assistant', content: [{ type: 'text', text: 'Falta só terminar de preparar o seu computador.' }] },
    };
    const readOutput = bashOf(310, 'm4', 'tail -n 15 "/output"');
    const ingest = bashOf(320, 'm5', `${ESTUDIO} ingerir "." "P" "V" "/ffmpeg" "/ffprobe" "/python" "/modelos"`);
    return [
      installer, resultOf(1, installer),
      read, resultOf(101, read, 'baixando…'), sentence,
      ...wakingNoticeOf(300, installer),
      readOutput, resultOf(311, readOutput, 'Computador preparado para editar vídeos.\ninstaller-exit=0'),
      ingest, resultOf(400, ingest),
    ];
  }));

  assert.deepEqual(report.installers, [{ startedAtMs: 0, endedAtMs: 300000, durationMs: 300000, exitCode: 0 }]);
  assert.equal(report.firstIngest.atMs, 320000);
  assert.equal(report.firstIngest.afterEveryInstallerEnded, true);
});
