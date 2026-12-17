import { RESOURCE_CLASSES } from '../check-test-classes.mjs';
import { freeRamMbOf, physicalCoresOf, processorsOf } from '../../plugin/estudio/scripts/lib/hardware.mjs';

const RAM_OF_A_RENDER_FILE_MB = 5200;
const CORES_OF_A_RENDER_FILE = 4;
const UNKNOWN_CLASS_LIMIT = 1;

export function budgetOf(environment = process.env) {
  const cores = physicalCoresOf(environment) ?? Math.max(1, Math.floor(processorsOf(environment) / 2));
  const renders = Math.max(1, Math.floor(Math.min(freeRamMbOf(environment) / RAM_OF_A_RENDER_FILE_MB, cores / CORES_OF_A_RENDER_FILE)));
  return {
    lightWorkers: Math.max(1, cores - 1),
    classLimits: Object.fromEntries(RESOURCE_CLASSES.map((name) => [name, name === 'render' ? renders : 1])),
  };
}

const lengthOf = ({ seconds }) => seconds ?? Number.POSITIVE_INFINITY;

function longestFirstOrder(a, b) {
  if (lengthOf(a) === lengthOf(b)) return 0;
  return lengthOf(b) > lengthOf(a) ? 1 : -1;
}

export const longestFirst = (jobs) => [...jobs].sort(longestFirstOrder);

export function runScheduled(jobs, { lightWorkers, classLimits, maxRunning = Number.POSITIVE_INFINITY, run }) {
  return new Promise((resolve) => {
    const waiting = [...jobs];
    const heldPerClass = new Map();
    let lightRunning = 0;
    let running = 0;

    const isLight = ({ classes }) => classes.length === 0;
    const classIsFree = (name) => (heldPerClass.get(name) ?? 0) < (classLimits[name] ?? UNKNOWN_CLASS_LIMIT);
    const fits = (job) => running < maxRunning && (isLight(job) ? lightRunning < lightWorkers : job.classes.every(classIsFree));

    function changeHeld(job, step) {
      running += step;
      if (isLight(job)) lightRunning += step;
      for (const name of job.classes) heldPerClass.set(name, (heldPerClass.get(name) ?? 0) + step);
    }

    const hold = (job) => changeHeld(job, 1);
    const release = (job) => changeHeld(job, -1);

    function startWhatFits() {
      for (let index = 0; index < waiting.length;) {
        if (!fits(waiting[index])) {
          index += 1;
          continue;
        }
        const [job] = waiting.splice(index, 1);
        hold(job);
        run(job).finally(() => {
          release(job);
          startWhatFits();
        });
      }
      if (waiting.length === 0 && running === 0) resolve();
    }

    startWhatFits();
  });
}
