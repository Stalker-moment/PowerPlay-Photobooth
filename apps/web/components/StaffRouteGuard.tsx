'use client';

import React, { useEffect, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { getAuthToken, getCurrentUser, User } from '../lib/api';
import StudioLoader from './StudioLoader';

export default function StaffRouteGuard({
  children,
  allowedRoles = ['ADMIN', 'ORGANIZER'],
  fallbackPath = '/events',
}: {
  children: React.ReactNode;
  allowedRoles?: Array<'ADMIN' | 'ORGANIZER'>;
  fallbackPath?: string;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const [status, setStatus] = useState<'checking' | 'allowed'>('checking');

  useEffect(() => {
    let active = true;

    const verify = async () => {
      const token = getAuthToken();
      if (!token) {
        const dest = pathname ? `/login?redirect=${encodeURIComponent(pathname)}` : '/login';
        router.replace(dest);
        return;
      }

      try {
        const me: User | null = await getCurrentUser();
        if (!active) return;

        if (!me) {
          const dest = pathname ? `/login?redirect=${encodeURIComponent(pathname)}` : '/login';
          router.replace(dest);
          return;
        }

        if (!allowedRoles.includes(me.role as 'ADMIN' | 'ORGANIZER')) {
          router.replace(fallbackPath);
          return;
        }

        setStatus('allowed');
      } catch {
        if (!active) return;
        const dest = pathname ? `/login?redirect=${encodeURIComponent(pathname)}` : '/login';
        router.replace(dest);
      }
    };

    void verify();
    return () => {
      active = false;
    };
  }, [router, pathname, allowedRoles, fallbackPath]);

  if (status !== 'allowed') {
    return (
      <StudioLoader
        variant="fullscreen"
        label="PowerPlay 3.0 · CAM."
        caption="Memeriksa akses…"
      />
    );
  }

  return <>{children}</>;
}
