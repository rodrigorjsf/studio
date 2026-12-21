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
const rounded1 = (value) => Math.round(value * 10) / 10;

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

function personaTokensOf(folder) {
  const kinds = new Map();
  const finalTokens = new Map();
  for (const name of fs.readdirSync(path.join(folder, 'turns')).filter((file) => file.endsWith('.jsonl')).sort()) {
    for (const line of fs.readFileSync(path.join(folder, 'turns', name), 'utf8').split('\n')) {
      if (!line.includes('"task_')) continue;
      const event = JSON.parse(line);
      if (event.subtype === 'task_started' && event.task_type === 'local_agent') kinds.set(event.task_id, event.subagent_type);
      if (event.subtype === 'task_progress' && event.usage?.total_tokens !== undefined) finalTokens.set(event.task_id, event.usage.total_tokens);
    }
  }
  const byKind = new Map();
  for (const [id, kind] of kinds) {
    if (finalTokens.has(id)) byKind.set(kind, [...(byKind.get(kind) ?? []), finalTokens.get(id)]);
  }
  return byKind;
}

function personaComparison(runs) {
  const kinds = [...new Set(runs.flatMap((run) => [...run.personaTokens.keys()]))].sort();
  return Object.fromEntries(kinds.map((kind) => {
    const condition = (label) => runs.filter((run) => run.label === label && run.personaTokens.has(kind)).map((run) => run.personaTokens.get(kind));
    const open = condition('open');
    const closed = condition('closed');
    const pooled = (groups) => (groups.length === 0 ? null : mean(groups.flat()));
    const spreads = [open, closed].filter((groups) => groups.length >= 2).map((groups) => range(groups.map(mean)));
    const noise = spreads.length === 0 ? null : rounded1(Math.max(...spreads));
    const difference = open.length === 0 || closed.length === 0 ? null : rounded1(pooled(open) - pooled(closed));
    const summary = (groups) => ({ runs: groups.flat().length, tokensPerRun: groups.length === 0 ? null : rounded1(pooled(groups)) });
    return [kind, {
      open: summary(open), closed: summary(closed), noise, difference, withinNoise: noise === null || difference === null ? null : Math.abs(difference) <= noise,
    }];
  }));
}

export function compareTokens(labelled) {
  const runs = labelled.map(({ label, folder }) => ({
    label, folder, ...tokensOf(folder), personaTokens: personaTokensOf(folder),
  }));
  const groups = { open: runs.filter((run) => run.label === 'open'), closed: runs.filter((run) => run.label === 'closed') };
  const noise = spreadOf(groups);
  const difference = Object.fromEntries(METRICS.map((metric) => [metric, rounded(mean(groups.open.map((run) => run[metric])) - mean(groups.closed.map((run) => run[metric])))]));
  const withinNoise = Object.fromEntries(METRICS.map((metric) => [metric, noise[metric] === null ? null : Math.abs(difference[metric]) <= noise[metric]]));
  return {
    runs: runs.map(({ personaTokens, ...run }) => run), noise, difference, withinNoise, personas: personaComparison(runs),
  };
}

export function markdownOfTokens(report) {
  const head = `| Run | Painel | Cost USD | Output tokens | Fresh input tokens | Cache read tokens |\n|${' --- |'.repeat(6)}`;
  const rows = report.runs.map((run) => `| ${path.basename(run.folder)} | ${run.label} | ${run.costUSD} | ${run.outputTokens} | ${run.freshInputTokens} | ${run.cacheReadTokens} |`);
  const line = (name, values) => `| ${name} | | ${METRICS.map((metric) => values[metric] ?? 'n/a').join(' | ')} |`;
  const yesNo = (value) => (value === null ? 'n/a' : (value ? 'yes' : 'no'));
  const kindLines = Object.entries(report.personas).map(([kind, row]) => `| ${kind.replace('estudio:', '')} | ${row.open.tokensPerRun ?? 'n/a'} (${row.open.runs} runs) | ${row.closed.tokensPerRun ?? 'n/a'} (${row.closed.runs} runs) | ${row.difference ?? 'n/a'} | ${row.noise ?? 'n/a'} | ${yesNo(row.withinNoise)} |`);
  const kinds = `| Persona | Painel open | Painel closed | Open minus closed | Noise | Within the noise |\n|${' --- |'.repeat(6)}\n${kindLines.join('\n')}`;
  return [head, ...rows, line('open minus closed (mean)', report.difference), line('noise (widest spread of runs with the same Painel)', report.noise), line('within the noise', report.withinNoise), '', kinds].join('\n');
}
