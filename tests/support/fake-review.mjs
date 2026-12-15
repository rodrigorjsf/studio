import { after } from 'node:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { readLogLines } from './log-lines.mjs';
import { startProvider } from './mcp-session.mjs';

const agyFolders = [];
after(() => agyFolders.forEach((folder) => fs.rmSync(folder, { recursive: true, force: true })));

function agyFolder() {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'estudio-stand-in-agy-'));
  agyFolders.push(folder);
  return folder;
}

export const AGY_MODEL = 'gemini-4-neon-high';

export const withoutAgy = () => ({ PATH: agyFolder() });

export function standInAgy({
  signedIn = true,
  model = AGY_MODEL,
  review = 'answers',
  opinion = { verdict: 'approved', summary: 'agy watched it and found nothing wrong.', findings: [] },
  deniedActions = [],
  delayMs = 0,
  writes = {},
  copies = {},
  holdUntilReleased = false,
} = {}) {
  const folder = agyFolder();
  const log = path.join(folder, 'calls.jsonl');
  const releaseFile = path.join(folder, 'released');
  const failFile = path.join(folder, 'failing');
  const program = path.join(folder, 'agy');
  const behaviour = {
    signedIn, model, review, opinion, deniedActions, delayMs, writes, copies, holdUntilReleased, log, releaseFile, failFile, root: folder,
  };
  fs.writeFileSync(program, `#!${process.execPath}
const fs = require('node:fs');
const path = require('node:path');
const behaviour = ${JSON.stringify(behaviour)};
const args = process.argv.slice(2);
const folder = process.cwd();
const files = fs.readdirSync(folder);
const video = files.includes('video.mp4') ? fs.readFileSync(path.join(folder, 'video.mp4')).toString('base64') : null;
fs.appendFileSync(behaviour.log, JSON.stringify({ args, folder, files, video, pid: process.pid, keys: Object.keys(process.env) }) + '\\n');
if (!behaviour.signedIn) {
  console.log('Error: Please sign in to view available models. Launch the CLI without arguments to sign in.');
  process.exit(1);
}
if (args[0] === 'models') {
  console.log('Fetching available models...');
  console.log(behaviour.model + '\\tGemini 4 Neon (High)');
  console.log('claude-opus-5-5-high\\tClaude Opus 5.5 (High)');
  process.exit(0);
}
for (const [name, content] of Object.entries(behaviour.writes)) fs.writeFileSync(path.join(folder, name), content);
for (const [name, source] of Object.entries(behaviour.copies)) fs.copyFileSync(source, path.join(folder, name));
const answerWhenReleased = (answer) => {
  const waiting = setInterval(() => {
    if (!fs.existsSync(behaviour.root)) process.exit(1);
    if (fs.existsSync(behaviour.releaseFile)) {
      clearInterval(waiting);
      answer();
    }
  }, 20);
};
const answerLater = (body) => setTimeout(() => {
  const answer = () => console.log(JSON.stringify({ ...body, denied_actions: behaviour.deniedActions }));
  if (behaviour.holdUntilReleased) answerWhenReleased(answer);
  else answer();
}, behaviour.delayMs);
if (behaviour.review === 'hangs') setInterval(() => {}, 1000);
else if (behaviour.review === 'fails' || fs.existsSync(behaviour.failFile)) {
  console.error('quota exhausted for this plan');
  process.exit(3);
} else if (behaviour.review === 'unreadable') {
  answerLater({ status: 'SUCCESS', response: 'Looks fine.', structured_output: { verdict: 'maybe' } });
} else if (behaviour.review === 'no-output') {
  answerLater({ status: 'SUCCESS', response: 'Looks fine.' });
} else {
  answerLater({ status: 'SUCCESS', response: JSON.stringify(behaviour.opinion), structured_output: behaviour.opinion });
}
`);
  fs.chmodSync(program, 0o755);
  const calls = () => readLogLines(log);
  const tasks = () => calls().filter((call) => call.args[0] === '-p');
  const release = () => fs.writeFileSync(releaseFile, '');
  const failFromNowOn = () => fs.writeFileSync(failFile, '');
  return {
    environment: { PATH: folder }, calls, tasks, release, failFromNowOn,
  };
}

export const REVIEW_MODEL = 'gemini-3.8-flash';
export const UPLOADED_FILE = 'files/fake-video-1';
export const SESSION_PATH = '/upload-session/1';

const box = (type, ...parts) => {
  const body = Buffer.concat(parts);
  const header = Buffer.alloc(8);
  header.writeUInt32BE(body.length + 8, 0);
  header.write(type, 4, 'latin1');
  return Buffer.concat([header, body]);
};

export function mp4Of(seconds, { timescale = 1000, movieAt = 'end' } = {}) {
  const movieHeader = Buffer.alloc(100);
  movieHeader.writeUInt32BE(timescale, 12);
  movieHeader.writeUInt32BE(Math.round(seconds * timescale), 16);
  const movie = box('moov', box('mvhd', movieHeader));
  const media = box('mdat', Buffer.from('pretend frames and sound '.repeat(200)));
  const brand = box('ftyp', Buffer.from('isom0000isom'));
  return movieAt === 'start' ? Buffer.concat([brand, movie, media]) : Buffer.concat([brand, media, movie]);
}

export const reviewAnswer = ({ verdict = 'approved', summary = 'The pacing holds and the music stays under the voice.', findings = [] } = {}) => ({
  id: 'fake-interaction-1',
  object: 'interaction',
  status: 'completed',
  model: REVIEW_MODEL,
  service_tier: 'standard',
  usage: { total_input_tokens: 2921, total_output_tokens: 53, total_thought_tokens: 444 },
  steps: [
    { type: 'thought', signature: 'opaque-thought-signature' },
    { type: 'model_output', content: [{ type: 'text', text: JSON.stringify({ verdict, summary, findings }) }] },
  ],
});

const BUSY_ANSWER = { error: { message: `${REVIEW_MODEL} is currently experiencing high demand. Please try again later.`, code: 'service_unavailable' } };

export function providerReviewing(goodKey, {
  answer = reviewAnswer(), processingPolls = 0, finalState = 'ACTIVE', onInteraction = () => {}, busyInteractions = 0, retryAfter = '30',
} = {}) {
  const heard = {
    starts: [], uploads: [], polls: [], interactions: [], deletions: [],
  };
  return startProvider((request, response, recorded) => {
    const { pathname } = new URL(request.url, 'http://fake');
    const origin = `http://${request.headers.host}`;
    const send = (status, body, headers = {}) => {
      response.writeHead(status, { 'content-type': 'application/json', ...headers });
      response.end(JSON.stringify(body));
    };
    if (request.method === 'POST' && pathname === SESSION_PATH) {
      heard.uploads.push({ headers: request.headers, bytes: recorded.bytes });
      return send(200, { file: { name: UPLOADED_FILE, uri: `${origin}/v1beta/${UPLOADED_FILE}`, mimeType: 'video/mp4', state: 'PROCESSING' } });
    }
    if (request.headers['x-goog-api-key'] !== goodKey) {
      return send(401, { error: `rejected key ${request.headers['x-goog-api-key']}` });
    }
    if (request.method === 'POST' && pathname === '/upload/v1beta/files') {
      heard.starts.push({ headers: request.headers, body: JSON.parse(recorded.body) });
      return send(200, {}, { 'x-goog-upload-url': `${origin}${SESSION_PATH}` });
    }
    if (request.method === 'GET' && pathname === `/v1beta/${UPLOADED_FILE}`) {
      heard.polls.push({ headers: request.headers });
      const state = heard.polls.length > processingPolls ? finalState : 'PROCESSING';
      return send(200, { name: UPLOADED_FILE, state });
    }
    if (request.method === 'POST' && pathname === '/v1beta/interactions') {
      heard.interactions.push({ headers: request.headers, body: JSON.parse(recorded.body), at: Date.now() });
      onInteraction();
      if (heard.interactions.length <= busyInteractions) return send(503, BUSY_ANSWER, retryAfter ? { 'retry-after': retryAfter } : {});
      return send(200, answer);
    }
    if (request.method === 'DELETE' && pathname === `/v1beta/${UPLOADED_FILE}`) {
      heard.deletions.push({ headers: request.headers });
      return send(200, {});
    }
    return send(404, { error: 'not found' });
  }).then((provider) => ({ ...provider, heard }));
}
