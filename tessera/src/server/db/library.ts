import { and, eq, isNull } from 'drizzle-orm';
import { toViewer } from '../http/context';
import { newId } from '../ids';
import { log } from '../log';
import { createSet } from '../services/sets';
import { db } from './client';
import { LIBRARY_SETS } from './library-content';
import { sets, users } from './schema';

/**
 * The account that owns the public sample sets. It has no password or other
 * way to sign in, so nobody can log into it; it only appears as the author.
 */
export const LIBRARY_ACCOUNT = { name: 'Tessera Library', email: 'library@tessera.invalid' };

async function libraryUser() {
  const [existing] = await db.select().from(users).where(eq(users.email, LIBRARY_ACCOUNT.email)).limit(1);
  if (existing) return existing;
  const [created] = await db
    .insert(users)
    .values({
      id: newId(),
      name: LIBRARY_ACCOUNT.name,
      email: LIBRARY_ACCOUNT.email,
      emailVerified: true,
      role: 'teacher',
      plan: 'free',
      birthYear: 1990,
      birthMonth: 1,
      consentStatus: 'not_required',
      onboardedAt: new Date(),
    })
    .returning();
  return created!;
}

/** Adds any missing sample sets (two per subject). Safe to run on every start. */
export async function seedLibrary(): Promise<number> {
  const owner = await libraryUser();
  const viewer = toViewer(owner);
  let added = 0;
  for (const sample of LIBRARY_SETS) {
    const [existing] = await db
      .select({ id: sets.id })
      .from(sets)
      .where(and(eq(sets.ownerId, owner.id), eq(sets.title, sample.title), isNull(sets.deletedAt)))
      .limit(1);
    if (existing) continue;
    await createSet(viewer, {
      title: sample.title,
      description: sample.description,
      subject: sample.subject,
      termLang: sample.termLang,
      definitionLang: sample.definitionLang,
      visibility: 'public',
      cards: sample.cards.map(([term, definition]) => ({ term, definition })),
    });
    added++;
  }
  if (added) log.info({ added }, 'sample library sets added');
  return added;
}
