import { Refusal } from './refusal.mjs';
import {
  analyticsBase, checkedVideoId, dayOf, getJson, pacificDay, publicationStartOf, readingOf, readyToRead, urlOf,
} from './youtube-access.mjs';
import { CURVE_PARTS, MARKS } from '../scripts/lib/registro.mjs';
import { DAY_MS, nowOf } from '../scripts/lib/valores.mjs';

function rowOf(answer) {
  const row = answer.rows?.[0];
  if (!Array.isArray(row)) return null;
  const names = (answer.columnHeaders ?? []).map((column) => column.name);
  const at = (name) => row[names.indexOf(name)];
  return { views: at('views'), averageViewPercentage: at('averageViewPercentage') };
}

async function windowOf(environment, accessToken, videoId, startMillis, mark) {
  const answer = await getJson(urlOf(analyticsBase(environment), '/v2/reports', {
    ids: 'channel==MINE',
    startDate: dayOf(startMillis),
    endDate: dayOf(startMillis + (mark.days - 1) * DAY_MS),
    metrics: 'views,averageViewPercentage',
    filters: `video==${videoId}`,
  }), accessToken);
  return rowOf(answer);
}

export async function readNumbers(args, environment) {
  const videoId = checkedVideoId(args);
  await readyToRead(environment);

  const now = nowOf(environment);
  const startMillis = publicationStartOf(args);
  const complete = MARKS.filter((mark) => now.getTime() >= startMillis + mark.days * DAY_MS);
  if (complete.length === 0) {
    throw new Refusal('too-early', 'The first 7 days of this Vídeo are not over yet, so there is nothing to read. Try again after they pass.');
  }

  return readingOf(environment, now, videoId, async (accessToken) => {
    const rows = new Map();
    for (const mark of complete) rows.set(mark.name, await windowOf(environment, accessToken, videoId, startMillis, mark));
    const withData = complete.filter((mark) => rows.get(mark.name) !== null);
    if (withData.length === 0) throw new Refusal('no-data', 'YouTube has no numbers for this Vídeo yet. Data can take a few days to appear: try again later, or paste the numbers.');
    const longest = withData.at(-1);
    return {
      ok: true,
      reason: 'read',
      leitura: {
        ...Object.fromEntries(MARKS.map((mark) => [mark.views, rows.get(mark.name)?.views ?? null])),
        retencao: rows.get(longest.name).averageViewPercentage ?? null,
        retencaoDoMarco: longest.name,
      },
      lidoEm: now.toISOString(),
      aindaNaoPronto: MARKS.filter((mark) => !complete.includes(mark)).map((mark) => mark.name),
      message: 'The numbers were read from YouTube. Record them with registrar-desempenho and tell her where they came from.',
    };
  });
}

function curveOf(answer) {
  const names = (answer.columnHeaders ?? []).map((column) => column.name);
  const audience = Array.from({ length: CURVE_PARTS }, () => null);
  const relative = Array.from({ length: CURVE_PARTS }, () => null);
  for (const row of Array.isArray(answer.rows) ? answer.rows : []) {
    const at = (name) => row[names.indexOf(name)];
    const part = Math.round(at('elapsedVideoTimeRatio') * CURVE_PARTS);
    if (!(part >= 1 && part <= CURVE_PARTS)) continue;
    audience[part - 1] = Number.isFinite(at('audienceWatchRatio')) ? at('audienceWatchRatio') : null;
    relative[part - 1] = Number.isFinite(at('relativeRetentionPerformance')) ? at('relativeRetentionPerformance') : null;
  }
  return { audiencia: audience, relativa: relative };
}

async function curveSince(environment, accessToken, videoId, startMillis, now) {
  const startDay = pacificDay(new Date(startMillis));
  const endDay = [startDay, pacificDay(now)].sort().at(-1);
  const answer = await getJson(urlOf(analyticsBase(environment), '/v2/reports', {
    ids: 'channel==MINE',
    startDate: startDay,
    endDate: endDay,
    dimensions: 'elapsedVideoTimeRatio',
    metrics: 'audienceWatchRatio,relativeRetentionPerformance',
    filters: `video==${videoId}`,
  }), accessToken);
  return curveOf(answer);
}

export async function readRetention(args, environment) {
  const videoId = checkedVideoId(args);
  await readyToRead(environment);

  const now = nowOf(environment);
  const startMillis = publicationStartOf(args);
  return readingOf(environment, now, videoId, async (accessToken, video) => {
    if (video.durationSeconds === null) throw new Refusal('unexpected', 'YouTube did not say how long the published Vídeo is, so its curve cannot be placed on its seconds. Try again in a few minutes.');
    const curve = await curveSince(environment, accessToken, videoId, startMillis, now);
    if (curve.audiencia.every((value) => value === null)) {
      throw new Refusal('too-few-views', 'YouTube gives no retention curve until a Vídeo has enough views. The studio tries again later; she can still paste the numbers she has.');
    }
    return {
      ok: true,
      reason: 'read',
      leitura: { ...curve, duracaoPublicadaSeg: video.durationSeconds },
      lidoEm: now.toISOString(),
      message: 'The retention curve was read from YouTube. Record it with registrar-retencao, with em the lidoEm of the answer, and tell her where it came from.',
    };
  });
}
