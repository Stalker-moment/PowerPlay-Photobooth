'use client';

import React from 'react';
import StaffRouteGuard from '../../components/StaffRouteGuard';

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return (
    <StaffRouteGuard allowedRoles={['ADMIN', 'ORGANIZER']} fallbackPath="/events">
      {children}
    </StaffRouteGuard>
  );
}
