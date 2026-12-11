/**
 * Pure guards for the publish worker. They keep a dying job from touching a newer
 * send of the same note (BullMQ reuses the note id as the job id).
 */

/**
 * The `failed` handler may close the run named by the job only while that run is still
 * open. A job without a run id (older builds) falls back to the note's open runs.
 */
export function failedHandlerMayFinalize(input: {
  jobRunId: string | undefined;
  run: { finishedAt: Date | null } | null | undefined;
}): boolean {
  if (!input.jobRunId) return true;
  return Boolean(input.run) && input.run!.finishedAt === null;
}

/**
 * A live BullMQ job that carries another run id is the previous send of this note
 * still winding down (for example its `failed` handler has not run yet). It does not
 * carry the new run, so the new run must not count as dispatched.
 */
export function liveJobBelongsToOtherRun(liveJobRunId: string | undefined, runId: string | undefined): boolean {
  return Boolean(liveJobRunId && runId && liveJobRunId !== runId);
}
