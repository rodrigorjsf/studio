// Whether a prompt counts more people than `people` says ("three fishermen" with 2, "a man" or "a
// crowd" with 0). It reads only people the words count, one group at a time, and passes whatever it
// is not sure of: people it does not know, people named with no number, groups that would have to be
// added up, and people a phrase names without showing them ("a boat built for 60 passengers"). A
// correct prompt refused is worse than a wrong one passed, since the persona compares the two too.
import { foldedText } from '../scripts/lib/valores.mjs';

const CLAUSE_END = /[.,;:!?()[\]"\n\u2013\u2014]+/;
const TOKEN = /[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*['’]?/gu;
// How far back a number or a "no" still belongs to the person named ("two old bearded sailors").
const REACH = 3;

const SMALL_NUMBERS = ['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen', 'twenty'];
const NUMBERS = new Map([...SMALL_NUMBERS.map((word, index) => [word, index + 1]), ['both', 2]]);
const LARGE_NUMBER = /^(?:twenty-\p{L}+|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|thousand|hundreds|thousands|dozens)$/u;
const SPOKEN_NUMBERS = [[/\bhalf a dozen\b/g, 'six'], [/\b(?:a|one) dozen\b/g, 'twelve'], [/\b(?:a|the) (?:couple|pair) of\b/g, 'two'], [/\b(hundreds|thousands|dozens) of\b/g, '$1']];

const ROLES = ['person', 'boy', 'girl', 'kid', 'mother', 'father', 'worker', 'soldier', 'sailor', 'nurse', 'doctor', 'patient', 'firefighter', 'rescuer', 'officer', 'guard', 'passenger', 'driver', 'engineer', 'technician', 'farmer', 'miner', 'villager', 'resident', 'survivor', 'victim', 'priest', 'teacher', 'student', 'scientist', 'tourist', 'visitor', 'reporter', 'journalist', 'photographer', 'pilot', 'clown', 'acrobat', 'musician', 'spectator'];
const ONE_PERSON = new Set([...ROLES, 'child', 'baby']);
const MANY_PEOPLE = new Set([...ROLES.map((role) => `${role}s`), 'people', 'children', 'babies']);
const NOT_A_MAN = new Set(['human', 'german', 'roman', 'norman', 'ottoman', 'talisman', 'caiman', 'specimen', 'regimen', 'abdomen', 'omen', 'acumen', 'bitumen']);

// The words a number never reaches across ("two boats with sailors", "a 40 year old man").
const BREAKS = new Set(['a', 'an', 'the', 'and', 'or', 'of', 'with', 'in', 'on', 'at', 'by', 'for', 'from', 'to', 'near', 'beside', 'behind', 'under', 'over', 'between', 'where', 'while', 'as', 'his', 'her', 'their', 'its', 'year', 'years', 'toy', 'wax']);
// A single person is named by a role that stands alone; before another noun it only describes it
// ("a guard tower", "a nurse uniform").
const AFTER_ONE = new Set(['a', 'an', 'the', 'and', 'or', 'with', 'in', 'on', 'at', 'by', 'near', 'beside', 'behind', 'under', 'who', 'alone', 'dressed', 'seen', 'inside', 'outside', 'against', 'through', 'across']);
const NOUN_IN_ING = new Set(['building', 'painting', 'clothing']);
// What comes before a count of people who are not in the frame ("a monument to the 503 victims",
// "a lifeboat for 25 people", "the pier where 153 people boarded").
const NOT_SHOWN = new Set(['of', 'for', 'to', 'by', 'from', 'than', 'no', 'not', 'without', 'never']);
const TOLD = new Set(['where', 'which', 'that', 'when', 'whose']);

const isMany = (token) => MANY_PEOPLE.has(token) || (token.endsWith('men') && !NOT_A_MAN.has(token));
const isOne = (token) => ONE_PERSON.has(token) || (token.endsWith('man') && !NOT_A_MAN.has(token));
const standsAlone = (next) => next === undefined || AFTER_ONE.has(next) || (next.endsWith('ing') && !NOUN_IN_ING.has(next));

function numberOf(token) {
  if (NUMBERS.has(token)) return NUMBERS.get(token);
  if (/^\d{1,3}$/.test(token)) return Number(token);
  return LARGE_NUMBER.test(token) ? Infinity : null;
}

// Where the count of the person at `index` stands and how many it says; null with no count.
function countBefore(tokens, index, many) {
  for (let at = index - 1; at >= 0 && index - at <= REACH; at -= 1) {
    const token = tokens[at];
    if (!many && (token === 'a' || token === 'an')) return { at, count: 1 };
    const count = numberOf(token);
    if (count !== null) return { at, count };
    if (BREAKS.has(token) || /['’]s?$/.test(token)) return null;
  }
  return null;
}

function countedIn(clause) {
  const tokens = clause.match(TOKEN) ?? [];
  return tokens.flatMap((token, index) => {
    const alone = standsAlone(tokens[index + 1]);
    const many = isMany(token);
    const crowd = token === 'crowd' && alone;
    if (!many && !crowd && !(isOne(token) && alone)) return [];
    const said = crowd ? { at: Math.max(0, index - 1), count: Infinity } : countBefore(tokens, index, many);
    if (!said) return [];
    const before = tokens.slice(0, said.at + 1).filter((word) => word !== 'the' && word !== 'a');
    if (tokens.slice(0, said.at).some((word) => TOLD.has(word)) || before.slice(-2).some((word) => NOT_SHOWN.has(word))) return [];
    return [{ count: said.count, words: tokens.slice(said.at, index + 1).join(' ') }];
  });
}

// The words of the prompt that count more than `people`, or null.
export function peopleSaidOtherwise(prompt, people) {
  const text = SPOKEN_NUMBERS.reduce((said, [words, number]) => said.replace(words, number), foldedText(prompt));
  return text.split(CLAUSE_END).flatMap(countedIn).find(({ count }) => count > people)?.words ?? null;
}
