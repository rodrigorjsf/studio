import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import fs from 'node:fs';
import path from 'node:path';
import { newTemporaryFolder } from './support/temporary-folder.mjs';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const runner = path.join(repoRoot, 'scripts', 'test-each.mjs');
const standInModule = pathToFileURL(path.join(repoRoot, 'tests', 'support', 'test-each-stand-in.mjs')).href;

const cleanEnv = Object.fromEntries(Object.entries(process.env).filter(([key]) => key !== 'NODE_TEST_CONTEXT' && !key.startsWith('ESTUDIO_')));

const ONE_WORKER = { ESTUDIO_PHYSICAL_CORES: '2', ESTUDIO_FREE_RAM_MB: '6000' };
const FLOOR = { ESTUDIO_PHYSICAL_CORES: '4', ESTUDIO_FREE_RAM_MB: '6000' };
const TARGET = { ESTUDIO_PHYSICAL_CORES: '8', ESTUDIO_FREE_RAM_MB: '16000' };

function sandbox() {
  const folder = newTemporaryFolder('estudio-test-each-');
  const timings = path.join(folder, 'timings.json');
  const dados = path.join(folder, 'dados');

  function standIn(name, { classes = [], ...options } = {}) {
    const file = path.join(folder, `${name}.test.mjs`);
    fs.writeFileSync(file, [
      `import { standInTest } from ${JSON.stringify(standInModule)};`,
      classes.length > 0 ? `export const resourceClasses = [${classes.map((className) => `'${className}'`).join(', ')}];` : '',
      `standInTest(${JSON.stringify({ folder, name, ...options })});`,
      '',
    ].join('\n'));
    return file;
  }

  function plainFile(name, body) {
    const file = path.join(folder, name);
    fs.writeFileSync(file, `import { test } from 'node:test';\nimport assert from 'node:assert/strict';\n${body}\n`);
    return file;
  }

  function run(args, { machine = FLOOR, env = {}, onOutput = () => {} } = {}) {
    return new Promise((resolve) => {
      const child = spawn(process.execPath, [runner, ...args], {
        cwd: repoRoot,
        env: { ...cleanEnv, ESTUDIO_TEST_DADOS: dados, ESTUDIO_TEST_TIMINGS: timings, ...machine, ...env },
      });
      let out = '';
      let err = '';
      child.stdout.setEncoding('utf8').on('data', (chunk) => {
        out += chunk;
        onOutput(out);
      });
      child.stderr.setEncoding('utf8').on('data', (chunk) => {
        err += chunk;
      });
      child.once('close', (code) => resolve({ code, out, err, pid: child.pid }));
    });
  }

  const ran = () => (fs.existsSync(path.join(folder, 'ran.log')) ? fs.readFileSync(path.join(folder, 'ran.log'), 'utf8') : '')
    .split('\n').filter(Boolean).map((line) => JSON.parse(line));
  const forgetRuns = () => fs.rmSync(path.join(folder, 'ran.log'), { force: true });

  return { folder, timings, dados, standIn, plainFile, run, ran, forgetRuns };
}

test('light files run side by side, each in one process that is a direct child of the runner', async () => {
  const { standIn, run, ran } = sandbox();
  const files = [
    standIn('a', { waitsFor: ['started-b'] }),
    standIn('b', { waitsFor: ['started-a'] }),
    standIn('c', { waitsFor: ['started-a'] }),
  ];

  const { code, out, pid } = await run(files);

  assert.equal(code, 0, out);
  const processes = ran();
  assert.equal(processes.length, 3);
  assert.equal(new Set(processes.map((seen) => seen.pid)).size, 3);
  assert.deepEqual(processes.map((seen) => seen.ppid), [pid, pid, pid]);
});

test('a file\'s line is printed when that file finishes, while another file still runs', async () => {
  const { folder, standIn, run } = sandbox();
  const files = [standIn('slow', { waitsFor: ['released'] }), standIn('fast')];

  const { code, out } = await run(files, {
    onOutput: (printed) => {
      if (/^ok\s+\S*fast\.test\.mjs/m.test(printed)) fs.writeFileSync(path.join(folder, 'released'), '');
    },
  });

  assert.equal(code, 0, out);
  assert.ok(out.indexOf('fast.test.mjs') < out.indexOf('slow.test.mjs'), out);
});

test('a render file runs beside light files and files of other classes, and never beside another render file on a floor computer', async () => {
  const { standIn, run } = sandbox();
  const oneRenderAtATime = [{ among: ['r1', 'r2'], atMost: 1 }];
  const files = [
    standIn('r1', { classes: ['render'], waitsFor: ['started-light', 'started-voice'], holdsMs: 300, limits: oneRenderAtATime }),
    standIn('r2', { classes: ['render'], holdsMs: 300, limits: oneRenderAtATime }),
    standIn('light', { waitsFor: ['started-r1'] }),
    standIn('voice', { classes: ['voz'], waitsFor: ['started-r1'] }),
  ];

  const { code, out } = await run(files, { machine: FLOOR });

  assert.equal(code, 0, out);
});

test('on a target computer a second render file runs beside the first, and a third waits for one of them', async () => {
  const { standIn, run } = sandbox();
  const twoRendersAtATime = [{ among: ['r1', 'r2', 'r3'], atMost: 2 }];
  const files = [
    standIn('r1', { classes: ['render'], waitsFor: ['started-r2'], holdsMs: 300, limits: twoRendersAtATime }),
    standIn('r2', { classes: ['render'], waitsFor: ['started-r1'], holdsMs: 300, limits: twoRendersAtATime }),
    standIn('r3', { classes: ['render'], holdsMs: 300, limits: twoRendersAtATime }),
  ];

  const { code, out } = await run(files, { machine: TARGET });

  assert.equal(code, 0, out);
});

test('free memory sizes the render limit: a target computer with little memory free renders one file at a time', async () => {
  const { standIn, run } = sandbox();
  const oneRenderAtATime = [{ among: ['r1', 'r2'], atMost: 1 }];
  const files = [
    standIn('r1', { classes: ['render'], holdsMs: 300, limits: oneRenderAtATime }),
    standIn('r2', { classes: ['render'], holdsMs: 300, limits: oneRenderAtATime }),
  ];

  const { code, out } = await run(files, { machine: { ...TARGET, ESTUDIO_FREE_RAM_MB: '4000' } });

  assert.equal(code, 0, out);
});

test('a file that lists several classes holds all of them for its whole run, and files of different classes run together', async () => {
  const { standIn, run } = sandbox();
  const files = [
    standIn('both', {
      classes: ['fala-gpu', 'fala-cpu'],
      holdsMs: 300,
      limits: [{ among: ['both', 'gpu'], atMost: 1 }, { among: ['both', 'cpu'], atMost: 1 }],
    }),
    standIn('gpu', { classes: ['fala-gpu'], waitsFor: ['started-cpu'], limits: [{ among: ['both', 'gpu'], atMost: 1 }] }),
    standIn('cpu', { classes: ['fala-cpu'], waitsFor: ['started-gpu'], limits: [{ among: ['both', 'cpu'], atMost: 1 }] }),
  ];

  const { code, out } = await run(files, { machine: TARGET });

  assert.equal(code, 0, out);
});

test('files start longest first from the times kept by an earlier run, and a file with no kept time starts first', async () => {
  const { standIn, run, ran, timings } = sandbox();
  const shortest = standIn('a-short');
  const longest = standIn('b-long');
  const middle = standIn('c-middle');
  const unknown = standIn('d-unknown');
  fs.writeFileSync(timings, JSON.stringify({ [shortest]: 1, [longest]: 9, [middle]: 5 }));

  const { code, out } = await run([shortest, longest, middle, unknown], { machine: ONE_WORKER });

  assert.equal(code, 0, out);
  assert.deepEqual(ran().map((seen) => seen.name), ['d-unknown', 'b-long', 'c-middle', 'a-short']);
});

test('a run keeps the time of each file that passed, and the next run starts the slowest of them first', async () => {
  const { standIn, run, ran, forgetRuns, timings } = sandbox();
  const files = [standIn('x-quick', { holdsMs: 100 }), standIn('y-slow', { holdsMs: 700 }), standIn('z-middle', { holdsMs: 400 })];

  assert.equal((await run(files, { machine: ONE_WORKER })).code, 0);
  assert.deepEqual(ran().map((seen) => seen.name), ['x-quick', 'y-slow', 'z-middle']);
  forgetRuns();
  assert.equal((await run(files, { machine: ONE_WORKER })).code, 0);

  assert.deepEqual(ran().map((seen) => seen.name), ['y-slow', 'z-middle', 'x-quick']);
  assert.deepEqual(Object.keys(JSON.parse(fs.readFileSync(timings, 'utf8'))).sort(), [...files].sort());
});

test('a kept-times file that is not JSON is ignored and written again', async () => {
  const { standIn, run, timings } = sandbox();
  const file = standIn('only');
  fs.writeFileSync(timings, 'not json');

  const { code, out } = await run([file], { machine: ONE_WORKER });

  assert.equal(code, 0, out);
  assert.deepEqual(Object.keys(JSON.parse(fs.readFileSync(timings, 'utf8'))), [file]);
});

test('a file that failed does not keep its time', async () => {
  const { plainFile, run, timings } = sandbox();
  const failing = plainFile('failing.test.mjs', 'test(\'fails\', () => { assert.equal(1, 2); });');

  const { code } = await run([failing], { machine: ONE_WORKER });

  assert.equal(code, 1);
  assert.equal(fs.existsSync(timings) ? Object.keys(JSON.parse(fs.readFileSync(timings, 'utf8'))).length : 0, 0);
});

function verdictLines(out) {
  return out.split('\n').flatMap((line) => {
    const file = /^(ok {2}|FAIL) +\S*[/\\](\S+) +(tests .*?) +\(\d+\.\d s\)$/.exec(line);
    if (file) return [`${file[1].trim()} ${file[2]} ${file[3]}`];
    const total = /^(total: .*?) +\(\d+\.\d s\)$/.exec(line);
    return total ? [total[1]] : [];
  }).sort();
}

test('the verdict of a parallel run equals the verdict of a serial run', async () => {
  const { plainFile, run } = sandbox();
  const files = [
    plainFile('passes.test.mjs', 'test(\'one\', () => {});\ntest(\'two\', () => {});'),
    plainFile('skips.test.mjs', 'test(\'passes\', () => {});\ntest(\'skips\', { skip: \'not here\' }, () => {});\ntest(\'todo\', { todo: true }, () => {});'),
    plainFile('fails.test.mjs', 'test(\'passes\', () => {});\ntest(\'fails\', () => { assert.equal(1, 2); });'),
    plainFile('nested.test.mjs', 'test(\'parent\', async (t) => { await t.test(\'inside\', () => {}); await t.test(\'skipped\', { skip: true }, () => {}); });'),
  ];
  const verdict = [
    'FAIL fails.test.mjs tests 2 pass 1 fail 1 skipped 0',
    'ok nested.test.mjs tests 3 pass 2 fail 0 skipped 1',
    'ok passes.test.mjs tests 2 pass 2 fail 0 skipped 0',
    'ok skips.test.mjs tests 3 pass 1 fail 0 skipped 1 todo 1',
    'total: 4 files, tests 10 pass 6 fail 1 skipped 2 todo 1',
  ];

  const parallel = await run(files, { machine: TARGET });
  const serial = await run(['--serial', ...files], { machine: TARGET });

  assert.equal(parallel.code, 1);
  assert.equal(serial.code, 1);
  assert.deepEqual(verdictLines(parallel.out), verdict);
  assert.deepEqual(verdictLines(serial.out), verdict);
});

test('a serial run starts one file at a time even on a computer with room for many', async () => {
  const { standIn, run } = sandbox();
  const oneAtATime = [{ among: ['a', 'b', 'c'], atMost: 1 }];
  const files = ['a', 'b', 'c'].map((name) => standIn(name, { holdsMs: 200, limits: oneAtATime }));

  const { code, out } = await run(['--serial', ...files], { machine: TARGET });

  assert.equal(code, 0, out);
});

test('the test environment is resolved once and handed to every file', async () => {
  const { dados, standIn, run, ran } = sandbox();
  fs.mkdirSync(dados);
  fs.writeFileSync(path.join(dados, '.preparado'), 'test\n');

  const { code, out, err } = await run(['a', 'b', 'c'].map((name) => standIn(name)));

  assert.equal(code, 0, out);
  assert.deepEqual(ran().map((seen) => seen.dados), [dados, dados, dados]);
  assert.equal(err, '');
});

test('an unprepared test environment is announced once for the whole run, not once per file', async () => {
  const { standIn, run, ran } = sandbox();

  const { code, out, err } = await run(['a', 'b', 'c'].map((name) => standIn(name)));

  assert.equal(code, 0, out);
  assert.deepEqual(ran().map((seen) => seen.dados), [null, null, null]);
  assert.equal(err.match(/real-tool tests will skip/g)?.length, 1, err);
});

test('each file\'s line is followed by one line per reason its tests skipped, with how many skipped for it', async () => {
  const { plainFile, run } = sandbox();
  const files = [
    plainFile('skipper.test.mjs', [
      "test('needs ffmpeg', { skip: 'no provisioned ffmpeg' }, () => {});",
      "test('needs ffmpeg too', { skip: 'no provisioned ffmpeg' }, () => {});",
      "test('needs python', { skip: 'no python: set ESTUDIO_DADOS' }, () => {});",
      "test('skips unexplained', { skip: true }, () => {});",
      "test('parent', async (t) => { await t.test('inside', { skip: 'no provisioned ffmpeg' }, () => {}); });",
      "test('passes', () => {});",
    ].join('\n')),
    plainFile('whole.test.mjs', 'test(\'passes\', () => {});'),
  ];

  const { code, out } = await run(files, { machine: ONE_WORKER });

  assert.equal(code, 0, out);
  const lines = out.split('\n');
  const skipperAt = lines.findIndex((line) => /^ok\s+\S*skipper\.test\.mjs\s+tests 7 pass 2 fail 0 skipped 5\b/.test(line));
  assert.notEqual(skipperAt, -1, out);
  assert.deepEqual(lines.slice(skipperAt + 1, skipperAt + 4).map((line) => line.trim()), [
    'skipped 3: no provisioned ffmpeg',
    'skipped 1: no python: set ESTUDIO_DADOS',
    'skipped 1: no reason given',
  ]);
  assert.match(lines[skipperAt + 4], /^ok\s+\S*whole\.test\.mjs\s+tests 1 pass 1 fail 0 skipped 0\b/, 'a file that skips nothing prints no skip line');
});

test('a failing file shows its output, is named, and makes the run exit non-zero while the other files still run', async () => {
  const { plainFile, run } = sandbox();
  const files = [
    plainFile('bad.test.mjs', 'test(\'fails\', () => { assert.equal(1, 2, \'the failing assertion\'); });'),
    plainFile('good.test.mjs', 'test(\'passes\', () => {});'),
  ];

  const { code, out } = await run(files);

  assert.equal(code, 1, out);
  assert.match(out, /the failing assertion/);
  assert.match(out, /^FAIL\s+\S*bad\.test\.mjs\s+tests 1 pass 0 fail 1 skipped 0\b/m);
  assert.match(out, /^ok\s+\S*good\.test\.mjs\s+tests 1 pass 1 fail 0 skipped 0\b/m);
  assert.match(out, /^total: 2 files, tests 2 pass 1 fail 1 skipped 0\b/m);
  assert.match(out, /^failed: \S*bad\.test\.mjs$/m);
});

test('a file whose test process dies before it reports fails the run and says no summary came', async () => {
  const { plainFile, run } = sandbox();
  const files = [
    plainFile('killed.test.mjs', 'test(\'is killed\', () => { process.kill(process.pid, \'SIGKILL\'); });'),
    plainFile('after.test.mjs', 'test(\'passes\', () => {});'),
  ];

  const { code, out } = await run(files);

  assert.equal(code, 1, out);
  assert.match(out, /^FAIL\s+\S*killed\.test\.mjs\s+no test summary \(exit \w+\)/m);
  assert.match(out, /^ok\s+\S*after\.test\.mjs\s+tests 1 pass 1\b/m);
  assert.match(out, /^failed: \S*killed\.test\.mjs$/m);
});

test('an option it does not know is refused before any file runs', async () => {
  const { plainFile, run } = sandbox();
  const file = plainFile('a.test.mjs', 'test(\'passes\', () => {});');

  const { code, out, err } = await run(['--parallel', file]);

  assert.equal(code, 2);
  assert.equal(out, '');
  assert.match(err, /usage: node scripts\/test-each\.mjs \[--serial\] \[test files\.\.\.\]/);
});
