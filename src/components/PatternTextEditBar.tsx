import React, { useMemo, useState } from 'react';
import {
  buildEditPreview,
  parseLocalPatternEdit,
  sanitizePatternEditActions,
  type ParsedPatternEditResult,
  type PatternEditAction,
  type PatternEditContextSnapshot,
  type PatternEditState,
} from '../utils/patternTextEdit';

const QUICK_EXAMPLES = [
  'هامش 2 سم',
  'أضف بطانة',
  'عظام + 4 ألواح كورسيه',
  'فصل لوحات الكورسيه',
  'مواءمة تلقائية',
];

export interface PatternTextEditBarProps {
  state: PatternEditState;
  undoCount: number;
  onApplyActions: (actions: PatternEditAction[]) => void;
  onUndoLastEdit: () => void;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  hideHeader?: boolean;
}

export const PatternTextEditBar: React.FC<PatternTextEditBarProps> = ({
  state,
  undoCount,
  onApplyActions,
  onUndoLastEdit,
  open,
  onOpenChange,
  hideHeader = false,
}) => {
  const [internalExpanded, setInternalExpanded] = useState<boolean>(false);
  const expanded = open !== undefined ? open : internalExpanded;
  const setExpanded = (next: boolean | ((v: boolean) => boolean)) => {
    const val = typeof next === 'function' ? next(expanded) : next;
    if (onOpenChange) onOpenChange(val);
    else setInternalExpanded(val);
  };
  const [instruction, setInstruction] = useState<string>('');
  const [loading, setLoading] = useState<boolean>(false);
  const [pendingResult, setPendingResult] = useState<ParsedPatternEditResult | null>(null);
  const [fallbackNotice, setFallbackNotice] = useState<string | null>(null);

  const preview = useMemo(() => {
    if (!pendingResult || pendingResult.actions.length === 0) return null;
    return buildEditPreview(pendingResult.actions, state);
  }, [pendingResult, state]);

  const handlePropose = async (textOverride?: string) => {
    const clean = (textOverride ?? instruction).trim();
    if (!clean || loading) return;
    setLoading(true);
    setFallbackNotice(null);
    setPendingResult(null);

    try {
      // Strictly anonymized snapshot — NO customer name, phone, or customer notes!
      const context: PatternEditContextSnapshot = {
        seamAllowanceCm: state.seamAllowanceCm,
        splitCorsetPanels: state.splitCorsetPanels,
        fabricWidthCm: state.fabricWidthCm,
        fabricLayout: state.layMode,
        targetMeasurements: state.targetMeas,
        parts: state.placedParts.map((p) => ({
          partId: p.part.id,
          nameAr: p.part.nameAr,
          slot: p.part.slot,
          scaledProportionally: p.scaledProportionally,
          params: p.part.params,
          cutSpec: p.cutSpec,
          fabricBadge: p.fabricBadge,
        })),
      };

      const res = await fetch('/api/pattern-edit/parse', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ instruction: clean, context }),
      });
      const data = await res.json();

      if (res.ok && data?.ok) {
        const sanitized = sanitizePatternEditActions(data.actions);
        setPendingResult({
          actions: sanitized.actions,
          summaryAr: data.summaryAr || `تم اقتراح ${sanitized.actions.length} تعديل.`,
          warningsAr: [...(Array.isArray(data.warningsAr) ? data.warningsAr : []), ...sanitized.warningsAr],
          unsupportedAr: data.unsupportedAr || undefined,
          source: 'ai',
        });
      } else {
        const local = parseLocalPatternEdit(clean);
        setFallbackNotice('تم استخدام المحلل المحلي السريع لأن الذكاء الاصطناعي غير متاح حالياً.');
        setPendingResult(local);
      }
    } catch (err) {
      console.warn('[PatternTextEditBar] AI parse unavailable, using local fallback:', err);
      const local = parseLocalPatternEdit(clean);
      setFallbackNotice('تم استخدام المحلل المحلي السريع (بدون اتصال بالذكاء الاصطناعي).');
      setPendingResult(local);
    } finally {
      setLoading(false);
    }
  };

  const handleConfirmApply = () => {
    if (!pendingResult || pendingResult.actions.length === 0) return;
    onApplyActions(pendingResult.actions);
    setPendingResult(null);
    setInstruction('');
    setFallbackNotice(null);
  };

  if (hideHeader && !expanded) return null;

  return (
    <div className="rounded-xl border border-[var(--border)] bg-[var(--card)] px-3 py-2.5 space-y-2 text-xs shadow-2xs" dir="rtl">
      {!hideHeader ? (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="inline-flex items-center gap-1.5 font-semibold cursor-pointer"
          >
            <span>✎ تعديل سريع</span>
            <span className="text-[10px] text-[var(--muted-foreground)]">{expanded ? '▲' : '▼'}</span>
          </button>
          <div className="flex items-center gap-2">
            {undoCount > 0 && (
              <button
                type="button"
                onClick={onUndoLastEdit}
                className="px-2 py-1 rounded-md border border-amber-500/40 bg-amber-500/10 text-amber-900 dark:text-amber-200 hover:bg-amber-500/20 text-[10px] font-semibold cursor-pointer"
              >
                ↶ تراجع عن آخر تعديل نصي ({undoCount})
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-semibold text-[var(--foreground)]">✎ تعديل سريع بالنص</span>
          <div className="flex items-center gap-2">
            {undoCount > 0 && (
              <button
                type="button"
                onClick={onUndoLastEdit}
                className="px-2 py-0.5 rounded-md border border-amber-500/40 bg-amber-500/10 text-amber-900 dark:text-amber-200 hover:bg-amber-500/20 text-[10px] font-semibold cursor-pointer"
              >
                ↶ تراجع ({undoCount})
              </button>
            )}
            <button
              type="button"
              onClick={() => setExpanded(false)}
              className="text-xs text-[var(--muted-foreground)] hover:text-[var(--foreground)] px-1 cursor-pointer"
              aria-label="إغلاق"
            >
              ✕
            </button>
          </div>
        </div>
      )}

      {expanded && (
        <div className="space-y-2">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handlePropose();
            }}
            className="flex items-center gap-1.5"
          >
            <input
              type="text"
              value={instruction}
              onChange={(e) => setInstruction(e.target.value)}
              maxLength={500}
              placeholder="مثال: هامش 2 سم، أضف بطانة، طوّل التنورة 10 سم، 4 ألواح كورسيه..."
              className="flex-1 min-w-0 rounded-lg border border-[var(--border)] bg-[var(--background)] px-2.5 py-1.5 text-xs"
            />
            <button
              type="submit"
              disabled={loading || !instruction.trim()}
              className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-bold disabled:opacity-40 shrink-0 cursor-pointer"
            >
              {loading ? 'جاري التحليل...' : 'اقتراح التعديل'}
            </button>
          </form>

          {/* 5 Quick Examples */}
          <div className="flex flex-wrap items-center gap-1">
            {QUICK_EXAMPLES.map((ex) => (
              <button
                key={ex}
                type="button"
                disabled={loading}
                onClick={() => {
                  setInstruction(ex);
                  handlePropose(ex);
                }}
                className="px-2 py-0.5 rounded-full border border-[var(--border)] bg-[var(--background)] hover:bg-[var(--secondary)] text-[10px] cursor-pointer"
              >
                {ex}
              </button>
            ))}
          </div>

          {fallbackNotice && (
            <div className="text-[10px] text-sky-800 dark:text-sky-300 bg-sky-500/10 border border-sky-500/30 rounded-md px-2 py-1">
              {fallbackNotice}
            </div>
          )}

          {/* Before -> After Preview Box (ALWAYS shown before applying!) */}
          {pendingResult && (
            <div className="rounded-lg border border-indigo-500/40 bg-indigo-500/10 p-2.5 space-y-2">
              {pendingResult.summaryAr && <div className="font-bold text-indigo-950 dark:text-indigo-200">{pendingResult.summaryAr}</div>}

              {preview && preview.rows.length > 0 && (
                <div className="space-y-1">
                  {preview.rows.map((row, i) => (
                    <div
                      key={i}
                      className="flex flex-wrap items-center justify-between gap-2 rounded bg-[var(--card)] border border-[var(--border)] px-2 py-1 text-[11px]"
                    >
                      <span className="font-semibold">{row.labelAr}</span>
                      <span className="font-mono text-[10px]">
                        <span className="text-[var(--muted-foreground)]">{row.beforeAr}</span>
                        {' ← '}
                        <strong className="text-emerald-700 dark:text-emerald-300">{row.afterAr}</strong>
                      </span>
                    </div>
                  ))}
                </div>
              )}

              {[...pendingResult.warningsAr, ...(preview?.warningsAr || [])].length > 0 && (
                <div className="text-[10px] text-amber-900 dark:text-amber-200 bg-amber-500/15 rounded px-2 py-1 space-y-0.5">
                  {[...pendingResult.warningsAr, ...(preview?.warningsAr || [])].map((w, i) => (
                    <div key={i}>⚠️ {w}</div>
                  ))}
                </div>
              )}

              {pendingResult.unsupportedAr && (
                <div className="text-[11px] text-rose-800 dark:text-rose-200 bg-rose-500/10 rounded px-2 py-1">
                  {pendingResult.unsupportedAr}
                </div>
              )}

              <div className="flex items-center justify-end gap-1.5 pt-1">
                <button
                  type="button"
                  onClick={() => setPendingResult(null)}
                  className="px-2.5 py-1 rounded-lg border border-[var(--border)] bg-[var(--card)] hover:bg-[var(--secondary)] cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="button"
                  onClick={handleConfirmApply}
                  disabled={pendingResult.actions.length === 0}
                  className="px-3 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold disabled:opacity-40 cursor-pointer"
                >
                  ✓ تطبيق التعديلات
                </button>
              </div>
            </div>
          )}

          <div className="text-[10px] text-[var(--muted-foreground)]">
            التعديل مؤقت على الباترون الحالي فقط ولا يغيّر Google Drive — ولا يتم إرسال اسم أو رقم الزبونة.
          </div>
        </div>
      )}
    </div>
  );
};

export default PatternTextEditBar;
