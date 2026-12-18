// SPIKE #227 — throwaway tools, never merged. None of their answers carries a token or a code.
import {
  auditFolders, authorizationStatus, forgetAuditHistory, readNumbers, revokeAuthorization, startAuthorization, waitAuthorization,
} from './spike-google-auth.mjs';

const answer = (value) => ({
  content: [{ type: 'text', text: JSON.stringify(value) }],
  structuredContent: value,
  ...(value?.ok === false ? { isError: true } : {}),
});

const noArguments = { type: 'object', properties: {}, additionalProperties: false };

export const spikeTools = [
  {
    name: 'spike_google_status',
    description: 'SPIKE #227. Where the Google authorization is stored on this computer, whether it exists, its protection, and whether the client ID and secret are configured. Never returns a secret.',
    inputSchema: noArguments,
    run: async (args, environment) => answer(await authorizationStatus(environment)),
  },
  {
    name: 'spike_google_authorize_start',
    description: 'SPIKE #227. Starts Google\'s desktop authorization (loopback + PKCE) for youtube.readonly and yt-analytics.readonly and tries to open the browser. Returns the authorization URL to show her as a link; the code comes back to this server, never to the chat.',
    inputSchema: noArguments,
    run: async (args, environment) => answer(await startAuthorization(environment)),
  },
  {
    name: 'spike_google_authorize_wait',
    description: 'SPIKE #227. Waits up to `seconds` (default 300, max 900) for the browser to finish the authorization started by spike_google_authorize_start, and says whether it was stored. Never returns a token.',
    inputSchema: {
      type: 'object', properties: { seconds: { type: 'integer', minimum: 5, maximum: 900 } }, additionalProperties: false,
    },
    run: async (args) => answer(await waitAuthorization(args)),
  },
  {
    name: 'spike_google_read',
    description: 'SPIKE #227. Reads two numbers with the stored authorization: the channel\'s total views (YouTube Data API) and its views of the last 28 days (YouTube Analytics API). mode auto uses the access token in memory while valid, refresh always renews it from the stored refresh token, cached uses only the one in memory. Errors carry Google\'s error shape, never a token.',
    inputSchema: {
      type: 'object', properties: { mode: { type: 'string', enum: ['auto', 'refresh', 'cached'] } }, additionalProperties: false,
    },
    run: async (args, environment) => answer(await readNumbers(args, environment)),
  },
  {
    name: 'spike_google_revoke',
    description: 'SPIKE #227. Revokes the stored authorization at Google\'s revoke endpoint (what "disconnect" would do) and, unless forgetFile is false, deletes the stored file. The access token stays in memory so a cached read can show what Google answers after a revoke.',
    inputSchema: {
      type: 'object', properties: { forgetFile: { type: 'boolean' } }, additionalProperties: false,
    },
    run: async (args, environment) => answer(await revokeAuthorization(args, environment)),
  },
  {
    name: 'spike_audit',
    description: 'SPIKE #227. Counts how often any authorization code, access token, refresh token or client secret seen by this spike appears in the files under each absolute folder given (transcripts, logs, Estúdio, Projeto). Returns counts and matching file paths only, never a value.',
    inputSchema: {
      type: 'object',
      properties: { folders: { type: 'array', items: { type: 'string' }, minItems: 1 } },
      required: ['folders'],
      additionalProperties: false,
    },
    run: async (args, environment) => answer(await auditFolders(args, environment)),
  },
  {
    name: 'spike_forget_audit_history',
    description: 'SPIKE #227. Deletes the spike-only history of secrets kept for spike_audit. Run at the very end of the spike.',
    inputSchema: noArguments,
    run: async (args, environment) => answer(forgetAuditHistory(environment)),
  },
];
