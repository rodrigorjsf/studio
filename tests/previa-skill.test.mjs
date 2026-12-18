import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { between, narradoBuild } from './support/edicao-skill.mjs';
import { cli } from './support/narrado.mjs';

const START = '   **The preview of the first minute comes before the parts';
const END = '   `partes-do-render` and `comandos-de-render` with `partes: true` refuse';
const preview = between(narradoBuild, START, END);
const refusals = between(narradoBuild, END, '4. **The Críticos');
const commandsOfTheCli = JSON.parse(spawnSync(process.execPath, [cli], { encoding: 'utf8' }).stdout).error;

test('the edicao skill names the three commands of the preview, and every one of them is a command of the CLI', () => {
  for (const command of ['previa-do-render', 'juntar-previa', 'comandos-de-render']) {
    assert.ok(preview.includes(`estudio.mjs" ${command}`) || preview.includes(`\`${command}`), `the preview step never names ${command}`);
    assert.ok(commandsOfTheCli.includes(`${command} "<folder>"`), `${command} is no command of the CLI`);
  }
  assert.ok(preview.includes('{"previa": true}'));
});

test('the edicao skill shows her the preview and goes on: it is no Gate, nothing waits for her, and the full render starts at once', () => {
  for (const sentence of ['It is not a Gate', 'opens no Gate', 'nothing waits for her', 'never shows the Vídeo as waiting for her', 'Start the Motion designer on the parts at once', 'give her the path of the preview file']) {
    assert.ok(preview.includes(sentence), `the preview step never says "${sentence}"`);
  }
});

test('the edicao skill says what stops when she sends a note about the first minute, and what is kept', () => {
  for (const sentence of ['a note about the first minute, at any moment, stops the full render', 'a change for the Motion designer', 'opens no Rodada and no Gate', 'the Narração, the audio mix, the archive files and the generated images', 'the photo copies and the template bundle', 'the Plano as approved', 'only the parts drawn so far are drawn again']) {
    assert.ok(preview.includes(sentence), `the preview step never says "${sentence}"`);
  }
});

test('the edicao skill names what the full render is refused for, and that two renders never run at once', () => {
  assert.ok(refusals.includes('verdict-rejected') && refusals.includes('verdict-outdated') && refusals.includes('primeiro-minuto'));
  assert.ok(preview.includes('two renders never run at once'));
  assert.ok(preview.includes('`first-minute-unchanged`') && preview.includes('is not shown it again'));
});
