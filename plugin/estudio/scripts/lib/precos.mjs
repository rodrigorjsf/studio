import { PRICE_DATE } from '../../mcp/prices.mjs';
import { isStale } from './plataforma.mjs';

export const PRICE_STALE_AFTER_MONTHS = 3;

export const nowOf = () => new Date(process.env.ESTUDIO_NOW ?? Date.now());

export function priceTableState(now = nowOf()) {
  const desatualizada = isStale(PRICE_DATE, now, PRICE_STALE_AFTER_MONTHS);
  return {
    data: PRICE_DATE,
    desatualizada,
    aviso: desatualizada
      ? `The price table was last checked on ${PRICE_DATE}, more than ${PRICE_STALE_AFTER_MONTHS} months ago. Providers may charge differently now, so every estimate and cost is approximate: say so before she approves.`
      : null,
  };
}
