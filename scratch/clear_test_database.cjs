const { PrismaClient } = require('../apps/api/node_modules/@prisma/client');
const bcrypt = require('../apps/api/node_modules/bcryptjs');
const fs = require('fs');
const path = require('path');

const prisma = new PrismaClient();

async function main() {
  console.log("1. Truncating test dynamic tables with CASCADE...");
  const tables = [
    'notifications',
    'shared_album_invitations',
    'shared_album_items',
    'shared_album_members',
    'shared_albums',
    'session_claims',
    'match_feedback',
    'export_jobs',
    'user_favorites',
    'event_invitations',
    'event_members',
    'event_analytics',
    'booth_templates',
    'media_faces',
    'media',
    'upload_sessions',
    'events',
    'collections',
    'consent_records',
    'password_reset_tokens',
    'retention_audit_logs',
    'system_audit_logs',
    'users'
  ];

  for (const t of tables) {
    await prisma.$executeRawUnsafe(`TRUNCATE TABLE "${t}" CASCADE;`);
  }

  console.log("2. Verifying offline kiosks...");
  const kioskCount = await prisma.offlineKiosk.count();
  if (kioskCount === 0) {
    await prisma.offlineKiosk.createMany({
      data: [
        {
          id: 'kiosk-gi-jakarta',
          name: 'Grand Indonesia West Mall Lt. 3',
          city: 'Jakarta',
          address: 'Jl. M.H. Thamrin No.1, Jakarta Pusat',
          status: 'ACTIVE',
          description: 'CAM. Pro Kiosk with DSLR & High-Speed Printer',
          latitude: -6.1950,
          longitude: 106.8209,
        },
        {
          id: 'kiosk-pvj-bandung',
          name: 'Paris Van Java Glamour Level',
          city: 'Bandung',
          address: 'Jl. Sukajadi No.131-139, Bandung',
          status: 'ACTIVE',
          description: 'CAM. Pro Kiosk with Studio Lighting & Instant Print',
          latitude: -6.8894,
          longitude: 107.5960,
        },
        {
          id: 'kiosk-tp-surabaya',
          name: 'Tunjungan Plaza 6',
          city: 'Surabaya',
          address: 'Jl. Embong Malang No.7-21, Surabaya',
          status: 'COMING_SOON',
          description: 'Opening soon in Surabaya',
          latitude: -7.2621,
          longitude: 112.7397,
        },
        {
          id: 'kiosk-pakuwon-jogja',
          name: 'Pakuwon Mall Jogja',
          city: 'Yogyakarta',
          address: 'Jl. Ring Road Utara, Sleman, Yogyakarta',
          status: 'COMING_SOON',
          description: 'Opening soon in Yogyakarta',
          latitude: -7.7588,
          longitude: 110.3986,
        },
      ],
    });
  }

  console.log("3. Seeding clean baseline accounts...");
  const passwordHash = await bcrypt.hash("password123", 10);
  await prisma.user.createMany({
    data: [
      {
        name: 'Citra Lestari',
        email: 'citra.google@gmail.com',
        passwordHash,
        role: 'ORGANIZER',
        hasScannedFace: false,
        isEmailVerified: true,
        tokenVersion: 1,
        phoneNumber: '+6281234567890',
        gender: 'FEMALE',
        bio: 'Event Photographer & Organizer',
      },
      {
        name: 'Budi Santoso',
        email: 'budi.santoso@gmail.com',
        passwordHash,
        role: 'ATTENDEE',
        hasScannedFace: false,
        isEmailVerified: true,
        tokenVersion: 1,
        phoneNumber: '+6289876543210',
        gender: 'MALE',
        bio: 'CAM. Photo Enthusiast',
      },
    ],
  });

  console.log("4. Cleaning up leftover storage artifacts...");
  for (const d of ['storage/chunks', 'storage/exports']) {
    if (fs.existsSync(d)) {
      for (const f of fs.readdirSync(d)) {
        try {
          fs.rmSync(path.join(d, f), { recursive: true, force: true });
        } catch {}
      }
    }
  }

  console.log("5. Current clean database counts:");
  console.log({
    users: await prisma.user.count(),
    events: await prisma.event.count(),
    collections: await prisma.collection.count(),
    media: await prisma.media.count(),
    sessionClaims: await prisma.sessionClaim.count(),
    sharedAlbums: await prisma.sharedAlbum.count(),
    notifications: await prisma.notification.count(),
    offlineKiosks: await prisma.offlineKiosk.count(),
  });

  console.log("Database reset to clean state successfully!");
}

main()
  .catch(console.error)
  .finally(() => prisma.$disconnect());
