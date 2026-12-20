import { execFile } from 'node:child_process';
import http from 'node:http';
import { promisify } from 'node:util';

const run = promisify(execFile);

const server = http.createServer((request, response) => {
  response.end(`painel ${request.url}`);
});

await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const { port } = server.address();
const fetchFromWindows = (host) => run('powershell.exe', [
  '-NoProfile', '-Command',
  `[Text.Encoding]::UTF8.GetString((Invoke-WebRequest -UseBasicParsing -TimeoutSec 10 http://${host}:${port}/token-123).Content)`,
]).then(({ stdout }) => ({ output: stdout.trim() }), (error) => ({ error: String(error.stderr ?? error).slice(0, 200) }));

const results = {};
for (const host of ['127.0.0.1', 'localhost']) {
  results[host] = await fetchFromWindows(host);
}
const windowsVersion = (await run('cmd.exe', ['/c', 'ver'], { cwd: '/mnt/c' })).stdout.trim();
console.log(JSON.stringify({ listeningOn: `127.0.0.1:${port}`, windows: windowsVersion, results }, null, 2));
server.close();
