import React, { useRef, useState } from 'react';
import type { PhotoMarking } from '../studio/trainingStore';

const PRESET_LABELS: Array<{ label: string; color: string }> = [
  { label: 'ياقة', color: '#0ea5e9' },
  { label: 'فتحة الرقبة', color: '#6366f1' },
  { label: 'كم', color: '#10b981' },
  { label: 'جيب', color: '#f59e0b' },
  { label: 'حزام', color: '#ec4899' },
  { label: 'وردة / زخرفة', color: '#a855f7' },
  { label: 'كسرة / زم', color: '#14b8a6' },
  { label: 'فتحة / شق', color: '#ef4444' },
  { label: 'كورسيه', color: '#8b5cf6' },
  { label: 'أزرار / سحاب', color: '#f97316' },
  { label: 'ذيل / حافة', color: '#06b6d4' },
];

export interface PhotoAnnotatorProps {
  imageUrl: string;
  markings: PhotoMarking[];
  onChange: (next: PhotoMarking[]) => void;
  compact?: boolean;
}

interface DraftRect {
  startX: number;
  startY: number;
  curX: number;
  curY: number;
}

function clampPct(v: number): number {
  return Math.max(0, Math.min(100, Math.round(v * 10) / 10));
}

export const PhotoAnnotator: React.FC<PhotoAnnotatorProps> = ({
  imageUrl,
  markings,
  onChange,
  compact = false,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [selectedPreset, setSelectedPreset] = useState(PRESET_LABELS[0]);
  const [customLabel, setCustomLabel] = useState('');
  const [draft, setDraft] = useState<DraftRect | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);

  const activeLabel = customLabel.trim() || selectedPreset.label;
  const activeColor = selectedPreset.color;

  const getRelPct = (clientX: number, clientY: number): { x: number; y: number } => {
    const el = containerRef.current;
    if (!el) return { x: 0, y: 0 };
    const rect = el.getBoundingClientRect();
    const x = ((clientX - rect.left) / Math.max(1, rect.width)) * 100;
    const y = ((clientY - rect.top) / Math.max(1, rect.height)) * 100;
    return { x: clampPct(x), y: clampPct(y) };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const pt = getRelPct(e.clientX, e.clientY);
    setDraft({ startX: pt.x, startY: pt.y, curX: pt.x, curY: pt.y });
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!draft) return;
    const pt = getRelPct(e.clientX, e.clientY);
    setDraft((prev) => (prev ? { ...prev, curX: pt.x, curY: pt.y } : null));
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!draft) return;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // Ignore if pointer capture already released
    }
    const xPct = clampPct(Math.min(draft.startX, draft.curX));
    const yPct = clampPct(Math.min(draft.startY, draft.curY));
    const wPct = clampPct(Math.abs(draft.curX - draft.startX));
    const hPct = clampPct(Math.abs(draft.curY - draft.startY));
    setDraft(null);

    if (wPct < 2.5 || hPct < 2.5) return;
    const newMarking: PhotoMarking = {
      id: `mk_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      label: activeLabel,
      color: activeColor,
      xPct,
      yPct,
      wPct,
      hPct,
    };
    onChange([...markings, newMarking]);
  };

  const handleDelete = (id: string) => {
    onChange(markings.filter((m) => m.id !== id));
    if (editingId === id) setEditingId(null);
  };

  const handleLabelChange = (id: string, label: string) => {
    onChange(markings.map((m) => (m.id === id ? { ...m, label } : m)));
  };

  const draftBox = draft
    ? {
        left: `${Math.min(draft.startX, draft.curX)}%`,
        top: `${Math.min(draft.startY, draft.curY)}%`,
        width: `${Math.abs(draft.curX - draft.startX)}%`,
        height: `${Math.abs(draft.curY - draft.startY)}%`,
      }
    : null;

  return (
    <div className="flex flex-col gap-2.5" dir="rtl">
      {/* Preset label pills + custom label input */}
      <div className="flex flex-col gap-1.5">
        <div className="flex flex-wrap gap-1.5">
          {PRESET_LABELS.map((p) => {
            const isActive = !customLabel.trim() && selectedPreset.label === p.label;
            return (
              <button
                key={p.label}
                type="button"
                onClick={() => {
                  setSelectedPreset(p);
                  setCustomLabel('');
                }}
                className={`px-2 py-0.5 rounded-full text-[11px] font-medium border transition-colors ${
                  isActive
                    ? 'text-white shadow-sm'
                    : 'bg-white/80 text-slate-700 border-slate-200 hover:bg-slate-100'
                }`}
                style={isActive ? { backgroundColor: p.color, borderColor: p.color } : undefined}
              >
                {p.label}
              </button>
            );
          })}
        </div>
        <div className="flex items-center gap-2">
          <input
            type="text"
            value={customLabel}
            onChange={(e) => setCustomLabel(e.target.value)}
            placeholder="أو اكتب تسمية مخصصة قبل السحب على الصورة..."
            className="flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-indigo-400"
          />
          {markings.length > 0 && (
            <button
              type="button"
              onClick={() => onChange([])}
              className="text-[11px] text-rose-600 hover:text-rose-700 font-medium px-2 py-1 rounded border border-rose-200 bg-rose-50"
            >
              مسح الكل ({markings.length})
            </button>
          )}
        </div>
      </div>

      {/* Interactive image canvas */}
      <div
        ref={containerRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={() => setDraft(null)}
        style={{ touchAction: 'none' }}
        className={`relative w-full overflow-hidden rounded-xl border border-slate-200 bg-slate-900/5 select-none cursor-crosshair ${
          compact ? 'max-h-64' : 'max-h-[420px]'
        } flex items-center justify-center`}
      >
        <img
          src={imageUrl}
          alt="Garment annotation canvas"
          draggable={false}
          className={`w-full h-auto object-contain pointer-events-none ${compact ? 'max-h-64' : 'max-h-[420px]'}`}
        />

        {/* Existing markings */}
        {markings.map((mk) => (
          <div
            key={mk.id}
            style={{
              left: `${mk.xPct}%`,
              top: `${mk.yPct}%`,
              width: `${mk.wPct}%`,
              height: `${mk.hPct}%`,
              borderColor: mk.color,
              backgroundColor: `${mk.color}22`,
            }}
            className="absolute border-2 rounded-sm pointer-events-none"
          >
            <span
              style={{ backgroundColor: mk.color }}
              className="absolute -top-5 right-0 px-1.5 py-0.5 rounded text-[10px] font-bold text-white whitespace-nowrap shadow"
            >
              {mk.label}
            </span>
          </div>
        ))}

        {/* Active drag rectangle */}
        {draftBox && (
          <div
            style={{
              ...draftBox,
              borderColor: activeColor,
              backgroundColor: `${activeColor}28`,
            }}
            className="absolute border-2 border-dashed rounded-sm pointer-events-none"
          />
        )}
      </div>

      {/* Markings list with inline edit & delete */}
      {markings.length > 0 && (
        <div className="flex flex-col gap-1 max-h-36 overflow-y-auto pr-0.5">
          {markings.map((mk) => (
            <div
              key={mk.id}
              className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs"
            >
              <div className="flex items-center gap-1.5 flex-1 min-w-0">
                <span
                  className="w-2.5 h-2.5 rounded-full shrink-0"
                  style={{ backgroundColor: mk.color }}
                />
                {editingId === mk.id ? (
                  <input
                    type="text"
                    value={mk.label}
                    autoFocus
                    onChange={(e) => handleLabelChange(mk.id, e.target.value)}
                    onBlur={() => setEditingId(null)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === 'Escape') setEditingId(null);
                    }}
                    className="flex-1 rounded border border-indigo-300 px-1.5 py-0.5 text-xs focus:outline-none"
                  />
                ) : (
                  <button
                    type="button"
                    onClick={() => setEditingId(mk.id)}
                    className="truncate text-right font-medium text-slate-800 hover:text-indigo-600"
                    title="اضغط للتعديل"
                  >
                    {mk.label}
                  </button>
                )}
                <span className="text-[10px] text-slate-400 shrink-0" dir="ltr">
                  {Math.round(mk.xPct)}%,{Math.round(mk.yPct)}% ({Math.round(mk.wPct)}×{Math.round(mk.hPct)}%)
                </span>
              </div>
              <button
                type="button"
                onClick={() => handleDelete(mk.id)}
                className="text-rose-500 hover:text-rose-700 text-xs font-bold px-1"
                title="حذف العلامة"
              >
                ×
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export default PhotoAnnotator;
