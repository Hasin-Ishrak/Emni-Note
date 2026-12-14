'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { SendDesk, type SendDeskItem } from './send-desk';

/**
 * Temporary preview for the coordinator: mount <SendDeskDemo /> on any page to
 * watch a fake batch drip through the desk. Not wired to the API.
 */

const TITLES = [
  'Morning light on the river',
  'Letters I never sent',
  'A short walk to the market',
  'Notes on slow reading',
  'The kettle and the rain',
  'What the garden taught me',
  'Holiday, in three photographs',
  'Small rooms, quiet hours',
  'On keeping a notebook',
  'Before the first frost',
];

/** Which demo items end in review, and which fail (with what). */
const REVIEW_AT = new Set([2, 5]);
const FAIL_AT = new Map<number, SendDeskItem['error']>([
  [6, { code: 'ATTACHMENT_TOO_LARGE', fileName: 'holiday.png' }],
  [8, { code: 'STORAGE_UNAVAILABLE', fileName: 'notebook.jpg' }],
]);

function freshItems(count: number): SendDeskItem[] {
  return TITLES.slice(0, count).map((title, index) => ({
    id: `demo${index}`,
    title,
    state: 'waiting',
  }));
}

export interface SendDeskDemoProps {
  /** How many fake notes to send. Defaults to 10. */
  count?: number;
  /** Milliseconds between progress ticks. Defaults to 140. */
  tick?: number;
}

export function SendDeskDemo({ count = 10, tick = 140 }: SendDeskDemoProps) {
  const [items, setItems] = useState<SendDeskItem[]>(() => freshItems(count));
  const [open, setOpen] = useState(false);
  const [visible, setVisible] = useState(true);
  const retried = useRef(new Set<string>());

  // One note at a time: the first waiting note starts sending, ticks up, then lands.
  useEffect(() => {
    if (!visible) return;
    const timer = window.setInterval(() => {
      setItems((current) => {
        const sendingIndex = current.findIndex((item) => item.state === 'sending');
        if (sendingIndex < 0) {
          const next = current.findIndex((item) => item.state === 'waiting');
          if (next < 0) return current;
          return current.map((item, index) =>
            index === next ? { ...item, state: 'sending', progress: 0, error: null } : item,
          );
        }
        const item = current[sendingIndex];
        const progress = Math.min(100, (item?.progress ?? 0) + 9 + Math.round(Math.random() * 10));
        if (progress < 100) {
          return current.map((entry, index) =>
            index === sendingIndex ? { ...entry, progress } : entry,
          );
        }
        const failure =
          item && !retried.current.has(item.id) ? FAIL_AT.get(sendingIndex) : undefined;
        const state: SendDeskItem['state'] = failure
          ? 'failed'
          : REVIEW_AT.has(sendingIndex)
            ? 'review'
            : 'sent';
        return current.map((entry, index) =>
          index === sendingIndex
            ? { ...entry, state, progress: undefined, error: failure ?? null }
            : entry,
        );
      });
    }, tick);
    return () => window.clearInterval(timer);
  }, [tick, visible]);

  const onRetry = useCallback((id: string) => {
    retried.current.add(id);
    setItems((current) =>
      current.map((item) => (item.id === id ? { ...item, state: 'waiting', error: null } : item)),
    );
  }, []);

  const restart = () => {
    retried.current.clear();
    setItems(freshItems(count));
    setVisible(true);
  };

  return (
    <>
      <div className="fixed bottom-4 left-4 z-50 flex items-center gap-2 rounded-full border bg-card/95 px-3 py-1.5 text-xs text-muted-foreground shadow-soft">
        <span>Send desk preview</span>
        <button
          type="button"
          onClick={restart}
          className="rounded-full px-2 py-1 font-medium text-brand transition-colors hover:bg-brand-soft"
        >
          Start again
        </button>
      </div>
      {visible && (
        <SendDesk
          items={items}
          open={open}
          onOpenChange={setOpen}
          onRetry={onRetry}
          onDismiss={() => {
            setOpen(false);
            setVisible(false);
          }}
        />
      )}
    </>
  );
}
