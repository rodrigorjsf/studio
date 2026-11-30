export const SECOND_OPINION = 'second-opinion';

export const verdictOf = (checks) => {
  if (checks.some((entry) => entry.status === 'failed')) return 'reprovado';
  return checks.some((entry) => entry.status === 'inconclusive') ? 'inconclusivo' : 'aprovado';
};

export function withSecondOpinion(record, entry) {
  const checks = [...(record.checks ?? []).filter((own) => own.check !== SECOND_OPINION), entry];
  return { ...record, checks, veredito: verdictOf(checks) };
}

export const findingsText = (summary, findings) => [summary, ...findings.map(({ at, message }) => (at ? `${at} ${message}` : message))].join(' ');
