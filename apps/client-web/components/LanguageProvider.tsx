'use client';

import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { indonesian } from '../lib/i18n/id';

export type Language = 'id' | 'en';
const LanguageContext = createContext({
  language: 'id' as Language,
  setLanguage: (_language: Language) => {},
  t: (text: string) => indonesian[text] ?? text,
});
const storageKey = 'cam_language';
const english = Object.fromEntries(Object.entries(indonesian).map(([en, id]) => [id, en]));

export function LanguageProvider({ children }: { children: React.ReactNode }) {
  const [language, updateLanguage] = useState<Language>('id');
  useEffect(() => {
    try {
      const saved = localStorage.getItem(storageKey);
      if (saved === 'id' || saved === 'en') updateLanguage(saved);
    } catch { /* Language selection still works when storage is unavailable. */ }
    const sync = (event: StorageEvent) => {
      if ((event.key === storageKey || event.key === null)) updateLanguage(event.newValue === 'en' ? 'en' : 'id');
    };
    window.addEventListener('storage', sync);
    return () => window.removeEventListener('storage', sync);
  }, []);
  useEffect(() => { document.documentElement.lang = language; }, [language]);
  const setLanguage = useCallback((next: Language) => {
    updateLanguage(next);
    try { localStorage.setItem(storageKey, next); } catch { /* Optional persistence. */ }
  }, []);
  const t = useCallback((text: string) => language === 'id' ? indonesian[text] ?? text : english[text] ?? text, [language]);
  return <LanguageContext.Provider value={{ language, setLanguage, t }}>{children}</LanguageContext.Provider>;
}

export const useLanguage = () => useContext(LanguageContext);
