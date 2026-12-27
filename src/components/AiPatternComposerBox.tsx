import React, { useState } from 'react';
import { getSlotLabelAr, type PatternSlot } from '../types/patternPart';
import {
  parseLocalComposePlan,
  sanitizeComposePlan,
  type AiComposePlan,
  type CatalogTemplateSummary,
  type CurrentPartSummary,
  type DrivePartSummary,
} from '../utils/aiPatternComposer';

export interface AiPatternComposerBoxProps {
  availableDriveParts: DrivePartSummary[];
  availableCatalogTemplates: CatalogTemplateSummary[];
  currentParts: CurrentPartSummary[];
  onApplyPlan: (plan: AiComposePlan) => Promise<void> | void;
  canUndo: boolean;
  onUndo: () => void;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  hideHeader?: boolean;
}

const QUICK_PROMPTS = [
  'فستان سهرة بكورسيه وكم',
  'أضف كم من القوالب',
  'كورسيه + تنورة بشق وذيل',
  'بلوزة بياقة وأكمام',
];

export const AiPatternComposerBox: React.FC<AiPatternComposerBoxProps> = ({
  availableDriveParts,
  availableCatalogTemplates,
  currentParts,
  onApplyPlan,
  canUndo,
  onUndo,
  open,
  onOpenChange,
  hideHeader = false,
}) => {
  const [internalExpanded, setInternalExpanded] = useState(false);
  const expanded = open !== undefined ? open : internalExpanded;
  const setExpanded = (next: boolean | ((v: boolean) => boolean)) => {
    const val = typeof next === 'function' ? next(expanded) : next;
    if (onOpenChange) onOpenChange(val);
    else setInternalExpanded(val);
  };
  const [instruction, setInstruction] = useState('');
  const [loading, setLoading] = useState(false);
  const [applying, setApplying] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [usedFallback, setUsedFallback] = useState(false);
  const [plan, setPlan] = useState<AiComposePlan | null>(null);

  const handleSuggest = async (overrideText?: string) => {
    const text = (overrideText ?? instruction).trim();
    if (!text || loading) return;
    if (text.length > 500) {
      setErrorMsg('النص طويل جداً (الحد الأقصى 500 حرف).');
      return;
    }

    setLoading(true);
    setErrorMsg(null);
    setUsedFallback(false);
    setPlan(null);

    const currentSlots: PatternSlot[] = currentParts.map((p) => p.slot);

    try {
      const res = await fetch('/api/pattern-compose/suggest', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          instruction: text,
          availableDriveParts: availableDriveParts.slice(0, 100),
          availableCatalogTemplates: availableCatalogTemplates.slice(0, 20),
          currentParts: currentParts.slice(0, 20),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data?.ok && data?.plan) {
        const sanitized = sanitizeComposePlan(data.plan, availableDriveParts, availableCatalogTemplates);
        if (sanitized.partsToUse.length > 0) {
          setPlan(sanitized);
          return;
        }
      }
      // Fallback to local deterministic rule engine if API key is missing or response empty
      const localPlan = parseLocalComposePlan(text, availableDriveParts, availableCatalogTemplates, currentSlots);
      setPlan(localPlan);
      setUsedFallback(true);
    } catch {
      const localPlan = parseLocalComposePlan(text, availableDriveParts, availableCatalogTemplates, currentSlots);
      setPlan(localPlan);
      setUsedFallback(true);
    } finally {
      setLoading(false);
    }
  };

  const handleConfirmApply = async () => {
    if (!plan || applying) return;
    setApplying(true);
    setErrorMsg(null);
    try {
      await onApplyPlan(plan);
      setPlan(null);
      setInstruction('');
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر تطبيق القوالب المقترحة.');
    } finally {
      setApplying(false);
    }
  };

  if (hideHeader && !expanded) return null;

  return (
    <div className="rounded-xl border border-[var(--border)] bg-[var(--card)] px-3 py-2.5 text-xs space-y-2 shadow-2xs" dir="rtl">
      {!hideHeader ? (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="font-semibold text-[var(--foreground)] flex items-center gap-1.5 cursor-pointer"
          >
            <span>✨ تجميع ذكي</span>
            <span className="text-[10px] font-normal text-[var(--muted-foreground)]">
              {expanded ? '▲' : '▼'}
            </span>
          </button>

          <div className="flex items-center gap-2">
            {canUndo && (
              <button
                type="button"
                onClick={onUndo}
                className="px-2 py-0.5 rounded-md border border-amber-500/40 bg-amber-500/10 hover:bg-amber-500/20 text-amber-800 dark:text-amber-300 text-[11px] font-semibold cursor-pointer"
              >
                ↶ تراجع عن التجميع الذكي
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-semibold text-[var(--foreground)]">✨ تجميع ذكي من القوالب</span>
          <div className="flex items-center gap-2">
            {canUndo && (
              <button
                type="button"
                onClick={onUndo}
                className="px-2 py-0.5 rounded-md border border-amber-500/40 bg-amber-500/10 hover:bg-amber-500/20 text-amber-800 dark:text-amber-300 text-[11px] font-semibold cursor-pointer"
              >
                ↶ تراجع
              </button>
            )}
            <span className="text-[10px] text-[var(--muted-foreground)] hidden sm:inline">
              تُستخدم أسماء القوالب فقط — لا يتم إرسال اسم أو رقم الزبونة.
            </span>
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
              handleSuggest();
            }}
            className="flex items-center gap-1.5"
          >
            <input
              type="text"
              value={instruction}
              onChange={(e) => setInstruction(e.target.value)}
              maxLength={500}
              placeholder="مثال: فستان سهرة بكورسيه وكم من قوالبنا — أو: أضف كم / استبدل التنورة"
              className="flex-1 min-w-0 rounded-lg border border-[var(--border)] bg-[var(--background)] px-2.5 py-1.5 text-xs"
            />
            <button
              type="submit"
              disabled={loading || !instruction.trim()}
              className="px-3 py-1.5 rounded-lg bg-[var(--primary)] hover:opacity-90 text-[var(--primary-foreground)] font-bold disabled:opacity-40 shrink-0 cursor-pointer"
            >
              {loading ? 'جاري الاقتراح...' : 'اقتراح الباترون'}
            </button>
          </form>

          {/* Quick Examples */}
          <div className="flex flex-wrap items-center gap-1">
            {QUICK_PROMPTS.map((ex) => (
              <button
                key={ex}
                type="button"
                disabled={loading}
                onClick={() => {
                  setInstruction(ex);
                  handleSuggest(ex);
                }}
                className="px-2 py-0.5 rounded-full border border-[var(--border)] bg-[var(--background)] hover:bg-[var(--secondary)] text-[10px] cursor-pointer"
              >
                {ex}
              </button>
            ))}
          </div>

          {errorMsg && (
            <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300 px-2.5 py-1.5 text-[11px]">
              ⚠️ {errorMsg}
            </div>
          )}

          {plan && (
            <div className="rounded-xl border border-sky-500/40 bg-[var(--card)] p-3 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="font-bold text-xs text-[var(--foreground)]">معاينة التجميع المقترح</span>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                      plan.mode === 'add_or_replace_parts'
                        ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                        : 'bg-sky-500/15 text-sky-700 dark:text-sky-300'
                    }`}
                  >
                    {plan.mode === 'add_or_replace_parts' ? 'إضافة / استبدال جزء فقط' : 'استبدال التجميع الحالي'}
                  </span>
                </div>
                {usedFallback && (
                  <span className="text-[10px] text-amber-700 dark:text-amber-300 bg-amber-500/10 border border-amber-500/30 px-2 py-0.5 rounded-full">
                    تم استخدام المطابقة المحلية السريعة
                  </span>
                )}
              </div>

              <p className="text-[11px] text-[var(--muted-foreground)]">{plan.summaryAr}</p>

              {/* Proposed Parts List */}
              <div className="space-y-1.5">
                {plan.partsToUse.map((part) => (
                  <div
                    key={`${part.source}_${part.id}_${part.slot}`}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--border)] bg-[var(--background)] px-2.5 py-1.5 text-[11px]"
                  >
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span
                        className={`px-1.5 py-0.5 rounded text-[10px] font-semibold shrink-0 ${
                          part.source === 'drive'
                            ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                            : part.source === 'catalog'
                              ? 'bg-indigo-500/15 text-indigo-700 dark:text-indigo-300'
                              : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                        }`}
                      >
                        {part.source === 'drive'
                          ? 'Google Drive'
                          : part.source === 'catalog'
                            ? 'كتالوج محلي'
                            : 'مُولّد تلقائياً'}
                      </span>
                      <span className="font-semibold text-[var(--foreground)] truncate">{part.titleAr}</span>
                      <span className="text-[10px] text-[var(--muted-foreground)]">({getSlotLabelAr(part.slot)})</span>
                    </div>
                    <span className="text-[10px] text-[var(--muted-foreground)]">{part.reasonAr}</span>
                  </div>
                ))}
              </div>

              {/* Options summary */}
              {(plan.options.fabricNameAr ||
                plan.options.seamAllowanceCm !== undefined ||
                plan.options.includeLining ||
                plan.options.includeBoning) && (
                <div className="flex flex-wrap gap-1.5 text-[10px] text-[var(--muted-foreground)]">
                  {plan.options.seamAllowanceCm !== undefined && (
                    <span className="px-2 py-0.5 rounded bg-[var(--secondary)]">هامش {plan.options.seamAllowanceCm} سم</span>
                  )}
                  {plan.options.fabricNameAr && (
                    <span className="px-2 py-0.5 rounded bg-[var(--secondary)]">قماش: {plan.options.fabricNameAr}</span>
                  )}
                  {plan.options.includeLining && (
                    <span className="px-2 py-0.5 rounded bg-[var(--secondary)]">مع بطانة</span>
                  )}
                  {plan.options.includeBoning && (
                    <span className="px-2 py-0.5 rounded bg-[var(--secondary)]">مع عظام كورسيه</span>
                  )}
                </div>
              )}

              {plan.missingOrUnsupportedAr && (
                <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 text-amber-800 dark:text-amber-200 px-2.5 py-1.5 text-[11px]">
                  ℹ️ {plan.missingOrUnsupportedAr}
                </div>
              )}

              {plan.warningsAr.length > 0 && (
                <div className="space-y-1">
                  {plan.warningsAr.map((w, i) => (
                    <div key={i} className="text-[11px] text-amber-700 dark:text-amber-300">
                      ⚠️ {w}
                    </div>
                  ))}
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setPlan(null)}
                  disabled={applying}
                  className="px-3 py-1 rounded-lg border border-[var(--border)] hover:bg-[var(--secondary)] text-xs cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="button"
                  onClick={handleConfirmApply}
                  disabled={applying || plan.partsToUse.length === 0}
                  className="px-3.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs disabled:opacity-40 cursor-pointer"
                >
                  {applying ? 'جاري التحميل...' : '✓ تطبيق وبناء الباترون'}
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
