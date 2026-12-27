import React, { useEffect, useRef, useState } from 'react';
import { ExtractedPatternPlan, summarizeExtractedPieces } from '../studio/photoPattern';
import { TechnicalFlatSketch } from './TechnicalFlatSketch';
import { PhotoAnnotator } from './PhotoAnnotator';
import { ImageCheckBanner } from './ImageCheckBanner';
import { ClarifyingQuestionsPanel } from './ClarifyingQuestionsPanel';
import { recheckAfterAnswers } from '../utils/analysisQualityCheck';
import { saveTrainerHandoff } from '../utils/trainerHandoff';
import { TrainingLibraryModal } from './TrainingLibraryModal';
import {
  PhotoMarking,
  listTrainingExamples,
  saveTrainingExample,
  listLearnedCorrections,
  addLearnedCorrections,
  diffPlanCorrections,
  resizeImageDataUrl,
} from '../studio/trainingStore';
import {
  buildDetectedPartCandidates,
  saveSelectedCandidates,
  type DetectedPartCandidate,
} from '../utils/extractedPartsBuilder';

interface PhotoPatternModalProps {
  open: boolean;
  lang: 'ar' | 'de';
  measurements: Record<string, number>;
  activeSize: string;
  onClose: () => void;
  onApplyPlan: (plan: ExtractedPatternPlan) => void;
  onOpenAssembler?: () => void;
}

const COPY = {
  ar: {
    title: 'استخراج الباترون من صورة (AI)',
    subtitle: 'ارفع صورة لأي جاكيت أو معطف أو فستان أو قطعة ملابس لتحويلها إلى قطع باترون 1:1 بمعايرة مقاساتك.',
    dropTitle: 'اختر صورة أو اسحبها هنا',
    dropHint: 'JPG · PNG · WebP — يفضل صورة واضحة للأمام بالكامل',
    changePhoto: 'تغيير الصورة',
    noteLabel: 'ملاحظة اختيارية للخياطة',
    notePlaceholder: 'مثلاً: جاكيت جينز قصير، معطف بياقة عريضة، فستان واسع...',
    sizeNotice: (sz: string, b: number, w: number, h: number) =>
      `سيتم رسم الباترون بمقياس 1:1 حسب مقاساتك الحالية (${sz} · الصدر ${b} · الخصر ${w} · الورك ${h} سم).`,
    analyzeBtn: 'تحليل الصورة واستخراج الباترون',
    analyzing: 'جارٍ تحليل القصّات والياقة والأكمام والجيوب…',
    detailsTitle: 'التفاصيل المكتشفة في الصورة',
    piecesTitle: 'قطع الباترون الجاهزة للرسم (1:1)',
    notesTitle: 'ملاحظات التفصيل والخياطة',
    easeLabel: 'زيادة الراحة (الصدر / الخصر)',
    lengthLabel: 'الطول المقترح',
    applyBtn: 'تطبيق الباترون على اللوحة 2D',
    reanalyze: 'تحليل صورة أخرى',
    close: 'إغلاق',
    disclaimer: 'ملاحظة مهنية: الصورة تحدد التصميم والقصّات والقطع تلقائياً، بينما تُحسب الأبعاد بدقة 1:1 من مقاساتك الحالية — ويمكنك تعديل أي منحنى أو نقطة فوراً بأدوات CAD.',
  },
  de: {
    title: 'Foto → Schnittmuster (KI-Analyse)',
    subtitle: 'Lade ein Foto einer Jacke, eines Mantels oder eines beliebigen Kleidungsstücks hoch — die KI erkennt Schnittführung, Kragen, Ärmel & Details und erstellt echte 1:1-Schnittteile.',
    dropTitle: 'Foto hier ablegen oder auswählen',
    dropHint: 'JPG · PNG · WebP — ideal ist eine klare Frontalansicht',
    changePhoto: 'Anderes Foto wählen',
    noteLabel: 'Optionaler Hinweis zum Schnitt',
    notePlaceholder: 'z. B. taillierte Jeansjacke, hüftlanger Blazer, Oversized-Mantel...',
    sizeNotice: (sz: string, b: number, w: number, h: number) =>
      `Der 1:1-Schnitt wird auf deine aktuellen Maße kalibriert (${sz} · Brust ${b} · Taille ${w} · Hüfte ${h} cm).`,
    analyzeBtn: 'Foto analysieren & Schnitt erstellen',
    analyzing: 'Analysiere Schnittführung, Kragen, Ärmel & Nähte…',
    detailsTitle: 'Erkannte Schnitt-Details',
    piecesTitle: 'Generierte 1:1-Schnittteile',
    notesTitle: 'Schneiderei- & Nähhinweise',
    easeLabel: 'Zugabe (Brust / Taille)',
    lengthLabel: 'Länge',
    applyBtn: 'Auf 2D-Schnittbogen übertragen',
    reanalyze: 'Anderes Foto analysieren',
    close: 'Schließen',
    disclaimer: 'Hinweis: Das Foto liefert Design, Teilungsnähte und Bauteile; die exakten Zentimetermaße stammen aus deinen Körpermaßen — jedes Teil lässt sich anschließend frei mit den CAD-Werkzeugen verfeinern.',
  },
} as const;

async function compressImageToJpeg(file: File): Promise<{ dataUrl: string; base64: string; mimeType: string }> {
  const bitmapUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Image load failed'));
      el.src = bitmapUrl;
    });
    const maxDim = 1800;
    const scale = Math.min(1, maxDim / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
    const w = Math.max(1, Math.round(img.naturalWidth * scale));
    const h = Math.max(1, Math.round(img.naturalHeight * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas unavailable');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);
    ctx.filter = 'contrast(1.12) brightness(1.04) saturate(1.05)';
    ctx.drawImage(img, 0, 0, w, h);
    ctx.filter = 'none';
    const dataUrl = canvas.toDataURL('image/jpeg', 0.92);
    const base64 = dataUrl.split(',')[1] || '';
    return { dataUrl, base64, mimeType: 'image/jpeg' };
  } finally {
    URL.revokeObjectURL(bitmapUrl);
  }
}

export function PhotoPatternModal({
  open,
  lang,
  measurements,
  activeSize,
  onClose,
  onApplyPlan,
  onOpenAssembler,
}: PhotoPatternModalProps) {
  const t = COPY[lang];
  const fileRef = useRef<HTMLInputElement>(null);
  const backFileRef = useRef<HTMLInputElement>(null);
  const detailFileRef = useRef<HTMLInputElement>(null);
  const [previewUrl, setPreviewUrl] = useState<string>('');
  const [inputMode, setInputMode] = useState<'photo' | 'sketch'>('photo');
  const [imageB64, setImageB64] = useState<string>('');
  const [mimeType, setMimeType] = useState<string>('image/jpeg');
  const [backPreviewUrl, setBackPreviewUrl] = useState<string>('');
  const [backImageB64, setBackImageB64] = useState<string>('');
  const [backMimeType, setBackMimeType] = useState<string>('image/jpeg');
  const [detailPreviewUrl, setDetailPreviewUrl] = useState<string>('');
  const [detailImageB64, setDetailImageB64] = useState<string>('');
  const [detailMimeType, setDetailMimeType] = useState<string>('image/jpeg');
  const [notes, setNotes] = useState<string>('');
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string>('');
  const [plan, setPlan] = useState<ExtractedPatternPlan | null>(null);
  const [originalPlan, setOriginalPlan] = useState<ExtractedPatternPlan | null>(null);
  const [dragActive, setDragActive] = useState<boolean>(false);
  const [trainingOpen, setTrainingOpen] = useState<boolean>(false);
  const [annotateMode, setAnnotateMode] = useState<boolean>(false);
  const [userMarkings, setUserMarkings] = useState<PhotoMarking[]>([]);
  const [savedExampleMsg, setSavedExampleMsg] = useState<string>('');
  const [driveStatus, setDriveStatus] = useState<{ connected: boolean; count: number }>({
    connected: false,
    count: 0,
  });
  const [flatSketchUrl, setFlatSketchUrl] = useState<string>('');
  const [flatSketchBackEstimated, setFlatSketchBackEstimated] = useState<boolean>(false);
  const [flatSketchLoading, setFlatSketchLoading] = useState<boolean>(false);
  const [flatSketchError, setFlatSketchError] = useState<string>('');
  const [analyzedFromSketch, setAnalyzedFromSketch] = useState<boolean>(false);
  const [flowStage, setFlowStage] = useState<'idle' | 'step1' | 'step2'>('idle');
  const [partCandidates, setPartCandidates] = useState<DetectedPartCandidate[]>([]);
  const [syncToDrive, setSyncToDrive] = useState<boolean>(false);
  const [partsSaving, setPartsSaving] = useState<boolean>(false);
  const [partsSaveMsg, setPartsSaveMsg] = useState<string>('');
  const [partsSaveError, setPartsSaveError] = useState<string>('');
  const [partsSavedDone, setPartsSavedDone] = useState<boolean>(false);

  const clearStep3Parts = () => {
    setPartCandidates([]);
    setPartsSaveMsg('');
    setPartsSaveError('');
    setPartsSavedDone(false);
  };

  const clearFlatSketch = () => {
    setFlatSketchUrl('');
    setFlatSketchBackEstimated(false);
    setFlatSketchError('');
    setAnalyzedFromSketch(false);
  };

  useEffect(() => {
    if (!open) {
      clearFlatSketch();
      clearStep3Parts();
      setFlowStage('idle');
      return;
    }
    let cancelled = false;
    fetch('/api/training/status')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!cancelled && data) {
          setDriveStatus({
            connected: Boolean(data.connected),
            count: Number(data.count || 0),
          });
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [open]);

  if (!open) return null;

  const handleFile = async (file: File | null | undefined) => {
    if (!file) return;
    setError('');
    setPlan(null);
    setOriginalPlan(null);
    setUserMarkings([]);
    setAnnotateMode(false);
    setSavedExampleMsg('');
    clearFlatSketch();
    clearStep3Parts();
    try {
      const prepared = await compressImageToJpeg(file);
      setPreviewUrl(prepared.dataUrl);
      setImageB64(prepared.base64);
      setMimeType(prepared.mimeType);
    } catch {
      setError('تعذر قراءة ملف الصورة.');
    }
  };

  const handleBackFile = async (file: File | null | undefined) => {
    if (!file) return;
    setError('');
    setPlan(null);
    clearStep3Parts();
    try {
      const prepared = await compressImageToJpeg(file);
      setBackPreviewUrl(prepared.dataUrl);
      setBackImageB64(prepared.base64);
      setBackMimeType(prepared.mimeType);
    } catch {
      setError('تعذر قراءة ملف الصورة الخلفية.');
    }
  };

  const handleDetailFile = async (file: File | null | undefined) => {
    if (!file) return;
    setError('');
    setPlan(null);
    clearStep3Parts();
    try {
      const prepared = await compressImageToJpeg(file);
      setDetailPreviewUrl(prepared.dataUrl);
      setDetailImageB64(prepared.base64);
      setDetailMimeType(prepared.mimeType);
    } catch {
      setError('تعذر قراءة الصورة التفصيلية.');
    }
  };

  const handleGenerateFlatSketch = async (): Promise<string | null> => {
    if (!imageB64 || flatSketchLoading || loading) return null;
    setFlatSketchLoading(true);
    setFlatSketchError('');
    try {
      const resp = await fetch('/api/generate-flat-sketch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          imageBase64: imageB64,
          mimeType,
          ...(backImageB64 ? { backImageBase64: backImageB64, backMimeType } : {}),
        }),
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok || typeof data.sketchDataUrl !== 'string' || !data.sketchDataUrl.startsWith('data:image/')) {
        setFlatSketchError(data.error || 'تعذر إنشاء رسم الاسكتش حالياً.');
        return null;
      }
      setFlatSketchUrl(data.sketchDataUrl);
      setFlatSketchBackEstimated(Boolean(data.backEstimated));
      return data.sketchDataUrl;
    } catch {
      setFlatSketchError('تعذر الاتصال بالخادم لإنشاء رسم الاسكتش. يرجى المحاولة مرة أخرى.');
      return null;
    } finally {
      setFlatSketchLoading(false);
    }
  };

  const handleDownloadFlatSketch = () => {
    if (!flatSketchUrl) return;
    const extMatch = flatSketchUrl.match(/^data:image\/(png|jpeg|webp);base64,/);
    const ext = extMatch ? (extMatch[1] === 'jpeg' ? 'jpg' : extMatch[1]) : 'png';
    const link = document.createElement('a');
    link.href = flatSketchUrl;
    link.download = `alkurdi-flat-sketch.${ext}`;
    document.body.appendChild(link);
    link.click();
    link.remove();
  };

  const handleAnalyze = async (options?: { useFlatSketch?: boolean; sketchDataUrlOverride?: string | null }) => {
    if (!imageB64 || loading || flatSketchLoading) return;
    const activeSketchUrl =
      options?.sketchDataUrlOverride !== undefined
        ? options.sketchDataUrlOverride || ''
        : options?.useFlatSketch
          ? flatSketchUrl
          : '';
    const useSketch = Boolean(activeSketchUrl);

    setLoading(true);
    setFlowStage('step2');
    setError('');
    setSavedExampleMsg('');
    clearStep3Parts();
    try {
      const [allExamples, allCorrections] = await Promise.all([
        listTrainingExamples().catch(() => []),
        Promise.resolve(listLearnedCorrections()),
      ]);

      const trainingExamples = allExamples.slice(0, 3).map((ex) => {
        const commaIdx = ex.imageDataUrl.indexOf(',');
        const imageBase64 = commaIdx >= 0 ? ex.imageDataUrl.slice(commaIdx + 1) : '';
        return {
          title: ex.title,
          category: ex.category,
          imageBase64,
          mimeType: 'image/jpeg',
          markings: ex.markings,
          summary: ex.summary,
        };
      });

      const learnedCorrections = allCorrections.slice(0, 10).map((c) => c.rule);

      const formattedMarkings = userMarkings.slice(0, 15).map((m) => ({
        label: m.label,
        xPct: m.xPct,
        yPct: m.yPct,
        wPct: m.wPct,
        hPct: m.hPct,
      }));

      let sketchImageBase64 = '';
      let sketchMimeType = 'image/png';
      if (useSketch) {
        const match = activeSketchUrl.match(/^data:(image\/(?:png|jpeg|webp));base64,(.+)$/);
        if (match) {
          sketchMimeType = match[1];
          sketchImageBase64 = match[2];
        }
      }

      const resp = await fetch('/api/extract-pattern', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          imageBase64: imageB64,
          mimeType,
          inputMode,
          ...(sketchImageBase64 ? { sketchImageBase64, sketchMimeType } : {}),
          ...(backImageB64 ? { backImageBase64: backImageB64, backMimeType } : {}),
          ...(detailImageB64 ? { detailImageBase64: detailImageB64, detailMimeType } : {}),
          lang,
          measurements,
          notes: notes.trim(),
          ...(formattedMarkings.length ? { userMarkings: formattedMarkings } : {}),
          ...(trainingExamples.length ? { trainingExamples } : {}),
          ...(learnedCorrections.length ? { learnedCorrections } : {}),
        }),
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok || !data.plan) {
        setError(data.error || 'تعذر تحليل الصورة حالياً.');
        return;
      }
      const extracted = data.plan as ExtractedPatternPlan;
      setAnalyzedFromSketch(Boolean(sketchImageBase64));
      setPlan(extracted);
      setOriginalPlan(JSON.parse(JSON.stringify(extracted)));
      setPartCandidates(buildDetectedPartCandidates(extracted, measurements));
    } catch {
      setError('تعذر الاتصال بالخادم. يرجى المحاولة مرة أخرى.');
    } finally {
      setLoading(false);
      setFlowStage('idle');
    }
  };

  const handleStartFull3StepFlow = async () => {
    if (!imageB64 || loading || flatSketchLoading) return;
    let sketchToUse: string | null = flatSketchUrl || null;
    if (!sketchToUse) {
      setFlowStage('step1');
      sketchToUse = await handleGenerateFlatSketch();
    }
    // Even if Step 1 fails (e.g. missing image permission or quota), gracefully proceed with Step 2 using original photo
    await handleAnalyze({
      useFlatSketch: Boolean(sketchToUse),
      sketchDataUrlOverride: sketchToUse,
    });
  };

  const handleToggleCandidate = (key: string) => {
    setPartCandidates((prev) =>
      prev.map((item) => (item.key === key ? { ...item, selected: !item.selected } : item)),
    );
    setPartsSaveMsg('');
    setPartsSaveError('');
  };

  const handleSaveSelectedParts = async (): Promise<boolean> => {
    const selectedCount = partCandidates.filter((c) => c.selected).length;
    if (selectedCount === 0 || partsSaving) return false;
    setPartsSaving(true);
    setPartsSaveMsg('');
    setPartsSaveError('');
    try {
      const shouldSyncDrive = syncToDrive && driveStatus.connected;
      const result = await saveSelectedCandidates(partCandidates, {
        syncToDrive: shouldSyncDrive,
      });
      const summaryParts: string[] = [];
      if (result.savedLocalCount > 0) summaryParts.push(`تم حفظ ${result.savedLocalCount} أجزاء جديدة`);
      if (result.updatedLocalCount > 0) summaryParts.push(`تحديث ${result.updatedLocalCount} أجزاء بدون تكرار`);
      if (shouldSyncDrive && result.savedDriveCount > 0) {
        summaryParts.push(`ورفع ${result.savedDriveCount} إلى Google Drive`);
      }
      setPartsSaveMsg(`${summaryParts.join(' · ')} في أجزائي المحفوظة ✓`);
      setPartsSavedDone(true);

      if (syncToDrive && !driveStatus.connected) {
        setPartsSaveError('تم الحفظ محلياً بنجاح، لكن Google Drive غير متصل حالياً على الخادم.');
      } else if (result.driveErrors.length > 0) {
        setPartsSaveError(`تم الحفظ محلياً، وتعذر رفع بعض الأجزاء إلى Drive: ${result.driveErrors[0]}`);
      }
      return true;
    } catch (err) {
      setPartsSaveError(err instanceof Error ? err.message : 'تعذر حفظ الأجزاء المختارة.');
      return false;
    } finally {
      setPartsSaving(false);
    }
  };

  const handleOpenInAssembler = async () => {
    const hasSelected = partCandidates.some((c) => c.selected);
    if (hasSelected && !partsSavedDone) {
      await handleSaveSelectedParts();
    }
    onClose();
    onOpenAssembler?.();
  };

  const handleSaveAsExample = async () => {
    if (!plan || !previewUrl) return;
    try {
      const summaryParts = [
        `الفئة: ${plan.category}`,
        `الرقبة: ${plan.neckline}`,
        `الياقة: ${plan.collarType}`,
        `الأكمام: ${plan.sleeveType}`,
        `الإغلاق: ${plan.closure}`,
        (plan as any).isCorsetGown ? `كورسيه ${(plan as any).corsetPanels || 8} قطع` : '',
        notes.trim() ? `ملاحظات: ${notes.trim()}` : '',
      ].filter(Boolean);

      const id = `ex_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      const itemMeta = {
        id,
        createdAt: Date.now(),
        title: plan.garmentTitle || 'مثال تدريبي',
        category: plan.category || 'dress',
        markings: userMarkings,
        summary: summaryParts.join(' | '),
        notes: notes.trim() || undefined,
      };

      if (driveStatus.connected) {
        try {
          const driveThumb = await resizeImageDataUrl(previewUrl, 768);
          const commaIdx = driveThumb.indexOf(',');
          const imageBase64 = commaIdx >= 0 ? driveThumb.slice(commaIdx + 1) : '';
          const resp = await fetch('/api/training/save', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              item: itemMeta,
              imageBase64,
              mimeType: 'image/jpeg',
            }),
          });
          if (resp.ok) {
            setDriveStatus((prev) => ({ ...prev, count: prev.count + 1 }));
            setSavedExampleMsg('تم الحفظ في مكتبة Google Drive بنجاح ✓');
            return;
          }
        } catch {
          // Fall through to local IndexedDB fallback
        }
      }

      const thumb = await resizeImageDataUrl(previewUrl, 600);
      await saveTrainingExample({
        ...itemMeta,
        imageDataUrl: thumb,
      });
      setSavedExampleMsg('تم الحفظ في مكتبة التدريب المحلية بنجاح ✓');
    } catch {
      setSavedExampleMsg('تعذر حفظ المثال التدريبي.');
    }
  };

  const handleReset = () => {
    setPlan(null);
    setOriginalPlan(null);
    setError('');
    setPreviewUrl('');
    setImageB64('');
    setBackPreviewUrl('');
    setBackImageB64('');
    setDetailPreviewUrl('');
    setDetailImageB64('');
    setNotes('');
    setUserMarkings([]);
    setAnnotateMode(false);
    setSavedExampleMsg('');
    clearFlatSketch();
    clearStep3Parts();
    setFlowStage('idle');
    if (fileRef.current) fileRef.current.value = '';
    if (backFileRef.current) backFileRef.current.value = '';
    if (detailFileRef.current) detailFileRef.current.value = '';
  };

  const pieceSummary = plan ? summarizeExtractedPieces(plan, lang) : [];

  return (
    <div
      dir={lang === 'ar' ? 'rtl' : 'ltr'}
      onClick={(e) => {
        if (e.target === e.currentTarget && !loading) onClose();
      }}
      className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-0 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-label={t.title}
    >
      <div className="bg-[var(--card)] border-0 sm:border border-[var(--border)] rounded-none sm:rounded-2xl shadow-2xl w-full max-w-3xl h-[100dvh] sm:h-auto sm:max-h-[90dvh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-4 sm:px-5 py-3 pt-[max(0.75rem,env(safe-area-inset-top))] border-b border-[var(--border)] flex flex-col gap-2 shrink-0">
          <div className="flex items-start justify-between gap-2">
            <div className="space-y-0.5 min-w-0 flex-1">
              <h2 className="text-sm sm:text-base font-semibold text-[var(--foreground)] flex items-center gap-2">
                <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="text-[var(--primary)] shrink-0">
                  <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" />
                  <circle cx="12" cy="13" r="4" />
                </svg>
                <span className="truncate">{t.title}</span>
              </h2>
              <p className="text-[11px] sm:text-xs text-[var(--muted-foreground)] leading-snug">{t.subtitle}</p>
            </div>
            <button
              type="button"
              onClick={onClose}
              disabled={loading}
              aria-label={t.close}
              className="w-8 h-8 rounded-lg flex items-center justify-center text-[var(--muted-foreground)] hover:text-[var(--foreground)] hover:bg-[var(--secondary)] cursor-pointer shrink-0 disabled:opacity-40"
            >
              ✕
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {driveStatus.connected && (
              <span className="px-2 py-1 rounded-full border border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 text-[10px] font-semibold">
                Drive: {driveStatus.count} مثال نشط
              </span>
            )}
            <button
              type="button"
              onClick={async () => {
                if (!previewUrl) {
                  window.open('/trainer', '_blank', 'noopener,noreferrer');
                  return;
                }
                const win = window.open('about:blank', '_blank');
                try {
                  const id = await saveTrainerHandoff({
                    imageDataUrl: previewUrl,
                    fileName: plan?.garmentTitle ? `${plan.garmentTitle}.jpg` : 'studio-garment.jpg',
                    ...(backPreviewUrl ? { backImageDataUrl: backPreviewUrl } : {}),
                    ...(detailPreviewUrl ? { detailImageDataUrl: detailPreviewUrl } : {}),
                    inputMode,
                    plan: plan as any,
                    markings: userMarkings,
                    notes: notes.trim(),
                  });
                  const targetUrl = `/trainer?handoff=${encodeURIComponent(id)}`;
                  if (win) {
                    win.location.href = targetUrl;
                  } else {
                    window.location.href = targetUrl;
                  }
                } catch (err: unknown) {
                  if (win) win.close();
                  setError(err instanceof Error ? err.message : 'تعذر نقل الصورة إلى ورشة التدريب.');
                }
              }}
              className="px-2.5 py-1.5 rounded-lg border border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-600 hover:text-white text-[11px] font-semibold transition-colors cursor-pointer"
            >
              ورشة التدريب (/trainer)
            </button>
            <button
              type="button"
              onClick={() => setTrainingOpen(true)}
              disabled={loading || flatSketchLoading}
              className="px-2.5 py-1.5 rounded-lg border border-[var(--primary)]/35 bg-[var(--primary)]/10 text-[var(--primary)] hover:bg-[var(--primary)] hover:text-[var(--primary-foreground)] text-[11px] font-semibold transition-colors cursor-pointer disabled:opacity-40"
            >
              تدريب الذكاء الاصطناعي
            </button>
          </div>
        </div>

        {/* Guided 3-Step Bar */}
        <div className="px-4 sm:px-5 py-2 border-b border-[var(--border)] bg-[var(--surface-subtle)]/40 shrink-0">
          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
            {[
              {
                num: 1,
                label: '1. رسم تقني',
                active: flowStage === 'step1' || (!plan && Boolean(previewUrl) && !flatSketchUrl),
                done: Boolean(flatSketchUrl),
              },
              {
                num: 2,
                label: '2. تحليل النموذج',
                active: flowStage === 'step2' || (Boolean(flatSketchUrl) && !plan),
                done: Boolean(plan),
              },
              {
                num: 3,
                label: '3. تقسيم وحفظ الأجزاء',
                active: Boolean(plan) && !partsSavedDone,
                done: Boolean(plan) && partsSavedDone,
              },
            ].map((step, idx) => (
              <React.Fragment key={step.num}>
                <span
                  className={`px-2 py-0.5 rounded-md font-medium whitespace-nowrap ${
                    step.done
                      ? 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 border border-emerald-500/25'
                      : step.active
                        ? 'bg-[var(--primary)] text-[var(--primary-foreground)]'
                        : 'text-[var(--muted-foreground)] bg-[var(--background)] border border-[var(--border)]'
                  }`}
                >
                  {step.done ? '✓ ' : ''}
                  {step.label}
                </span>
                {idx < 2 && <span className="text-[var(--muted-foreground)]/60 select-none">←</span>}
              </React.Fragment>
            ))}
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto custom-scroll p-4 sm:p-5 space-y-4">
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => handleFile(e.target.files?.[0])}
          />

          {/* Side-by-side Original Photo vs Clean AI Flat Technical Sketch */}
          {previewUrl && flatSketchUrl && (
            <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)]/50 p-3 sm:p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs font-semibold text-[var(--foreground)]">
                  مقارنة بصرية: الصورة الأصلية والاسكتش التقني (أمام وخلف)
                </div>
                <button
                  type="button"
                  disabled={loading || flatSketchLoading}
                  onClick={clearFlatSketch}
                  className="px-2.5 py-1 rounded-lg border border-[var(--border)] bg-[var(--background)] hover:bg-[var(--secondary)] text-[11px] font-medium text-[var(--muted-foreground)] hover:text-[var(--foreground)] transition-colors cursor-pointer disabled:opacity-50"
                >
                  حذف الرسم
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div className="space-y-1.5 min-w-0">
                  <div className="text-[11px] font-medium text-[var(--muted-foreground)]">الصورة الأصلية</div>
                  <div className="rounded-xl overflow-hidden border border-[var(--border)] bg-[var(--background)] p-1.5">
                    <img
                      src={previewUrl}
                      alt="الصورة الأصلية"
                      className="w-full h-[220px] sm:h-[250px] object-contain mx-auto block"
                    />
                  </div>
                </div>

                <div className="space-y-1.5 min-w-0">
                  <div className="text-[11px] font-medium text-[var(--muted-foreground)]">
                    الاسكتش التقني النظيف (أمام وخلف)
                  </div>
                  <div className="rounded-xl overflow-hidden border border-[var(--border)] bg-white p-1.5">
                    <img
                      src={flatSketchUrl}
                      alt="رسم اسكتش تقني نظيف أمام وخلف"
                      className="w-full h-[220px] sm:h-[250px] object-contain mx-auto block"
                    />
                  </div>
                </div>
              </div>

              <div className="space-y-1.5">
                <p className="text-[11px] text-[var(--muted-foreground)] leading-relaxed">
                  رسم معاينة بالذكاء الاصطناعي — للمقارنة البصرية فقط (القياسات تُحسب تلقائيًا في الباترون)
                </p>
                {flatSketchBackEstimated && (
                  <p className="text-[11px] text-amber-800 dark:text-amber-300 bg-amber-500/10 border border-amber-500/30 rounded-lg px-2.5 py-1.5">
                    ⚠️ الظهر تقدير تقريبي — أضف صورة الظهر لدقة أكبر
                  </p>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-0.5">
                <button
                  type="button"
                  disabled={loading || flatSketchLoading}
                  onClick={handleGenerateFlatSketch}
                  className="px-3 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--background)] hover:bg-[var(--secondary)] text-xs font-medium text-[var(--foreground)] transition-colors cursor-pointer disabled:opacity-50"
                >
                  {flatSketchLoading ? 'جاري رسم الاسكتش...' : 'إعادة الرسم'}
                </button>
                <button
                  type="button"
                  disabled={loading || flatSketchLoading}
                  onClick={handleDownloadFlatSketch}
                  className="px-3 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--background)] hover:bg-[var(--secondary)] text-xs font-medium text-[var(--foreground)] transition-colors cursor-pointer disabled:opacity-50"
                >
                  تحميل الرسم
                </button>
                <button
                  type="button"
                  disabled={loading || flatSketchLoading}
                  onClick={() => handleAnalyze({ useFlatSketch: true })}
                  className="px-3 py-1.5 rounded-lg border border-[var(--primary)]/35 bg-[var(--primary)]/10 text-[var(--primary)] hover:bg-[var(--primary)] hover:text-[var(--primary-foreground)] text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50"
                >
                  تحليل من هذا الرسم
                </button>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-start">
            {/* Upload / Preview column */}
            <div className="md:col-span-5 space-y-3">
              {!previewUrl ? (
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragActive(true);
                  }}
                  onDragLeave={() => setDragActive(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setDragActive(false);
                    handleFile(e.dataTransfer.files?.[0]);
                  }}
                  className={`w-full min-h-[240px] rounded-xl border-2 border-dashed p-6 flex flex-col items-center justify-center text-center gap-2.5 transition-colors cursor-pointer ${
                    dragActive
                      ? 'border-[var(--primary)] bg-[var(--primary)]/5'
                      : 'border-[var(--border)] bg-[var(--background)] hover:border-[var(--primary)]/60'
                  }`}
                >
                  <div className="w-11 h-11 rounded-xl bg-[var(--secondary)] text-[var(--foreground)] flex items-center justify-center">
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                      <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                      <polyline points="17 8 12 3 7 8" />
                      <line x1="12" y1="3" x2="12" y2="15" />
                    </svg>
                  </div>
                  <div className="text-sm font-medium text-[var(--foreground)]">{t.dropTitle}</div>
                  <div className="text-[11px] text-[var(--muted-foreground)]">{t.dropHint}</div>
                </button>
              ) : (
                <div className="space-y-2">
                  <ImageCheckBanner
                    imageDataUrl={previewUrl}
                    onCropped={({ dataUrl, base64 }) => {
                      setPreviewUrl(dataUrl);
                      setImageB64(base64);
                      setMimeType('image/jpeg');
                      setUserMarkings([]);
                      setPlan(null);
                      clearFlatSketch();
                      clearStep3Parts();
                    }}
                  />
                  <div className="space-y-1">
                    <div className="inline-flex rounded-lg border border-[var(--border)] bg-[var(--background)] p-0.5 text-[11px]">
                      <button
                        type="button"
                        onClick={() => setInputMode('photo')}
                        className={`px-2.5 py-1 rounded-md font-medium transition-colors cursor-pointer ${
                          inputMode === 'photo'
                            ? 'bg-[var(--primary)] text-[var(--primary-foreground)]'
                            : 'text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
                        }`}
                      >
                        📷 صورة حقيقية
                      </button>
                      <button
                        type="button"
                        onClick={() => setInputMode('sketch')}
                        className={`px-2.5 py-1 rounded-md font-medium transition-colors cursor-pointer ${
                          inputMode === 'sketch'
                            ? 'bg-[var(--primary)] text-[var(--primary-foreground)]'
                            : 'text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
                        }`}
                      >
                        ✏️ رسم / اسكتش
                      </button>
                    </div>
                    {inputMode === 'sketch' && (
                      <p className="text-[11px] text-amber-700 dark:text-amber-300 bg-amber-500/10 border border-amber-500/30 rounded-lg px-2.5 py-1">
                        في وضع الرسم اليدوي تقرأ الأداة الخطوط والتفاصيل فقط — يُرجى تحديد نوع القماش والمطاطية يدوياً.
                      </p>
                    )}
                    {plan && (
                      <div className="space-y-1">
                        <div className="text-[11px] text-sky-700 dark:text-sky-300 bg-sky-500/10 border border-sky-500/30 rounded-lg px-2.5 py-1">
                          ✅ تم التحليل من:{' '}
                          {analyzedFromSketch
                            ? ['الصورة الأصلية + الرسم التقني', backImageB64 ? 'الظهر' : '', detailImageB64 ? 'تفصيل القماش' : ''].filter(Boolean).join(' + ')
                            : ['الأمام', backImageB64 ? 'الظهر' : '', detailImageB64 ? 'تفصيل القماش' : ''].filter(Boolean).join(' + ')}
                        </div>
                        {(plan as any).secondPassRan && (
                          <div className="text-[11px] text-indigo-700 dark:text-indigo-300 bg-indigo-500/10 border border-indigo-500/30 rounded-lg px-2.5 py-1">
                            🔍 تمت مراجعة ثانية تلقائية للتفاصيل غير الواضحة
                            {(plan as any).secondPassSummaryAr ? ` — ${(plan as any).secondPassSummaryAr}` : ''}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                  {annotateMode ? (
                    <PhotoAnnotator
                      imageUrl={previewUrl}
                      markings={userMarkings}
                      onChange={setUserMarkings}
                      compact
                    />
                  ) : (
                    <div className="relative rounded-xl overflow-hidden border border-[var(--border)] bg-[var(--background)]">
                      <img
                        src={previewUrl}
                        alt="Uploaded garment"
                        className="w-full max-h-[200px] sm:max-h-[280px] object-contain mx-auto block"
                      />
                      {userMarkings.length > 0 && (
                        <span className="absolute top-2 start-2 px-2 py-0.5 rounded-full bg-[var(--primary)] text-[var(--primary-foreground)] text-[10px] font-semibold">
                          {userMarkings.length} علامات
                        </span>
                      )}
                    </div>
                  )}
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={loading || flatSketchLoading}
                      onClick={() => setAnnotateMode((v) => !v)}
                      className={`flex-1 py-1.5 px-2 rounded-lg border text-xs font-medium transition-colors cursor-pointer disabled:opacity-50 ${
                        annotateMode
                          ? 'border-[var(--primary)] bg-[var(--primary)] text-[var(--primary-foreground)]'
                          : 'border-[var(--border)] bg-[var(--background)] hover:bg-[var(--secondary)] text-[var(--foreground)]'
                      }`}
                    >
                      {annotateMode ? 'إنهاء التحديد' : 'تحديد نقاط على الصورة'}
                    </button>
                    <button
                      type="button"
                      disabled={loading || flatSketchLoading}
                      onClick={() => fileRef.current?.click()}
                      className="py-1.5 px-2.5 rounded-lg border border-[var(--border)] bg-[var(--background)] hover:bg-[var(--secondary)] text-xs font-medium text-[var(--foreground)] transition-colors cursor-pointer disabled:opacity-50"
                    >
                      {t.changePhoto}
                    </button>
                  </div>
                  <button
                    type="button"
                    disabled={loading || flatSketchLoading}
                    onClick={handleGenerateFlatSketch}
                    className="w-full py-2 px-3 rounded-lg border border-[var(--border)] bg-[var(--background)] hover:bg-[var(--secondary)] text-xs font-medium text-[var(--foreground)] transition-colors flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                  >
                    {flatSketchLoading ? (
                      <>
                        <span className="w-3.5 h-3.5 rounded-full border-2 border-[var(--primary)] border-t-transparent animate-spin shrink-0" />
                        <span>جاري رسم الاسكتش...</span>
                      </>
                    ) : (
                      <span>رسم اسكتش تقني نظيف (أمام وخلف)</span>
                    )}
                  </button>
                  {flatSketchError && (
                    <div className="p-2.5 rounded-lg border border-red-500/30 bg-red-500/8 text-[11px] text-red-600 dark:text-red-400 leading-relaxed">
                      {flatSketchError}
                    </div>
                  )}
                  {plan && userMarkings.length > 0 && (
                    <button
                      type="button"
                      disabled={loading || flatSketchLoading}
                      onClick={() => handleAnalyze()}
                      className="w-full py-1.5 rounded-lg bg-[var(--primary)]/12 border border-[var(--primary)]/35 text-[var(--primary)] hover:bg-[var(--primary)] hover:text-[var(--primary-foreground)] text-[11px] font-semibold transition-colors cursor-pointer disabled:opacity-50"
                    >
                      إعادة التحليل مع التحديدات ({userMarkings.length})
                    </button>
                  )}
                </div>
              )}

              {/* Optional Back-View Photo Upload */}
              <input
                ref={backFileRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => handleBackFile(e.target.files?.[0])}
              />
              {!backPreviewUrl ? (
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => backFileRef.current?.click()}
                  className="w-full py-2.5 px-3 rounded-xl border border-dashed border-[var(--border)] bg-[var(--background)] hover:border-[var(--primary)]/60 text-xs text-[var(--muted-foreground)] hover:text-[var(--foreground)] flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-50"
                >
                  <span>+ إضافة صورة خلفية (اختياري — للسحاب، الظهر، الفتحات)</span>
                </button>
              ) : (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[11px] text-[var(--muted-foreground)]">
                    <span className="font-medium">الصورة الخلفية</span>
                    <button
                      type="button"
                      disabled={loading}
                      onClick={() => {
                        setBackPreviewUrl('');
                        setBackImageB64('');
                        setPlan(null);
                        if (backFileRef.current) backFileRef.current.value = '';
                      }}
                      className="text-red-500 hover:underline cursor-pointer"
                    >
                      إزالة
                    </button>
                  </div>
                  <div className="relative rounded-xl overflow-hidden border border-[var(--border)] bg-[var(--background)]">
                    <img
                      src={backPreviewUrl}
                      alt="Uploaded garment back view"
                      className="w-full max-h-[160px] object-contain mx-auto block"
                    />
                  </div>
                </div>
              )}

              {/* Optional Side / Detail Close-up Upload */}
              <input
                ref={detailFileRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => handleDetailFile(e.target.files?.[0])}
              />
              {!detailPreviewUrl ? (
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => detailFileRef.current?.click()}
                  className="w-full py-2 px-3 rounded-xl border border-dashed border-[var(--border)] bg-[var(--background)] hover:border-[var(--primary)]/60 text-xs text-[var(--muted-foreground)] hover:text-[var(--foreground)] flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-50"
                >
                  <span>+ صورة جانبية أو تفصيلية (اختياري — للياقة، القبعة، الكم)</span>
                </button>
              ) : (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[11px] text-[var(--muted-foreground)]">
                    <span className="font-medium">صورة تفصيلية / جانبية</span>
                    <button
                      type="button"
                      disabled={loading}
                      onClick={() => {
                        setDetailPreviewUrl('');
                        setDetailImageB64('');
                        setPlan(null);
                        if (detailFileRef.current) detailFileRef.current.value = '';
                      }}
                      className="text-red-500 hover:underline cursor-pointer"
                    >
                      إزالة
                    </button>
                  </div>
                  <div className="relative rounded-xl overflow-hidden border border-[var(--border)] bg-[var(--background)]">
                    <img
                      src={detailPreviewUrl}
                      alt="Uploaded garment detail view"
                      className="w-full max-h-[140px] object-contain mx-auto block"
                    />
                  </div>
                </div>
              )}

              <div className="space-y-1">
                <label className="block text-[11px] font-medium text-[var(--muted-foreground)]">{t.noteLabel}</label>
                <input
                  type="text"
                  value={notes}
                  maxLength={240}
                  disabled={loading}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder={t.notePlaceholder}
                  className="w-full px-3 py-2 rounded-lg border border-[var(--border)] bg-[var(--background)] text-xs text-[var(--foreground)] focus:outline-none focus:border-[var(--primary)]"
                />
              </div>

              <p className="text-[11px] text-[var(--muted-foreground)] leading-relaxed">
                {t.sizeNotice(
                  activeSize || 'M',
                  Math.round(measurements.bust || 94),
                  Math.round(measurements.waist || 76),
                  Math.round(measurements.hip || 100),
                )}
              </p>
            </div>

            {/* Analysis / Results column */}
            <div className="md:col-span-7 space-y-3">
              {error && (
                <div className="p-3 rounded-xl border border-red-500/30 bg-red-500/8 text-xs text-red-600 dark:text-red-400">
                  {error}
                </div>
              )}

              {(loading || flowStage !== 'idle') && (
                <div className="min-h-[240px] rounded-xl border border-[var(--border)] bg-[var(--background)] p-6 flex flex-col items-center justify-center text-center gap-3">
                  <div className="w-8 h-8 rounded-full border-2 border-[var(--primary)] border-t-transparent animate-spin" />
                  <div className="text-xs font-semibold text-[var(--foreground)]">
                    {flowStage === 'step1'
                      ? 'جاري الخطوة 1 من 3: رسم الاسكتش التقني...'
                      : flowStage === 'step2'
                        ? flatSketchUrl
                          ? 'جاري الخطوة 2 من 3: تحليل الرسم والصورة معاً...'
                          : 'جاري الخطوة 2 من 3: تحليل الصورة الأصلية...'
                        : t.analyzing}
                  </div>
                  <div className="text-[11px] text-[var(--muted-foreground)]">
                    {flowStage === 'step1'
                      ? 'تُجهّز الآن رسمة مسطّحة نظيفة (أمام وخلف) على خلفية بيضاء.'
                      : 'تُقرأ القصّات والأكمام والياقة والقماش بدقة حسب مقاساتك الحالية.'}
                  </div>
                </div>
              )}

              {!loading && flowStage === 'idle' && !plan && (
                <div className="min-h-[240px] rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)]/60 p-5 flex flex-col justify-between gap-4">
                  <div className="space-y-2.5 text-xs text-[var(--muted-foreground)] leading-relaxed">
                    <p className="text-sm font-medium text-[var(--foreground)]">
                      {lang === 'ar'
                        ? 'كيف يعمل استخراج الباترون؟'
                        : 'So funktioniert die Foto-Extraktion'}
                    </p>
                    <ol className="space-y-1.5 list-decimal list-inside">
                      <li>
                        {lang === 'ar'
                          ? 'رسم تقني نظيف (أمام وخلف) للموديل على خلفية بيضاء للمقارنة الواضحة.'
                          : 'Saubere technische Flachskizze (Vorne & Hinten) auf weißem Hintergrund.'}
                      </li>
                      <li>
                        {lang === 'ar'
                          ? 'تحليل الرسم مع الصورة الأصلية لاستخراج القصّات والياقة والأكمام ونوع القماش.'
                          : 'Kombinierte Analyse aus Zeichnung + Originalfoto für Schnittführung, Kragen, Ärmel & Stoff.'}
                      </li>
                      <li>
                        {lang === 'ar'
                          ? 'تقسيم الموديل إلى أجزاء رئيسية وإضافية وحفظها مباشرة لمُجمّع الباترون.'
                          : 'Aufteilung in Haupt- & Zusatzteile mit Speicherung für den Schnittmuster-Baukasten.'}
                      </li>
                    </ol>
                  </div>

                  {imageB64 && !backImageB64 && (
                    <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-700 dark:text-amber-300 leading-relaxed">
                      💡 نصيحة: للفساتين والجاكيتات المعقدة، إضافة صورة للظهر (اختياري) ترفع دقة استخراج تفاصيل الخلف والذيل.
                    </div>
                  )}
                  <div className="space-y-2">
                    <button
                      type="button"
                      disabled={!imageB64 || loading || flatSketchLoading}
                      onClick={handleStartFull3StepFlow}
                      className="w-full py-2.5 px-4 rounded-xl bg-[var(--primary)] text-[var(--primary-foreground)] text-xs font-semibold hover:opacity-92 transition-opacity disabled:opacity-40 cursor-pointer"
                    >
                      بدء التحليل الكامل (3 خطوات)
                    </button>
                    <button
                      type="button"
                      disabled={!imageB64 || loading || flatSketchLoading}
                      onClick={() => handleAnalyze({ useFlatSketch: false })}
                      className="w-full py-2 px-4 rounded-xl border border-[var(--border)] bg-[var(--background)] hover:bg-[var(--secondary)] text-xs font-medium text-[var(--foreground)] transition-colors disabled:opacity-40 cursor-pointer"
                    >
                      تحليل سريع بدون رسم
                    </button>
                  </div>
                </div>
              )}

              {!loading && flowStage === 'idle' && plan && (
                <>
                  {/* Step 3: Structured Parts Breakdown, Review & Save */}
                  {partCandidates.length > 0 && (
                    <div className="rounded-xl border border-[var(--border)] bg-[var(--card)] p-3.5 sm:p-4 space-y-3 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[var(--border)]">
                        <div>
                          <div className="text-xs sm:text-sm font-semibold text-[var(--foreground)]">
                            3. تقسيم وحفظ الأجزاء ({partCandidates.filter((c) => c.selected).length} / {partCandidates.length} مختار)
                          </div>
                          <p className="text-[11px] text-[var(--muted-foreground)] mt-0.5">
                            اختر الأجزاء التي تريد حفظها في مكتبتك المحلية لاستخدامها في مُجمّع الباترون.
                          </p>
                        </div>
                      </div>

                      <div className="space-y-1.5 max-h-[260px] overflow-y-auto custom-scroll pe-1">
                        {partCandidates.map((cand) => (
                          <label
                            key={cand.key}
                            className={`flex items-start gap-2.5 p-2 rounded-lg border transition-colors cursor-pointer ${
                              cand.selected
                                ? 'border-[var(--primary)]/35 bg-[var(--primary)]/5'
                                : 'border-[var(--border)] bg-[var(--background)] hover:bg-[var(--secondary)]/40'
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={cand.selected}
                              onChange={() => handleToggleCandidate(cand.key)}
                              className="mt-0.5 accent-[var(--primary)] shrink-0 cursor-pointer"
                            />
                            <div className="min-w-0 flex-1 space-y-1">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="font-semibold text-[var(--foreground)]">{cand.nameAr}</span>
                                <span className="px-1.5 py-0.5 rounded bg-[var(--secondary)] text-[var(--foreground)]/80 text-[10px] font-medium">
                                  {cand.slotLabelAr}
                                </span>
                                <span
                                  className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                                    cand.status === 'ready'
                                      ? 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 border border-emerald-500/25'
                                      : 'bg-amber-500/12 text-amber-800 dark:text-amber-300 border border-amber-500/25'
                                  }`}
                                >
                                  {cand.status === 'ready' ? 'جاهز / مولّد' : 'جزء إضافي / يحتاج مراجعة'}
                                </span>
                              </div>
                              <div className="text-[11px] text-[var(--muted-foreground)] leading-snug">
                                {cand.statusReasonAr}
                              </div>
                            </div>
                          </label>
                        ))}
                      </div>

                      <label className="flex items-center gap-2 text-[11px] text-[var(--muted-foreground)] cursor-pointer select-none pt-1">
                        <input
                          type="checkbox"
                          checked={syncToDrive}
                          onChange={(e) => setSyncToDrive(e.target.checked)}
                          className="accent-[var(--primary)] cursor-pointer"
                        />
                        <span>
                          رفع النسخ إلى Google Drive أيضاً
                          {!driveStatus.connected ? ' (Drive غير متصل حالياً)' : ''}
                        </span>
                      </label>

                      {partsSaveMsg && (
                        <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1.5 text-[11px] text-emerald-700 dark:text-emerald-300">
                          {partsSaveMsg}
                        </div>
                      )}
                      {partsSaveError && (
                        <div className="rounded-lg border border-amber-500/35 bg-amber-500/10 px-2.5 py-1.5 text-[11px] text-amber-800 dark:text-amber-300">
                          {partsSaveError}
                        </div>
                      )}

                      <div className="flex flex-wrap items-center gap-2 pt-0.5">
                        <button
                          type="button"
                          disabled={partsSaving || partCandidates.every((c) => !c.selected)}
                          onClick={() => void handleSaveSelectedParts()}
                          className="px-3.5 py-2 rounded-lg bg-[var(--primary)] text-[var(--primary-foreground)] text-xs font-semibold hover:opacity-92 transition-opacity disabled:opacity-40 cursor-pointer"
                        >
                          {partsSaving ? 'جاري حفظ الأجزاء...' : 'حفظ الأجزاء المختارة'}
                        </button>
                        {onOpenAssembler && (
                          <button
                            type="button"
                            disabled={partsSaving}
                            onClick={() => void handleOpenInAssembler()}
                            className="px-3.5 py-2 rounded-lg border border-[var(--border)] bg-[var(--background)] hover:bg-[var(--secondary)] text-xs font-medium text-[var(--foreground)] transition-colors disabled:opacity-40 cursor-pointer"
                          >
                            فتح في مُجمّع الباترون
                          </button>
                        )}
                      </div>
                    </div>
                  )}

                  <div className="rounded-xl border border-[var(--border)] bg-[var(--background)] p-4 space-y-3.5 text-xs">
                  <div className="flex items-start justify-between gap-2 pb-2.5 border-b border-[var(--border)]">
                    <div>
                      <div className="text-sm font-semibold text-[var(--foreground)]">{plan.garmentTitle}</div>
                      <div className="text-[11px] text-[var(--muted-foreground)] mt-0.5 flex flex-wrap gap-x-3 gap-y-0.5">
                        <span>
                          {t.lengthLabel}: <strong className="font-mono text-[var(--foreground)]">{Math.round(plan.lengthCm)} cm</strong>
                        </span>
                        <span>
                          {t.easeLabel}:{' '}
                          <strong className="font-mono text-[var(--foreground)]" dir="ltr">
                            +{Math.round(plan.easeBustCm)} / +{Math.round(plan.easeWaistCm)} cm
                          </strong>
                        </span>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={handleSaveAsExample}
                      className="px-2.5 py-1 rounded-lg border border-[var(--border)] bg-[var(--card)] hover:bg-[var(--secondary)] text-[11px] font-medium text-[var(--foreground)] shrink-0 cursor-pointer"
                    >
                      {driveStatus.connected ? 'حفظ كمثال تدريبي في Drive' : 'حفظ كمثال تدريبي'}
                    </button>
                  </div>
                  {savedExampleMsg && (
                    <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1.5 text-[11px] text-emerald-700 dark:text-emerald-300">
                      {savedExampleMsg}
                    </div>
                  )}

                  {Array.isArray((plan as any).warnings) && (plan as any).warnings.length > 0 && (
                    <div className="rounded-lg border border-amber-500/35 bg-amber-500/10 p-2.5 space-y-1 text-[11px] text-amber-800 dark:text-amber-200">
                      <div className="font-semibold">تنبيهات الفحص التلقائي:</div>
                      {(plan as any).warnings.map((w: string, i: number) => (
                        <div key={i}>• {w}</div>
                      ))}
                    </div>
                  )}

                  {((plan as any).multiPartSummary ||
                    (Array.isArray((plan as any).detectedComponents) && (plan as any).detectedComponents.length > 0) ||
                    (Array.isArray((plan as any).detectedViews) && (plan as any).detectedViews.length > 1)) && (
                    <div className="rounded-lg border border-sky-500/30 bg-sky-500/10 p-2.5 space-y-1.5 text-[11px] text-sky-900 dark:text-sky-200">
                      <div className="flex flex-wrap items-center gap-2 font-semibold">
                        <span>تفكيك التصميم متعدد الأجزاء / المناظر:</span>
                        {Array.isArray((plan as any).detectedViews) && (plan as any).detectedViews.length > 1 && (
                          <span className="px-1.5 py-0.5 rounded bg-sky-500/20 text-[10px]">
                            {(plan as any).detectedViews.length} مناظر
                          </span>
                        )}
                      </div>
                      {(plan as any).multiPartSummary && (
                        <div>{(plan as any).multiPartSummary}</div>
                      )}
                      {Array.isArray((plan as any).detectedComponents) && (plan as any).detectedComponents.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 pt-0.5">
                          {(plan as any).detectedComponents.map((comp: any, idx: number) => (
                            <span
                              key={idx}
                              className="px-2 py-0.5 rounded-md border border-sky-500/30 bg-[var(--card)] text-[10px] text-[var(--foreground)]"
                            >
                              {comp.nameAr}
                              {comp.isRemovable ? ' (قابل للفصل)' : ''}
                              {comp.needsSeparatePattern ? ' · يُنصح بباترون منفصل' : ''}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {((plan as any).confidence ||
                    (Array.isArray((plan as any).qualityWarningsAr) && (plan as any).qualityWarningsAr.length > 0) ||
                    (Array.isArray((plan as any).clarifyingQuestionsAr) && (plan as any).clarifyingQuestionsAr.length > 0) ||
                    (Array.isArray((plan as any).suggestedSlots) && (plan as any).suggestedSlots.length > 0)) && (
                    <div className="space-y-1.5 text-[11px]">
                      <div className="flex flex-wrap items-center justify-between gap-1 text-[10px] text-[var(--muted-foreground)] bg-[var(--card)] border border-[var(--border)] rounded-lg px-2.5 py-1">
                        <span>تقدير من الصورة — يُرجى مراجعة التفاصيل قبل الحفظ</span>
                        {(plan as any).confidence?.overall && (
                          <span className={`px-1.5 py-0.5 rounded font-bold ${
                            (plan as any).confidence.overall === 'high'
                              ? 'bg-emerald-500/20 text-emerald-800 dark:text-emerald-200'
                              : (plan as any).confidence.overall === 'low'
                                ? 'bg-rose-500/20 text-rose-800 dark:text-rose-200'
                                : 'bg-amber-500/20 text-amber-800 dark:text-amber-200'
                          }`}>
                            {(plan as any).confidence.overall === 'high'
                              ? 'ثقة عالية'
                              : (plan as any).confidence.overall === 'low'
                                ? 'ثقة منخفضة'
                                : 'ثقة متوسطة'}
                          </span>
                        )}
                      </div>

                      {Array.isArray((plan as any).qualityWarningsAr) && (plan as any).qualityWarningsAr.length > 0 && (
                        <div className="rounded-lg border border-amber-500/35 bg-amber-500/10 p-2.5 space-y-0.5 text-amber-900 dark:text-amber-200 text-[11px]">
                          <div className="font-semibold">تنبيهات المراجعة التلقائية:</div>
                          {(plan as any).qualityWarningsAr.map((w: string, i: number) => (
                            <div key={i}>• {w}</div>
                          ))}
                        </div>
                      )}

                      {Array.isArray((plan as any).clarifyingQuestionsAr) && (plan as any).clarifyingQuestionsAr.length > 0 && (
                        <ClarifyingQuestionsPanel
                          questionsAr={(plan as any).clarifyingQuestionsAr}
                          clarifyingItems={(plan as any).clarifyingItems}
                          analysis={plan as any}
                          onApplyAnswer={(patch, customNote) => {
                            const updated = recheckAfterAnswers(plan as any, patch, Boolean(backImageB64));
                            setPlan(updated as any);
                            if (customNote) {
                              setNotes((prev) => [prev.trim(), customNote].filter(Boolean).join(' · '));
                            }
                          }}
                        />
                      )}
                    </div>
                  )}

                  {plan.detectedDetails.length > 0 && (
                    <div className="space-y-1.5">
                      <div className="text-[11px] font-medium text-[var(--muted-foreground)]">{t.detailsTitle}</div>
                      <div className="flex flex-wrap gap-1.5">
                        {plan.detectedDetails.map((d, idx) => (
                          <span
                            key={idx}
                            className="px-2 py-1 rounded-md border border-[var(--border)] bg-[var(--card)] text-[11px] text-[var(--foreground)]"
                          >
                            {d}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Live B&W Technical Flat Sketch (Front & Back) */}
                  <TechnicalFlatSketch plan={plan} lang={lang} />

                  {/* Interactive Tailor Check — 1-tap toggle before drawing */}
                  <div className="space-y-1.5 pt-1">
                    <div className="text-[11px] font-medium text-[var(--muted-foreground)]">
                      مراجعة الخياط (تعديل سريع قبل الرسم)
                    </div>
                    {((plan as any).isCorsetGown || plan.category === 'dress' || (Array.isArray((plan as any).skirtLayers) && (plan as any).skirtLayers.length > 0)) && (
                      <div className="rounded-lg border border-[var(--primary)]/25 bg-[var(--primary)]/5 p-2.5 space-y-2 mb-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <label className="inline-flex items-center gap-1.5 font-semibold text-[var(--primary)] cursor-pointer">
                            <input
                              type="checkbox"
                              checked={Boolean((plan as any).isCorsetGown)}
                              onChange={(e) => setPlan({ ...(plan as any), isCorsetGown: e.target.checked })}
                              className="accent-[var(--primary)]"
                            />
                            <span>كورسيه متعدد القطع وطبقات تنورة</span>
                          </label>
                          {(plan as any).isCorsetGown && (
                            <div className="flex items-center gap-1.5">
                              <select
                                value={(plan as any).corsetPanels || 8}
                                onChange={(e) => setPlan({ ...(plan as any), corsetPanels: Number(e.target.value) })}
                                className="px-1.5 py-0.5 rounded border border-[var(--border)] bg-[var(--background)] text-[11px]"
                              >
                                <option value={6}>6 قطع كورسيه</option>
                                <option value={8}>8 قطع كورسيه</option>
                                <option value={10}>10 قطع كورسيه</option>
                              </select>
                              <select
                                value={(plan as any).backClosureType || 'lacing'}
                                onChange={(e) => setPlan({ ...(plan as any), backClosureType: e.target.value })}
                                className="px-1.5 py-0.5 rounded border border-[var(--border)] bg-[var(--background)] text-[11px]"
                              >
                                <option value="lacing">رباط كورسيه + لسان</option>
                                <option value="invisible_zipper">سحاب مخفي</option>
                                <option value="button_loops">عراوي أزرار زفاف</option>
                              </select>
                            </div>
                          )}
                        </div>
                        {(plan as any).isCorsetGown && (
                          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                            <button
                              type="button"
                              onClick={() => setPlan({ ...(plan as any), hasBoningChannels: !(plan as any).hasBoningChannels })}
                              className={`px-2 py-0.5 rounded-md border cursor-pointer ${(plan as any).hasBoningChannels ? 'bg-[var(--primary)] text-[var(--primary-foreground)] border-[var(--primary)]' : 'bg-[var(--card)] border-[var(--border)]'}`}
                            >
                              قنوات أسلاك دعامات
                            </button>
                            {(['lining', 'tulle', 'main', 'lace_overlay'] as const).map((role) => {
                              const layers: any[] = Array.isArray((plan as any).skirtLayers) ? (plan as any).skirtLayers : [];
                              const active = layers.some((l) => l.role === role);
                              const label = role === 'lining' ? 'طبقة بطانة' : role === 'tulle' ? 'طبقة تل' : role === 'main' ? 'قماش رئيسي' : 'طبقة دانتيل';
                              return (
                                <button
                                  key={role}
                                  type="button"
                                  onClick={() => {
                                    const next = active
                                      ? layers.filter((l) => l.role !== role)
                                      : [...layers, { role, style: role === 'tulle' ? 'gathered' : 'aline', fabricType: label, hasTrain: role !== 'lining' && ((plan as any).backTrainCm || 0) > 0 }];
                                    setPlan({ ...(plan as any), skirtLayers: next });
                                  }}
                                  className={`px-2 py-0.5 rounded-md border cursor-pointer ${active ? 'bg-emerald-600 text-white border-emerald-600' : 'bg-[var(--card)] border-[var(--border)]'}`}
                                >
                                  {active ? '✓ ' : '+ '}{label}
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    )}
                    {Array.isArray((plan as any).motifs) && (plan as any).motifs.length > 0 && (
                      <div className="rounded-lg border border-purple-500/30 bg-purple-500/5 p-2.5 space-y-1.5 mb-2">
                        <div className="text-[11px] font-semibold text-purple-700 dark:text-purple-300">
                          الزخارف والطباعة والتطريز المكتشفة (تفعيل / إلغاء):
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {(plan as any).motifs.map((mt: any, idx: number) => {
                            const active = mt.enabled !== false;
                            const typeTag =
                              mt.layoutType === 'allover_pattern' ? 'نقشة كاملة' :
                              mt.layoutType === 'mirrored_pair' ? 'متناظر ×2' :
                              mt.layoutType === 'border_edge' ? 'حافة' : 'مفرد';
                            return (
                              <button
                                key={mt.id || idx}
                                type="button"
                                onClick={() => {
                                  const next = (plan as any).motifs.map((item: any, i: number) =>
                                    i === idx ? { ...item, enabled: !(item.enabled !== false) } : item,
                                  );
                                  setPlan({ ...(plan as any), motifs: next });
                                }}
                                className={`px-2 py-1 rounded-md border text-[11px] cursor-pointer ${
                                  active
                                    ? 'bg-purple-600 text-white border-purple-600'
                                    : 'bg-[var(--card)] border-[var(--border)] text-[var(--muted-foreground)] line-through'
                                }`}
                              >
                                {active ? '✓ ' : '+ '}{mt.nameAr} ({typeTag}{mt.layoutType !== 'allover_pattern' ? ` · ${Math.round(mt.widthCm || 10)}×${Math.round(mt.heightCm || 10)} سم` : ''})
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}
                    <div className="flex flex-wrap gap-1.5">
                      {(
                        [
                          {
                            label: 'قبعة (Hood)',
                            active: plan.collarType === 'hood',
                            onClick: () =>
                              setPlan({ ...plan, collarType: plan.collarType === 'hood' ? 'none' : 'hood' }),
                          },
                          {
                            label: 'سحاب',
                            active: plan.closure === 'zipper',
                            onClick: () =>
                              setPlan({ ...plan, closure: plan.closure === 'zipper' ? 'pullover' : 'zipper' }),
                          },
                          {
                            label: 'أزرار',
                            active: plan.closure === 'buttons',
                            onClick: () =>
                              setPlan({
                                ...plan,
                                closure: plan.closure === 'buttons' ? 'pullover' : 'buttons',
                                buttonCount: plan.buttonCount || 5,
                              }),
                          },
                          {
                            label: 'حزام خصر',
                            active: plan.hasBelt,
                            onClick: () => setPlan({ ...plan, hasBelt: !plan.hasBelt }),
                          },
                          {
                            label: 'جيب صدر',
                            active: plan.hasChestPocket,
                            onClick: () => setPlan({ ...plan, hasChestPocket: !plan.hasChestPocket }),
                          },
                          {
                            label: 'جيوب جانبية',
                            active: plan.hasHipPocket,
                            onClick: () => setPlan({ ...plan, hasHipPocket: !plan.hasHipPocket }),
                          },
                          {
                            label: 'أساور كم',
                            active: plan.hasCuff,
                            onClick: () => setPlan({ ...plan, hasCuff: !plan.hasCuff }),
                          },
                          {
                            label: 'كمر سفلي',
                            active: plan.hasHemBand,
                            onClick: () => setPlan({ ...plan, hasHemBand: !plan.hasHemBand }),
                          },
                          {
                            label: 'قصات برنسيس',
                            active: plan.hasPrincessSeam,
                            onClick: () => setPlan({ ...plan, hasPrincessSeam: !plan.hasPrincessSeam }),
                          },
                          {
                            label: 'سفرة خلفية',
                            active: plan.hasBackYoke,
                            onClick: () => setPlan({ ...plan, hasBackYoke: !plan.hasBackYoke }),
                          },
                        ] as const
                      ).map((chip) => (
                        <button
                          key={chip.label}
                          type="button"
                          onClick={chip.onClick}
                          className={`px-2.5 py-1 rounded-full text-[11px] font-medium border transition-colors cursor-pointer ${
                            chip.active
                              ? 'bg-[var(--primary)] text-[var(--primary-foreground)] border-[var(--primary)]'
                              : 'bg-[var(--card)] text-[var(--muted-foreground)] border-[var(--border)] hover:text-[var(--foreground)]'
                          }`}
                        >
                          {chip.active ? '✓ ' : '+ '}
                          {chip.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <div className="text-[11px] font-medium text-[var(--muted-foreground)]">{t.piecesTitle}</div>
                    <div className="grid grid-cols-2 gap-1.5">
                      {pieceSummary.map((name, idx) => (
                        <div
                          key={idx}
                          className="px-2.5 py-1.5 rounded-lg bg-[var(--card)] border border-[var(--border)] text-[11px] font-medium text-[var(--foreground)]"
                        >
                          {name}
                        </div>
                      ))}
                    </div>
                  </div>

                  {plan.customPieces && plan.customPieces.length > 0 && (
                    <div className="space-y-1.5">
                      <div className="text-[11px] font-medium text-[var(--muted-foreground)]">
                        القطع الإضافية المستخرجة (يمكنك حذف أي قطعة قبل الرسم)
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {plan.customPieces.map((cp, idx) => (
                          <div
                            key={`${cp.name}-${idx}`}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[var(--card)] border border-[var(--border)] text-[11px] text-[var(--foreground)]"
                          >
                            <span className="font-medium">
                              {cp.name} ({cp.cutQty}×)
                            </span>
                            <button
                              type="button"
                              aria-label={`حذف ${cp.name}`}
                              onClick={() =>
                                setPlan({
                                  ...plan,
                                  customPieces: (plan.customPieces || []).filter((_, i) => i !== idx),
                                })
                              }
                              className="w-4 h-4 rounded-full bg-red-500/10 text-red-600 hover:bg-red-500/20 flex items-center justify-center text-[10px] leading-none cursor-pointer"
                            >
                              ✕
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {plan.constructionNotes.length > 0 && (
                    <div className="space-y-1 pt-2 border-t border-[var(--border)]">
                      <div className="text-[11px] font-medium text-[var(--muted-foreground)]">{t.notesTitle}</div>
                      <ul className="space-y-1 text-[11px] text-[var(--muted-foreground)] list-disc list-inside leading-relaxed">
                        {plan.constructionNotes.map((n, idx) => (
                          <li key={idx}>{n}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                  </div>
                </>
              )}
            </div>
          </div>

          <p className="text-[11px] text-[var(--muted-foreground)] leading-relaxed border-t border-[var(--border)] pt-3">
            {t.disclaimer}
          </p>
        </div>

        {/* Footer */}
        <div className="px-4 sm:px-5 py-3 pb-[max(0.875rem,env(safe-area-inset-bottom))] border-t border-[var(--border)] bg-[var(--surface-subtle)]/40 flex flex-wrap items-center justify-between gap-2 shrink-0">
          {plan ? (
            <>
              <button
                type="button"
                onClick={handleReset}
                className="px-3 py-2 rounded-lg border border-[var(--border)] bg-[var(--background)] hover:bg-[var(--secondary)] text-xs font-medium text-[var(--foreground)] cursor-pointer"
              >
                {t.reanalyze}
              </button>
              <button
                type="button"
                onClick={() => {
                  if (originalPlan) {
                    const diffs = diffPlanCorrections(originalPlan, plan);
                    if (diffs.length > 0) {
                      addLearnedCorrections(diffs);
                      if (driveStatus.connected) {
                        fetch('/api/training/corrections', {
                          method: 'POST',
                          headers: { 'Content-Type': 'application/json' },
                          body: JSON.stringify({ corrections: diffs }),
                        }).catch(() => {});
                      }
                    }
                  }
                  onApplyPlan(plan);
                  onClose();
                }}
                className="px-4 py-2 rounded-lg bg-[var(--primary)] text-[var(--primary-foreground)] text-xs font-semibold hover:opacity-92 transition-opacity cursor-pointer"
              >
                {t.applyBtn}
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={onClose}
                disabled={loading || flatSketchLoading}
                className="px-3 py-2 rounded-lg border border-[var(--border)] bg-[var(--background)] hover:bg-[var(--secondary)] text-xs font-medium text-[var(--foreground)] cursor-pointer disabled:opacity-40"
              >
                {t.close}
              </button>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={!imageB64 || loading || flatSketchLoading}
                  onClick={() => handleAnalyze({ useFlatSketch: false })}
                  className="px-3 py-2 rounded-lg border border-[var(--border)] bg-[var(--background)] hover:bg-[var(--secondary)] text-xs font-medium text-[var(--foreground)] transition-colors disabled:opacity-40 cursor-pointer"
                >
                  تحليل سريع بدون رسم
                </button>
                <button
                  type="button"
                  disabled={!imageB64 || loading || flatSketchLoading}
                  onClick={handleStartFull3StepFlow}
                  className="px-4 py-2 rounded-lg bg-[var(--primary)] text-[var(--primary-foreground)] text-xs font-semibold hover:opacity-92 transition-opacity disabled:opacity-40 cursor-pointer"
                >
                  بدء التحليل الكامل (3 خطوات)
                </button>
              </div>
            </>
          )}
        </div>
      </div>
      <TrainingLibraryModal open={trainingOpen} onClose={() => setTrainingOpen(false)} />
    </div>
  );
}
