import { after } from 'node:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { startProvider } from './mcp-session.mjs';

export const resultOf = (result) => JSON.parse(result.content[0].text);
export const refusalOf = (result) => ({ reason: result.structuredContent.reason, message: result.content[0].text, details: result.structuredContent });

export function videoFolderFactory(prefix) {
  const folders = [];
  after(() => folders.forEach((folder) => fs.rmSync(folder, { recursive: true, force: true })));
  return () => {
    const folder = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
    folders.push(folder);
    return folder;
  };
}

export const PNG_BYTES = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');

export const IMAGE_MODEL = 'gemini-nano-banana-2.1';

export const imageAnswer = (bytes = PNG_BYTES) => ({
  steps: [
    { type: 'model_output', content: [{ type: 'text', text: 'Here is the picture.' }, { type: 'image', mime_type: 'image/jpeg', data: bytes.toString('base64') }] },
  ],
});

export function providerImaging(goodKey, { answer = imageAnswer() } = {}) {
  const heardRequests = [];
  return startProvider((request, response, recorded) => {
    const isImageRequest = request.method === 'POST' && new URL(request.url, 'http://fake').pathname === '/v1beta/interactions';
    if (!isImageRequest || request.headers['x-goog-api-key'] !== goodKey) {
      response.writeHead(401, { 'content-type': 'application/json' });
      response.end(JSON.stringify({ error: `rejected key ${request.headers['x-goog-api-key']}` }));
      return;
    }
    heardRequests.push({ headers: request.headers, body: JSON.parse(recorded.body) });
    response.writeHead(200, { 'content-type': 'application/json' });
    response.end(JSON.stringify(answer));
  }).then((provider) => ({ ...provider, heardRequests }));
}
