'use client';

import { useId, useMemo } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { drawPath, easings } from '@/lib/motion';
import { cn } from '@/lib/utils';
import { areaPath, linePath, linearScale, total } from './scale';
import { useChartCursor, useElementWidth } from './use-chart-frame';

interface SparklineProps {
  values: readonly number[];
  /** One label per value, oldest first. */
  labels: readonly string[];
  formatLabel?: (label: string) => string;
  /** Any CSS colour for the line. */
  color?: string;
  height?: number;
  /** Accessible name, for example "Reviews over the last 14 days". */
  title: string;
  /** Singular and plural noun for the readout. */
  noun: readonly [string, string];
  className?: string;
}

const PAD = 4;
const numberFormat = new Intl.NumberFormat('en-GB');

/**
 * A word sized trend line. Hover or focus it (arrow keys step through the
 * days) to read a value; the readout sits under the line, so nothing is
 * hidden behind a tooltip.
 */
export function Sparkline({
  values,
  labels,
  formatLabel = (label) => label,
  color = 'hsl(var(--chart-live))',
  height = 44,
  title,
  noun,
  className,
}: SparklineProps) {
  const { ref, width } = useElementWidth<HTMLDivElement>();
  const reduced = useReducedMotion();
  const readoutId = useId();

  const max = Math.max(1, ...values);
  const x = useMemo(
    () => linearScale([0, Math.max(1, values.length - 1)], [PAD, Math.max(PAD, width - PAD)]),
    [values.length, width],
  );
  const y = useMemo(() => linearScale([0, max], [height - PAD, PAD]), [max, height]);
  const xs = useMemo(() => values.map((_, index) => x(index)), [values, x]);
  const points = values.map((value, index) => ({ x: x(index), y: y(value) }));
  const cursor = useChartCursor(xs);

  const sum = total(values);
  const last = values.length - 1;
  const focusIndex = cursor.active ?? last;
  const focusValue = values[focusIndex] ?? 0;
  const nounFor = (value: number) => (value === 1 ? noun[0] : noun[1]);
  const readout =
    cursor.active === null
      ? `${numberFormat.format(sum)} ${nounFor(sum)} in ${values.length} days`
      : `${formatLabel(labels[cursor.active] ?? '')}: ${numberFormat.format(focusValue)} ${nounFor(focusValue)}`;

  return (
    <div className={cn('min-w-0', className)}>
      <div
        ref={ref}
        role="group"
        tabIndex={0}
        aria-roledescription="chart"
        aria-label={`${title}. ${numberFormat.format(sum)} ${nounFor(sum)} in total. Use the arrow keys to read each day.`}
        aria-describedby={readoutId}
        onKeyDown={cursor.onKeyDown}
        onFocus={cursor.onFocus}
        onBlur={cursor.onBlur}
        className="relative rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card"
        style={{ height }}
      >
        {width > 0 && values.length > 0 && (
          <svg
            width={width}
            height={height}
            viewBox={`0 0 ${width} ${height}`}
            aria-hidden="true"
            className="block overflow-visible"
          >
            <line
              x1={PAD}
              x2={width - PAD}
              y1={height - PAD}
              y2={height - PAD}
              stroke="hsl(var(--border))"
              strokeWidth={1}
              shapeRendering="crispEdges"
            />
            <motion.path
              d={areaPath(points, height - PAD)}
              fill={color}
              initial={reduced ? false : { opacity: 0 }}
              animate={{ opacity: 0.1 }}
              transition={{ duration: 0.6, ease: easings.out, delay: 0.2 }}
            />
            <motion.path
              d={linePath(points)}
              fill="none"
              stroke={color}
              strokeWidth={2}
              strokeLinejoin="round"
              strokeLinecap="round"
              variants={drawPath}
              custom={1}
              initial={reduced ? false : 'hidden'}
              animate="show"
            />
            {cursor.active !== null && (
              <line
                x1={xs[cursor.active]}
                x2={xs[cursor.active]}
                y1={PAD}
                y2={height - PAD}
                stroke="hsl(var(--foreground) / 0.25)"
                strokeWidth={1}
                shapeRendering="crispEdges"
              />
            )}
            {points[focusIndex] && (
              <circle
                cx={points[focusIndex]!.x}
                cy={points[focusIndex]!.y}
                r={4}
                fill={color}
                stroke="hsl(var(--card))"
                strokeWidth={2}
              />
            )}
            <rect
              x={0}
              y={0}
              width={width}
              height={height}
              fill="transparent"
              onPointerMove={cursor.onPointerMove}
              onPointerLeave={cursor.onPointerLeave}
              style={{ touchAction: 'pan-y' }}
            />
          </svg>
        )}
      </div>
      <p id={readoutId} className="mt-1.5 truncate text-2xs text-muted-foreground" aria-live="polite">
        {readout}
      </p>
    </div>
  );
}
