import type { NoteCategory, NoteStatus } from '@emni/shared';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';

const STATUS_LABELS: Record<NoteStatus, string> = {
  DRAFT: 'Draft',
  QUEUED: 'Queued',
  PUBLISHING: 'Publishing',
  PENDING_REVIEW: 'In review',
  PUBLISHED: 'Published',
  REJECTED: 'Declined',
  FAILED: 'Failed',
};

const STATUS_VARIANTS: Record<
  NoteStatus,
  'outline' | 'secondary' | 'info' | 'warning' | 'success' | 'destructive'
> = {
  DRAFT: 'outline',
  QUEUED: 'secondary',
  PUBLISHING: 'info',
  PENDING_REVIEW: 'warning',
  PUBLISHED: 'success',
  REJECTED: 'destructive',
  FAILED: 'destructive',
};

export function StatusBadge({ status, className }: { status: NoteStatus; className?: string }) {
  const isLive = status === 'PUBLISHING';
  return (
    <Badge variant={STATUS_VARIANTS[status]} className={cn('gap-1.5', className)}>
      <span
        aria-hidden="true"
        className={cn(
          'size-1.5 rounded-full',
          status === 'PUBLISHED' && 'bg-brand',
          status === 'QUEUED' && 'bg-secondary-foreground/60',
          status === 'PUBLISHING' && 'animate-soft-pulse bg-signal',
          status === 'PENDING_REVIEW' && 'bg-signal',
          (status === 'REJECTED' || status === 'FAILED') && 'bg-destructive',
          status === 'DRAFT' && 'bg-muted-foreground',
        )}
      />
      {STATUS_LABELS[status]}
      {isLive && <span className="sr-only">in progress</span>}
    </Badge>
  );
}

export function CategoryBadge({
  category,
  className,
}: {
  category: NoteCategory;
  className?: string;
}) {
  return (
    <Badge variant="outline" className={cn('border-border/80 text-muted-foreground', className)}>
      {category === 'DAILY' ? 'Daily' : 'Long-term'}
    </Badge>
  );
}

export const noteStatusLabel = (status: NoteStatus): string => STATUS_LABELS[status];

export const noteCategoryLabel = (category: NoteCategory): string =>
  category === 'DAILY' ? 'Daily note' : 'Long-term';
