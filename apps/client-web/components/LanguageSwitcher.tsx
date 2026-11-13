'use client';

import { Globe2 } from 'lucide-react';
import { useLanguage } from './LanguageProvider';

export default function LanguageSwitcher() {
  const { language, setLanguage, t } = useLanguage();
  return <div className="language-switcher"><Globe2 size={14} aria-hidden="true" /><label className="sr-only" htmlFor="cam-language">{t('Language')}</label><select id="cam-language" value={language} onChange={(event) => setLanguage(event.target.value as 'id' | 'en')}><option value="id" lang="id">ID</option><option value="en" lang="en">EN</option></select></div>;
}
