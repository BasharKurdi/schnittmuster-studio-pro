import React, { useEffect, useRef, useState } from 'react';
import {
  analyzeImageQuality,
  cropImageDataUrl,
  type ImageQualityResult,
  type NormalizedCropRect,
} from '../utils/imageQualityCheck';

export interface ImageCheckBannerProps {
  imageDataUrl: string;
  onCropped?: (cropped: { dataUrl: string; base64: string }) => void;
}

export const ImageCheckBanner: React.FC<ImageCheckBannerProps> = ({
  imageDataUrl,
  onCropped,
}) => {
  const [result, setResult] = useState<ImageQualityResult | null>(null);
  const [cropOpen, setCropOpen] = useState(false);
  const [cropRect, setCropRect] = useState<NormalizedCropRect>({ x: 0.1, y: 0.05, w: 0.8, h: 0.9 });
  const [dragging, setDragging] = useState(false);
  const [startPt, setStartPt] = useState<{ x: number; y: number } | null>(null);
  const [cropping, setCropping] = useState(false);
  const [cropErr, setCropErr] = useState<string | null>(null);
  const boxRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!imageDataUrl) {
      setResult(null);
      return;
    }
    let cancelled = false;
    analyzeImageQuality(imageDataUrl)
      .then((res) => {
        if (!cancelled) setResult(res);
      })
      .catch((err) => {
        console.warn('[ImageCheckBanner] quality check failed:', err);
        if (!cancelled) setResult(null);
      });
    return () => {
      cancelled = true;
    };
  }, [imageDataUrl]);

  const getNormPos = (clientX: number, clientY: number) => {
    const el = boxRef.current;
    if (!el) return { x: 0, y: 0 };
    const r = el.getBoundingClientRect();
    return {
      x: Math.max(0, Math.min(1, (clientX - r.left) / Math.max(1, r.width))),
      y: Math.max(0, Math.min(1, (clientY - r.top) / Math.max(1, r.height))),
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const pt = getNormPos(e.clientX, e.clientY);
    setStartPt(pt);
    setDragging(true);
    setCropRect({ x: pt.x, y: pt.y, w: 0.02, h: 0.02 });
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragging || !startPt) return;
    const pt = getNormPos(e.clientX, e.clientY);
    setCropRect({
      x: Math.min(startPt.x, pt.x),
      y: Math.min(startPt.y, pt.y),
      w: Math.max(0.05, Math.abs(pt.x - startPt.x)),
      h: Math.max(0.05, Math.abs(pt.y - startPt.y)),
    });
  };

  const handlePointerUp = () => {
    setDragging(false);
    setStartPt(null);
  };

  const handleApplyCrop = async () => {
    if (!onCropped || cropping) return;
    setCropping(true);
    setCropErr(null);
    try {
      const cropped = await cropImageDataUrl(imageDataUrl, cropRect);
      onCropped(cropped);
      setCropOpen(false);
    } catch (err: unknown) {
      setCropErr(err instanceof Error ? err.message : 'تعذر قص الصورة.');
    } finally {
      setCropping(false);
    }
  };

  if (!imageDataUrl || !result) return null;

  return (
    <div className="space-y-2 text-xs" dir="rtl">
      {result.score === 'good' ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1.5 text-[11px] text-emerald-700 dark:text-emerald-300">
          <span>✅ جودة الصورة جيدة للتحليل</span>
          {onCropped && (
            <button
              type="button"
              onClick={() => setCropOpen(true)}
              className="px-2 py-0.5 rounded-md border border-emerald-600/30 bg-[var(--background)] hover:bg-[var(--secondary)] text-[var(--foreground)] font-medium cursor-pointer"
            >
              ✂️ قص الصورة على الفستان
            </button>
          )}
        </div>
      ) : (
        <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 space-y-1.5 text-[11px] text-amber-900 dark:text-amber-200">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-bold">⚠️ ملاحظة على جودة الصورة (يمكنك المتابعة رغم ذلك)</span>
            {onCropped && (
              <button
                type="button"
                onClick={() => setCropOpen(true)}
                className="px-2.5 py-0.5 rounded-md bg-amber-600 hover:bg-amber-700 text-white font-semibold cursor-pointer"
              >
                ✂️ قص الصورة على الفستان
              </button>
            )}
          </div>
          <ul className="list-disc list-inside space-y-0.5">
            {result.warningsAr.map((w, i) => (
              <li key={i}>{w}</li>
            ))}
          </ul>
          <p className="text-[10px] opacity-85">
            نصيحة: صوّري القطعة في ضوء نهار متساوٍ، من الأمام مباشرة، مع إظهار كامل الفستان داخل الإطار.
          </p>
        </div>
      )}

      {cropOpen && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4" dir="rtl">
          <div className="bg-[var(--card)] border border-[var(--border)] rounded-2xl max-w-lg w-full p-4 space-y-3 shadow-2xl">
            <div className="flex items-center justify-between">
              <span className="font-bold text-sm text-[var(--foreground)]">✂️ قص الصورة على الفستان</span>
              <button
                type="button"
                onClick={() => setCropOpen(false)}
                className="px-2 py-0.5 rounded-md hover:bg-[var(--secondary)] text-xs cursor-pointer"
              >
                ✕
              </button>
            </div>
            <p className="text-[11px] text-[var(--muted-foreground)]">
              اسحب بالماوس أو الإصبع لتحديد مستطيل حول الفستان فقط، ثم اضغط «تطبيق القص».
            </p>
            <div
              ref={boxRef}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              className="relative mx-auto max-h-[55vh] w-fit overflow-hidden rounded-lg border border-[var(--border)] select-none touch-none cursor-crosshair bg-black/10"
            >
              <img
                src={imageDataUrl}
                alt="Crop preview"
                draggable={false}
                className="block max-h-[55vh] max-w-full object-contain pointer-events-none"
              />
              <div
                className="absolute border-2 border-sky-400 bg-sky-400/15 shadow-[0_0_0_9999px_rgba(0,0,0,0.45)] pointer-events-none"
                style={{
                  left: `${cropRect.x * 100}%`,
                  top: `${cropRect.y * 100}%`,
                  width: `${cropRect.w * 100}%`,
                  height: `${cropRect.h * 100}%`,
                }}
              />
            </div>
            {cropErr && <div className="text-[11px] text-rose-600">{cropErr}</div>}
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setCropOpen(false)}
                disabled={cropping}
                className="px-3 py-1.5 rounded-lg border border-[var(--border)] hover:bg-[var(--secondary)] text-xs cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="button"
                onClick={handleApplyCrop}
                disabled={cropping}
                className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs disabled:opacity-40 cursor-pointer"
              >
                {cropping ? 'جاري القص...' : '✓ تطبيق القص'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
