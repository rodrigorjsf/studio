import { clicksOfConvite } from './convite.mjs';
import { cueProblem } from './enquadramento.mjs';
import { isNumber } from './gatilho.mjs';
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
const SOUND_FIELDS = ['som', 'gatilho', 'atraso'];

// The peak of each sound over the loudness of the voice, in dB, on a striking Kit: measured on the
// prototype the maintainer approved. Every one stays under the peaks of the voice itself, which
// sit some 14 dB over its loudness, so no effect lowers the voice when the mix is levelled.
const PEAK_OVER_VOICE_DB = {
  passagem: 8, subida: 4, impacto: 11, tecla: 6, digitacao: -2, obturador: 3,
};
const LOUDER_BY_DB = { [STRIKING]: 0, [SUBTLE]: -5 };

// "No" alone or before the word is English; "no começo" is Portuguese.
const NO = /\b(nenhum\w*|nada|nao|sem|zero|nunca|nem|jamais|evit\w+|desligad\w+|dispens\w+|proibid\w+|tir(a|ar|e)|remov\w+|none|no(?=$| sound| effect)|not|never|without|off)\b/;
const NO_BY_ITSELF = /^(nenhum\w*|nada|nao|sem|zero|nunca|jamais|desligad\w+|dispens\w+|none|no|never|off)( (quero|usar|use|ter|colocar|por|precisa|gosto|obrigad\w))*$/;
const LESS = /\b(menos|pouco|less)\b/;
const EFFECT = /\b(efeitos?|som|sons|sounds?|effects?)\b/;
const SUBTLE_WORD = /\b(suti[ls]|subtle|discret\w+|leves?|suaves?)\b/;
const STRIKING_WORD = /\b(marcante|forte|intens|impactante|exager|striking|strong)/;
const ONLY_VOICE_OR_MUSIC = /\b(so|somente|apenas|only)\b.*\b(voz|narracao|locucao|musica|trilha|voice|music)\b/;
const ANOTHER_SUBJECT = /\b(voz|tom|narracao|locucao|clima|ritmo|musica|trilha|voice|tone|music)\b/;
// "Sem efeitos de desenho animado" leaves out some effects, "sem efeitos no final" some moments.
const ONLY_SOME = /\bquase\b|\b(efeitos?|sons?|sounds?|effects?)\b( sonoros?| de som)? (de (?!som\b|nenhum)|tipo\b|como\b|like\b)/;
const ONLY_SOMEWHERE = /\b(em|no|na|nos|nas|durante|quando|during|in|when)\b/;

const clausesOf = (text) => text.split(/[^\p{L}\p{N}\s-]+|\b(?:mas|porem|com|but|with)\b/u).map((clause) => clause.trim()).filter((clause) => clause !== '');

const isAboutEffects = (clause) => EFFECT.test(clause) || !ANOTHER_SUBJECT.test(clause);

// A word asked for, and not one that the rest of its clause rules out.
function asksFor(clause, word) {
  const at = clause.search(word);
  if (at === -1 || !isAboutEffects(clause)) return false;
  const before = clause.slice(0, at);
  return !NO.test(before) && !LESS.test(before) && !/\b(nao|nunca|jamais)$/.test(clause);
}

function asksForNone(clause) {
  if (STRIKING_WORD.test(clause) || SUBTLE_WORD.test(clause) || ONLY_SOME.test(clause)) return false;
  return NO_BY_ITSELF.test(clause) || (EFFECT.test(clause) ? NO.test(clause) : ONLY_VOICE_OR_MUSIC.test(clause));
}

// New Kits hold one of the three words. An older one says it in the Criadora's own words, read by
// clause. Playing sounds in a channel that asked for none is the worst reading, so none comes
// first; a text that asks for neither none nor striking ones means subtle ones.
export function soundLevelOf(kit) {
  const asked = foldedText(typeof kit?.som?.efeitos === 'string' ? kit.som.efeitos : '');
  if ([SEM_SONS, SUBTLE, STRIKING].includes(asked)) return asked;
  const clauses = clausesOf(asked);
  const without = clauses.filter(asksForNone);
  if (without.some((clause) => !ONLY_SOMEWHERE.test(clause))) return SEM_SONS;
  if (clauses.some((clause) => asksFor(clause, SUBTLE_WORD))) return SUBTLE;
  if (clauses.some((clause) => asksFor(clause, STRIKING_WORD))) return STRIKING;
  return without.length > 0 ? SEM_SONS : SUBTLE;
}

function delayProblem(atraso) {
  return atraso === undefined || (isNumber(atraso) && atraso >= 0 && atraso <= LONGEST_DELAY_SECONDS)
    ? null
    : `atraso must be seconds from 0 to ${LONGEST_DELAY_SECONDS}`;
}

function soundProblem(sound, context) {
  if (!isObject(sound)) return `must be {${SOUND_FIELDS.join(', ')}}`;
  const unknown = Object.keys(sound).find((field) => !SOUND_FIELDS.includes(field));
  if (unknown) return `${unknown} is not a field of a sound (${SOUND_FIELDS.join(', ')})`;
  if (!SOUND_NAMES.includes(sound.som)) return `som must be one of: ${SOUND_NAMES.join(', ')}`;
  return delayProblem(sound.atraso) ?? (sound.gatilho === undefined ? null : cueProblem(sound.gatilho, context));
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

// The shot list may have changed since the framing was written: a sound under a number it no longer
// has would be lost without a word.
const soundsOfNoShot = (framing, cenas) => Object.entries(isObject(framing?.cenas) ? framing.cenas : {})
  .filter(([n, shot]) => shot?.sons !== undefined && shot.sons?.length !== 0 && !(String(Number(n)) === n && cenas[Number(n) - 1]))
  .map(([n]) => ({ cena: n, problema: `the Plano has no shot ${n}: move its sons to the shot they belong to` }));

const byTime = (one, other) => one.segundo - other.segundo;

export function soundsAsked({
  framing, cenas, palavras, nivel,
}) {
  if (nivel === SEM_SONS) return { sons: [], problemas: [] };
  const asked = cenas.flatMap((cena, index) => {
    const sons = framing?.cenas?.[String(index + 1)]?.sons;
    return sons === undefined || cena === null ? [] : [{ n: index + 1, ...soundsOfShot(sons, { cena, palavras }) }];
  });
  const problemas = [
    ...asked.flatMap(({ n, problemas: ofShot }) => ofShot.map((problema) => ({ cena: n, problema }))),
    ...soundsOfNoShot(framing, cenas),
  ];
  const sons = asked.flatMap(({ n, tocados }) => tocados.map((tocado) => ({ cena: n, ...tocado }))).sort(byTime);
  return { sons, problemas };
}

export function soundsOfVideo(dir) {
  const nivel = soundLevelOf(kitOfVideo(dir));
  const cenas = readJson(videoPath(dir, PLANO))?.cenas;
  const palavras = readJson(videoPath(dir, PALAVRAS));
  const { sons, problemas } = soundsAsked({
    framing: readJson(videoPath(dir, ENQUADRAMENTO)), cenas: Array.isArray(cenas) ? cenas : [], palavras: Array.isArray(palavras) ? palavras : [], nivel,
  });
  const clicks = nivel === SEM_SONS ? [] : clicksOfConvite(dir);
  return { nivel, sons: clicks.length === 0 ? sons : [...sons, ...clicks].sort(byTime), problemas };
}

export const withPeaks = (sons, nivel, voiceLufs) => sons.map((sound) => ({
  ...sound, picoDb: Math.min(-1, voiceLufs + PEAK_OVER_VOICE_DB[sound.som] + LOUDER_BY_DB[nivel]),
}));
