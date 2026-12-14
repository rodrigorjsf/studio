import { isObject } from './valores.mjs';

export const FOUND = 'encontrado';
export const NOTHING_FOUND = 'nenhum';
export const LISTA_STATUSES = [FOUND, NOTHING_FOUND];
export const SHOT_MEDIA = ['imagem', 'video'];

export const isLista = (output) => isObject(output) && Array.isArray(output.lista)
  && output.lista.every((entry) => isObject(entry) && Number.isInteger(entry.cena) && LISTA_STATUSES.includes(entry.status));
