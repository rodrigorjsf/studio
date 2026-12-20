import crypto from 'node:crypto';
import fs from 'node:fs';

export function sha256Of(file) {
  const hash = crypto.createHash('sha256');
  const buffer = Buffer.alloc(1 << 20);
  const descriptor = fs.openSync(file, 'r');
  try {
    for (let read = fs.readSync(descriptor, buffer, 0, buffer.length, null); read > 0; read = fs.readSync(descriptor, buffer, 0, buffer.length, null)) {
      hash.update(buffer.subarray(0, read));
    }
  } finally {
    fs.closeSync(descriptor);
  }
  return hash.digest('hex');
}

export const sha256IfPresent = (file) => (fs.statSync(file, { throwIfNoEntry: false })?.isFile() ? sha256Of(file) : null);

export const jsonDigestOf = (value) => crypto.createHash('sha256').update(JSON.stringify(value)).digest('hex');
