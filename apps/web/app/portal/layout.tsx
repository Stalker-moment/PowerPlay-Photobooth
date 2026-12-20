'use client';

import React from 'react';
import StaffRouteGuard from '../../components/StaffRouteGuard';

export default function PortalLayout({ children }: { children: React.ReactNode }) {
  return (
    <StaffRouteGuard allowedRoles={['ADMIN']} fallbackPath="/events">
      {children}
    </StaffRouteGuard>
  );
}
