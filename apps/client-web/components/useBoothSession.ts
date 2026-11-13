'use client';
import { useEffect, useRef, useState } from 'react';
import { getAuthUser, User } from '../lib/api';

export function useBoothSession() {
  const [user, setUser] = useState<User | null>(null);
  const [authOpen, setAuthOpen] = useState(false);
  const [boothOpen, setBoothOpen] = useState(false);
  const [boothMode, setBoothMode] = useState<'MODEL_1' | 'MODEL_2'>('MODEL_1');
  const [entryModalOpen, setEntryModalOpen] = useState(false);
  const pending = useRef(false);
  useEffect(() => {
    setUser(getAuthUser());
    const update = (event: Event) => setUser((event as CustomEvent<User | null>).detail ?? null);
    window.addEventListener('auth-changed', update);
    return () => window.removeEventListener('auth-changed', update);
  }, []);
  return {
    user,
    authOpen,
    boothOpen,
    boothMode,
    entryModalOpen,
    setBoothMode,
    openEntryModal: (initialMode?: 'MODEL_1' | 'MODEL_2') => {
      if (initialMode) setBoothMode(initialMode);
      setEntryModalOpen(true);
    },
    closeEntryModal: () => setEntryModalOpen(false),
    startSessionFromEntry: (selectedMode: 'MODEL_1' | 'MODEL_2') => {
      setBoothMode(selectedMode);
      setEntryModalOpen(false);
      setBoothOpen(true);
    },
    openAuth: () => setAuthOpen(true),
    closeAuth: () => { pending.current = false; setAuthOpen(false); },
    openBooth: () => setBoothOpen(true),
    closeBooth: () => setBoothOpen(false),
    selectUser: (selected: User) => { setUser(selected); if(pending.current) { pending.current = false; setBoothOpen(true); } },
    onLinked: () => {
      if (!user) return;
      const updated = { ...user, hasScannedFace: true }; setUser(updated);
      try { localStorage.setItem('event_user', JSON.stringify(updated)); window.dispatchEvent(new CustomEvent('auth-changed', { detail: updated })); } catch {}
    },
  };
}
