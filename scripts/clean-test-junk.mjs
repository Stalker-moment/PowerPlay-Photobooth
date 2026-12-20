/**
 * Cleans synthetic automated-test artifacts (events, fake media, disposable test users)
 * without touching real PowerPlay 3.0 events, claims, or participant profiles.
 *
 * Usage: node scripts/clean-test-junk.mjs
 */
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const apiDir = path.resolve(__dirname, '../apps/api');

const requireFromApi = createRequire(path.join(apiDir, 'package.json'));
const dotenv = requireFromApi('dotenv');
dotenv.config({ path: path.join(apiDir, '.env') });

const { PrismaClient } = requireFromApi('@prisma/client');
const prisma = new PrismaClient();

const storageDir = process.env.STORAGE_DIR
  ? path.resolve(apiDir, process.env.STORAGE_DIR)
  : path.resolve(__dirname, '../storage');

try {
  // 1. Identify disposable automated-test users
  const junkUsers = await prisma.user.findMany({
    where: {
      OR: [
        { email: { endsWith: '@test.local' } },
        { email: { endsWith: '@verification.test.local' } },
        { email: { endsWith: '@disposable-fixture.local' } },
      ],
    },
    select: { id: true, email: true },
  });
  const junkUserIds = junkUsers.map((u) => u.id);

  // 2. Identify leftover synthetic/legacy test events
  const junkEvents = await prisma.event.findMany({
    where: {
      OR: [
        { slug: 'commercial-photobooth' },
        { slug: { startsWith: 'shared-evt-' } },
        { slug: { startsWith: 'ret-evt-' } },
        { slug: { startsWith: 'drive-offload-test-' } },
        ...(junkUserIds.length > 0 ? [{ organizerId: { in: junkUserIds } }] : []),
      ],
    },
    select: { id: true, slug: true, title: true },
  });
  const junkEventIds = junkEvents.map((e) => e.id);

  // 3. Remove dummy media rows (and any synthetic disk files) tied to those test events
  let deletedMedia = 0;
  if (junkEventIds.length > 0) {
    const junkMedia = await prisma.media.findMany({
      where: { eventId: { in: junkEventIds } },
      select: { id: true, thumbnailUrl: true, previewUrl: true, originalFilename: true },
    });

    for (const m of junkMedia) {
      const candidates = [
        m.thumbnailUrl ? path.join(storageDir, 'thumbnails', path.basename(m.thumbnailUrl)) : null,
        m.previewUrl ? path.join(storageDir, 'previews', path.basename(m.previewUrl)) : null,
        m.originalFilename ? path.join(storageDir, 'originals', path.basename(m.originalFilename)) : null,
      ].filter(Boolean);
      for (const file of candidates) {
        try {
          if (fs.existsSync(file)) fs.unlinkSync(file);
        } catch {}
      }
    }

    const res = await prisma.media.deleteMany({ where: { eventId: { in: junkEventIds } } });
    deletedMedia = res.count;
  }

  // 4. Delete junk events & junk test users (cascades related test rows)
  const deletedEvents =
    junkEventIds.length > 0
      ? (await prisma.event.deleteMany({ where: { id: { in: junkEventIds } } })).count
      : 0;
  const deletedUsers =
    junkUserIds.length > 0
      ? (await prisma.user.deleteMany({ where: { id: { in: junkUserIds } } })).count
      : 0;

  const remainingEvents = await prisma.event.findMany({
    select: { slug: true, title: true, isPublic: true },
    orderBy: { createdAt: 'desc' },
  });

  console.log(`Cleaned: ${deletedEvents} test event(s), ${deletedMedia} dummy media item(s), ${deletedUsers} test user(s).`);
  console.log('Remaining events:', remainingEvents);
} finally {
  await prisma.$disconnect();
}
