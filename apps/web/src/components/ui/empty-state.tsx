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
        'flex flex-col items-start justify-center rounded-xl border border-dashed border-border bg-card/50 transition-all duration-200',
        compact ? 'gap-2 p-5' : 'gap-3 px-6 py-14 shadow-[0_1px_2px_hsl(var(--foreground)/0.03)] sm:px-10',
        className,
      )}
    >
      {Icon && (
        <span className="mb-1 inline-flex size-10 items-center justify-center rounded-lg border border-border bg-background text-brand shadow-sm">
          <Icon className="size-4" aria-hidden="true" />
        </span>
      )}
      <h3 className={cn('font-serif font-medium tracking-tight', compact ? 'text-lg' : 'text-2xl')}>
        {title}
      </h3>
      <p className="max-w-md text-sm leading-relaxed text-muted-foreground">{description}</p>
      {action && <div className="mt-3">{action}</div>}
    </div>
  );
}
