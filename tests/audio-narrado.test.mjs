import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  cleanup, cli, projetoDir, run,
} from './support/narrado.mjs';
import {
  PROJETO, VIDEO, planoNarrado, videoPlanejando, writePlano,
} from './support/construcao.mjs';
import { PHOTO_ENTRY } from './support/archive-search.mjs';
import { mixedAudioProblem } from '../plugin/estudio/scripts/lib/audio-narrado.mjs';
import { toneSamples } from './support/narracao.mjs';
import {
  ffmpeg, loudnessOf, meanVolumeOf, needsFfmpeg, streamsOf, tools,
} from './support/tools.mjs';

after(cleanup);

const SECONDS = 8;
const CLOSING = 1;
const SAMPLE_RATE = 24000;
const TARGET_LUFS = -16;
const MUSIC_REQUEST = {
  fonte: 'outra',
  urls: { pagina: 'https://musica.example/faixa' },
  licenca: 'CC0-1.0',
  textoDaLicenca: 'Public domain dedication',
  credito: 'Faixa de teste, domínio público',
  usoComercial: true,
  somenteHotlink: false,
  modificado: false,
  humores: ['calmo'],
};

function narrationAfterSilence(silentSeconds) {
  const tone = toneSamples(SECONDS - silentSeconds, 440, SAMPLE_RATE);
  const samples = new Int16Array(SECONDS * SAMPLE_RATE);
  samples.set(tone, silentSeconds * SAMPLE_RATE);
  return samples;
}

function construindo() {
  return videoPlanejando({
    duracao: SECONDS,
    samples: narrationAfterSilence(3),
    sampleRate: SAMPLE_RATE,
    status: 'Construção',
    kit: { canal: { template: { planosPorMinuto: 9, loudnessLufs: TARGET_LUFS } } },
  });
}

function importTrack(dir) {
  const source = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'estúdio música ')), 'faixa calma.wav');
  ffmpeg('-f', 'lavfi', '-i', 'sine=frequency=220:duration=3:sample_rate=44100', '-ac', '2', source);
  const imported = run('importar-musica', dir, PROJETO, JSON.stringify({ ...MUSIC_REQUEST, arquivo: source })).out;
  assert.equal(imported.imported, true, JSON.stringify(imported));
  return imported;
}

const mix = (dir, ...extra) => run('mixar-audio', dir, PROJETO, VIDEO, tools.ffmpeg, tools.ffprobe, ...extra).out;
const mixedFile = (dir) => path.join(projetoDir(dir, PROJETO), 'videos', VIDEO, 'construcao', 'audio.wav');

test('the Narração and the music bed become one file, at the Kit target loudness, as long as the Narração and its closing', needsFfmpeg, () => {
  const { dir } = construindo();
  const track = importTrack(dir);
  const out = mix(dir, JSON.stringify({ musica: track.arquivo }));
  assert.equal(out.mixed, true, JSON.stringify(out));
  assert.equal(out.arquivo, 'construcao/audio.wav');
  assert.equal(out.musica.id, track.id);

  const [audio] = streamsOf(mixedFile(dir));
  assert.deepEqual([audio.codec_name, Number(audio.sample_rate), audio.channels], ['pcm_s16le', 48000, 2]);
  assert.ok(Math.abs(Number(audio.duration) - (SECONDS + CLOSING)) <= 1 / 30, `lasts ${audio.duration} s, the render ${SECONDS + CLOSING} s`);
  const { integrated, truePeak } = loudnessOf(mixedFile(dir));
  assert.ok(Math.abs(integrated - TARGET_LUFS) <= 1, `${integrated} LUFS, the target ${TARGET_LUFS}`);
  assert.ok(truePeak <= -0.5, `true peak ${truePeak} dBTP`);
  assert.ok(Math.abs(out.loudness.medido - integrated) <= 0.5);
});

test('the music is a bed under the voice: heard where the Narração is silent, quieter than the voice', needsFfmpeg, () => {
  const { dir } = construindo();
  mix(dir, JSON.stringify({ musica: importTrack(dir).arquivo }));
  const bed = meanVolumeOf(mixedFile(dir), 0.5, 2.5);
  const voiced = meanVolumeOf(mixedFile(dir), 4, 7);
  assert.ok(bed > -60, `the bed is silent (${bed} dB)`);
  assert.ok(voiced - bed >= 6, `the voice is only ${voiced - bed} dB above the bed`);
});

function bandLevelOf(file, hertz, from, to) {
  const filtered = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'faixa ')), 'faixa.wav');
  ffmpeg('-i', file, '-af', `bandpass=f=${hertz}:width_type=q:w=8`, filtered);
  return meanVolumeOf(filtered, from, to);
}

// The music's own level in a stretch of the mix: the voice is a 4 kHz tone and the music a
// 220 Hz one, so a narrow band around 220 Hz hears the bed alone.
const bedLevelOf = (file, from, to) => bandLevelOf(file, 220, from, to);

test('the bed stays down through the short pause between two sentences, instead of swelling in it', needsFfmpeg, () => {
  const samples = new Int16Array(SECONDS * SAMPLE_RATE);
  for (const [from, seconds] of [[2.5, 2], [5.3, 2.7]]) samples.set(toneSamples(seconds, 4000, SAMPLE_RATE), Math.round(from * SAMPLE_RATE));
  const { dir } = videoPlanejando({
    duracao: SECONDS, samples, sampleRate: SAMPLE_RATE, status: 'Construção',
    kit: { canal: { template: { planosPorMinuto: 9, loudnessLufs: TARGET_LUFS } } },
  });
  mix(dir, JSON.stringify({ musica: importTrack(dir).arquivo }));
  const ducked = bedLevelOf(mixedFile(dir), 3.8, 4.4);
  const pause = bedLevelOf(mixedFile(dir), 5.05, 5.25);

  assert.ok(pause - ducked < 4, `the bed swells ${(pause - ducked).toFixed(1)} dB in a 0.8 s pause`);
});

test('without a music track the Narração alone is brought to the target loudness', needsFfmpeg, () => {
  const { dir } = construindo();
  const out = mix(dir);
  assert.equal(out.mixed, true, JSON.stringify(out));
  assert.equal(out.musica, null);
  assert.ok(Math.abs(loudnessOf(mixedFile(dir)).integrated - TARGET_LUFS) <= 1);
});

test('the raw mix is a scratch file: neither a finished mix nor one that failed leaves it in the Vídeo folder', needsFfmpeg, () => {
  const finished = construindo();
  assert.equal(mix(finished.dir).mixed, true);
  const silent = videoPlanejando({
    duracao: SECONDS, samples: new Int16Array(SECONDS * SAMPLE_RATE), sampleRate: SAMPLE_RATE, status: 'Construção',
    kit: { canal: { template: { planosPorMinuto: 9, loudnessLufs: TARGET_LUFS } } },
  });
  assert.equal(mix(silent.dir).reason, 'silent-mix');
  for (const { video } of [finished, silent]) assert.equal(fs.existsSync(path.join(video, 'construcao', 'audio-bruto.wav')), false);
});

test('the track is recorded as used in this Vídeo, so its credit reaches the description', needsFfmpeg, () => {
  const { dir } = construindo();
  const track = importTrack(dir);
  mix(dir, JSON.stringify({ musica: track.arquivo }));
  const credits = run('bloco-de-creditos', dir, PROJETO, VIDEO).out;
  assert.deepEqual(credits.linhas, ['Faixa de teste, domínio público']);
});

test('a Lista received while the mix runs is still in the Registro when the mix ends, and so is the music placement', needsFfmpeg, () => {
  const prepared = construindo();
  const { dir, video } = prepared;
  const track = importTrack(dir);
  writePlano(video, { ...planoNarrado(prepared), aprovadoEm: '2026-11-30T12:00:00.000Z', quadrosAprovadosEm: '2026-11-30T12:00:00.000Z' });
  fs.mkdirSync(path.join(video, 'ativos'), { recursive: true });
  fs.writeFileSync(path.join(video, 'ativos', 'cena-1.jpg'), 'a photograph');
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'estúdio ffmpeg '));
  const listaFile = path.join(folder, 'lista.json');
  fs.writeFileSync(listaFile, JSON.stringify({ lista: [{ ...PHOTO_ENTRY, cena: 1, arquivo: 'ativos/cena-1.jpg' }] }));
  const receivingMidMix = path.join(folder, 'ffmpeg');
  fs.writeFileSync(receivingMidMix, [
    '#!/bin/sh',
    `if [ "$1" != "-version" ] && [ ! -e "${folder}/received" ]; then`,
    `  : > "${folder}/received"`,
    `  "${process.execPath}" "${cli}" receber-lista-de-arquivo "${dir}" "${PROJETO}" "${VIDEO}" "${listaFile}" '{}' > /dev/null`,
    'fi',
    `exec "${tools.ffmpeg}" "$@"`,
    '',
  ].join('\n'), { mode: 0o755 });

  const out = run('mixar-audio', dir, PROJETO, VIDEO, receivingMidMix, tools.ffprobe, JSON.stringify({ musica: track.arquivo })).out;

  assert.equal(out.mixed, true, JSON.stringify(out));
  const { entradas } = JSON.parse(fs.readFileSync(path.join(projetoDir(dir, PROJETO), 'licencas.json'), 'utf8'));
  assert.deepEqual(entradas.map(({ id, arquivo }) => [id, arquivo.split('/').pop()]), [[track.id, 'faixa calma.wav'], ['L002', 'cena-1.jpg']]);
  assert.equal(entradas[0].colocacoes.some((place) => place.video === VIDEO), true);
  assert.equal(JSON.parse(fs.readFileSync(path.join(video, 'plano.json'), 'utf8')).cenas[0].ativo, 'ativos/cena-1.jpg');
  fs.rmSync(folder, { recursive: true, force: true });
});

test('a track the Registro de licenças does not hold is refused', needsFfmpeg, () => {
  const { dir } = construindo();
  fs.writeFileSync(path.join(projetoDir(dir, PROJETO), 'musica', 'solta.wav'), 'x');
  const out = mix(dir, JSON.stringify({ musica: 'musica/solta.wav' }));
  assert.equal(out.mixed, false);
  assert.equal(out.reason, 'music-not-recorded');
  assert.equal(fs.existsSync(mixedFile(dir)), false);
});

test('the mix is refused before the Vídeo is being built and before the Narração is locked', needsFfmpeg, () => {
  const planning = videoPlanejando({ duracao: SECONDS, sampleRate: SAMPLE_RATE });
  assert.equal(mix(planning.dir).reason, 'not-building');
  const { dir, video } = construindo();
  fs.rmSync(path.join(video, 'narracao', 'narracao.json'));
  assert.equal(mix(dir).reason, 'narracao-not-locked');
});

test('a missing ffmpeg is refused, never answered with a file', () => {
  const { dir } = construindo();
  const out = run('mixar-audio', dir, PROJETO, VIDEO, '', '').out;
  assert.equal(out.mixed, false);
  assert.equal(out.reason, 'no-ffmpeg');
});

test('a request that is not a recorded track path, or names another input, is refused with the field to fix', needsFfmpeg, () => {
  const { dir } = construindo();
  const wrongType = mix(dir, '{"musica": 3}');
  assert.deepEqual([wrongType.reason, wrongType.message], ['invalid-request', 'musica must be the path of a recorded track, as `escolher-musica` gives it']);
  const other = mix(dir, '{"volume": 3}');
  assert.deepEqual([other.reason, other.message], ['invalid-request', 'volume is not an input of the mix (musica, manterMusica)']);
  assert.equal(mix(dir, 'não é JSON').reason, 'invalid-request');
  assert.equal(fs.existsSync(mixedFile(dir)), false);
});

function pedirSons(fixture, sons) {
  writePlano(fixture.video, planoNarrado(fixture));
  fs.mkdirSync(path.join(fixture.video, 'construcao'), { recursive: true });
  fs.writeFileSync(path.join(fixture.video, 'construcao', 'enquadramento.json'), JSON.stringify({ cenas: { 1: { sons } } }));
}

const mixProblem = ({ video }) => mixedAudioProblem(video, JSON.parse(fs.readFileSync(path.join(video, 'narracao', 'narracao.json'), 'utf8')));

test('a mix from before the closing, as long as the Narração alone, is stale by its length and is made again with the same track', needsFfmpeg, () => {
  const fixture = construindo();
  const track = importTrack(fixture.dir);
  assert.equal(mix(fixture.dir, JSON.stringify({ musica: track.arquivo })).mixed, true);
  const registro = path.join(fixture.video, 'construcao', 'audio.json');
  const record = JSON.parse(fs.readFileSync(registro, 'utf8'));
  fs.writeFileSync(registro, JSON.stringify({ ...record, duracaoSeg: record.duracaoSeg - 1 }));

  assert.deepEqual(mixProblem(fixture), { reason: 'stale-mix', mudou: ['duracao'] });
  assert.equal(mix(fixture.dir, '{"manterMusica": true}').musica.id, track.id);
  assert.equal(mixProblem(fixture), null);
});

// The voice is silent until second 3, so what is heard before it is the sound effect.
test('a sound of the framing is heard on its word, and the voice keeps the target loudness', needsFfmpeg, () => {
  const fixture = construindo();
  pedirSons(fixture, [{ som: 'impacto', gatilho: { indice: 3, palavra: 'palavra3' } }]);
  const out = mix(fixture.dir);
  assert.equal(out.mixed, true, JSON.stringify(out));
  assert.deepEqual(out.sons, { nivel: 'sutis', tocados: 1, porMinuto: 7.5 });
  const before = meanVolumeOf(mixedFile(fixture.dir), 0.5, 1.4);
  const landed = meanVolumeOf(mixedFile(fixture.dir), 1.5, 2);
  assert.ok(before < -70, `something plays before the word (${before} dB)`);
  assert.ok(landed > -40, `the sound is not heard (${landed} dB)`);
  assert.ok(Math.abs(loudnessOf(mixedFile(fixture.dir)).integrated - TARGET_LUFS) <= 1);
  assert.equal(fs.existsSync(path.join(fixture.video, 'construcao', 'sons.wav')), false);
});

test('a sound asked for, changed or taken away after the mix makes the mix stale until it is made again with the same track', needsFfmpeg, () => {
  const fixture = construindo();
  const track = importTrack(fixture.dir);
  assert.equal(mix(fixture.dir, JSON.stringify({ musica: track.arquivo })).mixed, true);
  assert.equal(mixProblem(fixture), null);

  pedirSons(fixture, [{ som: 'passagem' }]);
  assert.deepEqual(mixProblem(fixture), { reason: 'stale-mix', mudou: ['sons'] });
  const again = mix(fixture.dir, '{"manterMusica": true}');
  assert.deepEqual([again.mixed, again.musica.id, again.sons.tocados], [true, track.id, 1]);
  assert.equal(mixProblem(fixture), null);

  pedirSons(fixture, []);
  assert.deepEqual(mixProblem(fixture), { reason: 'stale-mix', mudou: ['sons'] });
});

test('a sound that cannot be placed refuses the mix and keeps the last one', needsFfmpeg, () => {
  const fixture = construindo();
  assert.equal(mix(fixture.dir).mixed, true);
  pedirSons(fixture, [{ som: 'trovao' }]);
  const out = mix(fixture.dir, '{"manterMusica": true}');
  assert.equal(out.reason, 'invalid-sons');
  assert.match(out.problemas[0].problema, /som 1: som must be one of/);
  assert.equal(fs.existsSync(mixedFile(fixture.dir)), true);
  assert.equal(mixProblem(fixture).reason, 'invalid-sons');
});

test('the music bed and the sounds are both heard in one mix', needsFfmpeg, () => {
  const fixture = construindo();
  const track = importTrack(fixture.dir);
  const levels = () => {
    const file = mixedFile(fixture.dir);
    return { bed: bandLevelOf(file, 220, 0.5, 1.4), landed: bandLevelOf(file, 60, 1.5, 2), before: bandLevelOf(file, 60, 0.5, 1.4) };
  };
  mix(fixture.dir, JSON.stringify({ musica: track.arquivo }));
  const alone = levels();
  pedirSons(fixture, [{ som: 'impacto', gatilho: { indice: 3, palavra: 'palavra3' } }]);
  assert.equal(mix(fixture.dir, '{"manterMusica": true}').mixed, true);
  const both = levels();

  assert.ok(Math.abs(both.bed - alone.bed) < 2, `the bed went from ${alone.bed} to ${both.bed} dB`);
  assert.ok(both.landed - alone.landed > 10, `the sound is not heard over the bed (${alone.landed} to ${both.landed} dB)`);
  assert.ok(Math.abs(both.before - alone.before) < 2, 'something plays before the word');
});

test('a mix that fails leaves the last good one as it was, and no scratch file', needsFfmpeg, () => {
  const fixture = construindo();
  assert.equal(mix(fixture.dir).mixed, true);
  const before = fs.readFileSync(mixedFile(fixture.dir));
  pedirSons(fixture, [{ som: 'passagem' }]);
  const failing = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'ffmpeg que falha ')), 'ffmpeg');
  fs.writeFileSync(failing, `#!/bin/sh\ncase "$*" in *amix*) exit 1;; esac\nexec "${tools.ffmpeg}" "$@"\n`, { mode: 0o755 });

  const out = run('mixar-audio', fixture.dir, PROJETO, VIDEO, failing, tools.ffprobe, '{"manterMusica": true}').out;
  assert.equal(out.reason, 'mix-failed');
  assert.equal(fs.readFileSync(mixedFile(fixture.dir)).equals(before), true);
  assert.deepEqual(fs.readdirSync(path.dirname(mixedFile(fixture.dir))).filter((name) => name.endsWith('.wav')), ['audio.wav']);
  assert.deepEqual(mixProblem(fixture), { reason: 'stale-mix', mudou: ['sons'] });
});

test('the track of the last mix is kept only when there was one, and never beside a named track', needsFfmpeg, () => {
  const { dir } = construindo();
  assert.equal(mix(dir, '{"manterMusica": true}').reason, 'not-mixed');
  assert.match(mix(dir, '{"manterMusica": true, "musica": "musica/x.wav"}').message, /send one of them/);
  assert.equal(mix(dir).mixed, true);
  assert.equal(mix(dir, '{"manterMusica": true}').musica, null);
});
