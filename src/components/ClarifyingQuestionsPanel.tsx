import React, { useMemo, useState } from 'react';
import {
  buildClarifyingItemsFromQuestions,
  type ClarifyingAnswerPatch,
  type ClarifyingItem,
} from '../utils/analysisQualityCheck';

export interface ClarifyingQuestionsPanelProps {
  questionsAr: string[];
  clarifyingItems?: ClarifyingItem[];
  analysis?: Record<string, any>;
  onApplyAnswer: (patch: ClarifyingAnswerPatch, customNote?: string) => void;
  compact?: boolean;
}

export const ClarifyingQuestionsPanel: React.FC<ClarifyingQuestionsPanelProps> = ({
  questionsAr,
  clarifyingItems,
  analysis,
  onApplyAnswer,
  compact = false,
}) => {
  const items = useMemo(() => {
    const raw =
      clarifyingItems && clarifyingItems.length > 0
        ? clarifyingItems
        : buildClarifyingItemsFromQuestions(questionsAr, analysis);
    const seenTopics = new Set<string>();
    return raw.filter((item) => {
      if (item.topic === 'closure') {
        if (seenTopics.has('closure')) return false;
        seenTopics.add('closure');
      }
      return true;
    });
  }, [clarifyingItems, questionsAr, analysis]);

  const [selectedByQ, setSelectedByQ] = useState<Record<string, string>>({});
  const [customNotes, setCustomNotes] = useState<Record<string, string>>({});

  if (items.length === 0) return null;

  const answeredCount = Object.keys(selectedByQ).length;

  return (
    <details
      open={items.length <= 1}
      className={`rounded-lg border border-indigo-500/30 bg-indigo-500/10 ${compact ? 'p-1.5 text-[10px]' : 'p-2 text-[11px]'} text-indigo-950 dark:text-indigo-100`}
      dir="rtl"
    >
      <summary className="font-bold cursor-pointer flex items-center justify-between gap-2">
        <span>أسئلة سريعة للتأكيد ({items.length})</span>
        {answeredCount > 0 && (
          <span className="px-1.5 py-0.5 rounded-full bg-emerald-600 text-white text-[10px] font-semibold">
            تم التأكيد ✓ ({answeredCount}/{items.length})
          </span>
        )}
      </summary>

      <div className="mt-2 space-y-2">
        {items.map((item) => {
          const picked = selectedByQ[item.id];
          return (
            <div
              key={item.id}
              className="rounded-lg border border-indigo-500/20 bg-white/80 dark:bg-slate-900/50 p-2 space-y-1.5"
            >
              <div className="flex items-start justify-between gap-2">
                <span className="font-medium text-slate-800 dark:text-slate-100">{item.questionAr}</span>
                {picked && (
                  <span className="shrink-0 text-[10px] font-semibold text-emerald-700 dark:text-emerald-400">
                    تم التأكيد ✓
                  </span>
                )}
              </div>

              <div className="flex flex-wrap gap-1">
                {item.options.map((opt) => {
                  const isActive = picked === opt.labelAr;
                  return (
                    <button
                      key={opt.labelAr}
                      type="button"
                      onClick={() => {
                        setSelectedByQ((prev) => ({ ...prev, [item.id]: opt.labelAr }));
                        onApplyAnswer(opt.patch);
                      }}
                      className={`px-2 py-0.5 rounded-full border text-[10px] font-medium transition-colors cursor-pointer ${
                        isActive
                          ? 'bg-indigo-600 text-white border-indigo-600'
                          : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-300 dark:border-slate-600 hover:bg-indigo-50 dark:hover:bg-indigo-900/40'
                      }`}
                    >
                      {opt.labelAr}
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center gap-1">
                <input
                  type="text"
                  value={customNotes[item.id] || ''}
                  onChange={(e) => setCustomNotes((prev) => ({ ...prev, [item.id]: e.target.value }))}
                  placeholder="إجابة أخرى (ملاحظة داخلية)..."
                  className="flex-1 min-w-0 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-0.5 text-[10px] text-slate-800 dark:text-slate-100"
                />
                {(customNotes[item.id] || '').trim() && (
                  <button
                    type="button"
                    onClick={() => {
                      const note = (customNotes[item.id] || '').trim();
                      if (!note) return;
                      setSelectedByQ((prev) => ({ ...prev, [item.id]: note }));
                      onApplyAnswer({}, note);
                    }}
                    className="px-2 py-0.5 rounded bg-indigo-600 text-white text-[10px] font-semibold cursor-pointer"
                  >
                    حفظ
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </details>
  );
};
