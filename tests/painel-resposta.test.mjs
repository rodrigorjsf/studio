import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { cli } from './support/painel.mjs';
import { newTemporaryFolder } from './support/temporary-folder.mjs';

const fixtures = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures', 'estudios');

function estudio() {
  const dir = path.join(newTemporaryFolder('estúdio resposta '), 'Meu Estúdio');
  fs.cpSync(path.join(fixtures, 'valido'), dir, { recursive: true });
  return dir;
}

const perfilOf = (dir) => fs.readFileSync(path.join(dir, 'perfil.md'), 'utf8').replace(/\r\n/g, '\n');

function run(command, dir, ...args) {
  const ran = spawnSync(process.execPath, [cli, command, dir, ...args], { encoding: 'utf8' });
  assert.equal(ran.stderr, '', `stderr: ${ran.stderr}`);
  assert.equal(ran.status, 0);
  return JSON.parse(ran.stdout);
}

const record = (dir, answer) => run('registrar-painel', dir, answer);

test('her answer on the Painel is written in her Perfil and estado reads it back', () => {
  const dir = estudio();
  assert.deepEqual(record(dir, 'sim'), { recorded: true, painel: 'sim' });
  const out = run('estado', dir);
  assert.deepEqual(out.errors, []);
  assert.equal(out.perfil.painel, 'sim');
  assert.equal(out.perfil.present, true);
});

test('a later answer replaces the earlier one and the Perfil holds one answer only', () => {
  const dir = estudio();
  record(dir, 'sim');
  assert.deepEqual(record(dir, 'não'), { recorded: true, painel: 'não' });
  assert.equal(run('estado', dir).perfil.painel, 'não');
  assert.equal(perfilOf(dir).split('\n').filter((line) => line.startsWith('painel:')).length, 1);
});

test('recording the answer changes nothing else of the Perfil: her other answers, what she left to the Diretor and what she wrote', () => {
  const dir = estudio();
  const before = perfilOf(dir);
  record(dir, 'sim');
  assert.equal(perfilOf(dir).replace('painel: sim\n', ''), before);
});

test('an answer typed in capitals or without the accent is written as sim or não', () => {
  const dir = estudio();
  for (const [typed, written] of [['Nao', 'não'], ['SIM', 'sim'], ['NÃO', 'não']]) {
    assert.deepEqual(record(dir, typed), { recorded: true, painel: written }, typed);
    assert.equal(run('estado', dir).perfil.painel, written, typed);
  }
});

test('an answer that is neither sim nor não is refused and the Perfil stays as it was', () => {
  const dir = estudio();
  const before = perfilOf(dir);
  const refused = record(dir, 'talvez');
  assert.equal(refused.recorded, false);
  assert.equal(refused.reason, 'invalid-answer');
  assert.equal(perfilOf(dir), before);
});

test('with no Perfil there is nothing to write: it is refused and no Perfil is made', () => {
  const dir = estudio();
  fs.rmSync(path.join(dir, 'perfil.md'));
  assert.deepEqual(record(dir, 'sim'), { recorded: false, reason: 'no-perfil' });
  assert.equal(fs.existsSync(path.join(dir, 'perfil.md')), false);
});

test('a Perfil whose frontmatter cannot be read is refused with the reason and left untouched', () => {
  const dir = estudio();
  fs.writeFileSync(path.join(dir, 'perfil.md'), '---\nquem-sou: ela\n# Perfil sem o fim do bloco\n');
  const before = perfilOf(dir);
  const refused = record(dir, 'sim');
  assert.equal(refused.recorded, false);
  assert.equal(refused.reason, 'invalid-perfil');
  assert.equal(typeof refused.message, 'string');
  assert.equal(perfilOf(dir), before);
});
