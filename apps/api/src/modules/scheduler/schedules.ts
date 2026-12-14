/**
 * Every cron of the API, in one place. The name registers the job in Nest's
 * SchedulerRegistry, which is how the startup banner lists them.
 */
export const SCHEDULES = {
  announce: { name: 'announce', cron: '0 */10 * * * *', every: 'every 10 min' },
  recover: { name: 'recover', cron: '0 */5 * * * *', every: 'every 5 min' },
  mediaCleanup: { name: 'media-cleanup', cron: '0 0 * * * *', every: 'hourly' },
} as const;

export interface ScheduledJobInfo {
  name: string;
  cron: string;
  every: string;
  running: boolean;
  /** Local HH:MM of the next run, or null when stopped. */
  next: string | null;
}

/** Minimal view of a `cron` CronJob, so this file needs no import from the cron package. */
interface CronJobLike {
  cronTime: { source: unknown };
  isActive?: boolean;
  running?: boolean;
  nextDate(): { toJSDate(): Date };
}

/** Lists the registered cron jobs with their schedule and next run. */
export function describeScheduledJobs(jobs: Map<string, CronJobLike>): ScheduledJobInfo[] {
  const known = new Map<string, { every: string }>(Object.values(SCHEDULES).map((s) => [s.name, s]));
  return [...jobs.entries()].map(([name, job]) => {
    const cron = String(job.cronTime.source);
    const running = job.isActive ?? job.running ?? true;
    let next: string | null = null;
    try {
      next = running ? formatClock(job.nextDate().toJSDate()) : null;
    } catch {
      next = null;
    }
    return { name, cron, every: known.get(name)?.every ?? cron, running, next };
  });
}

function formatClock(date: Date): string {
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
}
