import { startProvider } from './mcp-session.mjs';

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
  steps: [{ type: 'model_output', content: [{ type: 'text', text: JSON.stringify({ verdict, summary, findings }) }] }],
});

export function providerReviewing(goodKey, {
  answer = reviewAnswer(), processingPolls = 0, finalState = 'ACTIVE', onInteraction = () => {},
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
      heard.interactions.push({ headers: request.headers, body: JSON.parse(recorded.body) });
      onInteraction();
      return send(200, answer);
    }
    if (request.method === 'DELETE' && pathname === `/v1beta/${UPLOADED_FILE}`) {
      heard.deletions.push({ headers: request.headers });
      return send(200, {});
    }
    return send(404, { error: 'not found' });
  }).then((provider) => ({ ...provider, heard }));
}
