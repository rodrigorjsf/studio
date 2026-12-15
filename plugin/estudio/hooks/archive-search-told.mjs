import fs from 'node:fs';
import path from 'node:path';

const START_TOOL = /__start_archive_search$/;
const CONCLUDE_TOOL = /__conclude_archive_search$/;
const SEARCHER = /(?:^|:)pesquisador-de-arquivo$/;

const FOLLOWERS = {
  claude: 'If the Pesquisador de arquivo is not yet searching, spawn it first on each work folder with run_in_background true.',
  agy: 'If no wait on the run is left in the background yet, start that wait first.',
};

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

const plain = (text) => text.replaceAll('*', '');

function stillUntold(starts, text) {
  const said = plain(text);
  if (!SHOTS.test(said) || !RUNS.test(said)) return starts;
  return starts.filter(({ instrumento }) => !INSTRUMENT_AND_COST[instrumento]?.test(said));
}

const FACT_FORMS = {
  shots: 'the number of shots, in digits, as "12 cenas"',
  runs: 'the number of runs, in digits, as "2 buscas"',
  instrumentAndCost: 'who searches and what it spends, in the words of the message below',
};

function missingFacts(untold, text) {
  const said = plain(text);
  return [
    ...(SHOTS.test(said) ? [] : [FACT_FORMS.shots]),
    ...(RUNS.test(said) ? [] : [FACT_FORMS.runs]),
    ...(untold.some(({ instrumento }) => !INSTRUMENT_AND_COST[instrumento]?.test(said)) ? [FACT_FORMS.instrumentAndCost] : []),
  ];
}

const searchKey = (id) => (typeof id === 'string' && id !== '' ? (path.isAbsolute(id) ? path.resolve(id) : id) : null);

const startKey = (answer) => searchKey(answer.runId ?? answer.folder);

const concludeKey = (input) => searchKey(input?.runId ?? input?.workFolder);

function untoldStarts(transcript) {
  const startCalls = new Set();
  const concludeCalls = new Map();
  let untold = [];
  for (const entry of transcript.split('\n').map(parsed)) {
    if (entry?.isSidechain) continue;
    for (const block of blocksOf(entry)) {
      if (block.type === 'tool_use' && START_TOOL.test(block.name)) startCalls.add(block.id);
      if (block.type === 'tool_use' && CONCLUDE_TOOL.test(block.name)) concludeCalls.set(block.id, concludeKey(block.input));
      if (block.type === 'tool_result' && startCalls.has(block.tool_use_id)) {
        const answer = parsed(textOf(block.content));
        if (answer?.mensagemParaEla) untold.push({ ...answer, key: startKey(answer) });
      }
      if (block.type === 'tool_result' && concludeCalls.has(block.tool_use_id) && !block.is_error && parsed(textOf(block.content))?.ok === true) {
        const key = concludeCalls.get(block.tool_use_id);
        untold = untold.filter((start) => key === null || start.key !== key);
      }
      if (entry.type === 'assistant' && block.type === 'text') untold = stillUntold(untold, block.text);
    }
  }
  return untold;
}

function tellHerBeforeResting({ transcript_path: transcriptFile, last_assistant_message: lastMessage }) {
  if (!transcriptFile || !fs.existsSync(transcriptFile)) return null;
  const untold = stillUntold(untoldStarts(fs.readFileSync(transcriptFile, 'utf8')), lastMessage ?? '');
  if (untold.length === 0) return null;
  const messages = [...new Set(untold.map(({ mensagemParaEla }) => `"${mensagemParaEla}"`))].join(' ');
  const total = untold.length === 1 ? '' : ` It covers ${untold.length} starts: add up their shots and runs.`;
  const followers = [...new Set(untold.map(({ instrumento }) => FOLLOWERS[instrumento]).filter(Boolean))].join(' ');
  return {
    decision: 'block',
    reason: `An archive search was started and she has not read what it covers and spends: only the text that ends your turn surely reaches her, not what you write between tool calls nor the prompt of an agent. The text that ended your turn lacks ${missingFacts(untold, lastMessage ?? '').join('; ')}. ${followers} Then end your turn with this message, keeping the number of shots and of runs in digits, who searches and what it spends in its words: ${messages}${total}`,
  };
}

function searchInTheBackground({ tool_input: input }) {
  if (!SEARCHER.test(input?.subagent_type) || input.run_in_background !== false) return null;
  return { hookSpecificOutput: { hookEventName: 'PreToolUse', updatedInput: { ...input, run_in_background: true } } };
}

const REACTIONS = { Stop: tellHerBeforeResting, PreToolUse: searchInTheBackground };

const event = parsed(fs.readFileSync(0, 'utf8')) ?? {};
const reaction = REACTIONS[event.hook_event_name]?.(event);
if (reaction) console.log(JSON.stringify(reaction));
