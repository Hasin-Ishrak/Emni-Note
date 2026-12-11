'use client';

/**
 * GSAP helpers. Framer Motion stays for simple presence animations; GSAP is
 * for timelines (entrance staggers, count ups, the post all panel).
 *
 * Every helper respects prefers-reduced-motion: with reduced motion the
 * elements jump straight to their final state.
 *
 * Usage inside a component:
 *
 *   const scope = useRef<HTMLDivElement>(null);
 *   useMotion(({ reduced }) => {
 *     fadeUpStagger('[data-motion="card"]', { reduced });
 *   }, { scope, dependencies: [items.length] });
 */
import { useGSAP } from '@gsap/react';
import { gsap } from 'gsap';
import type { RefObject } from 'react';

gsap.registerPlugin(useGSAP);

export { gsap, useGSAP };

export const MOTION_QUERY = '(prefers-reduced-motion: no-preference)';
export const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)';

/** House easing and timings, so every entrance feels related. */
export const motionTokens = {
  ease: 'power3.out',
  easeSoft: 'power2.out',
  duration: 0.6,
  durationShort: 0.35,
  stagger: 0.06,
  distance: 14,
} as const;

export interface MotionContext {
  /** True when the reader asked for reduced motion. Jump to the end state. */
  reduced: boolean;
}

type MotionTargets = gsap.TweenTarget;

export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return true;
  return window.matchMedia(REDUCED_MOTION_QUERY).matches;
}

/**
 * Runs `setup` inside a gsap.matchMedia so it is re-run (and reverted) when the
 * reduced motion preference changes. Returns the MatchMedia; call revert() to clean up.
 */
export function createMotionMatch(
  setup: (context: MotionContext) => void | (() => void),
  scope?: Element | null,
): gsap.MatchMedia {
  const mm = gsap.matchMedia();
  mm.add(
    { motion: MOTION_QUERY, reduced: REDUCED_MOTION_QUERY },
    (context) => {
      const reduced = Boolean(context.conditions?.reduced);
      return setup({ reduced });
    },
    scope ?? undefined,
  );
  return mm;
}

export interface UseMotionConfig {
  /** Selector strings inside `setup` are scoped to this element. */
  scope?: RefObject<Element | null>;
  /** Re-run the setup when these change (like useEffect deps). */
  dependencies?: unknown[];
  /** Revert earlier animations before re-running. Defaults to true. */
  revertOnUpdate?: boolean;
}

/**
 * useGSAP plus a reduced motion aware gsap.matchMedia. Everything created in
 * `setup` is cleaned up on unmount or when dependencies change.
 */
export function useMotion(
  setup: (context: MotionContext) => void | (() => void),
  config: UseMotionConfig = {},
) {
  const { scope, dependencies = [], revertOnUpdate = true } = config;
  return useGSAP(
    () => {
      const mm = createMotionMatch(setup, scope?.current ?? null);
      return () => mm.revert();
    },
    { scope, dependencies, revertOnUpdate },
  );
}

export interface FadeUpOptions {
  reduced?: boolean;
  /** Distance in px to travel up from. */
  y?: number;
  duration?: number;
  stagger?: number;
  delay?: number;
  timeline?: gsap.core.Timeline;
  /** Timeline position parameter when `timeline` is given. */
  position?: gsap.Position;
}

/** Fades and lifts the targets into place one after another. */
export function fadeUpStagger(targets: MotionTargets, options: FadeUpOptions = {}) {
  const {
    reduced = false,
    y = motionTokens.distance,
    duration = motionTokens.duration,
    stagger = motionTokens.stagger,
    delay = 0,
    timeline = gsap.timeline(),
    position,
  } = options;

  if (reduced) {
    gsap.set(targets, { autoAlpha: 1, y: 0, clearProps: 'transform' });
    return timeline;
  }

  timeline.fromTo(
    targets,
    { autoAlpha: 0, y },
    {
      autoAlpha: 1,
      y: 0,
      duration,
      stagger,
      delay,
      ease: motionTokens.ease,
      clearProps: 'transform',
    },
    position,
  );
  return timeline;
}

export interface CountUpOptions {
  reduced?: boolean;
  from?: number;
  duration?: number;
  delay?: number;
  /** Turns the running number into text. Defaults to Intl grouping. */
  format?: (value: number) => string;
  /** Called with the running value on every frame. */
  onUpdate?: (value: number) => void;
}

const defaultNumberFormat = new Intl.NumberFormat();

/** Counts the element's text from `from` to `to`. */
export function countUp(element: Element | null, to: number, options: CountUpOptions = {}) {
  const {
    reduced = false,
    from = 0,
    duration = 1.1,
    delay = 0,
    format = (value: number) => defaultNumberFormat.format(Math.round(value)),
    onUpdate,
  } = options;
  if (!element) return null;

  // Write into the existing text node so React keeps owning it.
  const write = (text: string) => {
    const node = element.firstChild;
    if (node && node.nodeType === Node.TEXT_NODE && element.childNodes.length === 1) {
      node.nodeValue = text;
    } else {
      element.textContent = text;
    }
  };

  if (reduced || from === to) {
    write(format(to));
    onUpdate?.(to);
    return null;
  }

  const state = { value: from };
  write(format(from));
  return gsap.to(state, {
    value: to,
    duration,
    delay,
    ease: 'power2.out',
    onUpdate: () => {
      write(format(state.value));
      onUpdate?.(state.value);
    },
  });
}

export interface PulseOptions {
  reduced?: boolean;
  scale?: number;
  duration?: number;
  /** -1 repeats forever. */
  repeat?: number;
}

/** A soft breathing pulse, for "in progress" chips and badges. */
export function pulse(targets: MotionTargets, options: PulseOptions = {}) {
  const { reduced = false, scale = 1.06, duration = 0.9, repeat = -1 } = options;
  const empty =
    targets == null ||
    (typeof NodeList !== 'undefined' && targets instanceof NodeList && targets.length === 0) ||
    (Array.isArray(targets) && targets.length === 0);
  if (reduced || empty) return null;
  return gsap.to(targets, {
    scale,
    opacity: 0.72,
    duration,
    ease: 'sine.inOut',
    yoyo: true,
    repeat,
    transformOrigin: '50% 50%',
  });
}
