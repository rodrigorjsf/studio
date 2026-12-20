import fs from 'node:fs';

const recordFile = process.env.ESTUDIO_TEST_FETCH_LOG;
const allowedHost = new URL(process.env.ESTUDIO_TEST_FETCH_ALLOWED_URL).host;
const realFetch = globalThis.fetch;

globalThis.fetch = async (input, init = {}) => {
  const url = new URL(typeof input === 'string' || input instanceof URL ? input : input.url);
  fs.appendFileSync(recordFile, `${JSON.stringify({ method: init.method ?? 'GET', host: url.host, path: url.pathname })}\n`);
  if (url.host !== allowedHost) throw new TypeError(`fetch to ${url.host} refused by the test`);
  return realFetch(input, init);
};
