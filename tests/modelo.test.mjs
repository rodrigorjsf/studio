import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { cleanup, keepForCleanup, run } from './support/narrado.mjs';
import { PROJETO, VIDEO, videoComRender } from './support/construcao.mjs';
import { needsFfmpeg, tools } from './support/tools.mjs';

after(cleanup);

test('an Estúdio whose shared template code is older than the plugin\'s cannot render a Narrado Vídeo until the template is brought up to date', needsFfmpeg, () => {
  const { dir } = videoComRender();
  run('mixar-audio', dir, PROJETO, VIDEO, tools.ffmpeg, tools.ffprobe);
  const shared = path.join(dir, 'src', '_shared');
  fs.writeFileSync(path.join(shared, 'narrado.tsx'), '// an older template\n');
  fs.rmSync(path.join(shared, 'movimento.tsx'));
  const theirs = path.join(dir, 'src', 'videos', 'meu-video.tsx');
  fs.mkdirSync(path.dirname(theirs), { recursive: true });
  fs.writeFileSync(theirs, '// her own composition\n');

  const refused = run('partes-do-render', dir, PROJETO, VIDEO, tools.ffmpeg, tools.ffprobe).out;
  assert.equal(refused.planned, false);
  assert.equal(refused.reason, 'modelo-desatualizado');
  assert.deepEqual(refused.arquivos, ['src/_shared/movimento.tsx', 'src/_shared/narrado.tsx']);

  assert.deepEqual(run('atualizar-modelo', dir).out, { updated: true, atualizados: ['src/_shared/movimento.tsx', 'src/_shared/narrado.tsx'] });
  assert.equal(fs.readFileSync(theirs, 'utf8'), '// her own composition\n');
  assert.deepEqual(run('atualizar-modelo', dir).out, { updated: true, atualizados: [] });
  assert.equal(run('partes-do-render', dir, PROJETO, VIDEO, tools.ffmpeg, tools.ffprobe).out.planned, true);
});

test('updating the template outside an Estúdio changes nothing', () => {
  const folder = keepForCleanup(fs.mkdtempSync(path.join(os.tmpdir(), 'não é estúdio ')));
  assert.deepEqual(run('atualizar-modelo', folder).out, { updated: false, reason: 'not-an-estudio' });
  assert.deepEqual(fs.readdirSync(folder), []);
});
