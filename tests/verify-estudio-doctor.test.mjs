import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { preparedComputer } from './support/computer.mjs';
import {
  SKIP, helperRun, optionsUnset, pluginStandInWhoseComputerCheckSays,
} from './support/verify-estudio-run.mjs';

const lines = (r) => r.stdout.split('\n');
const lastLine = (r) => lines(r).filter(Boolean).at(-1);

test('doctor ends OK on a seeded run whose computer check lists nothing missing', { skip: SKIP }, () => {
  const machine = preparedComputer();
  const r = helperRun({ seeded: true, machine }).doctor();

  assert.equal(lastLine(r), 'doctor: OK', r.stdout + r.stderr);
  assert.equal(r.status, 0);
  assert.ok(!lines(r).some((line) => line.startsWith('BAD')), r.stdout);
});

test('doctor passes a seeded run whose only missing piece is the Remotion of her new Estúdio', { skip: SKIP }, () => {
  const machine = preparedComputer();
  const r = helperRun({ seeded: true, machine, estudio: true }).doctor();

  assert.match(r.stdout, /"missing": \["remotion"\]/, r.stdout);
  assert.equal(lastLine(r), 'doctor: OK');
  assert.equal(r.status, 0);
  assert.ok(!lines(r).some((line) => line.startsWith('BAD')), r.stdout);
  assert.ok(lines(r).some((line) => line.startsWith('--') && /remotion/.test(line) && /Preparação/.test(line) && !line.includes('computer check: {')), r.stdout);
});

test('doctor fails a seeded run whose data folder lost its Node, and names the missing tool', { skip: SKIP }, () => {
  const machine = preparedComputer();
  fs.rmSync(path.join(machine.data, 'runtime', 'node'), { recursive: true });
  const r = helperRun({ seeded: true, machine }).doctor();

  const bad = lines(r).filter((line) => line.startsWith('BAD'));
  assert.equal(bad.length, 1, r.stdout);
  assert.match(bad[0], /missing.*\bnode\b/);
  assert.equal(lastLine(r), 'doctor: NOT OK');
  assert.notEqual(r.status, 0);
});

test('doctor fails a seeded run whose data folder is gone, naming every tool', { skip: SKIP }, () => {
  const r = helperRun({ seeded: true, machine: null }).doctor();

  const bad = lines(r).find((line) => line.startsWith('BAD') && /missing/.test(line));
  assert.match(bad, /\bnode\b.*\bffmpeg\b/, r.stdout);
  assert.equal(lastLine(r), 'doctor: NOT OK');
  assert.notEqual(r.status, 0);
});

test('doctor passes a fresh run with tools missing and says the Preparação is expected to fill them', { skip: SKIP }, () => {
  const r = helperRun({ seeded: false, machine: null }).doctor();

  assert.equal(lastLine(r), 'doctor: OK', r.stdout + r.stderr);
  assert.equal(r.status, 0);
  assert.ok(!lines(r).some((line) => line.startsWith('BAD')), r.stdout);
  const information = lines(r).find((line) => line.startsWith('--') && /missing/.test(line) && /Preparação/.test(line) && !line.includes('computer check: {'));
  assert.match(information, /\bnode\b/, r.stdout);
});

test('doctor fails when the computer check does not answer JSON, on a seeded and on a fresh run', { skip: SKIP }, () => {
  const plugin = pluginStandInWhoseComputerCheckSays('verificar: could not read the data folder');
  for (const seeded of [true, false]) {
    const r = helperRun({ seeded, machine: null, plugin }).doctor();

    assert.ok(lines(r).some((line) => line.startsWith('BAD') && /computer check/.test(line)), r.stdout);
    assert.equal(lastLine(r), 'doctor: NOT OK');
    assert.notEqual(r.status, 0);
  }
});

test('doctor counts the userConfig options the plugin declares, so a new option needs no edit of the helper', { skip: SKIP }, () => {
  const options = ['azure_speech_key', 'azure_speech_region', 'elevenlabs_api_key', 'gemini_api_key', 'google_tts_api_key', 'new_provider_key'];
  const plugin = pluginStandInWhoseComputerCheckSays('{"missing": []}', { options });
  const r = helperRun({ seeded: false, machine: null, plugin, claude: optionsUnset(options) }).doctor();

  assert.ok(lines(r).includes('ok  all 6 userConfig options unset (keyless run)'), r.stdout);
});
