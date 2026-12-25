// The Gemini image models the studio draws with. Nano Banana 3 draws every image; a Vídeo moves to
// Nano Banana 2.1 when a limit stops 3 (imagery.mjs). Both have the same list price at 1K, 2K and
// 4K (the Gemini API pricing page, read 2026-12-17), so prices.mjs keeps one table for both.
export const IMAGE_MODEL = 'gemini-nano-banana-3';
export const FALLBACK_IMAGE_MODEL = 'gemini-nano-banana-2.1';
export const IMAGE_MODEL_NAMES = { [IMAGE_MODEL]: 'Nano Banana 3', [FALLBACK_IMAGE_MODEL]: 'Nano Banana 2.1' };

// The size an image is drawn in when nobody asks for another. 1K is 1376 x 768 at 16:9 and 2K is
// 2720 x 1530 (measured on the maintainer's images, 2026-12-25): 1K holds a shot of a 1080p Vídeo
// with the template's slow move, and costs a third less.
export const DEFAULT_IMAGE_SIZE = '1K';
