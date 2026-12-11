import { describe, expect, it } from 'vitest';
import { failedHandlerMayFinalize, liveJobBelongsToOtherRun } from './publish.rules';

describe('failedHandlerMayFinalize', () => {
  it('acts only on the open run named by the job', () => {
    expect(failedHandlerMayFinalize({ jobRunId: 'r1', run: { finishedAt: null } })).toBe(true);
    expect(failedHandlerMayFinalize({ jobRunId: 'r1', run: { finishedAt: new Date() } })).toBe(false);
    expect(failedHandlerMayFinalize({ jobRunId: 'r1', run: undefined })).toBe(false);
  });

  it('keeps the old behaviour for jobs without a run id', () => {
    expect(failedHandlerMayFinalize({ jobRunId: undefined, run: undefined })).toBe(true);
  });
});

describe('liveJobBelongsToOtherRun', () => {
  it('flags a live job of an earlier send', () => {
    expect(liveJobBelongsToOtherRun('r1', 'r2')).toBe(true);
  });

  it('treats the same run, or a missing run id, as the same send', () => {
    expect(liveJobBelongsToOtherRun('r1', 'r1')).toBe(false);
    expect(liveJobBelongsToOtherRun(undefined, 'r2')).toBe(false);
    expect(liveJobBelongsToOtherRun('r1', undefined)).toBe(false);
  });
});
