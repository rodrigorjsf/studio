import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { spawn } from 'node:child_process';
import {
  CARD, DETECTOR_STEP, DISK, HEAVY_CPU, URGENT, createScheduler, profileOf, schedulerOfThisComputer,
} from '../plugin/estudio/scripts/lib/scheduler.mjs';
import {
  intervalsOf, mostAtOnce, namedIn, overlap, timedStepCommand,
} from './support/step-log.mjs';
import { FLOOR, TARGET } from './support/profiles.mjs';
import { newTemporaryFolder } from './support/temporary-folder.mjs';

const STEP_MS = 400;


function standInProgram(log, name, holdMs = STEP_MS) {
  return () => new Promise((resolve, reject) => {
    const [program, ...args] = timedStepCommand({ log, name, holdMs });
    const child = spawn(program, args, { stdio: 'ignore' });
    child.once('error', reject);
    child.once('close', (status) => (status === 0 ? resolve(name) : reject(new Error(`${name} exited ${status}`))));
  });
}

const logIn = () => path.join(newTemporaryFolder('estúdio agendador '), 'passos.log');

test('on a target profile the speech model runs on the card and beside the processor steps, two of which run at once', async () => {
  const log = logIn();
  const scheduler = schedulerOfThisComputer(TARGET);
  assert.equal(scheduler.speechResource, CARD);

  await Promise.all([
    scheduler.run({ resource: scheduler.speechResource }, standInProgram(log, 'speech', 4 * STEP_MS)),
    scheduler.run({ resource: HEAVY_CPU }, standInProgram(log, 'picture')),
    scheduler.run({ resource: HEAVY_CPU }, standInProgram(log, 'audio')),
    scheduler.run({ resource: HEAVY_CPU }, standInProgram(log, 'vosk')),
  ]);

  const [speech] = namedIn(intervalsOf(log), 'speech');
  const processor = namedIn(intervalsOf(log), 'picture', 'audio', 'vosk');
  assert.equal(processor.length, 3);
  assert.deepEqual(processor.map((step) => overlap(speech, step)), [true, true, true]);
  assert.equal(mostAtOnce(processor), 2);
});

test('on a floor profile the speech model is a processor step and heavy steps never run more at once than the cap', async () => {
  const log = logIn();
  const scheduler = schedulerOfThisComputer(FLOOR);
  assert.equal(scheduler.speechResource, HEAVY_CPU);
  assert.equal(scheduler.capacity[HEAVY_CPU], 2);

  await Promise.all([
    scheduler.run({ resource: scheduler.speechResource }, standInProgram(log, 'speech')),
    ...['picture', 'audio', 'frame-1', 'frame-2', 'frame-3'].map((name) => scheduler.run({ resource: HEAVY_CPU }, standInProgram(log, name))),
  ]);

  const intervals = intervalsOf(log);
  assert.equal(intervals.length, 6);
  assert.equal(mostAtOnce(intervals), 2);
});

test('the face detector waits for the speech model on the processor and runs beside it on the card, while other heavy steps run beside it', async () => {
  const runApart = async (profile) => {
    const log = logIn();
    const scheduler = schedulerOfThisComputer(profile);
    await Promise.all([
      scheduler.run(scheduler.speechStep, standInProgram(log, 'speech', 2 * STEP_MS)),
      scheduler.run(DETECTOR_STEP, standInProgram(log, 'detector')),
      scheduler.run({ resource: HEAVY_CPU }, standInProgram(log, 'frames')),
    ]);
    const [speech] = namedIn(intervalsOf(log), 'speech');
    const [detector] = namedIn(intervalsOf(log), 'detector');
    const [frames] = namedIn(intervalsOf(log), 'frames');
    return { detectorBesideSpeech: overlap(speech, detector), framesBesideSpeech: overlap(speech, frames) };
  };

  assert.deepEqual(await runApart(FLOOR), { detectorBesideSpeech: false, framesBesideSpeech: true });
  assert.deepEqual(await runApart(TARGET), { detectorBesideSpeech: true, framesBesideSpeech: true });
});

test('a card with less free memory than the speech model holds leaves the speech model on the processor', () => {
  assert.equal(schedulerOfThisComputer({ ...TARGET, ESTUDIO_FREE_VRAM_MB: '1500' }).speechResource, HEAVY_CPU);
  assert.equal(schedulerOfThisComputer({ ...TARGET, ESTUDIO_FREE_VRAM_MB: '2400' }).speechResource, CARD);
  assert.equal(schedulerOfThisComputer({ ...TARGET, CUDA_VISIBLE_DEVICES: '-1', ESTUDIO_FREE_VRAM_MB: '' }).speechResource, HEAVY_CPU);
});

test('free RAM caps the heavy steps by what each declares, though the processors allow two', async () => {
  const log = logIn();
  const scheduler = createScheduler({ processors: 16, freeRamMb: 1000, freeVramMb: null });
  assert.equal(scheduler.capacity[HEAVY_CPU], 2);

  await Promise.all(['a', 'b', 'c'].map((name) => scheduler.run({ resource: HEAVY_CPU, ramMb: 400 }, standInProgram(log, name))));

  assert.equal(mostAtOnce(intervalsOf(log)), 1);
});

test('a computer with fewer than eight logical processors runs one heavy step at a time, and none runs more than two', () => {
  const capacityOf = (processors) => createScheduler({ processors, freeRamMb: 16000, freeVramMb: null }).capacity[HEAVY_CPU];

  assert.deepEqual([1, 2, 4, 7, 8, 16, 64].map(capacityOf), [1, 1, 1, 1, 2, 2, 2]);
});

test('a step larger than all the free RAM still runs, alone, and the steps after it wait for it', async () => {
  const log = logIn();
  const scheduler = createScheduler({ processors: 16, freeRamMb: 1000, freeVramMb: null });

  await Promise.all([
    scheduler.run({ resource: HEAVY_CPU, ramMb: 2400 }, standInProgram(log, 'speech')),
    scheduler.run({ resource: HEAVY_CPU, ramMb: 300 }, standInProgram(log, 'picture')),
    scheduler.run({ resource: CARD, ramMb: 300 }, standInProgram(log, 'card')),
  ]);

  const intervals = intervalsOf(log);
  assert.equal(intervals.length, 3);
  assert.equal(mostAtOnce(intervals), 1);
  assert.equal(intervals[0].name, 'speech');
});

test('the disk serves one step at a time, beside the card and the processor', async () => {
  const log = logIn();
  const scheduler = schedulerOfThisComputer(TARGET);

  await Promise.all([
    scheduler.run({ resource: DISK }, standInProgram(log, 'copy-1')),
    scheduler.run({ resource: DISK }, standInProgram(log, 'copy-2')),
    scheduler.run({ resource: HEAVY_CPU }, standInProgram(log, 'decode')),
    scheduler.run({ resource: CARD }, standInProgram(log, 'speech')),
  ]);

  const intervals = intervalsOf(log);
  assert.equal(mostAtOnce(namedIn(intervals, 'copy-1', 'copy-2')), 1);
  const [decode, speech, copy] = [namedIn(intervals, 'decode')[0], namedIn(intervals, 'speech')[0], namedIn(intervals, 'copy-1')[0]];
  assert.deepEqual([overlap(copy, decode), overlap(copy, speech), overlap(decode, speech)], [true, true, true]);
});

test('steps start in the order they were given when their resource is free', async () => {
  const log = logIn();
  const scheduler = createScheduler({ processors: 4, freeRamMb: 12000, freeVramMb: null });

  await Promise.all(['first', 'second', 'third'].map((name) => scheduler.run({ resource: HEAVY_CPU }, standInProgram(log, name, 100))));

  assert.deepEqual(intervalsOf(log).map(({ name }) => name), ['first', 'second', 'third']);
  assert.equal(mostAtOnce(intervalsOf(log)), 1);
});

test('an urgent step starts before the steps given earlier that are still waiting, and urgent steps keep their order', async () => {
  const log = logIn();
  const scheduler = createScheduler({ processors: 4, freeRamMb: 12000, freeVramMb: null });

  await Promise.all([
    scheduler.run({ resource: HEAVY_CPU }, standInProgram(log, 'running', 200)),
    scheduler.run({ resource: HEAVY_CPU }, standInProgram(log, 'early', 100)),
    scheduler.run({ resource: HEAVY_CPU }, standInProgram(log, 'also-early', 100)),
    scheduler.run({ resource: HEAVY_CPU, priority: URGENT }, standInProgram(log, 'urgent', 100)),
    scheduler.run({ resource: HEAVY_CPU, priority: URGENT }, standInProgram(log, 'also-urgent', 100)),
  ]);

  assert.deepEqual(intervalsOf(log).map(({ name }) => name), ['running', 'urgent', 'also-urgent', 'early', 'also-early']);
});

test('a step that fails rejects only its own answer and frees its place for the steps after it', async () => {
  const scheduler = createScheduler({ processors: 4, freeRamMb: 12000, freeVramMb: null });
  const answers = await Promise.allSettled([
    scheduler.run({ resource: HEAVY_CPU }, async () => { throw new Error('the decode failed'); }),
    scheduler.run({ resource: HEAVY_CPU }, async () => 'listened'),
    scheduler.run({ resource: HEAVY_CPU }, () => { throw new Error('threw before it started'); }),
    scheduler.run({ resource: HEAVY_CPU }, async () => 'measured'),
  ]);

  assert.deepEqual(answers.map(({ status }) => status), ['rejected', 'fulfilled', 'rejected', 'fulfilled']);
  assert.deepEqual(answers.filter(({ status }) => status === 'fulfilled').map(({ value }) => value), ['listened', 'measured']);
  assert.equal(answers[0].reason.message, 'the decode failed');
});

test('a step on a resource the scheduler does not know is refused when it is given', () => {
  const scheduler = createScheduler({ processors: 8, freeRamMb: 8000, freeVramMb: null });
  assert.throws(() => scheduler.run({ resource: 'network' }, async () => {}), /unknown resource "network"/);
});

test('the profile of a computer is its logical processors, its free RAM and its free VRAM', () => {
  const host = {
    platform: 'freebsd', availableParallelism: () => 12, freeMemoryBytes: () => 4096 * 1024 * 1024, readText: () => null, run: () => null,
  };
  assert.deepEqual(profileOf({}, host), { processors: 12, freeRamMb: 4096, freeVramMb: null });
  assert.deepEqual(profileOf(TARGET, host), { processors: 16, freeRamMb: 12000, freeVramMb: 8000 });
});
