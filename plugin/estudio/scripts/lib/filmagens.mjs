// Real footage in a Narrado Vídeo: what a `video` shot of the Plano says about its clip, what the
// clip found for it must prove before it is moved into the Vídeo, and how a clip may be drawn.
import { SHOT_MEDIA } from './lista.mjs';
import {
  isHttpUrl, isLine, isObject, isText, sameText,
} from './valores.mjs';

// `acontecimento` is footage of the event the shot tells; `ilustracao` is footage of the same kind
// of thing (a rough sea), which is never passed off as the event.
export const FOOTAGE_RECORDS = ['acontecimento', 'ilustracao'];
const [REAL_RECORD, ILLUSTRATION] = FOOTAGE_RECORDS;
const WEB_ADDRESS = /https?:\/\/\S+/i;

export const CLIP_FILE = /\.(mp4|mov|webm)$/i;
// The shorter side of the picture, in pixels. Footage of the event itself is worth showing small.
export const SHARP_CLIP_PIXELS = 720;
export const MIN_CLIP_PIXELS = { [REAL_RECORD]: 360, [ILLUSTRATION]: SHARP_CLIP_PIXELS };
const MAX_ENLARGEMENT = 2;
const DURATION_TOLERANCE_SECONDS = 0.05;

const SHOT_FOOTAGE_FIELDS = ['registro', 'pagina', 'gravadoEm'];
export const FOOTAGE_FIELDS = ['registro', 'gravadoEm', 'filmadoPor', 'cessao', 'comprova'];

export function shotFootageProblem(cena) {
  const given = SHOT_FOOTAGE_FIELDS.find((field) => field in cena);
  if (cena.tipo !== 'arquivo') {
    const field = 'midia' in cena ? 'midia' : given;
    return field ? `${field} is about archive footage: only an arquivo shot has it` : null;
  }
  if ('midia' in cena && !SHOT_MEDIA.includes(cena.midia)) return `midia must be one of: ${SHOT_MEDIA.join(', ')} (imagem when left out)`;
  if (cena.midia !== 'video') return given ? `${given} is about a clip: only a shot with midia video has it` : null;
  if (!FOOTAGE_RECORDS.includes(cena.registro)) {
    return `a video shot needs its registro: ${REAL_RECORD} (footage of the event the words tell) or ${ILLUSTRATION} (footage of the same kind of thing)`;
  }
  if ('pagina' in cena && !isHttpUrl(cena.pagina)) return 'pagina must be the web address of the page of the footage the research found';
  if ('gravadoEm' in cena && !isLine(cena.gravadoEm)) return 'gravadoEm must be when the footage was filmed, in one line';
  return null;
}

export function footageOf(cenas) {
  const filmed = cenas.filter((cena) => cena?.tipo === 'arquivo' && cena.midia === 'video');
  return Object.fromEntries(FOOTAGE_RECORDS.map((registro) => [registro, filmed.filter((cena) => cena.registro === registro).length]));
}

// What a clip's `filmagem` must hold, or null when it holds it.
export function footageShapeProblem(filmagem) {
  if (!isObject(filmagem)) return 'filmagem must say what the clip is: registro, gravadoEm, filmadoPor, cessao and comprova';
  if (!FOOTAGE_RECORDS.includes(filmagem.registro)) return `filmagem.registro must be one of: ${FOOTAGE_RECORDS.join(', ')}`;
  if (!isLine(filmagem.filmadoPor)) return 'filmagem.filmadoPor must name, in one line, who filmed the clip';
  for (const field of ['gravadoEm', 'cessao', 'comprova']) {
    if (filmagem[field] != null && !isText(filmagem[field])) return `filmagem.${field} must be text, or null`;
  }
  if (filmagem.registro === REAL_RECORD) {
    if (!isText(filmagem.gravadoEm)) return `filmagem.gravadoEm must be when the clip was filmed: footage of the event (${REAL_RECORD}) needs its date`;
    if (!isText(filmagem.comprova)) return `filmagem.comprova must copy the words of the page that name the event, the place or the object filmed: without them the clip is not footage of the event (${REAL_RECORD})`;
  }
  return null;
}

export const reviewRefusal = (filmagem) => (filmagem?.revisaoPendente === true
  ? { reason: 'licence-review-pending', message: 'the page says nobody confirmed the licence of this clip yet, so it cannot be used: look for another one' }
  : null);

// The reasons a clip found for a shot cannot be used, whatever its file and its licence say.
export function footageRefusals({ filmagem, autor }, shot) {
  const shape = footageShapeProblem(filmagem);
  const refusals = shape ? [{ reason: 'footage-not-described', message: shape }] : [];
  if (!isObject(filmagem)) return refusals;
  if (isLine(filmagem.filmadoPor) && !sameText(filmagem.filmadoPor, String(autor ?? '')) && !WEB_ADDRESS.test(filmagem.cessao ?? '')) {
    refusals.push({
      reason: 'footage-owner-unproven',
      filmadoPor: filmagem.filmadoPor,
      autor: autor ?? null,
      message: `the clip was filmed by ${filmagem.filmadoPor} and published by ${autor ?? 'an author the entry does not name'}: who publishes cannot free what somebody else filmed, so cessao must copy the words where ${filmagem.filmadoPor} lets it be used under this licence and the web address they are at; with none, look for another clip`,
    });
  }
  if (typeof filmagem.revisaoPendente !== 'boolean') {
    refusals.push({ reason: 'footage-not-described', message: 'filmagem.revisaoPendente must be true when the page says the licence was not reviewed yet, else false' });
  }
  const pending = reviewRefusal(filmagem);
  if (pending) refusals.push(pending);
  if (shot?.registro === REAL_RECORD && filmagem.registro !== REAL_RECORD) {
    refusals.push({ reason: 'footage-not-the-event', message: `the shot asks for footage of the event (${REAL_RECORD}) and the clip is an illustration: answer a real photograph of the event instead` });
  }
  return refusals;
}

// The same page of a source has more than one address: another language, a space written as _ or
// %20. Only the host ignores case, since some sources tell two pages apart by it.
function pageKey(url) {
  const { hostname, pathname, search } = new URL(url);
  let page = pathname;
  try {
    page = decodeURIComponent(pathname);
  } catch {
    // An address that is not valid UTF-8 is compared as it is written.
  }
  return `${hostname.toLowerCase()}${page.replace(/^\/[a-z]{2}-[a-z]{2}(?=\/)/i, '').replaceAll(' ', '_').replace(/\/$/, '')}${search}`;
}

export const isSamePage = (one, other) => pageKey(one) === pageKey(other);

export const isIllustration = ({ tipo, filmagem, urls }) => tipo === 'video' && filmagem?.registro === ILLUSTRATION && isHttpUrl(urls?.pagina);

const repeatedClip = (pagina, where) => ({
  reason: 'clip-already-shown', pagina, message: `the channel already shows this footage (${where}): find another clip, since an illustration is never repeated`,
});

// An illustration already shown: in another shot of this Vídeo, or in a Vídeo of another topic. A
// Short and its long Vídeo may show the same one. `clipsShown` is what clipsAlreadyShown answers.
export function clipShownRefusal(entry, clipsShown) {
  if (!isIllustration(entry)) return null;
  const { cena, urls: { pagina } } = entry;
  const shown = clipsShown.find((clip) => isSamePage(clip.pagina, pagina) && (clip.mesmoVideo ? clip.onde !== `cena ${cena}` : !clip.mesmaFamilia));
  return shown ? repeatedClip(pagina, `${shown.video}, ${shown.onde}`) : null;
}

export function clipTwinRefusal(entry, others) {
  if (!isIllustration(entry)) return null;
  const twin = others.find((other) => other.cena !== entry.cena && isIllustration(other) && isSamePage(other.urls.pagina, entry.urls.pagina));
  return twin ? repeatedClip(entry.urls.pagina, `cena ${twin.cena} of this Lista`) : null;
}

export function clipSizeRefusal({ largura, altura }, registro) {
  const minimo = MIN_CLIP_PIXELS[registro] ?? SHARP_CLIP_PIXELS;
  const menorLado = Math.min(largura, altura);
  if (menorLado >= minimo) return null;
  return {
    reason: 'clip-too-small',
    largura,
    altura,
    minimo,
    message: `the clip is ${largura}x${altura}: ${registro === REAL_RECORD ? 'footage of the event needs' : 'an illustration needs'} at least ${minimo} pixels on its shorter side`,
  };
}

export function clipFormatRefusal(file) {
  return CLIP_FILE.test(file) ? null : { reason: 'clip-format', message: `${file} is not a file the edit can play: write the clip as an .mp4 (H.264)` };
}

const twoDecimals = (value) => Math.floor(value * 100) / 100;

// Why a clip cannot be drawn as the edit frames it: it would freeze before its shot ends, or be
// stretched until it blurs. `quadro` is the shot's entry in the framing file.
export function clipDrawingRefusal(clip, { segundos, quadro, frame }) {
  if (!clip) return { reason: 'clip-unreadable', message: 'the clip could not be measured' };
  const { largura, altura, duracao } = clip;
  if (duracao + DURATION_TOLERANCE_SECONDS < segundos) {
    return {
      reason: 'clip-too-short', duracao, duracaoDoPlano: twoDecimals(segundos), message: `the clip lasts ${duracao.toFixed(2)} s and its shot ${segundos.toFixed(2)} s, so its last frame would stand still: shorten the shot or give it another file`,
    };
  }
  const [across, down] = [frame.largura / largura, frame.altura / altura];
  const whole = quadro?.modo === 'inteiro';
  if (!whole && Math.max(across, down) <= MAX_ENLARGEMENT) return null;
  const escalaMaxima = twoDecimals(Math.min(1, MAX_ENLARGEMENT / Math.min(across, down)));
  const escala = quadro?.escala ?? 1;
  if (whole && typeof escala === 'number' && escala > 0 && escala <= escalaMaxima) return null;
  return {
    reason: 'clip-too-enlarged', largura, altura, escalaMaxima, message: `the clip is ${largura}x${altura}, too small for how it is framed: use modo inteiro with an escala above 0 and up to ${escalaMaxima}, on the Kit's background`,
  };
}
