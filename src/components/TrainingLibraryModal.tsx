import React, { useEffect, useRef, useState } from 'react';
import {
  PhotoMarking,
  TrainingExample,
  LearnedCorrection,
  listTrainingExamples,
  saveTrainingExample,
  deleteTrainingExample,
  listLearnedCorrections,
  deleteLearnedCorrection,
  resizeImageDataUrl,
  exportTrainingBackupJson,
  importTrainingBackupJson,
} from '../studio/trainingStore';
import { PhotoAnnotator } from './PhotoAnnotator';
import { ClarifyingQuestionsPanel } from './ClarifyingQuestionsPanel';
import { recheckAfterAnswers } from '../utils/analysisQualityCheck';
import { getSlotLabelAr, PATTERN_SLOT_META } from '../types/patternPart';

interface TrainingLibraryModalProps {
  open: boolean;
  onClose: () => void;
}

const CATEGORIES = [
  { value: 'dress', label: 'فستان' },
  { value: 'jacket', label: 'جاكيت / بليزر' },
  { value: 'coat', label: 'معطف' },
  { value: 'abaya', label: 'عباية / قفطان' },
  { value: 'shirt', label: 'قميص / بلوزة' },
  { value: 'tshirt', label: 'تيشيرت' },
  { value: 'skirt', label: 'تنورة' },
  { value: 'pants', label: 'بنطلون' },
  { value: 'hoodie', label: 'هودي' },
  { value: 'vest', label: 'فيست / صديري' },
];

function mapNecklineValue(raw: unknown, collarRaw: unknown): string {
  const n = String(raw || '').toLowerCase();
  const c = String(collarRaw || '').toLowerCase();
  if (n.includes('high') || n.includes('turtle') || n.includes('mock') || c === 'stand' || c === 'mandarin') return 'high';
  if (n.includes('vneck') || n === 'v' || n.includes('v_neck')) return 'vneck';
  if (n.includes('sweetheart')) return 'sweetheart';
  if (n.includes('square')) return 'square';
  if (n.includes('boat') || n.includes('bateau')) return 'boat';
  if (n.includes('off')) return 'off_shoulder';
  return 'crew';
}

function mapCollarValue(raw: unknown): string {
  const c = String(raw || '').toLowerCase();
  if (c.includes('lapel') || c.includes('notched') || c.includes('peak')) return 'lapel';
  if (c.includes('shirt') || c.includes('pointed')) return 'shirt';
  if (c.includes('stand') || c.includes('mandarin') || c.includes('high')) return 'stand';
  if (c.includes('hood')) return 'hood';
  if (c.includes('shawl')) return 'shawl';
  return 'none';
}

function mapSleeveValue(raw: unknown): string {
  const s = String(raw || '').toLowerCase();
  if (s.includes('twopiece') || s.includes('two_piece')) return 'twoPiece';
  if (s.includes('three') || s.includes('3/4')) return 'threequarter';
  if (s.includes('short') || s.includes('cap')) return 'short';
  if (s.includes('sleeveless') || s === 'none') return 'sleeveless';
  return 'setIn';
}

function mapClosureValue(raw: unknown, confClosure?: string): string {
  const c = String(raw || '').toLowerCase();
  if (c.includes('zip')) return 'zipper';
  if (c.includes('button')) return 'buttons';
  if (c.includes('lacing') || c.includes('corset')) return 'lacing';
  if (c.includes('open')) return 'open';
  if (confClosure === 'low') return 'uncertain';
  return 'pullover';
}

export function TrainingLibraryModal({ open, onClose }: TrainingLibraryModalProps) {
  const [tab, setTab] = useState<'examples' | 'corrections'>('examples');
  const [examples, setExamples] = useState<TrainingExample[]>([]);
  const [corrections, setCorrections] = useState<LearnedCorrection[]>([]);
  const [statusMsg, setStatusMsg] = useState<string>('');
  const [driveCount, setDriveCount] = useState<number | null>(null);
  const [driveConnected, setDriveConnected] = useState<boolean>(false);

  // Add / Edit form state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [showForm, setShowForm] = useState<boolean>(false);
  const [title, setTitle] = useState<string>('');
  const [category, setCategory] = useState<string>('dress');
  const [neckline, setNeckline] = useState<string>('crew');
  const [collar, setCollar] = useState<string>('none');
  const [sleeve, setSleeve] = useState<string>('setIn');
  const [closure, setClosure] = useState<string>('pullover');
  const [isCorset, setIsCorset] = useState<boolean>(false);
  const [notes, setNotes] = useState<string>('');
  const [imageDataUrl, setImageDataUrl] = useState<string>('');
  const [markings, setMarkings] = useState<PhotoMarking[]>([]);

  // AI auto-prefill state
  const [autoAnalyzeOnUpload, setAutoAnalyzeOnUpload] = useState<boolean>(true);
  const [analyzing, setAnalyzing] = useState<boolean>(false);
  const [aiError, setAiError] = useState<string>('');
  const [aiPrefilled, setAiPrefilled] = useState<boolean>(false);
  const [aiReviewed, setAiReviewed] = useState<boolean>(false);
  const [aiPlan, setAiPlan] = useState<Record<string, any> | null>(null);

  const photoInputRef = useRef<HTMLInputElement>(null);
  const importInputRef = useRef<HTMLInputElement>(null);

  const reload = async () => {
    const [exs, corrs] = await Promise.all([listTrainingExamples(), Promise.resolve(listLearnedCorrections())]);
    setExamples(exs);
    setCorrections(corrs);
  };

  useEffect(() => {
    if (open) {
      setStatusMsg('');
      reload();
      fetch('/api/training/status')
        .then((r) => r.json())
        .then((d) => {
          setDriveConnected(Boolean(d?.connected));
          if (typeof d?.count === 'number') setDriveCount(d.count);
        })
        .catch(() => {
          setDriveConnected(false);
        });
    }
  }, [open]);

  if (!open) return null;

  const resetForm = () => {
    setEditingId(null);
    setShowForm(false);
    setTitle('');
    setCategory('dress');
    setNeckline('crew');
    setCollar('none');
    setSleeve('setIn');
    setClosure('pullover');
    setIsCorset(false);
    setNotes('');
    setImageDataUrl('');
    setMarkings([]);
    setAiError('');
    setAiPrefilled(false);
    setAiReviewed(false);
    setAiPlan(null);
    if (photoInputRef.current) photoInputRef.current.value = '';
  };

  const runAiPrefill = async (dataUrl: string, overwriteAll: boolean) => {
    if (!dataUrl) return;
    setAnalyzing(true);
    setAiError('');
    try {
      const commaIdx = dataUrl.indexOf(',');
      const imageBase64 = commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl;
      const res = await fetch('/api/extract-pattern', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          imageBase64,
          mimeType: 'image/jpeg',
          lang: 'ar',
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.plan) {
        throw new Error(data?.error || 'تعذر التحليل التلقائي — يمكنك التعبئة يدوياً.');
      }
      const p = data.plan;
      setAiPlan(p);

      const validCats = new Set(CATEGORIES.map((c) => c.value));
      const mappedCat = validCats.has(String(p.category || '')) ? String(p.category) : 'dress';
      const mappedNeck = mapNecklineValue(p.neckline, p.collarType);
      const mappedCollar = mapCollarValue(p.collarType);
      const mappedSleeve = mapSleeveValue(p.sleeveType);
      const mappedClosure = mapClosureValue(p.closure, p.confidence?.closure);
      const mappedCorset = Boolean(
        p.isCorsetGown ||
          p.bodiceStyle === 'corset' ||
          p.hasBoningChannels ||
          (Array.isArray(p.skirtLayers) && p.skirtLayers.length > 1),
      );
      const noteParts: string[] = [];
      if (p.constructionHints?.fabricNameAr) noteParts.push(`القماش: ${p.constructionHints.fabricNameAr}`);
      else if (p.fabricSpecific) noteParts.push(`القماش: ${p.fabricSpecific}`);
      if (p.constructionHints?.isSheerOrLace) noteParts.push('دانتيل / تول شفاف');
      if (Array.isArray(p.detectedDetails) && p.detectedDetails.length) {
        noteParts.push(p.detectedDetails.slice(0, 3).join('، '));
      }
      const suggestedNotes = noteParts.join(' · ').slice(0, 220);

      if (overwriteAll || !title.trim()) {
        if (typeof p.garmentTitle === 'string' && p.garmentTitle.trim()) setTitle(p.garmentTitle.trim());
      }
      if (overwriteAll || category === 'dress') setCategory(mappedCat);
      if (overwriteAll || neckline === 'crew') setNeckline(mappedNeck);
      if (overwriteAll || collar === 'none') setCollar(mappedCollar);
      if (overwriteAll || sleeve === 'setIn') setSleeve(mappedSleeve);
      if (overwriteAll || closure === 'pullover') setClosure(mappedClosure);
      if (overwriteAll || !isCorset) setIsCorset(mappedCorset);
      if ((overwriteAll || !notes.trim()) && suggestedNotes) setNotes(suggestedNotes);

      setAiPrefilled(true);
      setAiReviewed(false);
    } catch (err: unknown) {
      setAiError(err instanceof Error ? err.message : 'تعذر التحليل التلقائي — يمكنك التعبئة يدوياً.');
    } finally {
      setAnalyzing(false);
    }
  };

  const handlePhotoUpload = async (file: File | null | undefined) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const raw = String(reader.result || '');
        const resized = await resizeImageDataUrl(raw, 600);
        setImageDataUrl(resized);
        if (autoAnalyzeOnUpload) {
          runAiPrefill(resized, false);
        }
      } catch {
        setStatusMsg('تعذر معالجة الصورة.');
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSaveExample = async () => {
    if (!title.trim() || !imageDataUrl) {
      setStatusMsg('يرجى إدخال عنوان المثال ورفع صورة.');
      return;
    }
    if (aiPrefilled && !aiReviewed) {
      setStatusMsg('يرجى تأكيد مراجعة الحقول المقترحة بالذكاء الاصطناعي قبل الحفظ.');
      return;
    }
    const catLabel = CATEGORIES.find((c) => c.value === category)?.label || category;
    const parts = [
      `الفئة: ${catLabel}`,
      `الرقبة: ${neckline}`,
      `الياقة: ${collar}`,
      `الأكمام: ${sleeve}`,
      `الإغلاق: ${closure}`,
      isCorset ? 'كورسيه متعدد القطع + طبقات تنورة' : '',
      notes.trim() ? `ملاحظات: ${notes.trim()}` : '',
    ].filter(Boolean);

    const ex: TrainingExample = {
      id: editingId || `ex_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      createdAt: Date.now(),
      title: title.trim(),
      category,
      imageDataUrl,
      markings,
      summary: parts.join(' | '),
      notes: notes.trim() || undefined,
    };

    await saveTrainingExample(ex);
    await reload();
    resetForm();
    setStatusMsg('تم حفظ المثال التدريبي بنجاح.');
  };

  const handleEditExample = (ex: TrainingExample) => {
    setEditingId(ex.id);
    setTitle(ex.title);
    setCategory(ex.category || 'dress');
    setImageDataUrl(ex.imageDataUrl);
    setMarkings(ex.markings || []);
    setNotes(ex.notes || '');
    setIsCorset(ex.summary.includes('كورسيه'));
    setAiPrefilled(false);
    setAiReviewed(false);
    setAiPlan(null);
    setShowForm(true);
  };

  const handleDeleteExample = async (id: string) => {
    await deleteTrainingExample(id);
    await reload();
  };

  const handleDeleteCorrection = (id: string) => {
    deleteLearnedCorrection(id);
    setCorrections(listLearnedCorrections());
  };

  const handleExportJson = async () => {
    try {
      const json = await exportTrainingBackupJson();
      const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `alkurdi-ai-training-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      setStatusMsg('تم تصدير نسخة التدريب (JSON).');
    } catch {
      setStatusMsg('تعذر تصدير النسخة الاحتياطية.');
    }
  };

  const handleImportJson = async (file: File | null | undefined) => {
    if (!file) return;
    try {
      const text = await file.text();
      const res = await importTrainingBackupJson(text);
      await reload();
      setStatusMsg(`تم الاستيراد بنجاح: ${res.examples} مثال و ${res.corrections} تصحيح.`);
    } catch {
      setStatusMsg('ملف JSON غير صالح.');
    } finally {
      if (importInputRef.current) importInputRef.current.value = '';
    }
  };

  return (
    <div
      dir="rtl"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-[60] bg-black/55 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="تدريب الذكاء الاصطناعي · كتاب الأمثلة"
    >
      <div className="bg-[var(--card)] border-0 sm:border border-[var(--border)] rounded-none sm:rounded-2xl shadow-2xl w-full max-w-3xl h-[100dvh] sm:h-auto sm:max-h-[90dvh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-4 sm:px-5 py-3.5 border-b border-[var(--border)] flex items-center justify-between gap-3 shrink-0">
          <div>
            <h2 className="text-sm sm:text-base font-semibold text-[var(--foreground)]">
              تدريب الذكاء الاصطناعي · كتاب الأمثلة
            </h2>
            <p className="text-[11px] text-[var(--muted-foreground)] mt-0.5">
              علّم النظام قصّاتك وتفاصيلك المفضلة ليستخدمها كمرجع تلقائي في كل تحليل قادم.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="w-8 h-8 rounded-lg flex items-center justify-center text-[var(--muted-foreground)] hover:text-[var(--foreground)] hover:bg-[var(--secondary)] cursor-pointer shrink-0"
          >
            ✕
          </button>
        </div>

        {/* Tabs */}
        <div className="px-4 sm:px-5 pt-3 border-b border-[var(--border)] flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setTab('examples')}
              className={`px-3 py-2 text-xs font-semibold border-b-2 transition-colors cursor-pointer ${
                tab === 'examples'
                  ? 'border-[var(--primary)] text-[var(--primary)]'
                  : 'border-transparent text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
              }`}
            >
              أمثلة محلية ({examples.length})
            </button>
            <button
              type="button"
              onClick={() => setTab('corrections')}
              className={`px-3 py-2 text-xs font-semibold border-b-2 transition-colors cursor-pointer ${
                tab === 'corrections'
                  ? 'border-[var(--primary)] text-[var(--primary)]'
                  : 'border-transparent text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
              }`}
            >
              التصحيحات المتعلّمة تلقائياً ({corrections.length})
            </button>
          </div>
          <div className="flex items-center gap-2 pb-1.5">
            {driveCount !== null && (
              <span
                className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                  driveConnected
                    ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
                    : 'bg-slate-500/10 border-slate-500/30 text-slate-600'
                }`}
              >
                أمثلة Google Drive: {driveCount}
              </span>
            )}
            <a
              href="/trainer"
              target="_blank"
              rel="noopener noreferrer"
              className="px-2.5 py-1 rounded-lg border border-emerald-500/35 bg-emerald-500/10 hover:bg-emerald-600 hover:text-white text-emerald-700 dark:text-emerald-300 text-[11px] font-semibold transition-colors"
            >
              فتح ورشة التدريب الكاملة (<span dir="ltr" style={{ unicodeBidi: 'isolate' }}>/trainer</span>)
            </a>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto custom-scroll p-4 sm:p-5 space-y-4">
          <div className="rounded-lg border border-sky-500/25 bg-sky-500/5 px-3 py-1.5 text-[11px] text-[var(--muted-foreground)]">
            الأمثلة المحلية هنا منفصلة عن مكتبة Google Drive (في <span dir="ltr" style={{ unicodeBidi: 'isolate' }}>/trainer</span>)، لكن يتم دمج الاثنين معاً تلقائياً عند تحليل أي صورة جديدة.
          </div>

          {statusMsg && (
            <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-700 dark:text-emerald-300">
              {statusMsg}
            </div>
          )}

          {tab === 'examples' ? (
            <div className="space-y-4">
              {!showForm ? (
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs text-[var(--muted-foreground)]">
                    يتم إرسال حتى 3 أمثلة محلية مطابقة للفئة (بالإضافة إلى أمثلة Google Drive) مع كل تحليل جديد.
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      resetForm();
                      setShowForm(true);
                    }}
                    className="px-3 py-1.5 rounded-lg bg-[var(--primary)] text-[var(--primary-foreground)] text-xs font-semibold hover:opacity-92 cursor-pointer shrink-0"
                  >
                    + إضافة مثال تدريبي
                  </button>
                </div>
              ) : (
                <div className="rounded-xl border border-[var(--border)] bg-[var(--background)] p-4 space-y-3 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-[var(--foreground)]">
                      {editingId ? 'تعديل المثال التدريبي' : 'مثال تدريبي جديد'}
                    </span>
                    <div className="flex items-center gap-3">
                      <label className="inline-flex items-center gap-1.5 text-[11px] text-[var(--muted-foreground)] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={autoAnalyzeOnUpload}
                          onChange={(e) => setAutoAnalyzeOnUpload(e.target.checked)}
                          className="accent-[var(--primary)]"
                        />
                        <span>تحليل تلقائي وتعبئة مسبقة بالذكاء الاصطناعي</span>
                      </label>
                      <button
                        type="button"
                        onClick={resetForm}
                        className="text-[11px] text-[var(--muted-foreground)] hover:underline cursor-pointer"
                      >
                        إلغاء
                      </button>
                    </div>
                  </div>

                  <input
                    ref={photoInputRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => handlePhotoUpload(e.target.files?.[0])}
                  />

                  {!imageDataUrl ? (
                    <button
                      type="button"
                      onClick={() => photoInputRef.current?.click()}
                      className="w-full py-6 rounded-xl border-2 border-dashed border-[var(--border)] hover:border-[var(--primary)]/60 text-xs text-[var(--muted-foreground)] hover:text-[var(--foreground)] cursor-pointer"
                    >
                      + اختر صورة الموديل (تُصغّر تلقائياً إلى 600px)
                    </button>
                  ) : (
                    <div className="space-y-2">
                      <PhotoAnnotator imageUrl={imageDataUrl} markings={markings} onChange={setMarkings} />
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => photoInputRef.current?.click()}
                          className="text-[11px] text-[var(--primary)] hover:underline cursor-pointer"
                        >
                          تغيير الصورة
                        </button>
                        <button
                          type="button"
                          disabled={analyzing}
                          onClick={() => runAiPrefill(imageDataUrl, true)}
                          className="px-2.5 py-1 rounded-lg bg-[var(--primary)] text-[var(--primary-foreground)] text-[11px] font-semibold hover:opacity-90 disabled:opacity-45 cursor-pointer"
                        >
                          {analyzing ? 'جاري تحليل الصورة واقتراح الحقول...' : '🔄 تحليل / إعادة تحليل الصورة'}
                        </button>
                      </div>
                    </div>
                  )}

                  {analyzing && (
                    <div className="rounded-lg border border-sky-500/30 bg-sky-500/10 px-3 py-2 text-[11px] text-sky-700 dark:text-sky-300">
                      ⏳ جاري تحليل الصورة واقتراح الحقول... يمكنك المتابعة يدوياً في أي وقت.
                    </div>
                  )}

                  {aiError && (
                    <div className="rounded-lg border border-amber-500/35 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-800 dark:text-amber-200">
                      ⚠️ {aiError}
                    </div>
                  )}

                  {aiPlan && (
                    <div className="space-y-2 rounded-lg border border-sky-500/25 bg-sky-500/5 p-2.5 text-[11px]">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-semibold text-sky-700 dark:text-sky-300">
                          ✨ مقترح بالذكاء الاصطناعي — راجع قبل الحفظ
                        </span>
                        {aiPlan.confidence?.overall && (
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                              aiPlan.confidence.overall === 'high'
                                ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                                : aiPlan.confidence.overall === 'low'
                                  ? 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
                                  : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                            }`}
                          >
                            {aiPlan.confidence.overall === 'high'
                              ? 'ثقة عالية'
                              : aiPlan.confidence.overall === 'low'
                                ? 'ثقة منخفضة'
                                : 'ثقة متوسطة'}
                          </span>
                        )}
                      </div>

                      {Array.isArray(aiPlan.suggestedSlots) && aiPlan.suggestedSlots.length > 0 && (
                        <div className="space-y-1">
                          <div className="text-[10px] text-[var(--muted-foreground)]">
                            الأجزاء المقترحة للتحديد على الصورة:
                          </div>
                          <div className="flex flex-wrap gap-1">
                            {aiPlan.suggestedSlots.map((s: any, idx: number) => {
                              const slotKey = typeof s === 'string' ? s : s?.slot;
                              const meta = PATTERN_SLOT_META.find((m) => m.slot === slotKey);
                              return (
                                <span
                                  key={idx}
                                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full border border-sky-500/35 bg-[var(--card)] text-[10px] font-medium"
                                >
                                  <span
                                    className="w-2 h-2 rounded-full"
                                    style={{ backgroundColor: meta?.defaultColor || '#0284c7' }}
                                  />
                                  {getSlotLabelAr(slotKey)}
                                </span>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      {Array.isArray(aiPlan.qualityWarningsAr) && aiPlan.qualityWarningsAr.length > 0 && (
                        <div className="space-y-0.5 text-[10px] text-amber-800 dark:text-amber-200">
                          <div className="font-bold">تنبيهات المراجعة التلقائية:</div>
                          {aiPlan.qualityWarningsAr.map((w: string, idx: number) => (
                            <div key={idx}>• {w}</div>
                          ))}
                        </div>
                      )}

                      {Array.isArray(aiPlan.clarifyingQuestionsAr) && aiPlan.clarifyingQuestionsAr.length > 0 && (
                        <ClarifyingQuestionsPanel
                          compact
                          questionsAr={aiPlan.clarifyingQuestionsAr}
                          clarifyingItems={aiPlan.clarifyingItems}
                          analysis={aiPlan}
                          onApplyAnswer={(patch, customNote) => {
                            const updated = recheckAfterAnswers(aiPlan, patch, false);
                            setAiPlan(updated);
                            if (patch.suggestedClosure) setClosure(mapClosureValue(patch.suggestedClosure));
                            if (patch.includeBoning !== undefined && patch.includeBoning) setIsCorset(true);
                            if (customNote) {
                              setNotes((prev) => [prev.trim(), customNote].filter(Boolean).join(' · '));
                            }
                          }}
                        />
                      )}
                    </div>
                  )}

                  <div className={`grid grid-cols-1 sm:grid-cols-2 gap-2.5 ${aiPrefilled ? 'rounded-lg p-2 ring-1 ring-sky-500/35 bg-sky-500/[0.03]' : ''}`}>
                    <div>
                      <label className="block text-[11px] text-[var(--muted-foreground)] mb-1">اسم الموديل</label>
                      <input
                        type="text"
                        value={title}
                        onChange={(e) => setTitle(e.target.value)}
                        placeholder="مثلاً: فستان سهرة كورسيه بذيل"
                        className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--card)] text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-[var(--muted-foreground)] mb-1">الفئة</label>
                      <select
                        value={category}
                        onChange={(e) => setCategory(e.target.value)}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--card)] text-xs"
                      >
                        {CATEGORIES.map((c) => (
                          <option key={c.value} value={c.value}>
                            {c.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] text-[var(--muted-foreground)] mb-1">فتحة الرقبة</label>
                      <select
                        value={neckline}
                        onChange={(e) => setNeckline(e.target.value)}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--card)] text-xs"
                      >
                        <option value="crew">دائرية (Crew)</option>
                        <option value="high">ياقة عالية / دانتيل</option>
                        <option value="vneck">حرف V</option>
                        <option value="sweetheart">قلب (Sweetheart)</option>
                        <option value="square">مربعة (Square)</option>
                        <option value="boat">قارب (Boat)</option>
                        <option value="off_shoulder">أوف شولدر</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] text-[var(--muted-foreground)] mb-1">الياقة</label>
                      <select
                        value={collar}
                        onChange={(e) => setCollar(e.target.value)}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--card)] text-xs"
                      >
                        <option value="none">بدون ياقة</option>
                        <option value="lapel">ياقة ريفير (بليزر)</option>
                        <option value="shirt">ياقة قميص</option>
                        <option value="stand">ياقة واقفة</option>
                        <option value="hood">قبعة (Hood)</option>
                        <option value="shawl">ياقة شال</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] text-[var(--muted-foreground)] mb-1">الأكمام</label>
                      <select
                        value={sleeve}
                        onChange={(e) => setSleeve(e.target.value)}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--card)] text-xs"
                      >
                        <option value="setIn">كم طويل عادي</option>
                        <option value="twoPiece">كم جاكيت (قطعتين)</option>
                        <option value="threequarter">كم ثلاثة أرباع</option>
                        <option value="short">كم قصير</option>
                        <option value="sleeveless">بدون أكمام</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] text-[var(--muted-foreground)] mb-1">الإغلاق</label>
                      <select
                        value={closure}
                        onChange={(e) => setClosure(e.target.value)}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--card)] text-xs"
                      >
                        <option value="pullover">بدون إغلاق أمامي</option>
                        <option value="zipper">سحاب</option>
                        <option value="lacing">أربطة كورسيه</option>
                        <option value="buttons">أزرار</option>
                        <option value="open">مفتوح</option>
                        <option value="uncertain">غير مؤكد (الظهر غير ظاهر)</option>
                      </select>
                    </div>
                  </div>

                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={isCorset}
                      onChange={(e) => setIsCorset(e.target.checked)}
                      className="accent-[var(--primary)]"
                    />
                    <span>كورسيه متعدد القطع / طبقات تنورة</span>
                  </label>

                  <div>
                    <label className="block text-[11px] text-[var(--muted-foreground)] mb-1">ملاحظات تفصيلية للذكاء الاصطناعي</label>
                    <input
                      type="text"
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      placeholder="مثلاً: انتبه لوجود وردة 3D على الكتف الأيسر وفتحة جانبية..."
                      className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--card)] text-xs"
                    />
                  </div>

                  {aiPrefilled && (
                    <label className="flex items-center gap-2 rounded-lg border border-amber-500/35 bg-amber-500/10 px-3 py-2 text-[11px] font-semibold text-amber-900 dark:text-amber-200 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={aiReviewed}
                        onChange={(e) => setAiReviewed(e.target.checked)}
                        className="accent-amber-600"
                      />
                      <span>راجعت الحقول المقترحة وصححتها عند الحاجة</span>
                    </label>
                  )}

                  <div className="flex justify-end gap-2 pt-1">
                    <button
                      type="button"
                      onClick={resetForm}
                      className="px-3 py-1.5 rounded-lg border border-[var(--border)] text-xs cursor-pointer"
                    >
                      إلغاء
                    </button>
                    <button
                      type="button"
                      onClick={handleSaveExample}
                      disabled={aiPrefilled && !aiReviewed}
                      className="px-4 py-1.5 rounded-lg bg-[var(--primary)] text-[var(--primary-foreground)] text-xs font-semibold disabled:opacity-45 cursor-pointer"
                    >
                      حفظ المثال
                    </button>
                  </div>
                </div>
              )}

              {examples.length === 0 ? (
                <div className="py-10 text-center text-xs text-[var(--muted-foreground)] rounded-xl border border-dashed border-[var(--border)]">
                  لا توجد أمثلة تدريبية محفوظة بعد. أضف أول مثال أو احفظ أي تحليل ناجح من شاشة المراجعة.
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {examples.map((ex) => (
                    <div
                      key={ex.id}
                      className="rounded-xl border border-[var(--border)] bg-[var(--background)] p-3 flex gap-3 items-start"
                    >
                      <img
                        src={ex.imageDataUrl}
                        alt={ex.title}
                        className="w-16 h-20 object-cover rounded-lg border border-[var(--border)] shrink-0 bg-white"
                      />
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="text-xs font-semibold text-[var(--foreground)] truncate">{ex.title}</div>
                        <div className="text-[10px] text-[var(--muted-foreground)] line-clamp-2 leading-relaxed">
                          {ex.summary}
                        </div>
                        {ex.markings?.length > 0 && (
                          <div className="text-[10px] text-[var(--primary)] font-medium">
                            {ex.markings.length} علامات محددة على الصورة
                          </div>
                        )}
                        <div className="flex items-center gap-2 pt-1">
                          <button
                            type="button"
                            onClick={() => handleEditExample(ex)}
                            className="text-[11px] text-[var(--primary)] hover:underline cursor-pointer"
                          >
                            تعديل
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteExample(ex.id)}
                            className="text-[11px] text-red-500 hover:underline cursor-pointer"
                          >
                            حذف
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-3">
              <p className="text-xs text-[var(--muted-foreground)]">
                عندما تعدّل أي خيار في شاشة "مراجعة الخياط" قبل الرسم، يحفظ النظام التصحيح تلقائياً هنا ليتجنب تكراره مستقبلاً.
              </p>
              {corrections.length === 0 ? (
                <div className="py-10 text-center text-xs text-[var(--muted-foreground)] rounded-xl border border-dashed border-[var(--border)]">
                  لا توجد تصحيحات متعلّمة بعد.
                </div>
              ) : (
                <div className="space-y-2">
                  {corrections.map((c) => (
                    <div
                      key={c.id}
                      className="rounded-xl border border-[var(--border)] bg-[var(--background)] px-3 py-2.5 flex items-center justify-between gap-3 text-xs"
                    >
                      <div className="min-w-0">
                        <span className="inline-block px-1.5 py-0.5 rounded bg-[var(--secondary)] text-[10px] font-medium text-[var(--muted-foreground)] me-2">
                          {c.category}
                        </span>
                        <span className="text-[var(--foreground)]">{c.rule}</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleDeleteCorrection(c.id)}
                        className="text-[11px] text-red-500 hover:underline shrink-0 cursor-pointer"
                      >
                        حذف
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer: JSON Export / Import */}
        <div className="px-4 sm:px-5 py-3 border-t border-[var(--border)] bg-[var(--surface-subtle)]/40 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleExportJson}
              className="px-3 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--background)] hover:bg-[var(--secondary)] text-xs font-medium text-[var(--foreground)] cursor-pointer"
            >
              تصدير نسخة JSON
            </button>
            <input
              ref={importInputRef}
              type="file"
              accept="application/json,.json"
              className="hidden"
              onChange={(e) => handleImportJson(e.target.files?.[0])}
            />
            <button
              type="button"
              onClick={() => importInputRef.current?.click()}
              className="px-3 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--background)] hover:bg-[var(--secondary)] text-xs font-medium text-[var(--foreground)] cursor-pointer"
            >
              استيراد نسخة JSON
            </button>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-lg bg-[var(--primary)] text-[var(--primary-foreground)] text-xs font-semibold cursor-pointer"
          >
            إغلاق
          </button>
        </div>
      </div>
    </div>
  );
}
