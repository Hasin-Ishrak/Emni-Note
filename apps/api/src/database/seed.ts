import { config } from 'dotenv';
import { hash } from '@node-rs/argon2';
import { eq, sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from './schema';
import { deriveTimezone } from '../common/timezone/derive-timezone';

config({ path: '../../.env' });
config();

const { users, notes, reviews, comments, likes, shares } = schema;

const DEMO_PASSWORD = '1234';

interface DemoUser {
  email: string;
  legacyEmail?: string;
  name: string;
  role: schema.UserRow['role'];
  city: string;
  /** ISO 3166 alpha 2. The timezone is derived from city and country, as in the API. */
  country: string;
}

const DEMO_USERS: DemoUser[] = [
  {
    email: 'admin@gmail.com',
    legacyEmail: 'admin@emni.dev',
    name: 'Ravi Admin',
    role: 'ADMIN',
    city: 'Kolkata',
    country: 'IN',
  },
  {
    email: 'moderator@gmail.com',
    name: 'Mina Moderator',
    role: 'MODERATOR',
    city: 'Dhaka',
    country: 'BD',
  },
  {
    email: 'user@gmail.com',
    legacyEmail: 'author@emni.dev',
    name: 'Mira Author',
    role: 'AUTHOR',
    city: 'Chittagong',
    country: 'BD',
  },
  {
    email: 'viewer@emni.dev',
    name: 'Sam Viewer',
    role: 'VIEWER',
    city: 'London',
    country: 'GB',
  },
];

function daysAgo(days: number, hour = 9): Date {
  const date = new Date();
  date.setDate(date.getDate() - days);
  date.setHours(hour, 0, 0, 0);
  return date;
}

async function main(): Promise<void> {
  const connectionString = process.env.DIRECT_DATABASE_URL ?? process.env.DATABASE_URL;
  if (!connectionString) throw new Error('DATABASE_URL is not set');

  const pool = new Pool({ connectionString });
  const db = drizzle(pool, { schema });
  const passwordHash = await hash(DEMO_PASSWORD);

  const ids: Record<string, string> = {};
  for (const demo of DEMO_USERS) {
    // Move a legacy demo email to its new address without losing the user id:
    // notes, reviews, comments, likes, and audit rows all reference the id.
    if (demo.legacyEmail) {
      const [alreadyAtNew] = await db
        .select({ id: users.id })
        .from(users)
        .where(eq(users.email, demo.email))
        .limit(1);
      if (!alreadyAtNew) {
        await db
          .update(users)
          .set({ email: demo.email, updatedAt: new Date() })
          .where(eq(users.email, demo.legacyEmail));
      }
    }

    const { timezone } = deriveTimezone({ city: demo.city, country: demo.country });
    const [row] = await db
      .insert(users)
      .values({
        email: demo.email,
        name: demo.name,
        role: demo.role,
        city: demo.city,
        country: demo.country,
        timezone,
        passwordHash,
      })
      .onConflictDoUpdate({
        target: users.email,
        set: {
          passwordHash,
          name: demo.name,
          role: demo.role,
          city: demo.city,
          country: demo.country,
          timezone,
          updatedAt: new Date(),
        },
      })
      .returning({ id: users.id });

    if (row) ids[demo.email] = row.id;
  }

  const authorId = ids['user@gmail.com'];
  const adminId = ids['admin@gmail.com'];
  const viewerId = ids['viewer@emni.dev'];
  if (!authorId || !adminId || !viewerId) throw new Error('Failed to seed demo users');

  const [existingNotes] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(notes)
    .where(eq(notes.authorId, authorId));

  if ((existingNotes?.count ?? 0) > 0) {
    console.log('Seed skipped: demo author already has notes.');
    await pool.end();
    return;
  }

  const authored = await db
    .insert(notes)
    .values([
      {
        authorId,
        title: 'The quiet economics of a paper notebook',
        content:
          '<p>Every tool I keep coming back to has the same property: it costs nothing to open. A paper notebook has no loading state.</p><h2>What notebooks protect</h2><p>They protect the first draft from being <em>optimised</em> too early. That is the whole trick.</p><blockquote><p>Write like nobody is going to read it. Edit like everybody will.</p></blockquote>',
        category: 'DAILY',
        status: 'PUBLISHED',
        publishedAt: daysAgo(1, 8),
        announcedAt: daysAgo(1, 8),
        createdAt: daysAgo(3),
        updatedAt: daysAgo(1),
      },
      {
        authorId,
        title: 'Monthly expenses, without the spreadsheet guilt',
        content:
          '<p>I track monthly expenses in one page per month. No categories with fourteen levels, no dashboards.</p><ul><li>Fixed costs</li><li>Variable costs</li><li>One line for “surprise”</li></ul><p>That last line is doing most of the work.</p>',
        category: 'LONG_TERM',
        status: 'PUBLISHED',
        publishedAt: daysAgo(6, 10),
        announcedAt: daysAgo(6, 10),
        createdAt: daysAgo(9),
        updatedAt: daysAgo(6),
      },
      {
        authorId,
        title: 'A five-minute shutdown ritual',
        content:
          '<p>Close the laptop only after writing tomorrow’s first task. It takes five minutes and saves thirty.</p><pre><code>1. Capture loose ends\n2. Pick one first task\n3. Close all tabs</code></pre>',
        category: 'DAILY',
        status: 'PUBLISHED',
        publishedAt: daysAgo(12, 7),
        announcedAt: daysAgo(12, 7),
        createdAt: daysAgo(14),
        updatedAt: daysAgo(12),
      },
      {
        authorId,
        title: 'The archive is a promise',
        content:
          '<p>An archive is not storage. It is a promise that the thing you wrote will still be findable when it matters.</p><p>That promise is why the long-term shelf exists.</p>',
        category: 'LONG_TERM',
        status: 'PUBLISHED',
        publishedAt: daysAgo(20, 11),
        announcedAt: daysAgo(20, 11),
        createdAt: daysAgo(25),
        updatedAt: daysAgo(20),
      },
      {
        authorId,
        title: 'Morning pages, but honest',
        content: '<p>Three pages before coffee. No editing, no theme, no audience.</p>',
        category: 'DAILY',
        status: 'DRAFT',
        createdAt: daysAgo(2),
        updatedAt: daysAgo(2),
      },
      {
        authorId,
        title: 'Notes from a slow train',
        content:
          '<p>Wrote this on a train with no wifi. The ideas were the same; the sentences were shorter.</p>',
        category: 'DAILY',
        status: 'DRAFT',
        createdAt: daysAgo(4),
        updatedAt: daysAgo(4),
      },
      {
        authorId,
        title: 'Queue etiquette',
        content:
          '<p>A short queue is a kind one: small enough to finish in a sitting, sent one note at a time.</p>',
        category: 'DAILY',
        status: 'QUEUED',
        queuePosition: 1,
        createdAt: daysAgo(1),
        updatedAt: daysAgo(1),
      },
      {
        authorId,
        title: 'On keeping a monthly ledger',
        content: '<p>The ledger is not about money. It is about noticing patterns before they become habits.</p>',
        category: 'LONG_TERM',
        status: 'QUEUED',
        queuePosition: 2,
        createdAt: daysAgo(2),
        updatedAt: daysAgo(2),
      },
      {
        authorId,
        title: 'The case for smaller tools',
        content: '<p>Small tools are easier to trust because you can hold the whole model in your head.</p>',
        category: 'DAILY',
        status: 'PENDING_REVIEW',
        queuePosition: null,
        createdAt: daysAgo(1),
        updatedAt: daysAgo(1),
      },
      {
        authorId,
        title: 'A rejected draft about productivity',
        content: '<p>This one tried to say too much. It is kept as a reminder.</p>',
        category: 'DAILY',
        status: 'REJECTED',
        createdAt: daysAgo(8),
        updatedAt: daysAgo(7),
      },
      {
        authorId,
        title: 'Failed publish experiment',
        content: '<p>An empty-ish note used to exercise the failure path.</p>',
        category: 'LONG_TERM',
        status: 'FAILED',
        lastErrorCode: 'NOTE_CONTENT_INVALID',
        createdAt: daysAgo(5),
        updatedAt: daysAgo(5),
      },
    ])
    .returning({ id: notes.id, title: notes.title, status: notes.status });

  const published = authored.filter((note) => note.status === 'PUBLISHED');
  const rejected = authored.find((note) => note.status === 'REJECTED');

  if (rejected) {
    await db.insert(reviews).values({
      noteId: rejected.id,
      adminId,
      decision: 'DECLINED',
      message: 'Too broad for a single note. Split it into one idea per piece and resubmit.',
      createdAt: daysAgo(7),
    });
  }

  const firstPublished = published[0];
  const secondPublished = published[1];
  if (firstPublished && secondPublished) {
    await db.insert(comments).values([
      {
        noteId: firstPublished.id,
        userId: viewerId,
        body: 'The “no loading state” line is the whole argument. Lovely.',
        createdAt: daysAgo(1, 12),
      },
      {
        noteId: secondPublished.id,
        userId: viewerId,
        body: 'The surprise line is real. I started doing this last month.',
        createdAt: daysAgo(5, 15),
      },
    ]);

    await db.insert(likes).values([
      { noteId: firstPublished.id, userId: viewerId },
      { noteId: firstPublished.id, userId: adminId },
      { noteId: secondPublished.id, userId: viewerId },
    ]);

    await db.insert(shares).values([
      { noteId: firstPublished.id, userId: viewerId, channel: 'X' },
      { noteId: firstPublished.id, userId: null, channel: 'LINK' },
      { noteId: secondPublished.id, userId: viewerId, channel: 'LINKEDIN' },
    ]);
  }

  console.log('Seed complete.');
  console.log(`Demo users (password: ${DEMO_PASSWORD})`);
  for (const demo of DEMO_USERS) console.log(`  ${demo.role.padEnd(9)} ${demo.email}`);

  await pool.end();
}

main().catch(async (error: unknown) => {
  console.error('Seed failed:', error);
  process.exitCode = 1;
});
