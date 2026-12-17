import { test } from 'node:test';
import assert from 'node:assert/strict';
import { firstAnswer } from './support/first-answer.mjs';

const answersInTurn = (answers) => {
  const asked = [];
  return { asked, ask: () => { asked.push(answers.length); return answers.shift(); } };
};

test('a Windows question that comes back empty is asked again until it is answered', () => {
  const { ask, asked } = answersInTurn(['', '  \n', 'C:\\Windows\r\n']);

  assert.equal(firstAnswer(ask), 'C:\\Windows');
  assert.equal(asked.length, 3);
});

test('a Windows question that never comes back is refused by name, never answered with an empty path', () => {
  const { ask, asked } = answersInTurn(['', '', '', '', '', 'too late']);

  assert.throws(() => firstAnswer(ask, { question: '$env:SystemRoot' }), /\$env:SystemRoot.*5 tries/);
  assert.equal(asked.length, 5);
});

test('a missing answer counts as an empty one', () => {
  const { ask } = answersInTurn([undefined, null, 'C:\\Temp\\']);

  assert.equal(firstAnswer(ask), 'C:\\Temp\\');
});
