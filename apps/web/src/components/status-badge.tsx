import type { NoteCategory, NoteStatus } from '@emni/shared';
import { Badge } from '@/components/ui/badge';
import { categoryLabel, categoryLongLabel, statusLabel } from '@/lib/labels';
import { cn } from '@/lib/utils';

type BadgeTone = 'outline' | 'secondary' | 'info' | 'warning' | 'success' | 'destructive' | 'muted';

const STATUS_VARIANTS: Record<string, BadgeTone> = {
  DRAFT: 'outline',
  QUEUED: 'secondary',
  PUBLISHING: 'info',
  PENDING_REVIEW: 'warning',
  PUBLISHED: 'success',
  REJECTED: 'destructive',
  FAILED: 'destructive',
  HIDDEN: 'muted',
};

const DOT_CLASSES: Record<string, string> = {
  DRAFT: 'bg-muted-foreground',
  QUEUED: 'bg-secondary-foreground/60',
  PUBLISHING: 'animate-soft-pulse bg-signal',
  PENDING_REVIEW: 'bg-signal',
  PUBLISHED: 'bg-brand',
  REJECTED: 'bg-destructive',
  FAILED: 'bg-destructive',
  HIDDEN: 'bg-muted-foreground/70',
};

interface StatusBadgeProps {
  status: NoteStatus;
  /** When set, the note is hidden by a moderator and shows "Hidden". */
  hiddenAt?: string | null;
  className?: string;
}

export function StatusBadge({ status, hiddenAt, className }: StatusBadgeProps) {
  const key = hiddenAt ? 'HIDDEN' : status;
  const isLive = key === 'PUBLISHING';
  return (
    <Badge variant={STATUS_VARIANTS[key] ?? 'outline'} className={cn('gap-1.5', className)}>
      <span
        aria-hidden="true"
        className={cn('size-1.5 shrink-0 rounded-full', DOT_CLASSES[key] ?? 'bg-muted-foreground')}
      />
      <span className="truncate">{statusLabel(status, hiddenAt)}</span>
      {isLive && <span className="sr-only">, in progress</span>}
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
      {categoryLabel(category)}
    </Badge>
  );
}

/** "PENDING_REVIEW" → "In review". Prefer statusLabel from @/lib/labels in new code. */
export const noteStatusLabel = (status: NoteStatus): string => statusLabel(status);

/** "DAILY" → "Daily note", "LONG_TERM" → "Long read". */
export const noteCategoryLabel = (category: NoteCategory): string => categoryLongLabel(category);
