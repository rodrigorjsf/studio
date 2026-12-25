// The three facts a picture must not get wrong beside the words said over it, asked for in every
// image request, before it is paid: the era, what did not exist yet in it, and how many people are
// in the picture. A picture that got one wrong used to be found only by the Guardião da marca, after
// it was paid for (`imagem-fora-da-narracao`).
//
// Gemini's own guide asks for exclusions said as part of the scene ("an empty, deserted street with
// no signs of traffic"), not as a list of prohibitions, so the list goes in as what the era shows no
// sign of.
import { AUSENTES_MAX, PESSOAS_CONTADAS_MAX } from '../scripts/lib/limites.mjs';
import {
  isLine, isObject, normalizedWords, wholeCount,
} from '../scripts/lib/valores.mjs';
import { refuseInput } from './outputs.mjs';
import { peopleSaidOtherwise } from './people-in-prompt.mjs';

export const TODAY = 'today';

const MAX_ERA_LENGTH = 80;
const MAX_ABSENT_LENGTH = 60;
const ABSTRACT = 'abstract';
const CROWD = 'crowd';
const FIGURE = 'invented-figure';
const COUNTS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen', 'twenty'];

const PRESENT = /^(?:today|nowadays|(?:the )?present(?:[ -]day)?)(?=\W|$)/i;
const ONLY_PRESENT = /^(?:nowadays|(?:the )?present(?: day)?)$/i;
const YEAR = /(?<!\d)(?:1\d{3}|20\d{2})(?!\d)/g;
// An era this near may hold everything a picture made today would show: only then can the list of
// what did not exist yet be empty.
const RECENT_YEARS = 15;

const listed = (items) => (items.length === 1 ? items[0] : `${items.slice(0, -1).join(', ')} or ${items.at(-1)}`);

const isRecent = (era) => (era.match(YEAR) ?? []).some((year) => Number(year) >= new Date().getFullYear() - RECENT_YEARS);

// The forms a word may have in the singular: "buses" and "bus", "knives" and "knife", "batteries"
// and "battery", "policewomen" and "policewoman" meet in one of them.
function singularsOf(word) {
  const forms = [word];
  if (/..s$/u.test(word)) forms.push(word.slice(0, -1));
  if (/..es$/u.test(word)) forms.push(word.slice(0, -2));
  if (/..ies$/u.test(word)) forms.push(`${word.slice(0, -3)}y`);
  if (/..ves$/u.test(word)) forms.push(`${word.slice(0, -3)}f`, `${word.slice(0, -3)}fe`);
  if (/.men$/u.test(word)) forms.push(`${word.slice(0, -3)}man`);
  return forms;
}

const sameThing = (first, second) => singularsOf(first).some((form) => singularsOf(second).includes(form));

function names(words, item) {
  const thing = normalizedWords(item);
  if (thing.length === 0) return false;
  return words.some((_, start) => start + thing.length <= words.length
    && thing.every((word, index) => (index === thing.length - 1 ? sameThing(word, words[start + index]) : word === words[start + index])));
}

function eraOf(era, field) {
  if (!isLine(era) || era.trim().length > MAX_ERA_LENGTH) {
    throw refuseInput(`Say when the picture is set in ${field}, in one line of at most ${MAX_ERA_LENGTH} characters, such as "1988", "the 1950s" or "Rio de Janeiro in 1988"; "${TODAY}" for the present.`);
  }
  return ONLY_PRESENT.test(era.trim()) ? TODAY : era.trim();
}

function absentOf(absent, era, field) {
  const items = absent ?? [];
  if (!Array.isArray(items) || items.length > AUSENTES_MAX || !items.every((item) => isLine(item) && item.trim().length <= MAX_ABSENT_LENGTH)) {
    throw refuseInput(`${field} must be a list of at most ${AUSENTES_MAX} things, each one line of at most ${MAX_ABSENT_LENGTH} characters.`);
  }
  if (items.length > 0 || PRESENT.test(era) || (absent !== undefined && isRecent(era))) return items.map((item) => item.trim());
  throw refuseInput(`List in ${field} what a picture made today could show in this scene by mistake and did not exist yet in ${era}: its devices, vehicles, lamps, signs, tools and clothes.${isRecent(era) ? ' An empty list says that you looked and found nothing.' : ''}`);
}

function setIn(place, era, items) {
  if (PRESENT.test(era)) return `${place} is set ${/^(?:today|nowadays)/i.test(era) ? '' : 'in '}${era[0].toLowerCase()}${era.slice(1)}${items.length === 0 ? '' : `, with no sign of ${listed(items)}`}.`;
  return `${place} is set in ${era}: every building, vehicle, object, device and garment in it already existed then, with no sign of anything newer${items.length === 0 ? '' : `, such as ${listed(items)}`}.`;
}

// A before and after of two eras in one picture: `era` and `absent` are the left half's.
function halvesSentence({ era, absent, rightHalf }) {
  if (!isObject(rightHalf)) throw refuseInput('rightHalf must be an object with the era and the absent of the right half.');
  const left = eraOf(era, 'era');
  const right = eraOf(rightHalf.era, 'rightHalf.era');
  // What one half excludes the other may show, so the prompt can name it.
  return `${setIn('The left half of the picture', left, absentOf(absent, left, 'absent'))} ${setIn('The right half of the picture', right, absentOf(rightHalf.absent, right, 'rightHalf.absent'))}`;
}

function eraSentence(request) {
  const { prompt, shows, rightHalf } = request;
  if (request.era === undefined && shows === ABSTRACT) {
    if (request.absent?.length > 0 || rightHalf !== undefined) throw refuseInput('absent needs the era it belongs to: give era too.');
    return null;
  }
  if (rightHalf !== undefined) return halvesSentence(request);
  const era = eraOf(request.era, 'era');
  const items = absentOf(request.absent, era, 'absent');
  const words = normalizedWords(prompt);
  const asked = items.find((item) => names(words, item));
  if (asked) {
    throw refuseInput(`The prompt itself names "${asked}", which absent says did not exist in ${era}. Take it out of the prompt (the studio writes the list into the request by itself), or out of absent when it did exist; when the prompt means another thing by the same word, name the absent one in full, such as "motor cars".`);
  }
  return setIn('The scene', era, items);
}

function peopleSentence({ prompt, shows, people }) {
  if (shows === CROWD) {
    if (people !== undefined) throw refuseInput('A crowd takes no people: say its size in the prompt, in the words of the Narração.');
    return null;
  }
  if (people === undefined && shows === ABSTRACT) return null;
  if (!wholeCount(people) || people > PESSOAS_CONTADAS_MAX) {
    throw refuseInput(`Say in people exactly how many people are in the picture, from 0 to ${PESSOAS_CONTADAS_MAX}, those far away or seen from behind included. More than ${PESSOAS_CONTADAS_MAX} is a crowd: shows "${CROWD}".`);
  }
  if (people === 0 && shows === FIGURE) throw refuseInput('An invented figure is a person: people is at least 1.');
  const otherwise = peopleSaidOtherwise(prompt, people);
  if (otherwise) {
    throw refuseInput(`The prompt says "${otherwise}" and people says ${people}: give both the same number. When the prompt counts only some of them, it says the total too, such as "five people: three fishermen and their two sons"${people === 0 ? '; a place with nobody names no one' : ''}.`);
  }
  if (people === 0) return 'The place is empty of people, near and far.';
  return people === 1
    ? 'There is exactly one person in the whole picture, alone, with nobody else near or far.'
    : `There are exactly ${COUNTS[people]} people in the whole picture, no more and no fewer, with nobody else near or far.`;
}

// The sentences the request carries after the scene; throws what is missing or contradicts itself.
export const pictureFacts = (request) => [eraSentence(request), peopleSentence(request)].filter(Boolean).join(' ');
