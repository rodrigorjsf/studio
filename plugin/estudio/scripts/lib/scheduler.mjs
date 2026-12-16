import {
  freeRamMbOf, freeVramMbOf, processorsOf, realHost,
} from './hardware.mjs';

export const CARD = 'card';
export const HEAVY_CPU = 'cpu';
export const DISK = 'disk';
export const URGENT = 1;

const RESOURCES = [CARD, HEAVY_CPU, DISK];
const PROCESSORS_PER_HEAVY_STEP = 4;
const MOST_HEAVY_STEPS_AT_A_TIME = 2;
const HEADROOM_MB = 512;
const SPEECH_MODEL_VRAM_MB = 2400;
const AT_A_TIME_ON_THE_CARD = 1;
const AT_A_TIME_ON_THE_DISK = 1;

const SPEECH_MODEL_RAM_MB = 2400;

export const FFMPEG_STEP = { resource: HEAVY_CPU, ramMb: 200 };
export const VOSK_STEP = { resource: HEAVY_CPU, ramMb: 250, priority: URGENT };
export const DETECTOR_STEP = { resource: HEAVY_CPU, ramMb: 200, apartFromSpeech: true };

export function profileOf(environment = process.env, host = realHost) {
  return {
    processors: processorsOf(environment, host),
    freeRamMb: freeRamMbOf(environment, host),
    freeVramMb: freeVramMbOf(environment, host),
  };
}

export function createScheduler({ processors, freeRamMb, freeVramMb }) {
  const capacity = {
    [CARD]: AT_A_TIME_ON_THE_CARD,
    [HEAVY_CPU]: Math.min(MOST_HEAVY_STEPS_AT_A_TIME, Math.max(1, Math.floor(processors / PROCESSORS_PER_HEAVY_STEP))),
    [DISK]: AT_A_TIME_ON_THE_DISK,
  };
  const ramBudgetMb = freeRamMb - HEADROOM_MB;
  const speechResource = freeVramMb !== null && freeVramMb >= SPEECH_MODEL_VRAM_MB ? CARD : HEAVY_CPU;
  const running = new Set();
  const waiting = [];

  const ramInUse = () => [...running].reduce((total, { step }) => total + step.ramMb, 0);
  const holding = (resource) => [...running].filter(({ step }) => step.resource === resource).length;
  const speechOnTheProcessorRuns = () => [...running].some(({ step }) => step.speech && step.resource === HEAVY_CPU);
  const fits = ({ resource, ramMb, apartFromSpeech }) => running.size === 0
    || (holding(resource) < capacity[resource] && ramInUse() + ramMb <= ramBudgetMb && !(apartFromSpeech && speechOnTheProcessorRuns()));

  async function start(entry) {
    running.add(entry);
    try {
      entry.resolve(await entry.work());
    } catch (error) {
      entry.reject(error);
    } finally {
      running.delete(entry);
      admit();
    }
  }

  function admit() {
    for (let index = 0; index < waiting.length;) {
      if (fits(waiting[index].step)) start(waiting.splice(index, 1)[0]);
      else index += 1;
    }
  }

  return {
    capacity,
    ramBudgetMb,
    speechResource,
    speechStep: {
      resource: speechResource, ramMb: SPEECH_MODEL_RAM_MB, priority: URGENT, speech: true,
    },
    run({
      resource, ramMb = 0, priority = 0, speech = false, apartFromSpeech = false,
    }, work) {
      if (!RESOURCES.includes(resource)) throw new Error(`unknown resource "${resource}"`);
      return new Promise((resolve, reject) => {
        waiting.push({
          step: {
            resource, ramMb, speech, apartFromSpeech,
          },
          priority, work, resolve, reject,
        });
        waiting.sort((first, second) => second.priority - first.priority);
        admit();
      });
    },
  };
}

export const schedulerOfThisComputer = (environment = process.env, host = realHost) => createScheduler(profileOf(environment, host));
