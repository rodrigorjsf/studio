import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { cleanup, run } from './support/narrado.mjs';
import {
  CHANNEL_LOOK, PROJETO, VIDEO, planoNarrado, videoPlanejando, writePlano, writeQuadros,
} from './support/construcao.mjs';

after(cleanup);

function planejando(options) {
  const fixture = videoPlanejando(options);
  writeQuadros(fixture.video);
  return fixture;
}

function checked(fixture, edit) {
  const plano = planoNarrado(fixture);
  edit?.(plano);
  writePlano(fixture.video, plano);
  return run('plano', fixture.dir, PROJETO, VIDEO).out;
}

test('a shot list that covers the Narração, every insert on a word of it, is ready for her', () => {
  const fixture = planejando();
  const out = checked(fixture);
  assert.deepEqual(out.problemas, { plano: [], quadros: [] });
  assert.deepEqual(out.pronto, { plano: true, quadros: true });
  assert.equal(out.ritmo.planosPorMinuto, 9);
  assert.equal(out.ritmo.alvo, 9);
});

test('a shot list is refused when an insert has no word of the Narração to start on', () => {
  const fixture = planejando();
  const out = checked(fixture, (plano) => { delete plano.cenas[2].gatilho; });
  assert.equal(out.pronto.plano, false);
  assert.deepEqual(out.problemas.plano, ['cena 3: needs a gatilho {indice, palavra}: every insert starts on a word of the Narração']);
});

test('a trigger that is not a word of the Narração, or not the word spoken there, is refused', () => {
  const fixture = planejando();
  const out = checked(fixture, (plano) => {
    plano.cenas[1].gatilho = { indice: 5000, palavra: 'palavra5000' };
    plano.cenas[3].gatilho = { indice: 20, palavra: 'outra' };
  });
  assert.deepEqual(out.problemas.plano, [
    `cena 2: gatilho indice 5000 is not a word of the transcript (0–${fixture.palavras.length - 1})`,
    'cena 4: gatilho word 20 is "palavra20", not "outra"',
  ]);
});

test('an insert may not start before its word is said, nor long after the word has ended', () => {
  const fixture = planejando();
  const out = checked(fixture, (plano) => {
    plano.cenas[1].gatilho = { indice: 40, palavra: 'palavra40' };
    plano.cenas[3].gatilho = { indice: 2, palavra: 'palavra2' };
  });
  assert.deepEqual(out.problemas.plano, [
    'cena 2: starts at 6.667 s, before "palavra40" is said (20 s)',
    'cena 4: starts at 20 s, after "palavra2" ended (1.4 s): an insert starts on its word',
  ]);
});

test('the shots must follow each other and last as long as the Narração, with no gap and no overlap', () => {
  const fixture = planejando();
  const out = checked(fixture, (plano) => {
    plano.cenas[2].inicio += 0.2;
    plano.cenas[5].fim -= 2;
    plano.cenas[8].fim = 59;
  });
  assert.deepEqual(out.problemas.plano, [
    'cena 3: starts at 13.533 s but the shot before it ends at 13.333 s: shots follow each other with no gap and no overlap',
    'cena 7: starts at 40 s but the shot before it ends at 38 s: shots follow each other with no gap and no overlap',
    'the shots end at 59 s but the Narração lasts 60 s: every second of it needs a shot',
  ]);
});

test('the shot list keeps to the shots per minute of the channel template', () => {
  const fixture = planejando();
  const slow = checked(fixture, (plano) => { plano.cenas = planoNarrado({ ...fixture, shots: 5 }).cenas; });
  assert.equal(slow.problemas.plano[0], "the shot list runs at 5 shots a minute; the channel's template asks for 9, within 20%");
  assert.equal(slow.ritmo.planosPorMinuto, 5);
});

const NOTHING_NEW = /^cena \d+: lasts 12 s with nothing new on screen, over the 8 s a viewer waits/;
const withLongShots = (edit = () => {}) => (plano, fixture) => {
  plano.cenas = planoNarrado({ ...fixture, shots: 5 }).cenas;
  plano.cenas.forEach(edit);
};
const longShotsOf = (fixture, edit, stamp) => checked(fixture, (plano) => {
  withLongShots(edit)(plano, fixture);
  Object.assign(plano, stamp);
}).problemas.plano.filter((problem) => /with nothing new on screen/.test(problem));

test('a shot over eight seconds is refused, unless it says what changes in it or is a clip', () => {
  const fixture = planejando();
  const refused = longShotsOf(fixture);
  assert.equal(refused.length, 5);
  assert.match(refused[0], NOTHING_NEW);
  assert.deepEqual(longShotsOf(fixture, (cena) => { cena.mudanca = 'a linha desenha o caminho da lava aos 4 s'; }), []);
  assert.deepEqual(longShotsOf(fixture, (cena) => { cena.tipo = 'animacao'; }), [], 'a 3D shot moves by itself');
  assert.deepEqual(longShotsOf(fixture, (cena) => { cena.ativo = 'ativos/mar.mp4'; }), []);
  const filmed = longShotsOf(fixture, (cena, index) => { if (index === 0) Object.assign(cena, { midia: 'video', registro: 'ilustracao' }); });
  assert.deepEqual(filmed.map((problem) => problem.split(':')[0]), ['cena 2', 'cena 3', 'cena 4', 'cena 5']);
  assert.equal(checked(fixture, (plano) => { plano.cenas[0].mudanca = 3; }).problemas.plano[0], 'cena 1: mudanca must say what changes on screen during the shot');
});

test('the eight seconds never stop a Plano approved before, nor a channel whose own template is slower', () => {
  assert.deepEqual(longShotsOf(planejando(), () => {}, { aprovadoEm: '2026-11-30T12:00:00.000Z' }), []);
  const slow = planejando({ kit: { canal: { template: { planosPorMinuto: 5, loudnessLufs: -16 } } } });
  assert.deepEqual(checked(slow, (plano) => withLongShots()(plano, slow)).problemas.plano, []);
  const almostNine = planejando({ kit: { canal: { template: { planosPorMinuto: 7, loudnessLufs: -16 } } } });
  assert.deepEqual(checked(almostNine, (plano) => { plano.cenas = planoNarrado({ ...almostNine, shots: 7 }).cenas; }).problemas.plano, []);
});

test('a picture asked for twice is an aviso of the Plano and refuses nothing, and a wrong reuse is refused', () => {
  const fixture = planejando();
  const out = checked(fixture);
  assert.equal(out.pronto.plano, true);
  assert.match(out.avisos[0], /^cena 2: asks for the same picture as shot 1/);
  const wrong = checked(fixture, (plano) => { plano.cenas[1].reaproveitamento = 2; });
  assert.deepEqual(wrong.problemas.plano, ['cena 2: reaproveitamento names shot 2, which does not come before this one']);
});

test('archive comes first: an archive shot names its source, an AI shot says why no record exists, a card its text', () => {
  const fixture = planejando();
  const out = checked(fixture, (plano) => {
    plano.cenas[0].fonte = 'flickr';
    plano.cenas[1].busca = '';
    plano.cenas[4].semRegistro = '';
    plano.cenas[6].texto = '';
    plano.cenas[7].tipo = 'camera';
    plano.cenas[8].ativo = '../fora.png';
  });
  assert.deepEqual(out.problemas.plano, [
    'cena 1: arquivo needs a fonte, one of: pexels, pixabay, nasa, wikimedia-commons, internet-archive, smithsonian, the-met, esa-eso, natural-earth, outra',
    'cena 2: arquivo needs the busca it was found with',
    'cena 5: ia needs semRegistro: why no archive record shows this scene, since archive comes first',
    'cena 7: cartao needs its texto',
    'cena 8: tipo "camera" is not a shot of a Narrado Vídeo (arquivo, ia, animacao, cartao, desenho, maquete)',
    'cena 9: ativo must be a file path inside the Vídeo folder',
  ]);
});

test('the Plano reports how its shots divide between archive, AI and cards', () => {
  const fixture = planejando();
  const out = checked(fixture);
  assert.deepEqual(out.mix, { arquivo: 0.78, ia: 0.11, cartao: 0.11 });
});

test('the Plano prices its AI images: 1K each, 2K only for the shot that asks for it', () => {
  const fixture = planejando();
  const drawn = (size) => ({ tipo: 'ia', semRegistro: 'nenhuma fotografia da cena sobreviveu', ...size });
  const out = checked(fixture, (plano) => {
    Object.assign(plano.cenas[0], drawn());
    Object.assign(plano.cenas[1], drawn({ tamanho: '1K' }));
    Object.assign(plano.cenas[2], drawn({ tamanho: '2K' }));
  });
  assert.deepEqual(out.problemas.plano, []);
  assert.deepEqual(out.imagensDeIa, { porTamanho: { '1K': 3, '2K': 1 }, usd: 0.1512 });
});

test('the size of an AI image is one the Plano may ask for, and only an ia shot has it', () => {
  const fixture = planejando();
  const out = checked(fixture, (plano) => {
    plano.cenas[0].tamanho = '2K';
    plano.cenas[4].tamanho = '4K';
  });
  assert.deepEqual(out.problemas.plano, [
    'cena 1: tamanho is the size of an AI image: only an ia shot has it',
    'cena 5: tamanho must be one of: 1K, 2K (1K when left out)',
  ]);
});

test('the Plano counts the shots that ask for real footage, of the event and as an illustration', () => {
  const fixture = planejando();
  const out = checked(fixture, (plano) => {
    Object.assign(plano.cenas[0], { midia: 'video', registro: 'acontecimento', pagina: 'https://commons.wikimedia.org/wiki/File:Vesuvius_1944.webm', gravadoEm: 'março de 1944' });
    Object.assign(plano.cenas[1], { midia: 'video', registro: 'ilustracao' });
    Object.assign(plano.cenas[2], { midia: 'imagem' });
  });
  assert.deepEqual(out.problemas.plano, []);
  assert.deepEqual(out.filmagens, { acontecimento: 1, ilustracao: 1 });
});

test('a shot that asks for a clip says whether it is the event or an illustration, and only an archive shot asks for one', () => {
  const fixture = planejando();
  const out = checked(fixture, (plano) => {
    plano.cenas[0].midia = 'video';
    plano.cenas[4].midia = 'video';
    plano.cenas[5].registro = 'ilustracao';
  });
  assert.deepEqual(out.problemas.plano, [
    'cena 1: a video shot needs its registro: acontecimento (footage of the event the words tell) or ilustracao (footage of the same kind of thing)',
    'cena 5: midia is about archive footage: only an arquivo shot has it',
    'cena 6: registro is about a clip: only a shot with midia video has it',
  ]);
});

test('the Plano is not checked before the Narração is locked, or once its file changed', () => {
  const unlocked = planejando();
  fs.rmSync(path.join(unlocked.video, 'narracao', 'narracao.json'));
  assert.equal(checked(unlocked).reason, 'narracao-not-locked');

  const changed = planejando();
  fs.appendFileSync(path.join(changed.video, 'narracao', 'narracao.wav'), 'x');
  assert.equal(checked(changed).reason, 'narracao-changed');
});

test('the Kit decides one Gate or two by the channel look, not by fields a Narrado Vídeo never uses', () => {
  const open = planejando();
  const separated = checked(open);
  assert.equal(separated.gate, 'separado');
  assert.deepEqual(separated.lacunasDoKit, ['canal.visual.estilo']);

  const defined = planejando({ kit: { canal: { visual: CHANNEL_LOOK.visual, template: { planosPorMinuto: 9, loudnessLufs: -16 } } } });
  const single = checked(defined);
  assert.equal(single.gate, 'unico');
  assert.deepEqual(single.lacunasDoKit, []);
});

test('approving the shot list and its Quadros at the single Gate moves the Vídeo to Construção', () => {
  const fixture = planejando({ kit: { canal: { visual: CHANNEL_LOOK.visual, template: { planosPorMinuto: 9, loudnessLufs: -16 } } } });
  assert.equal(checked(fixture).pronto.plano, true);
  const approved = run('aprovar-plano', fixture.dir, PROJETO, VIDEO, 'plano-e-quadros').out;
  assert.equal(approved.approved, true, JSON.stringify(approved));
  assert.equal(approved.status, 'Construção');
});

test('a shot list that breaks a rule is never approved', () => {
  const fixture = planejando({ kit: { canal: { visual: CHANNEL_LOOK.visual, template: { planosPorMinuto: 9, loudnessLufs: -16 } } } });
  checked(fixture, (plano) => { delete plano.cenas[0].gatilho; });
  const refused = run('aprovar-plano', fixture.dir, PROJETO, VIDEO, 'plano-e-quadros').out;
  assert.equal(refused.approved, false);
  assert.equal(refused.reason, 'not-ready');
});
