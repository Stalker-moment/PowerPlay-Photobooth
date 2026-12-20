import type { BoothLayout } from './designs';

/**
 * Print a rendered PNG photobooth sheet directly through the browser print dialog,
 * pre-configured for standard desktop A5 (148mm × 210mm) or 4R/strip photo paper.
 * Works with regular Canon/Epson/HP inkjet & laser printers without requiring
 * a dedicated thermal photobooth printer or borderless print capability.
 */
export function printImageViaBrowser(dataUrl: string, layout: BoothLayout, title = 'PowerPlay 3.0') {
  if (typeof window === 'undefined' || typeof document === 'undefined' || !dataUrl) return;

  const isA5 = layout === 'a5-collage' || layout === 'a5-grid-4';
  const isWide = layout === 'wide-3';
  const pageSize = isA5 ? 'A5 portrait' : isWide ? '6in 4in' : layout === '4-cut' ? '2in 6in' : '4in 6in';
  const sheetW = isA5 ? '148mm' : isWide ? '6in' : layout === '4-cut' ? '2in' : '4in';
  const sheetH = isA5 ? '210mm' : isWide ? '4in' : layout === '4-cut' ? '6in' : '6in';

  const iframe = document.createElement('iframe');
  iframe.setAttribute('aria-hidden', 'true');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '1px';
  iframe.style.height = '1px';
  iframe.style.border = '0';
  iframe.style.opacity = '0';
  document.body.appendChild(iframe);

  const doc = iframe.contentWindow?.document;
  if (!doc) {
    iframe.remove();
    return;
  }

  const safeTitle = title.replace(/[<>&"]/g, '');
  doc.open();
  doc.write(`<!doctype html>
<html lang="id">
<head>
<meta charset="utf-8" />
<title>${safeTitle}</title>
<style>
  @page {
    size: ${pageSize};
    margin: 0;
  }
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body {
    width: 100%;
    height: 100%;
    background: #ffffff;
    display: flex;
    align-items: center;
    justify-content: center;
    overflow: hidden;
  }
  img {
    display: block;
    width: 100%;
    height: 100%;
    max-width: ${sheetW};
    max-height: ${sheetH};
    object-fit: contain;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }
</style>
</head>
<body>
  <img id="sheet" alt="${safeTitle}" />
</body>
</html>`);
  doc.close();

  const img = doc.getElementById('sheet') as HTMLImageElement | null;
  if (!img) {
    iframe.remove();
    return;
  }

  const cleanup = () => {
    window.setTimeout(() => {
      try {
        iframe.remove();
      } catch {}
    }, 1500);
  };

  img.onload = () => {
    try {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
    } finally {
      cleanup();
    }
  };
  img.onerror = cleanup;
  img.src = dataUrl;
}
