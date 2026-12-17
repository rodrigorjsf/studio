export const studioCommandPattern = (...commands) => new RegExp(`(estudio\\.mjs"?|"\\$\\{?[A-Za-z_]+\\}?")\\s+(${commands.join('|')})(\\s|"|$)`);

const KINDS = [
  { kind: 'Remotion render and still', matches: (call) => /remotion-cli\.js"?\s+(render|still)\b|\.comando\b/.test(call.input?.command ?? '') },
  { kind: 'qc and prova', matches: (call) => studioCommandPattern('qc', 'prova').test(call.input?.command ?? '') },
  { kind: 'audio mix, parts and join', matches: (call) => studioCommandPattern('mixar-audio', 'partes-do-render', 'juntar-render').test(call.input?.command ?? '') },
  { kind: 'ingest (ingerir)', matches: (call) => studioCommandPattern('ingerir').test(call.input?.command ?? '') },
  { kind: 'speech transcription', matches: (call) => /transcrever(-vosk)?\.py/.test(call.input?.command ?? '') },
  { kind: 'typecheck (tsc)', matches: (call) => /typescript\/bin\/tsc/.test(call.input?.command ?? '') },
  { kind: 'waiting (sleep, until)', matches: (call) => /\b(sleep|until)\b/.test(call.input?.command ?? '') },
  { kind: 'network (curl, yt-dlp)', matches: (call) => /\b(curl|yt-dlp|wget)\b/.test(call.input?.command ?? '') },
  { kind: 'scratch scripts of a persona (bin/*.sh)', matches: (call) => /\bbin\/\w+\.sh\b/.test(call.input?.command ?? '') },
  { kind: 'narrate', matches: (call) => call.name.startsWith('mcp__') && call.name.endsWith('__narrate') },
  { kind: 'other services tools', matches: (call) => call.name.startsWith('mcp__') },
  { kind: 'studio commands', matches: (call) => /estudio\.mjs/.test(call.input?.command ?? '') },
  { kind: 'other commands', matches: () => true },
];

export const kindOfCommand = (call) => KINDS.find((entry) => entry.matches(call)).kind;
