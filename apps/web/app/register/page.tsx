'use client';

import React, { Suspense, useEffect } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import StudioLoader from '../../components/StudioLoader';

function RegisterRedirectContent() {
  const router = useRouter();
  const searchParams = useSearchParams();

  useEffect(() => {
    const redirect = searchParams.get('redirect');
    const target =
      redirect && redirect.startsWith('/') && !redirect.startsWith('//')
        ? `/login?redirect=${encodeURIComponent(redirect)}`
        : '/login';
    router.replace(target);
  }, [router, searchParams]);

  return (
    <StudioLoader
      variant="fullscreen"
      label="PowerPlay 3.0 · CAM."
      caption="Mengalihkan ke halaman masuk…"
    />
  );
}

export default function RegisterPage() {
  return (
    <Suspense
      fallback={
        <StudioLoader
          variant="fullscreen"
          label="PowerPlay 3.0 · CAM."
          caption="Memuat…"
        />
      }
    >
      <RegisterRedirectContent />
    </Suspense>
  );
}
