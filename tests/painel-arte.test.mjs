import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { decodePng } from '../scripts/lib/png.mjs';
import { lookDigest } from '../scripts/compor-personagens.mjs';
import { HELPER, PERSONAS, nameOf } from '../plugin/estudio/scripts/lib/painel-personas.mjs';
import { PINNED_COMMIT, inputsDigestOf, standInCast, writePixelAgentsStandIn } from './support/pixel-agents-art.mjs';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const composer = path.join(repoRoot, 'scripts', 'compor-personagens.mjs');
const shipped = path.join(repoRoot, 'plugin', 'estudio', 'painel');
const temporaryFolders = [];

after(() => temporaryFolders.forEach((folder) => fs.rmSync(folder, { recursive: true, force: true })));

function workspace() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'estudio-arte-'));
  temporaryFolders.push(root);
  const files = writePixelAgentsStandIn(path.join(root, 'pixel-agents'));
  const manifestFile = path.join(root, 'vendor.json');
  fs.writeFileSync(manifestFile, JSON.stringify({ sources: [{ id: 'painel-art', sha: PINNED_COMMIT, inputsSha256: inputsDigestOf(files) }] }));
  return { root, files, manifestFile, source: path.join(root, 'pixel-agents'), castFile: path.join(root, 'elenco.json'), output: path.join(root, 'arte') };
}

function compose(space, cast = standInCast(), { output = space.output } = {}) {
  fs.writeFileSync(space.castFile, JSON.stringify(cast));
  return spawnSync(process.execPath, [composer, '--fonte', space.source, '--elenco', space.castFile, '--manifesto', space.manifestFile, '--saida', output], { encoding: 'utf8' });
}

const textOrBytes = (file) => (file.endsWith('.json') ? fs.readFileSync(file, 'utf8').replaceAll('\r\n', '\n') : fs.readFileSync(file));

function digestsOf(folder) {
  return Object.fromEntries(fs.readdirSync(folder, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => path.relative(folder, path.join(entry.parentPath, entry.name)).split(path.sep).join('/'))
    .sort()
    .map((relative) => [relative, createHash('sha256').update(textOrBytes(path.join(folder, relative))).digest('hex')]));
}

const pixelOf = (file, x, y) => {
  const { width, data } = decodePng(fs.readFileSync(file));
  return [...data.subarray((y * width + x) * 4, (y * width + x) * 4 + 4)];
};

const FRONT_ROW_Y = 6;
const BACK_ROW_Y = 32 + 6;

test('composing the same cast again gives the same images, byte for byte, in the same folder or in another', () => {
  const space = workspace();
  assert.equal(compose(space).status, 0);
  const first = digestsOf(space.output);
  assert.equal(compose(space).status, 0);
  assert.deepEqual(digestsOf(space.output), first);
  const elsewhere = path.join(space.root, 'outra-arte');
  assert.equal(compose(space, standInCast(), { output: elsewhere }).status, 0);
  assert.deepEqual(digestsOf(elsewhere), first);
  assert.deepEqual(Object.keys(first), ['arte.json', 'personagens/ajudante.png', 'personagens/diretor.png', 'personagens/finalizador.png', 'personagens/social-media.png', 'sala.png']);
});

test('each character wears what its look names, in every direction it is drawn', () => {
  const space = workspace();
  assert.equal(compose(space).status, 0);
  const diretor = path.join(space.output, 'personagens', 'diretor.png');
  const ajudante = path.join(space.output, 'personagens', 'ajudante.png');
  const socialMedia = path.join(space.output, 'personagens', 'social-media.png');
  for (const y of [FRONT_ROW_Y, BACK_ROW_Y]) {
    assert.deepEqual(pixelOf(diretor, 52, y), [0xaa, 0x00, 0x00, 255], 'a colourway swaps the gray of the top for its red');
    assert.deepEqual(pixelOf(diretor, 62, y), [0x00, 0x00, 0xaa, 255], 'a colourway swaps the gray of the pants for its blue');
    assert.deepEqual(pixelOf(diretor, 22, y), [0xff, 0xd0, 0xc0, 255], 'the skin takes its colourway');
    assert.deepEqual(pixelOf(socialMedia, 52, y), [0x3f, 0x9e, 0x5a, 255], 'a colour tints the gray of the top');
    assert.deepEqual(pixelOf(ajudante, 22, y), [0xaa, 0x55, 0x00, 255], 'a look with no skin keeps the art\'s own');
  }
  assert.deepEqual(pixelOf(socialMedia, 82, FRONT_ROW_Y), [0x70, 0x40, 0x20, 255], 'the glasses take their colourway');
  assert.deepEqual(pixelOf(socialMedia, 42, FRONT_ROW_Y), [0xc0, 0xc0, 0xc0, 255], 'earrings are seen over the hair from the front');
  assert.deepEqual(pixelOf(socialMedia, 42, BACK_ROW_Y), [0xb0, 0x4e, 0x26, 255], 'the hair hides the earrings from behind');
  assert.deepEqual(pixelOf(diretor, 82, FRONT_ROW_Y), [0, 0, 0, 0], 'a character without glasses leaves that place empty');
});

test('changing one look draws only that character again and records only its look anew', () => {
  const space = workspace();
  assert.equal(compose(space).status, 0);
  const before = digestsOf(space.output);
  const recordBefore = JSON.parse(fs.readFileSync(path.join(space.output, 'arte.json'), 'utf8'));
  const cast = standInCast();
  cast.personas['social-media'].look.top.color = '#cc3333';
  assert.equal(compose(space, cast).status, 0);
  const after = digestsOf(space.output);
  const changed = Object.keys(after).filter((name) => after[name] !== before[name]);
  assert.deepEqual(changed, ['arte.json', 'personagens/social-media.png']);
  const recordAfter = JSON.parse(fs.readFileSync(path.join(space.output, 'arte.json'), 'utf8'));
  const looksChanged = Object.keys(recordAfter.aparencias).filter((id) => recordAfter.aparencias[id] !== recordBefore.aparencias[id]);
  assert.deepEqual(looksChanged, ['social-media']);
  assert.deepEqual(pixelOf(path.join(space.output, 'personagens', 'social-media.png'), 52, FRONT_ROW_Y), [0xcc, 0x33, 0x33, 255]);
});

test('the record keeps the pinned commit, the sha256 of every image and the digest of every look', () => {
  const space = workspace();
  assert.equal(compose(space).status, 0);
  const record = JSON.parse(fs.readFileSync(path.join(space.output, 'arte.json'), 'utf8'));
  const { 'arte.json': _record, ...images } = digestsOf(space.output);
  assert.equal(record.origem.commit, PINNED_COMMIT);
  assert.equal(record.origem.inputsSha256, inputsDigestOf(space.files));
  assert.deepEqual(record.arquivos, images);
  assert.deepEqual(Object.keys(record.aparencias).sort(), ['ajudante', 'diretor', 'finalizador', 'social-media']);
  const cast = standInCast();
  assert.equal(record.aparencias['social-media'], lookDigest(cast.personas['social-media'].look));
  assert.notEqual(record.aparencias['social-media'], record.aparencias.finalizador);
});

test('a pixel-agents folder that is not the pinned commit is refused and nothing is written', () => {
  const space = workspace();
  fs.appendFileSync(path.join(space.source, 'core/src/characters/art/wardrobe.json'), ' ');
  const run = compose(space);
  assert.equal(run.status, 1);
  assert.match(run.stderr, /is not the pinned commit 0123456789abcdef0123456789abcdef01234567/);
  assert.equal(fs.existsSync(space.output), false);
});

test('a look that names a part the wardrobe does not have is refused with the persona it belongs to', () => {
  const space = workspace();
  const cast = standInCast();
  cast.personas['social-media'].look.hair.part = 'mullet';
  const run = compose(space, cast);
  assert.equal(run.status, 1);
  assert.match(run.stderr, /social-media: the wardrobe has no hair "mullet"/);
  assert.equal(fs.existsSync(space.output), false);
});

test('a look with a colour on art that only takes a colourway, or a colourway the part lacks, is refused', () => {
  const space = workspace();
  const colouredShades = standInCast();
  colouredShades.personas['social-media'].look.shades.color = '#aabbcc';
  delete colouredShades.personas['social-media'].look.shades.colorway;
  assert.match(compose(space, colouredShades).stderr, /social-media: glasses is not gray art, so it takes a colorway and no colour/);
  const missingColorway = standInCast();
  missingColorway.personas.finalizador.look.top.colorway = 'Neon';
  assert.match(compose(space, missingColorway).stderr, /finalizador: tshirt has no colorway "Neon"/);
});

test('a look that leaves the character without clothes is refused', () => {
  const space = workspace();
  const cast = standInCast();
  delete cast.diretor.look.pants;
  const run = compose(space, cast);
  assert.equal(run.status, 1);
  assert.match(run.stderr, /diretor: a character wears a full outfit or a top and pants/);
});

test('a persona id that could write outside the art folder is refused', () => {
  const space = workspace();
  const cast = standInCast();
  cast.personas['../fora'] = cast.personas.finalizador;
  const run = compose(space, cast);
  assert.equal(run.status, 1);
  assert.match(run.stderr, /"\.\.\/fora" is not an id a character can have/);
  assert.equal(fs.existsSync(space.output), false);
});

test('the image of a persona that left the cast is removed, and the others stay', () => {
  const space = workspace();
  assert.equal(compose(space).status, 0);
  const cast = standInCast();
  delete cast.personas.finalizador;
  assert.equal(compose(space, cast).status, 0);
  assert.deepEqual(fs.readdirSync(path.join(space.output, 'personagens')).sort(), ['ajudante.png', 'diretor.png', 'social-media.png']);
});

const SHEET_SIZE = { width: 128, height: 96 };
const shippedCast = JSON.parse(fs.readFileSync(path.join(shipped, 'elenco.json'), 'utf8'));
const shippedRecord = JSON.parse(fs.readFileSync(path.join(shipped, 'arte', 'arte.json'), 'utf8'));
const castedIds = ['diretor', 'ajudante', ...Object.keys(shippedCast.personas)];
const castEntryOf = (id) => (id === 'diretor' || id === 'ajudante' ? shippedCast[id] : shippedCast.personas[id]);

test('every shipped character is a sheet of 128 by 96 pixels with something drawn in its three rows', () => {
  for (const id of castedIds) {
    const { width, height, data } = decodePng(fs.readFileSync(path.join(shipped, 'arte', 'personagens', `${id}.png`)));
    assert.deepEqual({ width, height }, SHEET_SIZE, id);
    for (let row = 0; row < 3; row += 1) {
      const opaque = Array.from({ length: 32 * width }, (_, at) => data[((row * 32 * width) + at) * 4 + 3]).filter((alpha) => alpha > 0).length;
      assert.ok(opaque > 150, `${id}: row ${row} is drawn`);
    }
  }
});

test('the room pieces of the shipped picture lie inside it, and include the three a video studio needs', () => {
  const { width, height } = decodePng(fs.readFileSync(path.join(shipped, 'arte', shippedRecord.sala.imagem)));
  for (const [name, piece] of Object.entries(shippedRecord.sala.pecas)) {
    assert.ok(piece.x >= 0 && piece.y >= 0 && piece.x + piece.w <= width && piece.y + piece.h <= height, name);
  }
  for (const needed of ['camera', 'microfone', 'mesa-de-edicao']) assert.ok(shippedRecord.sala.pecas[needed], needed);
  for (const area of Object.keys(shippedCast.areas)) assert.ok(shippedRecord.sala.pecas[`piso-${area}`], `the floor of ${area}`);
});

test('the shipped images were composed from the looks the table holds now', () => {
  assert.deepEqual(Object.keys(shippedRecord.aparencias).sort(), [...castedIds].sort());
  for (const id of castedIds) {
    assert.equal(shippedRecord.aparencias[id], lookDigest(castEntryOf(id).look), `${id}: run node scripts/compor-personagens.mjs after changing a look`);
  }
});

test('the eight Críticos work in the room of the Críticos and nobody else does', () => {
  const critics = ['qc-tecnico', 'guardiao-da-marca', 'revisor-de-plataforma', 'verificador-de-fatos', 'critico-de-roteiro', 'critico-do-espectador', 'critico-de-3d', 'critico-de-ficcao'];
  const inTheRoom = Object.entries(shippedCast.personas).filter(([, entry]) => entry.area === 'criticos').map(([id]) => id);
  assert.deepEqual(inTheRoom.sort(), critics.sort());
});

test('every persona has a look of its own, so a character is recognised without reading its name', () => {
  const looks = castedIds.map((id) => lookDigest(castEntryOf(id).look));
  assert.equal(new Set(looks).size, castedIds.length);
});

test('the Painel shows the names of the table, and the sentences of the Painel are written for the personas the table holds', () => {
  assert.deepEqual(Object.keys(PERSONAS).filter((id) => id !== HELPER).sort(), Object.keys(shippedCast.personas).sort());
  for (const [id, entry] of Object.entries(shippedCast.personas)) assert.equal(nameOf(id), entry.name, id);
  assert.equal(nameOf('eclipse'), shippedCast.ajudante.name, 'a worker that is no persona of the studio is the plain helper');
  assert.equal(nameOf('constructor'), shippedCast.ajudante.name);
});

const upstream = process.env.PIXEL_AGENTS_DIR;
const needsUpstream = upstream && fs.existsSync(upstream) ? {} : { skip: 'PIXEL_AGENTS_DIR is not set to a folder of pixel-agents at the pinned commit' };

test('composing the shipped cast from pixel-agents at the pinned commit gives the shipped images, byte for byte', needsUpstream, () => {
  const output = fs.mkdtempSync(path.join(os.tmpdir(), 'estudio-arte-real-'));
  temporaryFolders.push(output);
  const run = spawnSync(process.execPath, [composer, '--fonte', upstream, '--saida', output], { encoding: 'utf8' });
  assert.equal(run.status, 0, run.stderr);
  assert.deepEqual(digestsOf(output), digestsOf(path.join(shipped, 'arte')));
});
