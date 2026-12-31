import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { tempoOf } from '../plugin/estudio/scripts/lib/medir-musica.mjs';
import { sameTempo } from '../plugin/estudio/scripts/lib/registros-de-trilha.mjs';
import { cleanup, projetoDir, run } from './support/narrado.mjs';
import { PROJETO, ficcaoAprovada, ok } from './support/ficcao.mjs';
import { TRILHA, gravar, ler, noProjeto } from './support/producao.mjs';
import { ffmpeg, needsFfmpeg, tools } from './support/tools.mjs';

after(cleanup);

const RATE = 11025;

// A bass note on every beat, a short bright tick between beats, over a soft held chord.
function piece(bpm, seconds = 24) {
  const samples = new Float32Array(RATE * seconds);
  const beat = (60 / bpm) * RATE;
  for (let index = 0; index < samples.length; index += 1) {
    const at = index / RATE;
    const sinceBeat = (index % beat) / RATE;
    const sinceTick = ((index + beat / 2) % beat) / RATE;
    samples[index] = 0.05 * Math.sin(2 * Math.PI * 220 * at) + 0.05 * Math.sin(2 * Math.PI * 277 * at)
      + 0.6 * Math.exp(-12 * sinceBeat) * Math.sin(2 * Math.PI * 70 * sinceBeat)
      + 0.15 * Math.exp(-60 * sinceTick) * Math.sin(2 * Math.PI * 3000 * sinceTick);
  }
  return samples;
}

test('the pulse of a piece is found, counted as one, two or half', () => {
  for (const bpm of [68, 84, 92, 120, 128, 174]) {
    const found = tempoOf(piece(bpm));
    assert.ok(sameTempo(found, bpm), `${bpm} was read as ${found}`);
  }
});

test('a held chord has no pulse to report, and silence has none either', () => {
  const chord = Float32Array.from({ length: RATE * 20 }, (_, index) => 0.2 * Math.sin((2 * Math.PI * 220 * index) / RATE) * Math.min(1, index / (RATE * 8)));
  assert.equal(tempoOf(chord), null);
  assert.equal(tempoOf(new Float32Array(RATE * 5)), null);
});

test('a finished piece is measured into its version, and what came different from the request is pointed out', needsFfmpeg, () => {
  const dir = ficcaoAprovada();
  ok(gravar(dir, 'trilha', TRILHA), 'saved');
  noProjeto(dir, 'trilha/vazio.txt');
  const file = path.join(projetoDir(dir, PROJETO), 'trilha', 'farol-calmo.wav');
  ffmpeg('-f', 'lavfi', '-i', "aevalsrc='0.6*exp(-12*mod(t,0.5))*sin(2*PI*70*mod(t,0.5))':d=20:s=44100,volume='if(between(t,8,11),0,1)':eval=frame", file);
  const medir = (item, arquivo) => run('medir-musica', dir, PROJETO, item, arquivo, tools.ffmpeg, tools.ffprobe).out;
  assert.equal(medir('farol/nada', 'trilha/farol-calmo.wav').reason, 'unknown-item');
  assert.equal(medir('farol/calmo', 'trilha/nada.wav').reason, 'no-file');
  assert.equal(medir('farol/calmo', '../fora.wav').reason, 'invalid-input');
  assert.equal(medir('farol/calmo', 'trilha/vazio.txt').reason, 'unreadable-file');
  const { medidas, avisos } = ok(run('medir-musica', dir, PROJETO, 'farol/calmo', 'trilha/farol-calmo.wav', tools.ffmpeg, tools.ffprobe), 'measured');
  assert.equal(medidas.duracaoSeg, 20);
  assert.ok(sameTempo(medidas.bpm, 120), `${medidas.bpm}`);
  assert.ok(medidas.loudnessLufs < 0 && medidas.picoDbtp < 0, JSON.stringify(medidas));
  assert.equal(medidas.silencios.length, 1);
  assert.deepEqual(avisos.map(({ code }) => code), ['other-length', 'other-tempo']);
  const { conteudo, avisos: noRegistro } = ler(dir, 'trilha');
  assert.equal(conteudo.temas.farol.versoes.calmo.arquivo, 'trilha/farol-calmo.wav');
  assert.deepEqual(noRegistro, [{ code: 'measured-tempo-differs', item: 'farol/calmo' }]);
});
