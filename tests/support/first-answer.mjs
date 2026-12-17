const TRIES = 5;

export function firstAnswer(ask, { tries = TRIES, question = 'the Windows question' } = {}) {
  for (let attempt = 1; attempt <= tries; attempt += 1) {
    const answer = (ask() ?? '').trim();
    if (answer) return answer;
  }
  throw new Error(`${question} came back empty after ${tries} tries`);
}
