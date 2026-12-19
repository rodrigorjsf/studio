import {
  authorizationStatus, disconnect, startAuthorization, waitAuthorization,
} from './google-authorization.mjs';
import { structured } from './answers.mjs';
import { readReach, switchOnReach } from './youtube-reach.mjs';
import { readNumbers, readRetention } from './youtube-read.mjs';

const NEVER_PUBLISHES = 'The connection can only read: the studio asks Google for two read-only permissions, so it can never publish, edit or delete anything on her channel.';
const NO_TOKEN = 'The answer never contains a token, a code or the client secret.';

export const youtubeTools = [
  {
    name: 'youtube_status',
    description: `Says whether her YouTube channel is connected, without calling Google: connected, clientConfigured (her Google client ID and secret are set in the plugin configuration), endedBy (expired or revoked when Google ended the authorization, null otherwise), expiresOn (the day Google ends it, when Google said so, so she can be warned before) and noticeCurrent (false when the studio now reads something her privacy notice did not cover: show it again, with her yes, before she connects again). ${NO_TOKEN}`,
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    async run(_args, environment) {
      return structured(await authorizationStatus(environment));
    },
  },
  {
    name: 'youtube_connect_start',
    description: `Starts the sign-in of her YouTube channel on Google's own page, with the permissions youtube.readonly and yt-analytics.readonly. ${NEVER_PUBLISHES} Give her the address in the answer to open in her browser: it is the only part of the sign-in that passes through the conversation, and Google returns the rest to this server over a loopback address, so the code and the tokens never reach the model, a command, the Estúdio or a Projeto. Call it only after she accepted the privacy notice (avisoAceito true). Then call youtube_connect_wait. ${NO_TOKEN}`,
    inputSchema: {
      type: 'object',
      properties: {
        avisoAceito: { type: 'boolean', description: 'True only when she read the privacy notice and said yes. Any other value is refused.' },
      },
      required: ['avisoAceito'],
      additionalProperties: false,
    },
    async run(args, environment) {
      return structured(await startAuthorization(args, environment));
    },
  },
  {
    name: 'youtube_connect_wait',
    description: `Waits for her to finish on Google's page after youtube_connect_start, then keeps the authorization on this computer, outside the Estúdio, every Projeto and the plugin's data folder. Answers connected true and expiresOn (the day Google ends the authorization, when it said so). When she has not finished, the refusal still-waiting says to call it again; when she did not allow the access or left a permission unticked, the refusal says so and nothing is kept. ${NO_TOKEN}`,
    inputSchema: {
      type: 'object',
      properties: {
        seconds: { type: 'integer', minimum: 5, maximum: 900, description: 'How long to wait for the browser, in seconds. Defaults to 300.' },
      },
      additionalProperties: false,
    },
    async run(args, environment) {
      return structured(await waitAuthorization(args, environment));
    },
  },
  {
    name: 'youtube_read_numbers',
    description: `Reads one published Vídeo's numbers from YouTube, read only: the views in its first 7 days and in its first 28 days, and the average percentage viewed (of the longest of those two periods that is over, named in retencaoDoMarco). A period that is not over yet comes back null and is listed in aindaNaoPronto. Give the address or the id of the Vídeo and the date it was published. The studio first checks that the Vídeo is on the channel she connected. The answer writes nothing: record the numbers with registrar-desempenho, with fonte "lida" and em the lidoEm of the answer. Refusals, each with its own words: not-connected, authorization-expired and authorization-revoked (both carry esquecerLeituras true: run esquecer-leituras and tell her), quota-ended (Google's free daily limit is used up and the studio stops reading until it resets), limited, other-channel, video-not-found, no-data, too-early, not-youtube, api-not-enabled, forbidden, notice-outdated, missing-client, client-rejected and unreachable. When it refuses, the reminder to paste the numbers stands. ${NEVER_PUBLISHES} ${NO_TOKEN}`,
    inputSchema: {
      type: 'object',
      properties: {
        video: { type: 'string', description: 'The web address of the published Vídeo, or its 11-character YouTube id.' },
        publicadoEm: { type: 'string', description: 'The date the Vídeo was published (ISO), as the Vídeo\'s record holds it.' },
      },
      required: ['video', 'publicadoEm'],
      additionalProperties: false,
    },
    async run(args, environment) {
      return structured(await readNumbers(args, environment));
    },
  },
  {
    name: 'youtube_read_retention',
    description: `Reads one published Vídeo's retention curve from YouTube, read only: the share of its views still watching in each of 100 equal parts of the Vídeo (audiencia, one number per part, 1 for everyone who started, a part can exceed it when people rewatch), how that compares with YouTube videos of a similar length (relativa, 0 worse than all of them, 1 better than all, 0.5 the middle), and the length of the file YouTube holds (duracaoPublicadaSeg). A part YouTube did not give comes back null. Give the address or the id of the Vídeo and the date it was published. The studio first checks that the Vídeo is on the channel she connected. The answer writes nothing: record it with registrar-retencao, with em the lidoEm of the answer; the studio then calculates the drops and the scene on screen at each. Refusals, each with its own words: too-few-views (YouTube gives no curve until a Vídeo has enough views: record it with registrar-retencao poucasVisualizacoes true and the studio tries again later), not-connected, authorization-expired and authorization-revoked (both carry esquecerLeituras true: run esquecer-leituras and tell her), quota-ended, limited, other-channel, video-not-found, not-youtube, api-not-enabled, forbidden, notice-outdated, missing-client, client-rejected, unexpected and unreachable. ${NEVER_PUBLISHES} ${NO_TOKEN}`,
    inputSchema: {
      type: 'object',
      properties: {
        video: { type: 'string', description: 'The web address of the published Vídeo, or its 11-character YouTube id.' },
        publicadoEm: { type: 'string', description: 'The date the Vídeo was published (ISO), as the Vídeo\'s record holds it.' },
      },
      required: ['video', 'publicadoEm'],
      additionalProperties: false,
    },
    async run(args, environment) {
      return structured(await readRetention(args, environment));
    },
  },
  {
    name: 'youtube_reach_switch_on',
    description: `Switches on, on her channel, the daily report of thumbnail impressions and click-through rate (YouTube's channel_reach_basic_a1), and does nothing when it is already on, so it is never switched on twice. Call it right after she connected, and again whenever youtube_read_reach answers not-switched-on. Switching it on changes nothing on her channel: it only asks YouTube to make the report each day, and it is the one request of the connection that is not a read. YouTube makes the first report within 48 hours (two days) of that moment (primeirosNumerosEmHoras), so tell her so, and each report is kept by YouTube for 60 days only: the studio collects them when she opens the Estúdio. Answers ok, reason (switched-on or already-on) and jobId. Refusals, each with its own words: not-connected, authorization-expired and authorization-revoked (both carry esquecerLeituras true: run esquecer-leituras and tell her), quota-ended, limited, api-not-enabled (the YouTube Reporting API is the third service she switches on in her Google project), forbidden, notice-outdated, missing-client, client-rejected, unexpected and unreachable. ${NEVER_PUBLISHES} ${NO_TOKEN}`,
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    async run(_args, environment) {
      return structured(await switchOnReach(environment));
    },
  },
  {
    name: 'youtube_read_reach',
    description: `Reads one published Vídeo's thumbnail impressions and click-through rate by day from the daily reports YouTube made, read only: for each day that has a report row, dia, impressoes (how many times the thumbnail was shown) and ctr (the percentage of those impressions that were clicked, null when YouTube gave none). Give the address or the id of the Vídeo and the date it was published. The studio first checks that the Vídeo is on the channel she connected. On the first reading leave criadosApos out; on a later one pass the relatoriosAte of the last reading as criadosApos, so only newer reports (and revised ones) are asked for and a report is never added twice. A day that is not in dias has no report, so it is missing and never zero; expirados names a day whose report YouTube made and then no longer held. The answer writes nothing: record it, whole and in order, with registrar-alcance, with em the lidoEm of the answer. Refusals, each with its own words: not-switched-on (call youtube_reach_switch_on), no-report-yet (the first report takes up to two days), no-data, not-connected, authorization-expired and authorization-revoked (both carry esquecerLeituras true), quota-ended, limited, other-channel, video-not-found, not-youtube, invalid, api-not-enabled, forbidden, notice-outdated, missing-client, client-rejected, unexpected and unreachable. ${NEVER_PUBLISHES} ${NO_TOKEN}`,
    inputSchema: {
      type: 'object',
      properties: {
        video: { type: 'string', description: 'The web address of the published Vídeo, or its 11-character YouTube id.' },
        publicadoEm: { type: 'string', description: 'The date the Vídeo was published (ISO), as the Vídeo\'s record holds it.' },
        criadosApos: { type: 'string', description: 'The relatoriosAte of the last reading of this Vídeo (an ISO date and time), so only newer reports are asked for. Leave it out the first time.' },
      },
      required: ['video', 'publicadoEm'],
      additionalProperties: false,
    },
    async run(args, environment) {
      return structured(await readReach(args, environment));
    },
  },
  {
    name: 'youtube_disconnect',
    description: `Disconnects her YouTube channel: revokes the authorization at Google at once and deletes it from this computer, so nothing here can read the channel again. When Google cannot be reached the authorization is still deleted here, and the answer says so (revokedAtGoogle false) and where she removes the access herself. The answer carries esquecerLeituras true: run esquecer-leituras to delete every number that was read under the connection (the numbers she pasted stay), and tell her that deleting here deletes nothing on YouTube. Her Google client ID and secret stay in the plugin configuration: they are hers to remove. ${NO_TOKEN}`,
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    async run(_args, environment) {
      return structured(await disconnect(environment));
    },
  },
];
