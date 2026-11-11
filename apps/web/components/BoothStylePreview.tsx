'use client';
import { useEffect, useState } from 'react';
import { BoothLayout, BoothStyleId } from '../lib/photobooth/designs';
import { renderPhotoStrip } from '../lib/photobooth/render';

export default function BoothStylePreview({ styleId, layout = '4-cut', title = 'Our kind of memories', className = '' }: { styleId: BoothStyleId; layout?: BoothLayout; title?: string; className?: string }) {
  const [url, setUrl] = useState('');
  useEffect(() => {
    let cancelled = false;
    renderPhotoStrip({ shots: Array(4).fill('/photos/studio/portrait.jpg'), style: styleId, layout, title, date: '06 NOV 2026', preview: true }).then((result) => { if (!cancelled) setUrl(result.dataUrl); }).catch(() => {});
    return () => { cancelled = true; };
  }, [styleId, layout, title]);
  return <div className={`booth-style-preview ${className}`}>{url ? <img src={url} alt="" draggable={false} /> : <span className="booth-preview-loading" aria-hidden="true" />}</div>;
}
