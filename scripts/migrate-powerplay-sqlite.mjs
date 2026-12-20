import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const apiDir = path.resolve(__dirname, '../apps/api');

const requireFromApi = createRequire(path.join(apiDir, 'package.json'));
const dotenv = requireFromApi('dotenv');
dotenv.config({ path: path.join(apiDir, '.env') });

const { PrismaClient } = requireFromApi('@prisma/client');
const prisma = new PrismaClient();

const argIdx = process.argv.indexOf('--sqlite');
const sqlitePath =
  argIdx >= 0 && process.argv[argIdx + 1]
    ? path.resolve(process.argv[argIdx + 1])
    : path.resolve(__dirname, '../../KULIAH/Semester 1/Powerplay_web/data/powerplay.sqlite');

if (!fs.existsSync(sqlitePath)) {
  console.error(`SQLite file not found: ${sqlitePath}`);
  console.error('Usage: node scripts/migrate-powerplay-sqlite.mjs --sqlite <path-to-powerplay.sqlite>');
  process.exit(1);
}

const sqlite = new DatabaseSync(sqlitePath, { readOnly: true });

try {
  const participants = sqlite
    .prepare('SELECT id, nim, alias, name, division, role, bio, created_at FROM participants ORDER BY id ASC')
    .all();
  const links = sqlite
    .prepare('SELECT slug, participant_id FROM profile_links')
    .all();
  const photos = sqlite
    .prepare('SELECT participant_id, mime_type, content FROM participant_photos')
    .all();

  console.log(
    `Loaded from SQLite (${sqlitePath}): ${participants.length} participants, ${links.length} profile links, ${photos.length} photos.`
  );

  await prisma.$transaction(async (tx) => {
    for (const p of participants) {
      const createdAt = p.created_at ? new Date(String(p.created_at).replace(' ', 'T') + 'Z') : new Date();
      const safeDate = Number.isNaN(createdAt.getTime()) ? new Date() : createdAt;

      await tx.powerplayParticipant.upsert({
        where: { id: Number(p.id) },
        create: {
          id: Number(p.id),
          nim: String(p.nim).trim().toLowerCase(),
          alias: p.alias ? String(p.alias).trim().toLowerCase() : null,
          name: String(p.name),
          division: String(p.division),
          role: String(p.role ?? ''),
          bio: String(p.bio ?? ''),
          createdAt: safeDate,
        },
        update: {
          nim: String(p.nim).trim().toLowerCase(),
          alias: p.alias ? String(p.alias).trim().toLowerCase() : null,
          name: String(p.name),
          division: String(p.division),
          role: String(p.role ?? ''),
          bio: String(p.bio ?? ''),
        },
      });
    }

    for (const l of links) {
      await tx.powerplayProfileLink.upsert({
        where: { slug: String(l.slug).trim().toLowerCase() },
        create: {
          slug: String(l.slug).trim().toLowerCase(),
          participantId: Number(l.participant_id),
        },
        update: {
          participantId: Number(l.participant_id),
        },
      });
    }

    for (const ph of photos) {
      const buf = Buffer.from(ph.content);
      await tx.powerplayParticipantPhoto.upsert({
        where: { participantId: Number(ph.participant_id) },
        create: {
          participantId: Number(ph.participant_id),
          mimeType: String(ph.mime_type),
          content: buf,
        },
        update: {
          mimeType: String(ph.mime_type),
          content: buf,
        },
      });
    }
  });

  // Sync SERIAL sequence so future inserts get MAX(id) + 1
  await prisma.$executeRawUnsafe(
    `SELECT setval(pg_get_serial_sequence('powerplay_participants', 'id'), COALESCE((SELECT MAX(id) FROM powerplay_participants), 1), (SELECT COUNT(*) > 0 FROM powerplay_participants))`
  );

  const [pgParticipants, pgLinks, pgPhotos] = await Promise.all([
    prisma.powerplayParticipant.count(),
    prisma.powerplayProfileLink.count(),
    prisma.powerplayParticipantPhoto.count(),
  ]);

  console.log(
    `Migration complete! PostgreSQL now holds ${pgParticipants} participants, ${pgLinks} profile links, and ${pgPhotos} photos.`
  );
} finally {
  sqlite.close();
  await prisma.$disconnect();
}
