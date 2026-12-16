import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const skillText = (name) => fs.readFileSync(path.join(repoRoot, 'plugin', 'estudio', 'skills', name, 'SKILL.md'), 'utf8').replace(/\r\n/g, '\n');

const estudio = skillText('estudio');

function between(text, start, end) {
  const from = text.indexOf(start);
  assert.notEqual(from, -1, `no "${start}"`);
  const to = text.indexOf(end, from + start.length);
  assert.notEqual(to, -1, `no "${end}" after "${start}"`);
  return text.slice(from, to);
}

const onSim = () => between(estudio, '- **On "sim"**', '- **On "agora não"**');
const checkingOnIt = () => between(estudio, '#### Checking on the installer', '\n### ');
const stillRunning = () => between(estudio, '3. No such line: the installer is still running', '\nNever start a second installer');

test('on her yes the Diretor starts the installer once, in the background, with the tudo step on both systems', () => {
  assert.match(onSim(), /run_in_background/);
  assert.match(onSim(), /instalar\.sh" tudo "\$\{CLAUDE_PLUGIN_DATA\}" "\."/);
  assert.match(onSim(), /instalar\.ps1" -Step tudo -DataDir "\$\{CLAUDE_PLUGIN_DATA\}" -Estudio "\."/);
  assert.doesNotMatch(onSim(), /once per missing item/);
  assert.doesNotMatch(onSim(), /instalar\.(sh|ps1)" (-Step )?(node|ffmpeg|python|ytdlp|modelo|vosk|rosto)\b/);
});

test('the installer ends its output with a line that carries its exit code, so a check can tell a running installer from a finished one', () => {
  assert.match(onSim(), /echo "installer-exit=\$\?"/);
  assert.match(checkingOnIt(), /A line that starts with `installer-exit=`/);
});

test('the Diretor goes on to the Estúdio, the Perfil and the Projeto without waiting for the installer', () => {
  assert.match(onSim(), /without waiting for it/);
  assert.match(onSim(), /\(#then-read-the-estúdio\)/);
});

test('the Diretor checks on the installer right before a step that needs a tool and reports a failure with the installer\'s own message', () => {
  assert.match(checkingOnIt(), /right before a step that needs a tool/);
  assert.match(checkingOnIt(), /Não consegui baixar/);
  assert.match(checkingOnIt(), /if-a-preparação-download-is-blocked/);
  assert.match(checkingOnIt(), /Never start a second installer/);
});

test('the check itself is silent: the Diretor writes her nothing before it reads the output', () => {
  assert.match(checkingOnIt(), /with no line of text before it/);
});

test('a check that finds the installer still running writes her one sentence about what she waits for and ends the turn, with no command that waits', () => {
  assert.match(stillRunning(), /one short pt-BR sentence/);
  assert.match(stillRunning(), /what she waits for/);
  assert.match(stillRunning(), /end your turn on that sentence/i);
  assert.match(stillRunning(), /no tool call after it/i);
  assert.match(stillRunning(), /wakes you/);
  assert.doesNotMatch(stillRunning(), /until grep/);
  assert.doesNotMatch(checkingOnIt(), /until grep -q "\^installer-exit="/);
});

test('the notice that the background command ended is the check of a Diretor that ended its turn to wait for it, and no check otherwise', () => {
  assert.match(onSim(), /ended your turn to wait/);
  assert.match(stillRunning(), /that notice is your check/);
});

test('if she writes while the Diretor waits for the installer, it answers her and ends the turn on a sentence again when the step still needs the installer', () => {
  assert.match(stillRunning(), /If she writes first, answer her/);
});

test('reading the Estúdio on a computer with no Node of its own waits only for the Node line of the installer', () => {
  assert.match(checkingOnIt(), /\^\(Node: \|installer-exit=\)/);
});

test('every skill step that runs a program the installer prepares points to the check on the installer', () => {
  const link = '../estudio/SKILL.md#checking-on-the-installer';
  const novoVideo = skillText('novo-video');
  const novoProjeto = skillText('novo-projeto');
  assert.match(between(novoVideo, '## 1. Where things stand', '## Narrado Projeto'), new RegExp(link.replace(/[.]/g, '\\.')));
  assert.match(between(novoVideo, '## 3. The ingest, while she answers', 'Give it, in its prompt'), new RegExp(link.replace(/[.]/g, '\\.')));
  assert.match(between(novoProjeto, 'The step needs the programs from the computer check', '**1. Measure each link.**'), new RegExp(link.replace(/[.]/g, '\\.')));
  assert.match(between(novoProjeto, '**The free voice.**', '**2. Write the excerpt.**'), new RegExp(link.replace(/[.]/g, '\\.')));
});

test('a single installer step runs in the foreground and never while the background installer runs', () => {
  const alone = between(estudio, '#### Running one step alone', '### Then, read the Estúdio');
  assert.match(alone, /never while the (background )?installer (is )?runs?/i);
  assert.match(alone, /instalar\.sh" <step>/);
  assert.match(alone, /instalar\.ps1" -Step <step>/);
});

function waitPatternsOf(text) {
  return [...text.matchAll(/until grep -q(E?) "([^"]+)"/g)].map(([, extended, pattern]) => ({ extended: extended === 'E', pattern }));
}

function lineMatches({ extended, pattern }, line) {
  const r = spawnSync('grep', [extended ? '-qE' : '-q', pattern], { input: `${line}\n` });
  return r.status === 0;
}

test('the waits match the lines the installer prints when its Node is ready and when it ended, and not the line that says it is downloading', () => {
  const waits = waitPatternsOf(checkingOnIt());
  assert.equal(waits.length, 1, 'the only wait that is a command is the one for the Node');
  const [nodeWait] = waits;
  for (const line of ['Node: pronto.', 'Node: já estava pronto.', 'installer-exit=0', 'installer-exit=1']) {
    assert.ok(lineMatches(nodeWait, line), `the Node wait ends on "${line}"`);
  }
  assert.ok(!lineMatches(nodeWait, 'Node (o programa que monta as animações): baixando cerca de 50 MB…'));
  assert.ok(!lineMatches(nodeWait, 'ffmpeg: pronto.'));
  assert.ok(!lineMatches(nodeWait, 'Computador preparado para editar vídeos.'));
});

test('every skill step that waits for the installer says to end the turn on a sentence when it still runs', () => {
  const novoVideo = skillText('novo-video');
  const novoProjeto = skillText('novo-projeto');
  const places = [
    between(novoVideo, '## 1. Where things stand', '## Narrado Projeto'),
    between(novoVideo, '## 3. The ingest, while she answers', 'Give it, in its prompt'),
    between(novoProjeto, 'The step needs the programs from the computer check', '**1. Measure each link.**'),
    between(novoProjeto, '**The free voice.**', '**2. Write the excerpt.**'),
  ];
  for (const place of places) {
    assert.match(place, /end your turn on one sentence/);
    assert.doesNotMatch(place, /wait there while it runs/);
  }
});
