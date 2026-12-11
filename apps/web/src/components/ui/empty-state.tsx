import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

interface EmptyStateProps {
  icon?: LucideIcon;
  title: string;
  description: string;
  action?: ReactNode;
  className?: string;
  compact?: boolean;
}

export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
  className,
  compact = false,
}: EmptyStateProps) {
  return (
    <div
      className={cn(
        'relative flex min-w-0 flex-col overflow-hidden rounded-2xl border border-dashed border-border bg-card/50',
        compact
          ? 'items-start gap-2 p-5'
          : 'items-center gap-3 px-6 py-14 text-center sm:px-10 sm:py-16',
        className,
      )}
    >
      {!compact && (
        <div
          className="pointer-events-none absolute inset-0 hero-glow opacity-60"
          aria-hidden="true"
        />
      )}
      {Icon && (
        <span
          className={cn(
            'relative inline-flex items-center justify-center rounded-full bg-brand-soft text-brand ring-1 ring-brand/15',
            compact ? 'size-9' : 'mb-1 size-12',
          )}
        >
          <Icon className={compact ? 'size-4' : 'size-5'} aria-hidden="true" />
        </span>
      )}
      <h3
        className={cn(
          'relative max-w-full font-serif font-medium tracking-tight [overflow-wrap:anywhere]',
          compact ? 'text-lg' : 'text-2xl',
        )}
      >
        {title}
      </h3>
      <p className="relative max-w-md text-sm leading-relaxed text-muted-foreground [overflow-wrap:anywhere]">
        {description}
      </p>
      {action && <div className="relative mt-3 flex flex-wrap justify-center gap-2">{action}</div>}
    </div>
  );
}
