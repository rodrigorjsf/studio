#!/usr/bin/env node
// Prepares a fresh cloud container of Claude Code for work on this repo: the packages, the browser
// Remotion draws with and the pre-push check. Each step looks before it acts, so a second run takes
// a moment. Outside a cloud container (`CLAUDE_CODE_REMOTE=true`) it changes nothing.
// Usage: node scripts/cloud-setup.mjs
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const BROWSERS = process.env.PLAYWRIGHT_BROWSERS_PATH || '/opt/pw-browsers';
const SHELL_FOLDER = /^chromium_headless_shell-(\d+)$/;

function packages() {
  // `npm ci` through the link would empty the main checkout's packages.
  if (fs.lstatSync(path.join(root, 'node_modules'), { throwIfNoEntry: false })?.isSymbolicLink()) return "the main checkout's, through a link";
  const changed = (file) => fs.statSync(path.join(root, file), { throwIfNoEntry: false })?.mtimeMs ?? 0;
  const installed = changed(path.join('node_modules', '.package-lock.json'));
  if (installed && installed >= changed('package-lock.json')) return 'already installed';
  const r = spawnSync('npm', ['ci', '--no-audit', '--no-fund'], { cwd: root, encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`npm ci failed: ${(r.stderr || String(r.error ?? '')).trim().slice(-400)}`);
  return 'installed';
}

function shippedShell() {
  const newest = fs.readdirSync(BROWSERS)
    .map((name) => SHELL_FOLDER.exec(name))
    .filter(Boolean)
    .sort((a, b) => Number(b[1]) - Number(a[1]))[0];
  if (!newest) throw new Error(`no headless shell in ${BROWSERS}`);
  const folder = path.join(BROWSERS, newest[0], 'chrome-headless-shell-linux64');
  if (!fs.existsSync(path.join(folder, 'chrome-headless-shell'))) throw new Error(`no chrome-headless-shell in ${folder}`);
  return folder;
}

// Remotion's own module says where it looks for its browser, from the folder the program runs in; its
// download host is blocked here.
function browser() {
  const fetcher = createRequire(path.join(root, 'package.json'))(
    path.join(root, 'node_modules', '@remotion', 'renderer', 'dist', 'browser', 'BrowserFetcher.js'),
  );
  const wanted = { chromeMode: 'headless-shell', version: null };
  const { local, executablePath } = fetcher.getRevisionInfo(wanted);
  if (local) return 'already linked';
  const shell = shippedShell();
  const shellFolder = path.dirname(executablePath);
  const versionFolder = path.dirname(path.dirname(shellFolder));
  fs.rmSync(shellFolder, { recursive: true, force: true });
  fs.mkdirSync(path.dirname(shellFolder), { recursive: true });
  fs.symlinkSync(shell, shellFolder, 'dir');
  fs.writeFileSync(path.join(versionFolder, 'VERSION'), fetcher.getExpectedVersion({ ...wanted, platform: fetcher.getPlatform() }));
  if (!fetcher.getRevisionInfo(wanted).local) throw new Error(`Remotion still finds no browser at ${executablePath}`);
  return `linked to ${shell}`;
}

function prePush() {
  execFileSync('git', ['config', 'core.hooksPath', '.githooks'], { cwd: root });
  return 'the quick check runs before every push';
}

const STEPS = [['packages', packages], ['browser', browser], ['pre-push', prePush]];

process.chdir(root);
if (process.env.CLAUDE_CODE_REMOTE !== 'true') {
  console.log('cloud-setup: not a cloud container, nothing to do');
} else {
  for (const [name, step] of STEPS) {
    try {
      console.log(`cloud-setup: ${name}: ${step()}`);
    } catch (error) {
      console.log(`cloud-setup: ${name}: FAILED, ${error.message}`);
      process.exitCode = 1;
    }
  }
}
