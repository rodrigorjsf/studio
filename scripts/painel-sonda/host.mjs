import { spawn } from 'node:child_process';
import readline from 'node:readline';

const GRACE_MS = 5000;

export const userMessage = (text) => ({
  type: 'user',
  message: { role: 'user', content: [{ type: 'text', text }] },
  parent_tool_use_id: null,
});

const controlRequest = (id, request) => ({ type: 'control_request', request_id: id, request });

const controlResponse = (id, response) => ({
  type: 'control_response',
  response: { subtype: 'success', request_id: id, response },
});

export function runSession({
  binary, args, env, cwd, prompts, decide, minResults = prompts.length, shouldInterrupt = () => false,
  interruptDelayMs = 0, settleMs = 2000, timeoutMs = 600000, onMessage = () => {},
}) {
  const child = spawn(binary, args, { cwd, env, stdio: ['pipe', 'pipe', 'pipe'] });
  const messages = [];
  const stderr = [];
  const remaining = [...prompts];
  let counter = 0;
  let interrupted = false;
  let results = 0;
  const send = (object) => child.stdin.write(`${JSON.stringify(object)}\n`);
  const nextId = (label) => `req_${(counter += 1)}_${label}`;

  child.stderr.on('data', (chunk) => stderr.push(chunk.toString('utf8')));
  child.stdin.on('error', () => {});

  const sendNextPrompt = () => {
    if (remaining.length > 0) send(userMessage(remaining.shift()));
    else if (results >= minResults) setTimeout(() => child.stdin.end(), settleMs);
  };

  const answerPermission = async (message) => {
    const { request } = message;
    const decision = await decide(request, messages);
    send(controlResponse(message.request_id, decision));
  };

  const handle = (message) => {
    messages.push(message);
    onMessage(message);
    if (!interrupted && shouldInterrupt(message, messages)) {
      interrupted = true;
      setTimeout(() => send(controlRequest(nextId('interrupt'), { subtype: 'interrupt' })), interruptDelayMs);
    }
    if (message.type === 'control_request' && message.request?.subtype === 'can_use_tool') {
      answerPermission(message);
      return;
    }
    if (message.type === 'result') {
      results += 1;
      sendNextPrompt();
    }
  };

  readline.createInterface({ input: child.stdout }).on('line', (line) => {
    try {
      handle(JSON.parse(line));
    } catch {
      messages.push({ type: 'unparsed', line });
    }
  });

  const exited = new Promise((resolve) => child.on('close', (code, signal) => resolve({ code, signal })));
  const timer = setTimeout(() => {
    child.kill('SIGTERM');
    setTimeout(() => child.kill('SIGKILL'), GRACE_MS).unref();
  }, timeoutMs);

  send(controlRequest(nextId('initialize'), { subtype: 'initialize', hooks: null }));
  sendNextPrompt();

  return exited.then(({ code, signal }) => {
    clearTimeout(timer);
    return { code, signal, messages, stderr: stderr.join(''), results };
  });
}

export function runPrint({
  binary, args, env, cwd, timeoutMs = 600000,
}) {
  const child = spawn(binary, args, { cwd, env, stdio: ['ignore', 'pipe', 'pipe'] });
  const stdout = [];
  const stderr = [];
  child.stdout.on('data', (chunk) => stdout.push(chunk.toString('utf8')));
  child.stderr.on('data', (chunk) => stderr.push(chunk.toString('utf8')));
  const timer = setTimeout(() => {
    child.kill('SIGTERM');
    setTimeout(() => child.kill('SIGKILL'), GRACE_MS).unref();
  }, timeoutMs);
  return new Promise((resolve) => child.on('close', (code, signal) => {
    clearTimeout(timer);
    const messages = stdout.join('').split('\n').filter(Boolean).flatMap((line) => {
      try {
        return [JSON.parse(line)];
      } catch {
        return [{ type: 'unparsed', line }];
      }
    });
    resolve({ code, signal, messages, stderr: stderr.join('') });
  }));
}
