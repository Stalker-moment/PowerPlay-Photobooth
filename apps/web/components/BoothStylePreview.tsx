'use client';
import { useEffect, useState } from 'react';
import { BoothLayout, BoothStyleId } from '../lib/photobooth/designs';
import { renderPhotoStrip } from '../lib/photobooth/render';

const previewCache = new Map<string, string>();

export default function BoothStylePreview({
  styleId,
  layout = '4-cut',
  title = 'POWERPLAY 3.0',
  className = '',
}: {
  styleId: BoothStyleId;
  layout?: BoothLayout;
  title?: string;
  className?: string;
}) {
  const cacheKey = `${styleId}:${layout}:${title}`;
  const [url, setUrl] = useState(() => previewCache.get(cacheKey) || '');

  useEffect(() => {
    const cached = previewCache.get(cacheKey);
    if (cached) {
      setUrl(cached);
      return;
    }
    let cancelled = false;
    renderPhotoStrip({
      shots: [
        '/photos/studio/gathering.jpg?v=20261217',
        '/photos/studio/friends.jpg?v=20261217',
        '/photos/studio/portrait.jpg?v=20261217',
        '/photos/studio/night.jpg?v=20261217',
        '/photos/studio/stage.jpg?v=20261217',
      ],
      style: styleId,
      layout,
      title,
      preview: true,
      previewWidth: 140,
      repeatSamples: true,
    })
      .then((result) => {
        previewCache.set(cacheKey, result.dataUrl);
        if (!cancelled) setUrl(result.dataUrl);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [cacheKey, styleId, layout, title]);

  return (
    <div className={`booth-style-preview ${className}`}>
      {url ? (
        <img src={url} alt="" draggable={false} />
      ) : (
        <span className="booth-preview-loading" aria-hidden="true" />
      )}
    </div>
  );
}
