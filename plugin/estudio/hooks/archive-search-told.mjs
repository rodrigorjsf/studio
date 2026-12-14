import fs from 'node:fs';

const START_TOOL = /__start_archive_search$/;
const CONCLUDE_TOOL = /__conclude_archive_search$/;
const SEARCHER = /(?:^|:)pesquisador-de-arquivo$/;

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

function stillUntold(starts, text) {
  const said = text.replaceAll('*', '');
  if (!SHOTS.test(said) || !RUNS.test(said)) return starts;
  return starts.filter(({ instrumento }) => !INSTRUMENT_AND_COST[instrumento]?.test(said));
}

function untoldStarts(transcript) {
  const startCalls = new Set();
  let untold = [];
  for (const entry of transcript.split('\n').map(parsed)) {
    if (entry?.isSidechain) continue;
    for (const block of blocksOf(entry)) {
      if (block.type === 'tool_use' && START_TOOL.test(block.name)) startCalls.add(block.id);
      if (block.type === 'tool_use' && CONCLUDE_TOOL.test(block.name)) untold = [];
      if (block.type === 'tool_result' && startCalls.has(block.tool_use_id)) {
        const answer = parsed(textOf(block.content));
        if (answer?.mensagemParaEla) untold.push(answer);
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
  return {
    decision: 'block',
    reason: `The archive search is running and she has not read what it covers and spends: only the text that ends your turn surely reaches her, not what you write between tool calls nor the prompt of an agent. Call no tool; end your turn again with this message, keeping the number of shots, the number of runs, who searches and what it spends: ${messages}${total}`,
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
