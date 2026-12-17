import http from 'node:http';
import https from 'node:https';
import path from 'node:path';

const GATE_POLL_MILLISECONDS = 20;

function rangeStart(header, length) {
  const start = /^bytes=(\d+)-$/.exec(header ?? '')?.[1];
  return start === undefined || Number(start) >= length ? 0 : Number(start);
}

function answerFor(body, rangeHeader) {
  const start = rangeStart(rangeHeader, body.length);
  if (start === 0) return { status: 200, headers: {}, content: body };
  return { status: 206, headers: { 'content-range': `bytes ${start}-${body.length - 1}/${body.length}` }, content: body.subarray(start) };
}

export async function slowDownloadServer({
  files, matching = [], fallback = null, holdMilliseconds = 120, meetAt = 2, giveUpMilliseconds = 20000, certificate = null, host = '127.0.0.1',
}) {
  const requests = [];
  const sockets = new Set();
  let inFlight = 0;
  let peak = 0;
  let metBefore = false;

  const bodyOf = (name) => files[name] ?? matching.find(([pattern]) => pattern.test(name))?.[1] ?? fallback;

  const waitForTheOthers = async () => {
    const until = Date.now() + giveUpMilliseconds;
    while (!metBefore && Date.now() < until) {
      if (inFlight >= meetAt) metBefore = true;
      else await new Promise((resolve) => { setTimeout(resolve, GATE_POLL_MILLISECONDS); });
    }
    metBefore = true;
  };

  const handle = async (request, response) => {
    const name = path.posix.basename(request.url);
    requests.push({ name, range: request.headers.range });
    const body = bodyOf(name);
    if (!body) {
      response.writeHead(404);
      response.end();
      return;
    }
    inFlight += 1;
    peak = Math.max(peak, inFlight);
    let counted = true;
    const release = () => {
      if (counted) inFlight -= 1;
      counted = false;
    };
    response.once('close', release);
    await waitForTheOthers();
    await new Promise((resolve) => { setTimeout(resolve, holdMilliseconds); });
    if (response.destroyed) return;
    const { status, headers, content } = answerFor(body, request.headers.range);
    response.writeHead(status, { ...headers, 'content-length': content.length });
    response.end(content);
  };

  const server = certificate ? https.createServer(certificate, handle) : http.createServer(handle);
  server.on('connection', (socket) => {
    sockets.add(socket);
    socket.once('close', () => sockets.delete(socket));
  });
  await new Promise((resolve) => { server.listen(0, host, resolve); });
  return {
    port: server.address().port,
    requests,
    peak: () => peak,
    inFlight: () => inFlight,
    close: () => new Promise((resolve) => {
      sockets.forEach((socket) => socket.destroy());
      server.close(resolve);
    }),
  };
}
