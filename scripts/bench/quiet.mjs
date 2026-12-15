import os from 'node:os';

const sleep = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });
const HUNDRED = 100;

function processorTicks() {
  return os.cpus().reduce((totals, { times }) => {
    const busy = times.user + times.nice + times.sys + times.irq;
    return { busy: totals.busy + busy, total: totals.total + busy + times.idle };
  }, { busy: 0, total: 0 });
}

export async function busyShare(sampleMs) {
  const before = processorTicks();
  await sleep(sampleMs);
  const after = processorTicks();
  const total = after.total - before.total;
  return total > 0 ? Math.round(((after.busy - before.busy) / total) * HUNDRED) / HUNDRED : 0;
}

export async function waitForQuiet({
  probe, maxBusy, timeoutMs, pauseMs,
}) {
  const deadline = Date.now() + timeoutMs;
  let busy = await probe();
  while (busy > maxBusy && Date.now() < deadline) {
    await sleep(pauseMs);
    busy = await probe();
  }
  return { quiet: busy <= maxBusy, busy };
}
