import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { PhotoAnnotator } from './PhotoAnnotator';
import { resizeImageDataUrl, type PhotoMarking } from '../studio/trainingStore';

type QueueStatus = 'pending' | 'processing' | 'ready' | 'saved' | 'skipped' | 'error';

interface QueueItem {
  id: string;
  fileName: string;
  fileSize: number;
  imageDataUrl: string;
  status: QueueStatus;
  errorMsg?: string;
  isDuplicate?: boolean;
  title: string;
  category: string;
  neckline: string;
  collarType: string;
  sleeveType: string;
  closure: string;
  isCorsetGown: boolean;
  corsetPanels: number;
  skirtLayersCount: number;
  notes: string;
  markings: PhotoMarking[];
  rawPlan?: any;
}

interface DriveTrainingItem {
  id: string;
  fileId?: string;
  fileName?: string;
  fileSize?: number;
  createdAt?: number;
  title: string;
  category: string;
  neckline?: string;
  collarType?: string;
  sleeveType?: string;
  closure?: string;
  isCorsetGown?: boolean;
  corsetPanels?: number;
  skirtLayersCount?: number;
  notes?: string;
  summary?: string;
  markings?: PhotoMarking[];
}

const CATEGORIES: Array<{ value: string; label: string }> = [
  { value: 'dress', label: 'فستان' },
  { value: 'jacket', label: 'جاكيت' },
  { value: 'coat', label: 'معطف' },
  { value: 'abaya', label: 'عباية' },
  { value: 'shirt', label: 'قميص' },
  { value: 'tshirt', label: 'تيشيرت' },
  { value: 'skirt', label: 'تنورة' },
  { value: 'pants', label: 'بنطال' },
  { value: 'vest', label: 'جيليه' },
  { value: 'hoodie', label: 'هودي' },
  { value: 'other', label: 'أخرى' },
];

const NECKLINES = [
  { value: 'crew', label: 'دائرية' },
  { value: 'vneck', label: 'حرف V' },
  { value: 'boat', label: 'قارب' },
  { value: 'square', label: 'مربعة' },
  { value: 'sweetheart', label: 'قلب' },
  { value: 'off_shoulder', label: 'أوف شولدر' },
  { value: 'halter', label: 'هالتر' },
  { value: 'one_shoulder', label: 'كتف واحد' },
  { value: 'cowl', label: 'منسدلة' },
];

const COLLARS = [
  { value: 'none', label: 'بدون ياقة' },
  { value: 'lapel', label: 'ريفير' },
  { value: 'shirt', label: 'ياقة قميص' },
  { value: 'stand', label: 'ياقة واقفة' },
  { value: 'hood', label: 'قبعة (هودي)' },
  { value: 'shawl', label: 'ياقة شال' },
  { value: 'peter_pan', label: 'بيتر بان' },
  { value: 'sailor', label: 'بحارة' },
];

const SLEEVES = [
  { value: 'setIn', label: 'كم طويل' },
  { value: 'twoPiece', label: 'كم جاكيت (قطعتين)' },
  { value: 'short', label: 'كم قصير' },
  { value: 'threequarter', label: 'ثلاث أرباع' },
  { value: 'sleeveless', label: 'بدون أكمام' },
];

const CLOSURES = [
  { value: 'pullover', label: 'مغلق (بلوفر)' },
  { value: 'buttons', label: 'أزرار' },
  { value: 'zipper', label: 'سحاب' },
  { value: 'open', label: 'مفتوح' },
];

function catLabel(val: string): string {
  return CATEGORIES.find((c) => c.value === val)?.label || val;
}

function buildSuggestedMarkings(plan: any): PhotoMarking[] {
  if (!plan || typeof plan !== 'object') return [];
  const out: PhotoMarking[] = [];
  let idx = 0;
  const add = (label: string, color: string, xPct: number, yPct: number, wPct: number, hPct: number) => {
    out.push({ id: `ai_${Date.now().toString(36)}_${idx++}`, label, color, xPct, yPct, wPct, hPct });
  };

  if (plan.collarType && plan.collarType !== 'none') {
    add('ياقة', '#0ea5e9', 36, 8, 28, 12);
  } else if (plan.neckline) {
    add('فتحة الرقبة', '#6366f1', 38, 10, 24, 10);
  }
  if (plan.sleeveType && plan.sleeveType !== 'sleeveless') {
    add('كم', '#10b981', 14, 18, 18, 30);
  }
  if (plan.isCorsetGown || plan.bodiceStyle === 'corset') {
    add('كورسيه', '#8b5cf6', 32, 22, 36, 26);
  }
  if (plan.hasChestPocket || plan.hasHipPocket || plan.hasWeltPocket || plan.hasKangarooPocket) {
    add('جيب', '#f59e0b', 56, 46, 16, 14);
  }
  if (plan.hasBelt) {
    add('حزام', '#ec4899', 30, 44, 40, 8);
  }
  if (plan.closure === 'buttons' || plan.closure === 'zipper') {
    add('أزرار / سحاب', '#f97316', 46, 20, 8, 36);
  }
  if (Array.isArray(plan.motifs) && plan.motifs.length > 0) {
    add('وردة / زخرفة', '#a855f7', 38, 30, 22, 18);
  }
  if ((plan.slitLengthCm || 0) > 0) {
    add('فتحة / شق', '#ef4444', 44, 68, 12, 24);
  }
  return out;
}

function buildSummaryText(item: QueueItem): string {
  const parts = [
    `التصنيف: ${catLabel(item.category)}`,
    `الرقبة: ${NECKLINES.find((n) => n.value === item.neckline)?.label || item.neckline}`,
    `الياقة: ${COLLARS.find((c) => c.value === item.collarType)?.label || item.collarType}`,
    `الكم: ${SLEEVES.find((s) => s.value === item.sleeveType)?.label || item.sleeveType}`,
    `الإغلاق: ${CLOSURES.find((c) => c.value === item.closure)?.label || item.closure}`,
  ];
  if (item.isCorsetGown) {
    parts.push(`كورسيه (${item.corsetPanels} ألواح، ${item.skirtLayersCount} طبقات)`);
  }
  if (item.notes.trim()) parts.push(`ملاحظات: ${item.notes.trim()}`);
  return parts.join(' | ');
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to read file'));
    reader.readAsDataURL(file);
  });
}

function downloadTextFile(filename: string, content: string, mime = 'application/json') {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export const TrainerApp: React.FC = () => {
  const [tab, setTab] = useState<'workshop' | 'library'>('workshop');
  const [driveConnected, setDriveConnected] = useState<boolean | null>(null);
  const [driveItems, setDriveItems] = useState<DriveTrainingItem[]>([]);
  const [loadingDrive, setLoadingDrive] = useState(false);

  const [queue, setQueue] = useState<QueueItem[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [paused, setPaused] = useState(false);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  // Library tab filters & inline edit
  const [searchQuery, setSearchQuery] = useState('');
  const [filterCat, setFilterCat] = useState('all');
  const [editingDriveItem, setEditingDriveItem] = useState<DriveTrainingItem | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const processingRef = useRef(false);
  const pausedRef = useRef(paused);
  pausedRef.current = paused;

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => {
      setToast((cur) => (cur === msg ? null : cur));
    }, 3000);
  }, []);

  const fetchDriveList = useCallback(async () => {
    setLoadingDrive(true);
    try {
      const res = await fetch('/api/training/list');
      if (!res.ok) {
        setDriveConnected(false);
        return;
      }
      const data = await res.json();
      setDriveConnected(data?.connected !== false);
      setDriveItems(Array.isArray(data?.items) ? data.items : []);
    } catch {
      setDriveConnected(false);
    } finally {
      setLoadingDrive(false);
    }
  }, []);

  useEffect(() => {
    fetchDriveList();
  }, [fetchDriveList]);

  const categoryCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const it of driveItems) {
      const c = it.category || 'other';
      counts[c] = (counts[c] || 0) + 1;
    }
    return counts;
  }, [driveItems]);

  const selectedItem = useMemo(
    () => queue.find((q) => q.id === selectedId) || null,
    [queue, selectedId],
  );

  const updateQueueItem = useCallback((id: string, patch: Partial<QueueItem>) => {
    setQueue((prev) => prev.map((it) => (it.id === id ? { ...it, ...patch } : it)));
  }, []);

  const handleFilesSelected = useCallback(
    async (files: FileList | File[]) => {
      const arr = Array.from(files)
        .filter((f) => f.type.startsWith('image/'))
        .slice(0, 50);
      if (arr.length === 0) return;

      const existingTitles = new Set(
        driveItems.map((d) => String(d.fileName || d.title || '').trim().toLowerCase()),
      );
      const existingSizes = new Set(
        driveItems.map((d) => Number(d.fileSize || 0)).filter((s) => s > 0),
      );

      const newItems: QueueItem[] = [];
      for (const f of arr) {
        try {
          const dataUrl = await readFileAsDataUrl(f);
          const baseName = f.name.replace(/\.[^.]+$/, '');
          const isDup =
            existingTitles.has(f.name.trim().toLowerCase()) ||
            existingTitles.has(baseName.trim().toLowerCase()) ||
            (f.size > 0 && existingSizes.has(f.size));
          newItems.push({
            id: `q_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
            fileName: f.name,
            fileSize: f.size,
            imageDataUrl: dataUrl,
            status: 'pending',
            isDuplicate: isDup,
            title: baseName,
            category: 'dress',
            neckline: 'crew',
            collarType: 'none',
            sleeveType: 'setIn',
            closure: 'pullover',
            isCorsetGown: false,
            corsetPanels: 8,
            skirtLayersCount: 2,
            notes: '',
            markings: [],
          });
        } catch {
          // Skip unreadable file
        }
      }

      if (newItems.length > 0) {
        setQueue((prev) => [...prev, ...newItems]);
        setSelectedId((cur) => cur || newItems[0].id);
        showToast(`تمت إضافة ${newItems.length} صورة إلى الطابور`);
      }
    },
    [driveItems, showToast],
  );

  // Sequential queue processor (1 at a time with 1.5s delay between calls)
  useEffect(() => {
    if (paused || processingRef.current) return;
    const nextPending = queue.find((q) => q.status === 'pending');
    if (!nextPending) return;

    processingRef.current = true;
    let cancelled = false;

    const run = async () => {
      updateQueueItem(nextPending.id, { status: 'processing', errorMsg: undefined });
      try {
        const resized = await resizeImageDataUrl(nextPending.imageDataUrl, 768);
        const commaIdx = resized.indexOf(',');
        const imageBase64 = commaIdx >= 0 ? resized.slice(commaIdx + 1) : resized;
        const res = await fetch('/api/extract-pattern', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            imageBase64,
            mimeType: 'image/jpeg',
            measurements: {
              bust: 92,
              waist: 74,
              hip: 98,
              shoulder: 40,
              backLength: 41,
              topLength: 62,
              sleeveLength: 60,
              dressLength: 135,
              skirtLength: 65,
              inseam: 78,
            },
          }),
        });
        if (!res.ok) {
          const errJson = await res.json().catch(() => ({}));
          throw new Error(errJson?.error || `HTTP ${res.status}`);
        }
        const data = await res.json();
        const plan = data?.plan || data;
        if (!cancelled) {
          updateQueueItem(nextPending.id, {
            status: 'ready',
            title: plan?.garmentTitle || nextPending.title,
            category: plan?.category || 'dress',
            neckline: plan?.neckline || 'crew',
            collarType: plan?.collarType || 'none',
            sleeveType: plan?.sleeveType || 'setIn',
            closure: plan?.closure || 'pullover',
            isCorsetGown: Boolean(plan?.isCorsetGown),
            corsetPanels: Number(plan?.corsetPanels || 8),
            skirtLayersCount: Array.isArray(plan?.skirtLayers) ? plan.skirtLayers.length : 2,
            markings: buildSuggestedMarkings(plan),
            rawPlan: plan,
          });
        }
      } catch (err: any) {
        if (!cancelled) {
          updateQueueItem(nextPending.id, {
            status: 'ready',
            errorMsg: err?.message || 'تعذر التحليل التلقائي، يمكنك التعبئة يدوياً',
          });
        }
      } finally {
        await new Promise((r) => setTimeout(r, 1500));
        processingRef.current = false;
        // Trigger next effect tick if not paused
        if (!cancelled && !pausedRef.current) {
          setQueue((prev) => [...prev]);
        }
      }
    };

    run();
    return () => {
      cancelled = true;
    };
  }, [queue, paused, updateQueueItem]);

  const advanceToNext = useCallback(
    (currentId: string) => {
      const idx = queue.findIndex((q) => q.id === currentId);
      const nextReady =
        queue.slice(idx + 1).find((q) => q.status === 'ready' || q.status === 'pending') ||
        queue.slice(0, Math.max(0, idx)).find((q) => q.status === 'ready' || q.status === 'pending');
      if (nextReady) setSelectedId(nextReady.id);
    },
    [queue],
  );

  const handleSaveToDrive = useCallback(
    async (item: QueueItem) => {
      if (savingId) return;
      setSavingId(item.id);
      try {
        const resizedDataUrl = await resizeImageDataUrl(item.imageDataUrl, 768);
        const commaIdx = resizedDataUrl.indexOf(',');
        const imageBase64 = commaIdx >= 0 ? resizedDataUrl.slice(commaIdx + 1) : resizedDataUrl;

        const payload = {
          title: item.title.trim() || item.fileName,
          fileName: item.fileName,
          fileSize: item.fileSize,
          category: item.category,
          neckline: item.neckline,
          collarType: item.collarType,
          sleeveType: item.sleeveType,
          closure: item.closure,
          isCorsetGown: item.isCorsetGown,
          corsetPanels: item.corsetPanels,
          skirtLayersCount: item.skirtLayersCount,
          notes: item.notes,
          summary: buildSummaryText(item),
          markings: item.markings,
          imageBase64,
          mimeType: 'image/jpeg',
        };

        const res = await fetch('/api/training/save', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        if (!res.ok) {
          const err = await res.json().catch(() => ({}));
          throw new Error(err?.error || 'فشل الحفظ في Google Drive');
        }
        updateQueueItem(item.id, { status: 'saved', errorMsg: undefined });
        showToast(`تم حفظ "${payload.title}" في Google Drive ✅`);
        fetchDriveList();
        advanceToNext(item.id);
      } catch (err: any) {
        showToast(err?.message || 'حدث خطأ أثناء الحفظ');
      } finally {
        setSavingId(null);
      }
    },
    [savingId, updateQueueItem, showToast, fetchDriveList, advanceToNext],
  );

  const handleSkipItem = useCallback(
    (item: QueueItem) => {
      updateQueueItem(item.id, { status: 'skipped' });
      advanceToNext(item.id);
    },
    [updateQueueItem, advanceToNext],
  );

  // Keyboard shortcuts in Workshop tab: Enter = Save & Next, Delete = Skip, ArrowUp/ArrowDown = Switch
  useEffect(() => {
    if (tab !== 'workshop') return;
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName || '';
      if (tag === 'TEXTAREA') return;

      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        if (tag === 'INPUT' || tag === 'SELECT') return;
        if (queue.length === 0) return;
        e.preventDefault();
        const curIdx = queue.findIndex((q) => q.id === selectedId);
        const nextIdx =
          e.key === 'ArrowDown'
            ? (curIdx + 1) % queue.length
            : (curIdx - 1 + queue.length) % queue.length;
        setSelectedId(queue[nextIdx].id);
      } else if (e.key === 'Delete') {
        if (tag === 'INPUT' || tag === 'SELECT') return;
        if (selectedItem) {
          e.preventDefault();
          handleSkipItem(selectedItem);
        }
      } else if (e.key === 'Enter') {
        if (selectedItem && selectedItem.status !== 'saved' && !savingId) {
          e.preventDefault();
          handleSaveToDrive(selectedItem);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [tab, queue, selectedId, selectedItem, savingId, handleSaveToDrive, handleSkipItem]);

  const handleDeleteDriveItem = async (id: string) => {
    try {
      const res = await fetch(`/api/training/${encodeURIComponent(id)}`, { method: 'DELETE' });
      if (!res.ok) throw new Error('فشل الحذف');
      setDriveItems((prev) => prev.filter((it) => it.id !== id));
      if (editingDriveItem?.id === id) setEditingDriveItem(null);
      showToast('تم حذف المثال من Google Drive');
    } catch {
      showToast('تعذر حذف المثال');
    }
  };

  const handleUpdateDriveItem = async () => {
    if (!editingDriveItem) return;
    try {
      const res = await fetch('/api/training/save', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(editingDriveItem),
      });
      if (!res.ok) throw new Error('فشل التحديث');
      showToast('تم تحديث بيانات المثال ✅');
      setEditingDriveItem(null);
      fetchDriveList();
    } catch {
      showToast('تعذر تحديث المثال');
    }
  };

  const filteredDriveItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return driveItems.filter((it) => {
      if (filterCat !== 'all' && it.category !== filterCat) return false;
      if (!q) return true;
      return (
        String(it.title || '').toLowerCase().includes(q) ||
        String(it.summary || '').toLowerCase().includes(q) ||
        String(it.notes || '').toLowerCase().includes(q)
      );
    });
  }, [driveItems, searchQuery, filterCat]);

  const processedCount = queue.filter((q) => q.status !== 'pending' && q.status !== 'processing').length;
  const progressPct = queue.length > 0 ? Math.round((processedCount / queue.length) * 100) : 0;

  const statusBadge = (st: QueueStatus) => {
    switch (st) {
      case 'pending':
      case 'processing':
        return <span className="px-1.5 py-0.5 rounded text-[10px] bg-amber-100 text-amber-800 font-semibold">جاري التحضير</span>;
      case 'ready':
        return <span className="px-1.5 py-0.5 rounded text-[10px] bg-sky-100 text-sky-800 font-semibold">جاهز للمراجعة</span>;
      case 'saved':
        return <span className="px-1.5 py-0.5 rounded text-[10px] bg-emerald-100 text-emerald-800 font-semibold">محفوظ في Drive</span>;
      case 'skipped':
        return <span className="px-1.5 py-0.5 rounded text-[10px] bg-slate-200 text-slate-600 font-semibold">تم التخطي</span>;
      default:
        return <span className="px-1.5 py-0.5 rounded text-[10px] bg-rose-100 text-rose-700 font-semibold">خطأ</span>;
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col" dir="rtl">
      {/* Top Bar */}
      <header className="sticky top-0 z-30 bg-white border-b border-slate-200 px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 shadow-xs">
        <div className="flex items-center gap-3 flex-wrap">
          <h1 className="text-base font-bold text-slate-900">ورشة تدريب الذكاء الاصطناعي · الكردي</h1>
          {driveConnected === true ? (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
              Google Drive متصل ✅ ({driveItems.length} مثال)
            </span>
          ) : driveConnected === false ? (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-amber-50 text-amber-800 border border-amber-200">
              Google Drive غير متصل بعد — تحقق من إعدادات الخادم
            </span>
          ) : (
            <span className="text-xs text-slate-500">جاري فحص اتصال Drive...</span>
          )}

          {/* Per-category breakdown pills */}
          {Object.keys(categoryCounts).length > 0 && (
            <div className="hidden lg:flex items-center gap-1 flex-wrap">
              {Object.entries(categoryCounts).map(([cat, cnt]) => (
                <span
                  key={cat}
                  className="px-2 py-0.5 rounded-full text-[11px] bg-slate-100 text-slate-700 border border-slate-200"
                >
                  {catLabel(cat)}: {cnt}
                </span>
              ))}
            </div>
          )}
        </div>

        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-0.5">
            <button
              type="button"
              onClick={() => setTab('workshop')}
              className={`px-3 py-1 rounded-md text-xs font-semibold transition-colors ${
                tab === 'workshop' ? 'bg-white text-indigo-700 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              ورشة التدريب السريعة
            </button>
            <button
              type="button"
              onClick={() => {
                setTab('library');
                fetchDriveList();
              }}
              className={`px-3 py-1 rounded-md text-xs font-semibold transition-colors ${
                tab === 'library' ? 'bg-white text-indigo-700 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              مكتبة Google Drive ({driveItems.length})
            </button>
          </div>
          <a
            href="/"
            className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-slate-900 text-white hover:bg-slate-800 transition-colors"
          >
            العودة للتطبيق الرئيسي
          </a>
        </div>
      </header>

      {toast && (
        <div className="fixed bottom-4 left-4 z-50 bg-slate-900 text-white text-xs font-medium px-4 py-2.5 rounded-xl shadow-lg">
          {toast}
        </div>
      )}

      {tab === 'workshop' ? (
        <main className="flex-1 p-4 flex flex-col gap-4 max-w-[1600px] w-full mx-auto">
          {/* Batch Upload + Queue Progress Bar */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-center">
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setIsDragging(false);
                if (e.dataTransfer.files?.length) handleFilesSelected(e.dataTransfer.files);
              }}
              onClick={() => fileInputRef.current?.click()}
              className={`lg:col-span-7 border-2 border-dashed rounded-xl px-4 py-3 cursor-pointer transition-colors flex items-center justify-between gap-3 ${
                isDragging
                  ? 'border-indigo-500 bg-indigo-50'
                  : 'border-slate-300 bg-white hover:border-indigo-400'
              }`}
            >
              <div>
                <div className="text-sm font-bold text-slate-800">
                  اسحب وأفلت 1–50 صورة هنا أو اضغط للاختيار
                </div>
                <div className="text-xs text-slate-500">
                  التحليل التلقائي يعمل صورة بصورة (فاصل 1.5 ثانية) • اختصارات: Enter للحفظ والتالي، Delete للتخطي، ↑↓ للتنقل
                </div>
              </div>
              <span className="px-3 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-semibold shrink-0">
                رفع دفعة صور
              </span>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                multiple
                className="hidden"
                onChange={(e) => {
                  if (e.target.files?.length) handleFilesSelected(e.target.files);
                  e.target.value = '';
                }}
              />
            </div>

            <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl px-4 py-3 flex flex-col gap-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-700">
                  تقدم الطابور: {processedCount} / {queue.length} ({progressPct}%)
                </span>
                <button
                  type="button"
                  onClick={() => setPaused((p) => !p)}
                  className={`px-2.5 py-1 rounded-md text-xs font-semibold border ${
                    paused
                      ? 'bg-emerald-600 text-white border-emerald-600'
                      : 'bg-amber-50 text-amber-800 border-amber-200'
                  }`}
                >
                  {paused ? 'متابعة التحليل ▶' : 'إيقاف مؤقت ⏸'}
                </button>
              </div>
              <div className="w-full h-2 rounded-full bg-slate-100 overflow-hidden">
                <div
                  className="h-full bg-indigo-600 transition-all duration-300"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
            </div>
          </div>

          {/* 3-Column Assembly-Line Layout */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 flex-1 min-h-[540px]">
            {/* Column 1: Queue List */}
            <section className="lg:col-span-3 bg-white border border-slate-200 rounded-xl p-3 flex flex-col gap-2 max-h-[72vh] overflow-y-auto">
              <div className="flex items-center justify-between pb-1 border-b border-slate-100">
                <h2 className="text-xs font-bold text-slate-700">قائمة الصور ({queue.length})</h2>
                {queue.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setQueue([]);
                      setSelectedId(null);
                    }}
                    className="text-[11px] text-rose-600 hover:underline"
                  >
                    تفريغ الطابور
                  </button>
                )}
              </div>
              {queue.length === 0 ? (
                <div className="text-xs text-slate-400 text-center py-12">
                  ارفع مجموعة صور للبدء في ورشة التدريب السريعة
                </div>
              ) : (
                queue.map((item) => {
                  const isSel = item.id === selectedId;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setSelectedId(item.id)}
                      className={`w-full text-right p-2 rounded-lg border transition-all flex items-center gap-2.5 ${
                        isSel
                          ? 'border-indigo-500 bg-indigo-50/70 ring-1 ring-indigo-300'
                          : 'border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      <img
                        src={item.imageDataUrl}
                        alt={item.title}
                        className="w-11 h-11 rounded object-cover shrink-0 border border-slate-200"
                      />
                      <div className="flex-1 min-w-0">
                        <div className="text-xs font-semibold text-slate-800 truncate">
                          {item.title || item.fileName}
                        </div>
                        <div className="flex items-center gap-1 mt-1 flex-wrap">
                          {statusBadge(item.status)}
                          {item.isDuplicate && (
                            <span className="px-1.5 py-0.5 rounded text-[10px] bg-orange-100 text-orange-800 font-semibold">
                              مكرر محتمل ⚠️
                            </span>
                          )}
                        </div>
                      </div>
                    </button>
                  );
                })
              )}
            </section>

            {/* Column 2: Center PhotoAnnotator */}
            <section className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-3 flex flex-col gap-2">
              <div className="flex items-center justify-between pb-1 border-b border-slate-100">
                <h2 className="text-xs font-bold text-slate-700">تحديد التفاصيل على الصورة</h2>
                {selectedItem && (
                  <span className="text-[11px] text-slate-500 truncate max-w-[220px]">
                    {selectedItem.fileName}
                  </span>
                )}
              </div>
              {selectedItem ? (
                <PhotoAnnotator
                  imageUrl={selectedItem.imageDataUrl}
                  markings={selectedItem.markings}
                  onChange={(next) => updateQueueItem(selectedItem.id, { markings: next })}
                />
              ) : (
                <div className="flex-1 flex items-center justify-center text-xs text-slate-400">
                  اختر صورة من القائمة لتعديل المربعات الملونة
                </div>
              )}
            </section>

            {/* Column 3: Right Compact Pre-filled Form */}
            <section className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-3.5 flex flex-col gap-3">
              <div className="flex items-center justify-between pb-1 border-b border-slate-100">
                <h2 className="text-xs font-bold text-slate-700">بيانات المثال التدريبي</h2>
                {selectedItem && statusBadge(selectedItem.status)}
              </div>

              {selectedItem ? (
                <>
                  {selectedItem.errorMsg && (
                    <div className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5">
                      {selectedItem.errorMsg}
                    </div>
                  )}

                  <div className="grid grid-cols-2 gap-2.5 text-xs">
                    <label className="col-span-2 flex flex-col gap-1">
                      <span className="font-semibold text-slate-600">عنوان التصميم</span>
                      <input
                        type="text"
                        value={selectedItem.title}
                        onChange={(e) => updateQueueItem(selectedItem.id, { title: e.target.value })}
                        className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs"
                      />
                    </label>

                    <label className="flex flex-col gap-1">
                      <span className="font-semibold text-slate-600">التصنيف</span>
                      <select
                        value={selectedItem.category}
                        onChange={(e) => updateQueueItem(selectedItem.id, { category: e.target.value })}
                        className="rounded-lg border border-slate-200 px-2 py-1.5 text-xs bg-white"
                      >
                        {CATEGORIES.map((c) => (
                          <option key={c.value} value={c.value}>{c.label}</option>
                        ))}
                      </select>
                    </label>

                    <label className="flex flex-col gap-1">
                      <span className="font-semibold text-slate-600">فتحة الرقبة</span>
                      <select
                        value={selectedItem.neckline}
                        onChange={(e) => updateQueueItem(selectedItem.id, { neckline: e.target.value })}
                        className="rounded-lg border border-slate-200 px-2 py-1.5 text-xs bg-white"
                      >
                        {NECKLINES.map((n) => (
                          <option key={n.value} value={n.value}>{n.label}</option>
                        ))}
                      </select>
                    </label>

                    <label className="flex flex-col gap-1">
                      <span className="font-semibold text-slate-600">الياقة</span>
                      <select
                        value={selectedItem.collarType}
                        onChange={(e) => updateQueueItem(selectedItem.id, { collarType: e.target.value })}
                        className="rounded-lg border border-slate-200 px-2 py-1.5 text-xs bg-white"
                      >
                        {COLLARS.map((c) => (
                          <option key={c.value} value={c.value}>{c.label}</option>
                        ))}
                      </select>
                    </label>

                    <label className="flex flex-col gap-1">
                      <span className="font-semibold text-slate-600">الكم</span>
                      <select
                        value={selectedItem.sleeveType}
                        onChange={(e) => updateQueueItem(selectedItem.id, { sleeveType: e.target.value })}
                        className="rounded-lg border border-slate-200 px-2 py-1.5 text-xs bg-white"
                      >
                        {SLEEVES.map((s) => (
                          <option key={s.value} value={s.value}>{s.label}</option>
                        ))}
                      </select>
                    </label>

                    <label className="col-span-2 flex flex-col gap-1">
                      <span className="font-semibold text-slate-600">الإغلاق</span>
                      <select
                        value={selectedItem.closure}
                        onChange={(e) => updateQueueItem(selectedItem.id, { closure: e.target.value })}
                        className="rounded-lg border border-slate-200 px-2 py-1.5 text-xs bg-white"
                      >
                        {CLOSURES.map((c) => (
                          <option key={c.value} value={c.value}>{c.label}</option>
                        ))}
                      </select>
                    </label>

                    <label className="col-span-2 flex items-center gap-2 pt-1 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={selectedItem.isCorsetGown}
                        onChange={(e) => updateQueueItem(selectedItem.id, { isCorsetGown: e.target.checked })}
                        className="rounded accent-indigo-600"
                      />
                      <span className="font-semibold text-slate-700">فستان زفاف / سهرة بكورسيه وطبقات</span>
                    </label>

                    {selectedItem.isCorsetGown && (
                      <>
                        <label className="flex flex-col gap-1">
                          <span className="font-semibold text-slate-600">ألواح الكورسيه</span>
                          <select
                            value={selectedItem.corsetPanels}
                            onChange={(e) => updateQueueItem(selectedItem.id, { corsetPanels: Number(e.target.value) })}
                            className="rounded-lg border border-slate-200 px-2 py-1.5 text-xs bg-white"
                          >
                            <option value={6}>6 ألواح</option>
                            <option value={8}>8 ألواح</option>
                            <option value={10}>10 ألواح</option>
                          </select>
                        </label>
                        <label className="flex flex-col gap-1">
                          <span className="font-semibold text-slate-600">عدد طبقات التنورة</span>
                          <input
                            type="number"
                            min={1}
                            max={6}
                            value={selectedItem.skirtLayersCount}
                            onChange={(e) =>
                              updateQueueItem(selectedItem.id, { skirtLayersCount: Math.max(1, Number(e.target.value) || 1) })
                            }
                            className="rounded-lg border border-slate-200 px-2 py-1.5 text-xs"
                          />
                        </label>
                      </>
                    )}

                    <label className="col-span-2 flex flex-col gap-1">
                      <span className="font-semibold text-slate-600">ملاحظات تفصيلية للذكاء الاصطناعي</span>
                      <textarea
                        rows={3}
                        value={selectedItem.notes}
                        onChange={(e) => updateQueueItem(selectedItem.id, { notes: e.target.value })}
                        placeholder="أضف أي ملاحظة مهمة حول القصة أو القماش..."
                        className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs resize-none"
                      />
                    </label>
                  </div>

                  <div className="mt-auto flex flex-col gap-2 pt-2 border-t border-slate-100">
                    <button
                      type="button"
                      disabled={savingId === selectedItem.id}
                      onClick={() => handleSaveToDrive(selectedItem)}
                      className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-sm font-bold shadow-sm transition-colors"
                    >
                      {savingId === selectedItem.id ? 'جاري الحفظ في Drive...' : 'حفظ في Drive والتالي (Enter) ✅'}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSkipItem(selectedItem)}
                      className="w-full py-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 text-xs font-semibold"
                    >
                      تخطي هذه الصورة (Delete)
                    </button>
                  </div>
                </>
              ) : (
                <div className="flex-1 flex items-center justify-center text-xs text-slate-400">
                  اختر صورة من الطابور لمراجعة وحفظ بياناتها
                </div>
              )}
            </section>
          </div>
        </main>
      ) : (
        /* Collection Manager Tab (Google Drive Library) */
        <main className="flex-1 p-4 flex flex-col gap-4 max-w-[1600px] w-full mx-auto">
          <div className="bg-white border border-slate-200 rounded-xl p-3 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 flex-wrap flex-1">
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="بحث بالعنوان أو الملاحظات..."
                className="w-64 rounded-lg border border-slate-200 px-3 py-1.5 text-xs"
              />
              <select
                value={filterCat}
                onChange={(e) => setFilterCat(e.target.value)}
                className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs bg-white"
              >
                <option value="all">جميع التصنيفات ({driveItems.length})</option>
                {CATEGORIES.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.label} ({categoryCounts[c.value] || 0})
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={fetchDriveList}
                className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold hover:bg-slate-50"
              >
                تحديث القائمة
              </button>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  const jsonl = filteredDriveItems.map((it) => JSON.stringify(it)).join('\n');
                  downloadTextFile('alkurdi-training.jsonl', jsonl, 'application/x-ndjson');
                }}
                className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold"
              >
                تصدير JSONL
              </button>
              <button
                type="button"
                onClick={() => {
                  downloadTextFile('alkurdi-training.json', JSON.stringify(filteredDriveItems, null, 2));
                }}
                className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-900 text-white text-xs font-semibold"
              >
                تصدير JSON
              </button>
            </div>
          </div>

          {loadingDrive ? (
            <div className="text-center py-16 text-sm text-slate-500">جاري تحميل مكتبة Google Drive...</div>
          ) : filteredDriveItems.length === 0 ? (
            <div className="text-center py-16 text-sm text-slate-400">لا توجد أمثلة مطابقة في مكتبة Google Drive</div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3">
              {filteredDriveItems.map((item) => (
                <div
                  key={item.id}
                  className="bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col shadow-2xs"
                >
                  <div className="aspect-[4/3] bg-slate-100 relative overflow-hidden">
                    {item.fileId ? (
                      <img
                        src={`/api/training/image/${encodeURIComponent(item.fileId)}`}
                        alt={item.title}
                        loading="lazy"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-xs text-slate-400">
                        بدون صورة
                      </div>
                    )}
                    <span className="absolute top-2 right-2 px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-900/75 text-white">
                      {catLabel(item.category)}
                    </span>
                  </div>
                  <div className="p-2.5 flex flex-col gap-1.5 flex-1">
                    <div className="text-xs font-bold text-slate-800 truncate">{item.title}</div>
                    {item.summary && (
                      <div className="text-[11px] text-slate-500 line-clamp-2">{item.summary}</div>
                    )}
                    <div className="mt-auto pt-2 flex items-center justify-between gap-2 border-t border-slate-100">
                      <button
                        type="button"
                        onClick={() => setEditingDriveItem({ ...item })}
                        className="text-[11px] font-semibold text-indigo-600 hover:underline"
                      >
                        تعديل
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteDriveItem(item.id)}
                        className="text-[11px] font-semibold text-rose-600 hover:underline"
                      >
                        حذف
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Quick Edit Modal for Drive Item */}
          {editingDriveItem && (
            <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
              <div className="bg-white rounded-2xl max-w-md w-full p-4 flex flex-col gap-3 shadow-xl">
                <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                  <h3 className="text-sm font-bold text-slate-800">تعديل المثال التدريبي</h3>
                  <button
                    type="button"
                    onClick={() => setEditingDriveItem(null)}
                    className="text-slate-400 hover:text-slate-700 font-bold"
                  >
                    ×
                  </button>
                </div>
                <label className="flex flex-col gap-1 text-xs">
                  <span className="font-semibold text-slate-600">العنوان</span>
                  <input
                    type="text"
                    value={editingDriveItem.title}
                    onChange={(e) => setEditingDriveItem({ ...editingDriveItem, title: e.target.value })}
                    className="rounded-lg border border-slate-200 px-2.5 py-1.5"
                  />
                </label>
                <label className="flex flex-col gap-1 text-xs">
                  <span className="font-semibold text-slate-600">التصنيف</span>
                  <select
                    value={editingDriveItem.category}
                    onChange={(e) => setEditingDriveItem({ ...editingDriveItem, category: e.target.value })}
                    className="rounded-lg border border-slate-200 px-2.5 py-1.5 bg-white"
                  >
                    {CATEGORIES.map((c) => (
                      <option key={c.value} value={c.value}>{c.label}</option>
                    ))}
                  </select>
                </label>
                <label className="flex flex-col gap-1 text-xs">
                  <span className="font-semibold text-slate-600">ملاحظات</span>
                  <textarea
                    rows={3}
                    value={editingDriveItem.notes || ''}
                    onChange={(e) => setEditingDriveItem({ ...editingDriveItem, notes: e.target.value })}
                    className="rounded-lg border border-slate-200 px-2.5 py-1.5 resize-none"
                  />
                </label>
                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setEditingDriveItem(null)}
                    className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold"
                  >
                    إلغاء
                  </button>
                  <button
                    type="button"
                    onClick={handleUpdateDriveItem}
                    className="px-4 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-bold"
                  >
                    حفظ التعديلات
                  </button>
                </div>
              </div>
            </div>
          )}
        </main>
      )}
    </div>
  );
};

export default TrainerApp;
