import { AUDIT_ACTIONS, type AuditLogDto } from '@emni/shared';
import { humanize, reviewDecisionLabel, roleLabel, shareChannelLabel } from '@/lib/labels';

/** Actions kept out of the audit log view: housekeeping, not something a person did. */
export const HIDDEN_AUDIT_ACTIONS = new Set<string>(['audit.pruned']);

/** Short names for the action filter. */
export const AUDIT_ACTION_LABELS: Record<string, string> = {
  'auth.register': 'Account opened',
  'auth.login': 'Signed in',
  'auth.login_failed': 'Sign in refused',
  'auth.logout': 'Signed out',
  'user.role_changed': 'Role changed',
  'user.deleted': 'Account deleted',
  'user.profile_updated': 'Profile updated',
  'user.password_changed': 'Password changed',
  'user.trusted': 'Writer trusted',
  'user.untrusted': 'Trust removed',
  'note.created': 'Note written',
  'note.updated': 'Note edited',
  'note.deleted': 'Note deleted',
  'note.queued': 'Note queued',
  'note.dequeued': 'Note taken off the queue',
  'queue.reordered': 'Queue reordered',
  'queue.post_all': 'Post all started',
  'queue.recovered': 'Queue recovered',
  'note.reviewed': 'Note reviewed',
  'note.published': 'Note went live',
  'note.auto_approved': 'Note went live',
  'note.publish_failed': 'Note did not send',
  'note.hidden': 'Note hidden',
  'note.unhidden': 'Note shown again',
  'comment.created': 'Comment added',
  'comment.deleted': 'Comment removed',
  'note.liked': 'Note liked',
  'note.shared': 'Note shared',
  'user.banned': 'Account banned',
  'user.unbanned': 'Ban lifted',
  'note.review_claimed': 'Review started',
  'note.review_released': 'Review set aside',
  'note.duplicated': 'New draft from a note',
  'note.posted': 'Note posted',
  'http.error': 'Request failed',
};

/** Verb phrases that follow the actor's name. */
const VERBS: Record<string, string> = {
  'auth.register': 'opened an account',
  'auth.login': 'signed in',
  'auth.login_failed': 'could not sign in',
  'auth.logout': 'signed out',
  'user.role_changed': 'changed a role',
  'user.deleted': 'deleted an account',
  'user.profile_updated': 'updated their profile',
  'user.password_changed': 'changed their password',
  'user.trusted': 'marked a writer as trusted',
  'user.untrusted': 'sent a writer back to review',
  'note.created': 'wrote a note',
  'note.updated': 'edited a note',
  'note.deleted': 'deleted a note',
  'note.queued': 'added a note to the queue',
  'note.dequeued': 'took a note off the queue',
  'queue.reordered': 'reordered the queue',
  'queue.post_all': 'started posting the queue',
  'queue.recovered': 'restarted a stalled queue',
  'note.reviewed': 'reviewed a note',
  'note.published': 'sent a note live',
  'note.auto_approved': 'sent a note live without review',
  'note.publish_failed': 'could not send a note',
  'note.hidden': 'hid a note',
  'note.unhidden': 'showed a hidden note again',
  'comment.created': 'left a comment',
  'comment.deleted': 'removed a comment',
  'note.liked': 'liked a note',
  'note.shared': 'shared a note',
  'user.banned': 'banned an account',
  'user.unbanned': 'lifted a ban',
  'note.review_claimed': 'started reviewing a note',
  'note.review_released': 'set aside a note without deciding',
  'note.duplicated': 'started a new draft from a note',
  'note.posted': 'posted a note',
  'http.error': 'hit an error',
};

/** Verb phrases for refused attempts, where the plain verb would claim it happened. */
const FAILURE_VERBS: Record<string, string> = {
  'user.banned': 'tried to ban an account',
  'user.unbanned': 'tried to lift a ban',
  'note.review_claimed': 'tried to open a note for review',
};

export function auditActionLabel(action: string): string {
  return AUDIT_ACTION_LABELS[action] ?? humanize(action);
}

export const AUDIT_ACTION_OPTIONS = AUDIT_ACTIONS.filter(
  (action) => !HIDDEN_AUDIT_ACTIONS.has(action),
).map((action) => ({ value: action, label: auditActionLabel(action) }));

function text(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

/** "Hasin changed a role: Author to Moderator, for a@b.c." */
export function auditSentence(entry: AuditLogDto): string {
  const actor =
    entry.actorName ??
    (entry.action.startsWith('auth.')
      ? 'Someone'
      : entry.actorId
        ? 'A deleted account'
        : 'The desk');
  const meta = entry.metadata ?? {};
  const failed = entry.outcome === 'FAILURE';
  const verb =
    (failed ? FAILURE_VERBS[entry.action] : undefined) ??
    (entry.action === 'user.banned' && meta.repeated === true
      ? 'updated the message on a ban'
      : undefined) ??
    VERBS[entry.action] ??
    humanize(entry.action).toLowerCase();
  const title = text(meta.title);
  const extras: string[] = [];

  if (entry.action === 'user.role_changed') {
    const from = text(meta.from);
    const to = text(meta.to);
    if (from && to) extras.push(`${roleLabel(from)} to ${roleLabel(to)}`);
  }
  if (entry.action === 'note.reviewed') {
    const decision = text(meta.decision);
    if (decision) extras.push(reviewDecisionLabel(decision).toLowerCase());
  }
  if (entry.action === 'note.shared') {
    const channel = text(meta.channel);
    if (channel) extras.push(`by ${shareChannelLabel(channel)}`);
  }
  if (entry.action === 'note.hidden') {
    const reason = text(meta.reason);
    if (reason) extras.push(`because “${reason}”`);
  }
  const email = text(meta.email);
  if (email && (entry.action.startsWith('user.') || entry.action === 'auth.login_failed')) {
    if (entry.action !== 'user.profile_updated' && entry.action !== 'user.password_changed') {
      extras.push(`for ${email}`);
    }
  }

  // Ban messages read last, so a long one never hides who was banned.
  if (entry.action === 'user.banned' && !failed) {
    const message = text(meta.message);
    extras.push(message ? `with the message “${message}”` : 'without a message');
  }

  let sentence = `${actor} ${verb}`;
  if (title) sentence += ` “${title}”`;
  if (extras.length > 0) sentence += `, ${extras.join(', ')}`;
  return `${sentence}.`;
}
