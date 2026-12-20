const memory = {
  pending: null, accessToken: null, accessExpiresAt: 0, quotaEndedOn: null, channelId: null,
};

export const pendingSignIn = () => memory.pending;

export const keepPendingSignIn = (pending) => {
  memory.pending = pending;
};

export function keepAccessToken(answer) {
  memory.accessToken = answer.access_token;
  memory.accessExpiresAt = Date.now() + (Number(answer.expires_in) || 0) * 1000;
}

export const cachedAccessToken = (marginMs) => (memory.accessToken && Date.now() < memory.accessExpiresAt - marginMs ? memory.accessToken : null);

export const dropAccessToken = () => {
  memory.accessToken = null;
  memory.accessExpiresAt = 0;
};

export const knownChannelId = () => memory.channelId;

export const keepChannelId = (id) => {
  memory.channelId = id;
};

export const quotaEndedOn = () => memory.quotaEndedOn;

export const keepQuotaEndedOn = (day) => {
  memory.quotaEndedOn = day;
};

export function forgetSession() {
  dropAccessToken();
  memory.channelId = null;
  memory.quotaEndedOn = null;
  memory.pending?.server?.close();
  memory.pending = null;
}
