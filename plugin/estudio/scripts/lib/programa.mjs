import { spawnSync } from 'node:child_process';

export const works = (program, flag) => typeof program === 'string' && program !== ''
  && spawnSync(program, [flag], { stdio: 'ignore' }).status === 0;
