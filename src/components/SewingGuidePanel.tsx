import React, { useEffect, useMemo, useState } from 'react';
import { getSlotLabelAr } from '../types/patternPart';
import type { ConnectionCheckRow, PlacedAssemblyPart } from '../utils/patternAssembly';
import {
  buildSewingGuide,
  buildSewingGuideHtmlDocument,
} from '../utils/sewingGuideGenerator';

const PROGRESS_STORAGE_KEY = 'alkurdi_sewing_progress_v1';

interface ChatMessage {
  role: 'user' | 'assistant';
  text: string;
}

function loadProgressMap(): Record<string, string[]> {
  try {
    const raw = localStorage.getItem(PROGRESS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch (err) {
    console.warn('[SewingGuidePanel] Failed to read sewing progress:', err);
    return {};
  }
}

function saveProgressMap(map: Record<string, string[]>): void {
  try {
    localStorage.setItem(PROGRESS_STORAGE_KEY, JSON.stringify(map));
  } catch (err) {
    console.warn('[SewingGuidePanel] Failed to save sewing progress:', err);
  }
}

export interface SewingGuidePanelProps {
  parts: PlacedAssemblyPart[];
  seamAllowanceCm: number;
  splitCorsetPanels: boolean;
  connectionRows: ConnectionCheckRow[];
  onBackToAssemble: () => void;
  onTryTemplate?: () => void;
}

export const SewingGuidePanel: React.FC<SewingGuidePanelProps> = ({
  parts,
  seamAllowanceCm,
  splitCorsetPanels,
  connectionRows,
  onBackToAssemble,
  onTryTemplate,
}) => {
  const guide = useMemo(
    () =>
      buildSewingGuide({
        parts,
        seamAllowanceCm,
        splitCorsetPanels,
        connectionRows,
      }),
    [parts, seamAllowanceCm, splitCorsetPanels, connectionRows],
  );

  const modelKey = useMemo(() => {
    const ids = parts
      .map((p) => p.part.id)
      .sort()
      .join(',');
    return `${ids}|sa:${seamAllowanceCm}|sc:${splitCorsetPanels ? 1 : 0}`;
  }, [parts, seamAllowanceCm, splitCorsetPanels]);

  const [checkedIds, setCheckedIds] = useState<Set<string>>(() => {
    const map = loadProgressMap();
    return new Set(Array.isArray(map[modelKey]) ? map[modelKey] : []);
  });
  const [confirmReset, setConfirmReset] = useState<boolean>(false);

  // Assistant chat state
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [question, setQuestion] = useState<string>('');
  const [asking, setAsking] = useState<boolean>(false);
  const [askError, setAskError] = useState<string | null>(null);

  useEffect(() => {
    const map = loadProgressMap();
    setCheckedIds(new Set(Array.isArray(map[modelKey]) ? map[modelKey] : []));
    setConfirmReset(false);
  }, [modelKey]);

  const toggleStep = (stepId: string) => {
    setCheckedIds((prev) => {
      const next = new Set(prev);
      if (next.has(stepId)) next.delete(stepId);
      else next.add(stepId);
      const map = loadProgressMap();
      map[modelKey] = Array.from(next);
      saveProgressMap(map);
      return next;
    });
  };

  const handleResetChecked = () => {
    setCheckedIds(new Set());
    const map = loadProgressMap();
    delete map[modelKey];
    saveProgressMap(map);
    setConfirmReset(false);
  };

  const handleDownloadGuideHtml = () => {
    const html = buildSewingGuideHtmlDocument(guide, parts, seamAllowanceCm);
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `دليل-الخياطة-${Date.now()}.html`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  // 4 contextual quick questions based on the selected model
  const quickQuestions = useMemo(() => {
    const qs: string[] = [];
    const hasCorset = parts.some((p) => p.part.slot === 'corset');
    const hasSheer = parts.some((p) => p.fabricBadge?.isSheerOrLace);
    const hasSleeves = parts.some((p) => p.part.slot === 'sleeve_right' || p.part.slot === 'sleeve_left');
    const hasLining = parts.some((p) => (p.cutSpec?.cutLining || 0) > 0);

    if (hasCorset) qs.push('ما هي أفضل طريقة لخياطة ألواح الكورسيه وتركيب العظام بدون تجاعيد؟');
    if (hasSheer) qs.push('كيف أخيط الدانتيل أو القماش الشفاف بنظافة بدون تنسيل؟');
    if (hasSleeves) qs.push('كيف أشرّب رأس الكم وأركّبه في حفرة الإبط بدون كسرات؟');
    if (hasLining) qs.push('ما هو الترتيب الصحيح لتركيب البطانة مع القماش الأساسي؟');

    const fallbacks = [
      'ما نوع الإبرة والغرزة الأنسب لهذا القماش؟',
      'كيف أكوي الخياطات والانحناءات لتبدو احترافية؟',
      'متى أحتاج لعمل قطعة تجربة (بروفة) قبل القص؟',
      'كيف أنظف الحواف الداخلية بدون ماكينة أوفرلوك؟',
    ];
    for (const f of fallbacks) {
      if (qs.length >= 4) break;
      qs.push(f);
    }
    return qs.slice(0, 4);
  }, [parts]);

  const sendQuestion = async (qText: string) => {
    const clean = qText.trim();
    if (!clean || asking) return;
    setAsking(true);
    setAskError(null);
    const nextHistory: ChatMessage[] = [...messages, { role: 'user', text: clean }];
    setMessages(nextHistory);
    setQuestion('');

    try {
      // Strictly anonymized pattern context (NO customer name/phone/notes!)
      const anonymizedContext = {
        seamAllowanceCm,
        parts: parts.map((p) => ({
          nameAr: p.part.nameAr,
          slot: p.part.slot,
          fabric: p.fabricBadge?.fabricNameAr,
          stretchPercent: p.fabricBadge?.stretchPercent,
          isSheerOrLace: Boolean(p.fabricBadge?.isSheerOrLace),
          cutMain: p.cutSpec?.cutMain,
          cutLining: p.cutSpec?.cutLining,
          cutInterfacing: p.cutSpec?.cutInterfacing,
          onFold: Boolean(p.cutSpec?.onFold),
          includeDarts: p.part.params?.includeDarts,
          includeBoning: p.part.params?.includeBoning,
          corsetPanels: p.part.params?.corsetPanels,
        })),
        warnings: connectionRows.map((r) => `${r.labelAr}: ${r.detailAr}`),
        stepTitles: guide.steps.map((s) => s.titleAr),
      };

      const res = await fetch('/api/sewing-assistant/ask', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          question: clean,
          history: messages.slice(-6),
          context: anonymizedContext,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data?.ok || !data?.answer) {
        setAskError(data?.error || 'تعذر الحصول على إجابة من المساعد حالياً.');
        return;
      }
      setMessages((prev) => [...prev, { role: 'assistant', text: String(data.answer) }]);
    } catch (err: any) {
      setAskError(`تعذر الاتصال بالخادم: ${String(err?.message || 'خطأ في الشبكة')}`);
    } finally {
      setAsking(false);
    }
  };

  if (parts.length === 0) {
    return (
      <div className="flex-1 rounded-xl border border-[var(--border)] bg-[var(--card)] flex items-center justify-center p-6">
        <div className="max-w-md w-full rounded-xl border border-[var(--border)] bg-[var(--background)] p-5 text-center space-y-3">
          <div className="w-10 h-10 mx-auto rounded-xl bg-[var(--secondary)] flex items-center justify-center text-lg">
            🧵
          </div>
          <div className="space-y-1">
            <h3 className="text-sm font-bold text-[var(--foreground)]">دليل الخياطة والمساعد</h3>
            <p className="text-xs text-[var(--muted-foreground)] leading-relaxed">
              عند اختيار أجزاء الباترون، يتم هنا تجهيز خطوات الخياطة المرتّبة ومساعد الإجابة عن أي سؤال تقني.
            </p>
          </div>
          <ul className="text-[11px] text-[var(--muted-foreground)] text-right space-y-1 bg-[var(--card)] rounded-lg border border-[var(--border)] p-3">
            <li>• خطوات خياطة متسلسلة مع تقدير الوقت لكل مرحلة</li>
            <li>• إمكانية وضع علامة صح وحفظ التقدم + تحميل الدليل للطباعة</li>
            <li>• مساعد خياطة للإجابة عن أسئلة القماش والكورسيه والبطانة</li>
          </ul>
          <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
            <button
              type="button"
              onClick={onBackToAssemble}
              className="px-4 py-2 rounded-lg bg-[var(--primary)] hover:opacity-95 text-[var(--primary-foreground)] text-xs font-semibold cursor-pointer"
            >
              → العودة إلى التجميع والقياس
            </button>
            {onTryTemplate && (
              <button
                type="button"
                onClick={onTryTemplate}
                className="px-3.5 py-2 rounded-lg border border-[var(--border)] bg-[var(--card)] hover:bg-[var(--secondary)] text-xs font-semibold cursor-pointer"
              >
                جرّب قالباً جاهزاً
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  const completedCount = guide.steps.filter((s) => checkedIds.has(s.id)).length;
  const progressPct = guide.steps.length > 0 ? Math.round((completedCount / guide.steps.length) * 100) : 0;

  return (
    <div className="flex-1 flex flex-col gap-3 min-h-0 overflow-x-hidden" dir="rtl">
      {/* Header: Progress Bar + Actions */}
      <div className="rounded-xl border border-[var(--border)] bg-[var(--card)] p-3 flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex-1 min-w-[220px] space-y-1">
          <div className="flex items-center justify-between gap-2 font-bold">
            <span>
              التقدم: {completedCount} / {guide.steps.length} خطوة مكتملة ({progressPct}%)
            </span>
            <span className="text-[var(--muted-foreground)] font-semibold">
              الوقت التقديري: ~{guide.totalMinutes} دقيقة
            </span>
          </div>
          <div className="w-full h-2 rounded-full bg-[var(--secondary)] overflow-hidden">
            <div
              className="h-full bg-emerald-600 transition-all duration-300"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {confirmReset ? (
            <span className="inline-flex items-center gap-1">
              <button
                type="button"
                onClick={handleResetChecked}
                className="px-2.5 py-1.5 rounded-lg bg-rose-600 text-white font-semibold cursor-pointer"
              >
                تأكيد التصفير
              </button>
              <button
                type="button"
                onClick={() => setConfirmReset(false)}
                className="px-2.5 py-1.5 rounded-lg border border-[var(--border)] cursor-pointer"
              >
                إلغاء
              </button>
            </span>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmReset(true)}
              disabled={completedCount === 0}
              className="px-2.5 py-1.5 rounded-lg border border-[var(--border)] hover:bg-[var(--secondary)] disabled:opacity-40 cursor-pointer"
            >
              إعادة تعيين العلامات
            </button>
          )}
          <button
            type="button"
            onClick={handleDownloadGuideHtml}
            className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold cursor-pointer"
          >
            ⬇ تحميل دليل الخياطة (HTML)
          </button>
        </div>
      </div>

      {/* 2-Column Compact RTL Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 flex-1 min-h-0">
        {/* Right Column: Checkable Step-by-Step Guide */}
        <div className="lg:col-span-7 rounded-xl border border-[var(--border)] bg-[var(--card)] p-3 space-y-3 max-h-[65vh] overflow-y-auto">
          {guide.phases.map((phase) => (
            <div key={phase.key} className="space-y-2">
              <h3 className="text-xs font-bold text-indigo-700 dark:text-indigo-300 pb-1 border-b border-[var(--border)]">
                {phase.titleAr}
              </h3>
              <div className="space-y-1.5">
                {phase.steps.map((step) => {
                  const done = checkedIds.has(step.id);
                  return (
                    <label
                      key={step.id}
                      className={`block rounded-lg border p-2.5 cursor-pointer transition-colors ${
                        done
                          ? 'border-emerald-500/40 bg-emerald-500/10 opacity-80'
                          : step.isWarning
                            ? 'border-amber-500/40 bg-amber-500/10'
                            : 'border-[var(--border)] bg-[var(--background)] hover:bg-[var(--secondary)]/50'
                      }`}
                    >
                      <div className="flex items-start gap-2">
                        <input
                          type="checkbox"
                          checked={done}
                          onChange={() => toggleStep(step.id)}
                          className="mt-1 rounded shrink-0"
                        />
                        <div className="flex-1 min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center justify-between gap-1.5">
                            <span className={`text-xs font-bold ${done ? 'line-through text-[var(--muted-foreground)]' : ''}`}>
                              {step.titleAr}
                            </span>
                            {step.estimatedMinutes && (
                              <span className="text-[10px] text-[var(--muted-foreground)] font-mono shrink-0">
                                ~{step.estimatedMinutes} د
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-[var(--foreground)]/90 leading-relaxed">
                            {step.descriptionAr}
                          </p>
                          {step.tipAr && (
                            <div className="text-[10px] text-sky-800 dark:text-sky-300 bg-sky-500/10 rounded px-2 py-1">
                              💡 {step.tipAr}
                            </div>
                          )}
                          {step.relatedSlots.length > 0 && (
                            <div className="flex flex-wrap gap-1 pt-0.5">
                              {Array.from(new Set(step.relatedSlots))
                                .slice(0, 4)
                                .map((sl) => (
                                  <span
                                    key={sl}
                                    className="px-1.5 py-0.5 rounded bg-[var(--card)] border border-[var(--border)] text-[9px] text-[var(--muted-foreground)]"
                                  >
                                    {getSlotLabelAr(sl)}
                                  </span>
                                ))}
                            </div>
                          )}
                        </div>
                      </div>
                    </label>
                  );
                })}
              </div>
            </div>
          ))}
        </div>

        {/* Left Column: AI Sewing Assistant */}
        <div className="lg:col-span-5 rounded-xl border border-[var(--border)] bg-[var(--card)] p-3 flex flex-col gap-2.5 max-h-[65vh]">
          <div className="pb-1.5 border-b border-[var(--border)]">
            <h3 className="text-xs font-bold">اسأل المساعد عن خياطة هذا الموديل</h3>
            <p className="text-[10px] text-[var(--muted-foreground)] mt-0.5">
              إجابات عملية مخصصة للقطع والأقمشة المختارة فقط (بدون إرسال أي بيانات شخصية للزبونات).
            </p>
          </div>

          {/* 4 Quick Question Chips */}
          <div className="flex flex-wrap gap-1.5">
            {quickQuestions.map((qq, i) => (
              <button
                key={i}
                type="button"
                disabled={asking}
                onClick={() => sendQuestion(qq)}
                className="text-right px-2 py-1 rounded-lg border border-indigo-500/30 bg-indigo-500/10 hover:bg-indigo-500/20 text-[10px] text-indigo-900 dark:text-indigo-200 disabled:opacity-40 cursor-pointer"
              >
                {qq}
              </button>
            ))}
          </div>

          {/* Chat History */}
          <div className="flex-1 overflow-y-auto space-y-2 min-h-[160px] rounded-lg border border-[var(--border)] bg-[var(--background)] p-2.5 text-xs">
            {messages.length === 0 ? (
              <div className="h-full flex items-center justify-center text-[11px] text-[var(--muted-foreground)] text-center px-4">
                اختر سؤالاً سريعاً من الأعلى أو اكتب سؤالك حول خياطة هذا الموديل أدناه.
              </div>
            ) : (
              messages.map((m, idx) => (
                <div
                  key={idx}
                  className={`rounded-lg px-2.5 py-2 whitespace-pre-wrap leading-relaxed ${
                    m.role === 'user'
                      ? 'bg-indigo-600 text-white mr-6 text-[11px]'
                      : 'bg-[var(--card)] border border-[var(--border)] ml-4 text-[11px]'
                  }`}
                >
                  {m.text}
                </div>
              ))
            )}
            {asking && (
              <div className="text-[11px] text-[var(--muted-foreground)] animate-pulse">
                جاري كتابة الإجابة...
              </div>
            )}
          </div>

          {askError && (
            <div className="rounded-lg border border-rose-500/35 bg-rose-500/10 px-2.5 py-1.5 text-[11px] text-rose-800 dark:text-rose-200">
              {askError}
            </div>
          )}

          {/* Question Form */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              sendQuestion(question);
            }}
            className="flex items-center gap-1.5"
          >
            <input
              type="text"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              maxLength={1000}
              placeholder="اكتب سؤالك عن الخياطة هنا..."
              className="flex-1 min-w-0 rounded-lg border border-[var(--border)] bg-[var(--background)] px-2.5 py-1.5 text-xs"
            />
            <button
              type="submit"
              disabled={asking || !question.trim()}
              className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold disabled:opacity-40 shrink-0 cursor-pointer"
            >
              إرسال
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};

export default SewingGuidePanel;
