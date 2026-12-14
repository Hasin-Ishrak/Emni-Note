import { describe, expect, it } from 'vitest';
import {
  areaPath,
  linePath,
  linearScale,
  nearestIndex,
  niceStep,
  niceTicks,
  pickTickIndices,
  sharePercents,
  total,
} from './scale';

describe('linearScale', () => {
  it('maps the domain onto the range', () => {
    const scale = linearScale([0, 10], [100, 0]);
    expect(scale(0)).toBe(100);
    expect(scale(10)).toBe(0);
    expect(scale(5)).toBe(50);
  });

  it('maps a flat domain to the range start', () => {
    expect(linearScale([3, 3], [0, 200])(3)).toBe(0);
  });
});

describe('niceStep and niceTicks', () => {
  it('picks round steps', () => {
    expect(niceStep(4, 4)).toBe(1);
    expect(niceStep(9, 4)).toBe(5);
    expect(niceStep(37, 4)).toBe(10);
    expect(niceStep(180, 4)).toBe(50);
  });

  it('never steps below 1, since counts are whole', () => {
    expect(niceStep(2, 8)).toBe(1);
  });

  it('runs ticks from 0 to a round ceiling at or above the max', () => {
    expect(niceTicks(4)).toEqual([0, 1, 2, 3, 4]);
    expect(niceTicks(7)).toEqual([0, 2, 4, 6, 8]);
    expect(niceTicks(37)).toEqual([0, 10, 20, 30, 40]);
  });

  it('keeps a frame for an empty series', () => {
    expect(niceTicks(0)).toEqual([0, 1]);
    expect(niceTicks(Number.NaN)).toEqual([0, 1]);
  });
});

describe('pickTickIndices', () => {
  it('keeps every index when they fit', () => {
    expect(pickTickIndices(4, 6)).toEqual([0, 1, 2, 3]);
  });

  it('always keeps the first and the last', () => {
    const picked = pickTickIndices(14, 5);
    expect(picked[0]).toBe(0);
    expect(picked[picked.length - 1]).toBe(13);
    expect(picked.length).toBeLessThanOrEqual(5);
  });

  it('handles tiny inputs', () => {
    expect(pickTickIndices(0, 5)).toEqual([]);
    expect(pickTickIndices(1, 5)).toEqual([0]);
  });
});

describe('paths', () => {
  const points = [
    { x: 0, y: 10 },
    { x: 5.555, y: 4 },
    { x: 10, y: 0 },
  ];

  it('draws a line through the points', () => {
    expect(linePath(points)).toBe('M0 10 L5.56 4 L10 0');
  });

  it('closes an area down to the baseline', () => {
    expect(areaPath(points, 12)).toBe('M0 10 L5.56 4 L10 0 L10 12 L0 12 Z');
  });

  it('draws nothing for no points', () => {
    expect(linePath([])).toBe('');
    expect(areaPath([], 10)).toBe('');
  });
});

describe('nearestIndex', () => {
  it('finds the closest x', () => {
    expect(nearestIndex([0, 10, 20, 30], 14)).toBe(1);
    expect(nearestIndex([0, 10, 20, 30], 16)).toBe(2);
    expect(nearestIndex([0, 10, 20, 30], 99)).toBe(3);
  });

  it('returns -1 for no positions', () => {
    expect(nearestIndex([], 5)).toBe(-1);
  });
});

describe('sharePercents', () => {
  it('adds up to 100', () => {
    const shares = sharePercents([1, 1, 1]);
    expect(shares.reduce((sum, value) => sum + value, 0)).toBe(100);
  });

  it('keeps zero parts at zero', () => {
    expect(sharePercents([3, 0, 1])).toEqual([75, 0, 25]);
  });

  it('gives all zeros for an empty total', () => {
    expect(sharePercents([0, 0])).toEqual([0, 0]);
  });
});

describe('total', () => {
  it('sums finite values', () => {
    expect(total([1, 2, Number.NaN, 3])).toBe(6);
  });
});
