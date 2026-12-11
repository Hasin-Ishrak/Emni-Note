import { cn } from '@/lib/utils';

export interface ProgressRingProps {
  /** 0 to 100. Leave undefined for a soft, indeterminate spin. */
  value?: number;
  size?: number;
  stroke?: number;
  /** Accessible name, for example "Uploading holiday.png". */
  label: string;
  className?: string;
  /** Hide from assistive tech when a nearby element already announces progress. */
  decorative?: boolean;
}

/** A small circular progress mark. Calm, no numbers unless you add them. */
export function ProgressRing({
  value,
  size = 36,
  stroke = 3,
  label,
  className,
  decorative = false,
}: ProgressRingProps) {
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const indeterminate = value === undefined || Number.isNaN(value);
  const clamped = indeterminate ? 25 : Math.min(Math.max(value, 0), 100);
  const offset = circumference * (1 - clamped / 100);

  const a11y = decorative
    ? { 'aria-hidden': true as const }
    : {
        role: 'progressbar' as const,
        'aria-label': label,
        'aria-valuemin': 0,
        'aria-valuemax': 100,
        ...(indeterminate ? {} : { 'aria-valuenow': Math.round(clamped) }),
      };

  return (
    <svg
      width={size}
      height={size}
      viewBox={`0 0 ${size} ${size}`}
      className={cn(
        'shrink-0 -rotate-90',
        indeterminate && 'animate-spin [animation-duration:1.4s] motion-reduce:animate-none',
        className,
      )}
      {...a11y}
    >
      <circle
        cx={size / 2}
        cy={size / 2}
        r={radius}
        fill="none"
        strokeWidth={stroke}
        className="stroke-foreground/15"
      />
      <circle
        cx={size / 2}
        cy={size / 2}
        r={radius}
        fill="none"
        strokeWidth={stroke}
        strokeLinecap="round"
        strokeDasharray={circumference}
        strokeDashoffset={offset}
        className="stroke-brand transition-[stroke-dashoffset] duration-300 ease-out motion-reduce:transition-none"
      />
    </svg>
  );
}
