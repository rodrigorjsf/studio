import {
  CUT_OFF_TEXT, NEEDED_TITLE, OUTSIDE_WORK, PAINEL_TITLE, STARTED_TEXT, areaOf, codesOf, directorAreaOf, directorSentenceOf, finishedResultOf, isStageWork, nameOf, sentenceOf,
} from './painel-personas.mjs';

const SWAP_TOLERANCE_MS = 1000;
export const SILENCE_LIMIT_MS = 5 * 60 * 1000;
export const RECENT_EVENTS = 20;
export const ABANDONED_SESSION_MS = 6 * 60 * 60 * 1000;

const MAIN_THREAD_ACTIVITY = new Set(['tool-start', 'tool-end', 'launch', 'launched']);
const ANSWERS_A_REQUEST = new Set(['tool-end', 'launched', 'turn-end', 'interrupt', 'prompt', 'persona-stop']);
const CONTINUES_AFTER_A_REQUEST = new Set(['tool-start', 'launch']);

const agentKey = (session, agent) => `${session}\u0000${agent ?? ''}`;

function sessionOf(sessions, record) {
  const session = sessions.get(record.session) ?? {
    id: record.session, startedAt: record.t, lastAt: 0, lastStartAt: 0, endedAt: 0, promptAt: 0, activityAt: 0, closedAt: 0, interruptedAt: 0, workAt: 0, work: null, stageAt: 0, stage: null,
  };
  session.startedAt = Math.min(session.startedAt, record.t);
  sessions.set(record.session, session);
  return session;
}

function noteMainThread(session, record) {
  session.lastAt = Math.max(session.lastAt, record.t);
  if (record.type === 'session-start') session.lastStartAt = Math.max(session.lastStartAt, record.t);
  if (record.type === 'session-end') session.endedAt = Math.max(session.endedAt, record.t);
  if (record.agent) return;
  if (record.type === 'prompt') session.promptAt = Math.max(session.promptAt, record.t);
  if (MAIN_THREAD_ACTIVITY.has(record.type)) session.activityAt = Math.max(session.activityAt, record.t);
  if (record.type === 'tool-start' && record.t >= session.workAt) Object.assign(session, { workAt: record.t, work: record.work });
  if (record.type === 'tool-start' && isStageWork(record.work) && record.t >= session.stageAt) Object.assign(session, { stageAt: record.t, stage: record.work });
  if (record.type === 'turn-end' || record.type === 'interrupt') session.closedAt = Math.max(session.closedAt, record.t);
  if (record.type === 'interrupt') session.interruptedAt = Math.max(session.interruptedAt, record.t);
}

function newAgent(record) {
  return {
    id: record.agent,
    session: record.session,
    persona: record.persona,
    since: record.t,
    lastActivity: 0,
    stoppedAt: 0,
    work: 'working',
    workAt: -1,
    startedCalls: new Set(),
    endedCalls: new Set(),
    unnamedCalls: 0,
    video: null,
    videoAt: Infinity,
    verdict: undefined,
    codes: [],
    resultAt: -1,
    outsideKind: null,
  };
}

function newOutsideAgent(record) {
  return {
    ...newAgent({ session: record.session, persona: OUTSIDE_WORK[record.kind].persona, t: record.t }),
    id: record.run,
    work: OUTSIDE_WORK[record.kind].work,
    outsideKind: record.kind,
  };
}

function noteOutside(agent, record) {
  agent.since = Math.min(agent.since, record.t);
  if (record.type === 'outside-end') {
    agent.stoppedAt = Math.max(agent.stoppedAt, record.t);
    return;
  }
  agent.lastActivity = Math.max(agent.lastActivity, record.t);
  if (record.video && record.t < agent.videoAt) Object.assign(agent, { video: { project: record.project, video: record.video }, videoAt: record.t });
}

function noteAgent(agent, record) {
  agent.since = Math.min(agent.since, record.t);
  if (record.type === 'persona-stop') {
    agent.stoppedAt = Math.max(agent.stoppedAt, record.t);
    if (record.t >= agent.resultAt) Object.assign(agent, { verdict: record.verdict, codes: record.codes, resultAt: record.t });
  } else agent.lastActivity = Math.max(agent.lastActivity, record.t);
  if (record.type === 'tool-start' && record.t >= agent.workAt) Object.assign(agent, { work: record.work, workAt: record.t });
  if (record.type === 'tool-start' || record.type === 'tool-end') {
    const starting = record.type === 'tool-start';
    if (record.call) (starting ? agent.startedCalls : agent.endedCalls).add(record.call);
    else agent.unnamedCalls += starting ? 1 : -1;
  }
  if (record.video && record.t < agent.videoAt) Object.assign(agent, { video: { project: record.project, video: record.video }, videoAt: record.t });
}

function sessionsOf(records) {
  const sessions = new Map();
  for (const record of records) noteMainThread(sessionOf(sessions, record), record);
  return sessions;
}

function collect(records) {
  const agents = new Map();
  const sessions = sessionsOf(records);
  const launches = [];
  const launched = new Map();
  const completedCalls = [];
  const permissions = [];
  const replies = new Map();
  for (const record of records) {
    if (record.type === 'launch') launches.push(record);
    if (record.type === 'launched') launched.set(agentKey(record.session, record.target), record);
    if (record.type === 'launched' && record.completed === true) completedCalls.push(record);
    if (record.type === 'permission') permissions.push(record);
    const reply = replies.get(agentKey(record.session, record.agent)) ?? { answers: [], continues: [] };
    if (ANSWERS_A_REQUEST.has(record.type)) reply.answers.push(record.t);
    if (CONTINUES_AFTER_A_REQUEST.has(record.type)) reply.continues.push(record.t);
    replies.set(agentKey(record.session, record.agent), reply);
    if ((record.type === 'outside-start' || record.type === 'outside-end') && Object.hasOwn(OUTSIDE_WORK, record.kind) && typeof record.run === 'string') {
      const key = agentKey(record.session, record.run);
      const outside = agents.get(key) ?? newOutsideAgent(record);
      noteOutside(outside, record);
      agents.set(key, outside);
      continue;
    }
    if (!record.agent) continue;
    const key = agentKey(record.session, record.agent);
    const agent = agents.get(key) ?? newAgent(record);
    noteAgent(agent, record);
    agents.set(key, agent);
  }
  for (const record of completedCalls) {
    const agent = agents.get(agentKey(record.session, record.target));
    if (agent && codesOf(agent.persona) === undefined) agent.stoppedAt = Math.max(agent.stoppedAt, record.t);
  }
  return { agents, sessions, launches, launched, permissions, replies };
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
    if (videos.has(key) || agent.outsideKind) continue;
    const at = pending.findIndex((launch) => launch.session === agent.session && launch.callee === agent.persona);
    if (at === -1) continue;
    const [launch] = pending.splice(at, 1);
    if (launch.video) videos.set(key, { project: launch.project, video: launch.video });
  }
  for (const [key, agent] of agents) if (!videos.has(key) && agent.video) videos.set(key, agent.video);
  return videos;
}

const isOpen = (session) => session.endedAt === 0 || session.lastStartAt > session.endedAt;

export function sessionsLifeOf(records, now) {
  const known = [...sessionsOf(records).values()];
  return {
    open: known.some((session) => isOpen(session) && now - session.lastAt < ABANDONED_SESSION_MS),
    lastNewsAt: known.length === 0 ? null : Math.max(...known.map((session) => session.lastAt)),
  };
}

const isFinished = (agent) => agent.stoppedAt > 0 && agent.stoppedAt + SWAP_TOLERANCE_MS >= agent.lastActivity;

const runningTools = (agent) => [...agent.startedCalls].filter((call) => !agent.endedCalls.has(call)).length + Math.max(0, agent.unnamedCalls);

const isInterruptedOutside = (agent, session) => agent.outsideKind !== null && OUTSIDE_WORK[agent.outsideKind].endsWithInterrupt && session.interruptedAt > agent.lastActivity + SWAP_TOLERANCE_MS;

function endOf(agent, session, now) {
  if (isFinished(agent)) return { status: 'finished', until: agent.stoppedAt };
  if (session.endedAt > 0 && session.endedAt + SWAP_TOLERANCE_MS >= agent.lastActivity) return { status: 'cut-off', until: session.endedAt };
  if (isInterruptedOutside(agent, session)) return { status: 'cut-off', until: session.interruptedAt };
  if (agent.outsideKind === null && now - agent.lastActivity > SILENCE_LIMIT_MS && runningTools(agent) === 0) return { status: 'silent', until: null };
  return { status: 'working', until: null };
}

const RANK = { working: 0, silent: 1, finished: 2, 'cut-off': 2 };

function personasOf(agents, sessions, videos, numbers, now) {
  const personas = [...agents].map(([key, agent]) => {
    const { status, until } = endOf(agent, sessions.get(agent.session), now);
    const result = status === 'finished' ? finishedResultOf(agent.persona, agent.verdict, agent.codes) : null;
    return {
      id: agent.id,
      session: agent.session,
      sessionNumber: numbers.get(agent.session),
      persona: agent.persona,
      name: nameOf(agent.persona),
      area: areaOf(agent.persona),
      project: videos.get(key)?.project ?? null,
      video: videos.get(key)?.video ?? null,
      status,
      work: agent.work,
      sentence: agent.outsideKind ? OUTSIDE_WORK[agent.outsideKind].sentence : sentenceOf(agent.persona, agent.work),
      outsideKind: agent.outsideKind,
      verdict: result?.verdict ?? null,
      result: result?.text ?? null,
      endText: status === 'finished' ? result.text : (status === 'cut-off' ? CUT_OFF_TEXT : null),
      since: agent.since,
      lastNews: agent.lastActivity || agent.stoppedAt,
      until,
    };
  });
  return personas.sort((first, second) => RANK[first.status] - RANK[second.status] || (RANK[first.status] === 2 ? second.until - first.until : first.since - second.since));
}

const ENDED_AFTER_STARTED = { started: 0, finished: 1, 'cut-off': 1 };

function eventsOf(personas) {
  const happened = personas.flatMap((persona) => [
    { t: persona.since, kind: 'started', text: STARTED_TEXT, persona },
    ...(persona.until === null ? [] : [{ t: persona.until, kind: persona.status, text: persona.endText, persona }]),
  ]);
  return happened
    .sort((first, second) => first.t - second.t || ENDED_AFTER_STARTED[first.kind] - ENDED_AFTER_STARTED[second.kind] || first.persona.id.localeCompare(second.persona.id))
    .slice(-RECENT_EVENTS)
    .map(({ t, kind, text, persona }) => ({
      t, kind, persona: persona.persona, name: persona.name, project: persona.project, video: persona.video, sessionNumber: persona.sessionNumber, text,
    }));
}

function pendingRequestsOf({ permissions, sessions, replies }) {
  return permissions.filter((request) => {
    if (sessions.get(request.session).endedAt >= request.t) return false;
    const reply = replies.get(agentKey(request.session, request.agent));
    return !reply.answers.some((at) => at > request.t) && !reply.continues.some((at) => at > request.t + SWAP_TOLERANCE_MS);
  });
}

const isTurnOpen = (session) => session.promptAt > session.closedAt || session.activityAt > session.closedAt + SWAP_TOLERANCE_MS;

const isInTurn = (session, at) => at > 0 && at >= session.promptAt && at > session.closedAt;

function directorOf(session, number, { pending, personas, waiting }) {
  const asking = pending.filter((request) => request.session === session.id);
  let status = 'free';
  let reason = null;
  if (asking.length > 0) {
    status = 'waiting-her';
    reason = asking.some((request) => request.question) ? 'question' : 'permission';
  } else if (isTurnOpen(session)) status = 'working';
  else if (personas.some((persona) => persona.session === session.id && persona.status === 'working')) status = 'waiting-others';
  else if (waiting.length > 0) {
    status = 'waiting-her';
    reason = 'video';
  }
  const working = status === 'working';
  return {
    session: session.id,
    sessionNumber: number,
    status,
    reason,
    sentence: directorSentenceOf(status, reason),
    work: working && isInTurn(session, session.workAt) ? session.work : null,
    area: directorAreaOf(working && isInTurn(session, session.stageAt) ? session.stage : null),
  };
}

const NEED_ORDER = ['question', 'permission', 'video'];

export function stateOf(records, now, waitingFromEstado = []) {
  const collected = collect(records);
  const numbers = new Map([...collected.sessions.values()]
    .sort((first, second) => first.startedAt - second.startedAt || first.id.localeCompare(second.id))
    .map((session, index) => [session.id, index + 1]));
  const personas = personasOf(collected.agents, collected.sessions, videosOf(collected.agents, collected.launches, collected.launched), numbers, now);
  const waiting = waitingFromEstado.map(({ projeto, video, status }) => ({ project: projeto, video, status }));
  const pending = pendingRequestsOf(collected);
  const directors = [...collected.sessions.values()]
    .filter(isOpen)
    .sort((first, second) => numbers.get(first.id) - numbers.get(second.id))
    .map((session) => directorOf(session, numbers.get(session.id), { pending, personas, waiting }));
  const reasons = directors.filter((director) => director.status === 'waiting-her').map((director) => director.reason);
  if (waiting.length > 0) reasons.push('video');
  const neededReason = NEED_ORDER.find((reason) => reasons.includes(reason)) ?? null;
  return {
    now,
    title: neededReason ? NEEDED_TITLE : PAINEL_TITLE,
    needed: neededReason !== null,
    neededReason,
    neededSentence: neededReason ? directorSentenceOf('waiting-her', neededReason) : null,
    waiting,
    directors,
    personas,
    events: eventsOf(personas),
  };
}
