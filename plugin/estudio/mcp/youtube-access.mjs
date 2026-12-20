import { Refusal } from './refusal.mjs';
import { accessTokenFor, authorizationStatus } from './google-authorization.mjs';
import { googleRequest } from './google-request.mjs';
import {
  dropAccessToken, keepChannelId, keepQuotaEndedOn, knownChannelId, quotaEndedOn,
} from './google-session.mjs';
import { isIsoDate, nowOf } from '../scripts/lib/valores.mjs';

const DATA_URL = 'https://www.googleapis.com';
const ANALYTICS_URL = 'https://youtubeanalytics.googleapis.com';
const REPORTING_URL = 'https://youtubereporting.googleapis.com';
const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;
const DAILY_QUOTA_REASONS = new Set(['quotaExceeded', 'dailyLimitExceeded']);
const MINUTE_QUOTA_REASONS = new Set(['rateLimitExceeded', 'userRateLimitExceeded']);
const NOT_ENABLED_REASONS = new Set(['accessNotConfigured', 'youtubeSignupRequired', 'SERVICE_DISABLED']);
const PATH_IDS = new Set(['shorts', 'live', 'embed', 'v']);
const ISO_DURATION = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/;
const SECONDS_PER_UNIT = [86400, 3600, 60, 1];

const baseOf = (environment, variable, fallback) => (environment[variable] ?? '').trim().replace(/\/+$/, '') || fallback;

export const dataBase = (environment) => baseOf(environment, 'ESTUDIO_YOUTUBE_BASE_URL', DATA_URL);
export const analyticsBase = (environment) => baseOf(environment, 'ESTUDIO_YOUTUBE_ANALYTICS_BASE_URL', ANALYTICS_URL);
export const reportingBase = (environment) => baseOf(environment, 'ESTUDIO_YOUTUBE_REPORTING_BASE_URL', REPORTING_URL);

export const pacificDay = (date) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles' }).format(date);
export const dayOf = (millis) => new Date(millis).toISOString().slice(0, 10);

export class Unauthorized extends Error {}

export const quotaEndedRefusal = () => new Refusal('quota-ended', 'Google\'s free daily limit for reading is used up, so the studio stops reading until it resets (midnight, Pacific time). Her numbers can be pasted in the meantime.');

export function videoIdOf(text) {
  if (typeof text !== 'string') return null;
  const value = text.trim();
  if (VIDEO_ID.test(value)) return value;
  let url;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  const host = url.hostname.replace(/^(www|m)\./, '');
  const [, first, second] = url.pathname.split('/');
  let candidate = null;
  if (host === 'youtu.be') candidate = first;
  else if (host === 'youtube.com') candidate = url.searchParams.get('v') ?? (PATH_IDS.has(first) ? second : null);
  return VIDEO_ID.test(candidate ?? '') ? candidate : null;
}

export function refusalOf(status, body) {
  const reasons = [...(body?.error?.errors ?? []), ...(body?.error?.details ?? [])].map((entry) => entry.reason);
  if (reasons.some((reason) => DAILY_QUOTA_REASONS.has(reason))) {
    return quotaEndedRefusal();
  }
  if (status === 429 || reasons.some((reason) => MINUTE_QUOTA_REASONS.has(reason))) {
    return new Refusal('limited', 'Google is limiting how fast the studio reads. Try again in a few minutes.');
  }
  if (reasons.some((reason) => NOT_ENABLED_REASONS.has(reason))) {
    return new Refusal('api-not-enabled', 'Google says the YouTube Data API, the YouTube Analytics API or the YouTube Reporting API is not switched on in her Google Cloud project. She switches the three on, then the studio tries again.');
  }
  if (status === 403) {
    return new Refusal('forbidden', 'Google did not allow this reading. Check that she ticked both permissions when she connected; if one was left out, she connects again.');
  }
  return new Refusal('unexpected', 'Google answered in a way the studio does not know, so the numbers could not be read. Try again in a few minutes.');
}

export const failureOf = ({ status, body }) => (status === 401 ? new Unauthorized() : refusalOf(status, body));

export async function getJson(url, accessToken) {
  const answer = await googleRequest(url, { method: 'GET', headers: { authorization: `Bearer ${accessToken}` } });
  if (answer.ok) return answer.body ?? {};
  throw failureOf(answer);
}

export function urlOf(base, pathname, query) {
  const url = new URL(`${base}${pathname}`);
  for (const [name, value] of Object.entries(query)) url.searchParams.set(name, value);
  return url.toString();
}

export async function withAccessToken(environment, call) {
  try {
    return await call(await accessTokenFor(environment));
  } catch (error) {
    if (!(error instanceof Unauthorized)) throw error;
  }
  dropAccessToken();
  try {
    return await call(await accessTokenFor(environment, { fresh: true }));
  } catch (error) {
    if (error instanceof Unauthorized) throw new Refusal('unexpected', 'Google did not accept the renewed authorization, so the numbers could not be read. Try again in a few minutes.');
    throw error;
  }
}

async function ownChannelId(environment, accessToken) {
  if (knownChannelId()) return knownChannelId();
  const answer = await getJson(urlOf(dataBase(environment), '/youtube/v3/channels', { part: 'id', mine: 'true' }), accessToken);
  const id = answer.items?.[0]?.id;
  if (!id) throw new Refusal('no-channel', 'The Google account she connected has no YouTube channel.');
  keepChannelId(id);
  return id;
}

function secondsOfIsoDuration(text) {
  const matched = ISO_DURATION.exec(typeof text === 'string' ? text : '');
  if (!matched) return null;
  const seconds = SECONDS_PER_UNIT.reduce((sum, unit, index) => sum + unit * Number(matched[index + 1] ?? 0), 0);
  return seconds > 0 ? seconds : null;
}

async function videoOf(environment, accessToken, videoId) {
  const answer = await getJson(urlOf(dataBase(environment), '/youtube/v3/videos', { part: 'snippet,contentDetails', id: videoId }), accessToken);
  const item = answer.items?.[0];
  if (!item) return null;
  return { channelId: item.snippet?.channelId ?? null, durationSeconds: secondsOfIsoDuration(item.contentDetails?.duration) };
}

function guardQuota(environment) {
  if (quotaEndedOn() === pacificDay(nowOf(environment))) throw quotaEndedRefusal();
}

export function checkedVideoId(args) {
  const videoId = videoIdOf(args.video);
  if (!videoId) throw new Refusal('not-youtube', 'This Vídeo has no YouTube address the studio can read. Only a Vídeo published on YouTube can be read: she pastes the numbers of any other.');
  if (!isIsoDate(args.publicadoEm)) throw new Refusal('invalid', 'publicadoEm must be the date the Vídeo was published, such as 2026-12-01.');
  return videoId;
}

export const publicationStartOf = (args) => Date.parse(dayOf(Date.parse(args.publicadoEm)));

export async function readyToRead(environment) {
  const status = await authorizationStatus(environment);
  if (status.connected && !status.noticeCurrent) {
    throw new Refusal('notice-outdated', 'The studio now reads something that her privacy notice did not cover. Show her the notice again and, with her yes, connect again.');
  }
  guardQuota(environment);
}

async function ownedVideo(environment, accessToken, videoId) {
  const own = await ownChannelId(environment, accessToken);
  const video = await videoOf(environment, accessToken, videoId);
  if (video === null) throw new Refusal('video-not-found', 'YouTube has no such Vídeo for her: it may have been deleted or the address is wrong.');
  if (video.channelId !== own) throw new Refusal('other-channel', 'This Vídeo belongs to another channel than the one she connected, so the studio cannot read its numbers.');
  return video;
}

export async function guardedRead(environment, now, read) {
  try {
    return await withAccessToken(environment, read);
  } catch (error) {
    if (error instanceof Refusal && error.reason === 'quota-ended') keepQuotaEndedOn(pacificDay(now));
    throw error;
  }
}

export const readingOf = (environment, now, videoId, read) => guardedRead(environment, now, async (accessToken) => read(accessToken, await ownedVideo(environment, accessToken, videoId)));
