import { cn } from '@/lib/utils';

interface ProgressProps {
  value: number;
  max?: number;
  label?: string;
  className?: string;
  indicatorClassName?: string;
  showValue?: boolean;
}

export function Progress({
  value,
  max = 100,
  label = 'Progress',
  className,
  indicatorClassName,
  showValue = false,
}: ProgressProps) {
  const safeMax = max > 0 ? max : 100;
  const clamped = Math.min(Math.max(value, 0), safeMax);
  const percent = Math.round((clamped / safeMax) * 100);

  return (
    <div className={cn('flex items-center gap-3', className)}>
      <div
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={safeMax}
        aria-valuenow={clamped}
        aria-valuetext={`${percent}%`}
        className="relative h-2 w-full overflow-hidden rounded-full bg-muted shadow-[inset_0_1px_2px_hsl(var(--foreground)/0.08)]"
      >
        <div
          className={cn(
            'h-full rounded-full bg-brand transition-[width] duration-500 ease-out motion-reduce:transition-none',
            indicatorClassName,
          )}
          style={{ width: `${percent}%` }}
        />
      </div>
      {showValue && (
        <span className="w-10 shrink-0 text-right text-xs tabular-nums text-muted-foreground">
          {percent}%
        </span>
      )}
    </div>
  );
}
