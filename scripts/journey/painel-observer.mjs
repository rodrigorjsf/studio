import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';

const RETRY_MS = 500;
const MESSAGE_END = '\n\n';
const DATA_PREFIX = 'data: ';

export function addressOf(dataFolder) {
  const painelFolder = path.join(dataFolder, 'painel');
  const keys = fs.existsSync(painelFolder) ? fs.readdirSync(painelFolder) : [];
  for (const key of keys) {
    try {
      const { port, token } = JSON.parse(fs.readFileSync(path.join(painelFolder, key, 'painel.json'), 'utf8'));
      return { port, token };
    } catch {
      continue;
    }
  }
  return null;
}

const lineOf = (record) => `${JSON.stringify(record)}\n`;

export function statesIn(chunks) {
  const messages = chunks.split(MESSAGE_END);
  const rest = messages.pop();
  const states = messages
    .map((message) => message.split('\n').find((row) => row.startsWith(DATA_PREFIX)))
    .filter(Boolean)
    .map((row) => JSON.parse(row.slice(DATA_PREFIX.length)));
  return { states, rest };
}

export function observe({ dataFolder, output, now = () => new Date() }) {
  fs.mkdirSync(path.dirname(output), { recursive: true });
  const record = (fields) => fs.appendFileSync(output, lineOf({ at: now().toISOString(), ...fields }));
  let stopped = false;
  let request = null;
  let timer = null;

  const retry = () => {
    if (!stopped) timer = setTimeout(connect, RETRY_MS);
  };

  function connect() {
    const address = addressOf(dataFolder);
    if (!address) return retry();
    record({ event: 'connected', port: address.port });
    let buffered = '';
    request = http.get({ host: '127.0.0.1', port: address.port, path: `/${address.token}/fluxo`, agent: false }, (response) => {
      response.setEncoding('utf8');
      response.on('data', (chunk) => {
        const { states, rest } = statesIn(buffered + chunk);
        buffered = rest;
        states.forEach((state) => record({ state }));
      });
      response.on('end', () => {
        record({ event: 'disconnected' });
        retry();
      });
    });
    request.on('error', retry);
    return undefined;
  }

  connect();
  return {
    stop() {
      stopped = true;
      clearTimeout(timer);
      request?.destroy();
    },
  };
}
