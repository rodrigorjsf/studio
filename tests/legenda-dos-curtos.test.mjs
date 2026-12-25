import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { captionBandOf, captionProblem, unreadableCaptions } from '../plugin/estudio/scripts/lib/legenda-legivel.mjs';
import { contrastRatio, defaultKit, kitOfShort } from '../plugin/estudio/scripts/lib/kit.mjs';
import { PROJETO, VIDEO } from './support/construcao.mjs';
import {
  FROM, SHORT, TO, folderOf, longVideo, novoCurto, readJsonFile, stretchOf,
} from './support/curto.mjs';
import { cleanup, run } from './support/narrado.mjs';

after(cleanup);

const STUDIO_STYLE = {
  ativas: true, fonte: 'titulo', tamanho: 104, cor: '#FFFFFF', destaque: '#FFD700', caixaAlta: true, contorno: '#000000',
};
const captionsOf = (dir, video) => readJsonFile(path.join(folderOf(dir, video), 'kit.json')).legendas;
const pick = (object, keys) => Object.fromEntries(keys.map((key) => [key, object[key]]));
const editKit = (dir, legendas) => run('editar-kit', dir, PROJETO, JSON.stringify({ legendas })).out;

test('a Short gets the studio\'s caption style, readable on a phone, whatever the captions of the long Vídeo are', () => {
  const { dir, palavras } = longVideo({ kit: { legendas: { ativas: false, destaque: '#B3261E', posicao: 'superior' } } });
  const created = novoCurto(dir, SHORT, stretchOf(palavras, FROM, TO));
  assert.equal(created.created, true, JSON.stringify(created));
  assert.equal(created.legendas, 'estudio');
  assert.deepEqual(pick(captionsOf(dir, SHORT), Object.keys(STUDIO_STYLE)), STUDIO_STYLE);
  assert.equal(captionsOf(dir, SHORT).posicao, 'superior', 'where the captions sit stays the Kit\'s');
  assert.equal('curtos' in captionsOf(dir, SHORT), false);
});

test('the Kit changes the captions of its Shorts field by field, or keeps those of the long Vídeo', () => {
  const kit = defaultKit('narrado');
  const changed = kitOfShort({ ...kit, legendas: { ...kit.legendas, curtos: { destaque: '#00E5FF', tamanho: 90 } } });
  assert.deepEqual([changed.legendas, changed.kit.legendas.destaque, changed.kit.legendas.tamanho, changed.kit.legendas.caixaAlta], ['kit', '#00E5FF', 90, true]);
  const kept = kitOfShort({ ...kit, legendas: { ...kit.legendas, curtos: null } });
  assert.equal(kept.legendas, 'video-longo');
  assert.deepEqual(kept.kit.legendas, kit.legendas);
});

test('a Short that follows the Projeto\'s newer Kit takes the Short captions of that Kit, not those of its long Vídeos', () => {
  const { dir, palavras } = longVideo();
  assert.equal(novoCurto(dir, SHORT, stretchOf(palavras, FROM, TO)).created, true);
  assert.equal(editKit(dir, { cor: '#EEEEEE', curtos: { destaque: '#00E5FF' } }).edited, true);
  assert.equal(captionsOf(dir, SHORT).destaque, '#FFD700', 'a Short keeps the Kit it started with');
  assert.equal(run('atualizar-kit-video', dir, PROJETO, SHORT).out.updated, true);
  assert.deepEqual([captionsOf(dir, SHORT).destaque, captionsOf(dir, SHORT).tamanho], ['#00E5FF', 104]);
  assert.equal(run('atualizar-kit-video', dir, PROJETO, VIDEO).out.updated, true);
  assert.deepEqual([captionsOf(dir, VIDEO).cor, captionsOf(dir, VIDEO).curtos], ['#EEEEEE', { destaque: '#00E5FF' }]);
});

test('the Kit refuses an outline its captions cannot be read against, in the long Vídeo and in the Shorts', () => {
  const { dir } = longVideo();
  assert.deepEqual(editKit(dir, { contorno: '#EEEEEE' }).errors, [
    'legendas.contorno (#EEEEEE) and cor (#FFFFFF) have less than 3:1 contrast: the outline would not make the captions readable',
    'legendas.contorno (#EEEEEE) and destaque (#FFD400) have less than 3:1 contrast: the outline would not make the captions readable',
  ]);
  assert.deepEqual(editKit(dir, { curtos: { destaque: '#701812' } }).errors, [
    'legendas.curtos.contorno (#000000) and destaque (#701812) have less than 3:1 contrast: the outline would not make the captions readable',
  ]);
  assert.deepEqual(editKit(dir, { curtos: { tamanho: 20, brilho: 1 } }).errors, ['legendas.curtos.tamanho must be at least 40 (px on the frame\'s short side at 1080 px, in every Formato)']);
  assert.deepEqual(editKit(dir, { contorno: 'preto' }).errors, ['legendas.contorno must be a color like "#1A2B3C"']);
  assert.equal(editKit(dir, { estilo: 'simples', destaque: '#701812', contorno: '#000000' }).edited, true, 'a highlight the style never draws does not refuse the outline');
  assert.equal(editKit(dir, { contorno: null, curtos: null }).edited, true);
});

const solid = (size, gray) => Buffer.alloc(size.width * size.height * 3, gray);

test('captions with no outline are held against the picture behind them, in the band where they are written', () => {
  const size = { width: 54, height: 96 };
  const kit = { legendas: { ativas: true, estilo: 'palavra-destacada', tamanho: 56, cor: '#FFFFFF', destaque: '#B3261E', posicao: 'inferior' } };
  const band = captionBandOf(kit, size);
  assert.ok(band.top > size.height * 0.68 && band.bottom <= size.height * 0.79, JSON.stringify(band));
  const over = (gray) => unreadableCaptions(kit, solid(size, gray), size).map(({ campo }) => campo);
  assert.deepEqual([over(0x10), over(0x60), over(0xF0)], [['destaque'], ['destaque'], ['cor']]);
  assert.deepEqual(unreadableCaptions({ legendas: { ...kit.legendas, estilo: 'simples' } }, solid(size, 0x60), size), [], 'a highlight the style never draws is not judged');
  const brightAbove = solid(size, 0x20);
  brightAbove.fill(0xF0, 0, size.width * band.top * 3);
  assert.deepEqual(unreadableCaptions({ legendas: { ...kit.legendas, destaque: '#FFD700' } }, brightAbove, size), [], 'only the band behind the words counts');
  assert.match(captionProblem([{ cena: 1, ilegiveis: [] }, { cena: 4, ilegiveis: unreadableCaptions(kit, solid(size, 0x60), size) }]), /^the captions have less than 3:1 contrast with the picture behind them, and the Kit draws no outline \(legendas\.contorno\): scene 4 \(destaque #B3261E 1(\.\d)?:1\)$/);
  assert.equal(captionProblem([{ cena: 1, ilegiveis: [] }]), null);
});

test('the default Kit of a Narrado Projeto has captions readable over any picture, and a Gravado one keeps the captions it had', () => {
  const { legendas } = defaultKit('narrado');
  for (const cor of [legendas.cor, legendas.destaque]) assert.ok(contrastRatio(cor, legendas.contorno) >= 3);
  assert.equal(defaultKit('gravado').legendas.contorno, undefined);
});
