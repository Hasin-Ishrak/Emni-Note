import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

interface PageHeaderProps {
  title: string;
  description?: string;
  label?: string;
  actions?: ReactNode;
  className?: string;
}

export function PageHeader({ title, description, label, actions, className }: PageHeaderProps) {
  return (
    <header className={cn('flex flex-col gap-5 pb-6 sm:flex-row sm:items-end sm:justify-between', className)}>
      <div className="min-w-0">
        {label && (
          <p className="mb-2 flex items-center gap-2 text-xs font-medium text-muted-foreground">
            <span aria-hidden="true" className="h-px w-6 bg-brand" />
            {label}
          </p>
        )}
        <h1 className="font-serif text-3xl font-medium tracking-tight text-balance sm:text-4xl">
          {title}
        </h1>
        {description && (
          <p className="mt-2 max-w-xl text-sm leading-relaxed text-muted-foreground">{description}</p>
        )}
      </div>
      {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}
