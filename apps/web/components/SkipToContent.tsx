'use client';
import { useLanguage } from './LanguageProvider';
export default function SkipToContent() {
  const { language } = useLanguage();
  return <a className="pp-skip-link" href="#main-content" onClick={event => {
    const main = document.querySelector('main') || document.querySelector('h1');
    if (main instanceof HTMLElement) { event.preventDefault(); main.tabIndex = -1; main.focus(); main.scrollIntoView({ block: 'start' }); }
  }}>{language === 'id' ? 'Lewati ke konten' : 'Skip to content'}</a>;
}
