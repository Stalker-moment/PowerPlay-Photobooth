'use client';
import { memo, useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { BOOTH_STYLES, BoothStyleId, BoothLayout } from '../lib/photobooth/designs';
import BoothStylePreview from './BoothStylePreview';

type FrameFilter = 'all' | 'new' | 'a5' | 'powerplay' | 'Art' | 'Playful' | 'Editorial' | 'Minimal';

const NEW_STUDIO_STYLE_IDS = new Set<string>([
  'y2k-chrome',
  'holo-photocard',
  'coquette-bow',
  'matcha-cafe',
  'kodak-35mm',
  'elektro-blueprint',
  'vintage-gazette',
  'vinyl-groove',
  'comic-pop',
  'boarding-pass',
  'cherry-diner',
  'midnight-deco',
]);

export default memo(function BoothFramePicker({
  value,
  onChange,
  layout = 'a5-collage',
  allowedStyles,
  paginated = false,
  pageSize = 6,
}: {
  value: BoothStyleId;
  onChange: (id: BoothStyleId) => void;
  layout?: BoothLayout;
  allowedStyles?: string[] | null;
  paginated?: boolean;
  pageSize?: number;
}) {
  const [filter, setFilter] = useState<FrameFilter>('all');
  const [page, setPage] = useState(0);

  const activeStyles = useMemo(() => {
    if (!allowedStyles || allowedStyles.length === 0) return BOOTH_STYLES;
    const set = new Set(allowedStyles);
    const filtered = BOOTH_STYLES.filter((s) => set.has(s.id));
    return filtered.length > 0 ? filtered : BOOTH_STYLES;
  }, [allowedStyles]);

  const newStudioCount = useMemo(
    () => activeStyles.filter((s) => NEW_STUDIO_STYLE_IDS.has(s.id)).length,
    [activeStyles]
  );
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
      { id: 'new', label: `Baru (${newStudioCount})`, count: newStudioCount },
      { id: 'a5', label: `A5 PP (${a5Count})`, count: a5Count },
      { id: 'powerplay', label: `Betawi`, count: powerplayCount },
      { id: 'Art', label: `Art`, count: artCount },
      { id: 'Playful', label: 'Playful', count: playfulCount },
      { id: 'Editorial', label: 'Editorial', count: editorialCount },
      { id: 'Minimal', label: 'Minimal', count: minimalCount },
    ];
    return tabs.filter((t) => t.id === 'all' || (t.count > 0 && t.count < activeStyles.length));
  }, [activeStyles.length, newStudioCount, a5Count, powerplayCount, artCount, playfulCount, editorialCount, minimalCount]);

  const effectiveFilter: FrameFilter = filterTabs.some((t) => t.id === filter) ? filter : 'all';

  const visibleStyles = useMemo(() => {
    if (effectiveFilter === 'all') return activeStyles;
    if (effectiveFilter === 'new') return activeStyles.filter((s) => NEW_STUDIO_STYLE_IDS.has(s.id));
    if (effectiveFilter === 'a5') return activeStyles.filter((s) => s.id.startsWith('powerplay-a5-'));
    if (effectiveFilter === 'powerplay') return activeStyles.filter((s) => s.id.startsWith('powerplay-'));
    return activeStyles.filter((s) => s.category === effectiveFilter);
  }, [activeStyles, effectiveFilter]);

  const totalPages = paginated ? Math.max(1, Math.ceil(visibleStyles.length / pageSize)) : 1;
  const safePage = Math.min(page, totalPages - 1);

  useEffect(() => {
    setPage(0);
  }, [effectiveFilter]);

  const renderedStyles = useMemo(() => {
    if (!paginated) return visibleStyles;
    const start = safePage * pageSize;
    return visibleStyles.slice(start, start + pageSize);
  }, [paginated, visibleStyles, safePage, pageSize]);

  return (
    <div className={paginated ? 'flex flex-col gap-2 w-full h-full min-h-0' : 'space-y-3 w-full'}>
      {filterTabs.length > 1 && (
        <div className="flex flex-wrap items-center gap-1 shrink-0" role="tablist" aria-label="Filter kategori bingkai">
          {filterTabs.map((tab) => {
            const active = effectiveFilter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setFilter(tab.id)}
                className={`!min-h-[26px] px-2.5 py-0.5 rounded-full text-[10.5px] font-bold transition-colors cursor-pointer border-[1.5px] ${
                  active
                    ? 'bg-[#84254f] text-[#fff8dd] border-[#5b1c39] shadow-[1px_2px_0_#5b1c39]'
                    : 'bg-[#fffaf0] text-[#48625a] border-[#c5b694] hover:bg-[#f8e6b9] hover:text-[#17352f]'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      )}

      <div
        className={`booth-frame-picker ${paginated ? 'booth-frame-picker-fixed flex-1 min-h-0' : ''}`}
        aria-label="Bingkai / Frames"
      >
        {renderedStyles.map((style) => {
          const isNewStudio = NEW_STUDIO_STYLE_IDS.has(style.id);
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
              {isNewStudio && (
                <span className="booth-frame-betawi-tag !bg-[#d12730] !text-[#fff8dd] !border-[#8f1720]">
                  BARU
                </span>
              )}
              {!isNewStudio && isA5PowerPlay && (
                <span className="booth-frame-betawi-tag !bg-[#84254f] !text-[#fff8dd] !border-[#5b1c39]">
                  A5
                </span>
              )}
              {!isNewStudio && !isA5PowerPlay && isPowerPlay && <span className="booth-frame-betawi-tag">PP</span>}
              {!isNewStudio && !isPowerPlay && isArt && (
                <span className="booth-frame-betawi-tag !bg-[#174c48] !text-[#fff8dd] !border-[#0e3332]">ART</span>
              )}
              <BoothStylePreview styleId={style.id} layout={layout} title="PowerPlay 3.0" />
              <span className="booth-frame-name">{style.name}</span>
              <b aria-hidden="true">{value === style.id ? '✓' : ''}</b>
            </button>
          );
        })}
      </div>

      {paginated && totalPages > 1 && (
        <div className="flex items-center justify-between gap-2 pt-0.5 shrink-0">
          <button
            type="button"
            onClick={() => setPage((p) => (p - 1 + totalPages) % totalPages)}
            className="!min-h-[32px] px-3 py-1 rounded-xl border-[1.5px] border-[#c5b694] bg-white hover:bg-[#fff3d1] text-[#17352f] text-[11px] font-black inline-flex items-center gap-1 cursor-pointer"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
            <span>Sebelumnya</span>
          </button>
          <span className="text-[11px] font-mono font-black text-[#48625a]">
            Hal {safePage + 1} / {totalPages}
          </span>
          <button
            type="button"
            onClick={() => setPage((p) => (p + 1) % totalPages)}
            className="!min-h-[32px] px-3 py-1 rounded-xl border-[1.5px] border-[#c5b694] bg-white hover:bg-[#fff3d1] text-[#17352f] text-[11px] font-black inline-flex items-center gap-1 cursor-pointer"
          >
            <span>Lainnya</span>
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </div>
  );
});
