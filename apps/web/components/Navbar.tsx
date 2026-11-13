'use client';

import React, { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import { ArrowUpRight, ChevronDown, UserRound, Bell, CheckCheck, Sparkles, FolderHeart } from 'lucide-react';
import { useLanguage } from './LanguageProvider';
import {
  User,
  getUserNotifications,
  getUnreadNotificationCount,
  markAllNotificationsAsRead,
  AppNotificationItem,
} from '../lib/api';
import LanguageSwitcher from './LanguageSwitcher';

interface NavbarProps {
  user: User | null;
  onOpenAuth: () => void;
  onOpenSelfie: () => void;
}

// Event-first navigation. General platform routes remain outside this header.
export default function Navbar({ user, onOpenAuth }: NavbarProps) {
  const { t, language } = useLanguage();
  const canManageEvent = user?.role === 'ORGANIZER' || user?.role === 'ADMIN';

  const [unreadCount, setUnreadCount] = useState(0);
  const [notifications, setNotifications] = useState<AppNotificationItem[]>([]);
  const [notifOpen, setNotifOpen] = useState(false);
  const notifRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!user) return;
    getUnreadNotificationCount()
      .then((c) => setUnreadCount(c))
      .catch(() => {});
  }, [user]);

  const handleOpenNotif = async () => {
    const next = !notifOpen;
    setNotifOpen(next);
    if (next && user) {
      try {
        const res = await getUserNotifications({ limit: 5 });
        setNotifications(res.notifications || []);
      } catch {}
    }
  };

  const handleMarkAllRead = async () => {
    try {
      await markAllNotificationsAsRead();
      setUnreadCount(0);
      setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
    } catch {}
  };

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) {
        setNotifOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  return (
    <header className="studio-nav event-header">
      <div className="studio-nav-inner">
        <Link href="/" aria-label={language === 'id' ? 'Beranda Powerplay 3.0' : 'Powerplay 3.0 home'} className="nav-wordmark">
          CAM.<span>POWERPLAY 3.0</span>
        </Link>
        <div className="nav-actions">
          <LanguageSwitcher />

          {/* Attendee Notifications Bell */}
          {user && (
            <div className="relative" ref={notifRef}>
              <button
                type="button"
                onClick={handleOpenNotif}
                aria-label={language === 'id' ? 'Notifikasi' : 'Notifications'}
                className="relative p-2 rounded-xl border-2 border-[#233958] bg-white text-[#233958] hover:bg-[#FFF5DC] shadow-[2px_2px_0_#233958] transition-all"
              >
                <Bell size={16} />
                {unreadCount > 0 && (
                  <span className="absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-red-500 text-white text-[10px] font-black flex items-center justify-center border border-white">
                    {unreadCount > 9 ? '9+' : unreadCount}
                  </span>
                )}
              </button>

              {/* Notifications Popover */}
              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 sm:w-96 bg-white rounded-2xl border-2 border-[#233958] shadow-[5px_5px_0_#233958] z-50 overflow-hidden animate-in fade-in slide-in-from-top-2 duration-150">
                  <div className="p-3 bg-[#FFCF36] border-b-2 border-[#233958] flex items-center justify-between">
                    <span className="font-black text-xs text-[#233958] uppercase tracking-wider flex items-center gap-1.5">
                      <Sparkles size={14} />
                      <span>{language === 'id' ? 'Notifikasi Foto' : 'Photo Alerts'}</span>
                    </span>
                    {unreadCount > 0 && (
                      <button
                        type="button"
                        onClick={handleMarkAllRead}
                        className="text-[10px] font-bold text-[#233958] hover:underline flex items-center gap-1"
                      >
                        <CheckCheck size={12} />
                        <span>{language === 'id' ? 'Tandai dibaca' : 'Mark all read'}</span>
                      </button>
                    )}
                  </div>

                  <div className="max-h-72 overflow-y-auto divide-y divide-gray-100">
                    {notifications.length === 0 ? (
                      <div className="p-6 text-center text-gray-500 text-xs">
                        <Bell size={24} className="mx-auto mb-2 opacity-40" />
                        <p>{language === 'id' ? 'Belum ada notifikasi baru.' : 'No new notifications yet.'}</p>
                      </div>
                    ) : (
                      notifications.map((n) => (
                        <div
                          key={n.id}
                          className={`p-3 text-xs transition-colors ${
                            n.isRead ? 'bg-white hover:bg-gray-50' : 'bg-[#FFF5DC]/60 hover:bg-[#FFF5DC]'
                          }`}
                        >
                          <p className="font-bold text-[#233958]">{n.title}</p>
                          <p className="text-[11px] text-gray-600 mt-0.5 leading-snug">{n.message}</p>
                          <span className="text-[9px] text-gray-400 mt-1 block">
                            {new Date(n.createdAt).toLocaleDateString(language === 'id' ? 'id-ID' : 'en-GB', {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </span>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          {user ? (
            <details className="cam-account-menu">
              <summary aria-label={t('Your account')}>
                <span className="cam-avatar overflow-hidden flex items-center justify-center">
                  {user.avatarUrl ? <img src={user.avatarUrl} alt="" className="w-full h-full object-cover rounded-full" /> : user.name.charAt(0).toUpperCase()}
                </span>
                <span className="event-account-label">{user.name.split(' ')[0]}</span>
                <ChevronDown size={12} />
              </summary>
              <div>
                <button onClick={onOpenAuth}>{t('Your account')}<ArrowUpRight size={13} /></button>
                <Link href="/albums">{language === 'id' ? 'Album Bersama' : 'Shared Albums'}<ArrowUpRight size={13} /></Link>
                {canManageEvent && <Link href="/portal">{language === 'id' ? 'Portal panitia' : 'Staff portal'}<ArrowUpRight size={13} /></Link>}
              </div>
            </details>
          ) : (
            <Link href="/login" className="event-signin" aria-label={t('Sign in')}>
              <UserRound size={18} aria-hidden="true" /><span className="event-account-label">{t('Sign in')}</span>
            </Link>
          )}
          <Link
            href="/photobooth"
            className="nav-booth !bg-[#FFCF36] !text-[#233958] !border-2 !border-[#233958] !shadow-[2px_2px_0_#233958] hover:!bg-[#ffd95e] hover:!shadow-[3px_3px_0_#233958] !font-black !rounded-xl transition-all"
          >
            <span>{t('Open booth')}</span>
            <ArrowUpRight size={15} />
          </Link>
        </div>
      </div>
    </header>
  );
}
