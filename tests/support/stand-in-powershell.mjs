import fs from 'node:fs';
import path from 'node:path';

const SCRIPT = `#!${process.execPath}
const fs = require('node:fs');
const argv = process.argv.slice(2);
const script = Buffer.from(argv[argv.indexOf('-EncodedCommand') + 1], 'base64').toString('utf16le');
let input = '';
process.stdin.on('data', (part) => { input += part; });
process.stdin.on('end', () => {
  const unseal = script.includes('Unprotect');
  fs.appendFileSync(process.env.ESTUDIO_TEST_POWERSHELL_LOG, JSON.stringify({ argv, unseal }) + '\\n');
  if (unseal) process.stdout.write(Buffer.from(input.trim(), 'base64').reverse().toString('utf8'));
  else process.stdout.write(Buffer.from(input, 'utf8').reverse().toString('base64'));
});
`;

export function placeStandInPowershell(folder) {
  const bin = path.join(folder, 'bin');
  fs.mkdirSync(bin, { recursive: true });
  const file = path.join(bin, 'powershell.exe');
  fs.writeFileSync(file, SCRIPT, { mode: 0o755 });
  return { bin, log: path.join(folder, 'powershell-calls.jsonl') };
}

export const callsOfStandInPowershell = (log) => (fs.existsSync(log) ? fs.readFileSync(log, 'utf8').trim().split('\n').filter(Boolean).map((line) => JSON.parse(line)) : []);
