// The sound effects of a Narrado Vídeo, made by calculation: the studio ships and downloads no
// sound file, so no effect needs a licence or a credit. Each recipe answers samples between -1 and
// 1 and the second inside them that falls on the chosen moment.
export const SOUND_SAMPLE_RATE = 48000;
const VARIATIONS = 5;
const INT16_MAX = 32767;
const EDGE_SECONDS = 0.004;

// The same sound twice in a row sounds like a machine: a repetition takes another take of the
// noise and a slightly different pitch, always the same one for the same place in the Vídeo.
function noiseOf(seed) {
  let state = (seed * 0x9e3779b1) >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let mixed = Math.imul(state ^ (state >>> 15), state | 1);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
    return (((mixed ^ (mixed >>> 14)) >>> 0) / 0x100000000) * 2 - 1;
  };
}

// A state-variable filter whose centre may move at every sample, which is what makes noise sweep.
function filterOf(kind, resonance) {
  let [low, band] = [0, 0];
  return (input, frequency) => {
    const g = Math.tan((Math.PI * Math.min(frequency, SOUND_SAMPLE_RATE * 0.45)) / SOUND_SAMPLE_RATE);
    const k = 1 / resonance;
    const a = 1 / (1 + g * (g + k));
    const high = input - low;
    const newBand = a * (band + g * high);
    const newLow = low + g * newBand;
    band = 2 * newBand - band;
    low = 2 * newLow - low;
    return kind === 'low' ? newLow : k * newBand;
  };
}

const between = (from, to, share) => from * (to / from) ** share;

function drawn(seconds, sampleAt) {
  const samples = new Float32Array(Math.round(seconds * SOUND_SAMPLE_RATE));
  for (let index = 0; index < samples.length; index += 1) samples[index] = sampleAt(index / SOUND_SAMPLE_RATE);
  return samples;
}

function passagem({ noise, pitch }) {
  const [peak, seconds] = [0.34, 0.95];
  const [body, air] = [filterOf('band', 1.1), filterOf('band', 0.8)];
  return {
    momento: peak,
    amostras: drawn(seconds, (t) => {
      const rising = t < peak;
      const share = rising ? t / peak : (t - peak) / (seconds - peak);
      const envelope = rising ? share ** 2.4 : Math.exp(-share * 4.5) * (1 - share);
      const centre = pitch * (rising ? between(220, 1350, share) : between(1350, 300, share));
      const input = noise();
      return envelope * (body(input, centre) + 0.25 * air(input, centre * 2.6));
    }),
  };
}

function subida({ noise, pitch }) {
  const seconds = 2.4;
  const sweep = filterOf('band', 1.6);
  let [lower, upper] = [0, 0];
  return {
    momento: seconds,
    amostras: drawn(seconds, (t) => {
      const share = t / seconds;
      const tone = pitch * between(98, 294, share ** 1.4);
      lower += tone / SOUND_SAMPLE_RATE;
      upper += (tone * 1.504) / SOUND_SAMPLE_RATE;
      const held = Math.sin(2 * Math.PI * lower) + 0.6 * Math.sin(2 * Math.PI * upper);
      return share ** 2.6 * (1.7 * sweep(noise(), between(240, 3400, share)) + 0.22 * held);
    }),
  };
}

// A phone plays nothing under about 200 Hz: the drive adds the harmonics a small speaker can
// give, and the thud above them is what is heard there.
function impacto({ noise, pitch }) {
  const [thud, room] = [filterOf('low', 0.8), filterOf('low', 0.7)];
  let phase = 0;
  return {
    momento: 0.004,
    amostras: drawn(1.7, (t) => {
      phase += (pitch * (46 + 95 * Math.exp(-t / 0.045))) / SOUND_SAMPLE_RATE;
      const attack = Math.min(1, t / 0.004);
      const boom = Math.tanh(2.6 * Math.sin(2 * Math.PI * phase)) * Math.exp(-t / 0.38);
      const input = noise();
      return attack * (0.75 * boom + 1.5 * thud(input, 620) * Math.exp(-t / 0.05) + 0.5 * room(input, 190) * Math.exp(-t / 0.55));
    }),
  };
}

function strike({ noise, centre, fall }) {
  const filter = filterOf('band', 1.8);
  return (t) => {
    const input = noise();
    return t < 0 ? 0 : filter(input, centre) * Math.exp(-t / fall);
  };
}

function keyOf({ noise, pitch }) {
  const [click, body, release] = [
    strike({ noise, centre: 2900 * pitch, fall: 0.006 }), strike({ noise, centre: 820 * pitch, fall: 0.016 }), strike({ noise, centre: 2100 * pitch, fall: 0.007 }),
  ];
  return (t) => click(t) + 0.8 * body(t) + 0.3 * release(t - 0.055);
}

const tecla = (voice) => ({ momento: 0.002, amostras: drawn(0.13, keyOf(voice)) });

function digitacao({ noise, pitch }) {
  const seconds = 1.35;
  const keys = [];
  for (let at = 0; at < seconds - 0.13; at += 0.092 + 0.032 * noise()) {
    keys.push({ at, strength: 0.8 + 0.2 * noise(), sound: keyOf({ noise, pitch: pitch * (1 + 0.1 * noise()) }) });
  }
  return {
    momento: 0.002,
    amostras: drawn(seconds, (t) => keys.reduce((sum, { at, strength, sound }) => (t >= at && t < at + 0.13 ? sum + strength * sound(t - at) : sum), 0)),
  };
}

function obturador({ noise, pitch }) {
  const [opens, mirror, closes] = [
    strike({ noise, centre: 3600 * pitch, fall: 0.007 }), strike({ noise, centre: 1300 * pitch, fall: 0.02 }), strike({ noise, centre: 4300 * pitch, fall: 0.009 }),
  ];
  return { momento: 0.002, amostras: drawn(0.22, (t) => opens(t) + 0.8 * mirror(t - 0.02) + 0.75 * closes(t - 0.095)) };
}

const RECIPES = {
  passagem, subida, impacto, tecla, digitacao, obturador,
};
export const SOUND_NAMES = Object.keys(RECIPES);

function withoutClicks(samples) {
  const edge = Math.round(EDGE_SECONDS * SOUND_SAMPLE_RATE);
  for (let index = 0; index < edge; index += 1) samples[samples.length - 1 - index] *= index / edge;
  return samples;
}

function atFullScale(samples) {
  const peak = samples.reduce((most, sample) => Math.max(most, Math.abs(sample)), 0);
  return samples.map((sample) => sample / peak);
}

export function soundOf(name, occurrence = 0) {
  const take = occurrence % VARIATIONS;
  const noise = noiseOf(SOUND_NAMES.indexOf(name) * VARIATIONS + take + 1);
  const { momento, amostras } = RECIPES[name]({ noise, pitch: 1 + 0.035 * (take - 2) });
  return { momento, amostras: atFullScale(withoutClicks(amostras)) };
}

const clamped = (value) => Math.max(-INT16_MAX, Math.min(INT16_MAX, Math.round(value)));

// One mono track as long as the Narração, silent but for the sounds: each `{som, segundo, picoDb}`
// lands with its moment on its second, at its peak in dBFS.
export function soundTrack(sounds, seconds) {
  const track = new Int16Array(Math.round(seconds * SOUND_SAMPLE_RATE));
  const heard = new Map();
  for (const { som, segundo, picoDb } of sounds) {
    const occurrence = heard.get(som) ?? 0;
    heard.set(som, occurrence + 1);
    const { momento, amostras } = soundOf(som, occurrence);
    const start = Math.round((segundo - momento) * SOUND_SAMPLE_RATE);
    const gain = 10 ** (picoDb / 20) * INT16_MAX;
    for (let index = Math.max(0, -start); index < amostras.length && start + index < track.length; index += 1) {
      track[start + index] = clamped(track[start + index] + amostras[index] * gain);
    }
  }
  return track;
}
