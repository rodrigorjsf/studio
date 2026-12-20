import { test } from 'node:test';
import assert from 'node:assert/strict';
import { anonymize } from '../scripts/painel-sonda/anonimizar.mjs';

const SESSION = '4a94f429-3f57-4cd7-84bb-0d44f02b6638';
const WSL_SANDBOX = '/tmp/sonda-AbC123';
const USERS = ['joana'];
const WINDOWS_SANDBOX_AS_SEEN_FROM_WSL = '/mnt/c/Users/Joana/AppData/Local/Temp/sonda-kx6I5X';
const WINDOWS_SANDBOX = 'C:\\Users\\Joana\\AppData\\Local\\Temp\\sonda-kx6I5X';

const wslEvent = (extra = {}) => ({
  session_id: SESSION,
  transcript_path: `${WSL_SANDBOX}/config/projects/-tmp-sonda-AbC123-Meu-Est-dio/${SESSION}.jsonl`,
  cwd: `${WSL_SANDBOX}/Meu Estúdio`,
  scratchpad_dir: `/tmp/claude-1000/-tmp-sonda-AbC123-Meu-Est-dio/${SESSION}/scratchpad`,
  hook_event_name: 'SessionStart',
  ...extra,
});

const windowsEvent = () => ({
  session_id: SESSION,
  transcript_path: `${WINDOWS_SANDBOX}\\config\\projects\\C--Users-Joana-AppData-Local-Temp-sonda-kx6I5X-Meu-Est-dio\\${SESSION}.jsonl`,
  cwd: `${WINDOWS_SANDBOX}\\Meu Estúdio`,
  scratchpad_dir: `C:\\Users\\Joana\\AppData\\Local\\Temp\\claude\\C--Users-Joana-AppData-Local-Temp-sonda-kx6I5X-Meu-Est-dio\\${SESSION}\\scratchpad`,
  hook_event_name: 'SessionStart',
});

test('moves a WSL recording into a creator home with the session id replaced', () => {
  const [event] = anonymize([wslEvent()], { sandbox: WSL_SANDBOX, users: USERS });
  assert.deepEqual(event, {
    session_id: '00000000-0000-4000-8000-000000000001',
    transcript_path: '/home/criadora/.claude/projects/-home-criadora-Meu-Est-dio/00000000-0000-4000-8000-000000000001.jsonl',
    cwd: '/home/criadora/Meu Estúdio',
    scratchpad_dir: '/tmp/claude-1000/-home-criadora-Meu-Est-dio/00000000-0000-4000-8000-000000000001/scratchpad',
    hook_event_name: 'SessionStart',
  });
});

test('moves a Windows recording into a creator profile folder', () => {
  const [event] = anonymize([windowsEvent()], { sandbox: WINDOWS_SANDBOX_AS_SEEN_FROM_WSL, users: USERS });
  assert.deepEqual(event, {
    session_id: '00000000-0000-4000-8000-000000000001',
    transcript_path: 'C:\\Users\\Criadora\\.claude\\projects\\C--Users-Criadora-Meu-Est-dio\\00000000-0000-4000-8000-000000000001.jsonl',
    cwd: 'C:\\Users\\Criadora\\Meu Estúdio',
    scratchpad_dir: 'C:\\Users\\Criadora\\AppData\\Local\\Temp\\claude\\C--Users-Criadora-Meu-Est-dio\\00000000-0000-4000-8000-000000000001\\scratchpad',
    hook_event_name: 'SessionStart',
  });
});

test('gives the same stand-in to the same id and another to a different one, in the shape of the original', () => {
  const events = [
    wslEvent({ hook_event_name: 'SubagentStart', agent_id: 'a0e821d3ffc144614' }),
    wslEvent({ hook_event_name: 'PreToolUse', agent_id: 'a0e821d3ffc144614', tool_use_id: 'toolu_011WwJjkT39qG8nystkMSz2A' }),
    wslEvent({ hook_event_name: 'PreToolUse', agent_id: 'a9f0d1c2b3a495867', tool_use_id: 'toolu_01YUtBBLEGEhQV8DEpMJtjWS' }),
  ];
  const [start, firstCall, secondCall] = anonymize(events, { sandbox: WSL_SANDBOX, users: USERS });
  assert.equal(start.agent_id, 'a0000000000000001');
  assert.equal(firstCall.agent_id, 'a0000000000000001');
  assert.equal(secondCall.agent_id, 'a0000000000000002');
  assert.equal(firstCall.tool_use_id, 'toolu_000000000000000000000001');
  assert.equal(secondCall.tool_use_id, 'toolu_000000000000000000000002');
});

test('replaces the ids found inside longer text, such as the subagent transcript path', () => {
  const [event] = anonymize([wslEvent({
    agent_id: 'a0e821d3ffc144614',
    agent_transcript_path: `${WSL_SANDBOX}/config/projects/-tmp-sonda-AbC123-Meu-Est-dio/${SESSION}/subagents/agent-a0e821d3ffc144614.jsonl`,
  })], { sandbox: WSL_SANDBOX, users: USERS });
  assert.equal(
    event.agent_transcript_path,
    '/home/criadora/.claude/projects/-home-criadora-Meu-Est-dio/00000000-0000-4000-8000-000000000001/subagents/agent-a0000000000000001.jsonl',
  );
});

test('keeps the words of a prompt, a message and a tool call untouched', () => {
  const prompt = 'Leia o arquivo projetos/canal/videos/video-um/roteiro.md e dê o veredito';
  const [event] = anonymize([wslEvent({
    prompt,
    last_assistant_message: 'reprovou: sem-gancho',
    tool_input: { file_path: `${WSL_SANDBOX}/Meu Estúdio/projetos/canal/videos/video-um/roteiro.md` },
  })], { sandbox: WSL_SANDBOX, users: USERS });
  assert.equal(event.prompt, prompt);
  assert.equal(event.last_assistant_message, 'reprovou: sem-gancho');
  assert.equal(event.tool_input.file_path, '/home/criadora/Meu Estúdio/projetos/canal/videos/video-um/roteiro.md');
});

test('refuses an event that still holds the home of another person', () => {
  assert.throws(
    () => anonymize([wslEvent({ tool_input: { file_path: '/home/maria/documentos/roteiro.md' } })], { sandbox: WSL_SANDBOX, users: USERS }),
    /\/home\/maria/,
  );
});

test('refuses an event that carries a key or a token', () => {
  assert.throws(
    () => anonymize([wslEvent({ prompt: 'use sk-ant-api03-abcdefghijklmnop' })], { sandbox: WSL_SANDBOX, users: USERS }),
    /sk-ant-/,
  );
  assert.throws(
    () => anonymize([wslEvent({ prompt: 'meu e-mail é maria@example.com' })], { sandbox: WSL_SANDBOX, users: USERS }),
    /maria@example\.com/,
  );
});

test('refuses an event that names the person who recorded it', () => {
  assert.throws(
    () => anonymize([wslEvent({ prompt: 'pasta de Joana' })], { sandbox: WSL_SANDBOX, users: USERS }),
    /Joana/,
  );
});
