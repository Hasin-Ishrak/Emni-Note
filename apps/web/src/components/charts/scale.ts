/**
 * Small, dependency free chart maths: scales, tick picking and SVG paths.
 * Pure functions, unit tested in scale.test.ts.
 */

export interface Point {
  x: number;
  y: number;
}

/** Maps a value in `domain` onto `range`, linearly. A flat domain maps to the range start. */
export function linearScale(
  domain: readonly [number, number],
  range: readonly [number, number],
): (value: number) => number {
  const [d0, d1] = domain;
  const [r0, r1] = range;
  const span = d1 - d0;
  if (span === 0) return () => r0;
  return (value: number) => r0 + ((value - d0) / span) * (r1 - r0);
}

/** A round step (1, 2, 5, 10, 20, 50 …) so that about `count` steps cover `max`. */
export function niceStep(max: number, count = 4): number {
  if (!Number.isFinite(max) || max <= 0) return 1;
  const raw = max / Math.max(1, count);
  const magnitude = 10 ** Math.floor(Math.log10(raw));
  const residual = raw / magnitude;
  const nice = residual > 5 ? 10 : residual > 2 ? 5 : residual > 1 ? 2 : 1;
  return Math.max(1, nice * magnitude);
}

/**
 * Whole number ticks from 0 up to a round ceiling at or above `max`.
 * Counts are whole, so the step is never below 1. An empty series still gets
 * an axis of 0 to 1 so the chart keeps its frame.
 */
export function niceTicks(max: number, count = 4): number[] {
  const safeMax = Number.isFinite(max) && max > 0 ? max : 1;
  const step = niceStep(safeMax, count);
  const top = Math.ceil(safeMax / step) * step;
  const ticks: number[] = [];
  for (let value = 0; value <= top + step / 2; value += step) ticks.push(value);
  return ticks;
}

/**
 * Indexes of the x labels to print so they never crowd: always the first and
 * the last, and evenly spaced ones between, at most `maxLabels` in total.
 */
export function pickTickIndices(length: number, maxLabels: number): number[] {
  if (length <= 0) return [];
  if (length === 1) return [0];
  const limit = Math.max(2, Math.floor(maxLabels));
  if (length <= limit) return Array.from({ length }, (_, index) => index);
  const step = (length - 1) / (limit - 1);
  const picked = new Set<number>();
  for (let index = 0; index < limit; index += 1) picked.add(Math.round(index * step));
  return [...picked].sort((a, b) => a - b);
}

function round(value: number): number {
  return Math.round(value * 100) / 100;
}

/** "M x y L x y …" through the points, in order. Empty for no points. */
export function linePath(points: readonly Point[]): string {
  if (points.length === 0) return '';
  return points
    .map((point, index) => `${index === 0 ? 'M' : 'L'}${round(point.x)} ${round(point.y)}`)
    .join(' ');
}

/** The line, then down to the baseline and back, closed: the fill under a line. */
export function areaPath(points: readonly Point[], baselineY: number): string {
  if (points.length === 0) return '';
  const first = points[0]!;
  const last = points[points.length - 1]!;
  return `${linePath(points)} L${round(last.x)} ${round(baselineY)} L${round(first.x)} ${round(baselineY)} Z`;
}

/** Index of the x position closest to `x`. Assumes `xs` is sorted ascending. */
export function nearestIndex(xs: readonly number[], x: number): number {
  if (xs.length === 0) return -1;
  let best = 0;
  let bestDistance = Math.abs(xs[0]! - x);
  for (let index = 1; index < xs.length; index += 1) {
    const distance = Math.abs(xs[index]! - x);
    if (distance < bestDistance) {
      best = index;
      bestDistance = distance;
    }
  }
  return best;
}

/**
 * Whole percentages for parts of a total that always add up to 100 (largest
 * remainder method). A zero total gives all zeros.
 */
export function sharePercents(values: readonly number[]): number[] {
  const safe = values.map((value) => (Number.isFinite(value) && value > 0 ? value : 0));
  const total = safe.reduce((sum, value) => sum + value, 0);
  if (total === 0) return safe.map(() => 0);
  const exact = safe.map((value) => (value / total) * 100);
  const floors = exact.map(Math.floor);
  let left = 100 - floors.reduce((sum, value) => sum + value, 0);
  const order = exact
    .map((value, index) => ({ index, remainder: value - Math.floor(value) }))
    .sort((a, b) => b.remainder - a.remainder);
  for (const item of order) {
    if (left <= 0) break;
    if (safe[item.index] === 0) continue;
    floors[item.index] = (floors[item.index] ?? 0) + 1;
    left -= 1;
  }
  return floors;
}

/** Sum of a series. */
export function total(values: readonly number[]): number {
  return values.reduce((sum, value) => sum + (Number.isFinite(value) ? value : 0), 0);
}
