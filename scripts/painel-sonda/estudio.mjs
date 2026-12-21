import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PROJECT, VIDEO } from './materiais.mjs';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const PLUGIN_CLI = path.join(REPO_ROOT, 'plugin', 'estudio', 'scripts', 'estudio.mjs');
const PROFILE = path.join(REPO_ROOT, 'tests', 'fixtures', 'estudios', 'valido', 'perfil.md');
const BRIEFING_PLACEHOLDER = '_A preencher na entrevista._';

function runCli(...args) {
  const ran = spawnSync(process.execPath, [PLUGIN_CLI, ...args], { encoding: 'utf8' });
  if (ran.status !== 0) throw new Error(`estudio.mjs ${args[0]} failed: ${ran.stderr}${ran.stdout}`);
  return JSON.parse(ran.stdout);
}

function approveKit(work) {
  const project = path.join(work, 'projetos', PROJECT);
  const briefing = path.join(project, 'projeto.md');
  fs.writeFileSync(briefing, fs.readFileSync(briefing, 'utf8').replaceAll(BRIEFING_PLACEHOLDER, 'Respondido.'));
  const kitFile = path.join(project, 'kit.json');
  const kit = JSON.parse(fs.readFileSync(kitFile, 'utf8'));
  kit.canal = { ...kit.canal, nicho: 'História', subnicho: 'Monumentos do mundo antigo' };
  fs.writeFileSync(kitFile, JSON.stringify(kit));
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
