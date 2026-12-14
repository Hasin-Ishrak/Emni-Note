'use client';

import { useId, useMemo, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { BarChart3, Table2 } from 'lucide-react';
import { drawPath, easings } from '@/lib/motion';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { areaPath, linePath, linearScale, niceTicks, pickTickIndices } from './scale';
import { useChartCursor, useElementWidth } from './use-chart-frame';

export interface ChartSeries {
  id: string;
  label: string;
  /** Any CSS colour, usually `hsl(var(--chart-live))`. Marks only: text keeps text colours. */
  color: string;
  values: readonly number[];
  /** Draw the soft wash under the line. Defaults to true. */
  fill?: boolean;
}

interface AreaChartProps {
  /** One label per point, oldest first (for example YYYY-MM-DD dates). */
  labels: readonly string[];
  series: readonly ChartSeries[];
  /** Short x label, for the axis ("12 Dec"). */
  formatLabel?: (label: string) => string;
  /** Long x label, for the tooltip and table ("Sat 12 Dec"). */
  formatLabelLong?: (label: string) => string;
  /** Plot height in px, without the axis band. */
  height?: number;
  /** Axis titles. */
  yLabel: string;
  xLabel: string;
  /** Accessible name of the chart. */
  title: string;
  /** A one line summary read before the data, for example totals. */
  summary?: string;
  /** Singular and plural noun for tooltip values. */
  noun?: readonly [string, string];
  className?: string;
}

const MARGIN = { top: 12, right: 14, bottom: 26, left: 34 };

const numberFormat = new Intl.NumberFormat('en-GB');

/**
 * A small accessible area chart: hairline grid, 2px lines with a soft wash,
 * a crosshair tooltip on hover, arrow key stepping on focus, a legend for two
 * or more series, and a table view twin.
 */
export function AreaChart({
  labels,
  series,
  formatLabel = (label) => label,
  formatLabelLong,
  height = 200,
  yLabel,
  xLabel,
  title,
  summary,
  noun = ['note', 'notes'],
  className,
}: AreaChartProps) {
  const { ref, width } = useElementWidth<HTMLDivElement>();
  const reduced = useReducedMotion();
  const [view, setView] = useState<'chart' | 'table'>('chart');
  const titleId = useId();
  const summaryId = useId();
  const longLabel = formatLabelLong ?? formatLabel;

  const count = labels.length;
  const max = Math.max(0, ...series.flatMap((entry) => entry.values));
  const ticks = useMemo(() => niceTicks(max, 4), [max]);
  const top = ticks[ticks.length - 1] ?? 1;

  const innerWidth = Math.max(0, width - MARGIN.left - MARGIN.right);
  const plotBottom = MARGIN.top + height;
  const x = useMemo(
    () =>
      linearScale(
        [0, Math.max(1, count - 1)],
        [MARGIN.left, MARGIN.left + innerWidth],
      ),
    [count, innerWidth],
  );
  const y = useMemo(() => linearScale([0, top], [plotBottom, MARGIN.top]), [top, plotBottom]);
  const xs = useMemo(() => labels.map((_, index) => x(index)), [labels, x]);

  const cursor = useChartCursor(xs);
  const active = cursor.active;
  const maxLabels = Math.max(2, Math.floor(innerWidth / 64));
  const tickIndices = pickTickIndices(count, maxLabels);

  const paths = series.map((entry) => {
    const points = entry.values.map((value, index) => ({ x: x(index), y: y(value) }));
    return { entry, points, line: linePath(points), area: areaPath(points, plotBottom) };
  });

  const nounFor = (value: number) => (value === 1 ? noun[0] : noun[1]);
  const readout =
    active === null
      ? ''
      : `${longLabel(labels[active] ?? '')}: ${series
          .map(
            (entry) =>
              `${entry.label} ${numberFormat.format(entry.values[active] ?? 0)}`,
          )
          .join(', ')}`;

  const tooltipLeft = active === null ? 0 : (xs[active] ?? 0);
  const flip = tooltipLeft > width * 0.6;

  return (
    <figure className={cn('min-w-0', className)} aria-labelledby={titleId}>
      <figcaption className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <span id={titleId} className="sr-only">
          {title}
        </span>
        {series.length > 1 ? (
          <ul className="flex flex-wrap items-center gap-x-4 gap-y-1" aria-label="Legend">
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
        ) : (
          <span />
        )}
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              variant="ghost"
              size="icon-sm"
              onClick={() => setView((current) => (current === 'chart' ? 'table' : 'chart'))}
              aria-label={view === 'chart' ? 'Show the numbers as a table' : 'Show the chart'}
              aria-pressed={view === 'table'}
              className="-mr-2 text-muted-foreground"
            >
              {view === 'chart' ? <Table2 aria-hidden="true" /> : <BarChart3 aria-hidden="true" />}
            </Button>
          </TooltipTrigger>
          <TooltipContent>{view === 'chart' ? 'Show as a table' : 'Show the chart'}</TooltipContent>
        </Tooltip>
      </figcaption>

      {summary && (
        <p id={summaryId} className="sr-only">
          {summary}
        </p>
      )}

      {view === 'table' ? (
        <div className="mt-3 max-h-[17rem] overflow-auto rounded-xl border border-border/70 scroll-slim">
          <table className="w-full text-left text-xs">
            <caption className="sr-only">{title}</caption>
            <thead className="sticky top-0 bg-card">
              <tr className="border-b border-border/70 text-muted-foreground">
                <th scope="col" className="px-3 py-2 font-medium">
                  {xLabel}
                </th>
                {series.map((entry) => (
                  <th key={entry.id} scope="col" className="px-3 py-2 text-right font-medium">
                    {entry.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {labels.map((label, index) => (
                <tr key={label} className="border-b border-border/40 last:border-0">
                  <th scope="row" className="px-3 py-1.5 font-normal text-muted-foreground">
                    {longLabel(label)}
                  </th>
                  {series.map((entry) => (
                    <td key={entry.id} className="tabular px-3 py-1.5 text-right">
                      {numberFormat.format(entry.values[index] ?? 0)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="mt-3">
          <p className="mb-1 text-2xs text-muted-foreground" aria-hidden="true">
            {yLabel}
          </p>
          <div
            ref={ref}
            role="group"
            tabIndex={0}
            aria-roledescription="chart"
            aria-label={`${title}. Use the arrow keys to read each day.`}
            aria-describedby={summary ? summaryId : undefined}
            onKeyDown={cursor.onKeyDown}
            onFocus={cursor.onFocus}
            onBlur={cursor.onBlur}
            className="relative rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-4 focus-visible:ring-offset-card"
            style={{ height: height + MARGIN.top + MARGIN.bottom }}
          >
            {width > 0 && (
              <svg
                width={width}
                height={height + MARGIN.top + MARGIN.bottom}
                viewBox={`0 0 ${width} ${height + MARGIN.top + MARGIN.bottom}`}
                aria-hidden="true"
                className="block overflow-visible"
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
                  const index = active ?? points.length - 1;
                  const point = points[index];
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
                      className="transition-[cx,cy] duration-150 ease-out"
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

            {active !== null && width > 0 && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute top-0 z-10 min-w-[9rem] rounded-xl border border-border bg-popover px-3 py-2 text-xs text-popover-foreground shadow-lift animate-in fade-in-0 zoom-in-95 duration-150"
                style={{
                  left: tooltipLeft,
                  transform: `translateX(${flip ? 'calc(-100% - 12px)' : '12px'})`,
                }}
              >
                <p className="text-2xs text-muted-foreground">{longLabel(labels[active] ?? '')}</p>
                <ul className="mt-1 space-y-1">
                  {series.map((entry) => {
                    const value = entry.values[active] ?? 0;
                    return (
                      <li key={entry.id} className="flex items-center gap-2">
                        <span
                          aria-hidden="true"
                          className="h-0.5 w-3 shrink-0 rounded-full"
                          style={{ backgroundColor: entry.color }}
                        />
                        <span className="tabular font-semibold text-foreground">
                          {numberFormat.format(value)}
                        </span>
                        <span className="text-muted-foreground">
                          {entry.label.toLowerCase()}
                          {series.length === 1 ? ` ${nounFor(value)}` : ''}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}
          </div>
          <p className="mt-1 text-right text-2xs text-muted-foreground" aria-hidden="true">
            {xLabel}
          </p>
          <p className="sr-only" aria-live="polite">
            {readout}
          </p>
        </div>
      )}
    </figure>
  );
}
