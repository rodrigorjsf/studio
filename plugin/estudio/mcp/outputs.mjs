import fs from 'node:fs';
import path from 'node:path';
import { Refusal } from './refusal.mjs';

export const refuseInput = (message) => new Refusal('invalid', message);

export function requireVideoFolder(folder) {
  if (typeof folder !== 'string' || !path.isAbsolute(folder) || !fs.existsSync(folder) || !fs.statSync(folder).isDirectory()) {
    throw refuseInput('The Vídeo folder must be the absolute path of a folder that exists.');
  }
}

export function writeAtomically(file, data, what) {
  const temporary = `${file}.${process.pid}.partial`;
  try {
    fs.writeFileSync(temporary, data);
    fs.renameSync(temporary, file);
  } catch {
    fs.rmSync(temporary, { force: true });
    throw new Refusal('unwritable', `The studio could not write ${what} into the Vídeo folder. Check that the folder is writable and has room.`);
  }
}
