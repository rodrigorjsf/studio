import { isNumber, triggerProblem } from './gatilho.mjs';
import { ENQUADRAMENTO, PALAVRAS, PLANO } from './layout.mjs';
import { kitOfVideo } from './kit.mjs';
import { videoPath } from './narracao-estagio.mjs';
import { SOUND_NAMES } from './sons-sintese.mjs';
import { foldedText, isObject, readJson } from './valores.mjs';

// The sound effects a shot asks for in the framing file, each on the second it is heard: the word
// that names it, or the start of its shot. What the Kit says of sound effects sets how loud.
export const SEM_SONS = 'nenhum';
const STRIKING = 'marcantes';
const SUBTLE = 'sutis';
export const MOST_SOUNDS_OF_A_SHOT = 4;
const LONGEST_DELAY_SECONDS = 3;
// A shot may start a moment after the word that calls it.
const EARLY_WORD_SECONDS = 0.5;
const SOUND_FIELDS = ['som', 'gatilho', 'atraso'];

// The peak of each sound over the loudness of the voice, in dB, on a striking Kit: measured on the
// prototype the maintainer approved. Every one stays under the peaks of the voice itself, which
// sit some 14 dB over its loudness, so no effect lowers the voice when the mix is levelled.
const PEAK_OVER_VOICE_DB = {
  passagem: 8, subida: 4, impacto: 11, tecla: 6, digitacao: -2, obturador: 3,
};
const LOUDER_BY_DB = { [STRIKING]: 0, [SUBTLE]: -5 };

const NO_SOUNDS = /^\s*((nenhum\w*|nada|none|nao|sem)\W*$|(nenhum\w*|sem|none|no|nao (usar|quero|ter))\s+(\w+\s+)?(efeito|som\b|sons\b|sound|effect))/;
const STRIKING_SOUNDS = /(?<!\b(sem|nao|nada|pouco|not)\s(\w+\s){0,2})\b(marcante|forte|intenso|impactante|striking|strong)/;

// The Kit says it in the Criadora's words: a text that asks for neither none nor striking ones
// means subtle ones.
export function soundLevelOf(kit) {
  const asked = foldedText(typeof kit?.som?.efeitos === 'string' ? kit.som.efeitos : '');
  if (NO_SOUNDS.test(asked)) return SEM_SONS;
  return STRIKING_SOUNDS.test(asked) ? STRIKING : SUBTLE;
}

function delayProblem(atraso) {
  return atraso === undefined || (isNumber(atraso) && atraso >= 0 && atraso <= LONGEST_DELAY_SECONDS)
    ? null
    : `atraso must be seconds from 0 to ${LONGEST_DELAY_SECONDS}`;
}

function wordProblem(gatilho, { cena, palavras }) {
  if (gatilho === undefined) return null;
  if (!isObject(gatilho)) return 'gatilho must be {indice, palavra}, the word the sound falls on';
  const problem = triggerProblem(gatilho, palavras, Number.POSITIVE_INFINITY);
  if (problem) return problem;
  const { s, w } = palavras[gatilho.indice];
  return s >= cena.inicio - EARLY_WORD_SECONDS && s < cena.fim ? null : `"${w}" is said at ${s} s, outside this shot (${cena.inicio} to ${cena.fim} s)`;
}

function soundProblem(sound, context) {
  if (!isObject(sound)) return `must be {${SOUND_FIELDS.join(', ')}}`;
  const unknown = Object.keys(sound).find((field) => !SOUND_FIELDS.includes(field));
  if (unknown) return `${unknown} is not a field of a sound (${SOUND_FIELDS.join(', ')})`;
  if (!SOUND_NAMES.includes(sound.som)) return `som must be one of: ${SOUND_NAMES.join(', ')}`;
  return delayProblem(sound.atraso) ?? wordProblem(sound.gatilho, context);
}

function soundsOfShot(sons, context) {
  if (!Array.isArray(sons)) return { problemas: ['sons must be a list'], tocados: [] };
  if (sons.length > MOST_SOUNDS_OF_A_SHOT) return { problemas: [`at most ${MOST_SOUNDS_OF_A_SHOT} sons a shot`], tocados: [] };
  const problemas = sons.flatMap((sound, index) => {
    const problem = soundProblem(sound, context);
    return problem ? [`som ${index + 1}: ${problem}`] : [];
  });
  if (problemas.length > 0) return { problemas, tocados: [] };
  const { cena, palavras } = context;
  return {
    problemas,
    tocados: sons.map(({ som, gatilho, atraso = 0 }) => ({
      som, segundo: Math.round(((gatilho ? Math.max(palavras[gatilho.indice].s, cena.inicio) : cena.inicio) + atraso) * 1000) / 1000,
    })),
  };
}

export function soundsAsked({
  framing, cenas, palavras, nivel,
}) {
  const asked = cenas.flatMap((cena, index) => {
    const sons = framing?.cenas?.[String(index + 1)]?.sons;
    return sons === undefined || cena === null ? [] : [{ n: index + 1, ...soundsOfShot(sons, { cena, palavras }) }];
  });
  const problemas = asked.flatMap(({ n, problemas: ofShot }) => ofShot.map((problema) => ({ cena: n, problema })));
  if (nivel === SEM_SONS) return { sons: [], problemas };
  const sons = asked.flatMap(({ n, tocados }) => tocados.map((tocado) => ({ cena: n, ...tocado }))).sort((one, other) => one.segundo - other.segundo);
  return { sons, problemas };
}

export function soundsOfVideo(dir) {
  const nivel = soundLevelOf(kitOfVideo(dir));
  const cenas = readJson(videoPath(dir, PLANO))?.cenas;
  const palavras = readJson(videoPath(dir, PALAVRAS));
  return {
    nivel,
    ...soundsAsked({
      framing: readJson(videoPath(dir, ENQUADRAMENTO)), cenas: Array.isArray(cenas) ? cenas : [], palavras: Array.isArray(palavras) ? palavras : [], nivel,
    }),
  };
}

export const withPeaks = (sons, nivel, voiceLufs) => sons.map((sound) => ({
  ...sound, picoDb: Math.min(-1, voiceLufs + PEAK_OVER_VOICE_DB[sound.som] + LOUDER_BY_DB[nivel]),
}));
