import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { cleanup, run } from './support/narrado.mjs';
import {
  PROJETO, VIDEO, planoNarrado, videoPlanejando, wordsOf, writePlano,
} from './support/construcao.mjs';
import { ffmpeg, needsFfmpeg, tools } from './support/tools.mjs';

after(cleanup);

const SHOT_SECONDS = 3;
const FUNDO = '#0E0E10';

const grayPicture = (file, gray, size = '1280x720') => {
  const hex = gray.toString(16).padStart(2, '0');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  ffmpeg('-f', 'lavfi', '-i', `color=c=0x${hex}${hex}${hex}:s=${size}:d=1`, '-frames:v', '1', file);
};

// One 3-second shot for each entry: a gray level (its picture), or the scene itself.
function videoWith(shots, { enquadramento = null, visual = {} } = {}) {
  const duracao = shots.length * SHOT_SECONDS;
  const prepared = videoPlanejando({
    duracao, palavras: wordsOf(duracao * 2), status: 'Construção', kit: { cores: { fundo: FUNDO, primaria: '#F2EFE9', texto: '#F2EFE9' }, canal: { template: { planosPorMinuto: 9, loudnessLufs: -16 }, visual } },
  });
  const cenas = shots.map((shot, index) => {
    const times = { inicio: index * SHOT_SECONDS, fim: (index + 1) * SHOT_SECONDS };
    if (typeof shot !== 'number') return { ...times, ...shot };
    const ativo = `ativos/foto-${index + 1}.png`;
    grayPicture(path.join(prepared.video, ativo), shot);
    return { tipo: 'arquivo', visual: `foto ${index + 1}`, ativo, ...times };
  });
  writePlano(prepared.video, planoNarrado({ duracao, palavras: prepared.palavras, cenas }));
  if (enquadramento) {
    fs.mkdirSync(path.join(prepared.video, 'construcao'), { recursive: true });
    fs.writeFileSync(path.join(prepared.video, 'construcao', 'enquadramento.json'), JSON.stringify(enquadramento));
  }
  return prepared;
}

const claridade = ({ dir }) => run('claridade', dir, PROJETO, VIDEO, tools.ffmpeg).out;
const brilhos = (out) => Object.fromEntries(out.cenas.map(({ cena, brilho }) => [cena, brilho]));
const near = (value, expected, by = 3) => assert.ok(Math.abs(value - expected) <= by, `${value} is not near ${expected}`);

test('the brightness of each picture is estimated from its file before any render, and a well lit Vídeo passes', needsFfmpeg, () => {
  const out = claridade(videoWith([120, 90]));
  assert.equal(out.measured, true, JSON.stringify(out));
  assert.equal(out.passed, true);
  near(brilhos(out)[1], 120);
  near(brilhos(out)[2], 90);
  near(out.media, 105);
  assert.deepEqual([out.problemas, out.semMedida, out.minimo, out.alvo], [[], [], { video: 65, cena: 40 }, [90, 130]]);
});

test('a photo on the paper of a collage, a drawing and a maquette are no pictures to be lit', needsFfmpeg, () => {
  const prepared = videoWith([120, 20, 120, 120], { enquadramento: { cenas: { 2: { nome: 'o laudo' } } } });
  const plano = JSON.parse(fs.readFileSync(path.join(prepared.video, 'plano.json'), 'utf8'));
  plano.cenas[1].tratamento = 'colagem';
  Object.assign(plano.cenas[2], { tipo: 'desenho', ativo: 'construcao/desenhos/corte.svg' });
  Object.assign(plano.cenas[3], { tipo: 'maquete', ativo: 'construcao/maquetes/predio.json' });
  fs.writeFileSync(path.join(prepared.video, 'plano.json'), JSON.stringify(plano));
  const out = claridade(prepared);
  assert.deepEqual([out.passed, out.cenas.map(({ cena }) => cena), out.semMedida], [true, [1], []], JSON.stringify(out));
});

const DARK_NUMBERS = { brilho: 0.62, saturacao: 0.25, azul: 0.15 };

test('the bright look barely dims a picture, and a dark grade written in numbers takes a well lit Vídeo under the limit', needsFfmpeg, () => {
  const bright = claridade(videoWith([120, 120], { enquadramento: { tom: 'claro' } }));
  assert.equal(bright.passed, true, JSON.stringify(bright.problemas));
  assert.ok(brilhos(bright)[1] > 108, JSON.stringify(bright.cenas));
  const dark = claridade(videoWith([120, 120], { enquadramento: { tom: DARK_NUMBERS } }));
  assert.equal(dark.passed, false);
  assert.match(dark.problemas.join('; '), /^the pictures average a brightness of \d+ of 255, under the 65 a viewer needs \(aim for 90 to 130\)$/);
});

test('a shot too dark to read is named, unless it says it is dark on purpose', needsFfmpeg, () => {
  const shots = [130, 30, 130, 130];
  const unmarked = claridade(videoWith(shots, { enquadramento: { tom: 'claro' } }));
  assert.deepEqual(unmarked.problemas.length, 1, JSON.stringify(unmarked.problemas));
  assert.match(unmarked.problemas[0], /^too dark to read, under 40 of 255 and not marked "sombrio": scene 2 \(\d+\)$/);
  const marked = claridade(videoWith(shots, { enquadramento: { tom: 'claro', cenas: { 2: { tom: 'sombrio' } } } }));
  assert.equal(marked.passed, true, JSON.stringify(marked.problemas));
  const brightened = claridade(videoWith(shots, { enquadramento: { tom: 'claro', cenas: { 2: { tom: { brilho: 1.8, saturacao: 1, azul: 0, sombra: 0 } } } } }));
  assert.equal(brightened.passed, true, JSON.stringify(brightened.problemas));
  near(brilhos(brightened)[2], 54);
});

test('the dark look asked for by name on the whole Vídeo, by the channel\'s Kit or by this Vídeo alone, is not a problem, and the answer says who asked', needsFfmpeg, () => {
  for (const [sombrioPor, options] of [
    ['kit', { enquadramento: { tom: 'sombrio' }, visual: { tom: 'sombrio' } }],
    ['video', { enquadramento: { tom: 'sombrio' } }],
  ]) {
    const out = claridade(videoWith([100, 40], options));
    assert.equal(out.passed, true, JSON.stringify(out.problemas));
    assert.ok(out.media < 65);
    assert.equal(out.sombrioPor, sombrioPor);
  }
  const shotByShot = claridade(videoWith([110, 110, 110], { enquadramento: { tom: 'claro', cenas: { 1: { tom: 'sombrio' }, 2: { tom: 'sombrio' }, 3: { tom: 'sombrio' } } } }));
  assert.equal(shotByShot.passed, false, 'every shot marked dark is a dark Vídeo nobody asked for');
  assert.equal(shotByShot.sombrioPor, null);
});

test('a picture that came dark is measured as the template lifts it, however much, with what passes white clipped', needsFfmpeg, () => {
  const lifted = (brilho, saturacao = 1) => ({ tom: { brilho, saturacao, azul: 0, sombra: 0 } });
  const out = claridade(videoWith([25, 25, 200], { enquadramento: { cenas: { 1: lifted(1.8), 2: lifted(4), 3: lifted(3, 0.5) } } }));
  assert.deepEqual(out.semMedida, []);
  near(brilhos(out)[1], 45);
  near(brilhos(out)[2], 100, 5);
  near(brilhos(out)[3], 255);
});

test('a strong colour is measured too, past what one ffmpeg mixer takes', needsFfmpeg, () => {
  const out = claridade(videoWith([110], { enquadramento: { tom: { brilho: 1, saturacao: 3, azul: 0, sombra: 0 } } }));
  assert.deepEqual(out.semMedida, []);
  near(brilhos(out)[1], 110);
});

test('a framing file that is not JSON is a problem before the render stops on it', needsFfmpeg, () => {
  const prepared = videoWith([110], { enquadramento: { tom: 'claro' } });
  fs.writeFileSync(path.join(prepared.video, 'construcao', 'enquadramento.json'), '{"tom": "cla');
  const out = claridade(prepared);
  assert.equal(out.passed, false);
  assert.match(out.problemas.join('; '), /^construcao\/enquadramento\.json is not a JSON object/);
});

test('a picture shown whole is judged by itself, not by the bars of Kit background beside it', needsFfmpeg, () => {
  const prepared = videoWith([110, 110], { enquadramento: { cenas: { 1: { modo: 'inteiro' }, 2: { modo: 'inteiro', fundo: 'desfocado' } } } });
  for (const shot of [1, 2]) grayPicture(path.join(prepared.video, 'ativos', `foto-${shot}.png`), 110, '360x720');
  const out = claridade(prepared);
  near(brilhos(out)[1], 110, 5);
  near(brilhos(out)[2], 110, 5);
});

test('a picture on black that melts into a dark background is judged by what is seen of it', needsFfmpeg, () => {
  const melted = { modo: 'inteiro', fundo: 'kit', clarear: true };
  const prepared = videoWith([110, 110], { enquadramento: { cenas: { 1: melted } } });
  ffmpeg('-y', '-f', 'lavfi', '-i', 'color=c=black:s=640x360,drawbox=x=280:y=140:w=80:h=80:c=0xA0A0A0:t=fill', '-frames:v', '1', path.join(prepared.video, 'ativos', 'foto-1.png'));
  const kitFile = path.join(prepared.video, '..', '..', 'kit.json');
  const kit = JSON.parse(fs.readFileSync(kitFile, 'utf8'));
  fs.writeFileSync(kitFile, JSON.stringify({ ...kit, cores: { ...kit.cores, fundo: '#05080F', primaria: '#F5E6C8', texto: '#F5E6C8' } }));
  assert.ok(brilhos(claridade(prepared))[1] > 100, 'the black around the subject was measured with it');
});

test('cards and drawings are not pictures, and a picture with no file yet is listed as not measured', needsFfmpeg, () => {
  const out = claridade(videoWith([
    110,
    { tipo: 'cartao', visual: 'cartão', texto: 'Dia 1' },
    { tipo: 'arquivo', visual: 'desenho', ativo: 'ativos/desenho.svg' },
    { tipo: 'ia', visual: 'falta gerar', ativo: 'gerados/falta.jpg' },
  ]));
  assert.deepEqual(out.cenas.map(({ cena }) => cena), [1]);
  assert.deepEqual(out.semMedida, [{ cena: 4, ativo: 'gerados/falta.jpg' }]);
  assert.equal(out.passed, true);
});

test('a clip is measured in the middle of its shot, and at its start when it is shorter than that', needsFfmpeg, () => {
  const prepared = videoWith([
    { tipo: 'arquivo', visual: 'clipe', ativo: 'ativos/clipe.mp4' },
    { tipo: 'arquivo', visual: 'clipe curto', ativo: 'ativos/curto.mp4' },
  ]);
  fs.mkdirSync(path.join(prepared.video, 'ativos'), { recursive: true });
  const gray = (level, seconds) => ['-f', 'lavfi', '-i', `color=c=0x${level.repeat(3)}:s=640x360:r=30:d=${seconds}`];
  ffmpeg(...gray('20', 1), ...gray('80', 2), '-filter_complex', '[0:v][1:v]concat=n=2:v=1:a=0[v]', '-map', '[v]', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', path.join(prepared.video, 'ativos', 'clipe.mp4'));
  ffmpeg(...gray('60', 1), '-c:v', 'libx264', '-pix_fmt', 'yuv420p', path.join(prepared.video, 'ativos', 'curto.mp4'));
  const out = claridade(prepared);
  near(brilhos(out)[1], 128, 4);
  near(brilhos(out)[2], 96, 4);
});

test('captions with no outline that the pictures would hide are told before the render, and an outline settles it', needsFfmpeg, () => {
  const prepared = videoWith([90, 200]);
  assert.equal(claridade(prepared).passed, true, 'the default captions have an outline');
  const kitFile = path.join(prepared.video, '..', '..', 'kit.json');
  const kit = JSON.parse(fs.readFileSync(kitFile, 'utf8'));
  fs.writeFileSync(kitFile, JSON.stringify({ ...kit, legendas: { ...kit.legendas, contorno: null, destaque: null } }));
  const hidden = claridade(prepared);
  assert.match(hidden.avisos.join('; '), /legendas\.contorno\): scene 2 \(cor #FFFFFF 1\.\d:1\)$/);
  assert.deepEqual([hidden.passed, hidden.problemas], [true, []], 'the captions are for a person to look at, never a refusal');
  fs.writeFileSync(kitFile, JSON.stringify({ ...kit, legendas: { ...kit.legendas, ativas: false, contorno: null } }));
  assert.deepEqual(claridade(prepared).avisos, [], 'a Vídeo with no captions has none to hide');
});

test('a look name nobody defined is a problem before the render stops on it', needsFfmpeg, () => {
  const out = claridade(videoWith([110], { enquadramento: { cenas: { 1: { tom: 'clara' } } } }));
  assert.equal(out.passed, false);
  assert.match(out.problemas.join(), /"claro", "sombrio", false, or an object with brilho, saturacao and azul: scenes 1$/);
});

test('without ffmpeg, or for a Vídeo that does not exist, nothing is measured and the reason is named', () => {
  const prepared = videoPlanejando({ duracao: 6 });
  assert.equal(run('claridade', prepared.dir, PROJETO, VIDEO, path.join(prepared.dir, 'sem-ffmpeg')).out.reason, 'no-ffmpeg');
  assert.equal(run('claridade', prepared.dir, PROJETO, 'Outro', 'ffmpeg').out.reason, 'unknown-video');
});
