import { isA5Layout, type BoothLayout } from './designs';

/**
 * Rotate a portrait A5 dataUrl 90° so it fits the exact bottom half of an A4 Portrait sheet
 * (210mm × 148.5mm = exact A5 size!) cleanly without CSS transform clipping in Chrome print.
 */
function rotatePortraitForA4BottomHalf(dataUrl: string): Promise<string> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      if (img.naturalWidth >= img.naturalHeight) {
        resolve(dataUrl);
        return;
      }
      try {
        const canvas = document.createElement('canvas');
        canvas.width = img.naturalHeight;
        canvas.height = img.naturalWidth;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(dataUrl);
          return;
        }
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.translate(canvas.width / 2, canvas.height / 2);
        ctx.rotate(-Math.PI / 2);
        ctx.drawImage(img, -img.naturalWidth / 2, -img.naturalHeight / 2);
        resolve(canvas.toDataURL('image/png'));
      } catch {
        resolve(dataUrl);
      }
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });
}

/**
 * Print a rendered PNG photobooth sheet directly through the browser print dialog.
 * For A5 layouts on standard A4 photo paper: prints 2 identical A5 copies side-by-side
 * (left & right on A4 landscape, 148.5mm × 210mm each) so cutting A4 straight down the
 * middle immediately produces 2 full-size A5 prints!
 */
export function printImageViaBrowser(dataUrl: string, layout: BoothLayout, title = 'PowerPlay 3.0') {
  if (typeof window === 'undefined' || typeof document === 'undefined' || !dataUrl) return;

  const isA5 = isA5Layout(layout);
  const isWide = layout === 'wide-3';
  const pageSize = isA5 ? 'A4 landscape' : isWide ? '6in 4in' : layout === '4-cut' ? '2in 6in' : '4in 6in';
  const sheetW = isA5 ? '148.5mm' : isWide ? '6in' : layout === '4-cut' ? '2in' : '4in';
  const sheetH = isA5 ? '210mm' : isWide ? '4in' : layout === '4-cut' ? '6in' : '6in';

  const preparePromise = Promise.resolve(dataUrl);

  void preparePromise.then((readySrc) => {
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
    overflow: hidden;
  }
  ${
    isA5
      ? `.a4-duo {
    width: 297mm;
    height: 210mm;
    max-width: 100vw;
    max-height: 100vh;
    display: grid;
    grid-template-columns: 1fr 1fr;
    align-items: center;
    justify-items: center;
  }
  .a4-half {
    width: 100%;
    height: 100%;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 3mm;
  }
  .a4-half img {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: contain;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }`
      : `body {
    display: flex;
    align-items: center;
    justify-content: center;
  }
  img {
    display: block;
    width: ${sheetW};
    height: ${sheetH};
    max-width: 100%;
    max-height: ${sheetH};
    object-fit: contain;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }`
  }
</style>
</head>
<body>
  ${
    isA5
      ? `<div class="a4-duo">
    <div class="a4-half"><img id="sheet-left" alt="${safeTitle}" /></div>
    <div class="a4-half"><img id="sheet-right" alt="${safeTitle}" /></div>
  </div>`
      : `<img id="sheet" alt="${safeTitle}" />`
  }
</body>
</html>`);
    doc.close();

    const imgs = isA5
      ? [
          doc.getElementById('sheet-left') as HTMLImageElement | null,
          doc.getElementById('sheet-right') as HTMLImageElement | null,
        ].filter((el): el is HTMLImageElement => Boolean(el))
      : ([doc.getElementById('sheet') as HTMLImageElement | null].filter(Boolean) as HTMLImageElement[]);

    if (imgs.length === 0) {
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

    let loadedCount = 0;
    let triggered = false;
    const onDone = () => {
      loadedCount += 1;
      if (!triggered && loadedCount >= imgs.length) {
        triggered = true;
        try {
          iframe.contentWindow?.focus();
          iframe.contentWindow?.print();
        } finally {
          cleanup();
        }
      }
    };

    for (const img of imgs) {
      img.onload = onDone;
      img.onerror = cleanup;
      img.src = readySrc;
    }
  });
}
