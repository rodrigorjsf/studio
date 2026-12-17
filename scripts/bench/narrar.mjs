import fs from 'node:fs';
import { openServices } from './services-server.mjs';

const [dataFolder, folder, fileName, textFile] = process.argv.slice(2);

const services = await openServices(dataFolder);
const result = await services.call('narrate', {
  provider: 'kokoro', voice: 'pm_alex', text: fs.readFileSync(textFile, 'utf8'), folder, fileName,
});
await services.close();
process.stdout.write(`${JSON.stringify(result.structuredContent ?? result)}\n`);
process.exit(result.isError ? 1 : 0);
