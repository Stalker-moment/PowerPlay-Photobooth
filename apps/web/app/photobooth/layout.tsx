'use client';

import React from 'react';
import StaffRouteGuard from '../../components/StaffRouteGuard';

export default function PhotoboothLayout({ children }: { children: React.ReactNode }) {
  return (
    <StaffRouteGuard allowedRoles={['ADMIN', 'ORGANIZER']} fallbackPath="/events">
      {children}
    </StaffRouteGuard>
  );
}
