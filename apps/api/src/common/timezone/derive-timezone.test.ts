import { describe, expect, it } from 'vitest';
import { DEFAULT_TIMEZONE, deriveTimezone, normaliseCityName } from './derive-timezone';

describe('deriveTimezone', () => {
  it('falls back to Asia/Dhaka when there is no address', () => {
    expect(deriveTimezone({})).toEqual({ timezone: DEFAULT_TIMEZONE, source: 'default' });
    expect(deriveTimezone({ city: 'Paris', country: null })).toEqual({
      timezone: 'Asia/Dhaka',
      source: 'default',
    });
    expect(deriveTimezone({ country: '  ' }).timezone).toBe('Asia/Dhaka');
  });

  it('falls back to Asia/Dhaka for an unknown country code', () => {
    expect(deriveTimezone({ country: 'ZZ', city: 'Nowhere' })).toEqual({
      timezone: 'Asia/Dhaka',
      source: 'default',
    });
  });

  it('uses the country zone for single zone countries, whatever the city', () => {
    expect(deriveTimezone({ country: 'BD', city: 'Dhaka' })).toEqual({
      timezone: 'Asia/Dhaka',
      source: 'country',
    });
    expect(deriveTimezone({ country: 'in', city: 'Somewhere unknown' })).toEqual({
      timezone: 'Asia/Kolkata',
      source: 'country',
    });
    expect(deriveTimezone({ country: 'GB' }).timezone).toBe('Europe/London');
    expect(deriveTimezone({ country: 'JP', city: 'Osaka' }).timezone).toBe('Asia/Tokyo');
  });

  it('uses the city for countries with several zones', () => {
    expect(deriveTimezone({ country: 'US', city: 'Los Angeles' })).toEqual({
      timezone: 'America/Los_Angeles',
      source: 'city',
    });
    expect(deriveTimezone({ country: 'US', city: 'chicago' }).timezone).toBe('America/Chicago');
    expect(deriveTimezone({ country: 'AU', city: 'Perth' }).timezone).toBe('Australia/Perth');
    expect(deriveTimezone({ country: 'RU', city: 'Vladivostok' }).timezone).toBe(
      'Asia/Vladivostok',
    );
  });

  it('matches cities without accents or exact punctuation', () => {
    expect(deriveTimezone({ country: 'BR', city: 'sao paulo' })).toEqual({
      timezone: 'America/Sao_Paulo',
      source: 'city',
    });
    expect(normaliseCityName('  São   Paulo ')).toBe('sao paulo');
  });

  it("falls back to the country's primary zone when the city is unknown", () => {
    expect(deriveTimezone({ country: 'US', city: 'Atlantis' })).toEqual({
      timezone: 'America/New_York',
      source: 'country',
    });
    expect(deriveTimezone({ country: 'US' }).timezone).toBe('America/New_York');
    expect(deriveTimezone({ country: 'RU' }).timezone).toBe('Europe/Moscow');
  });

  it('only returns zones the runtime understands', () => {
    for (const country of ['US', 'CA', 'BR', 'AU', 'MX', 'ID', 'KZ']) {
      const { timezone } = deriveTimezone({ country });
      expect(() => new Intl.DateTimeFormat('en-US', { timeZone: timezone })).not.toThrow();
    }
  });
});
