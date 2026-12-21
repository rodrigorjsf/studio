import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { PROJECT, VIDEO } from './materiais.mjs';
import { PLUGIN_ROOT, REPO_ROOT } from './plugin.mjs';

const PLUGIN_CLI = path.join(PLUGIN_ROOT, 'scripts', 'estudio.mjs');
const PROFILE = path.join(REPO_ROOT, 'tests', 'fixtures', 'estudios', 'valido', 'perfil.md');
const BRIEFING_PLACEHOLDER = '_A preencher na entrevista._';

function runCli(...args) {
  const ran = spawnSync(process.execPath, [PLUGIN_CLI, ...args], { encoding: 'utf8' });
  if (ran.status !== 0) throw new Error(`estudio.mjs ${args[0]} failed: ${ran.stderr}${ran.stdout}`);
  return JSON.parse(ran.stdout);
}

export const kitFileOf = (work) => path.join(work, 'projetos', PROJECT, 'kit.json');

function approveKit(work) {
  const briefing = path.join(work, 'projetos', PROJECT, 'projeto.md');
  fs.writeFileSync(briefing, fs.readFileSync(briefing, 'utf8').replaceAll(BRIEFING_PLACEHOLDER, 'Respondido.'));
  const kit = JSON.parse(fs.readFileSync(kitFileOf(work), 'utf8'));
  kit.canal = { ...kit.canal, nicho: 'História', subnicho: 'Monumentos do mundo antigo' };
  fs.writeFileSync(kitFileOf(work), JSON.stringify(kit));
  runCli('aprovar-kit', work, PROJECT);
}

export const videoFolderOf = (work) => path.join(work, 'projetos', PROJECT, 'videos', VIDEO);

export function seedEstudio(work, { script, dossier }) {
  fs.writeFileSync(path.join(work, 'estudio.json'), '{"schemaVersion": 1}\n');
  fs.mkdirSync(path.join(work, 'projetos'), { recursive: true });
  fs.copyFileSync(PROFILE, path.join(work, 'perfil.md'));
  runCli('novo-projeto', work, PROJECT, 'narrado');
  approveKit(work);
  runCli('novo-video', work, PROJECT, VIDEO);
  runCli('registrar-video', work, PROJECT, VIDEO, JSON.stringify({ status: 'Roteiro' }));
  fs.writeFileSync(path.join(videoFolderOf(work), 'roteiro.md'), `${script}\n`);
  if (dossier) fs.writeFileSync(path.join(videoFolderOf(work), 'dossie.json'), `${JSON.stringify(dossier)}\n`);
}
