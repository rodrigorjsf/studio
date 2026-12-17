import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { openServices } from './services-server.mjs';

const [dataFolder, cli, estudio, projeto, video, folder] = process.argv.slice(2);

const stage = JSON.parse(spawnSync(process.execPath, [cli, 'narracao', estudio, projeto, video], { encoding: 'utf8' }).stdout);
if (!stage.checked) {
  process.stdout.write(`${JSON.stringify(stage)}\n`);
  process.exit(1);
}
const voice = { provider: stage.voz.provedor, voice: stage.voz.voz, folder };
const pending = stage.trechos.filter(({ narrado }) => !narrado);

const services = await openServices(dataFolder);
const offersPendentes = (await services.tools()).find(({ name }) => name === 'narrate').inputSchema.properties.pendentes !== undefined;
const answers = [];
if (offersPendentes) {
  answers.push(await services.call('narrate', { ...voice, pendentes: true }));
} else {
  for (const { texto, arquivo } of pending) answers.push(await services.call('narrate', { ...voice, text: texto, fileName: path.posix.basename(arquivo) }));
}
await services.close();
const failed = answers.find((answer) => answer.isError);
const narrated = answers.flatMap((answer) => answer.structuredContent?.narrados ?? [answer.structuredContent]);
process.stdout.write(`${JSON.stringify(failed?.structuredContent ?? {
  stretches: pending.length,
  calls: answers.length,
  durationSeconds: narrated.reduce((sum, { durationSeconds }) => sum + durationSeconds, 0),
})}\n`);
process.exit(failed ? 1 : 0);
