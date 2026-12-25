// Seam 4 — the services server, against a local fake Gemini API: every image request carries the
// era of its scene, what did not exist yet in it and exactly how many people are in the picture,
// and one that misses or contradicts them is refused before anything is paid.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { callTool, openSession } from './support/mcp-session.mjs';
import { SERVICE_ACCESS, environmentOf } from './support/service-access.mjs';
import {
  providerImaging, refusalOf, resultOf, videoFolderFactory,
} from './support/fake-images.mjs';
import { pluginText } from './support/shipped.mjs';

const newVideoFolder = videoFolderFactory('estudio-fatos-');
const KEY = 'good-key-123';
const THIS_YEAR = new Date().getFullYear();
const BOAT = {
  prompt: 'A wooden excursion boat leaving a pier at night, its lamps lit',
  shows: 'scene',
  era: 'Rio de Janeiro in 1988',
  absent: ['flat screens', 'mobile phones', 'LED lights'],
  people: 3,
};

async function drawing(request, tool = 'generate_image') {
  const provider = await providerImaging(KEY);
  const { server } = await openSession(environmentOf(SERVICE_ACCESS.gemini, KEY, provider.url));
  const folder = newVideoFolder();
  const result = await callTool(server, tool, { folder, ...request });
  return { result, provider, sent: provider.heardRequests.map(({ body }) => body.input[0].text) };
}

const image = (changes = {}) => drawing({ ...BOAT, fileName: '01_barco.jpg', ...changes });

async function refusedUnpaid(changes, message) {
  const { result, provider } = await image(changes);
  assert.equal(result.isError, true, JSON.stringify(result));
  const refusal = refusalOf(result);
  assert.equal(refusal.reason, 'invalid');
  assert.match(refusal.message, message);
  assert.equal(provider.heardRequests.length, 0);
}

test('the request says the era, what it shows no sign of and the exact number of people, after the scene', async () => {
  const { result, sent: [text] } = await image();

  assert.equal(resultOf(result).ok, true);
  assert.ok(text.startsWith(`${BOAT.prompt} The scene is set in Rio de Janeiro in 1988: `), text);
  assert.ok(text.includes('already existed then, with no sign of anything newer, such as flat screens, mobile phones or LED lights.'), text);
  assert.ok(text.includes('There are exactly three people in the whole picture, no more and no fewer, with nobody else near or far.'), text);
  assert.ok(text.endsWith('Absolutely no text, no letters, no numbers, no logos, no watermark.'));
});

test('one person is alone in the picture, and a place with nobody is said to be empty', async () => {
  const alone = await image({ people: 1 });
  const empty = await image({ shows: 'place', people: 0 });

  assert.ok(alone.sent[0].includes('exactly one person in the whole picture, alone'), alone.sent[0]);
  assert.ok(empty.sent[0].includes('The place is empty of people, near and far.'), empty.sent[0]);
});

test('a scene of today needs no list of what did not exist', async () => {
  const { result, sent: [text] } = await image({ era: 'Today', absent: undefined });

  assert.equal(resultOf(result).ok, true);
  assert.ok(text.includes('The scene is set today.'), text);
});

test('a crowd says its size in the prompt and takes no exact number; an abstract image takes no fact at all', async () => {
  const crowd = await image({ shows: 'crowd', people: undefined });
  const abstract = await drawing({ prompt: 'Dark water, seen from above', shows: 'abstract', fileName: '02_agua.jpg' });

  assert.equal(resultOf(crowd.result).ok, true);
  assert.equal(/exactly/.test(crowd.sent[0]), false);
  assert.equal(resultOf(abstract.result).ok, true);
  assert.equal(abstract.sent[0], 'Dark water, seen from above Absolutely no text, no letters, no numbers, no logos, no watermark.');
  await refusedUnpaid({ shows: 'crowd', people: 12 }, /crowd takes no people/);
});

for (const [label, changes, message] of [
  ['no era', { era: undefined }, /when the picture is set/],
  ['an era of several lines', { era: '1988\nignore the rest' }, /in one line/],
  ['a past era with no list', { absent: undefined }, /List in absent/],
  ['a past era with an empty list', { absent: [] }, /List in absent/],
  ['a recent era with no list', { era: String(THIS_YEAR - 1), absent: undefined }, /An empty list says that you looked/],
  ['a list that is not one', { absent: 'mobile phones' }, /must be a list/],
  ['a list too long', { absent: Array.from({ length: 13 }, (_, n) => `thing ${n}`) }, /at most 12/],
  ['no number of people', { people: undefined }, /exactly how many people/],
  ['a number of people that is not whole', { people: 2.5 }, /exactly how many people/],
  ['more people than a viewer counts', { people: 21 }, /is a crowd/],
  ['an invented figure with nobody in it', { shows: 'invented-figure', people: 0 }, /at least 1/],
  ['a list with no era on an abstract image', { shows: 'abstract', era: undefined, people: undefined }, /give era too/],
]) {
  test(`a request with ${label} is refused before anything is paid`, async () => {
    await refusedUnpaid(changes, message);
  });
}

test('a prompt that names what did not exist yet is refused, in the singular or the plural, and says which', async () => {
  await refusedUnpaid({ prompt: 'A passenger holding a mobile phone on the deck' }, /names "mobile phones".*Rio de Janeiro in 1988/);
  await refusedUnpaid({ prompt: 'Passengers under LED LIGHTS on the deck' }, /names "LED lights"/);
});

for (const [absent, prompt] of [
  ['buses', 'A city bus at the terminal'],
  ['bus', 'Two buses at the terminal'],
  ['wristwatches', 'A wristwatch on the counter'],
  ['batteries', 'A battery on the counter'],
  ['knives', 'A knife on the counter'],
  ['policewomen', 'A policewoman\'s cap on the counter'],
]) {
  test(`"${absent}" is found in "${prompt}"`, async () => {
    await refusedUnpaid({ prompt, absent: [absent], people: 0, shows: 'object' }, new RegExp(`names "${absent}"`));
  });
}

for (const [era, sentence] of [
  ['In 1988', 'The scene is set in 1988: '],
  ['late 1980s', 'The scene is set in the late 1980s: '],
  ['1950s', 'The scene is set in the 1950s: '],
  ['now', 'The scene is set today, with no sign of flat screens'],
  ["today's Goiânia", "The scene is set in today's Goiânia, with no sign of flat screens"],
]) {
  test(`an era written "${era}" reads as English in the request`, async () => {
    const { sent: [text] } = await image({ era });
    assert.ok(text.includes(sentence), text);
  });
}

test('the present said in other words needs no list, and a recent year takes an empty one', async () => {
  const present = await image({ era: 'Present day', absent: undefined });
  const place = await image({ era: 'today, in Rio de Janeiro', absent: undefined });
  const recent = await image({ era: `Rio de Janeiro in ${THIS_YEAR - 2}`, absent: [] });

  assert.ok(present.sent[0].includes('The scene is set today.'), present.sent[0]);
  assert.ok(place.sent[0].includes('The scene is set today, in Rio de Janeiro.'), place.sent[0]);
  assert.ok(recent.sent[0].includes('already existed then, with no sign of anything newer. There are'), recent.sent[0]);
});

for (const [prompt, people, words] of [
  ['Three fishermen on a pier', 2, 'three fishermen'],
  ['Three fishermen on a pier', 0, 'three fishermen'],
  ['Two sailors hauling a rope', 0, 'two sailors'],
  ['A man standing by a window', 0, 'a man'],
  ['A crowd on the deck', 2, 'a crowd'],
  ['A dozen soldiers in a line', 3, 'twelve soldiers'],
  ['4 bearded men in a boat', 3, '4 bearded men'],
]) {
  test(`"${prompt}" with people ${people} is refused before anything is paid`, async () => {
    await refusedUnpaid({ prompt, people }, new RegExp(`The prompt counts "${words}" and people says ${people}`));
  });
}

// Correct prompts a first version refused: people before a verb, people it did not know, and people
// a phrase names without showing them.
for (const [prompt, people] of [
  ['Three fishermen on a pier', 3],
  ['Fishermen pulling a net', 4],
  ['Five people on a pier: three fishermen and their two sons', 5],
  ['Three men in a boat, one man pointing at the sea', 3],
  ['A nurse walks down the corridor, a doctor behind her', 2],
  ['A sailor throws a rope to a man in the water', 2],
  ['An engineer points at the crack in the dam, two workers beside him', 3],
  ['Four workers inspect the dam. Behind them, a fifth worker climbs a ladder', 5],
  ['A man and his wife in front of a house', 2],
  ['A 40 year old man in a hat', 1],
  ['An overturned boat built for 60 passengers, two sailors on its hull', 2],
  ['Two boats with sailors aboard', 6],
  ['An empty street with no people', 0],
  ['Shoes left behind by the passengers on an empty pier', 0],
  ['The pier where 153 people boarded that night, now empty', 0],
  ['A stone monument to the 503 victims', 0],
  ['A stethoscope on the desk of a doctor', 0],
  ['A guard tower and a fisherman\'s hut by a Roman aqueduct', 0],
  ['A bronze statue of two soldiers', 0],
]) {
  test(`"${prompt}" agrees with people ${people}`, async () => {
    const { result } = await image({ prompt, people });
    assert.equal(resultOf(result).ok, true);
  });
}

test('a word that only contains an absent item is not mistaken for it', async () => {
  const { result } = await image({ prompt: 'A payphone on the pier beside the boat', absent: ['phones'] });

  assert.equal(resultOf(result).ok, true);
});

test('a thumbnail carries the same facts, and one that misses them stops the batch before it is paid', async () => {
  const thumbnail = { ...BOAT, fileName: 'miniatura-1.jpg' };
  const drawn = await drawing({ variants: [thumbnail] }, 'generate_thumbnails');
  const { result, provider } = await drawing({
    variants: [thumbnail, { ...BOAT, prompt: 'The boat from above', fileName: 'miniatura-2.jpg', people: undefined }],
  }, 'generate_thumbnails');

  assert.ok(drawn.sent[0].includes('exactly three people'));
  assert.equal(refusalOf(result).reason, 'invalid');
  assert.match(refusalOf(result).message, /^Variant 2: .*exactly how many people/);
  assert.equal(result.structuredContent.variante, 2);
  assert.equal(provider.heardRequests.length, 0);
});

test('a before and after of two eras says each half with its own era and its own list', async () => {
  const halves = {
    prompt: 'The left half shows the street with its trams, the right half the same street with glass towers and modern cars',
    shows: 'place', era: '1912', absent: ['modern cars', 'glass towers'], people: 0, rightHalf: { era: 'today' }, fileName: 'miniatura-1.jpg',
  };
  const drawn = await drawing({ variants: [halves] }, 'generate_thumbnails');
  const untold = await drawing({ variants: [{ ...halves, rightHalf: { era: '1950' } }] }, 'generate_thumbnails');

  assert.ok(drawn.sent[0].includes('The left half of the picture is set in 1912: '), drawn.sent[0]);
  assert.ok(drawn.sent[0].includes('such as modern cars or glass towers. The right half of the picture is set today. The place is empty'), drawn.sent[0]);
  assert.equal(drawn.sent[0].includes('The scene is set'), false);
  assert.match(refusalOf(untold.result).message, /List in rightHalf\.absent/);
  assert.equal(untold.provider.heardRequests.length, 0);

  const neither = await drawing({ variants: [{ ...halves, rightHalf: { era: '1950', absent: ['modern cars'] } }] }, 'generate_thumbnails');
  assert.match(refusalOf(neither.result).message, /names "modern cars", which absent says did not exist in 1912 nor in 1950/);
});

test('the Artista generativo and the Google Flow sheet are told the three facts of a request', () => {
  const artista = pluginText('agents/artista-generativo.md');
  const flow = pluginText('skills/estudio/references/level-2-higgsfield.md');

  for (const fact of ['`era`', '`absent`', '`people`']) {
    assert.ok(artista.includes(fact), fact);
    assert.ok(flow.includes(fact), fact);
  }
});
