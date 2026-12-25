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

export function TrainingLibraryModal({ open, onClose }: TrainingLibraryModalProps) {
  const [tab, setTab] = useState<'examples' | 'corrections'>('examples');
  const [examples, setExamples] = useState<TrainingExample[]>([]);
  const [corrections, setCorrections] = useState<LearnedCorrection[]>([]);
  const [statusMsg, setStatusMsg] = useState<string>('');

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
    if (photoInputRef.current) photoInputRef.current.value = '';
  };

  const handlePhotoUpload = async (file: File | null | undefined) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const raw = String(reader.result || '');
        const resized = await resizeImageDataUrl(raw, 600);
        setImageDataUrl(resized);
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
        <div className="px-4 sm:px-5 pt-3 border-b border-[var(--border)] flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setTab('examples')}
            className={`px-3 py-2 text-xs font-semibold border-b-2 transition-colors cursor-pointer ${
              tab === 'examples'
                ? 'border-[var(--primary)] text-[var(--primary)]'
                : 'border-transparent text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
            }`}
          >
            أمثلة التدريب ({examples.length})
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

        {/* Body */}
        <div className="flex-1 overflow-y-auto custom-scroll p-4 sm:p-5 space-y-4">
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
                    يتم إرسال حتى 3 أمثلة مطابقة للفئة مع كل تحليل صورة جديد.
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
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-[var(--foreground)]">
                      {editingId ? 'تعديل المثال التدريبي' : 'مثال تدريبي جديد'}
                    </span>
                    <button
                      type="button"
                      onClick={resetForm}
                      className="text-[11px] text-[var(--muted-foreground)] hover:underline cursor-pointer"
                    >
                      إلغاء
                    </button>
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
                      <button
                        type="button"
                        onClick={() => photoInputRef.current?.click()}
                        className="text-[11px] text-[var(--primary)] hover:underline cursor-pointer"
                      >
                        تغيير الصورة
                      </button>
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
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
                        <option value="buttons">أزرار</option>
                        <option value="zipper">سحاب</option>
                        <option value="open">مفتوح</option>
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
                      className="px-4 py-1.5 rounded-lg bg-[var(--primary)] text-[var(--primary-foreground)] text-xs font-semibold cursor-pointer"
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
