'use client';

import { AlertCircle, RotateCcw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { errorHint, errorMessage, isAbortError } from '@/lib/api';
import { cn } from '@/lib/utils';

interface QueryErrorProps {
  error: unknown;
  onRetry?: () => void;
  className?: string;
  compact?: boolean;
}

export function QueryError({ error, onRetry, className, compact = false }: QueryErrorProps) {
  if (isAbortError(error)) return null;

  const hint = errorHint(error);
  return (
    <div
      role="alert"
      className={cn(
        'min-w-0 rounded-2xl border border-destructive/30 bg-destructive/5',
        compact ? 'p-4' : 'p-6',
        className,
      )}
    >
      <div className="flex items-start gap-3">
        <AlertCircle className="mt-0.5 size-5 shrink-0 text-destructive" aria-hidden="true" />
        <div className="min-w-0 space-y-1.5">
          <p className="text-sm font-medium text-foreground [overflow-wrap:anywhere]">
            {errorMessage(error)}
          </p>
          {hint && (
            <p className="text-sm leading-relaxed text-muted-foreground [overflow-wrap:anywhere]">
              {hint}
            </p>
          )}
          {onRetry && (
            <Button variant="outline" size="sm" onClick={onRetry} className="mt-2">
              <RotateCcw className="size-4" aria-hidden="true" />
              Try again
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
