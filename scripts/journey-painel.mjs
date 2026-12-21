#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { failWith } from './journey/evidence-folder.mjs';
import { comparePainel, markdownOfComparison, resultsOf } from './journey/painel-comparison.mjs';
import { observe } from './journey/painel-observer.mjs';
import { compareTokens, markdownOfTokens } from './journey/painel-tokens.mjs';

const USAGE = [
  'usage: node scripts/journey-painel.mjs observe <verify-estudio evidence folder> <plugin data folder>',
  '       node scripts/journey-painel.mjs compare <verify-estudio evidence folder> [--markdown]',
  '       node scripts/journey-painel.mjs results <verify-estudio evidence folder>',
  '       node scripts/journey-painel.mjs tokens open=<evidence folder> closed=<evidence folder> [closed=<evidence folder>|open=<evidence folder>...] [--markdown]',
].join('\n');

const fail = failWith('journey-painel');
const [command, evidence, ...rest] = process.argv.slice(2);

function observeUntilStopped(data) {
  const observer = observe({ dataFolder: data, output: path.join(evidence, 'painel', 'estados.jsonl') });
  const stop = () => {
    observer.stop();
    process.exit(0);
  };
  process.on('SIGTERM', stop);
  process.on('SIGINT', stop);
}

function compare(markdown) {
  const missing = ['turns', path.join('painel', 'estados.jsonl')].find((entry) => !fs.existsSync(path.join(evidence, entry)));
  if (missing) fail(`${evidence} has no ${missing.split(path.sep).join('/')}`);
  const report = comparePainel(evidence);
  process.stdout.write(markdown ? `${markdownOfComparison(report)}\n` : `${JSON.stringify(report, null, 2)}\n`);
}

const LABELLED_RUN = /^(open|closed)=(.+)$/;

function tokens(arguments_) {
  const runs = arguments_.filter((argument) => LABELLED_RUN.test(argument)).map((argument) => {
    const [, label, folder] = LABELLED_RUN.exec(argument);
    return { label, folder };
  });
  const missing = runs.find(({ folder }) => !fs.existsSync(path.join(folder, 'turns')));
  if (missing) fail(`${missing.folder} has no turns`);
  if (!runs.some(({ label }) => label === 'open') || !runs.some(({ label }) => label === 'closed')) fail(USAGE);
  const report = compareTokens(runs);
  process.stdout.write(arguments_.includes('--markdown') ? `${markdownOfTokens(report)}\n` : `${JSON.stringify(report, null, 2)}\n`);
}

function results() {
  if (!fs.existsSync(path.join(evidence, 'turns'))) fail(`${evidence} has no turns`);
  process.stdout.write(`${JSON.stringify(resultsOf(evidence), null, 2)}\n`);
}

if (command === 'tokens') tokens(process.argv.slice(3));
else if (command === 'observe' && evidence && rest[0]) observeUntilStopped(rest[0]);
else if (command === 'compare' && evidence) compare(rest.includes('--markdown'));
else if (command === 'results' && evidence) results();
else fail(USAGE);
