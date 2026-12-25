// Whether a prompt puts another number of people in the picture than `people` says. Only what the
// words settle is refused: a counted group larger than the number, groups that add up to fewer when
// every one of them is counted, and anybody at all when the number is 0. A prompt that leaves its
// people uncounted passes, since the number then comes from `people` alone.
import { foldedText } from '../scripts/lib/valores.mjs';

const CLAUSE_END = /[.,;:!?()[\]"\n\u2013\u2014]+/;
const TOKEN = /[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*['’]?/gu;
const POSSESSIVE = /['’]s?$/;
// How far back a number or a "no" still belongs to the person named ("two old bearded sailors").
const REACH = 3;

const SMALL_NUMBERS = ['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen', 'twenty'];
const NUMBERS = new Map([...SMALL_NUMBERS.map((word, index) => [word, index + 1]), ['both', 2]]);
const LARGE_NUMBER = /^(?:twenty-\p{L}+|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|thousand|hundreds|thousands|dozens)/u;
const SPOKEN_NUMBERS = [[/\bhalf a dozen\b/g, 'six'], [/\b(?:a|one) dozen\b/g, 'twelve'], [/\b(?:a|the) (?:couple|pair) of\b/g, 'two'], [/\b(hundreds|thousands|dozens) of\b/g, '$1']];

const ROLES = ['person', 'boy', 'girl', 'kid', 'mother', 'father', 'parent', 'son', 'daughter', 'brother', 'sister', 'widow', 'worker', 'soldier', 'sailor', 'captain', 'nurse', 'doctor', 'patient', 'firefighter', 'rescuer', 'officer', 'guard', 'lifeguard', 'passenger', 'driver', 'engineer', 'technician', 'operator', 'inspector', 'farmer', 'peasant', 'miner', 'villager', 'resident', 'neighbor', 'neighbour', 'survivor', 'victim', 'prisoner', 'priest', 'nun', 'teacher', 'student', 'scientist', 'judge', 'lawyer', 'tourist', 'guest', 'visitor', 'reporter', 'journalist', 'photographer', 'pilot', 'clown', 'acrobat', 'musician', 'pedestrian', 'bystander', 'onlooker', 'spectator', 'mourner', 'figure', 'silhouette'];
const ONE_PERSON = new Set([...ROLES, 'child', 'baby']);
const MANY_PEOPLE = new Set([...ROLES.map((role) => `${role}s`), 'people', 'children', 'babies']);
const NOT_A_MAN = new Set(['human', 'german', 'roman', 'norman', 'ottoman', 'talisman', 'caiman', 'specimen', 'regimen', 'abdomen', 'omen', 'acumen', 'bitumen']);
const CROWDS = new Set(['crowd', 'crowds', 'throng', 'throngs']);

// The words a number never reaches across ("two boats with sailors").
const BREAKS = new Set(['a', 'an', 'the', 'and', 'or', 'of', 'with', 'in', 'on', 'at', 'by', 'for', 'from', 'to', 'near', 'beside', 'behind', 'under', 'over', 'between', 'where', 'while', 'as', 'his', 'her', 'their', 'its']);
// A single person is named by a role that stands alone; before another noun it only describes it
// ("a guard tower", "a nurse uniform").
const AFTER_ONE = new Set([...BREAKS, 'who', 'whose', 'that', 'is', 'alone', 'dressed', 'seen', 'inside', 'outside', 'against', 'through', 'across', 'among', 'without']);
const NOUN_IN_ING = new Set(['building', 'painting', 'clothing']);
const NOBODY = new Set(['no', 'without', 'any', 'not', 'never', 'empty', 'zero', '0', 'nobody']);
const LIKENESSES = /^(?:statue|monument|sculpture|painting|poster|portrait|photograph|photo|drawing|mannequin|figurine|toy)s?$/;

const isMany = (token) => MANY_PEOPLE.has(token) || (/(?:men)$/.test(token) && !NOT_A_MAN.has(token));
const isOne = (token) => ONE_PERSON.has(token) || (/(?:man)$/.test(token) && !NOT_A_MAN.has(token));
const standsAlone = (next) => next === undefined || AFTER_ONE.has(next) || (next.endsWith('ing') && !NOUN_IN_ING.has(next));

function numberOf(token) {
  if (NUMBERS.has(token)) return NUMBERS.get(token);
  if (/^\d{1,3}$/.test(token)) return Number(token);
  return LARGE_NUMBER.test(token) ? Infinity : null;
}

// How many the words before a person say there are; null when they do not count them.
function countBefore(tokens, index, many) {
  for (let back = index - 1; back >= 0 && index - back <= REACH; back -= 1) {
    const token = tokens[back];
    if (!many && (token === 'a' || token === 'an')) return 1;
    const number = numberOf(token);
    if (number !== null) return number;
    if (BREAKS.has(token) || POSSESSIVE.test(token)) return null;
  }
  return null;
}

function groupsIn(clause) {
  const tokens = clause.match(TOKEN) ?? [];
  return tokens.flatMap((token, index) => {
    const many = isMany(token);
    const crowd = CROWDS.has(token);
    if (!many && !crowd && !(isOne(token) && standsAlone(tokens[index + 1]))) return [];
    const before = tokens.slice(Math.max(0, index - REACH), index);
    if (before.some((word) => NOBODY.has(word) || LIKENESSES.test(word))) return [];
    const count = crowd ? Infinity : countBefore(tokens, index, many);
    return [{ count, words: [...before.slice(count === null ? before.length : 0), token].join(' ') }];
  });
}

// What the prompt says against `people`: the words that say it, or null.
export function peopleSaidOtherwise(prompt, people) {
  const text = SPOKEN_NUMBERS.reduce((said, [words, number]) => said.replace(words, number), foldedText(prompt));
  const groups = text.split(CLAUSE_END).flatMap(groupsIn);
  if (people === 0) return groups[0]?.words ?? null;
  const larger = groups.find(({ count }) => count !== null && count > people);
  if (larger) return larger.words;
  const allCounted = groups.length > 0 && groups.every(({ count }) => count !== null);
  const total = groups.reduce((sum, { count }) => sum + (count ?? 0), 0);
  return allCounted && total < people ? groups.map(({ words }) => words).join(', ') : null;
}
