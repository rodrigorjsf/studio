import fs from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import { setTimeout as sleep } from 'node:timers/promises';
import { PACOTE, PROVA } from '../scripts/lib/layout.mjs';
import { kitOfVideo } from '../scripts/lib/kit.mjs';
import { sha256Of } from './file-hash.mjs';
import { API_REVISION } from './imagery.mjs';
import { mp4DurationSeconds } from './mp4-duration.mjs';
import { refuseInput, requireVideoFolder, writeAtomically } from './outputs.mjs';
import {
  SECOND_OPINION, findingsText, isPacote, locateRender, withSecondOpinion,
} from './pacote.mjs';
import { reviewCost, todayOf } from './prices.mjs';
import { send } from './provider-call.mjs';
import { Refusal } from './refusal.mjs';
import { SERVICES, credentialsOf, requestTimeoutMs } from './services.mjs';

export const REVIEW_MODEL = 'gemini-3.8-flash';
export const ASPECTS = ['pacing', 'music-over-voice', 'transitions', 'picture', 'narration', 'audio', 'other'];

const VERDICTS = ['approved', 'rejected'];
const VIDEO_MIME_TYPE = 'video/mp4';
const UPLOAD_DISPLAY_NAME = 'estudio-review';
const MAX_BRIEF_CHARACTERS = 8000;
const UPLOAD_TIMEOUT_MS = 900000;
const REVIEW_TIMEOUT_MS = 300000;
const PROCESSING_TIMEOUT_MS = 600000;
const DEFAULT_POLL_INTERVAL_MS = 5000;
const UPLOADED_FILE_NAME = /^files\/[A-Za-z0-9_-]+$/;
const GEMINI_LABEL = SERVICES.gemini.label;
const VIDEO_FILE_CHECK = 'that the video file is a valid MP4';

const REVIEW_SCHEMA = {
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

const staleProva = () => new Refusal('prova-stale', 'The render changed after its Prova: run the Prova on it again before the second opinion.');

function requireSecondOpinionOn(folder) {
  if (kitOfVideo(folder)?.canal?.segundaOpiniaoGemini !== true) {
    throw new Refusal('not-enabled', 'The Kit of this Vídeo does not turn the second opinion on (segundaOpiniaoGemini in its channel block), so the studio does not ask Gemini. Edit the Kit first if she wants it.');
  }
}

function requestOf(args) {
  const { folder, render, brief, estimateOnly } = args;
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
  const pacoteFolder = path.join(path.dirname(located.relative), PROVA, path.basename(located.relative)).normalize('NFC');
  return {
    folder,
    renderFile: located.file,
    pacoteFile: path.join(folder, pacoteFolder, PACOTE),
    pacoteRelative: path.posix.join(...pacoteFolder.split(path.sep), PACOTE),
    brief: typeof brief === 'string' ? brief.trim() : '',
    estimateOnly: estimateOnly === true,
  };
}

function readPacote(file) {
  let text;
  try {
    text = fs.readFileSync(file, 'utf8');
  } catch {
    throw new Refusal('no-prova', 'This render has no Pacote de provas yet: run the Prova on it first, then ask for the second opinion.');
  }
  const record = parsedText(text);
  if (!isPacote(record)) throw new Refusal('invalid-pacote', 'The Pacote de provas of this render cannot be read. Run the Prova on it again.');
  return record;
}

function geminiSession({ baseUrl, key, environment }) {
  const configuredPoll = Number(environment.ESTUDIO_POLL_INTERVAL_MS);
  return {
    pollMs: configuredPoll > 0 ? configuredPoll : DEFAULT_POLL_INTERVAL_MS,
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

function opinionOf(payload) {
  const text = (parsed(payload)?.steps ?? [])
    .filter((step) => step?.type === 'model_output')
    .flatMap((step) => step.content ?? [])
    .filter((block) => block?.type === 'text')
    .at(-1)?.text;
  const opinion = parsedText(text);
  const isFinding = (finding) => typeof finding?.at === 'string' && ASPECTS.includes(finding.aspect) && typeof finding.message === 'string' && finding.message.trim() !== '';
  const valid = VERDICTS.includes(opinion?.verdict)
    && typeof opinion.summary === 'string' && opinion.summary.trim() !== ''
    && Array.isArray(opinion.findings) && opinion.findings.every(isFinding);
  if (!valid) throw unexpected(`${GEMINI_LABEL} answered without a verdict the studio can read, so the video was not judged. Try again in a few minutes.`);
  return opinion;
}

async function askForOpinion(gemini, { uri, brief }) {
  const { payload } = await gemini.call({
    url: gemini.url('/v1beta/interactions'),
    headers: { 'content-type': 'application/json', 'api-revision': API_REVISION },
    body: JSON.stringify({
      model: REVIEW_MODEL,
      input: [{ type: 'video', uri, mime_type: VIDEO_MIME_TYPE }, { type: 'text', text: promptOf(brief) }],
      response_format: { type: 'text', mime_type: 'application/json', schema: REVIEW_SCHEMA },
    }),
    timeoutMs: gemini.timeout(REVIEW_TIMEOUT_MS),
  });
  return opinionOf(payload);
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

function quoteReview(request, environment) {
  readPacote(request.pacoteFile);
  const { key, baseUrl, missing } = credentialsOf('gemini', environment);
  if (missing) throw new Refusal('missing', missing);
  const sha256 = sha256Of(request.renderFile);
  if (readPacote(request.pacoteFile).sha256 !== sha256) throw staleProva();
  const durationSeconds = mp4DurationSeconds(request.renderFile);
  if (!durationSeconds) throw refuseInput('The studio could not read the length of that render, so it cannot be priced or reviewed. Check that it is a finished MP4.');
  return {
    gemini: geminiSession({ baseUrl, key, environment }),
    sha256,
    durationSeconds,
    cost: reviewCost({ durationSeconds, today: todayOf(environment) }),
  };
}

function recordOpinion(request, { sha256, opinion, cost }) {
  const status = opinion.verdict === 'approved' && opinion.findings.length === 0 ? 'passed' : 'failed';
  const entry = {
    check: SECOND_OPINION,
    status,
    judge: 'gemini',
    model: REVIEW_MODEL,
    message: status === 'passed' ? opinion.summary : findingsText(opinion.summary, opinion.findings),
    findings: opinion.findings,
    cost,
  };
  const current = readPacote(request.pacoteFile);
  if (current.sha256 !== sha256) throw staleProva();
  const next = withSecondOpinion(current, entry);
  writeAtomically(request.pacoteFile, `${JSON.stringify(next, null, 2)}\n`, 'the second opinion');
  return { status, veredito: next.veredito };
}

export async function reviewVideo(args, environment) {
  const request = requestOf(args);
  requireSecondOpinionOn(request.folder);
  const {
    gemini, sha256, durationSeconds, cost,
  } = quoteReview(request, environment);
  if (request.estimateOnly) return { ok: true, estimateOnly: true, provider: 'gemini', model: REVIEW_MODEL, durationSeconds, cost };

  const opinion = await watchVideo(gemini, request);
  const { status, veredito } = recordOpinion(request, { sha256, opinion, cost });
  return {
    ok: true,
    provider: 'gemini',
    judge: 'gemini',
    model: REVIEW_MODEL,
    status,
    veredito,
    summary: opinion.summary,
    findings: opinion.findings,
    pacote: request.pacoteRelative,
    durationSeconds,
    cost,
  };
}
