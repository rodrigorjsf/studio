import fs from 'node:fs';
import path from 'node:path';

export const NPM_STUB = `
const fs = require('node:fs');
const path = require('node:path');
const manifest = JSON.parse(fs.readFileSync('package.json', 'utf8').replace(/^\\uFEFF/, ''));
const { dependencies, devDependencies } = manifest;
const log = process.env.NPM_STUB_LOG;
const earlierCalls = fs.existsSync(log) ? fs.readFileSync(log, 'utf8').trim().split('\\n').length : 0;
fs.appendFileSync(log, JSON.stringify({
  args: process.argv.slice(2),
  dependencies,
  devDependencies,
  at: Date.now(),
  fetchRetries: process.env.npm_config_fetch_retries,
  fetchTimeout: process.env.npm_config_fetch_timeout,
}) + '\\n');
if (earlierCalls < Number(process.env.NPM_STUB_FAILURES ?? 0)) {
  process.stderr.write('npm error code ETIMEDOUT\\nnpm error errno ETIMEDOUT\\n');
  process.exit(1);
}
for (const [name, version] of Object.entries({ ...devDependencies, ...dependencies })) {
  fs.mkdirSync(path.join('node_modules', name), { recursive: true });
  fs.writeFileSync(path.join('node_modules', name, 'package.json'), JSON.stringify({ name, version }));
}
`;

export const loggedNpmCalls = (log) => (fs.existsSync(log) ? fs.readFileSync(log, 'utf8').trim().split('\n').map((line) => JSON.parse(line)) : []);

export function withNpmStandIn(m) {
  const nodeHome = path.join(m.data, 'runtime', 'node');
  const node = path.join(nodeHome, 'bin', 'node');
  fs.mkdirSync(path.dirname(node), { recursive: true });
  fs.rmSync(node, { force: true });
  fs.symlinkSync(process.execPath, node);
  const npmCli = path.join(nodeHome, 'lib', 'node_modules', 'npm', 'bin', 'npm-cli.js');
  fs.mkdirSync(path.dirname(npmCli), { recursive: true });
  fs.writeFileSync(npmCli, NPM_STUB);
  const npmLog = path.join(m.root, 'npm-calls.jsonl');
  return { ...m, calls: () => loggedNpmCalls(npmLog), env: { ...m.env, NPM_STUB_LOG: npmLog } };
}
