import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs';
import path from 'node:path';
import { newTemporaryFolder } from './support/temporary-folder.mjs';
import { RESOURCE_CLASSES, declaredResourceClasses } from '../scripts/check-test-classes.mjs';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const checker = path.join(repoRoot, 'scripts', 'check-test-classes.mjs');

const RENDER_TEST = "import { needsRender } from './support/tools.mjs';\ntest('draws a still', needsRender, () => {});\n";
const SPEECH_TEST = "const modelsFolder = process.env.ESTUDIO_MODELOS ?? '';\ntest('hears a clip', () => {});\n";
const VOSK_TEST = "const voskPython = process.env.ESTUDIO_VOSK_PYTHON;\ntest('listens', () => {});\n";
const LIGHT_TEST = "test('adds', () => {});\n";

function check(files) {
  const root = newTemporaryFolder('estudio-test-classes-');
  for (const [name, source] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(root, 'tests', name)), { recursive: true });
    fs.writeFileSync(path.join(root, 'tests', name), source);
  }
  const r = spawnSync(process.execPath, [checker, root], { encoding: 'utf8' });
  return { code: r.status, verdict: JSON.parse(r.stdout) };
}

test('a test file that reaches the Remotion render without a resource class is refused, by name', () => {
  const { code, verdict } = check({ 'render.test.mjs': RENDER_TEST });

  assert.equal(code, 1);
  assert.deepEqual(verdict.errors, ['tests/render.test.mjs: reaches the Remotion render but declares no resource class']);
});

test('a test file that reads the models folder or the Vosk Python without a resource class is refused, by name', () => {
  const { code, verdict } = check({ 'speech.test.mjs': SPEECH_TEST, 'vosk.test.mjs': VOSK_TEST });

  assert.equal(code, 1);
  assert.deepEqual(verdict.errors, [
    'tests/speech.test.mjs: reaches the speech model, the free voice or Vosk but declares no resource class',
    'tests/vosk.test.mjs: reaches the speech model, the free voice or Vosk but declares no resource class',
  ]);
});

test('a test file that declares the class of the tool it reaches passes, and so does a light file with none', () => {
  const { code, verdict } = check({
    'render.test.mjs': `${RENDER_TEST}export const resourceClasses = ['render'];\n`,
    'speech.test.mjs': `${SPEECH_TEST}export const resourceClasses = ['fala-gpu', 'fala-cpu'];\n`,
    'light.test.mjs': LIGHT_TEST,
  });

  assert.deepEqual(verdict, { ok: true, errors: [] });
  assert.equal(code, 0);
});

test('the declared classes are read from the header line in any order, and a file without the line declares none', () => {
  assert.deepEqual(declaredResourceClasses("import x from 'y';\nexport const resourceClasses = ['voz', 'fala-cpu'];\ntest('a', () => {});\n"), ['voz', 'fala-cpu']);
  assert.deepEqual(declaredResourceClasses(LIGHT_TEST), []);
  assert.deepEqual(RESOURCE_CLASSES, ['render', 'fala-gpu', 'fala-cpu', 'voz']);
});

test('a class that does not belong to the tool the file reaches is refused, and so is a class that does not exist', () => {
  const { code, verdict } = check({
    'wrong.test.mjs': `${RENDER_TEST}export const resourceClasses = ['voz'];\n`,
    'extra.test.mjs': `${RENDER_TEST}export const resourceClasses = ['render', 'fala-cpu'];\n`,
    'unknown.test.mjs': `${RENDER_TEST}export const resourceClasses = ['render', 'gpu'];\n`,
  });

  assert.equal(code, 1);
  assert.deepEqual(verdict.errors, [
    'tests/extra.test.mjs: declares fala-cpu but reaches no tool that uses it',
    'tests/unknown.test.mjs: declares "gpu", which is not one of render, fala-gpu, fala-cpu, voz',
    'tests/wrong.test.mjs: reaches the Remotion render but declares none of render',
    'tests/wrong.test.mjs: declares voz but reaches no tool that uses it',
  ]);
});

test('a file that declares a class and reaches no real tool is refused, so a light file declares none', () => {
  const { code, verdict } = check({ 'light.test.mjs': `${LIGHT_TEST}export const resourceClasses = ['render'];\n` });

  assert.equal(code, 1);
  assert.deepEqual(verdict.errors, ['tests/light.test.mjs: declares render but reaches no tool that uses it']);
});

test('a file that reaches two tools declares a class for each', () => {
  const both = `${RENDER_TEST}${SPEECH_TEST}`;
  const { verdict } = check({
    'half.test.mjs': `${both}export const resourceClasses = ['render'];\n`,
    'whole.test.mjs': `${both}export const resourceClasses = ['render', 'fala-gpu'];\n`,
  });

  assert.deepEqual(verdict.errors, ['tests/half.test.mjs: reaches the speech model, the free voice or Vosk but declares none of fala-gpu, fala-cpu, voz']);
});

test('the name of a gate inside a quoted string or a comment is not reaching the tool', () => {
  const { code, verdict } = check({
    'quoted.test.mjs': "const script = 'console.log(process.env.ESTUDIO_MODELOS)';\nconst skip = \"needsRender is not here\";\ntest('a', () => {});\n",
    'commented.test.mjs': "// the real-model test also reads process.env.ESTUDIO_MODELOS and needsRender\n/*\n * remotionCli\n */\ntest('a', () => {});\n",
  });

  assert.deepEqual(verdict, { ok: true, errors: [] });
  assert.equal(code, 0);
});

test('a test file in a folder of tests/ is checked like the others', () => {
  const { code, verdict } = check({ 'nested/render.test.mjs': RENDER_TEST });

  assert.equal(code, 1);
  assert.deepEqual(verdict.errors, ['tests/nested/render.test.mjs: reaches the Remotion render but declares no resource class']);
});

test('every test file of this repository declares the classes of the real tools it reaches, and no others', () => {
  const r = spawnSync(process.execPath, [checker, repoRoot], { encoding: 'utf8' });

  assert.deepEqual(JSON.parse(r.stdout).errors, []);
  assert.equal(r.status, 0);
});
