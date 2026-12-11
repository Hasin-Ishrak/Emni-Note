import { describe, expect, it } from 'vitest';
import { chipWindow, summarizeSendDesk, type SendDeskItem } from './send-desk-summary';

const make = (states: SendDeskItem['state'][]): SendDeskItem[] =>
  states.map((state, index) => ({ id: String(index), title: `Note ${index}`, state }));

describe('summarizeSendDesk', () => {
  it('counts the note being sent', () => {
    expect(summarizeSendDesk(make(['sent', 'sent', 'sending', 'waiting'])).line).toBe('Sending 3 of 4');
  });
  it('closes with a calm line', () => {
    expect(summarizeSendDesk(make(['sent', 'sent'])).line).toBe('All 2 notes are live');
    expect(summarizeSendDesk(make(['sent', 'review'])).line).toBe('1 live, 1 in review');
    expect(summarizeSendDesk(make(['sent', 'failed'])).line).toBe('1 sent, 1 did not send');
  });
});

describe('chipWindow', () => {
  it('keeps two behind the current note', () => {
    const items = make(['sent', 'sent', 'sent', 'sending', 'waiting', 'waiting', 'waiting', 'waiting']);
    expect(chipWindow(items)).toEqual({ start: 1, end: 7, current: 3 });
  });
});
