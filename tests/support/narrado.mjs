import assert from 'node:assert/strict';
import { execFile, spawnSync } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pluginText, sectionOf } from './shipped.mjs';

export const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
export const pluginRoot = path.join(repoRoot, 'plugin', 'estudio');
export const cli = path.join(pluginRoot, 'scripts', 'estudio.mjs');

const tempRoots = [];
export const keepForCleanup = (root) => {
  tempRoots.push(root);
  return root;
};
export const cleanup = () => tempRoots.forEach((root) => fs.rmSync(root, { recursive: true, force: true }));

export function runWithEnv(env, ...args) {
  const r = spawnSync(process.execPath, [cli, ...args], { encoding: 'utf8', env: { ...process.env, ...env } });
  assert.equal(r.stderr, '', `stderr: ${r.stderr}`);
  return { code: r.status, out: JSON.parse(r.stdout) };
}

export const run = (...args) => runWithEnv({}, ...args);

const execFileAsync = promisify(execFile);
// The same command while others run, for what two of them do to one file at the same moment.
export const runAside = async (args) => JSON.parse((await execFileAsync(process.execPath, [cli, ...args], { encoding: 'utf8' })).stdout);

export function estudio() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'estúdio narrado '));
  tempRoots.push(root);
  const dir = path.join(root, 'Meu Estúdio');
  fs.mkdirSync(dir);
  fs.writeFileSync(path.join(dir, 'estudio.json'), '{"schemaVersion": 1}\n');
  fs.mkdirSync(path.join(dir, 'projetos'));
  fs.copyFileSync(path.join(repoRoot, 'tests', 'fixtures', 'estudios', 'valido', 'perfil.md'), path.join(dir, 'perfil.md'));
  return dir;
}

export const projetoDir = (dir, nome) => path.join(dir, 'projetos', nome);
export const kitFile = (dir, nome, video) => (video
  ? path.join(projetoDir(dir, nome), 'videos', video, 'kit.json')
  : path.join(projetoDir(dir, nome), 'kit.json'));
export const readKit = (dir, nome, video) => JSON.parse(fs.readFileSync(kitFile(dir, nome, video), 'utf8'));
export const writeKit = (dir, nome, kit) => fs.writeFileSync(kitFile(dir, nome), JSON.stringify(kit));
export const briefingOf = (dir, nome) => fs.readFileSync(path.join(projetoDir(dir, nome), 'projeto.md'), 'utf8');

export function answerBriefing(dir, nome) {
  const file = path.join(projetoDir(dir, nome), 'projeto.md');
  fs.writeFileSync(file, briefingOf(dir, nome).replaceAll('_A preencher na entrevista._', 'Respondido.'));
}

export function answerChannel(dir, nome, canal = {}) {
  const kit = readKit(dir, nome);
  kit.canal = { ...kit.canal, nicho: 'História', subnicho: 'Tragédias do século XX', ...canal };
  writeKit(dir, nome, kit);
}

export function canalNarrado(nome = 'Minutos Finais', dir = estudio()) {
  assert.equal(run('novo-projeto', dir, nome, 'narrado').out.created, true);
  answerBriefing(dir, nome);
  answerChannel(dir, nome);
  return dir;
}

export function canalAprovado(nome = 'Minutos Finais', dir = estudio()) {
  canalNarrado(nome, dir);
  assert.equal(run('aprovar-kit', dir, nome).out.approved, true);
  return dir;
}

export function gravadoAprovado(dir, nome = 'Minha Empresa') {
  assert.equal(run('novo-projeto', dir, nome).out.created, true);
  answerBriefing(dir, nome);
  assert.equal(run('aprovar-kit', dir, nome).out.approved, true);
}

export function gravadoWithVideo(dir, recording, { projeto = 'Minha Empresa', video = 'Dica rápida' } = {}) {
  gravadoAprovado(dir, projeto);
  const created = run('novo-video', dir, projeto, video, recording).out;
  assert.equal(created.created, true, JSON.stringify(created));
  return { created, folder: path.join(projetoDir(dir, projeto), 'videos', video) };
}

export function addVideo(dir, projeto, video, status) {
  const folder = path.join(projetoDir(dir, projeto), 'videos', video);
  fs.mkdirSync(folder, { recursive: true });
  fs.writeFileSync(path.join(folder, 'video.md'), `---\nstatus: ${status}\nrodada: 0\nnivel: 1\n---\n# ${video}\n`);
}

export const PIPER_KIT_VOICE = { provedor: 'piper', voz: 'pt_BR-cadu-medium', estilo: '' };
export const PIPER_VOICE_REPORTED = { provedor: 'piper', voz: 'pt_BR-cadu-medium' };
export const KOKORO_KIT_VOICE = { provedor: 'kokoro', voz: 'pm_alex', estilo: '' };

export const errorMessages = (dir) => run('estado', dir).out.errors.map((e) => e.message);

export const grillingStep = (heading) => sectionOf(pluginText('skills', 'novo-projeto', 'SKILL.md'), heading);
