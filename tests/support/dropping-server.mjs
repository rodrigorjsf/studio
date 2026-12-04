import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import http2 from 'node:http2';
import path from 'node:path';

export const opensslAvailable = () => spawnSync('openssl', ['version'], { stdio: 'ignore' }).status === 0;

export function selfSignedCertificate(folder) {
  const key = path.join(folder, 'key.pem');
  const cert = path.join(folder, 'cert.pem');
  const made = spawnSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', key, '-out', cert, '-subj', '/CN=localhost', '-days', '1'], { stdio: 'ignore' });
  if (made.status !== 0) throw new Error('openssl could not make a self-signed certificate');
  return { key: fs.readFileSync(key), cert: fs.readFileSync(cert) };
}

export function curlConfigRoutingEveryDownloadTo(port) {
  return `insecure\nconnect-to = "::127.0.0.1:${port}"\n`;
}

function rangeStart(header, length) {
  const start = /^bytes=(\d+)-$/.exec(header ?? '')?.[1];
  return start === undefined || Number(start) >= length ? 0 : Number(start);
}

function answerFor(body, rangeHeader) {
  const start = rangeStart(rangeHeader, body.length);
  if (start === 0) return { status: 200, headers: {}, content: body };
  return { status: 206, headers: { 'content-range': `bytes ${start}-${body.length - 1}/${body.length}` }, content: body.subarray(start) };
}

const firstHalf = (body) => body.subarray(0, Math.floor(body.length / 2));

export async function serverThatDropsTheFirstDownload({ files, protocol = 'http', certificate, host = '127.0.0.1' }) {
  const requests = [];
  const sockets = new Set();
  const sessions = new Set();

  function serve(name, rangeHeader, respond, dropAfterFirstHalf) {
    const body = files[name] ?? files['*'];
    const first = requests.length === 1;
    if (!body) return respond.notFound();
    if (first) return respond.dropAfter(body, dropAfterFirstHalf);
    const { status, headers, content } = answerFor(body, rangeHeader);
    return respond.send(status, { ...headers, 'content-length': content.length }, content);
  }

  const server = protocol === 'h2'
    ? http2.createSecureServer({ ...certificate, allowHTTP1: true })
    : http.createServer();

  if (protocol === 'h2') {
    server.on('session', (session) => {
      sessions.add(session);
      session.once('close', () => sessions.delete(session));
    });
    server.on('stream', (stream, headers) => {
      stream.on('error', () => {});
      const name = path.posix.basename(headers[':path']);
      requests.push({ name, range: headers.range });
      serve(name, headers.range, {
        notFound: () => { stream.respond({ ':status': 404 }); stream.end(); },
        dropAfter: (body) => {
          stream.respond({ ':status': 200, 'content-length': body.length });
          stream.write(firstHalf(body), () => stream.close(http2.constants.NGHTTP2_INTERNAL_ERROR));
        },
        send: (status, responseHeaders, content) => {
          stream.respond({ ':status': status, ...responseHeaders });
          stream.end(content);
        },
      });
    });
  } else {
    server.on('connection', (socket) => {
      sockets.add(socket);
      socket.once('close', () => sockets.delete(socket));
    });
    server.on('request', (request, response) => {
      const name = path.posix.basename(request.url);
      requests.push({ name, range: request.headers.range });
      serve(name, request.headers.range, {
        notFound: () => { response.writeHead(404); response.end(); },
        dropAfter: (body) => {
          response.writeHead(200, { 'content-length': body.length });
          response.write(firstHalf(body), () => request.socket.destroy());
        },
        send: (status, responseHeaders, content) => {
          response.writeHead(status, responseHeaders);
          response.end(content);
        },
      });
    });
  }

  await new Promise((resolve) => server.listen(0, host, resolve));
  return {
    port: server.address().port,
    requests,
    close: () => new Promise((resolve) => {
      sockets.forEach((socket) => socket.destroy());
      sessions.forEach((session) => session.destroy());
      server.close(resolve);
    }),
  };
}
