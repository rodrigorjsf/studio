import fs from 'node:fs';
import path from 'node:path';
import { personaBodyOf, shipped } from './shipped.mjs';
import { newTemporaryFolder } from './temporary-folder.mjs';

export const personaText = () => shipped('plugin', 'estudio', 'agents', 'critico-do-espectador.md');

export const personaBody = () => personaBodyOf(personaText());

export const argumentOf = (call, flag) => call.args[call.args.indexOf(flag) + 1];

export const answerOf = (result) => JSON.parse(result.content[0].text);

export const inputsOf = (answer) => JSON.parse(fs.readFileSync(path.join(answer.folder, 'inputs.json'), 'utf8'));

export const noAgy = () => ({ environment: { PATH: newTemporaryFolder('estudio-no-agy-') }, calls: () => [], tasks: () => [] });
