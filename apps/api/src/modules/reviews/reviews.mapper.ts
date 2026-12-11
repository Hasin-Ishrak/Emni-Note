import type { ReviewDto } from '@emni/shared';
import type { ReviewRow } from '../../database/schema';

export interface ReviewViewRow {
  review: ReviewRow;
  adminName: string | null;
}

export function toReviewDto(row: ReviewViewRow): ReviewDto {
  return {
    id: row.review.id,
    noteId: row.review.noteId,
    decision: row.review.decision,
    message: row.review.message,
    createdAt: row.review.createdAt.toISOString(),
    admin: { id: row.review.adminId, name: row.adminName ?? 'Former reviewer' },
  };
}
