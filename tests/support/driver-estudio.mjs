import fs from 'node:fs';
import path from 'node:path';
import { installRemotionApiStandIn } from './remotion-api-stand-in.mjs';
import { newTemporaryFolder } from './temporary-folder.mjs';

export function driverEstudio() {
  const estudio = path.join(newTemporaryFolder('estúdio driver '), 'Meu Estúdio');
  fs.mkdirSync(path.join(estudio, 'src'), { recursive: true });
  fs.mkdirSync(path.join(estudio, 'projetos', 'Minha Empresa', 'videos', 'Dica rápida'), { recursive: true });
  fs.writeFileSync(path.join(estudio, 'package.json'), JSON.stringify({ name: 'estudio', dependencies: { '@remotion/cli': '4.0.547', remotion: '4.0.547', react: '19.2.4' } }));
  fs.writeFileSync(path.join(estudio, 'tsconfig.json'), '{}');
  fs.writeFileSync(path.join(estudio, 'remotion.config.ts'), 'export {};\n');
  fs.writeFileSync(path.join(estudio, 'src', 'index.ts'), "registerRoot(Root);\n");
  fs.writeFileSync(path.join(estudio, 'src', 'Root.tsx'), 'export const Root = () => null;\n');
  const remotion = installRemotionApiStandIn(estudio);
  const video = path.join(estudio, 'projetos', 'Minha Empresa', 'videos', 'Dica rápida');
  return { estudio, video, remotion };
}
