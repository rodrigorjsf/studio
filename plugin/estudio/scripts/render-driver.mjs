import { runDriver } from './lib/render-driver.mjs';

const writeToStandardOutput = process.stdout.write.bind(process.stdout);
process.stdout.write = process.stderr.write.bind(process.stderr);

const emit = (event) => writeToStandardOutput(`${JSON.stringify(event)}\n`);
const exitCode = await runDriver(process.argv.slice(2), emit);

process.exitCode = exitCode;
setTimeout(() => process.exit(exitCode), 3000).unref();
