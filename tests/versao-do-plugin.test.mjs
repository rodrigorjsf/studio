import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  cleanup, estudio, gravadoWithVideo, pluginRoot, run, runWithEnv,
} from './support/narrado.mjs';
import {
  CUSTO, PROJETO, VIDEO, folderOf, turno, videoComDossie,
} from './support/roteiro.mjs';
import { pluginText, shipped } from './support/shipped.mjs';

after(cleanup);

const SHIPPED = JSON.parse(fs.readFileSync(path.join(pluginRoot, '.claude-plugin', 'plugin.json'), 'utf8')).version;
const NEWER = '99.1.0';
const LATER = '99.2.0';
const RECORD = 'versoes-do-plugin.json';

const recordOf = (dir) => JSON.parse(fs.readFileSync(path.join(folderOf(dir), RECORD), 'utf8'));
const versionsOf = (dir) => recordOf(dir).versoes.map(({ versao }) => versao);
const onVersion = (versao) => ({ ESTUDIO_VERSAO_DO_PLUGIN: versao });
const estadoOn = (dir, versao) => runWithEnv(onVersion(versao), 'estado', dir).out;
const recordStatus = (dir, status, versao) => runWithEnv(onVersion(versao), 'registrar-video', dir, PROJETO, VIDEO, JSON.stringify({ status })).out;

test('a new Narrado Vídeo records the version of the plugin it started on, with the date', () => {
  const dir = videoComDossie();

  const { schemaVersion, versoes } = recordOf(dir);
  assert.equal(schemaVersion, 1);
  assert.deepEqual(versoes.map(({ versao }) => versao), [SHIPPED]);
  assert.ok(!Number.isNaN(Date.parse(versoes[0].desde)), versoes[0].desde);
});

test('a new Gravado Vídeo records the version of the plugin it started on', () => {
  const dir = estudio();
  const recording = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'gravacao-')), 'gravação.mp4');
  fs.writeFileSync(recording, 'not a real video');
  const { folder } = gravadoWithVideo(dir, recording);

  const { versoes } = JSON.parse(fs.readFileSync(path.join(folder, RECORD), 'utf8'));
  assert.deepEqual(versoes.map(({ versao }) => versao), [SHIPPED]);
  fs.rmSync(path.dirname(recording), { recursive: true, force: true });
});

test('estado reports nothing while the version is the one the Vídeo was worked on', () => {
  const dir = videoComDossie();

  const state = estadoOn(dir, SHIPPED);
  assert.deepEqual(state.avisosDeVersao, []);
  assert.deepEqual(versionsOf(dir), [SHIPPED]);
});

test('a change of version on a Vídeo in progress is reported once, without changing the next step or what waits for her', () => {
  const dir = videoComDossie();
  const before = estadoOn(dir, SHIPPED);

  const first = estadoOn(dir, NEWER);
  assert.deepEqual(first.avisosDeVersao, [{ projeto: PROJETO, video: VIDEO, de: SHIPPED, para: NEWER }]);
  assert.deepEqual(first.errors, []);
  assert.deepEqual(first.nextStep, before.nextStep);
  assert.deepEqual(first.waiting, before.waiting);
  assert.deepEqual(versionsOf(dir), [SHIPPED, NEWER]);

  const second = estadoOn(dir, NEWER);
  assert.deepEqual(second.avisosDeVersao, []);
  assert.deepEqual(versionsOf(dir), [SHIPPED, NEWER]);
});

test('a step run on a new version records it, and estado still reports that change once', () => {
  const dir = videoComDossie();

  assert.equal(recordStatus(dir, 'Roteiro', NEWER).recorded, true);
  assert.deepEqual(versionsOf(dir), [SHIPPED, NEWER]);

  assert.deepEqual(estadoOn(dir, NEWER).avisosDeVersao, [{ projeto: PROJETO, video: VIDEO, de: SHIPPED, para: NEWER }]);
  assert.deepEqual(estadoOn(dir, NEWER).avisosDeVersao, []);
});

test('two changes between two estado calls are both reported, each once', () => {
  const dir = videoComDossie();

  recordStatus(dir, 'Roteiro', NEWER);
  const state = estadoOn(dir, LATER);

  assert.deepEqual(state.avisosDeVersao, [
    { projeto: PROJETO, video: VIDEO, de: SHIPPED, para: NEWER },
    { projeto: PROJETO, video: VIDEO, de: NEWER, para: LATER },
  ]);
  assert.deepEqual(versionsOf(dir), [SHIPPED, NEWER, LATER]);
  assert.deepEqual(estadoOn(dir, LATER).avisosDeVersao, []);
});

test('a Vídeo from before the record reads without an error, and starts recording at its next step', () => {
  const dir = videoComDossie();
  fs.rmSync(path.join(folderOf(dir), RECORD));

  const state = estadoOn(dir, NEWER);
  assert.deepEqual(state.errors, []);
  assert.deepEqual(state.avisosDeVersao, []);
  assert.equal(fs.existsSync(path.join(folderOf(dir), RECORD)), false, 'estado never starts the record');

  recordStatus(dir, 'Roteiro', NEWER);
  assert.deepEqual(versionsOf(dir), [NEWER]);
  assert.deepEqual(estadoOn(dir, NEWER).avisosDeVersao, []);
});

test('a finished Vídeo is not reported', () => {
  const dir = videoComDossie();
  recordStatus(dir, 'Entregue', SHIPPED);

  assert.deepEqual(estadoOn(dir, NEWER).avisosDeVersao, []);
});

test('a damaged record is neither an error nor rewritten', () => {
  const dir = videoComDossie();
  fs.writeFileSync(path.join(folderOf(dir), RECORD), 'not json');

  const state = estadoOn(dir, NEWER);
  recordStatus(dir, 'Roteiro', NEWER);

  assert.deepEqual(state.errors, []);
  assert.deepEqual(state.avisosDeVersao, []);
  assert.equal(fs.readFileSync(path.join(folderOf(dir), RECORD), 'utf8'), 'not json');
});

test('a verdict of a Crítico names the version of the plugin that recorded it', () => {
  const dir = videoComDossie();

  const answer = runWithEnv(onVersion(NEWER), 'registrar-veredito', dir, PROJETO, VIDEO, turno('aprovado')).out;
  assert.equal(answer.recorded, true, JSON.stringify(answer));

  const { turnos } = JSON.parse(fs.readFileSync(path.join(folderOf(dir), 'roteiro-vereditos.json'), 'utf8'));
  assert.equal(turnos.at(-1).versaoDoPlugin, NEWER);
  assert.deepEqual(turnos.at(-1).custo, CUSTO);
});

test('a verdict recorded before the version was named still reads', () => {
  const dir = videoComDossie();
  run('registrar-veredito', dir, PROJETO, VIDEO, turno('reprovado', ['fonte-nao-sustenta: "x" y']));
  const file = path.join(folderOf(dir), 'roteiro-vereditos.json');
  const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
  delete saved.turnos[0].versaoDoPlugin;
  fs.writeFileSync(file, JSON.stringify(saved));

  const answer = run('registrar-veredito', dir, PROJETO, VIDEO, turno('aprovado')).out;
  assert.equal(answer.recorded, true, JSON.stringify(answer));
});

test('every release is tagged v<version> when plugin.json changes on main, and a tag that exists is kept', () => {
  const workflow = shipped('.github', 'workflows', 'release-tag.yml');

  assert.match(workflow, /branches: \[main\]\n\s+paths: \['plugin\/estudio\/\.claude-plugin\/plugin\.json'\]/);
  assert.match(workflow, /tag="v\$\(node -p "require\('\.\/plugin\/estudio\/\.claude-plugin\/plugin\.json'\)\.version"\)"/);
  assert.match(workflow, /git rev-parse -q --verify "refs\/tags\/\$tag"/);
  assert.match(workflow, /git push origin "refs\/tags\/\$tag"/);
});

test('the Diretor tells her a change of version once, in one line, and goes on', () => {
  const skill = pluginText('skills', 'estudio', 'SKILL.md');

  assert.match(skill, /\| `avisosDeVersao` \|/);
  assert.match(skill, /when `avisosDeVersao` is not empty, tell her \*\*once\*\*, in \*\*one line\*\*/);
  assert.match(skill, /never stops the Vídeo, never asks her anything and never changes what you do next/);
});
