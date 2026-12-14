import type { ReactNode } from 'react';
import { CirclePause } from 'lucide-react';
import { cn } from '@/lib/utils';

/**
 * A quiet inline note that stands in for a write control while the account
 * can only read, for example in place of the comment box.
 */
export function ReadOnlyNote({
  title,
  children,
  className,
}: {
  title: string;
  children?: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        'flex gap-3 rounded-2xl border border-signal/30 bg-signal-soft/40 px-4 py-3.5',
        className,
      )}
    >
      <CirclePause className="mt-0.5 size-4 shrink-0 text-signal" aria-hidden="true" />
      <div className="min-w-0 text-sm leading-relaxed">
        <p className="font-medium text-foreground">{title}</p>
        {children && <div className="mt-0.5 text-muted-foreground">{children}</div>}
      </div>
    </div>
  );
}
