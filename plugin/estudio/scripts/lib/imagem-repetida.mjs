import { isObject, isText, sameText } from './valores.mjs';

const isPictureShot = (cena) => isObject(cena) && ['arquivo', 'ia'].includes(cena.tipo);

// A picture shown twice in one Vídeo. A shot that means to show an earlier one's picture again says
// so in `reaproveitamento`, the number of that shot; a repetition nobody declared is only an aviso.
export function reuseProblem(cenas, n) {
  const { reaproveitamento: earlier } = cenas[n - 1];
  if (earlier === undefined) return null;
  if (!Number.isInteger(earlier) || earlier < 1 || earlier > cenas.length) return `reaproveitamento must be the number of an earlier shot, not ${JSON.stringify(earlier)}`;
  if (earlier >= n) return `reaproveitamento names shot ${earlier}, which does not come before this one`;
  const [cena, shown] = [cenas[n - 1], cenas[earlier - 1]];
  if (!isPictureShot(cena) || !isPictureShot(shown)) return `reaproveitamento shows a picture again, and ${isPictureShot(cena) ? `shot ${earlier}` : 'this shot'} is neither arquivo nor ia`;
  if (shown.tipo !== cena.tipo) return `reaproveitamento shows the picture of shot ${earlier} again, which is ${shown.tipo}: give this shot the same tipo`;
  if (shown.reaproveitamento !== undefined) return `reaproveitamento names shot ${earlier}, which is itself a reuse: name the shot that showed the picture first`;
  if (isText(cena.ativo) && isText(shown.ativo) && cena.ativo !== shown.ativo) return `reaproveitamento names shot ${earlier}, but the two hold different files`;
  return null;
}

export const isReuse = (cenas, n) => cenas[n - 1]?.reaproveitamento !== undefined && reuseProblem(cenas, n) === null;

const requestOf = (cena) => (cena.tipo === 'arquivo' ? cena.busca : cena.visual);

// One search can bring two different pictures, so what was asked for counts only while a file is
// missing; after that the file decides.
function sameRequest(one, other) {
  if (isText(one.ativo) || isText(other.ativo) || one.tipo !== other.tipo) return false;
  return isText(requestOf(one)) && isText(requestOf(other)) && sameText(requestOf(one), requestOf(other));
}

const sameFile = (one, other) => isText(one.ativo) && one.ativo === other.ativo;

export function imageRepeats(cenas) {
  return cenas.flatMap((cena, index) => {
    if (!isPictureShot(cena) || cena.reaproveitamento !== undefined) return [];
    const earlier = cenas.slice(0, index).findIndex((other) => isPictureShot(other) && (sameFile(cena, other) || sameRequest(cena, other)));
    if (earlier === -1) return [];
    return [sameFile(cena, cenas[earlier])
      ? `cena ${index + 1}: shows the same file as shot ${earlier + 1} (${cena.ativo}): give it another picture, or write "reaproveitamento": ${earlier + 1} when the story comes back to it on purpose`
      : `cena ${index + 1}: asks for the same picture as shot ${earlier + 1}: ask for another one, or write "reaproveitamento": ${earlier + 1} when the story comes back to it on purpose`];
  });
}
