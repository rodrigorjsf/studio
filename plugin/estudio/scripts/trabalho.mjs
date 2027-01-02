// The keeper of one Trabalho (lib/trabalhos.mjs): it outlives the session that started it, runs the
// command with its output in files, and marks how it ended.
import { keepJob } from './lib/trabalhos.mjs';

await keepJob(process.argv[2]);
