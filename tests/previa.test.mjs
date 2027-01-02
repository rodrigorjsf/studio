import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { askRenderCommands } from './support/comandos.mjs';
import { PROJETO, VIDEO } from './support/construcao.mjs';
import { filesUnder } from './support/files-under.mjs';
import { cleanup, run } from './support/narrado.mjs';
import { batchOf } from './support/render-batch.mjs';
import {
  LONG_SECONDS, PREVIA_FILE, PREVIA_FRAMES, PREVIA_SECONDS, changePlano, fakeMutedPreview, inVideo, joinPreview, longVideo, mixWithSounds, planPreview, previewMade, replaceMixedAudio,
} from './support/previa.mjs';
import { needsFfmpeg, streamsOf, tools } from './support/tools.mjs';

after(cleanup);

const FRAME_RATE = 30;
const SHORT_SECONDS = 4;

test('the preview is the first 60 seconds of a longer Vídeo, planned as one muted chunk of 1800 frames outside the versions and the Entrega', needsFfmpeg, () => {
  const prepared = longVideo();
  const planned = planPreview(prepared.dir);
  assert.equal(planned.planned, true, JSON.stringify(planned));
  assert.deepEqual(
    [planned.needed, planned.composicao, planned.fps, planned.quadros, planned.duracaoSeg],
    [true, 'NarradoLongo', FRAME_RATE, PREVIA_FRAMES, PREVIA_SECONDS],
  );
  assert.equal(planned.arquivo, PREVIA_FILE);
  assert.equal(planned.mudo.startsWith('construcao/'), true);
  for (const place of [planned.arquivo, planned.mudo]) {
    assert.equal(/^(revisao|entrega)\//.test(place), false, place);
  }
});

test('a Vídeo shorter than a minute is previewed whole, its closing included', needsFfmpeg, () => {
  const prepared = longVideo({
    duracao: SHORT_SECONDS,
    cenas: [
      { tipo: 'cartao', inicio: 0, fim: 2, visual: 'cartão', texto: 'Dia 1', gatilho: { indice: 0, palavra: 'palavra0' } },
      { tipo: 'cartao', inicio: 2, fim: 4, visual: 'cartão', texto: 'Dia 2', gatilho: { indice: 4, palavra: 'palavra4' } },
    ],
    assets: {},
    kit: { canal: { template: { planosPorMinuto: 30, loudnessLufs: -16 } }, legendas: { ativas: false } },
  });
  const planned = planPreview(prepared.dir);
  assert.equal(planned.planned, true, JSON.stringify(planned));
  const lasts = SHORT_SECONDS + 1;
  assert.deepEqual([planned.quadros, planned.duracaoSeg], [lasts * FRAME_RATE, lasts]);
  fakeMutedPreview(prepared, planned);
  const joined = joinPreview(prepared.dir);
  assert.equal(joined.joined, true, JSON.stringify(joined));
  const [picture, sound] = [streamsOf(inVideo(prepared.video, joined.arquivo)).find(({ codec_type: type }) => type === 'video'), streamsOf(inVideo(prepared.video, joined.arquivo)).find(({ codec_type: type }) => type === 'audio')];
  assert.equal(Number(picture.nb_frames), lasts * FRAME_RATE);
  assert.ok(Math.abs(Number(sound.duration) - lasts) <= 1 / FRAME_RATE, `sound lasts ${sound.duration} s`);
});

test('the render command of the preview draws frames 0 to 1799 of the composition, muted, and nothing else', needsFfmpeg, () => {
  const prepared = longVideo();
  const planned = planPreview(prepared.dir);
  const asked = askRenderCommands(prepared.dir, PROJETO, VIDEO, { previa: true });
  const batch = batchOf(asked.comando);
  assert.equal(batch.videos.length, 1);
  assert.equal(batch.quadros, undefined);
  const [item] = batch.videos;
  assert.deepEqual(
    [item.composicao, item.codec, item.mudo, item.intervalo, item.arquivo],
    ['NarradoLongo', 'h264', true, [0, PREVIA_FRAMES - 1], planned.mudo],
  );
  assert.equal(item.destino, inVideo(prepared.video, planned.mudo));
  assert.deepEqual(asked.arquivos, [planned.mudo]);
});

test('the preview is asked for alone, never with the parts of the full render, and never before it is planned', needsFfmpeg, () => {
  const prepared = longVideo();
  const refused = (request) => run('comandos-de-render', prepared.dir, PROJETO, VIDEO, JSON.stringify(request)).out;
  assert.equal(refused({ previa: true }).reason, 'no-previa');
  planPreview(prepared.dir);
  const together = refused({ previa: true, partes: true });
  assert.deepEqual([together.answered, together.reason], [false, 'invalid-request']);
  assert.match(together.message, /previa is asked for alone/);
  assert.equal(refused({ previa: false }).reason, 'invalid-request');
});

test('the muted chunk and the first 60 seconds of the mixed audio are joined into a preview that ends with the picture, and the chunk is deleted', needsFfmpeg, () => {
  const prepared = longVideo();
  const planned = planPreview(prepared.dir);
  fakeMutedPreview(prepared, planned);
  const joined = joinPreview(prepared.dir);
  assert.equal(joined.joined, true, JSON.stringify(joined));
  assert.deepEqual([joined.arquivo, joined.quadros, joined.duracaoSeg, joined.mudoApagado], [PREVIA_FILE, PREVIA_FRAMES, PREVIA_SECONDS, true]);
  const streams = streamsOf(inVideo(prepared.video, PREVIA_FILE));
  const picture = streams.find(({ codec_type: type }) => type === 'video');
  const sound = streams.filter(({ codec_type: type }) => type === 'audio');
  assert.equal(Number(picture.nb_frames), PREVIA_FRAMES);
  assert.deepEqual(sound.map(({ codec_name: name, sample_rate: rate }) => [name, Number(rate)]), [['aac', 48000]]);
  assert.ok(Math.abs(Number(sound[0].duration) - PREVIA_SECONDS) <= 1 / FRAME_RATE, `the sound lasts ${sound[0].duration} s, not ${LONG_SECONDS}`);
  assert.equal(fs.existsSync(inVideo(prepared.video, planned.mudo)), false);
  assert.ok(Math.abs(joined.deriva.fimDoAudioSeg) <= 1 / FRAME_RATE);
  assert.ok(Array.isArray(joined.paradas), 'the still stretches of the preview are measured');
  assert.deepEqual(JSON.parse(fs.readFileSync(inVideo(prepared.video, 'construcao/previa.json'), 'utf8')).paradas, joined.paradas);
});

test('the preview is never a version or the Entrega: it sits in its own folder, and the Vídeo still has no version and nothing to deliver', needsFfmpeg, () => {
  const prepared = previewMade();
  const files = filesUnder(prepared.video).filter((file) => file.endsWith('.mp4'));
  assert.deepEqual(files, [PREVIA_FILE]);
  assert.equal(fs.existsSync(inVideo(prepared.video, 'revisao')), false);
  assert.equal(fs.existsSync(inVideo(prepared.video, 'entrega')), false);
  const next = run('nova-versao', prepared.dir, PROJETO, VIDEO).out;
  assert.deepEqual([next.versao, next.criada], ['v01', true]);
  const delivered = run('entregar', prepared.dir, PROJETO, VIDEO, tools.ffmpeg, tools.ffprobe).out;
  assert.equal(delivered.delivered, false);
});

test('a join with no plan, with a plan the first minute left behind, or with a chunk that is short or has sound is refused and writes nothing', needsFfmpeg, () => {
  const none = longVideo();
  assert.equal(joinPreview(none.dir).reason, 'no-previa');

  const left = longVideo();
  const planned = planPreview(left.dir);
  fakeMutedPreview(left, planned);
  const plano = JSON.parse(fs.readFileSync(inVideo(left.video, 'plano.json'), 'utf8'));
  plano.cenas[1].texto = 'Dia dois';
  fs.writeFileSync(inVideo(left.video, 'plano.json'), `${JSON.stringify(plano, null, 2)}\n`);
  assert.equal(joinPreview(left.dir).reason, 'stale-previa');

  const short = longVideo();
  const shortPlan = planPreview(short.dir);
  fakeMutedPreview(short, shortPlan, { frames: PREVIA_FRAMES - 3 });
  const shortOut = joinPreview(short.dir);
  assert.equal(shortOut.reason, 'part-frames-mismatch');
  assert.deepEqual(shortOut.partes, [{ n: 1, esperados: PREVIA_FRAMES, encontrados: PREVIA_FRAMES - 3 }]);

  for (const prepared of [none, left, short]) assert.equal(fs.existsSync(inVideo(prepared.video, PREVIA_FILE)), false);
});

test('the plan is refused while the audio is not mixed or a shot of the first minute has no file, and a missing file after the minute does not matter', needsFfmpeg, () => {
  const silent = longVideo();
  fs.rmSync(inVideo(silent.video, 'construcao/audio.wav'));
  assert.equal(planPreview(silent.dir).reason, 'not-mixed');

  const missingFirst = longVideo();
  fs.rmSync(inVideo(missingFirst.video, 'ativos/verde.png'));
  const refused = planPreview(missingFirst.dir);
  assert.equal(refused.reason, 'missing-assets');
  assert.deepEqual(refused.cenas.map(({ cena }) => cena), [1]);

  const missingLater = longVideo();
  fs.rmSync(inVideo(missingLater.video, 'ativos/azul.png'));
  assert.equal(planPreview(missingLater.dir).planned, true);
  const full = run('partes-do-render', missingLater.dir, PROJETO, VIDEO, tools.ffmpeg, tools.ffprobe).out;
  assert.equal(full.reason, 'missing-assets');
});

test('a Short, a Vídeo not being built and a Plano not approved have no preview', needsFfmpeg, () => {
  const planning = longVideo();
  const record = inVideo(planning.video, 'video.md');
  fs.writeFileSync(record, fs.readFileSync(record, 'utf8').replace(/^status: .*$/m, 'status: Planejamento'));
  assert.equal(planPreview(planning.dir).reason, 'not-building');

  const short = longVideo();
  const shortRecord = inVideo(short.video, 'video.md');
  fs.writeFileSync(shortRecord, fs.readFileSync(shortRecord, 'utf8').replace(/^status: /m, 'videoLongo: Outro Vídeo\nstatus: '));
  assert.equal(planPreview(short.dir).reason, 'short-video');

  const unapproved = longVideo({ stamped: false });
  assert.equal(planPreview(unapproved.dir).reason, 'plano-not-approved');
});

test('a change after the first minute leaves the preview as it is, and answers that none is needed', needsFfmpeg, () => {
  const prepared = previewMade({ oldMix: true });
  const before = fs.readFileSync(inVideo(prepared.video, PREVIA_FILE));
  changePlano(prepared, (plano) => {
    plano.cenas[3].visual = 'foto azul, mais perto';
    plano.cenas[3].busca = 'azul 1944';
  });
  fs.mkdirSync(inVideo(prepared.video, 'construcao'), { recursive: true });
  fs.writeFileSync(inVideo(prepared.video, 'construcao/enquadramento.json'), '{"cenas": {"4": {"modo": "inteiro"}}}\n');
  replaceMixedAudio(prepared, (wav) => { wav[wav.length - 4096] ^= 0x7f; });

  const answer = planPreview(prepared.dir);
  assert.equal(answer.planned, true, JSON.stringify(answer));
  assert.deepEqual([answer.needed, answer.motivo, answer.arquivo, answer.quadros], [false, 'first-minute-unchanged', PREVIA_FILE, PREVIA_FRAMES]);
  assert.equal(fs.readFileSync(inVideo(prepared.video, PREVIA_FILE)).equals(before), true);
});

test('a mark that cannot be drawn after the first minute stops the full render, not the preview', needsFfmpeg, () => {
  const prepared = longVideo();
  fs.mkdirSync(inVideo(prepared.video, 'construcao'), { recursive: true });
  fs.writeFileSync(inVideo(prepared.video, 'construcao/enquadramento.json'), '{"cenas": {"4": {"marcas": [{"tipo": "raio"}]}}}\n');
  assert.equal(planPreview(prepared.dir).planned, true);
  const ask = (request) => run('comandos-de-render', prepared.dir, PROJETO, VIDEO, JSON.stringify(request)).out;
  assert.equal(ask({ previa: true }).reason, undefined);
  const { cenas } = JSON.parse(fs.readFileSync(inVideo(prepared.video, 'plano.json'), 'utf8'));
  const stillAt = (second) => ask({ quadros: [{ quadro: Math.round(second * 30), arquivo: 'a.png' }] });
  assert.equal(stillAt(cenas[0].inicio + 0.5).answered, true, 'a still of a shot that can be drawn waits for no other');
  assert.equal(stillAt(cenas[3].inicio + 0.5).reason, 'invalid-enquadramento');
  assert.equal(ask({ partes: true, quadros: [{ quadro: 10, arquivo: 'a.png' }] }).reason, 'invalid-enquadramento');
});

test('a change inside the first minute, in a shot, its framing or the sound, needs a new preview and names the part that changed', needsFfmpeg, () => {
  const edits = {
    cenas: (prepared) => changePlano(prepared, (plano) => { plano.cenas[1].texto = 'Dia dois'; }),
    enquadramento: (prepared) => {
      fs.mkdirSync(inVideo(prepared.video, 'construcao'), { recursive: true });
      fs.writeFileSync(inVideo(prepared.video, 'construcao/enquadramento.json'), '{"cenas": {"1": {"modo": "inteiro"}}}\n');
    },
    'enquadramento ': (prepared) => {
      fs.mkdirSync(inVideo(prepared.video, 'construcao'), { recursive: true });
      fs.writeFileSync(inVideo(prepared.video, 'construcao/enquadramento.json'), '{"tom": "claro"}\n');
    },
    som: (prepared) => replaceMixedAudio(prepared, (wav) => { wav[wav.length >> 3] ^= 0x7f; }),
  };
  for (const [part, edit] of Object.entries(edits)) {
    const prepared = previewMade({ oldMix: part === 'som' });
    edit(prepared);
    const answer = planPreview(prepared.dir);
    assert.equal(answer.planned, true, `${part}: ${JSON.stringify(answer)}`);
    assert.equal(answer.needed, true, part);
    assert.deepEqual(answer.mudou, [part.trim()], part);
  }
});

test('a sound effect after the first minute keeps the preview, though the whole mix is made again, and one inside it needs a new one', needsFfmpeg, () => {
  const prepared = previewMade();
  const audio = () => fs.readFileSync(inVideo(prepared.video, 'construcao/audio.wav'));
  const before = audio();
  mixWithSounds(prepared, { 3: { sons: [{ som: 'tecla', gatilho: { indice: 121, palavra: 'palavra121' } }] }, 4: { sons: [{ som: 'impacto', atraso: 3 }] } });
  assert.equal(audio().equals(before), false);
  assert.deepEqual([planPreview(prepared.dir).needed, planPreview(prepared.dir).motivo], [false, 'first-minute-unchanged']);

  mixWithSounds(prepared, { 2: { sons: [{ som: 'impacto' }] } });
  assert.deepEqual(planPreview(prepared.dir).mudou, ['som']);
});

test('planning a new preview deletes the file of the old one and clears its chunk', needsFfmpeg, () => {
  const prepared = previewMade();
  changePlano(prepared, (plano) => { plano.cenas[0].visual = 'foto verde, vista de cima'; plano.cenas[1].texto = 'Dia dois'; });
  const answer = planPreview(prepared.dir);
  assert.equal(answer.needed, true);
  assert.equal(fs.existsSync(inVideo(prepared.video, PREVIA_FILE)), false);
});
