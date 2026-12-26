import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { PhotoMarking } from '../studio/trainingStore';

const PRESET_LABELS: Array<{ label: string; color: string }> = [
  { label: 'ياقة', color: '#0284c7' },
  { label: 'فتحة الرقبة', color: '#4f46e5' },
  { label: 'صدر', color: '#ea580c' },
  { label: 'كم أيمن', color: '#16a34a' },
  { label: 'كم أيسر', color: '#0d9488' },
  { label: 'تنورة', color: '#9333ea' },
  { label: 'كورسيه', color: '#dc2626' },
  { label: 'خصر / حزام', color: '#db2777' },
  { label: 'ذيل / حافة', color: '#d97706' },
  { label: 'جيب', color: '#65a30d' },
  { label: 'أزرار / سحاب', color: '#475569' },
  { label: 'وردة / زخرفة', color: '#c026d3' },
  { label: 'كسرة / زم', color: '#0891b2' },
  { label: 'فتحة / شق', color: '#e11d48' },
];

type ToolMode = 'rect' | 'polygon' | 'point' | 'select';

export interface PhotoAnnotatorProps {
  imageUrl: string;
  markings: PhotoMarking[];
  onChange: (next: PhotoMarking[]) => void;
  onSelectMarking?: (marking: PhotoMarking | null) => void;
  compact?: boolean;
}

interface DraftRect {
  startX: number;
  startY: number;
  curX: number;
  curY: number;
}

interface DragMoveState {
  kind: 'move' | 'resize';
  id: string;
  startX: number;
  startY: number;
  moved: boolean;
  orig: PhotoMarking;
  snapshotBeforeDrag: PhotoMarking[];
}

function clampPct(v: number): number {
  return Math.max(0, Math.min(100, Math.round(v * 10) / 10));
}

function simplifyPoints(
  pts: Array<{ xPct: number; yPct: number }>,
  minDist = 1.6,
): Array<{ xPct: number; yPct: number }> {
  if (pts.length <= 2) return pts;
  const out: Array<{ xPct: number; yPct: number }> = [pts[0]];
  for (let i = 1; i < pts.length; i++) {
    const prev = out[out.length - 1];
    const cur = pts[i];
    if (Math.hypot(cur.xPct - prev.xPct, cur.yPct - prev.yPct) >= minDist) {
      out.push(cur);
    }
  }
  if (out.length > 48) {
    const step = Math.ceil(out.length / 48);
    return out.filter((_, idx) => idx % step === 0 || idx === out.length - 1);
  }
  return out;
}

function getShape(mk: PhotoMarking): 'rect' | 'polygon' | 'point' {
  if (mk.shape === 'polygon' && Array.isArray(mk.points) && mk.points.length >= 2) return 'polygon';
  if (mk.shape === 'point') return 'point';
  return 'rect';
}

function isEditableElement(el: EventTarget | null): boolean {
  if (!el || !(el instanceof HTMLElement)) return false;
  const tag = el.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable;
}

export const PhotoAnnotator: React.FC<PhotoAnnotatorProps> = ({
  imageUrl,
  markings,
  onChange,
  onSelectMarking,
  compact = false,
}) => {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const [mode, setMode] = useState<ToolMode>('rect');
  const [zoom, setZoom] = useState<number>(1);
  const [selectedPreset, setSelectedPreset] = useState(PRESET_LABELS[0]);
  const [customLabel, setCustomLabel] = useState('');
  const [draftRect, setDraftRect] = useState<DraftRect | null>(null);
  const [draftPoly, setDraftPoly] = useState<Array<{ xPct: number; yPct: number }>>([]);
  const [dragState, setDragState] = useState<DragMoveState | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const onSelectMarkingRef = useRef(onSelectMarking);
  onSelectMarkingRef.current = onSelectMarking;

  useEffect(() => {
    if (!onSelectMarkingRef.current) return;
    const found = selectedId ? markings.find((m) => m.id === selectedId) || null : null;
    onSelectMarkingRef.current(found);
  }, [selectedId, markings]);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [popoverId, setPopoverId] = useState<string | null>(null);
  const [popoverLabel, setPopoverLabel] = useState('');
  const [popoverColor, setPopoverColor] = useState(PRESET_LABELS[0].color);
  const [history, setHistory] = useState<PhotoMarking[][]>([]);

  const activeLabel = customLabel.trim() || selectedPreset.label;
  const activeColor = selectedPreset.color;

  const commitChange = useCallback(
    (next: PhotoMarking[], snapshot?: PhotoMarking[]) => {
      setHistory((prev) => [...prev.slice(-39), snapshot ?? markings]);
      onChange(next);
    },
    [markings, onChange],
  );

  const handleUndo = useCallback(() => {
    setHistory((h) => {
      if (h.length === 0) return h;
      const prev = h[h.length - 1];
      onChange(prev);
      setPopoverId(null);
      return h.slice(0, -1);
    });
  }, [onChange]);

  // Global Ctrl+Z / Cmd+Z undo listener (only when not focused in an editable control)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.shiftKey || e.key.toLowerCase() !== 'z') return;
      if (isEditableElement(e.target) || isEditableElement(document.activeElement)) return;
      if (history.length === 0) return;
      e.preventDefault();
      handleUndo();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [history.length, handleUndo]);

  const openPopoverFor = useCallback((mk: PhotoMarking) => {
    setSelectedId(mk.id);
    setPopoverId(mk.id);
    setPopoverLabel(mk.label);
    setPopoverColor(mk.color);
  }, []);

  const commitPopover = useCallback(() => {
    if (!popoverId) return;
    const target = markings.find((m) => m.id === popoverId);
    if (target) {
      const nextLabel = popoverLabel.trim() || target.label;
      if (nextLabel !== target.label || popoverColor !== target.color) {
        commitChange(
          markings.map((m) =>
            m.id === popoverId ? { ...m, label: nextLabel, color: popoverColor } : m,
          ),
        );
      }
    }
    setPopoverId(null);
  }, [popoverId, popoverLabel, popoverColor, markings, commitChange]);

  const getRelPct = (clientX: number, clientY: number): { xPct: number; yPct: number } => {
    const el = stageRef.current;
    if (!el) return { xPct: 0, yPct: 0 };
    const rect = el.getBoundingClientRect();
    const xPct = clampPct(((clientX - rect.left) / Math.max(1, rect.width)) * 100);
    const yPct = clampPct(((clientY - rect.top) / Math.max(1, rect.height)) * 100);
    return { xPct, yPct };
  };

  const handleStagePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    if (mode === 'select') {
      setSelectedId(null);
      setPopoverId(null);
      return;
    }
    setPopoverId(null);
    const pt = getRelPct(e.clientX, e.clientY);

    if (mode === 'point') {
      const newMarking: PhotoMarking = {
        id: `mk_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
        label: activeLabel,
        color: activeColor,
        shape: 'point',
        xPct: pt.xPct,
        yPct: pt.yPct,
        wPct: 0,
        hPct: 0,
      };
      commitChange([...markings, newMarking]);
      openPopoverFor(newMarking);
      return;
    }

    e.currentTarget.setPointerCapture(e.pointerId);
    if (mode === 'rect') {
      setDraftRect({ startX: pt.xPct, startY: pt.yPct, curX: pt.xPct, curY: pt.yPct });
    } else if (mode === 'polygon') {
      setDraftPoly([pt]);
    }
  };

  const handleStagePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragState) {
      const pt = getRelPct(e.clientX, e.clientY);
      const dx = pt.xPct - dragState.startX;
      const dy = pt.yPct - dragState.startY;
      if (!dragState.moved && Math.hypot(dx, dy) < 0.6) return;
      if (!dragState.moved) {
        setDragState((prev) => (prev ? { ...prev, moved: true } : null));
      }
      const orig = dragState.orig;
      const shape = getShape(orig);

      const updated = markings.map((m) => {
        if (m.id !== dragState.id) return m;
        if (dragState.kind === 'resize' && shape === 'rect') {
          const nextW = clampPct(Math.max(2.5, Math.min(100 - orig.xPct, orig.wPct + dx)));
          const nextH = clampPct(Math.max(2.5, Math.min(100 - orig.yPct, orig.hPct + dy)));
          return { ...m, wPct: nextW, hPct: nextH };
        }
        if (shape === 'polygon' && orig.points) {
          const movedPts = orig.points.map((p) => ({
            xPct: clampPct(p.xPct + dx),
            yPct: clampPct(p.yPct + dy),
          }));
          const xs = movedPts.map((p) => p.xPct);
          const ys = movedPts.map((p) => p.yPct);
          const minX = Math.min(...xs);
          const minY = Math.min(...ys);
          return {
            ...m,
            points: movedPts,
            xPct: clampPct(minX),
            yPct: clampPct(minY),
            wPct: clampPct(Math.max(...xs) - minX),
            hPct: clampPct(Math.max(...ys) - minY),
          };
        }
        const maxX = shape === 'rect' ? 100 - orig.wPct : 100;
        const maxY = shape === 'rect' ? 100 - orig.hPct : 100;
        return {
          ...m,
          xPct: clampPct(Math.max(0, Math.min(maxX, orig.xPct + dx))),
          yPct: clampPct(Math.max(0, Math.min(maxY, orig.yPct + dy))),
        };
      });
      onChange(updated);
      return;
    }

    if (draftRect) {
      const pt = getRelPct(e.clientX, e.clientY);
      setDraftRect((prev) => (prev ? { ...prev, curX: pt.xPct, curY: pt.yPct } : null));
    } else if (draftPoly.length > 0) {
      const pt = getRelPct(e.clientX, e.clientY);
      setDraftPoly((prev) => {
        const last = prev[prev.length - 1];
        if (last && Math.hypot(pt.xPct - last.xPct, pt.yPct - last.yPct) < 0.8) return prev;
        return [...prev, pt];
      });
    }
  };

  const handleStagePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragState) {
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // ignore
      }
      if (dragState.moved) {
        setHistory((prev) => [...prev.slice(-39), dragState.snapshotBeforeDrag]);
      } else {
        const currentMk = markings.find((m) => m.id === dragState.id);
        if (currentMk) openPopoverFor(currentMk);
      }
      setDragState(null);
      return;
    }

    if (draftRect) {
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // ignore
      }
      const xPct = clampPct(Math.min(draftRect.startX, draftRect.curX));
      const yPct = clampPct(Math.min(draftRect.startY, draftRect.curY));
      const wPct = clampPct(Math.abs(draftRect.curX - draftRect.startX));
      const hPct = clampPct(Math.abs(draftRect.curY - draftRect.startY));
      setDraftRect(null);
      if (wPct < 2.2 || hPct < 2.2) return;
      const newMarking: PhotoMarking = {
        id: `mk_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
        label: activeLabel,
        color: activeColor,
        shape: 'rect',
        xPct,
        yPct,
        wPct,
        hPct,
      };
      commitChange([...markings, newMarking]);
      openPopoverFor(newMarking);
      return;
    }

    if (draftPoly.length > 0) {
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // ignore
      }
      const simplified = simplifyPoints(draftPoly, 1.6);
      setDraftPoly([]);
      if (simplified.length < 3) return;
      const xs = simplified.map((p) => p.xPct);
      const ys = simplified.map((p) => p.yPct);
      const minX = Math.min(...xs);
      const minY = Math.min(...ys);
      const wPct = clampPct(Math.max(...xs) - minX);
      const hPct = clampPct(Math.max(...ys) - minY);
      if (wPct < 2 && hPct < 2) return;
      const newMarking: PhotoMarking = {
        id: `mk_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
        label: activeLabel,
        color: activeColor,
        shape: 'polygon',
        points: simplified,
        xPct: clampPct(minX),
        yPct: clampPct(minY),
        wPct,
        hPct,
      };
      commitChange([...markings, newMarking]);
      openPopoverFor(newMarking);
    }
  };

  const startMoveOrResize = (
    e: React.PointerEvent,
    mk: PhotoMarking,
    kind: 'move' | 'resize',
  ) => {
    e.stopPropagation();
    if (mode !== 'select') {
      openPopoverFor(mk);
      return;
    }
    const pt = getRelPct(e.clientX, e.clientY);
    setSelectedId(mk.id);
    setPopoverId(null);
    setDragState({
      kind,
      id: mk.id,
      startX: pt.xPct,
      startY: pt.yPct,
      moved: false,
      orig: { ...mk, points: mk.points ? mk.points.map((p) => ({ ...p })) : undefined },
      snapshotBeforeDrag: markings,
    });
    if (stageRef.current) {
      try {
        stageRef.current.setPointerCapture(e.pointerId);
      } catch {
        // ignore
      }
    }
  };

  const handleDelete = (id: string) => {
    commitChange(markings.filter((m) => m.id !== id));
    if (editingId === id) setEditingId(null);
    if (selectedId === id) setSelectedId(null);
    if (popoverId === id) setPopoverId(null);
  };

  const handleListRenameCommit = (id: string, nextLabel: string) => {
    const target = markings.find((m) => m.id === id);
    if (target && nextLabel.trim() && nextLabel.trim() !== target.label) {
      commitChange(markings.map((m) => (m.id === id ? { ...m, label: nextLabel.trim() } : m)));
    }
    setEditingId(null);
  };

  const modeButtons: Array<{ id: ToolMode; label: string }> = [
    { id: 'rect', label: 'مربع' },
    { id: 'polygon', label: 'تحديد حر' },
    { id: 'point', label: 'نقطة / سهم' },
    { id: 'select', label: 'تحديد وتعديل' },
  ];

  const draftBox = draftRect
    ? {
        x: Math.min(draftRect.startX, draftRect.curX),
        y: Math.min(draftRect.startY, draftRect.curY),
        w: Math.abs(draftRect.curX - draftRect.startX),
        h: Math.abs(draftRect.curY - draftRect.startY),
      }
    : null;

  const popoverMarking = popoverId ? markings.find((m) => m.id === popoverId) || null : null;

  return (
    <div className="flex flex-col gap-2" dir="rtl">
      {/* Compact Mode + Zoom + Separated Undo & Clear Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-1.5 bg-slate-100/90 border border-slate-200 rounded-lg p-1.5">
        <div className="flex flex-wrap items-center gap-1">
          {modeButtons.map((b) => (
            <button
              key={b.id}
              type="button"
              onClick={() => setMode(b.id)}
              className={`px-2 py-1 rounded-md text-[11px] font-semibold transition-colors ${
                mode === b.id
                  ? 'bg-indigo-600 text-white shadow-xs'
                  : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-50'
              }`}
            >
              {b.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1" dir="ltr">
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(1, Math.round((z - 0.25) * 100) / 100))}
            className="w-6 h-6 rounded bg-white border border-slate-200 text-xs font-bold text-slate-700 hover:bg-slate-50"
            title="تصغير"
          >
            -
          </button>
          <button
            type="button"
            onClick={() => setZoom(1)}
            className="px-1.5 h-6 rounded bg-white border border-slate-200 text-[10px] font-bold text-slate-700 hover:bg-slate-50"
            title="إعادة التكبير"
          >
            {Math.round(zoom * 100)}%
          </button>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(3, Math.round((z + 0.25) * 100) / 100))}
            className="w-6 h-6 rounded bg-white border border-slate-200 text-xs font-bold text-slate-700 hover:bg-slate-50"
            title="تكبير"
          >
            +
          </button>

          <span className="mx-1 h-4 w-px bg-slate-300" aria-hidden="true" />

          <button
            type="button"
            disabled={history.length === 0}
            onClick={handleUndo}
            className="px-2 h-6 rounded bg-white border border-slate-200 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40"
            title="تراجع عن آخر تعديل (Ctrl+Z)"
          >
            تراجع
          </button>

          {markings.length > 0 && (
            <>
              <span className="mx-1.5 h-4 w-px bg-slate-300" aria-hidden="true" />
              <button
                type="button"
                onClick={() => {
                  setPopoverId(null);
                  commitChange([]);
                }}
                className="px-2 h-6 rounded bg-rose-50 border border-rose-200 text-[11px] font-semibold text-rose-600 hover:bg-rose-100"
              >
                مسح الكل
              </button>
            </>
          )}
        </div>
      </div>

      {/* Preset label pills + custom label input */}
      <div className="flex flex-col gap-1.5">
        <div className="flex flex-wrap gap-1">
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
                    ? 'text-white shadow-xs'
                    : 'bg-white/90 text-slate-700 border-slate-200 hover:bg-slate-100'
                }`}
                style={isActive ? { backgroundColor: p.color, borderColor: p.color } : undefined}
              >
                {p.label}
              </button>
            );
          })}
        </div>
        <input
          type="text"
          value={customLabel}
          onChange={(e) => setCustomLabel(e.target.value)}
          placeholder="أو اكتب تسمية مخصصة قبل التحديد على الصورة..."
          className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-indigo-400"
        />
      </div>

      {/* Scrollable Zoomable Interactive Image + SVG Stage */}
      <div
        className={`w-full overflow-auto rounded-xl border border-slate-200 bg-slate-900/5 ${
          compact ? 'max-h-64' : 'max-h-[430px]'
        }`}
      >
        <div
          ref={stageRef}
          onPointerDown={handleStagePointerDown}
          onPointerMove={handleStagePointerMove}
          onPointerUp={handleStagePointerUp}
          onPointerCancel={() => {
            setDraftRect(null);
            setDraftPoly([]);
            setDragState(null);
          }}
          style={{
            width: `${zoom * 100}%`,
            touchAction: 'none',
          }}
          className={`relative mx-auto select-none ${
            mode === 'select' ? 'cursor-default' : 'cursor-crosshair'
          }`}
        >
          <img
            src={imageUrl}
            alt="Garment annotation canvas"
            draggable={false}
            className="w-full h-auto block pointer-events-none"
          />

          {/* SVG Overlay for Polygons and Draft Shapes */}
          <svg
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
            className="absolute inset-0 w-full h-full pointer-events-none"
          >
            {markings.map((mk) => {
              const shape = getShape(mk);
              const isSel = mk.id === selectedId;
              if (shape === 'polygon' && mk.points) {
                const ptsStr = mk.points.map((p) => `${p.xPct},${p.yPct}`).join(' ');
                return (
                  <polygon
                    key={mk.id}
                    points={ptsStr}
                    fill={`${mk.color}26`}
                    stroke={mk.color}
                    strokeWidth={isSel ? 0.9 : 0.6}
                    vectorEffect="non-scaling-stroke"
                    className="pointer-events-auto cursor-pointer"
                    onPointerDown={(e) => startMoveOrResize(e, mk, 'move')}
                  />
                );
              }
              return null;
            })}

            {draftPoly.length > 1 && (
              <polyline
                points={draftPoly.map((p) => `${p.xPct},${p.yPct}`).join(' ')}
                fill={`${activeColor}22`}
                stroke={activeColor}
                strokeWidth={0.7}
                strokeDasharray="1.5 1"
                vectorEffect="non-scaling-stroke"
              />
            )}

            {draftBox && (
              <rect
                x={draftBox.x}
                y={draftBox.y}
                width={draftBox.w}
                height={draftBox.h}
                fill={`${activeColor}26`}
                stroke={activeColor}
                strokeWidth={0.7}
                strokeDasharray="1.5 1"
                vectorEffect="non-scaling-stroke"
              />
            )}
          </svg>

          {/* HTML Layer for Rects, Points, Labels, and Resize Handles */}
          {markings.map((mk) => {
            const shape = getShape(mk);
            const isSel = mk.id === selectedId;

            if (shape === 'point') {
              return (
                <div
                  key={mk.id}
                  onPointerDown={(e) => startMoveOrResize(e, mk, 'move')}
                  style={{
                    left: `${mk.xPct}%`,
                    top: `${mk.yPct}%`,
                  }}
                  className="absolute -translate-x-1/2 -translate-y-1/2 pointer-events-auto cursor-pointer"
                >
                  <div
                    style={{ backgroundColor: mk.color }}
                    className={`w-3.5 h-3.5 rounded-full border-2 border-white shadow ${
                      isSel ? 'ring-2 ring-slate-900 scale-110' : ''
                    }`}
                  />
                  <span
                    style={{ backgroundColor: mk.color }}
                    className="absolute -top-5 right-1/2 translate-x-1/2 px-1.5 py-0.5 rounded text-[10px] font-bold text-white whitespace-nowrap shadow"
                  >
                    {mk.label}
                  </span>
                </div>
              );
            }

            if (shape === 'polygon') {
              return (
                <div
                  key={`${mk.id}_lbl`}
                  onPointerDown={(e) => startMoveOrResize(e, mk, 'move')}
                  style={{
                    left: `${mk.xPct}%`,
                    top: `${mk.yPct}%`,
                  }}
                  className="absolute pointer-events-auto cursor-pointer"
                >
                  <span
                    style={{ backgroundColor: mk.color }}
                    className={`inline-block -translate-y-full px-1.5 py-0.5 rounded text-[10px] font-bold text-white whitespace-nowrap shadow ${
                      isSel ? 'ring-2 ring-slate-900' : ''
                    }`}
                  >
                    {mk.label}
                  </span>
                </div>
              );
            }

            return (
              <div
                key={mk.id}
                onPointerDown={(e) => startMoveOrResize(e, mk, 'move')}
                style={{
                  left: `${mk.xPct}%`,
                  top: `${mk.yPct}%`,
                  width: `${mk.wPct}%`,
                  height: `${mk.hPct}%`,
                  borderColor: mk.color,
                  backgroundColor: `${mk.color}20`,
                }}
                className={`absolute border-2 rounded-sm pointer-events-auto ${
                  isSel ? 'ring-2 ring-slate-900/70' : ''
                } ${mode === 'select' ? 'cursor-move' : 'cursor-pointer'}`}
              >
                <span
                  style={{ backgroundColor: mk.color }}
                  className="absolute -top-5 right-0 px-1.5 py-0.5 rounded text-[10px] font-bold text-white whitespace-nowrap shadow"
                >
                  {mk.label}
                </span>
                {mode === 'select' && (
                  <div
                    onPointerDown={(e) => startMoveOrResize(e, mk, 'resize')}
                    style={{ backgroundColor: mk.color }}
                    className="absolute -bottom-1.5 -right-1.5 w-3.5 h-3.5 rounded-sm border-2 border-white shadow cursor-nwse-resize"
                    title="اسحب لتغيير الحجم"
                  />
                )}
              </div>
            );
          })}

          {/* Inline Popover anchored to the active marking, clamped inside the image */}
          {popoverMarking && (() => {
            const anchorLeft = Math.max(2, Math.min(48, popoverMarking.xPct));
            const anchorTop =
              popoverMarking.yPct > 55
                ? Math.max(2, popoverMarking.yPct - 38)
                : Math.min(58, popoverMarking.yPct + Math.max(4, popoverMarking.hPct * 0.4));
            return (
              <div
                onPointerDown={(e) => e.stopPropagation()}
                onClick={(e) => e.stopPropagation()}
                style={{
                  left: `${anchorLeft}%`,
                  top: `${anchorTop}%`,
                }}
                className="absolute z-30 w-56 max-w-[92%] rounded-xl border border-slate-300 bg-white/95 backdrop-blur p-2 shadow-xl flex flex-col gap-1.5"
                dir="rtl"
              >
                <input
                  type="text"
                  autoFocus
                  value={popoverLabel}
                  onChange={(e) => setPopoverLabel(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      e.stopPropagation();
                      commitPopover();
                    } else if (e.key === 'Escape') {
                      e.preventDefault();
                      e.stopPropagation();
                      setPopoverId(null);
                    }
                  }}
                  placeholder="اسم التفصيل..."
                  className="w-full rounded-lg border border-indigo-300 bg-white px-2 py-1 text-xs font-semibold text-slate-800 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                />

                <div className="flex flex-wrap gap-1 max-h-44 overflow-y-auto">
                  {PRESET_LABELS.map((p) => (
                    <button
                      key={p.label}
                      type="button"
                      onClick={() => {
                        setPopoverLabel(p.label);
                        setPopoverColor(p.color);
                      }}
                      className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[10px] font-semibold border transition-colors ${
                        popoverLabel === p.label
                          ? 'text-white'
                          : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                      }`}
                      style={
                        popoverLabel === p.label
                          ? { backgroundColor: p.color, borderColor: p.color }
                          : undefined
                      }
                    >
                      <span
                        className="w-1.5 h-1.5 rounded-full shrink-0"
                        style={{ backgroundColor: popoverLabel === p.label ? '#ffffff' : p.color }}
                      />
                      <span>{p.label}</span>
                    </button>
                  ))}
                </div>

                <div className="flex items-center justify-between gap-1.5 pt-1 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={commitPopover}
                    className="flex-1 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold"
                  >
                    حفظ / موافق
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(popoverMarking.id)}
                    className="px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-bold"
                  >
                    حذف
                  </button>
                </div>
              </div>
            );
          })()}
        </div>
      </div>

      {/* Markings list below the photo: select, rename, delete */}
      {markings.length > 0 && (
        <div className="flex flex-col gap-1 max-h-36 overflow-y-auto pr-0.5">
          {markings.map((mk) => {
            const shape = getShape(mk);
            const isSel = mk.id === selectedId;
            const shapeTag = shape === 'polygon' ? 'حر' : shape === 'point' ? 'نقطة' : 'مربع';
            return (
              <div
                key={mk.id}
                onClick={() => openPopoverFor(mk)}
                className={`flex items-center justify-between gap-2 rounded-lg border px-2 py-1 text-xs cursor-pointer transition-colors ${
                  isSel
                    ? 'border-indigo-400 bg-indigo-50/70'
                    : 'border-slate-200 bg-white hover:bg-slate-50'
                }`}
              >
                <div className="flex items-center gap-1.5 flex-1 min-w-0">
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0"
                    style={{ backgroundColor: mk.color }}
                  />
                  <span className="px-1 py-0.2 rounded bg-slate-100 text-[10px] text-slate-500 shrink-0">
                    {shapeTag}
                  </span>
                  {editingId === mk.id ? (
                    <input
                      type="text"
                      defaultValue={mk.label}
                      autoFocus
                      onClick={(e) => e.stopPropagation()}
                      onBlur={(e) => handleListRenameCommit(mk.id, e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          e.stopPropagation();
                          handleListRenameCommit(mk.id, (e.target as HTMLInputElement).value);
                        } else if (e.key === 'Escape') {
                          e.preventDefault();
                          e.stopPropagation();
                          setEditingId(null);
                        }
                      }}
                      className="flex-1 rounded border border-indigo-300 px-1.5 py-0.5 text-xs focus:outline-none"
                    />
                  ) : (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedId(mk.id);
                        setEditingId(mk.id);
                      }}
                      className="truncate text-right font-medium text-slate-800 hover:text-indigo-600"
                      title="اضغط لإعادة التسمية"
                    >
                      {mk.label}
                    </button>
                  )}
                </div>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    handleDelete(mk.id);
                  }}
                  className="text-rose-500 hover:text-rose-700 text-xs font-bold px-1.5"
                  title="حذف العلامة"
                >
                  ✕
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

export default PhotoAnnotator;
