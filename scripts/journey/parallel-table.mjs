import { minutesAndSeconds } from './table.mjs';

const signed = (ms) => `${ms < 0 ? '-' : ''}${minutesAndSeconds(Math.abs(ms))}`;
const listOf = (items) => (items.length === 0 ? 'none' : items.join(', '));

export function markdownReport(report) {
  const rows = report.steps.map((step) => `| ${step.step} | ${[step.startedAtMs, step.endedAtMs, step.durationMs].map(minutesAndSeconds).join(' | ')} |`);
  const { firstVersion } = report;
  const firstVersionLine = firstVersion
    ? `First version ready: ${minutesAndSeconds(firstVersion.readyAtMs)}; the steps it needs one after the other: ${minutesAndSeconds(firstVersion.oneAfterTheOtherMs)}; saved: ${signed(firstVersion.savedMs)}`
    : 'First version ready: never built';
  const overlaps = report.overlaps.map(({ steps, ms }) => `${steps.join(' and ')} ${minutesAndSeconds(ms)}`);
  const whileRunning = report.conversation.filter(({ runningSteps }) => runningSteps.length > 0);
  return [
    '| Step | Start | End | Duration |',
    '|---|---:|---:|---:|',
    ...rows,
    '',
    `Time that passed: ${minutesAndSeconds(report.passedMs)}`,
    `Sum of the steps: ${minutesAndSeconds(report.sumMs)}`,
    `Estimated time saved: ${signed(report.savedMs)}`,
    firstVersionLine,
    `Steps not run: ${listOf(report.notRun)}`,
    `Overlaps: ${listOf(overlaps)}`,
    `Renders: ${report.renders.count}, overlapping: ${report.renders.overlapping.length}`,
    `Spending calls: ${report.payments.spending.length}, before their Gate: ${report.payments.beforeTheGate.length}`,
    `Messages of the creator while a step ran: ${whileRunning.length}`,
  ].join('\n');
}
