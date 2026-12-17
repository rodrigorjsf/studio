export function merged(intervals) {
  const sorted = intervals.filter(([from, to]) => to > from).sort((a, b) => a[0] - b[0]);
  const result = [];
  for (const [from, to] of sorted) {
    const last = result.at(-1);
    if (last && from <= last[1]) last[1] = Math.max(last[1], to);
    else result.push([from, to]);
  }
  return result;
}

export function overlapMs(intervals, [from, to]) {
  return intervals.reduce((sum, [start, end]) => sum + Math.max(0, Math.min(end, to) - Math.max(start, from)), 0);
}

export function without(intervals, removed) {
  return intervals.flatMap(([from, to]) => {
    const pieces = [];
    let cursor = from;
    for (const [start, end] of removed) {
      if (end <= cursor || start >= to) continue;
      if (start > cursor) pieces.push([cursor, start]);
      cursor = Math.max(cursor, end);
    }
    if (cursor < to) pieces.push([cursor, to]);
    return pieces;
  });
}
