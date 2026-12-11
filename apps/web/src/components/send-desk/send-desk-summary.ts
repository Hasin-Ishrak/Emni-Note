export type SendDeskItemState = 'waiting' | 'sending' | 'sent' | 'review' | 'failed';

export interface SendDeskItemError {
  code: string;
  fileName?: string | null;
}

export interface SendDeskItem {
  id: string;
  title: string;
  state: SendDeskItemState;
  /** 0 to 100 while sending, if known. */
  progress?: number;
  error?: SendDeskItemError | null;
}

export const SEND_DESK_STATE_LABELS: Record<SendDeskItemState, string> = {
  waiting: 'Waiting',
  sending: 'Sending',
  sent: 'Live',
  review: 'In review',
  failed: 'Did not send',
};

export function isDoneState(state: SendDeskItemState): boolean {
  return state === 'sent' || state === 'review';
}

export interface SendDeskSummary {
  total: number;
  sent: number;
  review: number;
  failed: number;
  /** Sent plus in review. */
  done: number;
  /** Waiting plus sending. */
  active: number;
  finished: boolean;
  /** One short line, for example "Sending 3 of 12". */
  line: string;
}

/** Counts and a calm one line status for a batch. Pure, so it is easy to test. */
export function summarizeSendDesk(items: readonly SendDeskItem[]): SendDeskSummary {
  let sent = 0;
  let review = 0;
  let failed = 0;
  let active = 0;
  for (const item of items) {
    if (item.state === 'sent') sent += 1;
    else if (item.state === 'review') review += 1;
    else if (item.state === 'failed') failed += 1;
    else active += 1;
  }
  const total = items.length;
  const done = sent + review;
  const finished = total > 0 && active === 0;

  let line = '';
  if (total === 0) {
    line = 'Nothing to send';
  } else if (!finished) {
    line = `Sending ${Math.min(done + failed + 1, total)} of ${total}`;
  } else if (failed === 0) {
    if (review === 0) line = total === 1 ? 'Your note is live' : `All ${total} notes are live`;
    else if (sent === 0) line = total === 1 ? 'Your note is in review' : `All ${total} notes are in review`;
    else line = `${sent} live, ${review} in review`;
  } else if (done === 0) {
    line = failed === 1 ? 'Your note did not send' : `${failed} notes did not send`;
  } else {
    line = `${done} sent, ${failed} did not send`;
  }

  return { total, sent, review, failed, done, active, finished, line };
}

/**
 * The few chips shown in the collapsed pill: two behind the current note and
 * a few ahead, so the row stays short however long the batch is.
 */
export function chipWindow(
  items: readonly SendDeskItem[],
  size = 6,
): { start: number; end: number; current: number } {
  if (items.length === 0) return { start: 0, end: 0, current: -1 };
  let current = items.findIndex((item) => item.state === 'sending');
  if (current < 0) current = items.findIndex((item) => item.state === 'waiting');
  if (current < 0) current = items.length - 1;
  let start = Math.max(0, current - 2);
  const end = Math.min(items.length, start + size);
  start = Math.max(0, end - size);
  return { start, end, current };
}
