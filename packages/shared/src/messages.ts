import type { AuditSeverity } from './enums';

/**
 * Every sentence in this file is user visible: `user` and `hint` reach readers and
 * writers, `admin` reaches the audit log. Copy rule: no underscores, no hyphens or
 * dashes of any kind, no raw enum values. Keep lines warm, short, and calm.
 */
export interface ErrorDefinition {
  status: number;
  /** Plain sentence shown to the person who hit the error. */
  user: string;
  /** Plain sentence shown to admins in the audit log. */
  admin: string;
  /** What the person can do next. */
  hint: string;
  severity: AuditSeverity;
}

export const errors = {
  VALIDATION_FAILED: {
    status: 400,
    user: 'A few details need another look. Check the marked fields and try again.',
    admin: 'The request did not pass validation.',
    hint: 'Fix the marked fields, then send it again.',
    severity: 'WARN',
  },
  UNAUTHENTICATED: {
    status: 401,
    user: 'Please sign in to continue.',
    admin: 'No valid session came with the request.',
    hint: 'Sign in again to pick up where you left off.',
    severity: 'WARN',
  },
  INVALID_CURRENT_PASSWORD: {
    status: 400,
    user: 'That current password does not match. Your password is unchanged.',
    admin: 'Password change refused because the current password was wrong.',
    hint: 'Type your current password again, slowly.',
    severity: 'WARN',
  },
  FORBIDDEN: {
    status: 403,
    user: 'This part of the desk is not open to your account.',
    admin: 'The role check turned the request away.',
    hint: 'Ask an admin if you think you should have access.',
    severity: 'WARN',
  },
  NOT_FOUND: {
    status: 404,
    user: 'We could not find that. It may have been moved or removed.',
    admin: 'The requested item does not exist or is not visible to this person.',
    hint: 'Refresh the list and choose another item.',
    severity: 'INFO',
  },
  CONFLICT: {
    status: 409,
    user: 'Something changed while you were working. Refresh and try again.',
    admin: 'The request clashed with the current state.',
    hint: 'Refresh the page to see the latest version.',
    severity: 'WARN',
  },
  INVALID_TRANSITION: {
    status: 409,
    user: 'This note has already moved on. Refresh to see where it is now.',
    admin: 'That change is not allowed from the note’s current state.',
    hint: 'Refresh and try again from where the note is now.',
    severity: 'WARN',
  },
  NOTE_NOT_OWNED: {
    status: 403,
    user: 'This note belongs to another writer.',
    admin: 'The ownership check failed.',
    hint: 'Open the note from your own desk.',
    severity: 'WARN',
  },
  NOTE_CONTENT_INVALID: {
    status: 422,
    user: 'This note could not be sent as written. Something in the text needs a small fix.',
    admin: 'The note content failed the publishing check.',
    hint: 'Open the note, tidy the text, and send it again.',
    severity: 'WARN',
  },
  USER_BANNED: {
    status: 403,
    user: 'Your account can read notes, but writing, commenting and sharing are paused.',
    admin: 'A banned account tried to write, comment, like or share.',
    hint: 'Reach out to a moderator if you think this is a mistake.',
    severity: 'WARN',
  },
  BAN_NOT_ALLOWED: {
    status: 403,
    user: 'You cannot ban this account.',
    admin: 'A ban was refused: own account, or a role the actor may not ban.',
    hint: 'Moderators can ban writers and readers. Admins can also ban moderators.',
    severity: 'WARN',
  },
  NOTE_IN_REVIEW: {
    status: 409,
    user: 'A moderator is reading this note right now, so it cannot change.',
    admin: 'A writer tried to change a note while a moderator had it open.',
    hint: 'You can still read it or delete it. You will hear back soon.',
    severity: 'INFO',
  },
  NOTE_LOCKED: {
    status: 409,
    user: 'This note has been sent and reviewed, so it stays as it is.',
    admin: 'A writer tried to change a note that is past review or already live.',
    hint: 'You can read it, delete it, or start a new draft from it.',
    severity: 'INFO',
  },
  REVIEW_MESSAGE_REQUIRED: {
    status: 400,
    user: 'Add a short message about your decision. The writer will read it.',
    admin: 'A review arrived without a message.',
    hint: 'A sentence or two is plenty.',
    severity: 'WARN',
  },
  ATTACHMENT_TOO_LARGE: {
    status: 413,
    user: 'This image is larger than 5 MB.',
    admin: 'An attachment was over the 5 MB limit.',
    hint: 'Try a smaller image.',
    severity: 'WARN',
  },
  ATTACHMENT_TYPE_NOT_ALLOWED: {
    status: 415,
    user: 'Only JPG, PNG, WebP, and GIF images can be added.',
    admin: 'An attachment had a format that is not allowed.',
    hint: 'Save the image as JPG, PNG, WebP, or GIF and add it again.',
    severity: 'WARN',
  },
  ATTACHMENT_LIMIT_REACHED: {
    status: 409,
    user: 'A note can hold up to 3 images, and this one is full.',
    admin: 'The note already had the most images allowed.',
    hint: 'Remove an image before adding another.',
    severity: 'WARN',
  },
  ATTACHMENT_UPLOAD_INCOMPLETE: {
    status: 409,
    user: 'This image did not finish uploading.',
    admin: 'The attachment was not found in storage when it was checked.',
    hint: 'Add the image again and wait for it to finish.',
    severity: 'WARN',
  },
  MEDIA_NOT_CONFIGURED: {
    status: 503,
    user: 'Images are not available on this desk yet. Notes without images still work.',
    admin: 'Image storage settings are missing, so uploads are turned off.',
    hint: 'Send the note without images for now.',
    severity: 'WARN',
  },
  STORAGE_UNAVAILABLE: {
    status: 503,
    user: 'Image storage is not answering right now. We will try again shortly.',
    admin: 'The image storage service could not be reached.',
    hint: 'Wait a moment, then retry.',
    severity: 'ERROR',
  },
  STORAGE_AUTH_FAILED: {
    status: 502,
    user: 'Image storage turned us away. Your note is safe, but its images could not be sent.',
    admin: 'Image storage rejected the configured credentials.',
    hint: 'An admin needs to check the image storage settings.',
    severity: 'ERROR',
  },
  STORAGE_RATE_LIMITED: {
    status: 429,
    user: 'Image storage asked us to slow down. We will try again shortly.',
    admin: 'Image storage limited the request rate.',
    hint: 'Give it a minute, then retry.',
    severity: 'WARN',
  },
  RATE_LIMITED: {
    status: 429,
    user: 'That was a lot at once. Take a breath and try again in a few seconds.',
    admin: 'The request limit was reached.',
    hint: 'Wait a few seconds before trying again.',
    severity: 'WARN',
  },
  DB_UNAVAILABLE: {
    status: 503,
    user: 'We cannot reach our records right now. Nothing was saved.',
    admin: 'The database could not be reached in time.',
    hint: 'Check the database service, then retry.',
    severity: 'ERROR',
  },
  REDIS_UNAVAILABLE: {
    status: 503,
    user: 'The desk is briefly busy. Try again in a moment.',
    admin: 'The cache and queue store could not be reached.',
    hint: 'Check the cache service, then retry.',
    severity: 'ERROR',
  },
  QUEUE_UNAVAILABLE: {
    status: 503,
    user: 'Sending is paused for a moment. Your notes are safe and we will try again.',
    admin: 'The publishing queue did not accept the job.',
    hint: 'Check the queue worker. The scheduler will retry on its own.',
    severity: 'ERROR',
  },
  PUBLISH_TIMEOUT: {
    status: 504,
    user: 'This note took too long to send. We will try again.',
    admin: 'The publishing job ran past its time limit.',
    hint: 'Retry the note. If it keeps happening, check the worker.',
    severity: 'ERROR',
  },
  JOB_FAILED: {
    status: 500,
    user: 'This note could not be sent. We will try again on our own.',
    admin: 'The publishing job failed after every retry.',
    hint: 'Look at the job error, then send the note again.',
    severity: 'ERROR',
  },
  INTERNAL: {
    status: 500,
    user: 'Something slipped on our side. Please try again.',
    admin: 'An unexpected server error happened.',
    hint: 'Search the server log by its request id.',
    severity: 'ERROR',
  },
} as const satisfies Record<string, ErrorDefinition>;

export type ErrorCode = keyof typeof errors;

export interface NoticeDefinition {
  tone: 'success' | 'info';
  user: string;
  admin: string;
}

export const notices = {
  NOTE_CREATED: {
    tone: 'success',
    user: 'Saved as a draft.',
    admin: 'A note was created.',
  },
  NOTE_UPDATED: { tone: 'success', user: 'Changes saved.', admin: 'A note was updated.' },
  NOTE_DELETED: { tone: 'success', user: 'Note deleted.', admin: 'A note was deleted.' },
  NOTE_QUEUED: {
    tone: 'success',
    user: 'Added to your queue.',
    admin: 'A note joined the queue.',
  },
  NOTE_DEQUEUED: {
    tone: 'success',
    user: 'Taken out of the queue.',
    admin: 'A note left the queue.',
  },
  QUEUE_REORDERED: {
    tone: 'success',
    user: 'Queue order saved.',
    admin: 'The queue order changed.',
  },
  QUEUE_POSTED: {
    tone: 'success',
    user: 'Your notes are on their way, one at a time.',
    admin: 'Post all started. Queued notes are sent one by one.',
  },
  NOTE_APPROVED: {
    tone: 'success',
    user: 'Approved. The note is live.',
    admin: 'An approved note went live.',
  },
  NOTE_DECLINED: {
    tone: 'info',
    user: 'Sent back to the writer with your message.',
    admin: 'A note was declined and returned to its writer.',
  },
  NOTE_HIDDEN: {
    tone: 'info',
    user: 'The note is hidden from readers.',
    admin: 'A note was hidden from public view.',
  },
  NOTE_UNHIDDEN: {
    tone: 'success',
    user: 'The note is back on the shelf.',
    admin: 'A hidden note was made public again.',
  },
  QUEUE_MOVED: {
    tone: 'success',
    user: 'Moved in the queue.',
    admin: 'A note moved in the queue.',
  },
  NOTE_POSTED: {
    tone: 'success',
    user: 'Posted. Your note is on its way to a moderator.',
    admin: 'A note was posted straight from the editor.',
  },
  NOTE_RETRIED: {
    tone: 'success',
    user: 'Trying this note again.',
    admin: 'A failed note was sent again.',
  },
  ATTACHMENT_ADDED: {
    tone: 'success',
    user: 'Image added.',
    admin: 'An image was added to a note.',
  },
  ATTACHMENT_REMOVED: {
    tone: 'success',
    user: 'Image removed.',
    admin: 'An image was removed from a note.',
  },
  NOTES_ANNOUNCED: {
    tone: 'info',
    user: 'New notes were announced to readers.',
    admin: 'New live notes were announced.',
  },
  QUEUE_RECOVERED: {
    tone: 'info',
    user: 'We picked up some stalled notes and are sending them again.',
    admin: 'The scheduler sent stalled notes again.',
  },
  ROLE_UPDATED: {
    tone: 'success',
    user: 'Role updated.',
    admin: 'A role was changed.',
  },
  TRUST_UPDATED: {
    tone: 'success',
    user: 'Trust updated.',
    admin: 'A writer’s trust was changed by hand.',
  },
  PROFILE_UPDATED: {
    tone: 'success',
    user: 'Profile saved.',
    admin: 'A profile was updated.',
  },
  PASSWORD_CHANGED: {
    tone: 'success',
    user: 'Password changed. Other devices have been signed out.',
    admin: 'A password was changed and other sessions were closed.',
  },
  COMMENT_ADDED: { tone: 'success', user: 'Comment posted.', admin: 'A comment was added.' },
  COMMENT_DELETED: { tone: 'success', user: 'Comment removed.', admin: 'A comment was removed.' },
  SHARE_RECORDED: { tone: 'success', user: 'Link ready to share.', admin: 'A share was recorded.' },
  USER_BANNED: {
    tone: 'info',
    user: 'Account banned. It can only read now.',
    admin: 'An account was banned and can only read.',
  },
  USER_UNBANNED: {
    tone: 'success',
    user: 'Ban lifted. The account can write again.',
    admin: 'A ban was lifted.',
  },
  NOTE_DUPLICATED: {
    tone: 'success',
    user: 'A fresh draft was made from that note.',
    admin: 'A note was copied into a new draft.',
  },
} as const satisfies Record<string, NoticeDefinition>;

export type NoticeCode = keyof typeof notices;

export interface ApiNotice {
  code: NoticeCode;
  tone: 'success' | 'info';
  text: string;
}

/** Characters the copy rule keeps out of user visible text. */
export const COPY_FORBIDDEN_PATTERN = /[_\-\u2010-\u2015\u2212]/;
