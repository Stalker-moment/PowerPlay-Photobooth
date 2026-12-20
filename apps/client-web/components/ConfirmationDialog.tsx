'use client';

import React, {
  createContext,
  useCallback,
  useContext,
  useId,
  useMemo,
  useRef,
  useState,
  useEffect,
  type ReactNode,
} from 'react';
import { AlertTriangle, HelpCircle, CheckCircle2, KeyRound, X } from 'lucide-react';

export interface ConfirmationOptions {
  title?: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string | null;
  danger?: boolean;
  type?: 'confirm' | 'alert' | 'success' | 'prompt';
  defaultValue?: string;
  inputPlaceholder?: string;
  inputType?: 'text' | 'password' | 'number';
}

export type ConfirmFn = (options: ConfirmationOptions | string) => Promise<boolean>;
export type AlertFn = (messageOrOptions: string | ConfirmationOptions) => Promise<void>;
export type PromptFn = (messageOrOptions: string | ConfirmationOptions) => Promise<string | null>;

interface ConfirmationContextValue {
  confirm: ConfirmFn;
  alert: AlertFn;
  prompt: PromptFn;
}

const ConfirmationContext = createContext<ConfirmationContextValue | null>(null);

export function ConfirmationProvider({ children }: { children: ReactNode }) {
  const [request, setRequest] = useState<ConfirmationOptions | null>(null);
  const [inputValue, setInputValue] = useState('');
  const inputValueRef = useRef('');
  inputValueRef.current = inputValue;

  const resolveRef = useRef<((result: any) => void) | null>(null);
  const cancelBtnRef = useRef<HTMLButtonElement>(null);
  const inputElementRef = useRef<HTMLInputElement>(null);
  const titleId = useId();
  const descId = useId();

  const handleFinish = useCallback((accepted: boolean) => {
    const done = resolveRef.current;
    const currentReq = request;
    const currentVal = inputValueRef.current;
    resolveRef.current = null;
    setRequest(null);
    setInputValue('');

    if (done) {
      if (currentReq?.type === 'prompt') {
        done(accepted ? currentVal : null);
      } else {
        done(accepted);
      }
    }
  }, [request]);

  const confirm = useCallback<ConfirmFn>((options) => {
    const opts: ConfirmationOptions =
      typeof options === 'string'
        ? { title: 'Konfirmasi', description: options }
        : { title: options.title || 'Konfirmasi', ...options };

    if (resolveRef.current) {
      resolveRef.current(false);
    }

    return new Promise<boolean>((resolve) => {
      resolveRef.current = resolve;
      setRequest(opts);
    });
  }, []);

  const alert = useCallback<AlertFn>((messageOrOptions) => {
    const opts: ConfirmationOptions =
      typeof messageOrOptions === 'string'
        ? {
            title: 'Pemberitahuan',
            description: messageOrOptions,
            cancelLabel: null,
            confirmLabel: 'Mengerti',
            type: 'alert',
          }
        : {
            title: messageOrOptions.title || 'Pemberitahuan',
            cancelLabel: null,
            confirmLabel: 'Mengerti',
            type: 'alert',
            ...messageOrOptions,
          };

    if (resolveRef.current) {
      resolveRef.current(false);
    }

    return new Promise<void>((resolve) => {
      resolveRef.current = () => resolve();
      setRequest(opts);
    });
  }, []);

  const prompt = useCallback<PromptFn>((messageOrOptions) => {
    const opts: ConfirmationOptions =
      typeof messageOrOptions === 'string'
        ? {
            title: 'Input Diperlukan',
            description: messageOrOptions,
            cancelLabel: 'Batal',
            confirmLabel: 'Kirim',
            type: 'prompt',
          }
        : {
            title: messageOrOptions.title || 'Input Diperlukan',
            cancelLabel: messageOrOptions.cancelLabel || 'Batal',
            confirmLabel: messageOrOptions.confirmLabel || 'Kirim',
            type: 'prompt',
            ...messageOrOptions,
          };

    if (resolveRef.current) {
      resolveRef.current(null);
    }

    const defaultVal = opts.defaultValue || '';
    setInputValue(defaultVal);
    inputValueRef.current = defaultVal;

    return new Promise<string | null>((resolve) => {
      resolveRef.current = resolve;
      setRequest(opts);
    });
  }, []);

  useEffect(() => {
    if (request?.type === 'prompt' && inputElementRef.current) {
      inputElementRef.current.focus();
      inputElementRef.current.select();
    }
  }, [request]);

  const isAlertMode = request?.cancelLabel === null || request?.type === 'alert';

  const value = useMemo(() => ({ confirm, alert, prompt }), [confirm, alert, prompt]);

  return (
    <ConfirmationContext.Provider value={value}>
      {children}

      {request && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby={titleId}
          aria-describedby={descId}
          className="fixed inset-0 z-[100] flex items-center justify-center p-4 sm:p-6 bg-[#121C30]/60 backdrop-blur-xs"
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              e.preventDefault();
              handleFinish(false);
            }
          }}
        >
          <div
            className="relative w-full max-w-md bg-white border border-[#2B2B2B]/10 rounded-3xl shadow-2xl text-[#2B2B2B] overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="pp-palette-bar" aria-hidden="true" />
            <div className="p-6 sm:p-7">
              <button
                type="button"
                onClick={() => handleFinish(false)}
                className="cam-icon-button !min-w-[34px] !min-h-[34px] w-8 h-8 absolute top-5 right-5 rounded-xl text-[#5C6573] hover:text-[#1E2D4D] hover:bg-[#FAF7F0] transition-colors cursor-pointer"
                aria-label="Tutup"
              >
                <X className="w-4 h-4" />
              </button>

              <div className="flex items-center gap-3.5 mb-4 pr-8">
                <div
                  className={`w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 ${
                    request.danger
                      ? 'bg-red-50 text-[#D12730]'
                      : request.type === 'success'
                      ? 'bg-emerald-50 text-emerald-700'
                      : request.type === 'prompt'
                      ? 'bg-[#425D9A]/10 text-[#425D9A]'
                      : 'bg-[#FFD100]/25 text-[#1E2D4D]'
                  }`}
                >
                  {request.danger ? (
                    <AlertTriangle className="w-5 h-5" />
                  ) : request.type === 'success' ? (
                    <CheckCircle2 className="w-5 h-5" />
                  ) : request.type === 'prompt' ? (
                    <KeyRound className="w-5 h-5" />
                  ) : (
                    <HelpCircle className="w-5 h-5" />
                  )}
                </div>
                <div>
                  <span className="text-[10px] font-bold uppercase tracking-[0.1em] text-[#425D9A]">
                    {request.danger
                      ? 'Peringatan'
                      : request.type === 'prompt'
                      ? 'Input Data'
                      : request.type === 'alert'
                      ? 'Pemberitahuan'
                      : 'Konfirmasi'}
                  </span>
                  <h3 id={titleId} className="font-display text-lg font-extrabold tracking-tight text-[#1E2D4D]">
                    {request.title || 'Konfirmasi'}
                  </h3>
                </div>
              </div>

              <p id={descId} className="text-sm text-[#5C6573] leading-relaxed mb-5">
                {request.description}
              </p>

              {request.type === 'prompt' && (
                <div className="mb-5">
                  <input
                    ref={inputElementRef}
                    type={request.inputType || 'text'}
                    value={inputValue}
                    onChange={(e) => setInputValue(e.target.value)}
                    placeholder={request.inputPlaceholder || 'Ketik di sini...'}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleFinish(true);
                      }
                    }}
                    className="w-full h-11 px-3.5 rounded-xl border border-[#2B2B2B]/15 bg-[#FAF7F0]/50 focus:bg-white text-sm font-medium text-[#2B2B2B] focus:border-[#425D9A] focus:ring-4 focus:ring-[#425D9A]/15 focus:outline-none"
                  />
                </div>
              )}

              <div className="flex items-center justify-end gap-2.5 pt-2">
                {!isAlertMode && (
                  <button
                    ref={cancelBtnRef}
                    type="button"
                    onClick={() => handleFinish(false)}
                    className="px-4 py-2.5 rounded-xl border border-[#2B2B2B]/14 hover:bg-[#FAF7F0] bg-white text-xs sm:text-sm font-semibold text-[#2B2B2B] transition-colors cursor-pointer"
                  >
                    {request.cancelLabel || 'Batal'}
                  </button>
                )}

                <button
                  type="button"
                  autoFocus={request.type !== 'prompt'}
                  onClick={() => handleFinish(true)}
                  className={`px-5 py-2.5 rounded-xl text-xs sm:text-sm font-semibold transition-colors cursor-pointer shadow-xs ${
                    request.danger
                      ? 'bg-[#D12730] hover:bg-[#B81F28] text-white'
                      : 'bg-[#425D9A] hover:bg-[#354C82] text-white'
                  }`}
                >
                  {request.confirmLabel || (isAlertMode ? 'Mengerti' : 'Ya, Lanjutkan')}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </ConfirmationContext.Provider>
  );
}

export function useConfirmation(): ConfirmationContextValue {
  const ctx = useContext(ConfirmationContext);
  if (!ctx) {
    // Graceful fallback if used outside provider
    return {
      confirm: (opts) => {
        const text = typeof opts === 'string' ? opts : `${opts.title || 'Konfirmasi'}\n\n${opts.description}`;
        return Promise.resolve(typeof window !== 'undefined' ? window.confirm(text) : true);
      },
      alert: (opts) => {
        const text = typeof opts === 'string' ? opts : `${opts.title || 'Pemberitahuan'}\n\n${opts.description}`;
        if (typeof window !== 'undefined') window.alert(text);
        return Promise.resolve();
      },
      prompt: (opts) => {
        const text = typeof opts === 'string' ? opts : `${opts.title || 'Input'}\n\n${opts.description}`;
        const def = typeof opts === 'string' ? undefined : opts.defaultValue;
        return Promise.resolve(typeof window !== 'undefined' ? window.prompt(text, def) : null);
      },
    };
  }
  return ctx;
}
