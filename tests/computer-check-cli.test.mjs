import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { canalNarrado, cleanup, run, runWithEnv } from './support/narrado.mjs';
import { PROJETO, VIDEO, videoPlanejando } from './support/construcao.mjs';
import { stub } from './support/stand-in-programs.mjs';
import { preparedComputer } from './support/computer.mjs';

after(cleanup);

const LINK = 'https://referencias.example/a';
const NO_PROGRAM = '';

function narradoChannelWithDownloader(downloader) {
  const machine = preparedComputer();
  machine.check();
  assert.equal(fs.existsSync(machine.cache), true);
  stub(machine.programs.ytdlp, downloader);
  return { machine, dir: canalNarrado() };
}

const dissecar = (dir, ytdlp, sessions) => runWithEnv({ TMPDIR: sessions }, 'dissecar', dir, 'Minutos Finais', JSON.stringify({ link: LINK }), NO_PROGRAM, NO_PROGRAM, NO_PROGRAM, ytdlp, NO_PROGRAM).out;

const sessionsFolder = () => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'estúdio sessões '));
  after(() => fs.rmSync(folder, { recursive: true, force: true }));
  return folder;
};

test('a downloader that cannot start clears the computer check cache', () => {
  const { machine, dir } = narradoChannelWithDownloader('exit 0');
  fs.writeFileSync(machine.programs.ytdlp, '#!/nonexistent/interpreter\n', { mode: 0o755 });

  const answer = dissecar(dir, machine.programs.ytdlp, sessionsFolder());

  assert.equal(answer.reason, 'download-failed');
  assert.equal(fs.existsSync(machine.cache), false);
});

test('a downloader that the system cannot load clears the cache, and one that only refuses a link does not', () => {
  const { machine, dir } = narradoChannelWithDownloader('echo "ERROR: Unsupported URL" >&2; exit 1');
  const sessions = sessionsFolder();

  assert.equal(dissecar(dir, machine.programs.ytdlp, sessions).reason, 'download-failed');
  assert.equal(fs.existsSync(machine.cache), true, 'an error of the tool itself is not a broken tool');

  stub(machine.programs.ytdlp, 'echo "error while loading shared libraries" >&2; exit 127');
  assert.equal(dissecar(dir, machine.programs.ytdlp, sessions).reason, 'download-failed');
  assert.equal(fs.existsSync(machine.cache), false);
});

test('a Narrado command that finds ffmpeg broken refuses with no-ffmpeg and clears the cache', () => {
  const machine = preparedComputer();
  machine.check();
  stub(machine.programs.ffmpeg, 'exit 1');
  const { dir } = videoPlanejando({ duracao: 6 });

  const answer = run('miniatura', dir, PROJETO, VIDEO, JSON.stringify({ numero: 1, origem: 'gerada', arquivo: 'gerados/miniatura-1.jpg' }), machine.programs.ffmpeg, machine.programs.ffprobe).out;

  assert.equal(answer.reason, 'no-ffmpeg');
  assert.equal(fs.existsSync(machine.cache), false);
});

test('dissecar refuses plainly, before anything is downloaded, when yt-dlp is not installed', () => {
  const machine = preparedComputer();
  fs.rmSync(machine.programs.ytdlp);
  const dir = canalNarrado();
  const sessions = sessionsFolder();

  for (const ytdlp of [machine.programs.ytdlp, 'null', NO_PROGRAM]) {
    const answer = dissecar(dir, ytdlp, sessions);
    assert.equal(answer.measured, false);
    assert.equal(answer.reason, 'ytdlp-missing');
    assert.match(answer.message, /yt-dlp/);
    assert.match(answer.message, /ytdlp/);
  }
  assert.deepEqual(fs.readdirSync(sessions), []);
});
