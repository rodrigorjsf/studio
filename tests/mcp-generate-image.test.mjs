import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { callTool, openSession, startProvider } from './support/mcp-session.mjs';
import { SERVICE_ACCESS, environmentOf } from './support/service-access.mjs';
import {
  IMAGE_MODEL, PNG_BYTES, imageAnswer, providerImaging, refusalOf, resultOf, videoFolderFactory,
} from './support/fake-images.mjs';

const newVideoFolder = videoFolderFactory('estudio-imagem-');

const GOOD_KEY = 'good-key-123';
const SECRET = 'sk-never-leak-THIS-0123456789';
const GEMINI = SERVICE_ACCESS.gemini;
const PROMPT = 'A lighthouse on a cliff at dusk, waves breaking below';
// What every image request carries beside its scene.
const FACTS = { era: 'today', people: 0 };
const NO_TEXT_CLAUSE = 'Absolutely no text, no letters, no numbers, no logos, no watermark.';


async function generateWith(args = {}, { key = GOOD_KEY, providerKey = GOOD_KEY, answer, extraEnvironment = {} } = {}) {
  const provider = await providerImaging(providerKey, { answer });
  const { server } = await openSession({ ...environmentOf(GEMINI, key, provider.url), ...extraEnvironment });
  const folder = newVideoFolder();
  const result = await callTool(server, 'generate_image', {
    prompt: PROMPT, shows: 'place', ...FACTS, folder, fileName: '01_farol.jpg', ...args,
  });
  return { result, provider, server, folder };
}

test('an image is written into the gerados folder of the Vídeo, and its path comes back', async () => {
  const { result, folder } = await generateWith();

  const image = resultOf(result);
  assert.notEqual(result.isError, true);
  assert.equal(image.ok, true);
  assert.equal(image.path, path.join(folder, 'gerados', '01_farol.jpg'));
  assert.equal(image.relativePath, 'gerados/01_farol.jpg');
  assert.deepEqual(fs.readFileSync(image.path), PNG_BYTES);
  assert.deepEqual(fs.readdirSync(path.join(folder, 'gerados')), ['01_farol.jpg']);
  assert.equal(image.bytes, PNG_BYTES.length);
});

test('the Gemini API is asked for one image of the 16:9 frame at 1K, with the key in the header', async () => {
  const { provider } = await generateWith();

  assert.equal(provider.heardRequests.length, 1);
  const [{ headers, body }] = provider.heardRequests;
  assert.equal(headers['x-goog-api-key'], GOOD_KEY);
  assert.equal(body.model, IMAGE_MODEL);
  assert.deepEqual(body.response_format, { type: 'image', mime_type: 'image/jpeg', aspect_ratio: '16:9', image_size: '1K' });
});

test('the frame and the size the caller asks for are the ones the API is asked for', async () => {
  const { provider, result } = await generateWith({ aspectRatio: '9:16', imageSize: '1K' });

  assert.deepEqual(provider.heardRequests[0].body.response_format, { type: 'image', mime_type: 'image/jpeg', aspect_ratio: '9:16', image_size: '1K' });
  assert.equal(resultOf(result).aspectRatio, '9:16');
  assert.equal(resultOf(result).imageSize, '1K');
});

test('the prompt goes with the Kit\'s style and a clause that forbids text in the image', async () => {
  const { provider } = await generateWith({ style: 'Dark cinematic, film grain, teal and amber palette.' });

  const [prompt] = provider.heardRequests[0].body.input;
  assert.equal(prompt.type, 'text');
  assert.ok(prompt.text.startsWith(PROMPT));
  assert.ok(prompt.text.includes('Dark cinematic, film grain, teal and amber palette.'));
  assert.ok(prompt.text.endsWith(NO_TEXT_CLAUSE));
});

test('the clause that forbids text is there even when the caller gives no style', async () => {
  const { provider } = await generateWith();

  assert.ok(provider.heardRequests[0].body.input[0].text.endsWith(NO_TEXT_CLAUSE));
});

test('the Kit\'s reference images go to the model after the prompt, in order', async () => {
  const folder = newVideoFolder();
  const first = path.join(folder, 'ancora-1.png');
  const second = path.join(folder, 'ancora-2.jpg');
  fs.writeFileSync(first, PNG_BYTES);
  fs.writeFileSync(second, Buffer.from('jpeg bytes'));

  const { provider } = await generateWith({ references: [first, second] });

  const [, ...references] = provider.heardRequests[0].body.input;
  assert.deepEqual(references, [
    { type: 'image', mime_type: 'image/png', data: PNG_BYTES.toString('base64') },
    { type: 'image', mime_type: 'image/jpeg', data: Buffer.from('jpeg bytes').toString('base64') },
  ]);
});

for (const [imageSize, usd] of [['1K', 0.0336], ['2K', 0.0504], ['4K', 0.113]]) {
  test(`a ${imageSize} image reports its cost in dollars at the Gemini API list price`, async () => {
    const { result } = await generateWith({ imageSize });

    const { cost } = resultOf(result);
    assert.equal(cost.usd, usd);
    assert.equal(cost.currency, 'USD');
    assert.match(cost.priceDate, /^\d{4}-\d{2}-\d{2}$/);
    assert.ok(cost.basis.length > 0);
  });
}

test('the tool list prices each size with its date, so an estimate needs no call', async () => {
  const { server } = await openSession({});

  const { result } = await server.request('tools/list', {});

  const { description } = result.tools.find((tool) => tool.name === 'generate_image').inputSchema.properties.imageSize;
  for (const [imageSize, usd] of [['1K', 0.0336], ['2K', 0.0504], ['4K', 0.113]]) {
    assert.ok(description.includes(`${imageSize} ${usd} USD`), description);
  }
  assert.match(description, /\d{4}-\d{2}-\d{2}/);
});

test('a second image with the same file name is refused before the provider is called', async () => {
  const { server, provider, folder } = await generateWith();

  const again = await callTool(server, 'generate_image', {
    prompt: PROMPT, shows: 'place', ...FACTS, folder, fileName: '01_farol.jpg',
  });

  assert.equal(again.isError, true);
  assert.equal(refusalOf(again).reason, 'exists');
  assert.equal(provider.heardRequests.length, 1);
});

test('a Vídeo folder whose gerados is a file is refused before anyone is called, naming the path', async () => {
  const folder = newVideoFolder();
  fs.writeFileSync(path.join(folder, 'gerados'), 'not a folder');

  const { result, provider } = await generateWith({ folder });

  assert.equal(result.isError, true);
  assert.equal(refusalOf(result).reason, 'unwritable');
  assert.ok(refusalOf(result).message.includes(path.join(folder, 'gerados')), refusalOf(result).message);
  assert.equal(provider.heardRequests.length, 0);
});

const runsAsRoot = process.getuid?.() === 0;
const needsUnreadableFiles = runsAsRoot ? { skip: 'root reads every file: needs another user' } : {};

test('a reference image that cannot be read is refused, naming the file', needsUnreadableFiles, async () => {
  const folder = newVideoFolder();
  const reference = path.join(folder, 'ancora.png');
  fs.writeFileSync(reference, PNG_BYTES);
  fs.chmodSync(reference, 0o000);

  const { result, provider } = await generateWith({ folder, references: [reference] });

  fs.chmodSync(reference, 0o644);
  assert.equal(result.isError, true);
  assert.equal(refusalOf(result).reason, 'invalid');
  assert.ok(refusalOf(result).message.includes(reference), refusalOf(result).message);
  assert.equal(provider.heardRequests.length, 0);
});

test('a key the provider accepts is never in the result, the image or the output', async () => {
  const { result, server, folder } = await generateWith({}, { key: SECRET, providerKey: SECRET });

  await server.stop();
  assert.ok(!JSON.stringify(result).includes(SECRET));
  assert.ok(!server.output().stdout.includes(SECRET));
  assert.equal(server.output().stderr, '');
  fs.readdirSync(path.join(folder, 'gerados')).forEach((name) => assert.ok(!fs.readFileSync(path.join(folder, 'gerados', name)).includes(SECRET)));
});

async function assertForbidden(args) {
  const { result, provider, folder } = await generateWith(args);

  assert.equal(result.isError, true);
  assert.equal(refusalOf(result).reason, 'forbidden');
  assert.match(refusalOf(result).message, /archive|real/i);
  assert.equal(provider.heardRequests.length, 0);
  assert.deepEqual(fs.readdirSync(folder), []);
}

test('an image of a document is refused, and nobody is called', async () => {
  await assertForbidden({ shows: 'document' });
});

test('an image of the face of a real person is refused, and nobody is called', async () => {
  await assertForbidden({ shows: 'real-person' });
});

for (const prompt of [
  'The front page of a newspaper announcing the flood',
  'A telegram from the captain, typed on yellow paper',
  'A scanned passport of the engineer',
  'A handwritten letter on the desk',
  'A manchete de jornal sobre o naufrágio',
  'Uma certidão de óbito sobre a mesa',
]) {
  test(`a prompt asking for a document is refused: ${prompt}`, async () => {
    await assertForbidden({ prompt });
  });
}

test('a prompt refused as a document names the words that read as one, so the prompt can be rephrased', async () => {
  const { result } = await generateWith({ prompt: 'The front page of a newspaper announcing the flood' });

  assert.equal(refusalOf(result).reason, 'forbidden');
  assert.equal(result.structuredContent.matched, 'front page');
  assert.match(refusalOf(result).message, /"front page"/);
});

test('a scene with no document in it is not mistaken for one', async () => {
  const { result } = await generateWith({ prompt: 'A fisherman mending a net on the dock at dawn', shows: 'scene', people: 1 });

  assert.equal(resultOf(result).ok, true);
});

test('what the image shows must be named', async () => {
  const { result, provider } = await generateWith({ shows: undefined });

  assert.equal(result.isError, true);
  assert.equal(refusalOf(result).reason, 'invalid');
  assert.equal(provider.heardRequests.length, 0);
});

for (const [label, args] of [
  ['an empty prompt', { prompt: '  ' }],
  ['a Vídeo folder that is not absolute', { folder: 'relative/folder' }],
  ['a Vídeo folder that does not exist', { folder: path.join(os.tmpdir(), 'estudio-imagem-nao-existe') }],
  ['a file name with a folder in it', { fileName: '../fora.jpg' }],
  ['a PNG file name, which the image model cannot draw', { fileName: '01_farol.png' }],
  ['a file name that is not an image', { fileName: 'farol.txt' }],
  ['a frame the model does not draw', { aspectRatio: '7:5' }],
  ['a size the model does not draw', { imageSize: '8K' }],
  ['a reference image that is not there', { references: ['/nao/existe/ancora.png'] }],
  ['a reference that is not an image file', { references: [import.meta.filename] }],
]) {
  test(`${label} is refused and nobody is called`, async () => {
    const { result, provider } = await generateWith(args);

    assert.equal(result.isError, true);
    assert.equal(refusalOf(result).reason, 'invalid');
    assert.equal(provider.heardRequests.length, 0);
  });
}

test('more than fourteen reference images are refused, the most the model takes', async () => {
  const folder = newVideoFolder();
  const references = Array.from({ length: 15 }, (_, index) => {
    const file = path.join(folder, `ancora-${index}.png`);
    fs.writeFileSync(file, PNG_BYTES);
    return file;
  });

  const { result, provider } = await generateWith({ references });

  assert.equal(result.isError, true);
  assert.equal(refusalOf(result).reason, 'invalid');
  assert.equal(provider.heardRequests.length, 0);
});

const answeringWith = (status) => (request, response) => {
  response.writeHead(status, { 'content-type': 'application/json' });
  response.end(JSON.stringify({ error: `trouble with key ${request.headers['x-goog-api-key']}` }));
};

async function generateAgainst(respond, extraEnvironment = {}) {
  const provider = await startProvider(respond);
  const { server } = await openSession({ ...environmentOf(GEMINI, SECRET, provider.url), ...extraEnvironment });
  const folder = newVideoFolder();
  const result = await callTool(server, 'generate_image', {
    prompt: PROMPT, shows: 'place', ...FACTS, folder, fileName: '01_farol.jpg',
  });
  return { result, server, folder };
}

function assertPlainRefusal({ result, server, folder }, reason) {
  assert.equal(result.isError, true);
  assert.equal(refusalOf(result).reason, reason);
  assert.ok(refusalOf(result).message.length > 0);
  assert.ok(!JSON.stringify(result).includes(SECRET), 'the refusal carries the key');
  assert.ok(!server.output().stdout.includes(SECRET));
  assert.equal(server.output().stderr, '');
  assert.deepEqual(fs.readdirSync(folder), []);
}

for (const [status, reason] of [[400, 'rejected'], [401, 'rejected'], [403, 'rejected'], [429, 'limited'], [503, 'unexpected']]) {
  test(`HTTP ${status} is a refusal with the reason "${reason}", never holds the key and writes nothing`, async () => {
    // A 429 the body does not classify waits once, then tries 2.1 once (#223): the wait is scaled away here.
    assertPlainRefusal(await generateAgainst(answeringWith(status), { ESTUDIO_LIMIT_WAIT_SCALE: '0' }), reason);
  });
}

test('a refused request carries the provider\'s own reason, with the key masked', async () => {
  const reason = 'Image generation is not enabled for this project. Enable billing for model gemini-nano-banana-2.1.';
  const attempt = await generateAgainst((request, response) => {
    response.writeHead(400, { 'content-type': 'application/json' });
    response.end(JSON.stringify({ error: { code: 400, status: 'FAILED_PRECONDITION', message: `${reason} Key ${request.headers['x-goog-api-key']} was used.` } }));
  });

  assertPlainRefusal(attempt, 'rejected');
  const { message } = refusalOf(attempt.result);
  assert.ok(message.includes(`The provider said: "${reason} Key [hidden] was used."`), message);
});

test('a refusal whose body is not JSON keeps the studio\'s own message alone', async () => {
  const attempt = await generateAgainst((request, response) => {
    response.writeHead(400, { 'content-type': 'text/html' });
    response.end('<html>Bad Request</html>');
  });

  assertPlainRefusal(attempt, 'rejected');
  assert.ok(!refusalOf(attempt.result).message.includes('The provider said'));
});

test('a provider nobody listens at is a refusal that names the host', async () => {
  const closed = await startProvider(() => {});
  const closedUrl = closed.url;
  await closed.close();
  const { server } = await openSession(environmentOf(GEMINI, SECRET, closedUrl));
  const folder = newVideoFolder();

  const result = await callTool(server, 'generate_image', {
    prompt: PROMPT, shows: 'place', ...FACTS, folder, fileName: '01_farol.jpg',
  });

  assertPlainRefusal({ result, server, folder }, 'unreachable');
  assert.ok(refusalOf(result).message.includes(new URL(closedUrl).host));
});

test('a provider that never answers is a refusal once the request timeout passes', async () => {
  assertPlainRefusal(await generateAgainst(() => {}, { ESTUDIO_REQUEST_TIMEOUT_MS: '200' }), 'unreachable');
});

test('an answer without an image is a refusal and the studio writes nothing', async () => {
  const attempt = await generateAgainst((request, response) => {
    response.writeHead(200, { 'content-type': 'application/json' });
    response.end(JSON.stringify(imageAnswer(Buffer.alloc(0))));
  });

  assertPlainRefusal(attempt, 'unexpected');
});

test('an answer that is not JSON is a refusal and the studio writes nothing', async () => {
  const attempt = await generateAgainst((request, response) => {
    response.writeHead(200, { 'content-type': 'text/plain' });
    response.end(`echo ${request.headers['x-goog-api-key']}`);
  });

  assertPlainRefusal(attempt, 'unexpected');
});

test('with no Gemini key set the image says so and calls nobody', async () => {
  const provider = await providerImaging(GOOD_KEY);
  const { [GEMINI.keyVariable]: _omitted, ...withoutKey } = environmentOf(GEMINI, GOOD_KEY, provider.url);
  const { server } = await openSession(withoutKey);
  const folder = newVideoFolder();

  const result = await callTool(server, 'generate_image', {
    prompt: PROMPT, shows: 'place', ...FACTS, folder, fileName: '01_farol.jpg',
  });

  assert.equal(result.isError, true);
  assert.equal(refusalOf(result).reason, 'missing');
  assert.equal(provider.heardRequests.length, 0);
});
