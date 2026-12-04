export function frequencyOf(samples, sampleRate) {
  let crossings = 0;
  for (let index = 1; index < samples.length; index += 1) {
    if (samples[index - 1] < 0 !== samples[index] < 0) crossings += 1;
  }
  return crossings / 2 / (samples.length / sampleRate);
}
