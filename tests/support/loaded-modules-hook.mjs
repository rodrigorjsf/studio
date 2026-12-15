import fs from 'node:fs';
import { registerHooks } from 'node:module';

registerHooks({
  load(url, context, nextLoad) {
    if (url.startsWith('file:')) fs.appendFileSync(process.env.ESTUDIO_TEST_LOADED_LOG, `${url}\n`);
    return nextLoad(url, context);
  },
});
