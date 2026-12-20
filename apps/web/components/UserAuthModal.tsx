'use client';

import { useEffect, useRef } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { User as UserType } from '../lib/api';

interface UserAuthModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentUser?: UserType | null;
  onUserSelected?: (user: UserType) => void;
  onSuccess?: () => void;
  initialMode?: 'login' | 'register';
}

/**
 * Dedicated-Page Auth Redirector:
 * Instead of rendering a cramped modal popup over the UI, redirects cleanly
 * to the dedicated /login (or /register) page with ?redirect=<currentPath>
 * so users return right back after authenticating.
 */
export default function UserAuthModal({
  isOpen,
  onClose,
  initialMode = 'login',
}: UserAuthModalProps) {
  const router = useRouter();
  const pathname = usePathname();
  const redirectedRef = useRef(false);

  useEffect(() => {
    if (!isOpen) {
      redirectedRef.current = false;
      return;
    }
    if (redirectedRef.current) return;
    redirectedRef.current = true;

    const currentSearch = typeof window !== 'undefined' ? window.location.search : '';
    const currentTarget = `${pathname || '/'}${currentSearch}`;
    const targetRoute = initialMode === 'register' ? '/register' : '/login';
    const shouldAttachRedirect =
      currentTarget &&
      currentTarget !== '/' &&
      !currentTarget.startsWith('/login') &&
      !currentTarget.startsWith('/register');

    const destination = shouldAttachRedirect
      ? `${targetRoute}?redirect=${encodeURIComponent(currentTarget)}`
      : targetRoute;

    onClose();
    router.push(destination);
  }, [isOpen, initialMode, pathname, router, onClose]);

  return null;
}
