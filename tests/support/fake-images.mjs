import { startProvider } from './mcp-session.mjs';

export const PNG_BYTES = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');

export const IMAGE_MODEL = 'gemini-nano-banana-2.1';

export const imageAnswer = (bytes = PNG_BYTES) => ({
  steps: [
    { type: 'model_output', content: [{ type: 'text', text: 'Here is the picture.' }, { type: 'image', mime_type: 'image/png', data: bytes.toString('base64') }] },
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
