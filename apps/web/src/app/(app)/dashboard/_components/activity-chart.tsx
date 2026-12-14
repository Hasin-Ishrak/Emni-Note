'use client';

import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { drawPath, easings } from '@/lib/motion';
import { cn } from '@/lib/utils';
import {
  areaPath,
  linePath,
  linearScale,
  niceTicks,
  pickTickIndices,
} from '@/components/charts/scale';
import { useChartCursor } from '@/components/charts/use-chart-frame';

export interface ActivitySeries {
  id: string;
  label: string;
  /** Any CSS colour. Marks only: text keeps text colours. */
  color: string;
  values: readonly number[];
  /** Draw the soft wash under the line. Defaults to true. */
  fill?: boolean;
}

interface ActivityChartProps {
  /** One label per point, oldest first (YYYY-MM-DD). */
  labels: readonly string[];
  series: readonly ActivitySeries[];
  formatLabel: (label: string) => string;
  formatLabelLong: (label: string) => string;
  /** Accessible name of the chart. */
  title: string;
  /** A one line summary read before the data. */
  summary: string;
  className?: string;
}

const MARGIN = { top: 12, right: 12, bottom: 26, left: 32 };
const numberFormat = new Intl.NumberFormat('en-GB');

/** Width and height of an element, kept fresh with a ResizeObserver. */
function useElementSize<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });

  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const measure = () => {
      const box = element.getBoundingClientRect();
      setSize((current) => {
        const next = { width: Math.floor(box.width), height: Math.floor(box.height) };
        return current.width === next.width && current.height === next.height ? current : next;
      });
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => measure());
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  return { ref, ...size };
}

/**
 * The dashboard's activity chart: a legend, hairline grid, lines with a soft
 * wash and a crosshair tooltip. It grows to fill its card, so the card can
 * match the height of its neighbours. Arrow keys read each day.
 */
export function ActivityChart({
  labels,
  series,
  formatLabel,
  formatLabelLong,
  title,
  summary,
  className,
}: ActivityChartProps) {
  const { ref, width, height: boxHeight } = useElementSize<HTMLDivElement>();
  const reduced = useReducedMotion();
  const summaryId = useId();

  const count = labels.length;
  const max = Math.max(0, ...series.flatMap((entry) => entry.values));
  const ticks = useMemo(() => niceTicks(max, 4), [max]);
  const top = ticks[ticks.length - 1] ?? 1;

  const innerWidth = Math.max(0, width - MARGIN.left - MARGIN.right);
  const plotBottom = Math.max(MARGIN.top, boxHeight - MARGIN.bottom);
  const x = useMemo(
    () => linearScale([0, Math.max(1, count - 1)], [MARGIN.left, MARGIN.left + innerWidth]),
    [count, innerWidth],
  );
  const y = useMemo(() => linearScale([0, top], [plotBottom, MARGIN.top]), [top, plotBottom]);
  const xs = useMemo(() => labels.map((_, index) => x(index)), [labels, x]);

  const cursor = useChartCursor(xs);
  const active = cursor.active;
  const tickIndices = pickTickIndices(count, Math.max(2, Math.floor(innerWidth / 64)));

  const paths = series.map((entry) => {
    const points = entry.values.map((value, index) => ({ x: x(index), y: y(value) }));
    return { entry, points, line: linePath(points), area: areaPath(points, plotBottom) };
  });

  const readout =
    active === null
      ? ''
      : `${formatLabelLong(labels[active] ?? '')}: ${series
          .map((entry) => `${entry.label} ${numberFormat.format(entry.values[active] ?? 0)}`)
          .join(', ')}`;
  const tooltipLeft = active === null ? 0 : (xs[active] ?? 0);
  const flip = tooltipLeft > width * 0.6;
  const ready = width > 0 && boxHeight > 0;

  return (
    <figure className={cn('flex min-h-0 min-w-0 flex-1 flex-col', className)}>
      <figcaption>
        <span className="sr-only">{title}</span>
        <ul className="flex flex-wrap items-center gap-x-5 gap-y-1" aria-label="Legend">
          {series.map((entry) => (
            <li key={entry.id} className="flex items-center gap-2 text-xs text-muted-foreground">
              <span
                aria-hidden="true"
                className="h-0.5 w-4 rounded-full"
                style={{ backgroundColor: entry.color }}
              />
              {entry.label}
            </li>
          ))}
        </ul>
      </figcaption>
      <p id={summaryId} className="sr-only">
        {summary}
      </p>

      <div
        ref={ref}
        role="group"
        tabIndex={0}
        aria-roledescription="chart"
        aria-label={`${title}. Use the arrow keys to read each day.`}
        aria-describedby={summaryId}
        onKeyDown={cursor.onKeyDown}
        onFocus={cursor.onFocus}
        onBlur={cursor.onBlur}
        className="relative mt-4 min-h-[13.5rem] flex-1 rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-4 focus-visible:ring-offset-card"
      >
        {ready && (
          <svg
            width={width}
            height={boxHeight}
            viewBox={`0 0 ${width} ${boxHeight}`}
            aria-hidden="true"
            className="absolute inset-0 block overflow-visible"
          >
            {ticks.map((tick) => (
              <g key={tick}>
                <line
                  x1={MARGIN.left}
                  x2={MARGIN.left + innerWidth}
                  y1={y(tick)}
                  y2={y(tick)}
                  stroke="hsl(var(--border))"
                  strokeWidth={1}
                  shapeRendering="crispEdges"
                />
                <text
                  x={MARGIN.left - 8}
                  y={y(tick)}
                  dy="0.32em"
                  textAnchor="end"
                  className="fill-muted-foreground text-[0.6875rem] tabular-nums"
                >
                  {numberFormat.format(tick)}
                </text>
              </g>
            ))}

            {tickIndices.map((index) => (
              <text
                key={labels[index]}
                x={xs[index]}
                y={plotBottom + 18}
                textAnchor={index === 0 ? 'start' : index === count - 1 ? 'end' : 'middle'}
                className="fill-muted-foreground text-[0.6875rem] tabular-nums"
              >
                {formatLabel(labels[index] ?? '')}
              </text>
            ))}

            {paths.map(({ entry, area }) =>
              entry.fill === false ? null : (
                <motion.path
                  key={`${entry.id}-area`}
                  d={area}
                  fill={entry.color}
                  initial={reduced ? false : { opacity: 0 }}
                  animate={{ opacity: 0.1 }}
                  transition={{ duration: 0.6, ease: easings.out, delay: 0.2 }}
                />
              ),
            )}

            {paths.map(({ entry, line }) => (
              <motion.path
                key={`${entry.id}-line`}
                d={line}
                fill="none"
                stroke={entry.color}
                strokeWidth={2}
                strokeLinejoin="round"
                strokeLinecap="round"
                variants={drawPath}
                custom={1}
                initial={reduced ? false : 'hidden'}
                animate="show"
              />
            ))}

            {active !== null && (
              <line
                x1={xs[active]}
                x2={xs[active]}
                y1={MARGIN.top}
                y2={plotBottom}
                stroke="hsl(var(--foreground) / 0.3)"
                strokeWidth={1}
                shapeRendering="crispEdges"
              />
            )}

            {paths.map(({ entry, points }) => {
              const point = points[active ?? points.length - 1];
              if (!point) return null;
              return (
                <circle
                  key={`${entry.id}-dot`}
                  cx={point.x}
                  cy={point.y}
                  r={4}
                  fill={entry.color}
                  stroke="hsl(var(--card))"
                  strokeWidth={2}
                  className="transition-[cx,cy] duration-150 ease-out motion-reduce:transition-none"
                />
              );
            })}

            <rect
              x={MARGIN.left - 8}
              y={0}
              width={innerWidth + 16}
              height={plotBottom}
              fill="transparent"
              onPointerMove={cursor.onPointerMove}
              onPointerLeave={cursor.onPointerLeave}
              style={{ touchAction: 'pan-y' }}
            />
          </svg>
        )}

        {active !== null && ready && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute top-0 z-10 min-w-[9rem] rounded-xl border border-border bg-popover px-3 py-2 text-xs text-popover-foreground shadow-lift animate-in fade-in-0 zoom-in-95 duration-150"
            style={{
              left: tooltipLeft,
              transform: `translateX(${flip ? 'calc(-100% - 12px)' : '12px'})`,
            }}
          >
            <p className="text-2xs text-muted-foreground">{formatLabelLong(labels[active] ?? '')}</p>
            <ul className="mt-1 space-y-1">
              {series.map((entry) => (
                <li key={entry.id} className="flex items-center gap-2">
                  <span
                    aria-hidden="true"
                    className="h-0.5 w-3 shrink-0 rounded-full"
                    style={{ backgroundColor: entry.color }}
                  />
                  <span className="tabular font-semibold text-foreground">
                    {numberFormat.format(entry.values[active] ?? 0)}
                  </span>
                  <span className="text-muted-foreground">{entry.label.toLowerCase()}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
      <p className="sr-only" aria-live="polite">
        {readout}
      </p>
    </figure>
  );
}
