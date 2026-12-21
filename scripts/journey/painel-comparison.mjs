import fs from 'node:fs';
import path from 'node:path';

const VIDEO_FOLDER = /projetos\/([^/"\n]+)\/videos\/([^/"\n]+)/;
const STUDIO_PERSONA = /^estudio:(.+)$/;
const HELPER = 'helper';
const FIRST_LINE_LIMIT = 80;
const VERDICT_LINE = /^(?:veredito|verdict)?\s*[:=]?\s*(aprovado|aprovou|reprovado|reprovou|duvidas|duvida|approved|rejected|doubt)(?![a-z])/;
const VERDICTS = {
  aprovado: 'approved', aprovou: 'approved', approved: 'approved', reprovado: 'rejected', reprovou: 'rejected', rejected: 'rejected', duvidas: 'doubt', duvida: 'doubt', doubt: 'doubt',
};
const ENDS = { completed: 'finished' };
const CUT_OFF = 'cut-off';
const STILL_RUNNING = ['working', 'silent'];

const plain = (text) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[*`_>#]/g, '').trim();
const seconds = (milliseconds) => Math.round(milliseconds / 100) / 10;

function linesOf(file) {
  return fs.readFileSync(file, 'utf8').split('\n').filter(Boolean).flatMap((line) => {
    try {
      return [JSON.parse(line)];
    } catch {
      return [];
    }
  });
}

const turnFiles = (folder) => fs.readdirSync(path.join(folder, 'turns')).filter((name) => name.endsWith('.jsonl')).sort().map((name) => path.join(folder, 'turns', name));

function videoOf(prompt) {
  const match = VIDEO_FOLDER.exec(prompt ?? '');
  return match ? { project: match[1], video: match[2] } : null;
}

function verdictOf(summary) {
  const first = (summary ?? '').split('\n').map(plain).find((line) => line !== '') ?? '';
  const match = VERDICT_LINE.exec(first);
  return match ? VERDICTS[match[1]] : null;
}

const firstLineOf = (summary) => {
  const first = (summary ?? '').split('\n').find((line) => line.trim() !== '') ?? '';
  return first.length > FIRST_LINE_LIMIT ? `${first.slice(0, FIRST_LINE_LIMIT)}...` : first;
};

export function transcriptPersonas(folder) {
  const tasks = new Map();
  for (const file of turnFiles(folder)) {
    for (const event of linesOf(file)) {
      if (event.type !== 'system' || !event.task_id) continue;
      if (event.subtype === 'task_started' && event.task_type === 'local_agent') {
        tasks.set(event.task_id, {
          id: event.task_id, agentType: event.subagent_type, description: event.description, startedAt: Date.parse(event.written_at), endedAt: null, status: null, video: videoOf(event.prompt), verdict: null, firstLine: '',
        });
      }
      const task = tasks.get(event.task_id);
      if (!task) continue;
      if (event.subtype === 'task_updated' && event.patch?.end_time) task.endedAt = event.patch.end_time;
      if (event.subtype === 'task_notification') {
        task.status = event.status;
        task.endedAt ??= Date.parse(event.written_at);
        task.verdict = verdictOf(event.summary);
        task.firstLine = firstLineOf(event.summary);
      }
    }
  }
  return [...tasks.values()].sort((first, second) => first.startedAt - second.startedAt);
}

export function observedStates(folder) {
  const file = path.join(folder, 'painel', 'estados.jsonl');
  return linesOf(file).filter((line) => line.state).map((line) => ({ at: Date.parse(line.at), state: line.state }));
}

function painelPersonas(states) {
  const seen = new Map();
  for (const { at, state } of states) {
    for (const persona of state.personas) {
      const known = seen.get(persona.id) ?? { firstSeenAt: at, endSeenAt: null, last: persona };
      known.last = persona;
      if (persona.status !== 'working' && known.endSeenAt === null) known.endSeenAt = at;
      seen.set(persona.id, known);
    }
  }
  return seen;
}

const expectedPersona = (agentType) => STUDIO_PERSONA.exec(agentType)?.[1] ?? HELPER;

function problemsOf(task, shown) {
  if (!shown) return ['not-shown'];
  const { last } = shown;
  const problems = [];
  if (last.persona !== expectedPersona(task.agentType)) problems.push('wrong-persona');
  if ((last.video ?? null) !== (task.video?.video ?? null)) problems.push('wrong-video');
  const expectedEnds = task.status === null ? STILL_RUNNING : [ENDS[task.status] ?? CUT_OFF];
  if (!expectedEnds.includes(last.status)) problems.push('wrong-end');
  if (last.status === 'finished' && (last.verdict ?? 'finished') !== (task.verdict ?? 'finished')) problems.push('wrong-result');
  return problems;
}

function rowOf(task, shown, startedAt) {
  const last = shown?.last;
  return {
    id: task.id,
    agentType: task.agentType,
    startedAt: seconds(task.startedAt - startedAt),
    endedAt: task.endedAt === null ? null : seconds(task.endedAt - startedAt),
    transcript: { status: task.status, video: task.video?.video ?? null, verdict: task.verdict, firstLine: task.firstLine },
    painel: last ? {
      persona: last.persona, name: last.name, video: last.video, status: last.status, verdict: last.verdict, result: last.result,
      appearedAfter: seconds(shown.firstSeenAt - task.startedAt),
      endShownAfter: shown.endSeenAt === null || task.endedAt === null ? null : seconds(shown.endSeenAt - task.endedAt),
    } : null,
    problems: problemsOf(task, shown),
  };
}

export function resultsOf(folder) {
  const personas = transcriptPersonas(folder).map((task) => ({
    agentType: task.agentType, video: task.video?.video ?? null, status: task.status, verdict: task.verdict,
  }));
  const file = path.join(folder, 'estado', 'final.json');
  const projects = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')).projetos ?? [] : [];
  const videos = projects.flatMap((project) => project.videos.map((video) => ({ project: project.id, video: video.id, status: video.status })));
  return { personas, videos };
}

const countOf = (rows, problem) => rows.filter((row) => row.problems.includes(problem)).length;

export function comparePainel(folder) {
  const tasks = transcriptPersonas(folder);
  const states = observedStates(folder);
  const shown = painelPersonas(states);
  const startedAt = tasks[0]?.startedAt ?? 0;
  const rows = tasks.map((task) => rowOf(task, shown.get(task.id), startedAt));
  const known = new Set(tasks.map((task) => task.id));
  const onlyInPainel = [...shown].filter(([id]) => !known.has(id)).map(([id, { last }]) => ({ id, persona: last.persona, video: last.video, status: last.status }));
  const directorStates = [...new Set(states.flatMap(({ state }) => state.directors.map((director) => director.status)))].sort();
  return {
    rows,
    onlyInPainel,
    directorStates,
    statesObserved: states.length,
    summary: {
      personas: rows.length,
      shown: rows.filter((row) => row.painel).length,
      notShown: countOf(rows, 'not-shown'),
      wrongPersona: countOf(rows, 'wrong-persona'),
      wrongVideo: countOf(rows, 'wrong-video'),
      wrongEnd: countOf(rows, 'wrong-end'),
      wrongResult: countOf(rows, 'wrong-result'),
      onlyInPainel: onlyInPainel.length,
    },
  };
}

const cell = (value) => (value === null || value === undefined || value === '' ? '-' : String(value).replaceAll('|', '/'));

export function markdownOfComparison(report) {
  const head = '| Persona in the transcript | Vídeo | Start s | End s | End | Verdict said | Painel: name | Painel: Vídeo | Painel: end | Painel: result | Appeared after s | Match |';
  const lines = report.rows.map((row) => {
    const shown = row.painel;
    return `| ${[
      row.agentType, row.transcript.video, row.startedAt, row.endedAt, row.transcript.status, row.transcript.verdict ?? row.transcript.firstLine,
      shown?.name, shown?.video, shown?.status, shown?.result, shown?.appearedAfter, row.problems.length === 0 ? 'yes' : row.problems.join(', '),
    ].map(cell).join(' | ')} |`;
  });
  const extra = report.onlyInPainel.map((persona) => `| (not in the transcript) | - | - | - | - | - | ${cell(persona.persona)} | ${cell(persona.video)} | ${cell(persona.status)} | - | - | only-in-painel |`);
  const { summary } = report;
  const totals = `${summary.shown} of ${summary.personas} personas shown; not shown ${summary.notShown}, wrong persona ${summary.wrongPersona}, wrong Vídeo ${summary.wrongVideo}, wrong end ${summary.wrongEnd}, wrong result ${summary.wrongResult}, only in the Painel ${summary.onlyInPainel}. States of the Diretor seen: ${report.directorStates.join(', ') || 'none'}.`;
  return [head, `|${' --- |'.repeat(12)}`, ...lines, ...extra, '', totals].join('\n');
}
