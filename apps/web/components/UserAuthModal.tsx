'use client';

import { useLanguage } from './LanguageProvider';
import Link from 'next/link';
import React, { useState } from 'react';
import { X, User as UserIcon, Mail, ArrowRight, Lock, Eye, EyeOff, KeyRound } from 'lucide-react';
import { loginUser, registerUser, forgotPassword, resetPassword, User as UserType } from '../lib/api';
import GoogleAuthButton from './GoogleAuthButton';

interface UserAuthModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentUser?: UserType | null;
  onUserSelected?: (user: UserType) => void;
  onSuccess?: () => void;
}

export default function UserAuthModal({ isOpen, onClose, onUserSelected, onSuccess }: UserAuthModalProps) {
  const { t } = useLanguage();
  const [mode, setMode] = useState<'login' | 'register' | 'forgot'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Password reset specific state
  const [resetToken, setResetToken] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [resetStep, setResetStep] = useState<'request' | 'submit'>('request');

  if (!isOpen) return null;

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email || !password) return;
    setLoading(true);
    setError(null);
    try {
      const res = await loginUser(email, password);
      onUserSelected?.(res.user);
      if (res.user.role === 'ADMIN' || res.user.role === 'ORGANIZER') {
        window.location.href = '/portal';
      } else {
        onSuccess?.();
      }
      onClose();
    } catch (err: any) {
      setError(err.message || 'Authentication failed');
    } finally {
      setLoading(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email || !password) return;
    setLoading(true);
    setError(null);
    try {
      const res = await registerUser(name, email, password);
      onUserSelected?.(res.user);
      onSuccess?.();
      onClose();
    } catch (err: any) {
      setError(err.message || 'Registration failed');
    } finally {
      setLoading(false);
    }
  };

  const handleForgotPasswordRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email) return;
    setLoading(true);
    setError(null);
    setSuccessMsg(null);
    try {
      const res = await forgotPassword(email);
      setSuccessMsg(res.message);
      if (res.debugToken) {
        setResetToken(res.debugToken);
      }
      setResetStep('submit');
    } catch (err: any) {
      setError(err.message || 'Failed to request reset token');
    } finally {
      setLoading(false);
    }
  };

  const handleResetPasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetToken || !newPassword) return;
    setLoading(true);
    setError(null);
    setSuccessMsg(null);
    try {
      const res = await resetPassword(resetToken, newPassword);
      setSuccessMsg(res.message);
      setTimeout(() => {
        setMode('login');
        setResetStep('request');
        setSuccessMsg(null);
      }, 2000);
    } catch (err: any) {
      setError(err.message || 'Failed to reset password');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-ink/70 backdrop-blur-xs animate-in fade-in duration-150"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-sm bg-paper-pure rounded-md shadow-photo-lift border border-divider overflow-hidden"
        role="dialog"
        aria-modal="true"
        aria-labelledby="participant-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="h-1 w-full bg-vermilion" />

        <div className="p-6">
          <button
            onClick={onClose}
            className="absolute top-4 right-4 p-1.5 rounded-xs text-ink-muted hover:text-ink hover:bg-paper transition-colors"
            aria-label={t('Close modal')}
          >
            <X className="w-4 h-4" />
          </button>

          {/* Header Title */}
          <div className="mb-4">
            <span className="editorial-caption text-vermilion font-bold">
              {mode === 'forgot'
                ? t('ACCOUNT RECOVERY')
                : mode === 'register'
                ? t('CREATE ACCOUNT')
                : t('AUTHENTICATION')}
            </span>
            <h2 id="participant-title" className="text-xl font-black text-ink tracking-tight mt-1">
              {mode === 'forgot'
                ? t('Reset Password')
                : mode === 'register'
                ? t('Register Account')
                : t('Sign In')}
            </h2>
            <p className="text-xs text-ink-muted mt-1 leading-relaxed">
              {mode === 'forgot'
                ? t('Enter your email to receive password reset instructions.')
                : mode === 'register'
                ? t('Create your verified account with email and password.')
                : t('Enter your credentials or use Google for verified access.')}
            </p>
          </div>

          {error && (
            <div className="mb-4 px-3 py-2 rounded-xs bg-vermilion-light border border-vermilion-border text-vermilion text-xs">
              {t(error)}
            </div>
          )}

          {successMsg && (
            <div className="mb-4 px-3 py-2 rounded-xs bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs">
              {successMsg}
            </div>
          )}

          {/* GOOGLE AUTH BUTTON (only for login & register) */}
          {mode !== 'forgot' && (
            <>
              <div className="mb-3.5">
                <GoogleAuthButton
                  onSuccess={(auth) => {
                    onUserSelected?.(auth.user);
                    if (auth.user.role === 'ADMIN' || auth.user.role === 'ORGANIZER') {
                      window.location.href = '/portal';
                    } else {
                      onSuccess?.();
                    }
                    onClose();
                  }}
                  onError={(err) => setError(err)}
                />
              </div>

              <div className="relative flex items-center justify-center my-3">
                <div className="border-t border-divider w-full" />
                <span className="bg-paper-pure px-2 text-[10px] font-mono text-ink-faint uppercase tracking-wider shrink-0">
                  {t('or continue with email')}
                </span>
                <div className="border-t border-divider w-full" />
              </div>
            </>
          )}

          {/* LOGIN FORM */}
          {mode === 'login' && (
            <form onSubmit={handleLogin} className="space-y-3">
              <div>
                <label htmlFor="participant-email" className="block editorial-caption text-ink font-bold mb-1">
                  {t('Email Address')}
                </label>
                <div className="relative">
                  <Mail className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-ink-muted" />
                  <input
                    id="participant-email"
                    autoComplete="email"
                    type="email"
                    required
                    placeholder="alex@example.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full pl-9 pr-3 py-2 bg-paper border border-divider rounded-xs text-xs text-ink placeholder-ink-faint focus:outline-none focus:border-ink transition-colors font-medium"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="participant-password" className="block editorial-caption text-ink font-bold mb-1">
                  {t('Password')}
                </label>
                <div className="relative">
                  <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-ink-muted" />
                  <input
                    id="participant-password"
                    autoComplete="current-password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    placeholder="••••••••"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full pl-9 pr-8 py-2 bg-paper border border-divider rounded-xs text-xs text-ink placeholder-ink-faint focus:outline-none focus:border-ink transition-colors font-medium"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-ink-muted hover:text-ink transition-colors"
                  >
                    {showPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-between pt-0.5 text-[11px]">
                <button
                  type="button"
                  onClick={() => {
                    setError(null);
                    setSuccessMsg(null);
                    setMode('forgot');
                  }}
                  className="text-ink-muted hover:text-ink underline"
                >
                  {t('Forgot password?')}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setError(null);
                    setSuccessMsg(null);
                    setMode('register');
                  }}
                  className="font-bold text-vermilion hover:text-ink underline"
                >
                  {t('Create an account')}
                </button>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="btn-vermilion w-full justify-center mt-2 text-xs uppercase tracking-wider font-bold py-2.5 disabled:opacity-50"
              >
                <span>{loading ? t('Authenticating…') : t('Sign In')}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </form>
          )}

          {/* REGISTER FORM */}
          {mode === 'register' && (
            <form onSubmit={handleRegister} className="space-y-3">
              <div>
                <label htmlFor="reg-name" className="block editorial-caption text-ink font-bold mb-1">
                  {t('Full Name')}
                </label>
                <div className="relative">
                  <UserIcon className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-ink-muted" />
                  <input
                    id="reg-name"
                    autoComplete="name"
                    type="text"
                    required
                    placeholder={t('e.g. Alex Johnson')}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="w-full pl-9 pr-3 py-2 bg-paper border border-divider rounded-xs text-xs text-ink placeholder-ink-faint focus:outline-none focus:border-ink transition-colors font-medium"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="reg-email" className="block editorial-caption text-ink font-bold mb-1">
                  {t('Email Address')}
                </label>
                <div className="relative">
                  <Mail className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-ink-muted" />
                  <input
                    id="reg-email"
                    autoComplete="email"
                    type="email"
                    required
                    placeholder="alex@example.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full pl-9 pr-3 py-2 bg-paper border border-divider rounded-xs text-xs text-ink placeholder-ink-faint focus:outline-none focus:border-ink transition-colors font-medium"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="reg-password" className="block editorial-caption text-ink font-bold mb-1">
                  {t('Password (min. 6 characters)')}
                </label>
                <div className="relative">
                  <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-ink-muted" />
                  <input
                    id="reg-password"
                    autoComplete="new-password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={6}
                    placeholder="••••••••"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full pl-9 pr-8 py-2 bg-paper border border-divider rounded-xs text-xs text-ink placeholder-ink-faint focus:outline-none focus:border-ink transition-colors font-medium"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-ink-muted hover:text-ink transition-colors"
                  >
                    {showPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-between pt-0.5 text-[11px]">
                <button
                  type="button"
                  onClick={() => {
                    setError(null);
                    setSuccessMsg(null);
                    setMode('login');
                  }}
                  className="font-bold text-ink-muted hover:text-ink underline"
                >
                  {t('Already have an account? Sign in')}
                </button>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="btn-vermilion w-full justify-center mt-2 text-xs uppercase tracking-wider font-bold py-2.5 disabled:opacity-50"
              >
                <span>{loading ? t('Creating account…') : t('Create Account')}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </form>
          )}

          {/* FORGOT PASSWORD FORM */}
          {mode === 'forgot' && (
            <div className="space-y-3">
              {resetStep === 'request' ? (
                <form onSubmit={handleForgotPasswordRequest} className="space-y-3">
                  <div>
                    <label htmlFor="forgot-email" className="block editorial-caption text-ink font-bold mb-1">
                      {t('Your Registered Email Address')}
                    </label>
                    <div className="relative">
                      <Mail className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-ink-muted" />
                      <input
                        id="forgot-email"
                        type="email"
                        required
                        placeholder="alex@example.com"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        className="w-full pl-9 pr-3 py-2 bg-paper border border-divider rounded-xs text-xs text-ink placeholder-ink-faint focus:outline-none focus:border-ink transition-colors font-medium"
                      />
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={loading || !email}
                    className="btn-vermilion w-full justify-center mt-2 text-xs uppercase tracking-wider font-bold py-2.5 disabled:opacity-50"
                  >
                    <span>{loading ? t('Sending…') : t('Send Reset Token')}</span>
                  </button>
                </form>
              ) : (
                <form onSubmit={handleResetPasswordSubmit} className="space-y-3">
                  <div>
                    <label htmlFor="reset-token" className="block editorial-caption text-ink font-bold mb-1">
                      {t('Reset Token')}
                    </label>
                    <div className="relative">
                      <KeyRound className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-ink-muted" />
                      <input
                        id="reset-token"
                        type="text"
                        required
                        placeholder="Paste reset token here"
                        value={resetToken}
                        onChange={(e) => setResetToken(e.target.value)}
                        className="w-full pl-9 pr-3 py-2 bg-paper border border-divider rounded-xs text-xs text-ink font-mono placeholder-ink-faint focus:outline-none focus:border-ink transition-colors"
                      />
                    </div>
                  </div>

                  <div>
                    <label htmlFor="new-password" className="block editorial-caption text-ink font-bold mb-1">
                      {t('New Password')}
                    </label>
                    <div className="relative">
                      <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-ink-muted" />
                      <input
                        id="new-password"
                        type="password"
                        required
                        minLength={6}
                        placeholder="••••••••"
                        value={newPassword}
                        onChange={(e) => setNewPassword(e.target.value)}
                        className="w-full pl-9 pr-3 py-2 bg-paper border border-divider rounded-xs text-xs text-ink placeholder-ink-faint focus:outline-none focus:border-ink transition-colors"
                      />
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={loading || !resetToken || !newPassword}
                    className="btn-vermilion w-full justify-center mt-2 text-xs uppercase tracking-wider font-bold py-2.5 disabled:opacity-50"
                  >
                    <span>{loading ? t('Saving…') : t('Update Password')}</span>
                  </button>
                </form>
              )}

              <div className="pt-2 text-center">
                <button
                  type="button"
                  onClick={() => {
                    setError(null);
                    setSuccessMsg(null);
                    setMode('login');
                    setResetStep('request');
                  }}
                  className="text-[11px] text-ink-muted hover:text-ink underline"
                >
                  {t('Back to Sign In')}
                </button>
              </div>
            </div>
          )}

          <p className="auth-policy-links mt-4">
            {t('Read our')}{' '}
            <Link href="/terms" onClick={onClose}>
              {t('Terms of use')}
            </Link>{' '}
            {t('and')}{' '}
            <Link href="/privacy" onClick={onClose}>
              {t('Privacy policy')}
            </Link>{' '}
            {t('before continuing.')}
          </p>
        </div>
      </div>
    </div>
  );
}
