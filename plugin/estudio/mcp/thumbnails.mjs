import {
  drawImage, geminiCredentials, imageRequestOf, requireGeneratedFolderFree,
} from './imagery.mjs';
import { refuseInput } from './outputs.mjs';
import { dollars, imageCost } from './prices.mjs';
import { Refusal } from './refusal.mjs';

export const THUMBNAIL_SIZE = '1K';
export const THUMBNAIL_ASPECT_RATIO = '16:9';
export const MAX_VARIANTS = 3;

const THUMBNAIL_FILE_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]*\.jpg$/i;
const REAL_PERSON_ADVICE = 'For a thumbnail, make this variant from the archive photograph with the miniatura command (origem "arquivo"), which treats the real photograph instead.';

const promptKey = (text) => text.trim().toLowerCase().replace(/\s+/g, ' ');

function variantRequest(args, variant, index) {
  const label = `Variant ${index + 1}`;
  const failWith = (message) => refuseInput(`${label}: ${message}`);
  if (typeof variant !== 'object' || variant === null || Array.isArray(variant)) throw failWith('must be an object with prompt, shows, era, absent, people and fileName.');
  if (typeof variant.fileName !== 'string' || !THUMBNAIL_FILE_NAME.test(variant.fileName)) throw failWith('the file name must be a plain name ending in .jpg, without folders.');
  try {
    return imageRequestOf({
      folder: args.folder,
      style: args.style,
      references: args.references,
      prompt: variant.prompt,
      shows: variant.shows,
      era: variant.era,
      absent: variant.absent,
      people: variant.people,
      rightHalf: variant.rightHalf,
      fileName: variant.fileName,
      aspectRatio: THUMBNAIL_ASPECT_RATIO,
      imageSize: THUMBNAIL_SIZE,
    });
  } catch (error) {
    if (!(error instanceof Refusal)) throw error;
    const advice = error.reason === 'forbidden' && variant.shows === 'real-person' ? ` ${REAL_PERSON_ADVICE}` : '';
    throw new Refusal(error.reason, `${label}: ${error.message}${advice}`, { ...error.details, variante: index + 1 });
  }
}

function requestsOf(args) {
  const { variants } = args;
  if (!Array.isArray(variants) || variants.length < 1 || variants.length > MAX_VARIANTS) {
    throw refuseInput(`Give from one to ${MAX_VARIANTS} variants: YouTube tests at most ${MAX_VARIANTS} thumbnails.`);
  }
  const requests = variants.map((variant, index) => variantRequest(args, variant, index));
  const prompts = new Set(variants.map(({ prompt }) => promptKey(prompt)));
  const files = new Set(variants.map(({ fileName }) => fileName.toLowerCase()));
  if (prompts.size !== variants.length) throw refuseInput('Every variant needs its own prompt: two variants draw the same scene.');
  if (files.size !== variants.length) throw refuseInput('Every variant needs its own file name.');
  return requests;
}

function totalCost(images) {
  const each = imageCost({ imageSize: THUMBNAIL_SIZE });
  return {
    usd: dollars(images.reduce((sum, image) => sum + image.cost.usd, 0)),
    basis: `${images.length} ${images.length === 1 ? 'image' : 'images'} at ${each.usd} USD each: ${each.basis}`,
    currency: each.currency,
    priceDate: each.priceDate,
  };
}

async function drawAll(requests, credentials, environment) {
  const images = [];
  for (const request of requests) {
    try {
      images.push(await drawImage(request, credentials, environment));
    } catch (error) {
      if (!(error instanceof Refusal) || images.length === 0) throw error;
      const made = images.map((image) => image.relativePath);
      const kept = images.map(({ relativePath, model }) => `${relativePath} (${model})`);
      const changed = images.find((image) => image.modelChange);
      throw new Refusal(error.reason, `${error.message} The images already made were kept: ${kept.join(', ')}.`, {
        ...error.details,
        feitas: made,
        modelos: Object.fromEntries(images.map(({ relativePath, model }) => [relativePath, model])),
        ...(changed ? { modelChange: changed.modelChange } : {}),
      });
    }
  }
  return images;
}

export async function generateThumbnails(args, environment) {
  const requests = requestsOf(args);
  const credentials = geminiCredentials(environment);
  requests.forEach((request) => requireGeneratedFolderFree(request.target));
  const images = await drawAll(requests, credentials, environment);
  const changed = images.find((image) => image.modelChange);
  return {
    ok: true,
    provider: 'gemini',
    aspectRatio: THUMBNAIL_ASPECT_RATIO,
    imageSize: THUMBNAIL_SIZE,
    images: images.map(({
      path, relativePath, mimeType, bytes, model, cost,
    }) => ({
      path, relativePath, mimeType, bytes, model, cost,
    })),
    // Why a variant moved to Nano Banana 2.1, when one did: the Diretor tells her in one line.
    ...(changed ? { modelChange: changed.modelChange } : {}),
    cost: totalCost(images),
  };
}
