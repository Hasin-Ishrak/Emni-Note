import { describe, expect, it } from 'vitest';
import { breadcrumbFor, canOpen, findNavMatch, isActive, navSectionsFor } from './nav';

describe('navSectionsFor', () => {
  it('gives authors writing and account only', () => {
    expect(navSectionsFor('AUTHOR').map((section) => section.id)).toEqual(['writing', 'account']);
  });

  it('gives moderators the People page', () => {
    const moderation = navSectionsFor('MODERATOR').find((section) => section.id === 'moderation');
    expect(moderation?.items.map((item) => item.href)).toContain('/moderation/users');
  });

  it('gives admins every section', () => {
    expect(navSectionsFor('ADMIN').map((section) => section.id)).toEqual([
      'writing',
      'moderation',
      'administration',
      'account',
    ]);
  });
});

describe('canOpen', () => {
  it('keeps moderation for moderators and admins', () => {
    expect(canOpen('/moderation/users', 'AUTHOR')).toBe(false);
    expect(canOpen('/moderation/users', 'MODERATOR')).toBe(true);
  });

  it('keeps admin pages for admins', () => {
    expect(canOpen('/admin/users', 'MODERATOR')).toBe(false);
    expect(canOpen('/admin/users', 'ADMIN')).toBe(true);
  });

  it('lets everyone open their profile', () => {
    expect(canOpen('/profile', 'VIEWER')).toBe(true);
  });
});

describe('isActive and findNavMatch', () => {
  const sections = navSectionsFor('ADMIN');

  it('highlights the dashboard only on an exact match', () => {
    const dashboard = sections[0]!.items[0]!;
    expect(isActive('/dashboard', dashboard)).toBe(true);
    expect(isActive('/dashboard/posts', dashboard)).toBe(false);
  });

  it('prefers the longest href', () => {
    expect(findNavMatch('/dashboard/posts', sections)?.item.label).toBe('My posts');
    expect(findNavMatch('/dashboard/notes/new', sections)?.item.label).toBe('Dashboard');
  });

  it('finds nothing outside the nav', () => {
    expect(findNavMatch('/somewhere', sections)).toBeNull();
  });
});

describe('breadcrumbFor', () => {
  const sections = navSectionsFor('MODERATOR');

  it('names the section and the page', () => {
    expect(breadcrumbFor('/moderation/users', sections)).toEqual([
      { label: 'Moderation' },
      { label: 'People' },
    ]);
  });

  it('links back up from a named sub page', () => {
    expect(breadcrumbFor('/dashboard/notes/new', sections)).toEqual([
      { label: 'Writing' },
      { label: 'Dashboard', href: '/dashboard' },
      { label: 'New note' },
    ]);
    expect(breadcrumbFor('/dashboard/notes/abc/edit', sections).at(-1)).toEqual({
      label: 'Edit note',
    });
  });

  it('falls back to a calm default', () => {
    expect(breadcrumbFor('/unknown', sections)).toEqual([{ label: 'Your desk' }]);
  });
});
