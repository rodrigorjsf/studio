import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { commitOf, machineProfile } from './machine.mjs';

const FILE_LINE = /^(ok {2}|FAIL) +(\S+) +(.*?) +\((\d+(?:\.\d+)?) s\)$/;
const TOTAL_LINE = /^total: (\d+) files, (.*?) +\((\d+(?:\.\d+)?) s\)$/;
const COUNTS = ['tests', 'pass', 'fail', 'skipped'];
const GATE_COMMAND = 'node scripts/test-each.mjs';

function countsOf(text) {
  const counts = Object.fromEntries([...text.matchAll(/(tests|pass|fail|skipped) (\d+)/g)].map(([, name, value]) => [name, Number(value)]));
  return COUNTS.every((name) => name in counts) ? Object.fromEntries(COUNTS.map((name) => [name, counts[name]])) : null;
}

export function parseGateOutput(output) {
  const files = [];
  let total = null;
  for (const line of output.split('\n')) {
    const file = FILE_LINE.exec(line);
    if (file) {
      const counts = countsOf(file[3]);
      files.push({
        file: file[2], status: file[1].trim() === 'ok' ? 'ok' : 'fail', seconds: Number(file[4]), ...(counts ?? { tests: null, pass: null, fail: null, skipped: null }),
      });
    }
    const summary = TOTAL_LINE.exec(line);
    if (summary) total = { files: Number(summary[1]), ...countsOf(summary[2]), seconds: Number(summary[3]) };
  }
  return { files, total };
}

function runTestEach(repoRoot, files, log) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [path.join(repoRoot, 'scripts', 'test-each.mjs'), ...files], { cwd: repoRoot, stdio: ['ignore', 'pipe', 'inherit'] });
    let output = '';
    child.stdout.on('data', (chunk) => {
      output += chunk;
      log(String(chunk).replace(/\n$/, ''));
    });
    child.once('close', (code) => resolve({ output, exitCode: code ?? 1 }));
  });
}

export async function recordGate({ repoRoot, files = [], from = null }, log = () => {}) {
  const ran = from ? { output: fs.readFileSync(from, 'utf8'), exitCode: 0 } : await runTestEach(repoRoot, files, log);
  const { files: perFile, total } = parseGateOutput(ran.output);
  if (perFile.length === 0 || total === null) throw new Error('no per-file timing lines and no total line in the output of the gate');
  const green = perFile.every(({ status }) => status === 'ok') && ran.exitCode === 0;
  return {
    result: {
      schemaVersion: 1,
      measuredAt: new Date().toISOString(),
      command: files.length > 0 ? `${GATE_COMMAND} ${files.join(' ')}` : GATE_COMMAND,
      commit: commitOf(repoRoot),
      machine: machineProfile(),
      green,
      total,
      files: perFile,
    },
    exitCode: green ? 0 : 1,
  };
}
