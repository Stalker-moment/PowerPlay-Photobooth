'use client';

import React, { useEffect, useRef, useState } from 'react';
import { useLanguage } from './LanguageProvider';
import { API_BASE, loginWithGoogle, AuthResponse } from '../lib/api';
import { ButtonLoader } from './StudioLoader';

interface GoogleAuthButtonProps {
  onSuccess: (auth: AuthResponse) => void;
  onError?: (error: string) => void;
  className?: string;
  text?: string;
}

declare global {
  interface Window {
    google?: any;
  }
}

export default function GoogleAuthButton({
  onSuccess,
  onError,
  className = '',
  text,
}: GoogleAuthButtonProps) {
  const { t } = useLanguage();
  const [loading, setLoading] = useState(false);
  const [scriptLoaded, setScriptLoaded] = useState(false);
  const googleBtnContainerRef = useRef<HTMLDivElement>(null);
  const tokenClientRef = useRef<any>(null);

  const [clientId, setClientId] = useState<string>(
    (process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID || '').trim()
  );

  // Sync runtime Google Client ID from unified backend so updating apps/api/.env works without frontend rebuild
  useEffect(() => {
    let active = true;
    fetch(`${API_BASE}/api/auth/google-config`, { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { clientId?: string | null } | null) => {
        if (active && data?.clientId && data.clientId.trim()) {
          setClientId(data.clientId.trim());
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  // Load Google Identity Services script
  useEffect(() => {
    if (typeof window === 'undefined') return;

    if (window.google?.accounts) {
      setScriptLoaded(true);
      return;
    }

    const existingScript = document.getElementById('google-gsi-script');
    if (existingScript) {
      existingScript.addEventListener('load', () => setScriptLoaded(true));
      return;
    }

    const script = document.createElement('script');
    script.id = 'google-gsi-script';
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.defer = true;
    script.onload = () => setScriptLoaded(true);
    script.onerror = () => {
      console.warn('Google Identity Services script failed to load.');
    };
    document.head.appendChild(script);
  }, []);

  // Initialize GIS and OAuth2 Token Client
  useEffect(() => {
    if (!scriptLoaded || !clientId || !window.google?.accounts) return;

    try {
      // 1. Initialize GIS credential callback (ID Token)
      window.google.accounts.id.initialize({
        client_id: clientId,
        callback: async (response: any) => {
          if (!response?.credential) return;
          setLoading(true);
          try {
            const auth = await loginWithGoogle(response.credential);
            onSuccess(auth);
          } catch (err: any) {
            onError?.(err.message || 'Google authentication failed');
          } finally {
            setLoading(false);
          }
        },
        auto_select: false,
        cancel_on_tap_outside: true,
      });

      // 2. Initialize OAuth2 Token Client for reliable popup authorization
      if (window.google.accounts.oauth2) {
        tokenClientRef.current = window.google.accounts.oauth2.initTokenClient({
          client_id: clientId,
          scope: 'email profile openid',
          callback: async (tokenResponse: any) => {
            if (tokenResponse?.error) {
              onError?.(tokenResponse.error_description || tokenResponse.error);
              return;
            }
            if (tokenResponse?.access_token) {
              setLoading(true);
              try {
                const auth = await loginWithGoogle(undefined, { accessToken: tokenResponse.access_token });
                onSuccess(auth);
              } catch (err: any) {
                onError?.(err.message || 'Google authentication failed');
              } finally {
                setLoading(false);
              }
            }
          },
        });
      }
    } catch (e) {
      console.warn('Could not initialize Google Identity Services:', e);
    }
  }, [scriptLoaded, clientId, onSuccess, onError]);

  const handleButtonClick = () => {
    if (loading) return;

    // First try standard OAuth2 popup (most reliable in modern browsers)
    if (tokenClientRef.current) {
      try {
        tokenClientRef.current.requestAccessToken({ prompt: 'select_account' });
        return;
      } catch (err) {
        console.warn('Token client request failed, falling back to OneTap prompt:', err);
      }
    }

    // Fallback: OneTap ID prompt
    if (window.google?.accounts?.id) {
      try {
        window.google.accounts.id.prompt((notification: any) => {
          if (notification.isNotDisplayed() || notification.isSkippedMoment()) {
            onError?.(
              t('Google Sign-In popup could not open. Please ensure popups are allowed or sign in using email and password.')
            );
          }
        });
        return;
      } catch (err: any) {
        console.warn('GIS prompt error:', err);
      }
    }

    onError?.(
      t('Google authentication service is currently loading. Please try again in a moment.')
    );
  };

  return (
    <div className={`w-full ${className}`}>
      <div ref={googleBtnContainerRef} className="hidden" />
      <button
        type="button"
        onClick={handleButtonClick}
        disabled={loading}
        className="w-full h-12 flex items-center justify-center gap-3 px-4 bg-white hover:bg-[#FAF7F0] border border-[#2B2B2B]/15 hover:border-[#425D9A]/40 text-[#1E2D4D] rounded-xl text-sm font-semibold transition-all shadow-xs hover:shadow-sm disabled:opacity-60 cursor-pointer"
      >
        {loading ? (
          <ButtonLoader className="text-[#1E2D4D]" />
        ) : (
          <svg className="w-[18px] h-[18px] shrink-0" viewBox="0 0 24 24">
            <path
              fill="#4285F4"
              d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
            />
            <path
              fill="#34A853"
              d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
            />
            <path
              fill="#FBBC05"
              d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
            />
            <path
              fill="#EA4335"
              d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
            />
          </svg>
        )}
        <span>{loading ? t('Connecting to Google…') : (text || t('Continue with Google'))}</span>
      </button>
    </div>
  );
}
