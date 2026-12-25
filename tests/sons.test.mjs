import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SOUND_NAMES, SOUND_SAMPLE_RATE, soundOf, soundTrack } from '../plugin/estudio/scripts/lib/sons-sintese.mjs';
import { soundLevelOf, soundsAsked, withPeaks } from '../plugin/estudio/scripts/lib/sons.mjs';
import { wordsOf } from './support/construcao.mjs';

const CENAS = [{ inicio: 0, fim: 5 }, { inicio: 5, fim: 11 }, { inicio: 11, fim: 20 }];
const PALAVRAS = wordsOf(40);
const wordAt = (indice) => ({ indice, palavra: PALAVRAS[indice].w });
const asked = (cenas, nivel = 'sutis') => soundsAsked({
  framing: { cenas }, cenas: CENAS, palavras: PALAVRAS, nivel,
});

const loudest = (samples, from = 0, to = samples.length) => {
  let at = from;
  for (let index = from; index < to; index += 1) if (Math.abs(samples[index]) > Math.abs(samples[at])) at = index;
  return { second: at / SOUND_SAMPLE_RATE, level: Math.abs(samples[at]) };
};

test('every sound is made at full scale, is always the same and ends without a click', () => {
  for (const name of SOUND_NAMES) {
    const { momento, amostras } = soundOf(name);
    assert.ok(amostras.every(Number.isFinite), `${name} holds a broken sample`);
    assert.ok(Math.abs(loudest(amostras).level - 1) < 0.001, `${name} peaks at ${loudest(amostras).level}`);
    assert.ok(momento >= 0 && momento <= amostras.length / SOUND_SAMPLE_RATE, name);
    assert.ok(Math.abs(amostras.at(-1)) < 0.001, `${name} is cut at ${amostras.at(-1)}`);
    assert.deepEqual(soundOf(name).amostras, amostras);
  }
});

test('a sound heard again is another take of it', () => {
  assert.notDeepEqual(soundOf('passagem', 1).amostras, soundOf('passagem', 0).amostras);
});

test('a passagem peaks on its second and a subida ends there', () => {
  const swept = soundTrack([{ som: 'passagem', segundo: 2, picoDb: -6 }], 5);
  assert.ok(Math.abs(loudest(swept).second - 2) < 0.05, `peaks at ${loudest(swept).second} s`);
  const rising = soundTrack([{ som: 'subida', segundo: 4, picoDb: -6 }], 6);
  assert.ok(Math.abs(loudest(rising).second - 4) < 0.1, `peaks at ${loudest(rising).second} s`);
  assert.equal(loudest(rising, 4.01 * SOUND_SAMPLE_RATE).level, 0);
});

test('the track lasts as long as the Narração and a sound past either end is cut, never moved', () => {
  const track = soundTrack([{ som: 'subida', segundo: 0.5, picoDb: -6 }, { som: 'impacto', segundo: 2.9, picoDb: -6 }], 3);
  assert.equal(track.length, 3 * SOUND_SAMPLE_RATE);
  assert.ok(loudest(track, 0, SOUND_SAMPLE_RATE).level > 0);
  assert.ok(loudest(track, Math.round(2.89 * SOUND_SAMPLE_RATE)).level > 0);
});

test('two sounds at once are added up and never wrap around', () => {
  const both = soundTrack([{ som: 'impacto', segundo: 1, picoDb: -1 }, { som: 'passagem', segundo: 1, picoDb: -1 }], 2);
  assert.ok(loudest(both).level > 0.9 * 32767 && loudest(both).level <= 32767);
});

test('a sound falls on its word, on the start of its shot when it names none, and a moment later when it says so', () => {
  const { sons, problemas } = asked({
    2: { sons: [{ som: 'impacto', gatilho: wordAt(14) }, { som: 'passagem' }] },
    3: { sons: [{ som: 'tecla', atraso: 0.25 }] },
  });
  assert.deepEqual(problemas, []);
  assert.deepEqual(sons, [
    { cena: 2, som: 'passagem', segundo: 5 }, { cena: 2, som: 'impacto', segundo: 7 }, { cena: 3, som: 'tecla', segundo: 11.25 },
  ]);
});

test('a sound the studio cannot place is refused with its shot and its number', () => {
  const problemsOf = (sound) => asked({ 2: { sons: [sound] } }).problemas.map(({ cena, problema }) => `${cena} ${problema}`);
  assert.match(problemsOf({ som: 'explosao' })[0], /^2 som 1: som must be one of: passagem, subida, impacto, tecla, digitacao, obturador$/);
  assert.match(problemsOf({ som: 'impacto', gatilho: wordAt(30) })[0], /"palavra30" is said at 15 s, outside this shot \(5 to 11 s\)/);
  assert.match(problemsOf({ som: 'impacto', gatilho: { indice: 12, palavra: 'outra' } })[0], /gatilho word 12 is "palavra12"/);
  assert.match(problemsOf({ som: 'impacto', atraso: -1 })[0], /atraso must be seconds from 0 to 3/);
  assert.match(problemsOf({ som: 'impacto', volume: 2 })[0], /volume is not a field of a sound/);
  assert.match(asked({ 1: { sons: 'impacto' } }).problemas[0].problema, /sons must be a list/);
  assert.match(asked({ 1: { sons: Array(5).fill({ som: 'tecla' }) } }).problemas[0].problema, /at most 4 sons a shot/);
});

test('the Kit says in words whether sounds are played and how loud', () => {
  const levelOf = (efeitos) => soundLevelOf({ som: { efeitos } });
  for (const none of ['nenhum', 'Nenhum efeito sonoro', 'sem efeitos', 'não', 'Não usar efeitos']) assert.equal(levelOf(none), 'nenhum', none);
  for (const striking of ['marcantes', 'Fortes e secos', 'efeitos impactantes nas viradas']) assert.equal(levelOf(striking), 'marcantes', striking);
  for (const subtle of ['sutis', '', 'sutis, sem exageros', 'sem exageros', 'nada muito forte', 'discretos']) assert.equal(levelOf(subtle), 'sutis', subtle);
  assert.equal(soundLevelOf(null), 'sutis');
});

test('a Kit with no sound effects plays none, whatever the framing asks', () => {
  assert.deepEqual(asked({ 1: { sons: [{ som: 'impacto' }] } }, 'nenhum'), { sons: [], problemas: [] });
});

test('a sound is as loud as its Kit asks over the voice, never over full scale', () => {
  const [striking] = withPeaks([{ som: 'impacto', segundo: 1 }], 'marcantes', -20);
  const [subtle] = withPeaks([{ som: 'impacto', segundo: 1 }], 'sutis', -20);
  assert.equal(striking.picoDb - subtle.picoDb, 5);
  assert.ok(striking.picoDb < -20 + 14, 'an effect stays under the peaks of the voice');
  assert.equal(withPeaks([{ som: 'impacto', segundo: 1 }], 'marcantes', -5)[0].picoDb, -1);
});
