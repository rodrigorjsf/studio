#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const PREPARACAO_STEPS = ['node', 'ffmpeg', 'python', 'ytdlp', 'modelo', 'vosk', 'voz'];
const LINKED_NODE_MODULES = ['node_modules', path.join('plugin', 'estudio', 'template', 'node_modules')];
const PREPARED_MARK = '.preparado';
const PROVISIONED_PYTHON = path.join('runtime', 'python', process.platform === 'win32' ? path.join('Scripts', 'python.exe') : path.join('bin', 'python'));
const USAGE = 'usage: node scripts/test-env.mjs run -- <command> [args...] | prepare | folder';

function gitPath(cwd, ...args) {
  const r = spawnSync('git', ['rev-parse', '--path-format=absolute', ...args], { cwd, encoding: 'utf8' });
  return r.status === 0 ? r.stdout.trim() : null;
}

function checkoutRoot() {
  return gitPath(process.cwd(), '--show-toplevel') ?? process.cwd();
}

function linkMainNodeModules(checkout) {
  const commonDir = gitPath(checkout, '--git-common-dir');
  if (!commonDir || path.basename(commonDir) !== '.git') return;
  const main = path.dirname(commonDir);
  if (fs.realpathSync(main) === fs.realpathSync(checkout)) return;
  for (const relative of LINKED_NODE_MODULES) {
    const target = path.join(main, relative);
    const link = path.join(checkout, relative);
    if (!fs.existsSync(target) || fs.lstatSync(link, { throwIfNoEntry: false })) continue;
    fs.mkdirSync(path.dirname(link), { recursive: true });
    fs.symlinkSync(target, link, 'dir');
  }
}

function sharedFolder() {
  if (process.env.ESTUDIO_TEST_DADOS) return path.resolve(process.env.ESTUDIO_TEST_DADOS);
  const cache = process.env.XDG_CACHE_HOME || path.join(os.homedir(), '.cache');
  return path.join(cache, 'estudio', 'test-dados');
}

const isPrepared = (folder) => fs.existsSync(path.join(folder, PREPARED_MARK));

function prepareCommand(folder) {
  const quoted = `'${folder.replaceAll("'", "'\\''")}'`;
  return `${process.env.ESTUDIO_TEST_DADOS ? `ESTUDIO_TEST_DADOS=${quoted} ` : ''}node scripts/test-env.mjs prepare`;
}

function prepare(checkout, folder) {
  const installer = path.join(checkout, 'plugin', 'estudio', 'scripts', 'instalar.sh');
  fs.mkdirSync(folder, { recursive: true });
  fs.rmSync(path.join(folder, PREPARED_MARK), { force: true });
  for (const step of PREPARACAO_STEPS) {
    console.log(`test-env: instalar.sh ${step} into ${folder}`);
    const r = spawnSync('sh', [installer, step, folder], { cwd: checkout, stdio: 'inherit' });
    if (r.status !== 0) {
      console.error(`test-env: step ${step} failed (exit ${r.status ?? r.signal}); ${folder} stays unprepared`);
      return 1;
    }
  }
  fs.writeFileSync(path.join(folder, PREPARED_MARK), `${new Date().toISOString()}\n`);
  console.log(`test-env: ${folder} is prepared`);
  return 0;
}

export function testEnvironment(checkout, baseEnv = process.env, folder = sharedFolder()) {
  linkMainNodeModules(checkout);
  const env = { ...baseEnv };
  if (isPrepared(folder)) {
    env.ESTUDIO_DADOS = folder;
    env.ESTUDIO_MODELOS = path.join(folder, 'modelos');
    const python = path.join(folder, PROVISIONED_PYTHON);
    if (fs.existsSync(python)) env.ESTUDIO_VOSK_PYTHON = python;
  } else {
    console.error(`test-env: ${folder} is not prepared, so the real-tool tests will skip; prepare it with: ${prepareCommand(folder)}`);
  }
  return env;
}

function run(checkout, folder, command) {
  if (command.length === 0) {
    console.error(USAGE);
    return 2;
  }
  const env = testEnvironment(checkout, process.env, folder);
  const r = spawnSync(command[0], command.slice(1), { stdio: 'inherit', env });
  if (r.error) {
    console.error(`test-env: ${r.error.message}`);
    return 127;
  }
  return r.status ?? 1;
}

function main([subcommand, ...rest]) {
  const checkout = checkoutRoot();
  const folder = sharedFolder();
  if (subcommand === 'prepare') return prepare(checkout, folder);
  if (subcommand === 'folder') {
    console.log(folder);
    return isPrepared(folder) ? 0 : 1;
  }
  if (subcommand === 'run') return run(checkout, folder, rest[0] === '--' ? rest.slice(1) : rest);
  console.error(USAGE);
  return 2;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exit(main(process.argv.slice(2)));
}
