// What reading the words of a video request can catch before it is paid for. Each is a notice, never a
// refusal: whoever wrote the request fixes it or says why it stays.
const FORBIDS_TEXT = /\bno (?:readable |written )?text\b/i;
const TEXT = /\btext\b/i;
// The model draws what is named, so the machine that carries the camera ends up in the picture.
const CAMERA_GEAR = /\b(?:drone|dolly|crane|gimbal|steadicam|tripod|helicopter|fpv|camera (?:operator|crew|rig)|film crew)\b/i;
// Written to keep the eyes away as much as to bring them: either way they go to the lens.
const EYES_ON_CAMERA = /\b(?:(?:look|star|gaz|glanc)(?:e|es|s|ing)?\s+(?:\w+\s+){0,2}(?:at|into|to|towards?)|facing)\s+(?:the\s+)?(?:camera|lens|viewer)\b/i;
const EMPTY_PRAISE = /\b(?:epic|cinematic|masterpiece|breathtaking|stunning|award-winning|(?:ultra|hyper)[- ]?realistic|[48]k)\b/i;

const FOUND = [
  ['names-camera-gear', CAMERA_GEAR],
  ['eyes-on-camera', EYES_ON_CAMERA],
  ['empty-praise', EMPTY_PRAISE],
];

export function requestNotices({ id, pedido, evitar = [], referencias = [] }, { prefixo, evitar: nunca = [] } = {}) {
  if (typeof pedido !== 'string' || pedido.trim() === '') return [];
  const say = (code, extra = {}) => ({ code, plano: id, ...extra });
  const fixed = prefixo?.trim() ?? '';
  const words = pedido.trim();
  const own = fixed && words.startsWith(fixed) ? words.slice(fixed.length) : words;
  return [
    ...referencias.map(({ arquivo }, index) => ({ arquivo, numero: index + 1 }))
      .filter(({ numero }) => !new RegExp(`\\bimage[\\s_]*${numero}\\b`, 'i').test(words))
      .map((picture) => say('picture-without-a-job', picture)),
    ...FOUND.map(([code, pattern]) => [code, pattern.exec(own)?.[0]]).filter(([, achado]) => achado).map(([code, achado]) => say(code, { achado })),
    ...(FORBIDS_TEXT.test(words) || [...nunca, ...evitar].some((item) => TEXT.test(item)) ? [] : [say('text-not-forbidden')]),
  ];
}
