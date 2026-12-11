import { describe, expect, it } from 'vitest';
import { failedHandlerMayFinalize, liveJobBelongsToOtherRun } from './publish.rules';

describe('failedHandlerMayFinalize', () => {
  it('acts only on the open run named by the job', () => {
    expect(
      failedHandlerMayFinalize({ jobRunId: 'r1', run: { finishedAt: null }, latestOpenRunId: 'r1' }),
    ).toBe(true);
    expect(failedHandlerMayFinalize({ jobRunId: 'r1', run: { finishedAt: new Date() } })).toBe(false);
    expect(failedHandlerMayFinalize({ jobRunId: 'r1', run: undefined })).toBe(false);
  });

  it('refuses to let an old failed job close a newer retry', () => {
    expect(
      failedHandlerMayFinalize({ jobRunId: 'old-run', run: { finishedAt: null }, latestOpenRunId: 'new-run' }),
    ).toBe(false);
  });

  it('allows the current run even while another old run is still open', () => {
    expect(
      failedHandlerMayFinalize({ jobRunId: 'new-run', run: { finishedAt: null }, latestOpenRunId: 'new-run' }),
    ).toBe(true);
  });

  it('keeps jobs without a run id safe', () => {
    // No open run to protect: the legacy job may close the note.
    expect(failedHandlerMayFinalize({ jobRunId: undefined, run: undefined, latestOpenRunId: null })).toBe(true);
    // A retry opened a run after this legacy job was queued: leave it alone.
    expect(
      failedHandlerMayFinalize({ jobRunId: undefined, run: undefined, latestOpenRunId: 'new-run' }),
    ).toBe(false);
  });

  it('stays backward compatible when the latest open run was not looked up', () => {
    expect(failedHandlerMayFinalize({ jobRunId: 'r1', run: { finishedAt: null } })).toBe(true);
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
