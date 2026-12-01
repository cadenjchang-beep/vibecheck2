import { SUBJECTS } from '@shared/constants';
import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { db } from '@server/db/client';
import { LIBRARY_ACCOUNT, seedLibrary } from '@server/db/library';
import { LIBRARY_SETS } from '@server/db/library-content';
import { sets, users } from '@server/db/schema';
import { guest } from './helpers';

describe('sample library', () => {
  it('has at least two sets for every subject, each with real cards', () => {
    for (const subject of SUBJECTS) {
      expect(LIBRARY_SETS.filter((s) => s.subject === subject).length, subject).toBeGreaterThanOrEqual(2);
    }
    for (const set of LIBRARY_SETS) {
      expect(set.cards.length, set.title).toBeGreaterThanOrEqual(10);
      expect(new Set(set.cards.map(([term]) => term)).size, `${set.title}: duplicate terms`).toBe(set.cards.length);
    }
  });

  it('loads once as public sets that anyone can browse, owned by an account nobody can sign into', async () => {
    expect(await seedLibrary()).toBe(LIBRARY_SETS.length);
    expect(await seedLibrary()).toBe(0);

    const [owner] = await db.select().from(users).where(eq(users.email, LIBRARY_ACCOUNT.email));
    const owned = await db.select().from(sets).where(eq(sets.ownerId, owner!.id));
    expect(owned).toHaveLength(LIBRARY_SETS.length);
    expect(owned.every((s) => s.visibility === 'public')).toBe(true);

    const found = await (await guest.request('GET', '/api/search?q=Shakespeare')).json();
    expect(found.items.some((s: any) => s.title === "Shakespeare's plays")).toBe(true);

    const login = await guest.request('POST', '/api/auth/sign-in/email', { email: LIBRARY_ACCOUNT.email, password: 'anything-at-all' });
    expect(login.ok).toBe(false);
  });
});
