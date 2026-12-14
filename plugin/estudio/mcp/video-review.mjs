import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import { setTimeout as sleep } from 'node:timers/promises';
import { kitOfVideo } from '../scripts/lib/kit.mjs';
import { scaledTimeLimitMs } from '../scripts/lib/programa.mjs';
import {
  AGY_LABEL, AGY_MODEL, NO_TOOLS, agyCost, agyReadiness, runAgyTask,
} from './antigravity.mjs';
import { API_REVISION, INTERACTIONS_PATH, lastOutputBlock } from './gemini-interactions.mjs';
import { mp4DurationSeconds } from './mp4-duration.mjs';
import { refuseInput, requireVideoFolder } from './outputs.mjs';
import {
  SECOND_OPINION, findingsText, loadCurrentPacote, locateRender, recordSecondOpinion,
} from '../scripts/lib/pacote.mjs';
import { reviewCost, todayOf } from './prices.mjs';
import { send } from './provider-call.mjs';
import { Refusal } from './refusal.mjs';
import { agyCopyOf, reviewCopyOf } from './review-copy.mjs';
import { SERVICES, credentialsOf, requestTimeoutMs } from './services.mjs';

export const REVIEW_MODEL = 'gemini-3.8-flash';
export const ASPECTS = ['pacing', 'music-over-voice', 'transitions', 'picture', 'narration', 'audio', 'other'];

const VERDICTS = ['approved', 'rejected'];
export const AGY_FAILURES = ['timed-out', 'failed', 'unreadable', 'too-large', 'unwatched'];
const VIDEO_MIME_TYPE = 'video/mp4';
const UPLOAD_DISPLAY_NAME = 'estudio-review';
const MAX_BRIEF_CHARACTERS = 8000;
const UPLOAD_TIMEOUT_MS = 900000;
const REVIEW_TIMEOUT_MS = 300000;
const PROCESSING_TIMEOUT_MS = 600000;
const DEFAULT_POLL_INTERVAL_MS = 5000;
const REVIEW_ATTEMPTS = 3;
const DEFAULT_BUSY_WAIT_SECONDS = 30;
const MAX_BUSY_WAIT_SECONDS = 120;
const UPLOADED_FILE_NAME = /^files\/[A-Za-z0-9_-]+$/;
const GEMINI_LABEL = SERVICES.gemini.label;
const VIDEO_FILE_CHECK = 'that the video file is a valid MP4';
const AGY_REVIEW_TIME_LIMIT = { baseMs: 120000, msPerSecond: 10000, maxMs: 3600000 };
const AGY_VIDEO_NAME = 'video.mp4';
const AGY_WATCH_INSTRUCTION = `The video is the file ${AGY_VIDEO_NAME} in this folder: read it with your read_file tool, which loads its frames and its sound, and watch and hear it from start to end. Use no other tool: run no command, and write no file.`;

export const REVIEW_SCHEMA = {
  type: 'object',
  properties: {
    verdict: { type: 'string', enum: VERDICTS },
    summary: { type: 'string' },
    findings: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          at: { type: 'string' },
          aspect: { type: 'string', enum: ASPECTS },
          message: { type: 'string' },
        },
        required: ['at', 'aspect', 'message'],
      },
    },
  },
  required: ['verdict', 'summary', 'findings'],
};

// agy answers through its own tools, so it says whether it could open the file at all: a video
// it could not read is no verdict on the video.
const AGY_REVIEW_SCHEMA = {
  ...REVIEW_SCHEMA,
  properties: { ...REVIEW_SCHEMA.properties, watched: { type: 'boolean' } },
  required: [...REVIEW_SCHEMA.required, 'watched'],
};
const AGY_WATCHED_INSTRUCTION = 'Set watched to true only if you opened the file and watched and heard it. If you could not open, load, watch or hear it, set watched to false: then do not judge the video.';

const REVIEW_INSTRUCTIONS = [
  'You are a reviewer who did not make this video. Watch the whole video and listen to its audio from the first second to the last.',
  'Judge only what you see and hear: the pacing, the music against the voice (is every spoken word clear?), the transitions, a picture that does not match what the narration says, text that cannot be read, audio problems, anything broken or odd. Do not judge the topic or the taste.',
  'List every problem a viewer would notice: the time it happens (mm:ss), its aspect and one plain sentence. Reject the video when you list any problem, and approve it when you find none.',
  'Answer in the requested JSON format.',
].join(' ');

const promptOf = (brief) => (brief ? `${REVIEW_INSTRUCTIONS}\n\nWhat the video should be, as its makers describe it:\n${brief}` : REVIEW_INSTRUCTIONS);

const parsedText = (text) => {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
};

const parsed = (payload) => parsedText(payload.toString('utf8'));

const unexpected = (message) => new Refusal('unexpected', message);

function requireSecondOpinionOn(folder) {
  if (kitOfVideo(folder)?.canal?.segundaOpiniaoGemini !== true) {
    throw new Refusal('not-enabled', 'The Kit of this Vídeo does not turn the second opinion on (segundaOpiniaoGemini in its channel block), so the studio does not ask Gemini. Edit the Kit first if she wants it.');
  }
}

function requestOf(args) {
  const {
    folder, render, brief, estimateOnly, afterAgyFailed,
  } = args;
  requireVideoFolder(folder);
  const isMp4Path = typeof render === 'string' && path.extname(render).toLowerCase() === '.mp4';
  const located = isMp4Path ? locateRender(folder, render) : { reason: 'render-outside-video' };
  if (located.reason === 'render-outside-video') {
    throw refuseInput('The render must be the path of an MP4 inside the Vídeo folder, such as revisao/v01/render.mp4.');
  }
  if (located.reason === 'no-render') throw new Refusal('no-render', 'There is no render at that path in the Vídeo folder.');
  if (brief !== undefined && (typeof brief !== 'string' || brief.length > MAX_BRIEF_CHARACTERS)) {
    throw refuseInput(`The brief must be text of at most ${MAX_BRIEF_CHARACTERS} characters.`);
  }
  if (estimateOnly !== undefined && typeof estimateOnly !== 'boolean') throw refuseInput('estimateOnly must be true or false.');
  if (afterAgyFailed !== undefined && !AGY_FAILURES.includes(afterAgyFailed)) throw refuseInput(`afterAgyFailed must be the agyReason of the agy-failed refusal: ${AGY_FAILURES.join(', ')}.`);
  return {
    folder,
    located,
    renderFile: located.file,
    brief: typeof brief === 'string' ? brief.trim() : '',
    estimateOnly: estimateOnly === true,
    afterAgyFailed,
  };
}

const PACOTE_REFUSALS = {
  'no-prova': 'This render has no Pacote de provas yet: run the Prova on it first, then ask for the second opinion.',
  'invalid-pacote': 'The Pacote de provas of this render cannot be read. Run the Prova on it again.',
  'prova-stale': 'The render changed after its Prova: run the Prova on it again before the second opinion.',
};

function currentPacote(request) {
  const loaded = loadCurrentPacote(request.folder, request.located);
  if (loaded.reason) throw new Refusal(loaded.reason, PACOTE_REFUSALS[loaded.reason]);
  return loaded;
}

function geminiSession({ baseUrl, key, environment }) {
  const configuredPoll = Number(environment.ESTUDIO_POLL_INTERVAL_MS);
  const configuredBusyWait = Number(environment.ESTUDIO_BUSY_WAIT_MS);
  return {
    pollMs: configuredPoll > 0 ? configuredPoll : DEFAULT_POLL_INTERVAL_MS,
    busyWaitMs: (retryAfterSeconds) => (configuredBusyWait > 0
      ? configuredBusyWait
      : Math.min(retryAfterSeconds ?? DEFAULT_BUSY_WAIT_SECONDS, MAX_BUSY_WAIT_SECONDS) * 1000),
    url: (endpoint) => `${baseUrl}${endpoint}`,
    timeout: (fallbackMs) => requestTimeoutMs(environment, fallbackMs),
    call: ({
      method = 'POST', headers = {}, authenticated = true, timeoutMs, ...request
    }) => send({
      serviceId: 'gemini',
      method,
      headers: authenticated ? { 'x-goog-api-key': key, ...headers } : headers,
      timeoutMs: timeoutMs ?? requestTimeoutMs(environment),
      purpose: 'the review',
      alsoCheck: VIDEO_FILE_CHECK,
      ...request,
    }),
  };
}

async function uploadVideo(gemini, file) {
  const { size } = fs.statSync(file);
  const timeoutMs = gemini.timeout(UPLOAD_TIMEOUT_MS);
  const started = await gemini.call({
    url: gemini.url('/upload/v1beta/files'),
    headers: {
      'x-goog-upload-protocol': 'resumable',
      'x-goog-upload-command': 'start',
      'x-goog-upload-header-content-length': String(size),
      'x-goog-upload-header-content-type': VIDEO_MIME_TYPE,
      'content-type': 'application/json',
    },
    body: JSON.stringify({ file: { display_name: UPLOAD_DISPLAY_NAME } }),
    timeoutMs,
  });
  const sessionUrl = started.headers.get('x-goog-upload-url');
  if (!sessionUrl) throw unexpected(`${GEMINI_LABEL} did not open an upload for the video, so it could not be reviewed. Try again in a few minutes.`);
  const finished = await gemini.call({
    url: sessionUrl,
    authenticated: false,
    headers: { 'content-length': String(size), 'x-goog-upload-offset': '0', 'x-goog-upload-command': 'upload, finalize' },
    body: Readable.toWeb(fs.createReadStream(file)),
    duplex: 'half',
    timeoutMs,
  });
  const uploaded = parsed(finished.payload)?.file;
  if (!UPLOADED_FILE_NAME.test(uploaded?.name ?? '') || typeof uploaded.uri !== 'string') {
    throw unexpected(`${GEMINI_LABEL} did not confirm the upload of the video, so it could not be reviewed. Try again in a few minutes.`);
  }
  return { name: uploaded.name, uri: uploaded.uri };
}

async function waitUntilActive(gemini, name) {
  const deadline = Date.now() + gemini.timeout(PROCESSING_TIMEOUT_MS);
  for (;;) {
    const { payload } = await gemini.call({ method: 'GET', url: gemini.url(`/v1beta/${name}`) });
    const state = parsed(payload)?.state;
    if (state === 'ACTIVE') return;
    if (state === 'FAILED') throw unexpected(`${GEMINI_LABEL} could not process the video file, so it was not reviewed. Check that the render plays, then try again.`);
    if (Date.now() + gemini.pollMs > deadline) throw unexpected(`${GEMINI_LABEL} is still processing the video after a long wait, so it was not reviewed. Try again in a few minutes.`);
    await sleep(gemini.pollMs);
  }
}

async function discardUpload(gemini, name) {
  try {
    await gemini.call({ method: 'DELETE', url: gemini.url(`/v1beta/${name}`) });
  } catch {
    return;
  }
}

const isFinding = (finding) => typeof finding?.at === 'string' && ASPECTS.includes(finding.aspect) && typeof finding.message === 'string' && finding.message.trim() !== '';

const isOpinion = (opinion) => VERDICTS.includes(opinion?.verdict)
  && typeof opinion.summary === 'string' && opinion.summary.trim() !== ''
  && Array.isArray(opinion.findings) && opinion.findings.every(isFinding);

function opinionOf(payload) {
  const opinion = parsedText(lastOutputBlock(parsed(payload), 'text')?.text);
  if (!isOpinion(opinion)) throw unexpected(`${GEMINI_LABEL} answered without a verdict the studio can read, so the video was not judged. Try again in a few minutes.`);
  return opinion;
}

async function askForOpinion(gemini, { uri, brief }) {
  const ask = () => gemini.call({
    url: gemini.url(INTERACTIONS_PATH),
    headers: { 'content-type': 'application/json', 'api-revision': API_REVISION },
    body: JSON.stringify({
      model: REVIEW_MODEL,
      input: [{ type: 'video', uri, mime_type: VIDEO_MIME_TYPE }, { type: 'text', text: promptOf(brief) }],
      response_format: { type: 'text', mime_type: 'application/json', schema: REVIEW_SCHEMA },
    }),
    timeoutMs: gemini.timeout(REVIEW_TIMEOUT_MS),
  });
  for (let attempt = 1; ; attempt += 1) {
    try {
      return opinionOf((await ask()).payload);
    } catch (error) {
      if (!error.busy || attempt === REVIEW_ATTEMPTS) throw error;
      await sleep(gemini.busyWaitMs(error.busy.retryAfterSeconds));
    }
  }
}

async function watchVideo(gemini, { renderFile, brief }) {
  const upload = await uploadVideo(gemini, renderFile);
  try {
    await waitUntilActive(gemini, upload.name);
    return await askForOpinion(gemini, { uri: upload.uri, brief });
  } finally {
    await discardUpload(gemini, upload.name);
  }
}

async function watchReducedCopy(gemini, { renderFile, brief }, { durationSeconds, environment }) {
  const copy = await reviewCopyOf({ renderFile, durationSeconds, environment });
  try {
    return { opinion: await watchVideo(gemini, { renderFile: copy.file, brief }), upload: copy.upload };
  } finally {
    copy.discard();
  }
}

function durationOf(request) {
  const durationSeconds = mp4DurationSeconds(request.renderFile);
  if (!durationSeconds) throw refuseInput('The studio could not read the length of that render, so it cannot be priced or reviewed. Check that it is a finished MP4.');
  return durationSeconds;
}

function recordOpinion(request, { sha256, opinion, details }) {
  const status = opinion.verdict === 'approved' && opinion.findings.length === 0 ? 'passed' : 'failed';
  const entry = {
    check: SECOND_OPINION,
    status,
    judge: 'gemini',
    ...details,
    message: status === 'passed' ? opinion.summary : findingsText(opinion.summary, opinion.findings),
    findings: opinion.findings,
  };
  const current = currentPacote(request);
  if (current.sha256 !== sha256) throw new Refusal('prova-stale', PACOTE_REFUSALS['prova-stale']);
  const next = recordSecondOpinion(current, entry);
  return {
    ok: true,
    provider: 'gemini',
    judge: 'gemini',
    ...details,
    status,
    veredito: next.veredito,
    summary: opinion.summary,
    findings: opinion.findings,
    pacote: current.pacoteRelative,
  };
}

function agyTimeLimitMs(environment, durationSeconds) {
  const configured = Number(environment.ESTUDIO_AGY_TIMEOUT_MS);
  if (configured > 0) return configured;
  return scaledTimeLimitMs(AGY_REVIEW_TIME_LIMIT, durationSeconds);
}

function placeVideoForAgy(renderFile, folder) {
  const copy = path.join(folder, AGY_VIDEO_NAME);
  try {
    fs.linkSync(renderFile, copy);
  } catch {
    fs.copyFileSync(renderFile, copy);
  }
}

const refusedToolsNote = (deniedTools) => (deniedTools.length ? ` (it was refused the tools ${deniedTools.join(', ')})` : '');

async function askAgyForOpinion({
  binary, renderFile, brief, timeLimitMs, environment,
}) {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'estudio-agy-'));
  try {
    placeVideoForAgy(renderFile, folder);
    const outcome = await runAgyTask({
      binary,
      prompt: `${promptOf(brief)}\n\n${AGY_WATCHED_INSTRUCTION}\n\n${AGY_WATCH_INSTRUCTION}`,
      schema: AGY_REVIEW_SCHEMA,
      folder,
      tools: NO_TOOLS,
      timeLimitMs,
      environment,
    });
    if (outcome.reason === 'timed-out') return outcome;
    if (outcome.reason === 'failed') {
      return { reason: outcome.reason, message: `${AGY_LABEL} stopped without a review (exit ${outcome.exitCode}, status ${outcome.status}): ${outcome.detail}` };
    }
    if (!isOpinion(outcome.output)) {
      return { reason: 'unreadable', message: `${AGY_LABEL} answered without a verdict the studio can read${refusedToolsNote(outcome.deniedTools)}.` };
    }
    return { opinion: outcome.output };
  } finally {
    fs.rmSync(folder, { recursive: true, force: true });
  }
}

async function reviewThroughAgy(request, environment, { agy, sha256, durationSeconds }) {
  const details = { instrument: 'agy', model: AGY_MODEL, cost: agyCost() };
  const timeLimitMs = agyTimeLimitMs(environment, durationSeconds);
  if (request.estimateOnly) {
    return {
      ok: true, estimateOnly: true, provider: 'gemini', ...details, durationSeconds, timeLimitSeconds: Math.round(timeLimitMs / 1000),
    };
  }
  const copy = await agyCopyOf({ renderFile: request.renderFile, durationSeconds, environment });
  let outcome;
  if (copy.tooLarge) outcome = { reason: 'too-large', message: copy.tooLarge };
  else {
    try {
      outcome = await askAgyForOpinion({
        binary: agy.binary,
        renderFile: copy.file,
        brief: request.brief,
        timeLimitMs,
        environment,
      });
    } finally {
      copy.discard();
    }
  }
  if (outcome.opinion?.watched === false) {
    outcome = { reason: 'unwatched', message: `The Antigravity CLI (agy) could not open or watch the video, so it gave no verdict: ${outcome.opinion.summary.replace(/\s+/g, ' ').trim().slice(0, 300)}` };
  }
  if (!outcome.opinion) {
    throw new Refusal('agy-failed', `${outcome.message} Nothing was charged and the Pacote is as it was. The Gemini API comes next: quote it with afterAgyFailed set to this agyReason, clear that amount, then call it with the same afterAgyFailed.`, { agyReason: outcome.reason });
  }
  return { ...recordOpinion(request, { sha256, opinion: outcome.opinion, details }), durationSeconds };
}

async function reviewThroughApi(request, environment, { agyFallback, agyMessage, sha256, durationSeconds }) {
  const { key, baseUrl, missing } = credentialsOf('gemini', environment);
  if (missing) throw new Refusal('missing', `${agyMessage} ${missing}`, { agyFallback });
  const details = {
    instrument: 'gemini-api', agyFallback, model: REVIEW_MODEL, cost: reviewCost({ durationSeconds, today: todayOf(environment) }),
  };
  if (request.estimateOnly) {
    return {
      ok: true, estimateOnly: true, provider: 'gemini', ...details, agyMessage, durationSeconds,
    };
  }
  const { opinion, upload } = await watchReducedCopy(geminiSession({ baseUrl, key, environment }), request, { durationSeconds, environment });
  return {
    ...recordOpinion(request, { sha256, opinion, details }), agyMessage, durationSeconds, upload,
  };
}

export async function reviewVideo(args, environment) {
  const request = requestOf(args);
  requireSecondOpinionOn(request.folder);
  const { sha256 } = currentPacote(request);
  const durationSeconds = durationOf(request);
  if (request.afterAgyFailed) {
    return reviewThroughApi(request, environment, {
      agyFallback: request.afterAgyFailed, agyMessage: 'The Antigravity CLI (agy) could not review this render.', sha256, durationSeconds,
    });
  }
  const agy = await agyReadiness(environment);
  if (agy.ready) return reviewThroughAgy(request, environment, { agy, sha256, durationSeconds });
  return reviewThroughApi(request, environment, {
    agyFallback: agy.reason, agyMessage: agy.message, sha256, durationSeconds,
  });
}
