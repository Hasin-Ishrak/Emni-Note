import { cityMapping } from 'city-timezones';
import type { TimezoneSource } from '@emni/shared';

/** Zone used when there is no address, or nothing in it can be resolved. */
export const DEFAULT_TIMEZONE = 'Asia/Dhaka';

export interface DerivedTimezone {
  timezone: string;
  source: TimezoneSource;
}

interface CityEntry {
  /** Normalised city names (display and ascii spellings). */
  names: string[];
  timezone: string;
  population: number;
}

interface CountryEntry {
  zones: Set<string>;
  /** Zone of the most populous city, used as the country's primary zone. */
  primaryZone: string;
  primaryPopulation: number;
  cities: CityEntry[];
}

/** Lower case, strip accents and punctuation so "São Paulo" matches "sao paulo". */
export function normaliseCityName(value: string): string {
  return value
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function isValidZone(zone: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: zone });
    return true;
  } catch {
    return false;
  }
}

let index: Map<string, CountryEntry> | null = null;

function buildIndex(): Map<string, CountryEntry> {
  const byCountry = new Map<string, CountryEntry>();
  for (const row of cityMapping) {
    const code = typeof row.iso2 === 'string' ? row.iso2.toUpperCase() : '';
    if (!code || !/^[A-Z]{2}$/.test(code) || !row.timezone || !isValidZoneCached(row.timezone)) {
      continue;
    }
    const population = Number(row.pop) || 0;
    let entry = byCountry.get(code);
    if (!entry) {
      entry = { zones: new Set(), primaryZone: row.timezone, primaryPopulation: -1, cities: [] };
      byCountry.set(code, entry);
    }
    entry.zones.add(row.timezone);
    if (population > entry.primaryPopulation) {
      entry.primaryPopulation = population;
      entry.primaryZone = row.timezone;
    }
    const names = [row.city, row.city_ascii]
      .filter((name): name is string => typeof name === 'string' && name.length > 0)
      .map(normaliseCityName);
    entry.cities.push({ names: [...new Set(names)], timezone: row.timezone, population });
  }
  return byCountry;
}

const zoneValidity = new Map<string, boolean>();
function isValidZoneCached(zone: string): boolean {
  let valid = zoneValidity.get(zone);
  if (valid === undefined) {
    valid = isValidZone(zone);
    zoneValidity.set(zone, valid);
  }
  return valid;
}

function countryIndex(): Map<string, CountryEntry> {
  index ??= buildIndex();
  return index;
}

/**
 * Derives a user's IANA timezone from their address. Never trusts a client value.
 *
 * - No country, or a country we cannot resolve: `Asia/Dhaka`.
 * - Country with a single zone: that zone.
 * - Country with several zones: the zone of the best matching city in that country
 *   (most populous on ties), else the country's primary zone (its most populous city).
 */
export function deriveTimezone(input: {
  city?: string | null;
  country?: string | null;
}): DerivedTimezone {
  const code = input.country?.trim().toUpperCase();
  if (!code) return { timezone: DEFAULT_TIMEZONE, source: 'default' };

  const entry = countryIndex().get(code);
  if (!entry) return { timezone: DEFAULT_TIMEZONE, source: 'default' };

  if (entry.zones.size === 1) return { timezone: entry.primaryZone, source: 'country' };

  const city = input.city ? normaliseCityName(input.city) : '';
  if (city) {
    let best: CityEntry | null = null;
    for (const candidate of entry.cities) {
      if (!candidate.names.includes(city)) continue;
      if (!best || candidate.population > best.population) best = candidate;
    }
    if (best) return { timezone: best.timezone, source: 'city' };
  }

  return { timezone: entry.primaryZone, source: 'country' };
}
