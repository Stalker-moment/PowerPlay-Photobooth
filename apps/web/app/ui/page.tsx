'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Download, Maximize2, Printer, X } from 'lucide-react';
import { useLanguage } from '../../components/LanguageProvider';
import LanguageSwitcher from '../../components/LanguageSwitcher';
import BoothFramePicker from '../../components/BoothFramePicker';
import BoothPrintPreview from '../../components/BoothPrintPreview';
import {
  BOOTH_LAYOUTS,
  BOOTH_STYLES,
  BoothLayout,
  BoothStyleId,
  getBoothLayout,
  getBoothStyle,
} from '../../lib/photobooth/designs';
import { renderPhotoStrip } from '../../lib/photobooth/render';
import { printImageViaBrowser } from '../../lib/photobooth/printA5';
import '../photobooth/studio.css';
import '../photobooth/terminal.css';

const samples = [
  '/photos/studio/gathering.jpg?v=20261217',
  '/photos/studio/friends.jpg?v=20261217',
  '/photos/studio/portrait.jpg?v=20261217',
  '/photos/studio/night.jpg?v=20261217',
  '/photos/studio/stage.jpg?v=20261217',
];

export default function FrameGallery() {
  const { language } = useLanguage();
  const isId = language === 'id';
  const [layout, setLayout] = useState<BoothLayout>('a5-collage');
  const [style, setStyle] = useState<BoothStyleId>('powerplay-a5-sunburst');
  const [caption, setCaption] = useState('PowerPlay 3.0');
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [exporting, setExporting] = useState(false);

  const format = getBoothLayout(layout);
  const currentStyle = getBoothStyle(style);

  useEffect(() => {
    if (!lightboxOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLightboxOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [lightboxOpen]);

  async function handleExport(action: 'print' | 'download') {
    if (exporting) return;
    setExporting(true);
    try {
      const rendered = await renderPhotoStrip({
        shots: samples.slice(0, format.shots),
        layout,
        style,
        title: caption,
        preview: false,
        repeatSamples: true,
      });
      if (action === 'print') {
        printImageViaBrowser(rendered.dataUrl, layout, `${caption || 'PowerPlay 3.0'} (${format.name})`);
      } else {
        const a = document.createElement('a');
        a.href = rendered.dataUrl;
        a.download = `powerplay-${layout}-${style}.png`;
        a.click();
      }
    } finally {
      setExporting(false);
    }
  }

  return (
    <div className="frame-gallery">
      <header>
        <Link href="/photobooth">
          ← {isId ? 'Kembali ke bilik foto' : 'Back to photo booth'}
        </Link>
        <LanguageSwitcher />
      </header>
      <main>
        <section className="frame-gallery-copy">
          <img src="/event/powerplay-logo.png" alt="PowerPlay 3.0" width="200" />
          <span className="pp-eyebrow">
            <span className="pp-spark !w-3.5 !h-3.5" aria-hidden="true" />
            TEKNIK ELEKTRO UNS · {BOOTH_STYLES.length} BINGKAI STUDIO
          </span>
          <h1>
            {isId ? 'Satu gaya.\nSatu cerita.' : 'Little keepsakes.\nBig memories.'}
          </h1>
          <p>
            {isId
              ? 'Tersedia format kertas A5 (148×210 mm) berdesain kolase PowerPlay 3.0 dengan tepi memudar ke putih — dirancang khusus agar tetap natural saat dicetak di printer biasa (non-borderless).'
              : 'Includes A5 poster collage (148×210 mm) with feathered white edges engineered to look seamless on standard non-borderless office printers.'}
          </p>
          <fieldset>
            <legend>01 / {isId ? 'Ukuran kertas & tata letak' : 'Paper & Layout'}</legend>
            <div className="frame-gallery-options">
              {BOOTH_LAYOUTS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  aria-pressed={layout === item.id}
                  onClick={() => setLayout(item.id)}
                >
                  <span>{item.name}</span>
                  <small>
                    {item.shots} {isId ? 'foto' : 'photos'}
                    {item.paperSize ? ` · ${item.paperSize}` : ''}
                  </small>
                </button>
              ))}
            </div>
          </fieldset>
          <fieldset>
            <legend>
              02 / {isId ? 'Bingkai' : 'Frame'} ({BOOTH_STYLES.length})
            </legend>
            <BoothFramePicker layout={layout} value={style} onChange={setStyle} />
          </fieldset>
          <label className="frame-gallery-caption" htmlFor="frame-caption">
            03 / {isId ? 'Tulis ceritanya' : 'Your caption'}
            <input
              id="frame-caption"
              name="frame-caption"
              value={caption}
              onChange={(e) => setCaption(e.target.value)}
              maxLength={30}
            />
          </label>
          <div className="flex flex-wrap items-center gap-3">
            <Link href="/photobooth" className="pp-primary">
              {isId ? 'Yuk, masuk bilik foto →' : 'Let’s take photos →'}
            </Link>
            <Link href="/help" className="text-sm font-bold text-[#84254f] hover:underline underline-offset-4">
              {isId ? 'Baca panduan penggunaan' : 'Read the guide'}
            </Link>
          </div>
        </section>

        <section
          className="frame-gallery-print"
          aria-label={isId ? 'Contoh hasil cetak' : 'Sample print'}
        >
          <div className="flex flex-wrap items-center justify-between gap-2 w-full">
            <span className="pp-eyebrow !text-xs">
              {currentStyle.name.toUpperCase()} · {format.paperSize || format.name.toUpperCase()}
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={exporting}
                onClick={() => void handleExport('print')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#84254f] border-[1.5px] border-[#5b1c39] text-[#fff8dd] text-xs font-bold hover:bg-[#9b305c] transition-colors cursor-pointer disabled:opacity-60"
                title={isId ? 'Cetak uji di printer biasa ukuran A5' : 'Test print on standard A5 printer'}
              >
                <Printer className="w-3.5 h-3.5" />
                <span>{exporting ? 'Menyiapkan…' : isId ? 'Uji Cetak' : 'Test Print'}</span>
              </button>
              <button
                type="button"
                disabled={exporting}
                onClick={() => void handleExport('download')}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-[#fffaf0] border-[1.5px] border-[#9e8863] text-[#17352f] text-xs font-bold hover:bg-[#f5e2b5] transition-colors cursor-pointer disabled:opacity-60"
                title={isId ? 'Unduh PNG resolusi cetak 300 DPI' : 'Download 300 DPI PNG'}
              >
                <Download className="w-3.5 h-3.5 text-[#84254f]" />
                <span>PNG</span>
              </button>
              <button
                type="button"
                onClick={() => setLightboxOpen(true)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-[#fffaf0] border-[1.5px] border-[#9e8863] text-[#17352f] text-xs font-bold hover:bg-[#f5e2b5] transition-colors cursor-pointer"
              >
                <Maximize2 className="w-3.5 h-3.5 text-[#174c48]" />
                <span>{isId ? 'Perbesar' : 'Zoom'}</span>
              </button>
            </div>
          </div>

          <div
            className="flex-1 min-h-0 h-full w-full overflow-hidden flex items-center justify-center cursor-zoom-in"
            onClick={() => setLightboxOpen(true)}
          >
            <BoothPrintPreview shots={samples} layout={layout} styleId={style} title={caption} repeatSamples />
          </div>

          <p>
            {format.width} × {format.height} px (300 DPI{layout === 'a5-collage' ? ' · Tepi pudar putih ramah printer biasa' : ''}) · {currentStyle.description}
          </p>
        </section>
      </main>

      {lightboxOpen && (
        <div
          className="fixed inset-0 z-50 bg-[#102624]/90 backdrop-blur-md flex flex-col items-center justify-center p-4 sm:p-8"
          onClick={() => setLightboxOpen(false)}
          role="dialog"
          aria-modal="true"
        >
          <div
            className="relative max-w-3xl w-full max-h-[90vh] flex flex-col items-center gap-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-full flex items-center justify-between text-[#fff6d1]">
              <div>
                <p className="text-xs font-mono uppercase tracking-wider text-[#f7c65b]">
                  {format.name} · {format.paperSize || `${format.width}×${format.height}px`}
                </p>
                <h2 className="font-display text-2xl">{currentStyle.name}</h2>
              </div>
              <button
                type="button"
                onClick={() => setLightboxOpen(false)}
                className="cam-icon-button p-2 rounded-md bg-[#fff5d1]/15 hover:bg-[#fff5d1]/25 text-[#fff6d1] cursor-pointer"
                aria-label="Tutup pratinjau"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="h-[74vh] w-full flex items-center justify-center">
              <BoothPrintPreview shots={samples} layout={layout} styleId={style} title={caption} repeatSamples />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
