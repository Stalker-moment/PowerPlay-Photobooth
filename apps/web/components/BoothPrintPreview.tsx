'use client';

import { useEffect, useState } from 'react';
import { BoothLayout, BoothStyleId, getBoothLayout } from '../lib/photobooth/designs';
import { renderPhotoStrip } from '../lib/photobooth/render';

/** Uses the export renderer, including its crop, frame and exact print proportions. */
export default function BoothPrintPreview({ shots, layout, styleId, filter = 'normal', title = 'POWERPLAY 3.0', repeatSamples = false }: {
  shots: string[]; layout: BoothLayout; styleId: BoothStyleId; filter?: string; title?: string; repeatSamples?: boolean;
}) {
  const [url, setUrl] = useState('');
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let active = true;
    setFailed(false);
    renderPhotoStrip({ shots, layout, style: styleId, filter, title, preview: true, repeatSamples })
      .then(result => { if (active) setUrl(result.dataUrl); })
      .catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [shots, layout, styleId, filter, title, repeatSamples]);
  const format = getBoothLayout(layout);
  return <div className="booth-print-preview" aria-busy={!url && !failed}>
    {url && !failed ? <img src={url} alt="Print preview / Pratinjau cetak" width={format.width} height={format.height} />
      : <p role="status">{failed ? 'Preview unavailable / Pratinjau belum tersedia' : 'Menyiapkan preview… / Preparing preview…'}</p>}
  </div>;
}
