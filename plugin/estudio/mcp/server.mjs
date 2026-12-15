import { createInterface } from 'node:readline';
import { readFileSync } from 'node:fs';
import { stopArchiveSearches } from './archive-search.mjs';
import { Refusal } from './refusal.mjs';
import { tools, failure, refusal } from './tools.mjs';

const SUPPORTED_PROTOCOL_VERSIONS = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'];
const PARSE_ERROR = -32700;
const INVALID_REQUEST = -32600;
const METHOD_NOT_FOUND = -32601;
const INVALID_PARAMS = -32602;
const INTERNAL_ERROR = -32603;

const { version } = JSON.parse(readFileSync(new URL('../.claude-plugin/plugin.json', import.meta.url), 'utf8'));

const rpcError = (code, message) => ({ code, message });
const write = (message) => process.stdout.write(`${JSON.stringify({ jsonrpc: '2.0', ...message })}\n`);

// A long call, such as agy watching a whole Vídeo for most of an hour, tells the client it is
// still working: Claude Code aborts a call whose server sends nothing for its idle window (30
// minutes for a local server), and a progress notification starts that window again. Sent only
// when the client asked for progress with a progressToken.
const PROGRESS_INTERVAL_MS = Number(process.env.ESTUDIO_PROGRESS_INTERVAL_MS) > 0 ? Number(process.env.ESTUDIO_PROGRESS_INTERVAL_MS) : 60000;

function keepAlive(progressToken) {
  if (typeof progressToken !== 'string' && !Number.isInteger(progressToken)) return () => {};
  let progress = 0;
  const timer = setInterval(() => {
    progress += 1;
    write({ method: 'notifications/progress', params: { progressToken, progress, message: 'Still working.' } });
  }, PROGRESS_INTERVAL_MS);
  return () => clearInterval(timer);
}

const methods = {
  initialize: (params) => ({
    protocolVersion: SUPPORTED_PROTOCOL_VERSIONS.includes(params?.protocolVersion) ? params.protocolVersion : SUPPORTED_PROTOCOL_VERSIONS[0],
    capabilities: { tools: {} },
    serverInfo: { name: 'estudio-services', version },
  }),
  ping: () => ({}),
  'tools/list': () => ({
    tools: tools.map(({ name, description, inputSchema }) => ({ name, description, inputSchema })),
  }),
  'tools/call': async (params) => {
    const tool = tools.find((candidate) => candidate.name === params?.name);
    if (!tool) throw rpcError(INVALID_PARAMS, 'Unknown tool.');
    const stopProgress = keepAlive(params?._meta?.progressToken);
    try {
      return await tool.run(params.arguments ?? {}, process.env);
    } catch (error) {
      if (error instanceof Refusal) return refusal(error);
      return failure('The tool failed unexpectedly.');
    } finally {
      stopProgress();
    }
  },
};

async function handle(line) {
  let message;
  try {
    message = JSON.parse(line);
  } catch {
    return write({ id: null, error: rpcError(PARSE_ERROR, 'Parse error.') });
  }
  if (typeof message !== 'object' || message === null || typeof message.method !== 'string') {
    return write({ id: message?.id ?? null, error: rpcError(INVALID_REQUEST, 'Invalid request.') });
  }
  const { id, method, params } = message;
  const expectsAnswer = id !== undefined;
  if (!Object.hasOwn(methods, method)) {
    if (expectsAnswer) write({ id, error: rpcError(METHOD_NOT_FOUND, 'Method not found.') });
    return;
  }
  try {
    const result = await methods[method](params);
    if (expectsAnswer) write({ id, result });
  } catch (error) {
    if (expectsAnswer) write({ id, error: Number.isInteger(error?.code) ? error : rpcError(INTERNAL_ERROR, 'Internal error.') });
  }
}

createInterface({ input: process.stdin }).on('line', (line) => {
  if (line.trim()) handle(line);
}).on('close', stopArchiveSearches);
