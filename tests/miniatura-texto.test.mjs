import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { cleanup, run } from './support/narrado.mjs';
import { filesUnder } from './support/files-under.mjs';
import {
  ART, ESCOLHA, PROJETO, VIDEO, chooseTopic, videoComEstilo,
} from './support/miniatura.mjs';
import { needsFfmpeg, tools } from './support/tools.mjs';

after(cleanup);

const REQUEST = {
  numero: 1, origem: 'gerada', arquivo: ART, layout: 'colagem', frase: 'Plínio viu tudo',
};

const miniatura = (dir, request, programs = [tools.ffmpeg, tools.ffprobe]) => run('miniatura', dir, PROJETO, VIDEO, JSON.stringify(request), ...programs);

function assertRefusedAndNothingLeft({ dir, video }, request, reason) {
  const before = filesUnder(video);
  const { out } = miniatura(dir, request);
  assert.equal(out.made, false, JSON.stringify(out));
  assert.equal(out.reason, reason, JSON.stringify(out));
  assert.deepEqual(filesUnder(video), before);
  assert.equal(fs.existsSync(path.join(video, 'entrega')), false);
  return out;
}

for (const [name, frase] of [
  ['one word', 'Pompeia'],
  ['five words', 'Pompeia caiu em um dia'],
  ['words that are only punctuation', '— !!!'],
]) {
  test(`a phrase of ${name} is refused as invalid-phrase and no file is left`, needsFfmpeg, () => {
    const out = assertRefusedAndNothingLeft(videoComEstilo(), { ...REQUEST, frase }, 'invalid-phrase');
    assert.match(out.message, /2 to 4 words/);
  });
}

test('a phrase that is not one line of text is refused as invalid-input', needsFfmpeg, () => {
  const fixture = videoComEstilo();
  assertRefusedAndNothingLeft(fixture, { ...REQUEST, frase: 'Plínio\nviu tudo' }, 'invalid-input');
  assertRefusedAndNothingLeft(fixture, { ...REQUEST, frase: 7 }, 'invalid-input');
});

test('a phrase equal to a title of the Aposta is refused, whatever its case, accents and punctuation, and no file is left', needsFfmpeg, () => {
  const fixture = videoComEstilo();
  const shortTitle = 'Quem avisou Pompeia';
  chooseTopic(fixture.dir, { ...ESCOLHA, aposta: { ...ESCOLHA.aposta, titulos: [shortTitle, ESCOLHA.aposta.titulos[1]] } });

  const out = assertRefusedAndNothingLeft(fixture, { ...REQUEST, frase: 'QUEM avisou, Pompéia!' }, 'phrase-equals-title');
  assert.equal(out.titulo, shortTitle);
});

test('a phrase equal to the title she recorded for the Vídeo, or to a title of its sheet, is refused', needsFfmpeg, () => {
  const fixture = videoComEstilo();
  assert.equal(run('registrar-video', fixture.dir, PROJETO, VIDEO, JSON.stringify({ titulo: 'Plínio viu tudo' })).out.recorded, true);
  assertRefusedAndNothingLeft(fixture, REQUEST, 'phrase-equals-title');

  const withSheet = videoComEstilo();
  fs.writeFileSync(path.join(withSheet.video, 'folha-de-publicacao.json'), JSON.stringify({ titulos: ['Um', 'Plínio viu tudo', 'Três'] }));
  assertRefusedAndNothingLeft(withSheet, REQUEST, 'phrase-equals-title');
});

test('a layout the Kit does not have is refused and names the layouts it has, and no file is left', needsFfmpeg, () => {
  const out = assertRefusedAndNothingLeft(videoComEstilo(), { ...REQUEST, layout: 'mapa' }, 'unknown-layout');
  assert.deepEqual(out.layouts, ['colagem']);
});

test('with a style in the Kit the layout and the phrase are both asked for', needsFfmpeg, () => {
  const fixture = videoComEstilo();
  const { layout, ...withoutLayout } = REQUEST;
  const { frase, ...withoutPhrase } = REQUEST;
  assertRefusedAndNothingLeft(fixture, withoutLayout, 'invalid-input');
  assertRefusedAndNothingLeft(fixture, withoutPhrase, 'invalid-input');
});

test('a layout and a phrase on a Kit with no style are refused, since that Kit takes thumbnails with no text', needsFfmpeg, () => {
  assertRefusedAndNothingLeft(videoComEstilo({ estilo: null }), REQUEST, 'no-thumbnail-style');
});

test('a style that was broken by hand in the Kit is refused with its problems, and no file is left', needsFfmpeg, () => {
  const fixture = videoComEstilo();
  const kitFile = path.join(fixture.dir, 'projetos', PROJETO, 'kit.json');
  const kit = JSON.parse(fs.readFileSync(kitFile, 'utf8'));
  kit.canal.miniatura.moldura = 0;
  fs.writeFileSync(kitFile, JSON.stringify(kit));

  const out = assertRefusedAndNothingLeft(fixture, REQUEST, 'invalid-style');
  assert.deepEqual(out.errors, ['canal.miniatura.moldura must be a whole number above 0']);
});

test('an Estúdio with no Remotion refuses the styled thumbnail as no-remotion and leaves no file', needsFfmpeg, () => {
  const out = assertRefusedAndNothingLeft(videoComEstilo(), REQUEST, 'no-remotion');
  assert.match(out.message, /Remotion/);
});
