import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import { setTimeout as sleep } from 'node:timers/promises';
import { PACOTE, PROVA } from '../scripts/lib/layout.mjs';
import { API_REVISION } from './imagery.mjs';
import { mp4DurationSeconds } from './mp4-duration.mjs';
import { refuseInput, requireVideoFolder, writeAtomically } from './outputs.mjs';
import { SECOND_OPINION, findingsText, withSecondOpinion } from './pacote.mjs';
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

const parsed = (payload) => {
  try {
    return JSON.parse(payload.toString('utf8'));
  } catch {
    return null;
  }
};

const unexpected = (message) => new Refusal('unexpected', message);

function requestOf(args) {
  const { folder, render, brief, estimateOnly } = args;
  requireVideoFolder(folder);
  const renderFile = typeof render === 'string' && render.trim() !== '' && !path.isAbsolute(render) ? path.resolve(folder, render) : null;
  const relative = renderFile && path.relative(folder, renderFile).split(path.sep).join('/');
  if (!relative || relative.startsWith('..') || path.extname(relative).toLowerCase() !== '.mp4') {
    throw refuseInput('The render must be the path of an MP4 inside the Vídeo folder, such as revisao/v01/render.mp4.');
  }
  if (!fs.statSync(renderFile, { throwIfNoEntry: false })?.isFile()) throw new Refusal('no-render', 'There is no render at that path in the Vídeo folder.');
  if (brief !== undefined && (typeof brief !== 'string' || brief.length > MAX_BRIEF_CHARACTERS)) {
    throw refuseInput(`The brief must be text of at most ${MAX_BRIEF_CHARACTERS} characters.`);
  }
  if (estimateOnly !== undefined && typeof estimateOnly !== 'boolean') throw refuseInput('estimateOnly must be true or false.');
  const pacoteFolder = path.join(path.dirname(relative), PROVA, path.basename(relative)).normalize('NFC');
  return {
    renderFile,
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
  let record = null;
  try {
    record = JSON.parse(text);
  } catch {
    record = null;
  }
  if (!Array.isArray(record?.checks) || typeof record.sha256 !== 'string') {
    throw new Refusal('invalid-pacote', 'The Pacote de provas of this render cannot be read. Run the Prova on it again.');
  }
  return record;
}

async function sha256Of(file) {
  const hash = crypto.createHash('sha256');
  for await (const chunk of fs.createReadStream(file)) hash.update(chunk);
  return hash.digest('hex');
}

const staleProva = () => new Refusal('prova-stale', 'The render changed after its Prova: run the Prova on it again before the second opinion.');

async function uploadVideo({ baseUrl, key, file, size, environment }) {
  const timeoutMs = requestTimeoutMs(environment, UPLOAD_TIMEOUT_MS);
  const common = { serviceId: 'gemini', timeoutMs, purpose: 'the review', alsoCheck: 'that the video file is a valid MP4' };
  const started = await send({
    ...common,
    method: 'POST',
    url: `${baseUrl}/upload/v1beta/files`,
    headers: {
      'x-goog-api-key': key,
      'x-goog-upload-protocol': 'resumable',
      'x-goog-upload-command': 'start',
      'x-goog-upload-header-content-length': String(size),
      'x-goog-upload-header-content-type': VIDEO_MIME_TYPE,
      'content-type': 'application/json',
    },
    body: JSON.stringify({ file: { display_name: UPLOAD_DISPLAY_NAME } }),
  });
  const sessionUrl = started.headers.get('x-goog-upload-url');
  if (!sessionUrl) throw unexpected(`${GEMINI_LABEL} did not open an upload for the video, so it could not be reviewed. Try again in a few minutes.`);
  const finished = await send({
    ...common,
    method: 'POST',
    url: sessionUrl,
    headers: { 'content-length': String(size), 'x-goog-upload-offset': '0', 'x-goog-upload-command': 'upload, finalize' },
    body: Readable.toWeb(fs.createReadStream(file)),
    duplex: 'half',
  });
  const uploaded = parsed(finished.payload)?.file;
  if (!UPLOADED_FILE_NAME.test(uploaded?.name ?? '') || typeof uploaded.uri !== 'string') {
    throw unexpected(`${GEMINI_LABEL} did not confirm the upload of the video, so it could not be reviewed. Try again in a few minutes.`);
  }
  return { name: uploaded.name, uri: uploaded.uri };
}

async function waitUntilActive({ baseUrl, key, name, environment }) {
  const pollMs = Number(environment.ESTUDIO_POLL_INTERVAL_MS) > 0 ? Number(environment.ESTUDIO_POLL_INTERVAL_MS) : DEFAULT_POLL_INTERVAL_MS;
  const deadline = Date.now() + requestTimeoutMs(environment, PROCESSING_TIMEOUT_MS);
  for (;;) {
    const { payload } = await send({
      serviceId: 'gemini',
      method: 'GET',
      url: `${baseUrl}/v1beta/${name}`,
      headers: { 'x-goog-api-key': key },
      timeoutMs: requestTimeoutMs(environment),
      purpose: 'the review',
      alsoCheck: 'that the video file is a valid MP4',
    });
    const state = parsed(payload)?.state;
    if (state === 'ACTIVE') return;
    if (state === 'FAILED') throw unexpected(`${GEMINI_LABEL} could not process the video file, so it was not reviewed. Check that the render plays, then try again.`);
    if (Date.now() + pollMs > deadline) throw unexpected(`${GEMINI_LABEL} is still processing the video after a long wait, so it was not reviewed. Try again in a few minutes.`);
    await sleep(pollMs);
  }
}

async function discardUpload({ baseUrl, key, name, environment }) {
  try {
    await send({
      serviceId: 'gemini',
      method: 'DELETE',
      url: `${baseUrl}/v1beta/${name}`,
      headers: { 'x-goog-api-key': key },
      timeoutMs: requestTimeoutMs(environment),
      purpose: 'the clean-up',
      alsoCheck: 'that the key is the one for the Gemini API',
    });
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
  let opinion = null;
  try {
    opinion = JSON.parse(text);
  } catch {
    opinion = null;
  }
  const isFinding = (finding) => typeof finding?.at === 'string' && ASPECTS.includes(finding.aspect) && typeof finding.message === 'string' && finding.message.trim() !== '';
  const valid = VERDICTS.includes(opinion?.verdict)
    && typeof opinion.summary === 'string' && opinion.summary.trim() !== ''
    && Array.isArray(opinion.findings) && opinion.findings.every(isFinding);
  if (!valid) throw unexpected(`${GEMINI_LABEL} answered without a verdict the studio can read, so the video was not judged. Try again in a few minutes.`);
  return opinion;
}

async function askForOpinion({ baseUrl, key, uri, brief, environment }) {
  const { payload } = await send({
    serviceId: 'gemini',
    method: 'POST',
    url: `${baseUrl}/v1beta/interactions`,
    headers: { 'x-goog-api-key': key, 'content-type': 'application/json', 'api-revision': API_REVISION },
    body: JSON.stringify({
      model: REVIEW_MODEL,
      input: [{ type: 'video', uri, mime_type: VIDEO_MIME_TYPE }, { type: 'text', text: promptOf(brief) }],
      response_format: { type: 'text', mime_type: 'application/json', schema: REVIEW_SCHEMA },
    }),
    timeoutMs: requestTimeoutMs(environment, REVIEW_TIMEOUT_MS),
    purpose: 'the review',
    alsoCheck: 'that the video is one the model accepts',
  });
  return opinionOf(payload);
}

export async function reviewVideo(args, environment) {
  const request = requestOf(args);
  readPacote(request.pacoteFile);
  const { key, baseUrl, missing } = credentialsOf('gemini', environment);
  if (missing) throw new Refusal('missing', missing);
  const sha256 = await sha256Of(request.renderFile);
  if (readPacote(request.pacoteFile).sha256 !== sha256) throw staleProva();
  const durationSeconds = mp4DurationSeconds(request.renderFile);
  if (!durationSeconds) throw refuseInput('The studio could not read the length of that render, so it cannot be priced or reviewed. Check that it is a finished MP4.');
  const cost = reviewCost({ durationSeconds, today: todayOf(environment) });
  if (request.estimateOnly) return { ok: true, estimateOnly: true, provider: 'gemini', model: REVIEW_MODEL, durationSeconds, cost };

  const upload = await uploadVideo({
    baseUrl, key, file: request.renderFile, size: fs.statSync(request.renderFile).size, environment,
  });
  let opinion;
  try {
    await waitUntilActive({
      baseUrl, key, name: upload.name, environment,
    });
    opinion = await askForOpinion({
      baseUrl, key, uri: upload.uri, brief: request.brief, environment,
    });
  } finally {
    await discardUpload({
      baseUrl, key, name: upload.name, environment,
    });
  }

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

  return {
    ok: true,
    provider: 'gemini',
    judge: 'gemini',
    model: REVIEW_MODEL,
    status,
    veredito: next.veredito,
    summary: opinion.summary,
    findings: opinion.findings,
    pacote: request.pacoteRelative,
    durationSeconds,
    cost,
  };
}
