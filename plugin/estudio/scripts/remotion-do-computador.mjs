import { isOnThisComputer, linkEstudio, prepareCopy } from './lib/remotion-do-computador.mjs';

const ACTIONS = {
  estado: (request) => (isOnThisComputer(request) ? 'pronto' : 'ausente'),
  preparar: prepareCopy,
  ligar: linkEstudio,
};

try {
  const [action, estudio, data, templatePackage, staging] = process.argv.slice(2);
  process.stdout.write(`${ACTIONS[action]({ estudio, data, templatePackage, staging })}\n`);
} catch (error) {
  process.stderr.write(`${error.message}\n`);
  process.exit(1);
}
