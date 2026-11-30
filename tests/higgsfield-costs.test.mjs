import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const reference = fs.readFileSync(path.join(repoRoot, 'plugin', 'estudio', 'skills', 'estudio', 'references', 'level-2-higgsfield.md'), 'utf8');
const costSection = reference.split(/^## 4\. /m)[1].split(/^## /m)[0];

const tableRows = costSection.split('\n').filter((line) => line.startsWith('|')).map((line) => line.split('|').slice(1, -1).map((cell) => cell.trim()));
const costOf = (model) => tableRows.find(([, modelCell]) => modelCell?.includes(model))?.[2];

test('the cost table prices Kling at the credits per second Higgsfield charges at 1080p', () => {
  assert.equal(costOf('kling3_0'), '~2.5 cr/s');
});

test('the cost table prices Seedance 2.0 at the higher of the two figures Higgsfield publishes', () => {
  assert.equal(costOf('seedance_2_0'), '~12 cr/s');
});

test('the cost table prices Seedance 2.5, Higgsfield\'s default for a new clip', () => {
  assert.equal(costOf('Seedance 2.5'), '~16 cr/s');
});

test('the cost table says the day its prices were checked', () => {
  assert.match(costSection, /Prices checked: 2026-11-30\b/);
});
