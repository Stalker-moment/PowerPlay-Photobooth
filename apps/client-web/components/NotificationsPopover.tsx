'use client';
import { useEffect, useState, useRef } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Bell, Check, CheckCheck, Sparkles, X, Clock, AlertCircle, Settings, Mail, RefreshCw } from 'lucide-react';
import { useLanguage } from './LanguageProvider';
import {
  AppNotificationItem,
  getUserNotifications,
  getUnreadNotificationCount,
  markNotificationAsRead,
  markAllNotificationsAsRead,
  getUserNotificationPreferences,
  updateUserNotificationPreferences,
  NotificationPreferences,
} from '../lib/api';

interface NotificationsPopoverProps {
  userId: string;
}

export default function NotificationsPopover({ userId }: NotificationsPopoverProps) {
  const { t, language } = useLanguage();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [notifications, setNotifications] = useState<AppNotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [prefs, setPrefs] = useState<NotificationPreferences | null>(null);
  const [prefsLoading, setPrefsLoading] = useState(false);
  const [prefsError, setPrefsError] = useState<string | null>(null);
  const [savingPrefs, setSavingPrefs] = useState(false);
  const popoverRef = useRef<HTMLDivElement>(null);

  const fetchUnread = async () => {
    try {
      const count = await getUnreadNotificationCount();
      setUnreadCount(count);
    } catch {}
  };

  const fetchList = async () => {
    setLoading(true);
    try {
      const res = await getUserNotifications({ page: 1, limit: 15 });
      setNotifications(res.notifications || []);
      fetchUnread();
    } catch (err) {
      console.error('Failed to load notifications:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchUnread();
    const interval = setInterval(fetchUnread, 30000);
    return () => clearInterval(interval);
  }, [userId]);

  useEffect(() => {
    if (open) {
      fetchList();
    }
  }, [open]);

  // Click outside to close
  useEffect(() => {
    if (!open) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (popoverRef.current && !popoverRef.current.contains(e.target as Node)) {
        setOpen(false);
        setShowSettings(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [open]);

  const handleMarkAllRead = async () => {
    try {
      await markAllNotificationsAsRead();
      setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
      setUnreadCount(0);
    } catch {}
  };

  const handleNotificationClick = async (notif: AppNotificationItem) => {
    if (!notif.isRead) {
      try {
        await markNotificationAsRead(notif.id);
        setNotifications((prev) =>
          prev.map((n) => (n.id === notif.id ? { ...n, isRead: true } : n))
        );
        setUnreadCount((c) => Math.max(0, c - 1));
      } catch {}
    }

    if (notif.isAccessible && notif.event?.slug) {
      setOpen(false);
      router.push(`/events/${notif.event.slug}`);
    }
  };

  const loadPreferences = async () => {
    setPrefsLoading(true);
    setPrefsError(null);
    try {
      const p = await getUserNotificationPreferences();
      setPrefs(p);
    } catch (err: any) {
      setPrefsError(err.message || 'Failed to load preferences');
    } finally {
      setPrefsLoading(false);
    }
  };

  const handleToggleEmailNotifications = async (enabled: boolean) => {
    if (!prefs) return;
    if (enabled && !prefs.isEmailVerified) {
      setPrefsError(
        language === 'id'
          ? 'Email belum terverifikasi. Harap verifikasi akun terlebih dahulu.'
          : 'Email is not verified. Please verify your email before enabling email notifications.'
      );
      return;
    }
    setSavingPrefs(true);
    setPrefsError(null);
    try {
      const updated = await updateUserNotificationPreferences({
        emailNotificationsEnabled: enabled,
      });
      setPrefs(updated);
    } catch (err: any) {
      setPrefsError(err.message || 'Failed to update preferences');
    } finally {
      setSavingPrefs(false);
    }
  };

  return (
    <div className="relative" ref={popoverRef}>
      {/* Bell Button */}
      <button
        type="button"
        onClick={() => setOpen(!open)}
        className="cam-icon-button relative p-2 rounded-full text-[#223751]/80 hover:text-[#223751] hover:bg-[#F3F7FC] transition-colors"
        title={t('Notifications')}
        aria-label={t('Notifications')}
      >
        <Bell size={18} />
        {unreadCount > 0 && (
          <span className="absolute top-1 right-1 w-4 h-4 bg-[#D6705B] text-white text-[10px] font-bold rounded-full flex items-center justify-center animate-pulse">
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>

      {/* Popover Dropdown */}
      {open && (
        <div className="absolute right-0 mt-2 w-80 sm:w-96 bg-white rounded-2xl shadow-2xl border border-[#223751]/10 z-50 overflow-hidden text-[#223751]">
          {/* Header */}
          <div className="flex items-center justify-between px-4 py-3 bg-[#F3F7FC] border-b border-[#223751]/10">
            <div className="flex items-center gap-2">
              <span className="font-semibold text-sm">{t('Notifications')}</span>
              {unreadCount > 0 && (
                <span className="px-2 py-0.5 bg-[#5076AE]/20 text-[#5076AE] rounded-full text-[11px] font-mono">
                  {unreadCount} {t('new')}
                </span>
              )}
            </div>
            <div className="flex items-center gap-1">
              {notifications.some((n) => !n.isRead) && (
                <button
                  onClick={handleMarkAllRead}
                  className="px-2 py-1 text-[11px] font-mono text-gray-500 hover:text-[#223751] rounded flex items-center gap-1 transition-colors"
                  title={t('Mark all as read')}
                >
                  <CheckCheck size={12} />
                  <span>{t('Mark read')}</span>
                </button>
              )}
              <button type="button" aria-label={t('Notification Settings')}
                onClick={() => {
                  setShowSettings(!showSettings);
                  if (!showSettings) loadPreferences();
                }}
                className={"cam-icon-button " + (`p-1.5 rounded-lg text-gray-500 hover:text-[#223751] hover:bg-white/80 transition-colors ${
                  showSettings ? 'bg-white text-[#5076AE]' : ''
                }`)}
                title={t('Notification Settings')}
              >
                <Settings size={14} />
              </button>
            </div>
          </div>

          {/* Settings View */}
          {showSettings ? (
            <div className="p-4 space-y-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-gray-700">{t('Notification Preferences')}</span>
                <button
                  onClick={() => setShowSettings(false)}
                  className="text-xs text-[#5076AE] hover:underline"
                >
                  {t('Back to list')}
                </button>
              </div>

              {prefsLoading && (
                <div className="py-6 flex justify-center text-xs text-gray-400">
                  <RefreshCw size={14} className="animate-spin" />
                </div>
              )}

              {prefsError && (
                <div className="p-2.5 rounded-lg bg-rose-50 text-rose-700 text-xs flex items-center gap-1.5 border border-rose-200">
                  <AlertCircle size={13} className="shrink-0" />
                  <span>{prefsError}</span>
                </div>
              )}

              {prefs && (
                <div className="space-y-3 pt-1">
                  <div className="flex items-start justify-between gap-3 p-3 rounded-xl bg-gray-50 border border-gray-100">
                    <div className="space-y-1">
                      <div className="font-semibold text-xs flex items-center gap-1.5">
                        <Mail size={13} className="text-[#5076AE]" />
                        <span>{t('Email Notifications for Matches')}</span>
                      </div>
                      <p className="text-[11px] text-gray-500 leading-relaxed">
                        {t('Receive batched email alerts when new candidate photos matching your face are ready.')}
                      </p>
                      {!prefs.isEmailVerified && (
                        <p className="text-[10px] text-amber-600 font-medium">
                          {t('Requires verified email address.')}
                        </p>
                      )}
                    </div>
                    <label className="relative inline-flex items-center cursor-pointer shrink-0 mt-1">
                      <input
                        type="checkbox"
                        checked={prefs.emailNotificationsEnabled}
                        disabled={savingPrefs || !prefs.isEmailVerified}
                        onChange={(e) => handleToggleEmailNotifications(e.target.checked)}
                        className="sr-only peer"
                      />
                      <div className="w-8 h-4 bg-gray-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[1px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-3.5 after:w-3.5 after:transition-all peer-checked:bg-[#5076AE]"></div>
                    </label>
                  </div>

                  <p className="text-[11px] text-gray-400 px-1 leading-normal">
                    {t('Emails never include raw images or certainty claims. Every email includes a one-click unsubscribe link.')}
                  </p>
                </div>
              )}
            </div>
          ) : (
            /* Notifications List */
            <div className="max-h-96 overflow-y-auto divide-y divide-gray-100">
              {loading && (
                <div className="py-8 flex flex-col items-center justify-center gap-2 text-xs text-gray-400">
                  <RefreshCw size={14} className="animate-spin text-[#5076AE]" />
                  <span>{t('Checking for updates…')}</span>
                </div>
              )}

              {!loading && notifications.length === 0 && (
                <div className="py-10 text-center space-y-2 px-4">
                  <div className="w-10 h-10 rounded-full bg-[#F3F7FC] mx-auto flex items-center justify-center text-gray-400">
                    <Sparkles size={16} />
                  </div>
                  <p className="text-xs text-gray-600 font-medium">{t('No new notifications')}</p>
                  <p className="text-[11px] text-gray-400 max-w-xs mx-auto">
                    {t('When new photos matching your face scan are uploaded to events, candidate alerts will appear here.')}
                  </p>
                </div>
              )}

              {!loading &&
                notifications.map((notif) => (
                  <div
                    key={notif.id}
                    onClick={() => handleNotificationClick(notif)}
                    className={`p-3.5 hover:bg-[#F3F7FC]/70 cursor-pointer transition-colors space-y-1.5 ${
                      !notif.isRead ? 'bg-[#F3F7FC]/30' : ''
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        <div className="w-5 h-5 rounded-md bg-[#5076AE]/10 flex items-center justify-center text-[#5076AE] shrink-0">
                          <Sparkles size={11} />
                        </div>
                        <span className="font-semibold text-xs text-[#223751] line-clamp-1">
                          {notif.title}
                        </span>
                      </div>
                      {!notif.isRead && (
                        <span className="w-2 h-2 rounded-full bg-[#D6705B] shrink-0 mt-1"></span>
                      )}
                    </div>

                    <p className="text-xs text-gray-600 leading-relaxed pl-6.5">
                      {notif.message}
                    </p>

                    <div className="flex items-center justify-between text-[10px] text-gray-400 pl-6.5 pt-0.5">
                      <div className="flex items-center gap-1">
                        <Clock size={10} />
                        <span>{new Date(notif.createdAt).toLocaleDateString()}</span>
                      </div>

                      {notif.isAccessible ? (
                        <span className="font-medium text-[#5076AE] hover:underline">
                          {t('Review photos')} →
                        </span>
                      ) : (
                        <span className="text-rose-500 font-medium">
                          {t('Access revoked or expired')}
                        </span>
                      )}
                    </div>
                  </div>
                ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

