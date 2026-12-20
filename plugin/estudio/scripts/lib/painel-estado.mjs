import { nameOf, sentenceOf } from './painel-personas.mjs';

const SWAP_TOLERANCE_MS = 1000;

const agentKey = (session, agent) => `${session}\u0000${agent}`;

function collect(records) {
  const agents = new Map();
  const launches = [];
  const launched = new Map();
  for (const record of records) {
    if (record.type === 'launch') launches.push(record);
    if (record.type === 'launched') launched.set(agentKey(record.session, record.target), record);
    if (!record.agent) continue;
    const key = agentKey(record.session, record.agent);
    const agent = agents.get(key) ?? {
      id: record.agent, session: record.session, persona: record.persona, since: record.t, lastActivity: 0, stoppedAt: 0, work: 'working', workAt: -1,
    };
    agent.since = Math.min(agent.since, record.t);
    if (record.type === 'persona-stop') agent.stoppedAt = Math.max(agent.stoppedAt, record.t);
    else agent.lastActivity = Math.max(agent.lastActivity, record.t);
    if (record.type === 'tool-start' && record.t >= agent.workAt) Object.assign(agent, { work: record.work, workAt: record.t });
    agents.set(key, agent);
  }
  return { agents, launches, launched };
}

function videosOf(agents, launches, launched) {
  const videos = new Map();
  const answeredCalls = new Set();
  for (const [key, record] of launched) {
    if (record.call) answeredCalls.add(record.call);
    if (agents.has(key) && record.video) videos.set(key, { project: record.project, video: record.video });
  }
  const pending = launches.filter((launch) => !answeredCalls.has(launch.call)).sort((first, second) => first.t - second.t);
  for (const [key, agent] of [...agents].sort(([, first], [, second]) => first.since - second.since)) {
    if (videos.has(key)) continue;
    const at = pending.findIndex((launch) => launch.session === agent.session && launch.callee === agent.persona);
    if (at === -1) continue;
    const [launch] = pending.splice(at, 1);
    if (launch.video) videos.set(key, { project: launch.project, video: launch.video });
  }
  return videos;
}

const isFinished = (agent) => agent.stoppedAt > 0 && agent.stoppedAt + SWAP_TOLERANCE_MS >= agent.lastActivity;

export function stateOf(records, now) {
  const { agents, launches, launched } = collect(records);
  const videos = videosOf(agents, launches, launched);
  const personas = [...agents].map(([key, agent]) => {
    const finished = isFinished(agent);
    return {
      id: agent.id,
      session: agent.session,
      persona: agent.persona,
      name: nameOf(agent.persona),
      project: videos.get(key)?.project ?? null,
      video: videos.get(key)?.video ?? null,
      status: finished ? 'finished' : 'working',
      work: agent.work,
      sentence: sentenceOf(agent.persona, agent.work),
      since: agent.since,
      until: finished ? agent.stoppedAt : null,
    };
  });
  const working = personas.filter((persona) => persona.status === 'working').sort((first, second) => first.since - second.since);
  const finished = personas.filter((persona) => persona.status === 'finished').sort((first, second) => second.until - first.until);
  return { now, personas: [...working, ...finished] };
}
