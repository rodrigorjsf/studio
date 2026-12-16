import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { newTemporaryFolder } from './support/temporary-folder.mjs';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const faceStep = path.join(repoRoot, 'scripts', 'journey-face-step.mjs');

const START = Date.parse('2026-12-01T10:00:00Z');
const at = (seconds) => new Date(START + seconds * 1000).toISOString();
const VIDEO = '/tmp/sandbox/Meu Estúdio/projetos/P/videos/V';

let sequence = 0;
const assistantCall = (seconds, messageId, name, input) => ({
  type: 'assistant', uuid: `event-${sequence += 1}`, timestamp: at(seconds),
  message: { id: messageId, role: 'assistant', content: [{ type: 'tool_use', id: `call-${sequence}`, name, input }] },
});
const resultOf = (seconds, call) => ({
  type: 'user', uuid: `event-${sequence += 1}`, timestamp: at(seconds),
  message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: call.message.content[0].id, content: 'ok' }] },
});
const readOf = (seconds, messageId, file) => assistantCall(seconds, messageId, 'Read', { file_path: file });
const bashOf = (seconds, messageId, command) => assistantCall(seconds, messageId, 'Bash', { command });

function journeyOf(agentType, build) {
  const root = newTemporaryFolder('estudio-face-step-');
  const subagents = path.join(root, 'transcripts', 'sandbox', 'session-1', 'subagents');
  fs.mkdirSync(subagents, { recursive: true });
  const events = build();
  fs.writeFileSync(path.join(subagents, 'agent-x.jsonl'), `${events.map((event) => JSON.stringify({ ...event, isSidechain: true })).join('\n')}\n`);
  fs.writeFileSync(path.join(subagents, 'agent-x.meta.json'), JSON.stringify({ agentType, description: 'Ingest' }));
  fs.writeFileSync(path.join(root, 'transcripts', 'sandbox', 'session-1.jsonl'), '');
  return root;
}

const measured = (root) => {
  const r = spawnSync(process.execPath, [faceStep, root], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  return JSON.parse(r.stdout);
};

function ingestWithContactSheet() {
  const overview = bashOf(1, 'm1', 'amostrar.py visao-geral');
  const detector = bashOf(30, 'm3', `"/python" "/plugin/scripts/frames/detectar-rosto.py" "${VIDEO}/frames/zona-do-rosto/amostras.json"`);
  const sheet = readOf(32, 'm4', `${VIDEO}/frames/zona-do-rosto/folha-de-contato.jpg`);
  const flagged = readOf(34, 'm5', `${VIDEO}/frames/zona-do-rosto/frame_0007.jpg`);
  const closing = bashOf(40, 'm6', '"/node" "/plugin/scripts/estudio.mjs" zona-do-rosto "." "P" "V"');
  const overviewDuringTheStep = readOf(36, 'm7', `${VIDEO}/frames/visao-geral/frame_0002.jpg`);
  return [
    overview, resultOf(2, overview),
    readOf(10, 'm2', `${VIDEO}/frames/visao-geral/frame_0001.jpg`),
    detector, resultOf(31, detector),
    sheet, resultOf(33, sheet),
    flagged, resultOf(35, flagged),
    overviewDuringTheStep, resultOf(37, overviewDuringTheStep),
    closing, resultOf(41, closing),
  ];
}

test('the face step of the Assistente de edição is counted from its first own action to the Zona do rosto, leaving the overview frames out', () => {
  const [step] = measured(journeyOf('estudio:assistente-de-edicao', ingestWithContactSheet));

  assert.equal(step.found, true);
  assert.equal(step.windowMs, 11000, 'from the detector command at 30 s to the answer of zona-do-rosto at 41 s');
  assert.equal(step.imageReads, 2, 'the contact sheet and the one frame to review, not the overview frames');
  assert.equal(step.commandMs, 2000, 'the detector and zona-do-rosto, one second each');
  assert.equal(step.sheetReads, 1);
  assert.equal(step.toolCalls, 4, 'an overview frame read in the middle of the step is not the step');
  assert.equal(step.modelTurns, 4);
});

test('a persona that reads every frame is counted by its image reads, wherever it puts its scratch files', () => {
  const [step] = measured(journeyOf('estudio:assistente-de-edicao', () => {
    const reads = Array.from({ length: 5 }, (_, index) => readOf(10 + index, `r${index}`, `${VIDEO}/frames/zona-do-rosto/frame_000${index + 1}.jpg`));
    const montage = readOf(16, 'r5', '/tmp/scratchpad/m0.jpg');
    const closing = bashOf(20, 'r6', '"/node" "/plugin/scripts/estudio.mjs" zona-do-rosto "." "P" "V"');
    return [...reads, montage, closing, resultOf(25, closing)];
  }));

  assert.equal(step.imageReads, 6);
  assert.equal(step.sheetReads, 0);
  assert.equal(step.windowMs, 15000);
});

test('the face step of an ingest run through ingerir starts when ingerir answers, so its transcription is not counted', () => {
  const [step] = measured(journeyOf('estudio:assistente-de-edicao', () => {
    const ingest = bashOf(1, 'm1', '"/node" "/plugin/scripts/estudio.mjs" ingerir "." "P" "V" "/ffmpeg" "/ffprobe" "/python" "/modelos"');
    const sheet = readOf(62, 'm2', `${VIDEO}/frames/zona-do-rosto/folha-de-contato.jpg`);
    const closing = bashOf(70, 'm3', '"/node" "/plugin/scripts/estudio.mjs" zona-do-rosto "." "P" "V"');
    return [ingest, resultOf(60, ingest), sheet, resultOf(63, sheet), closing, resultOf(71, closing)];
  }));

  assert.equal(step.found, true);
  assert.equal(step.windowMs, 11000, 'from the answer of ingerir at 60 s to the answer of zona-do-rosto at 71 s');
  assert.equal(step.imageReads, 1);
  assert.equal(step.sheetReads, 1);
  assert.equal(step.commandMs, 1000, 'zona-do-rosto only: ingerir is not part of the face step');
  assert.equal(step.toolCalls, 2);
});

test('a persona of another kind, and an ingest that never reached zona-do-rosto, give no face step', () => {
  assert.deepEqual(measured(journeyOf('estudio:motion-designer', ingestWithContactSheet)), []);
  const [unfinished] = measured(journeyOf('estudio:assistente-de-edicao', () => [readOf(5, 'm1', `${VIDEO}/frames/zona-do-rosto/frame_0001.jpg`)]));
  assert.equal(unfinished.found, false);
});
