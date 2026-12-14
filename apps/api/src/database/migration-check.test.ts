import { describe, expect, it } from 'vitest';
import { compareMigrationState, type AppliedMigration, type BundledMigration } from './migration-check';

const bundled: BundledMigration[] = [
  { tag: '0000_first', when: 1_000, hash: 'hash-0' },
  { tag: '0001_second', when: 2_000, hash: 'hash-1' },
  { tag: '0004_current', when: 3_000, hash: 'hash-4' },
];

const applied = (migrations: BundledMigration[]): AppliedMigration[] =>
  migrations.map((migration) => ({ hash: migration.hash, createdAt: migration.when }));

describe('compareMigrationState', () => {
  it('accepts an exact match', () => {
    const result = compareMigrationState(applied(bundled), bundled);
    expect(result.ok).toBe(true);
    expect(result.state).toBe('ok');
    expect(result.unknownApplied).toEqual([]);
    expect(result.missingApplied).toEqual([]);
  });

  it('reports a database that is behind the bundled migrations', () => {
    const result = compareMigrationState(applied(bundled.slice(0, 2)), bundled);
    expect(result.ok).toBe(false);
    expect(result.state).toBe('behind');
    expect(result.missingApplied.map((migration) => migration.tag)).toEqual(['0004_current']);
  });

  it('reports a database that has a migration this build does not know', () => {
    const newer = [...applied(bundled), { hash: 'hash-5', createdAt: 4_000 }];
    const result = compareMigrationState(newer, bundled);
    expect(result.ok).toBe(false);
    expect(result.state).toBe('ahead');
    expect(result.unknownApplied).toEqual([{ hash: 'hash-5', createdAt: 4_000 }]);
  });

  it('treats a newer timestamp as ahead even when every bundled migration matches', () => {
    const updated = applied(bundled);
    updated[updated.length - 1] = { hash: 'hash-4', createdAt: 3_000 };
    const result = compareMigrationState([...updated, { hash: 'hash-6', createdAt: 5_000 }], bundled);
    expect(result.state).toBe('ahead');
  });

  it('reports diverged when an applied migration changed its SQL', () => {
    const changed = applied(bundled);
    changed[1] = { hash: 'different', createdAt: 2_000 };
    const result = compareMigrationState(changed, bundled);
    expect(result.ok).toBe(false);
    expect(result.state).toBe('diverged');
    expect(result.hashMismatches).toEqual([
      { tag: '0001_second', when: 2_000, appliedHash: 'different', bundledHash: 'hash-1' },
    ]);
  });

  it('treats an empty migration history as behind, not ahead', () => {
    const result = compareMigrationState([], bundled);
    expect(result.state).toBe('behind');
    expect(result.missingApplied).toHaveLength(3);
  });

  it('accepts a migration applied from a CRLF checkout', () => {
    const withCrlf = bundled.map((migration) => ({ ...migration, crlfHash: `${migration.hash}-crlf` }));
    const fromWindows = withCrlf.map((migration, index) => ({
      hash: index === 1 ? migration.crlfHash : migration.hash,
      createdAt: migration.when,
    }));
    const result = compareMigrationState(fromWindows, withCrlf);
    expect(result.ok).toBe(true);
    expect(result.hashMismatches).toEqual([]);
  });
});
