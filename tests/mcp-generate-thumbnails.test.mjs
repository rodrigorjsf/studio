import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { callTool, openSession, startProvider } from './support/mcp-session.mjs';
import { SERVICE_ACCESS, environmentOf } from './support/service-access.mjs';
import { IMAGE_MODEL, PNG_BYTES, imageAnswer, providerImaging } from './support/fake-images.mjs';

const temporaryFolders = [];
after(() => {
  temporaryFolders.forEach((folder) => fs.rmSync(folder, { recursive: true, force: true }));
});

const newVideoFolder = () => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'estudio-miniaturas-'));
  temporaryFolders.push(folder);
  return folder;
};

const GOOD_KEY = 'good-key-123';
const SECRET = 'sk-never-leak-THIS-0123456789';
const GEMINI = SERVICE_ACCESS.gemini;
const NO_TEXT_CLAUSE = 'Absolutely no text, no letters, no numbers, no logos, no watermark.';
const STYLE = 'Dark cinematic, film grain, teal and amber palette.';

const VARIANTS = [
  { prompt: 'A lone lighthouse keeper on a cliff at dusk, back to the camera, a storm rising', shows: 'invented-figure', fileName: 'miniatura-1.jpg' },
  { prompt: 'A coastal town below a huge dark cloud, red sky over the water', shows: 'place', fileName: 'miniatura-2.jpg' },
  { prompt: 'A crowd of villagers running along a pier at night', shows: 'crowd', fileName: 'miniatura-3.jpg' },
];

const resultOf = (result) => JSON.parse(result.content[0].text);
const refusalOf = (result) => ({ reason: result.structuredContent.reason, message: result.content[0].text, details: result.structuredContent });

async function thumbnailsWith(args = {}, { key = GOOD_KEY, providerKey = GOOD_KEY } = {}) {
  const provider = await providerImaging(providerKey);
  const { server } = await openSession(environmentOf(GEMINI, key, provider.url));
  const folder = newVideoFolder();
  const result = await callTool(server, 'generate_thumbnails', { variants: VARIANTS, folder, style: STYLE, ...args });
  return { result, provider, server, folder };
}

test('three variants become three images in the gerados folder of the Vídeo, and their paths come back', async () => {
  const { result, folder } = await thumbnailsWith();

  const answer = resultOf(result);
  assert.notEqual(result.isError, true);
  assert.equal(answer.ok, true);
  assert.deepEqual(answer.images.map((image) => image.relativePath), ['gerados/miniatura-1.jpg', 'gerados/miniatura-2.jpg', 'gerados/miniatura-3.jpg']);
  assert.deepEqual(answer.images.map((image) => image.path), VARIANTS.map(({ fileName }) => path.join(folder, 'gerados', fileName)));
  for (const image of answer.images) assert.deepEqual(fs.readFileSync(image.path), PNG_BYTES);
  assert.deepEqual(fs.readdirSync(path.join(folder, 'gerados')).sort(), VARIANTS.map(({ fileName }) => fileName));
});

test('each image is asked of the Gemini API in the 16:9 frame at 1K as a JPEG, with the Kit style and the clause that forbids text', async () => {
  const { provider } = await thumbnailsWith();

  assert.equal(provider.heardRequests.length, 3);
  provider.heardRequests.forEach(({ headers, body }, index) => {
    assert.equal(headers['x-goog-api-key'], GOOD_KEY);
    assert.equal(body.model, IMAGE_MODEL);
    assert.deepEqual(body.response_format, { type: 'image', mime_type: 'image/jpeg', aspect_ratio: '16:9', image_size: '1K' });
    const [prompt] = body.input;
    assert.ok(prompt.text.startsWith(VARIANTS[index].prompt));
    assert.ok(prompt.text.includes(STYLE));
    assert.ok(prompt.text.endsWith(NO_TEXT_CLAUSE));
  });
});

test('the cost of the three images is added up and priced at the Gemini API list price for the size', async () => {
  const { result } = await thumbnailsWith();

  const { cost, images } = resultOf(result);
  assert.equal(cost.usd, 0.1008);
  assert.equal(cost.currency, 'USD');
  assert.match(cost.priceDate, /^\d{4}-\d{2}-\d{2}$/);
  assert.deepEqual(images.map((image) => image.cost.usd), [0.0336, 0.0336, 0.0336]);
});

test('one or two variants are accepted, because the others may be a treated archive photo', async () => {
  const { result, provider } = await thumbnailsWith({ variants: [VARIANTS[1]] });

  assert.equal(resultOf(result).images.length, 1);
  assert.equal(provider.heardRequests.length, 1);
  assert.equal(resultOf(result).cost.usd, 0.0336);
});

test('the Kit\'s reference images go to the model after each prompt', async () => {
  const folder = newVideoFolder();
  const reference = path.join(folder, 'ancora.png');
  fs.writeFileSync(reference, PNG_BYTES);

  const { provider } = await thumbnailsWith({ references: [reference] });

  for (const { body } of provider.heardRequests) {
    assert.deepEqual(body.input.slice(1), [{ type: 'image', mime_type: 'image/png', data: PNG_BYTES.toString('base64') }]);
  }
});

test('the tool list prices the size and says at most three variants are made', async () => {
  const { server } = await openSession({});

  const { result } = await server.request('tools/list', {});

  const tool = result.tools.find(({ name }) => name === 'generate_thumbnails');
  assert.equal(tool.inputSchema.properties.variants.maxItems, 3);
  assert.equal(tool.inputSchema.properties.variants.minItems, 1);
  assert.match(tool.description, /1K 0\.0336 USD/);
});

async function assertRefusedBeforeAnyCall(args, reason = 'forbidden') {
  const { result, provider, folder } = await thumbnailsWith(args);

  assert.equal(result.isError, true);
  assert.equal(refusalOf(result).reason, reason);
  assert.equal(provider.heardRequests.length, 0);
  assert.deepEqual(fs.readdirSync(folder), []);
  return refusalOf(result);
}

test('a variant of the face of a real person is refused, naming the variant and pointing to the treated archive photo, and nobody is called', async () => {
  const refusal = await assertRefusedBeforeAnyCall({ variants: [VARIANTS[0], { ...VARIANTS[1], shows: 'real-person' }, VARIANTS[2]] });

  assert.match(refusal.message, /Variant 2/);
  assert.match(refusal.message, /miniatura/);
  assert.match(refusal.message, /archive photograph/);
});

test('a variant that reads as a document is refused before the variants ahead of it are paid for', async () => {
  const refusal = await assertRefusedBeforeAnyCall({ variants: [VARIANTS[0], VARIANTS[1], { ...VARIANTS[2], prompt: 'The front page of a newspaper announcing the flood' }] });

  assert.match(refusal.message, /Variant 3/);
  assert.equal(refusal.details.matched, 'front page');
});

for (const [label, variants] of [
  ['no variant', []],
  ['four variants', [...VARIANTS, { ...VARIANTS[0], prompt: 'Another scene', fileName: 'miniatura-4.jpg' }]],
  ['variants that is not a list', 'three'],
  ['two variants with the same file name', [VARIANTS[0], { ...VARIANTS[1], fileName: VARIANTS[0].fileName }]],
  ['two variants with the same prompt', [VARIANTS[0], { ...VARIANTS[1], prompt: ` ${VARIANTS[0].prompt.toUpperCase()} ` }]],
  ['a file name that is not a JPEG', [{ ...VARIANTS[0], fileName: 'miniatura-1.png' }]],
  ['a file name with a folder in it', [{ ...VARIANTS[0], fileName: '../miniatura-1.jpg' }]],
  ['a variant without what it shows', [{ prompt: VARIANTS[0].prompt, fileName: 'miniatura-1.jpg' }]],
]) {
  test(`${label} is refused and nobody is called`, async () => {
    await assertRefusedBeforeAnyCall({ variants }, 'invalid');
  });
}

test('a file that already exists in gerados refuses the whole batch before anyone is called', async () => {
  const folder = newVideoFolder();
  fs.mkdirSync(path.join(folder, 'gerados'));
  fs.writeFileSync(path.join(folder, 'gerados', 'miniatura-3.jpg'), 'já existe');

  const { result, provider } = await thumbnailsWith({ folder });

  assert.equal(result.isError, true);
  assert.equal(refusalOf(result).reason, 'exists');
  assert.equal(provider.heardRequests.length, 0);
  assert.deepEqual(fs.readdirSync(path.join(folder, 'gerados')), ['miniatura-3.jpg']);
});

test('a provider that fails on the second image keeps the first and says which files were made', async () => {
  let calls = 0;
  const provider = await startProvider((request, response) => {
    calls += 1;
    if (calls === 2) {
      response.writeHead(503, { 'content-type': 'application/json' });
      response.end(JSON.stringify({ error: 'busy' }));
      return;
    }
    response.writeHead(200, { 'content-type': 'application/json' });
    response.end(JSON.stringify(imageAnswer()));
  });
  const { server } = await openSession(environmentOf(GEMINI, GOOD_KEY, provider.url));
  const folder = newVideoFolder();

  const result = await callTool(server, 'generate_thumbnails', { variants: VARIANTS, folder });

  assert.equal(result.isError, true);
  assert.equal(refusalOf(result).reason, 'unexpected');
  assert.deepEqual(refusalOf(result).details.feitas, ['gerados/miniatura-1.jpg']);
  assert.match(refusalOf(result).message, /miniatura-1\.jpg/);
  assert.deepEqual(fs.readdirSync(path.join(folder, 'gerados')), ['miniatura-1.jpg']);
});

test('without a Gemini key the answer is the plain refusal "missing" and nothing is written', async () => {
  const { server } = await openSession({});
  const folder = newVideoFolder();

  const result = await callTool(server, 'generate_thumbnails', { variants: VARIANTS, folder });

  assert.equal(refusalOf(result).reason, 'missing');
  assert.equal(fs.existsSync(path.join(folder, 'gerados')), false);
});

test('a key the provider accepts is never in the result, the images or the output', async () => {
  const { result, server, folder } = await thumbnailsWith({}, { key: SECRET, providerKey: SECRET });

  await server.stop();
  assert.ok(!JSON.stringify(result).includes(SECRET));
  assert.ok(!server.output().stdout.includes(SECRET));
  assert.equal(server.output().stderr, '');
  fs.readdirSync(path.join(folder, 'gerados')).forEach((name) => assert.ok(!fs.readFileSync(path.join(folder, 'gerados', name)).includes(SECRET)));
});
