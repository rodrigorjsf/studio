import fs from 'node:fs';
import path from 'node:path';

const METRICS = ['costUSD', 'outputTokens', 'freshInputTokens', 'cacheReadTokens'];
const MODEL_FIELDS = {
  inputTokens: 'inputTokens', outputTokens: 'outputTokens', cacheReadTokens: 'cacheReadInputTokens', cacheCreationTokens: 'cacheCreationInputTokens',
};

const sum = (values) => values.reduce((total, value) => total + value, 0);
const mean = (values) => sum(values) / values.length;
const range = (values) => Math.max(...values) - Math.min(...values);
const rounded = (value) => Math.round(value * 10000) / 10000;

function lastResultOfEachSession(folder) {
  const turnsFolder = path.join(folder, 'turns');
  const results = fs.readdirSync(turnsFolder).filter((name) => /^\d+\.json$/.test(name)).sort()
    .map((name) => JSON.parse(fs.readFileSync(path.join(turnsFolder, name), 'utf8')))
    .filter((result) => result.session_id && result.modelUsage);
  return new Map(results.map((result) => [result.session_id, result]));
}

export function tokensOf(folder) {
  const sessions = [...lastResultOfEachSession(folder).values()];
  const models = sessions.flatMap((result) => Object.values(result.modelUsage));
  const total = Object.fromEntries(Object.entries(MODEL_FIELDS).map(([name, field]) => [name, sum(models.map((model) => model[field] ?? 0))]));
  return {
    sessions: sessions.length,
    modelTurns: sum(sessions.map((result) => result.num_turns ?? 0)),
    costUSD: rounded(sum(sessions.map((result) => result.total_cost_usd ?? 0))),
    outputTokens: total.outputTokens,
    freshInputTokens: total.inputTokens + total.cacheCreationTokens,
    cacheReadTokens: total.cacheReadTokens,
  };
}

function spreadOf(groups) {
  return Object.fromEntries(METRICS.map((metric) => {
    const ranges = Object.values(groups).filter((runs) => runs.length >= 2).map((runs) => range(runs.map((run) => run[metric])));
    return [metric, ranges.length === 0 ? null : rounded(Math.max(...ranges))];
  }));
}

export function compareTokens(labelled) {
  const runs = labelled.map(({ label, folder }) => ({ label, folder, ...tokensOf(folder) }));
  const groups = { open: runs.filter((run) => run.label === 'open'), closed: runs.filter((run) => run.label === 'closed') };
  const noise = spreadOf(groups);
  const difference = Object.fromEntries(METRICS.map((metric) => [metric, rounded(mean(groups.open.map((run) => run[metric])) - mean(groups.closed.map((run) => run[metric])))]));
  const withinNoise = Object.fromEntries(METRICS.map((metric) => [metric, noise[metric] === null ? null : Math.abs(difference[metric]) <= noise[metric]]));
  return {
    runs, noise, difference, withinNoise,
  };
}

export function markdownOfTokens(report) {
  const head = `| Run | Painel | Cost USD | Output tokens | Fresh input tokens | Cache read tokens |\n|${' --- |'.repeat(6)}`;
  const rows = report.runs.map((run) => `| ${path.basename(run.folder)} | ${run.label} | ${run.costUSD} | ${run.outputTokens} | ${run.freshInputTokens} | ${run.cacheReadTokens} |`);
  const line = (name, values) => `| ${name} | | ${METRICS.map((metric) => values[metric] ?? 'n/a').join(' | ')} |`;
  return [head, ...rows, line('open minus closed (mean)', report.difference), line('noise (widest spread of runs with the same Painel)', report.noise), line('within the noise', report.withinNoise)].join('\n');
}
