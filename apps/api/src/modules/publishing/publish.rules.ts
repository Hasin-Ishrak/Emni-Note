/**
 * Pure guards for the publish worker. They keep a dying job from touching a newer
 * send of the same note (BullMQ reuses the note id as the job id).
 */

/**
 * The `failed` handler may close the run named by the job only while that run is still
 * open and is still the note's newest open run. A job without a run id (older builds)
 * may finalize only when the note has no open run at all, so an old job can never
 * close a retry that was queued after it failed.
 */
export function failedHandlerMayFinalize(input: {
  jobRunId: string | undefined;
  run: { finishedAt: Date | null } | null | undefined;
  /** Newest run of this note that is still open, when it could be loaded. */
  latestOpenRunId?: string | null;
}): boolean {
  if (!input.jobRunId) return !input.latestOpenRunId;
  if (!input.run || input.run.finishedAt !== null) return false;
  if (input.latestOpenRunId && input.latestOpenRunId !== input.jobRunId) return false;
  return true;
}

/**
 * A live BullMQ job that carries another run id is the previous send of this note
 * still winding down (for example its `failed` handler has not run yet). It does not
 * carry the new run, so the new run must not count as dispatched.
 */
export function liveJobBelongsToOtherRun(liveJobRunId: string | undefined, runId: string | undefined): boolean {
  return Boolean(liveJobRunId && runId && liveJobRunId !== runId);
}
