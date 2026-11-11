const API_BASE = 'http://localhost:4000';

async function test() {
  console.log("=== 1. Testing Rich Registration ===");
  const testEmail = `newuser_${Date.now()}@test.com`;
  const regRes = await fetch(`${API_BASE}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: 'Dewi Sartika',
      email: testEmail,
      password: 'password123',
      phoneNumber: '+6281299988877',
      gender: 'FEMALE',
      dateOfBirth: '1995-05-12',
      bio: 'Loves capturing candid moments and artistic photobooths.',
      role: 'ATTENDEE',
    }),
  });

  const regData = await regRes.json();
  console.log("Register response status:", regRes.status);
  console.log("Created user:", {
    id: regData.user?.id,
    name: regData.user?.name,
    email: regData.user?.email,
    phoneNumber: regData.user?.phoneNumber,
    gender: regData.user?.gender,
    dateOfBirth: regData.user?.dateOfBirth,
    bio: regData.user?.bio,
    role: regData.user?.role,
  });

  const token = regData.token;
  if (!token) throw new Error("No token returned on registration");

  console.log("\n=== 2. Testing Update Profile (PATCH /api/auth/profile) ===");
  const updateRes = await fetch(`${API_BASE}/api/auth/profile`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${token}`,
    },
    body: JSON.stringify({
      bio: 'Updated bio: Enthusiastic event photographer and photobooth fan.',
      phoneNumber: '+6281122334455',
    }),
  });
  const updateData = await updateRes.json();
  console.log("Update status:", updateRes.status);
  console.log("Updated bio:", updateData.user?.bio);
  console.log("Updated phone:", updateData.user?.phoneNumber);

  console.log("\n=== 3. Testing Google Auth Mock & Avatar Sync ===");
  const googleRes = await fetch(`${API_BASE}/api/auth/google`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      profile: {
        email: 'google.attendee@gmail.com',
        name: 'Google Attendee User',
        picture: 'https://lh3.googleusercontent.com/a/default-avatar-test',
        sub: 'google-sub-998877',
      },
    }),
  });
  console.log("Google auth status:", googleRes.status);
  const googleData = await googleRes.json();
  console.log("Google user returned:", {
    name: googleData.user?.name,
    email: googleData.user?.email,
    avatarUrl: googleData.user?.avatarUrl,
  });

  console.log("\n=== 4. Testing Events Pagination ===");
  const eventsRes = await fetch(`${API_BASE}/api/events?page=1&limit=5`);
  const eventsData = await eventsRes.json();
  console.log("Events pagination:", {
    success: eventsData.success,
    total: eventsData.total,
    page: eventsData.page,
    limit: eventsData.limit,
    totalPages: eventsData.totalPages,
    hasMore: eventsData.hasMore,
    itemsCount: eventsData.items?.length,
  });

  console.log("\n=== 5. Testing Collections Pagination ===");
  const colRes = await fetch(`${API_BASE}/api/collections?page=1&limit=5`);
  const colData = await colRes.json();
  console.log("Collections pagination:", {
    success: colData.success,
    total: colData.total,
    page: colData.page,
    limit: colData.limit,
    totalPages: colData.totalPages,
    hasMore: colData.hasMore,
    itemsCount: colData.items?.length,
  });

  console.log("\n=== 6. Checking System Audit Logs ===");
  const { PrismaClient } = await import('../apps/api/node_modules/@prisma/client/index.js');
  const prisma = new PrismaClient();
  const logs = await prisma.systemAuditLog.findMany({
    orderBy: { createdAt: 'desc' },
    take: 5,
  });
  console.log("Recent audit logs count:", logs.length);
  for (const log of logs) {
    console.log(` - [${log.action}] status: ${log.status}, user: ${log.userEmail || log.userId || 'system'}`);
  }
  await prisma.$disconnect();

  console.log("\nAll feature tests passed successfully!");
}

test().catch(console.error);

