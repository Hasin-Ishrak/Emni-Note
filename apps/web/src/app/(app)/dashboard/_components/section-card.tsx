'use client';

import { useId, type ReactNode } from 'react';
import { motion } from 'framer-motion';
import { fadeRise } from '@/lib/motion';
import { cn } from '@/lib/utils';

interface SectionCardProps {
  title: string;
  description?: ReactNode;
  /** A link or button at the top right. */
  action?: ReactNode;
  children: ReactNode;
  className?: string;
  bodyClassName?: string;
}

/**
 * The dashboard's card: a quiet panel with a serif title, an optional line of
 * context and one optional action. Fades up as part of the page stagger.
 */
export function SectionCard({
  title,
  description,
  action,
  children,
  className,
  bodyClassName,
}: SectionCardProps) {
  const titleId = useId();
  return (
    <motion.section
      variants={fadeRise}
      aria-labelledby={titleId}
      className={cn('panel flex min-w-0 flex-col p-5 sm:p-6', className)}
    >
      <header className="flex min-w-0 items-start justify-between gap-4">
        <div className="min-w-0">
          <h2 id={titleId} className="font-serif text-xl font-medium tracking-tight">
            {title}
          </h2>
          {description && (
            <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{description}</p>
          )}
        </div>
        {action && <div className="flex shrink-0 items-center gap-2">{action}</div>}
      </header>
      <div className={cn('mt-5 min-w-0 flex-1', bodyClassName)}>{children}</div>
    </motion.section>
  );
}
