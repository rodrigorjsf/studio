import fs from 'node:fs';
import path from 'node:path';
import { GERADOS } from '../scripts/lib/layout.mjs';
import { API_REVISION, INTERACTIONS_PATH, lastOutputBlock } from './gemini-interactions.mjs';
import { refuseInput, requireVideoFolder, writeAtomically } from './outputs.mjs';
import { imageCost } from './prices.mjs';
import { post } from './provider-call.mjs';
import { Refusal } from './refusal.mjs';
import { SERVICES, credentialsOf, requestTimeoutMs } from './services.mjs';

export const IMAGE_MODEL = 'gemini-nano-banana-2.1';
export const ASPECT_RATIOS = ['1:1', '1:4', '1:8', '2:3', '3:2', '3:4', '4:1', '4:3', '4:5', '5:4', '8:1', '9:16', '16:9', '21:9'];
export const IMAGE_SIZES = ['1K', '2K', '4K'];
export const SHOWS = ['place', 'object', 'scene', 'crowd', 'invented-figure', 'abstract'];

const DEFAULT_ASPECT_RATIO = '16:9';
const DEFAULT_IMAGE_SIZE = '2K';
const IMAGE_TIMEOUT_MS = 120000;
const MAX_REFERENCES = 14;
const NO_TEXT_CLAUSE = 'Absolutely no text, no letters, no numbers, no logos, no watermark.';
const IMAGE_MIME_TYPES = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp' };
// The image model answers only JPEG (a request for image/png is refused with HTTP 400).
const OUTPUT_FILE_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]*\.jpe?g$/i;
const OUTPUT_MIME_TYPE = 'image/jpeg';
const NOT_A_LETTER_OR_DIGIT = '(?<![\\p{L}\\p{N}])';
const NOT_FOLLOWED_BY_LETTER_OR_DIGIT = '(?![\\p{L}\\p{N}])';
const DOCUMENT_WORDS = new RegExp(`${NOT_A_LETTER_OR_DIGIT}(?:newspapers?|headlines?|front pages?|magazine covers?|telegrams?|passports?|certificates?|contracts?|receipts?|diplomas?|documents?|id cards?|(?:handwritten|typed|written|sealed|an?|the) letter|manchetes?|jornal|jornais|revistas?|telegramas?|passaportes?|certid(?:ão|ões)|contratos?|recibos?|documentos?|identidades?|(?:uma|a) carta)${NOT_FOLLOWED_BY_LETTER_OR_DIGIT}`, 'iu');

const FORBIDDEN = {
  document: 'The studio never generates a document: a newspaper page, a letter, a certificate or any paper that appears in the video must be the real archive item. Look for it in the free-licence and archive sources first, or leave it out.',
  'real-person': 'The studio never generates the face of a real person who exists in photographs: show the real photograph from an archive, or an anonymous figure seen from behind or in silhouette.',
};

const forbid = (kind) => new Refusal('forbidden', FORBIDDEN[kind]);

function readReference(file) {
  try {
    return fs.readFileSync(file);
  } catch {
    throw refuseInput(`The reference ${file} could not be read. Check that the file is readable, or leave it out.`);
  }
}

const unwritableFolder = (folder) => new Refusal('unwritable', `The studio could not make the folder ${folder} for the image. Check that no file has that name and that the Vídeo folder is writable.`);

export function requireGeneratedFolderFree(target) {
  const folder = path.dirname(target);
  const found = fs.statSync(folder, { throwIfNoEntry: false });
  if (found && !found.isDirectory()) throw unwritableFolder(folder);
}

function makeGeneratedFolder(target) {
  const folder = path.dirname(target);
  try {
    fs.mkdirSync(folder, { recursive: true });
  } catch {
    throw unwritableFolder(folder);
  }
}

function referencesOf(paths) {
  if (paths === undefined) return [];
  if (!Array.isArray(paths) || paths.length > MAX_REFERENCES) throw refuseInput(`References must be a list of at most ${MAX_REFERENCES} image files.`);
  return paths.map((file) => {
    const mimeType = typeof file === 'string' ? IMAGE_MIME_TYPES[path.extname(file).toLowerCase()] : undefined;
    if (!mimeType || !path.isAbsolute(file) || !fs.statSync(file, { throwIfNoEntry: false })?.isFile()) {
      throw refuseInput('Each reference must be the absolute path of an image file (png, jpg or webp) that exists.');
    }
    return { type: 'image', mime_type: mimeType, data: readReference(file).toString('base64') };
  });
}

export function drawablePrompt({ prompt, shows, style }) {
  if (typeof prompt !== 'string' || prompt.trim() === '') throw refuseInput('There is no prompt to draw.');
  if (!SHOWS.includes(shows) && !Object.hasOwn(FORBIDDEN, shows ?? '')) throw refuseInput(`Say what the image shows: one of ${SHOWS.join(', ')}.`);
  if (Object.hasOwn(FORBIDDEN, shows)) throw forbid(shows);
  const documentWords = DOCUMENT_WORDS.exec(prompt)?.[0];
  if (documentWords) {
    throw new Refusal('forbidden', `The prompt reads as a document ("${documentWords}"). ${FORBIDDEN.document}`, { matched: documentWords });
  }
  const styleText = typeof style === 'string' ? style.trim() : '';
  return [prompt.trim(), styleText, NO_TEXT_CLAUSE].filter(Boolean).join(' ');
}

export function imageRequestOf(args) {
  const { folder, fileName } = args;
  const text = drawablePrompt(args);
  requireVideoFolder(folder);
  if (typeof fileName !== 'string' || !OUTPUT_FILE_NAME.test(fileName)) throw refuseInput('The file name must be a plain name ending in .jpg, without folders: Gemini draws images only as JPEG.');
  const aspectRatio = args.aspectRatio ?? DEFAULT_ASPECT_RATIO;
  if (!ASPECT_RATIOS.includes(aspectRatio)) throw refuseInput(`The frame must be one of: ${ASPECT_RATIOS.join(', ')}.`);
  const imageSize = args.imageSize ?? DEFAULT_IMAGE_SIZE;
  if (!IMAGE_SIZES.includes(imageSize)) throw refuseInput(`The size must be one of: ${IMAGE_SIZES.join(', ')}.`);
  const references = referencesOf(args.references);
  const target = path.join(folder, GERADOS, fileName);
  if (fs.existsSync(target)) throw new Refusal('exists', 'A file with that name is already in the Vídeo\'s gerados folder. Use a new name for a redo.');
  return {
    text,
    references,
    aspectRatio,
    imageSize,
    mimeType: OUTPUT_MIME_TYPE,
    target,
    fileName,
  };
}

function imageOf(payload) {
  let answer;
  try {
    answer = JSON.parse(payload.toString('utf8'));
  } catch {
    answer = null;
  }
  const data = lastOutputBlock(answer, 'image')?.data;
  const bytes = typeof data === 'string' && data !== '' ? Buffer.from(data, 'base64') : null;
  if (!bytes) throw new Refusal('unexpected', `${SERVICES.gemini.label} answered without an image, so the image could not be made. Try again in a few minutes.`);
  return bytes;
}

export async function generateImage(args, environment) {
  const request = imageRequestOf(args);
  const credentials = geminiCredentials(environment);
  requireGeneratedFolderFree(request.target);
  return drawImage(request, credentials, environment);
}

export function geminiCredentials(environment) {
  const { key, baseUrl, missing } = credentialsOf('gemini', environment);
  if (missing) throw new Refusal('missing', missing);
  return { key, baseUrl };
}

export async function drawImage(request, { key, baseUrl }, environment) {
  const payload = await post({
    serviceId: 'gemini',
    url: `${baseUrl}${INTERACTIONS_PATH}`,
    headers: { 'x-goog-api-key': key, 'content-type': 'application/json', 'api-revision': API_REVISION },
    body: JSON.stringify({
      model: IMAGE_MODEL,
      input: [{ type: 'text', text: request.text }, ...request.references],
      response_format: { type: 'image', mime_type: request.mimeType, aspect_ratio: request.aspectRatio, image_size: request.imageSize },
    }),
    timeoutMs: requestTimeoutMs(environment, IMAGE_TIMEOUT_MS),
    purpose: 'the image',
    alsoCheck: 'that every reference image is one the model accepts',
  });
  const bytes = imageOf(payload);
  makeGeneratedFolder(request.target);
  writeAtomically(request.target, bytes, 'the image');

  return {
    ok: true,
    provider: 'gemini',
    model: IMAGE_MODEL,
    path: request.target,
    relativePath: `${GERADOS}/${request.fileName}`,
    mimeType: request.mimeType,
    bytes: bytes.length,
    aspectRatio: request.aspectRatio,
    imageSize: request.imageSize,
    references: request.references.length,
    cost: imageCost({ imageSize: request.imageSize }),
  };
}
