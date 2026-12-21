import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { seedEstudio, videoFolderOf } from '../scripts/painel-sonda/estudio.mjs';
import {
  DOSSIER_TO_CHECK, PROJECT, SCRIPT_THAT_HOLDS, SCRIPT_TO_CHECK, VIDEO,
} from '../scripts/painel-sonda/materiais.mjs';
import { pluginRoot } from './support/mcp-session.mjs';
import { newTemporaryFolder } from './support/temporary-folder.mjs';

const cli = path.join(pluginRoot, 'scripts', 'estudio.mjs');

function seeded(scenario) {
  const work = path.join(newTemporaryFolder('sonda-estudio-'), 'Meu Estúdio');
  fs.mkdirSync(work);
  seedEstudio(work, scenario);
  return work;
}

const answerOf = (...args) => JSON.parse(spawnSync(process.execPath, [cli, ...args], { encoding: 'utf8' }).stdout);

test('the Estúdio of the scenario that records the Verificador de fatos passes the check that runs before its own reading, so what it judges is the sources', () => {
  const work = seeded({ script: SCRIPT_TO_CHECK, dossier: DOSSIER_TO_CHECK });
  const answer = answerOf('dossie', work, PROJECT, VIDEO);
  assert.deepEqual({ pronto: answer.pronto, problemas: answer.problemas, frasesSemAfirmacao: answer.frasesSemAfirmacao }, { pronto: true, problemas: [], frasesSemAfirmacao: [] });
});

test('the Estúdio of the scenarios that record the Crítico de roteiro and the archive search holds the script and a Vídeo folder the services server accepts', () => {
  const work = seeded({ script: SCRIPT_THAT_HOLDS });
  assert.equal(fs.readFileSync(path.join(videoFolderOf(work), 'roteiro.md'), 'utf8'), `${SCRIPT_THAT_HOLDS}\n`);
  const video = answerOf('estado', work).projetos.find((project) => project.id === PROJECT).videos.find((entry) => entry.id === VIDEO);
  assert.equal(video.status, 'Roteiro');
});
