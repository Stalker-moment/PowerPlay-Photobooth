'use client';
import { memo, useMemo, useState } from 'react';
import { BOOTH_STYLES, BoothStyleId, BoothLayout } from '../lib/photobooth/designs';
import BoothStylePreview from './BoothStylePreview';

type FrameFilter = 'all' | 'a5' | 'powerplay' | 'Art' | 'Playful' | 'Editorial' | 'Minimal';

export default memo(function BoothFramePicker({
  value,
  onChange,
  layout = '4-cut',
  allowedStyles,
}: {
  value: BoothStyleId;
  onChange: (id: BoothStyleId) => void;
  layout?: BoothLayout;
  allowedStyles?: string[] | null;
}) {
  const [filter, setFilter] = useState<FrameFilter>('all');

  const activeStyles = useMemo(() => {
    if (!allowedStyles || allowedStyles.length === 0) return BOOTH_STYLES;
    const set = new Set(allowedStyles);
    const filtered = BOOTH_STYLES.filter((s) => set.has(s.id));
    return filtered.length > 0 ? filtered : BOOTH_STYLES;
  }, [allowedStyles]);

  const a5Count = useMemo(
    () => activeStyles.filter((s) => s.id.startsWith('powerplay-a5-')).length,
    [activeStyles]
  );
  const powerplayCount = useMemo(
    () => activeStyles.filter((s) => s.id.startsWith('powerplay-')).length,
    [activeStyles]
  );
  const artCount = useMemo(
    () => activeStyles.filter((s) => s.category === 'Art').length,
    [activeStyles]
  );
  const playfulCount = useMemo(() => activeStyles.filter((s) => s.category === 'Playful').length, [activeStyles]);
  const editorialCount = useMemo(() => activeStyles.filter((s) => s.category === 'Editorial').length, [activeStyles]);
  const minimalCount = useMemo(() => activeStyles.filter((s) => s.category === 'Minimal').length, [activeStyles]);

  const filterTabs = useMemo(() => {
    const tabs: { id: FrameFilter; label: string; count: number }[] = [
      { id: 'all', label: `Semua (${activeStyles.length})`, count: activeStyles.length },
      { id: 'a5', label: `A5 PowerPlay (${a5Count})`, count: a5Count },
      { id: 'powerplay', label: `PowerPlay 3.0 (${powerplayCount})`, count: powerplayCount },
      { id: 'Art', label: `Koleksi Art (${artCount})`, count: artCount },
      { id: 'Playful', label: 'Festival', count: playfulCount },
      { id: 'Editorial', label: 'Editorial', count: editorialCount },
      { id: 'Minimal', label: 'Minimal', count: minimalCount },
    ];
    return tabs.filter((t) => t.id === 'all' || (t.count > 0 && t.count < activeStyles.length));
  }, [activeStyles.length, a5Count, powerplayCount, artCount, playfulCount, editorialCount, minimalCount]);

  const effectiveFilter: FrameFilter = filterTabs.some((t) => t.id === filter) ? filter : 'all';

  const visibleStyles = useMemo(() => {
    if (effectiveFilter === 'all') return activeStyles;
    if (effectiveFilter === 'a5') return activeStyles.filter((s) => s.id.startsWith('powerplay-a5-'));
    if (effectiveFilter === 'powerplay') return activeStyles.filter((s) => s.id.startsWith('powerplay-'));
    return activeStyles.filter((s) => s.category === effectiveFilter);
  }, [activeStyles, effectiveFilter]);

  return (
    <div className="space-y-3 w-full">
      {filterTabs.length > 1 && (
        <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="Filter kategori bingkai">
          {filterTabs.map((tab) => {
            const active = effectiveFilter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setFilter(tab.id)}
                className={`!min-h-[32px] px-3 py-1 rounded-full text-[11px] font-bold transition-colors cursor-pointer border-[1.5px] ${
                  active
                    ? 'bg-[#84254f] text-[#fff8dd] border-[#5b1c39] shadow-[2px_2px_0_#5b1c39]'
                    : 'bg-[#fffaf0] text-[#48625a] border-[#c5b694] hover:bg-[#f8e6b9] hover:text-[#17352f]'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      )}

      <div className="booth-frame-picker" aria-label="Bingkai / Frames">
        {visibleStyles.map((style) => {
          const isA5PowerPlay = style.id.startsWith('powerplay-a5-');
          const isPowerPlay = style.id.startsWith('powerplay-');
          const isArt = style.category === 'Art';
          return (
            <button
              type="button"
              key={style.id}
              aria-pressed={value === style.id}
              onClick={() => onChange(style.id)}
              title={style.description}
            >
              {isA5PowerPlay && (
                <span className="booth-frame-betawi-tag !bg-[#84254f] !text-[#fff8dd] !border-[#5b1c39]">
                  A5 · PP 3.0
                </span>
              )}
              {!isA5PowerPlay && isPowerPlay && <span className="booth-frame-betawi-tag">PP 3.0</span>}
              {!isPowerPlay && isArt && (
                <span className="booth-frame-betawi-tag !bg-[#174c48] !text-[#fff8dd] !border-[#0e3332]">ART</span>
              )}
              <BoothStylePreview styleId={style.id} layout={layout} title="PowerPlay 3.0" />
              <span className="booth-frame-name">{style.name}</span>
              <b aria-hidden="true">{value === style.id ? '✓' : ''}</b>
            </button>
          );
        })}
      </div>
    </div>
  );
});
