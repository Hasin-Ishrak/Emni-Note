import type { NoteStatus, ReviewDecision, UserRole } from './enums';
import type { PageInfo } from './pagination';
import type { ApiNotice } from './messages';

export interface QueueSlotDto {
  position: number;
  noteId: string | null;
  title: string | null;
  status: NoteStatus | null;
  category: 'DAILY' | 'LONG_TERM' | null;
}

export interface QueueSnapshotDto {
  slots: QueueSlotDto[];
  used: number;
  capacity: number;
}

export interface QueueSnapshotEvent extends QueueSnapshotDto {
  at: string;
}

export interface NoteProgressEvent {
  noteId: string;
  title: string | null;
  status: NoteStatus;
  progress: number;
  error?: string;
  at: string;
}

export interface ReviewEvent {
  noteId: string;
  title: string | null;
  decision: ReviewDecision;
  message: string;
  at: string;
}

export interface PublicUserDto {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  timezone: string;
  phone: string | null;
  address: string | null;
  bio: string | null;
  profession: string | null;
  details: string | null;
  createdAt: string;
}

export interface NoteSummaryDto {
  id: string;
  title: string;
  excerpt: string;
  category: 'DAILY' | 'LONG_TERM';
  status: NoteStatus;
  queuePosition: number | null;
  publishedAt: string | null;
  createdAt: string;
  updatedAt: string;
  author: { id: string; name: string };
  likeCount: number;
  commentCount: number;
  shareCount: number;
}

export interface NoteDto extends NoteSummaryDto {
  content: string;
  reviews: ReviewDto[];
}

export interface ReviewDto {
  id: string;
  noteId: string;
  decision: ReviewDecision;
  message: string;
  createdAt: string;
  /** `id` is null once the reviewing admin's account has been deleted. */
  admin: { id: string | null; name: string };
}

export interface CommentDto {
  id: string;
  noteId: string;
  body: string;
  createdAt: string;
  author: { id: string; name: string };
}

export interface AuditLogDto {
  id: string;
  actorId: string | null;
  actorName: string | null;
  actorRole: UserRole | null;
  action: string;
  entityType: string | null;
  entityId: string | null;
  outcome: 'SUCCESS' | 'FAILURE';
  severity: 'INFO' | 'WARN' | 'ERROR';
  messageCode: string;
  message: string;
  metadata: Record<string, unknown> | null;
  requestId: string | null;
  createdAt: string;
}

export interface ApiSuccess<T> {
  data: T;
  notice?: ApiNotice;
  pageInfo?: PageInfo;
}

export interface ApiFailure {
  error: {
    code: string;
    userMessage: string;
    hint?: string;
    details?: unknown;
    requestId?: string;
  };
}
