import fs from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';

const START_TOOL = /__start_archive_search$/;
const TRANSCRIPT_LAG_MS = 2000;
const REREAD_EVERY_MS = 200;

const NUMBER = '(?:\\d+|uma|duas|três|quatro|cinco|seis|sete|oito|nove|dez)';
const SHOTS = new RegExp(`${NUMBER} cenas?`, 'i');
const RUNS = new RegExp(`${NUMBER} buscas?`, 'i');
const INSTRUMENT_AND_COST = {
  agy: /^(?=[^]*Antigravity(?! não))(?=[^]*dólar)/i,
  claude: /(?<!não )\b(?:gast|us[ao]|consom)\w*(?:(?!\bnem\b)[^.])*janela de uso do Claude/i,
};

function parsed(text) {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

const blocksOf = (entry) => (Array.isArray(entry?.message?.content) ? entry.message.content : []);

const textOf = (content) => (Array.isArray(content) ? content.map((part) => part?.text ?? '').join('') : content);

function untoldStarts(transcript) {
  const startCalls = new Set();
  let untold = [];
  for (const entry of transcript.split('\n').map(parsed)) {
    if (entry?.isSidechain) continue;
    for (const block of blocksOf(entry)) {
      if (entry.type === 'assistant' && block.type === 'tool_use' && START_TOOL.test(block.name)) startCalls.add(block.id);
      if (block.type === 'tool_result' && startCalls.has(block.tool_use_id)) {
        const answer = parsed(textOf(block.content));
        if (answer?.mensagemParaEla) untold.push(answer);
      }
      if (entry.type === 'assistant' && block.type === 'text') {
        const said = block.text.replaceAll('*', '');
        if (SHOTS.test(said) && RUNS.test(said)) untold = untold.filter(({ instrumento }) => !INSTRUMENT_AND_COST[instrumento]?.test(said));
      }
    }
  }
  return untold;
}

async function settledUntoldStarts(transcriptFile) {
  const deadline = Date.now() + TRANSCRIPT_LAG_MS;
  let untold = untoldStarts(fs.readFileSync(transcriptFile, 'utf8'));
  while (untold.length > 0 && Date.now() < deadline) {
    await sleep(REREAD_EVERY_MS);
    untold = untoldStarts(fs.readFileSync(transcriptFile, 'utf8'));
  }
  return untold;
}

const { transcript_path: transcriptFile, agent_id: insideAgent } = parsed(fs.readFileSync(0, 'utf8')) ?? {};
const untold = transcriptFile && !insideAgent && fs.existsSync(transcriptFile) ? await settledUntoldStarts(transcriptFile) : [];

if (untold.length > 0) {
  const messages = [...new Set(untold.map(({ mensagemParaEla }) => mensagemParaEla))].map((message) => `"${message}"`).join(' ');
  const total = untold.length === 1 ? '' : ` It covers ${untold.length} starts: add up their shots and runs.`;
  console.log(JSON.stringify({
    hookSpecificOutput: {
      hookEventName: 'PreToolUse',
      permissionDecision: 'deny',
      permissionDecisionReason: `She has not read that this search began. The words in a prompt you give an agent never reach her. Write her this message now, as your own text in the conversation, keeping the number of shots, the number of runs, who searches and what it spends, and only then make this same call again: ${messages}${total}`,
    },
  }));
}
