// Whether the published link still answers for a Vídeo anyone can watch. YouTube's embed description
// needs no key and no account: it answers 200 for a Vídeo that is on air. Anything that is not a clear
// answer (offline, another platform, embedding switched off) is `nao-conferido`: the studio does not
// know, and only the Criadora's word replaces the check.
import { videoIdOf } from '../../mcp/youtube-access.mjs';

const EMBED_DESCRIPTION_URL = 'https://www.youtube.com/oembed';
const TIME_LIMIT_MS = 15_000;
const NOT_WATCHABLE = new Set([400, 403, 404]);

export const NO_AR = 'no-ar';
export const FORA_DO_AR = 'fora-do-ar';
export const NAO_CONFERIDO = 'nao-conferido';

const answerOf = (situacao, detalhe) => ({ situacao, detalhe });

export async function onAirOf(link, environment = process.env) {
  const id = videoIdOf(link);
  if (!id) return answerOf(NAO_CONFERIDO, 'not a YouTube link');
  const base = (environment.ESTUDIO_YOUTUBE_OEMBED_URL ?? '').trim() || EMBED_DESCRIPTION_URL;
  const watched = `https://www.youtube.com/watch?v=${id}`;
  try {
    const { status } = await fetch(`${base}?format=json&url=${encodeURIComponent(watched)}`, { signal: AbortSignal.timeout(TIME_LIMIT_MS) });
    if (status === 200) return answerOf(NO_AR, null);
    return answerOf(NOT_WATCHABLE.has(status) ? FORA_DO_AR : NAO_CONFERIDO, `YouTube answered ${status}`);
  } catch (error) {
    return answerOf(NAO_CONFERIDO, `YouTube did not answer (${error.cause?.code ?? error.name})`);
  }
}
