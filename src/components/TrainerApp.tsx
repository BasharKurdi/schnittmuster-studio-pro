import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { PhotoAnnotator } from './PhotoAnnotator';
import { TechnicalFlatSketch } from './TechnicalFlatSketch';
import { CadPartPanel } from './CadPartPanel';
import { ImageCheckBanner } from './ImageCheckBanner';
import { ClarifyingQuestionsPanel } from './ClarifyingQuestionsPanel';
import { recheckAfterAnswers } from '../utils/analysisQualityCheck';
import { consumeTrainerHandoff } from '../utils/trainerHandoff';
import { PATTERN_SLOT_META, getSlotLabelAr, mapLabelToPatternSlot, type SavedPatternPart } from '../types/patternPart';
import { resizeImageDataUrl, type PhotoMarking } from '../studio/trainingStore';
import type { ExtractedPatternPlan } from '../studio/photoPattern';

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
  fabricSpecific: string;
  stretchPercent: number;
  fit: string;
  skirtStyle: string;
  lengthPreset: string;
  hasPockets: boolean;
  hasBelt: boolean;
  shapingType: string;
  slitPosition: string;
  hasCape: boolean;
  hasLining: boolean;
  hasEmbroidery?: boolean;
  hasLace?: boolean;
  hasBeading?: boolean;
  hasLacing?: boolean;
  hasLayers?: boolean;
  isCorsetGown: boolean;
  corsetPanels: number;
  backClosureType: string;
  hasBoningChannels: boolean;
  skirtLayers: string[];
  skirtLayersCount: number;
  notes: string;
  markings: PhotoMarking[];
  imageFileId?: string;
  entryFolderId?: string;
  driveItemId?: string;
  rawPlan?: any;
}

interface DriveTrainingItem {
  id: string;
  fileId?: string;
  imageFileId?: string;
  imageUrl?: string;
  annotatedFileId?: string;
  annotatedImageUrl?: string;
  entryFolderId?: string;
  fileName?: string;
  fileSize?: number;
  createdAt?: number;
  updatedAt?: number;
  title: string;
  category: string;
  neckline?: string;
  collarType?: string;
  sleeveType?: string;
  closure?: string;
  fabricSpecific?: string;
  stretchPercent?: number;
  fit?: string;
  skirtStyle?: string;
  lengthPreset?: string;
  hasPockets?: boolean;
  hasBelt?: boolean;
  shapingType?: string;
  slitPosition?: string;
  hasCape?: boolean;
  hasLining?: boolean;
  hasEmbroidery?: boolean;
  hasLace?: boolean;
  hasBeading?: boolean;
  hasLacing?: boolean;
  hasLayers?: boolean;
  isCorsetGown?: boolean;
  corsetPanels?: number;
  backClosureType?: string;
  hasBoningChannels?: boolean;
  skirtLayers?: string[];
  skirtLayersCount?: number;
  notes?: string;
  summary?: string;
  markings?: PhotoMarking[];
}

const CATEGORIES: Array<{ value: string; label: string }> = [
  { value: 'dress', label: 'فستان' },
  { value: 'set', label: 'طقم (قطعتين)' },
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
  { value: 'puff', label: 'كم منفوخ (باف)' },
  { value: 'bell', label: 'كم جرس' },
  { value: 'twoPiece', label: 'كم جاكيت (قطعتين)' },
  { value: 'short', label: 'كم قصير' },
  { value: 'threequarter', label: 'ثلاث أرباع' },
  { value: 'sleeveless', label: 'بدون أكمام' },
];

const CLOSURES = [
  { value: 'pullover', label: 'مغلق (بلوفر)' },
  { value: 'zipper', label: 'سحاب' },
  { value: 'buttons', label: 'أزرار' },
  { value: 'elastic', label: 'مطاط / كشكش' },
  { value: 'open', label: 'مفتوح' },
  { value: 'uncertain', label: 'غير مؤكد (الظهر غير ظاهر)' },
];

const FABRICS = [
  { value: 'cotton', label: 'قطن' },
  { value: 'linen', label: 'كتان' },
  { value: 'lace', label: 'دانتيل' },
  { value: 'chiffon', label: 'شيفون' },
  { value: 'satin', label: 'ساتان' },
  { value: 'tulle', label: 'تول' },
  { value: 'velvet', label: 'مخمل / قطيفة' },
  { value: 'wool', label: 'صوف' },
  { value: 'denim', label: 'جينز (دنيم)' },
  { value: 'jersey', label: 'جيرسيه / مطاطي' },
  { value: 'leather', label: 'جلد' },
];

const FITS = [
  { value: 'slim', label: 'ضيق (Slim)' },
  { value: 'regular', label: 'عادي (Regular)' },
  { value: 'relaxed', label: 'مريح (Relaxed)' },
  { value: 'oversized', label: 'واسع (Oversized)' },
];

const SKIRT_STYLES = [
  { value: 'aline', label: 'A-Line' },
  { value: 'straight', label: 'مستقيم (Straight)' },
  { value: 'pencil', label: 'قلم (ضيق)' },
  { value: 'flared', label: 'كلوش / واسع' },
  { value: 'gathered', label: 'مزموم / كشكش' },
  { value: 'pleated', label: 'كسرات (بليسيه)' },
];

const LENGTH_PRESETS = [
  { value: 'mini', label: 'قصير (Mini)', cm: 88 },
  { value: 'midi', label: 'متوسط (Midi)', cm: 112 },
  { value: 'long', label: 'طويل (Maxi)', cm: 136 },
  { value: 'floor', label: 'للأرض (Floor)', cm: 150 },
];

const SHAPING_TYPES = [
  { value: 'none', label: 'بدون' },
  { value: 'darts', label: 'بنسات' },
  { value: 'pleats', label: 'كسرات' },
  { value: 'gathers', label: 'زم / كشكش' },
];

const SLIT_POSITIONS = [
  { value: 'none', label: 'بدون فتحة' },
  { value: 'front', label: 'أمامية' },
  { value: 'side', label: 'جانبية' },
  { value: 'back', label: 'خلفية' },
];

const SKIRT_LAYER_OPTIONS: Array<{ value: string; label: string }> = [
  { value: 'lining', label: 'بطانة' },
  { value: 'tulle', label: 'تل' },
  { value: 'main', label: 'قماش رئيسي' },
  { value: 'lace_overlay', label: 'طبقة دانتيل' },
];

function catLabel(val: string): string {
  return CATEGORIES.find((c) => c.value === val)?.label || val;
}

function normalizeLengthPreset(val?: string): string {
  const s = String(val || '').trim().toLowerCase();
  if (s === 'maxi' || s === 'long') return 'long';
  if (s === 'floor') return 'floor';
  if (s === 'midi') return 'midi';
  if (s === 'mini') return 'mini';
  return 'long';
}

function inferLengthPreset(cm?: number): string {
  const n = Number(cm || 0);
  if (!n) return 'long';
  if (n < 98) return 'mini';
  if (n < 124) return 'midi';
  if (n < 143) return 'long';
  return 'floor';
}

function buildPlanFromQueueItem(item: QueueItem): ExtractedPatternPlan {
  const lenObj = LENGTH_PRESETS.find((l) => l.value === item.lengthPreset);
  const lengthCm =
    item.category === 'jacket' || item.category === 'shirt' || item.category === 'tshirt' || item.category === 'hoodie'
      ? 64
      : item.category === 'pants'
      ? 102
      : item.category === 'skirt'
      ? item.lengthPreset === 'mini'
        ? 46
        : item.lengthPreset === 'midi'
        ? 72
        : 95
      : lenObj?.cm || 132;

  return {
    ...(item.rawPlan || {}),
    garmentTitle: item.title || item.fileName,
    category: (item.category || 'dress') as any,
    baseGarment: (['tshirt', 'shirt', 'dress', 'skirt', 'pants', 'abaya'].includes(item.category)
      ? item.category
      : 'dress') as any,
    useTailoredDraft: item.category === 'jacket' || item.category === 'coat',
    fabric: item.stretchPercent >= 25 || item.fabricSpecific === 'jersey' ? 'jersey' : item.stretchPercent >= 10 ? 'woven_stretch' : 'woven',
    fit: (item.fit === 'relaxed' ? 'regular' : item.fit || 'regular') as any,
    closure: (item.closure || 'pullover') as any,
    buttonCount: 5,
    isDoubleBreasted: false,
    lengthCm,
    easeBustCm: 6,
    easeWaistCm: 4,
    easeHipCm: 6,
    sleeveType: (item.sleeveType || 'setIn') as any,
    collarType: (item.collarType || 'none') as any,
    lapelWidthCm: 7,
    neckline: (item.neckline || 'crew') as any,
    hasPrincessSeam: Boolean(item.rawPlan?.hasPrincessSeam),
    hasBackYoke: Boolean(item.rawPlan?.hasBackYoke),
    hasChestPocket: false,
    hasHipPocket: item.hasPockets,
    hasPocketFlap: false,
    hasCuff: false,
    hasHemBand: false,
    hasBelt: item.hasBelt,
    skirtStyle: (item.skirtStyle || 'aline') as any,
    pantsFit: (item.fit === 'slim' ? 'slim' : item.fit === 'oversized' ? 'wide' : 'straight') as any,
    detectedDetails: [],
    constructionNotes: [],
    shapingType: item.shapingType,
    slitPosition: item.slitPosition === 'none' ? 'back' : item.slitPosition,
    slitLengthCm: item.slitPosition === 'none' ? 0 : 28,
    stretchPercent: item.stretchPercent,
    isCorsetGown: item.isCorsetGown,
    corsetPanels: item.corsetPanels,
    backClosureType: item.backClosureType,
    hasBoningChannels: item.hasBoningChannels,
    skirtLayers: item.skirtLayers.map((role) => ({ role })),
  } as ExtractedPatternPlan;
}

function buildSuggestedMarkings(plan: any): PhotoMarking[] {
  if (!plan || typeof plan !== 'object') return [];
  const out: PhotoMarking[] = [];
  let idx = 0;
  const add = (label: string, color: string, xPct: number, yPct: number, wPct: number, hPct: number) => {
    out.push({ id: `ai_${Date.now().toString(36)}_${idx++}`, label, color, xPct, yPct, wPct, hPct });
  };

  if (plan.collarType && plan.collarType !== 'none') {
    add('ياقة', '#0284c7', 36, 8, 28, 12);
  } else if (plan.neckline) {
    add('فتحة الرقبة', '#4f46e5', 38, 10, 24, 10);
  }
  if (plan.sleeveType && plan.sleeveType !== 'sleeveless') {
    add('كم أيمن', '#16a34a', 14, 18, 18, 30);
  }
  if (plan.isCorsetGown || plan.bodiceStyle === 'corset') {
    add('كورسيه', '#dc2626', 32, 22, 36, 26);
  }
  if (plan.hasChestPocket || plan.hasHipPocket || plan.hasWeltPocket || plan.hasKangarooPocket) {
    add('جيب', '#65a30d', 56, 46, 16, 14);
  }
  if (plan.hasBelt) {
    add('خصر / حزام', '#db2777', 30, 44, 40, 8);
  }
  if (plan.closure === 'buttons' || plan.closure === 'zipper') {
    add('أزرار / سحاب', '#475569', 46, 20, 8, 36);
  }
  if (Array.isArray(plan.motifs) && plan.motifs.length > 0) {
    add('وردة / زخرفة', '#c026d3', 38, 30, 22, 18);
  }
  if ((plan.slitLengthCm || 0) > 0) {
    add('فتحة / شق', '#e11d48', 44, 68, 12, 24);
  }
  return out;
}

function reconcileTrainerFieldsFromPlan(plan: any, notesText = ''): Partial<QueueItem> {
  if (!plan || typeof plan !== 'object') return {};
  const combined = [
    plan.garmentTitle || '',
    Array.isArray(plan.detectedDetails) ? plan.detectedDetails.join(' ') : '',
    Array.isArray(plan.constructionNotes) ? plan.constructionNotes.join(' ') : '',
    notesText || '',
  ]
    .join(' ')
    .toLowerCase();

  const patch: Partial<QueueItem> = {};
  if (/(طقم|قطعتين|two[- ]?piece|set)/i.test(combined) || (/بلوزة|توب|قميص/.test(combined) && /تنورة/.test(combined))) {
    patch.category = 'set';
  }
  if (/(كتان|linen)/i.test(combined)) patch.fabricSpecific = 'linen';
  else if (/(مخمل|قطيفة|velvet)/i.test(combined)) patch.fabricSpecific = 'velvet';
  else if (/(شيفون|chiffon)/i.test(combined)) patch.fabricSpecific = 'chiffon';
  else if (/(تول|تل|tulle)/i.test(combined)) patch.fabricSpecific = 'tulle';

  if (/(للأرض|حتى\s*الأرض|ذيل\s*أرضي|floor[- ]?length)/i.test(combined)) {
    patch.lengthPreset = 'floor';
  } else if (
    /(تنورة(?:\s+\S+){0,3}\s+طويلة|فستان(?:\s+\S+){0,3}\s+طويل|ماكسي|حتى\s*الكاحل|maxi|ankle[- ]?length)/i.test(
      combined,
    )
  ) {
    patch.lengthPreset = 'long';
  } else if (
    /(تنورة(?:\s+\S+){0,3}\s+متوسطة|فستان(?:\s+\S+){0,3}\s+متوسط|ميدي|تحت\s*الركبة|midi|calf[- ]?length)/i.test(
      combined,
    )
  ) {
    patch.lengthPreset = 'midi';
  } else if (
    /(تنورة(?:\s+\S+){0,3}\s+قصيرة|فستان(?:\s+\S+){0,3}\s+قصير|فوق\s*الركبة|ميني|\bmini\b)/i.test(
      combined,
    )
  ) {
    patch.lengthPreset = 'mini';
  }
  if (/(حزام|belt|waistband)/i.test(combined)) patch.hasBelt = true;
  if (/(تطريز|مطرز|مطرزة|embroid)/i.test(combined)) patch.hasEmbroidery = true;
  if (/(دانتيل|lace)/i.test(combined)) patch.hasLace = true;
  if (/(خرز|ترتر|لؤلؤ|bead|sequin)/i.test(combined)) patch.hasBeading = true;
  if (/(رباط|أربطة|اربطة|lacing)/i.test(combined)) patch.hasLacing = true;
  if (/(طبقات|كشكش|tier|layer|ruffle)/i.test(combined)) patch.hasLayers = true;
  if (/(مطاط|كشكش|elastic|smocked)/i.test(combined) && !/(سحاب|zipper|أزرار|buttons)/i.test(combined)) {
    patch.closure = 'elastic';
  }
  if (/(منتفخ|منفوخ|باف|puff)/i.test(combined)) patch.sleeveType = 'puff';
  else if (/(جرس|bell)/i.test(combined)) patch.sleeveType = 'bell';

  return patch;
}

function translateSlotLabelAr(rawSlot: unknown): string {
  const s = String(rawSlot || '').trim().toLowerCase();
  if (s === 'waistband') return 'خصر / حزام';
  return getSlotLabelAr(s as any);
}

function formatUsedCorrectionsAr(count: number): string {
  if (count === 1) return 'استُخدم تصحيح مشابه واحد من تدريبك';
  if (count === 2) return 'استُخدم تصحيحان مشابهان من تدريبك';
  return `استُخدمت ${count} تصحيحات مشابهة من تدريبك`;
}

function buildSummaryText(item: QueueItem): string {
  const parts = [
    `التصنيف: ${catLabel(item.category)}`,
    `القماش: ${FABRICS.find((f) => f.value === item.fabricSpecific)?.label || item.fabricSpecific} (مرونة ${item.stretchPercent}%)`,
    `القصة: ${FITS.find((f) => f.value === item.fit)?.label || item.fit}`,
    `التنورة: ${SKIRT_STYLES.find((s) => s.value === item.skirtStyle)?.label || item.skirtStyle}`,
    `الطول: ${LENGTH_PRESETS.find((l) => l.value === item.lengthPreset)?.label || item.lengthPreset}`,
    `الرقبة: ${NECKLINES.find((n) => n.value === item.neckline)?.label || item.neckline}`,
    `الياقة: ${COLLARS.find((c) => c.value === item.collarType)?.label || item.collarType}`,
    `الكم: ${SLEEVES.find((s) => s.value === item.sleeveType)?.label || item.sleeveType}`,
    `الإغلاق: ${CLOSURES.find((c) => c.value === item.closure)?.label || item.closure}`,
  ];
  if (item.shapingType !== 'none') {
    parts.push(`التشكيل: ${SHAPING_TYPES.find((s) => s.value === item.shapingType)?.label || item.shapingType}`);
  }
  if (item.slitPosition !== 'none') {
    parts.push(`فتحة: ${SLIT_POSITIONS.find((s) => s.value === item.slitPosition)?.label || item.slitPosition}`);
  }
  if (item.hasPockets) parts.push('جيوب');
  if (item.hasBelt) parts.push('حزام');
  if (item.hasCape) parts.push('كاب');
  if (item.hasLining) parts.push('بطانة');
  if (item.hasEmbroidery) parts.push('تطريز');
  if (item.hasLace) parts.push('دانتيل');
  if (item.hasBeading) parts.push('خرز / ترتر');
  if (item.hasLacing) parts.push('رباط');
  if (item.hasLayers) parts.push('طبقات');
  if (item.isCorsetGown) {
    parts.push(
      `كورسيه (${item.corsetPanels} ألواح، إغلاق: ${item.backClosureType}${item.hasBoningChannels ? '، دعامات' : ''}، طبقات: ${item.skirtLayers.join('+') || item.skirtLayersCount})`,
    );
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

function getDriveItemImageUrl(item: DriveTrainingItem): string {
  if (item.imageUrl) return item.imageUrl;
  const fid = item.imageFileId || item.fileId || '';
  return fid ? `/api/training/image/${encodeURIComponent(fid)}` : '';
}

function getDriveCardImageUrl(item: DriveTrainingItem): string {
  const base =
    item.annotatedImageUrl ||
    (item.annotatedFileId ? `/api/training/image/${encodeURIComponent(item.annotatedFileId)}` : '') ||
    getDriveItemImageUrl(item);
  if (!base) return '';
  const ts = item.updatedAt || item.createdAt || '';
  return ts ? `${base}${base.includes('?') ? '&' : '?'}t=${encodeURIComponent(String(ts))}` : base;
}

function buildAnnotatedInfoLines(item: {
  category?: string;
  fabricSpecific?: string;
  stretchPercent?: number;
  fit?: string;
  skirtStyle?: string;
  lengthPreset?: string;
  neckline?: string;
  collarType?: string;
  sleeveType?: string;
  closure?: string;
  shapingType?: string;
  slitPosition?: string;
  hasPockets?: boolean;
  hasBelt?: boolean;
  hasCape?: boolean;
  hasLining?: boolean;
  hasEmbroidery?: boolean;
  hasLace?: boolean;
  hasBeading?: boolean;
  hasLacing?: boolean;
  hasLayers?: boolean;
  isCorsetGown?: boolean;
  corsetPanels?: number;
  backClosureType?: string;
  skirtLayers?: string[];
}): string[] {
  const line1 = [
    `التصنيف: ${catLabel(item.category || 'dress')}`,
    item.fabricSpecific
      ? `القماش: ${FABRICS.find((f) => f.value === item.fabricSpecific)?.label || item.fabricSpecific} (${item.stretchPercent || 0}%)`
      : '',
    item.fit ? `القصة: ${FITS.find((f) => f.value === item.fit)?.label || item.fit}` : '',
    item.skirtStyle ? `التنورة: ${SKIRT_STYLES.find((s) => s.value === item.skirtStyle)?.label || item.skirtStyle}` : '',
    item.lengthPreset ? `الطول: ${LENGTH_PRESETS.find((l) => l.value === item.lengthPreset)?.label || item.lengthPreset}` : '',
  ]
    .filter(Boolean)
    .join('  •  ');

  const line2 = [
    item.neckline ? `الرقبة: ${NECKLINES.find((n) => n.value === item.neckline)?.label || item.neckline}` : '',
    item.collarType ? `الياقة: ${COLLARS.find((c) => c.value === item.collarType)?.label || item.collarType}` : '',
    item.sleeveType ? `الكم: ${SLEEVES.find((s) => s.value === item.sleeveType)?.label || item.sleeveType}` : '',
    item.closure ? `الإغلاق: ${CLOSURES.find((c) => c.value === item.closure)?.label || item.closure}` : '',
  ]
    .filter(Boolean)
    .join('  •  ');

  const extras: string[] = [];
  if (item.shapingType && item.shapingType !== 'none') {
    extras.push(`التشكيل: ${SHAPING_TYPES.find((s) => s.value === item.shapingType)?.label || item.shapingType}`);
  }
  if (item.slitPosition && item.slitPosition !== 'none') {
    extras.push(`فتحة: ${SLIT_POSITIONS.find((s) => s.value === item.slitPosition)?.label || item.slitPosition}`);
  }
  if (item.hasPockets) extras.push('جيوب');
  if (item.hasBelt) extras.push('حزام');
  if (item.hasCape) extras.push('كاب');
  if (item.hasLining) extras.push('بطانة');
  if (item.hasEmbroidery) extras.push('تطريز');
  if (item.hasLace) extras.push('دانتيل');
  if (item.hasBeading) extras.push('خرز / ترتر');
  if (item.hasLacing) extras.push('رباط');
  if (item.hasLayers) extras.push('طبقات');
  if (item.isCorsetGown) {
    extras.push(`كورسيه ${item.corsetPanels || 8} ألواح (${item.backClosureType || 'lacing'})`);
  }
  const line3 = extras.join('  •  ');

  return [line1, line2, line3].filter(Boolean);
}

async function renderAnnotatedImageBase64(
  imageSrc: string,
  markings: PhotoMarking[],
  info: { title: string; lines: string[]; notes?: string },
): Promise<string> {
  let localSrc = imageSrc;
  let objectUrlToRevoke: string | null = null;
  if (!imageSrc.startsWith('data:') && !imageSrc.startsWith('blob:')) {
    const resp = await fetch(imageSrc);
    if (!resp.ok) throw new Error(`تعذر تحميل الصورة الأصلية (HTTP ${resp.status})`);
    const blob = await resp.blob();
    objectUrlToRevoke = URL.createObjectURL(blob);
    localSrc = objectUrlToRevoke;
  }

  let img: HTMLImageElement;
  try {
    img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('تعذر قراءة الصورة لتوليد النسخة المعدّلة'));
      el.src = localSrc;
    });
  } finally {
    if (objectUrlToRevoke) URL.revokeObjectURL(objectUrlToRevoke);
  }

  const maxW = 900;
  const scale = Math.min(1, maxW / Math.max(1, img.naturalWidth || maxW));
  const photoW = Math.max(320, Math.round((img.naturalWidth || 600) * scale));
  const photoH = Math.max(240, Math.round((img.naturalHeight || 800) * scale));

  // Measure wrapped RTL footer lines
  const padX = 20;
  const maxTextW = photoW - padX * 2;
  const measureCanvas = document.createElement('canvas');
  const mctx = measureCanvas.getContext('2d');
  const wrapText = (text: string, font: string): string[] => {
    if (!text.trim()) return [];
    if (!mctx) return [text];
    mctx.font = font;
    const words = text.split(/\s+/);
    const out: string[] = [];
    let cur = '';
    for (const w of words) {
      const test = cur ? `${cur} ${w}` : w;
      if (mctx.measureText(test).width > maxTextW && cur) {
        out.push(cur);
        cur = w;
      } else {
        cur = test;
      }
    }
    if (cur) out.push(cur);
    return out;
  };

  const titleFont = 'bold 20px system-ui, -apple-system, sans-serif';
  const bodyFont = '14px system-ui, -apple-system, sans-serif';
  const titleLines = wrapText(info.title || 'مثال تدريبي', titleFont);
  const detailLines = info.lines.flatMap((ln) => wrapText(ln, bodyFont));
  const noteLines = info.notes?.trim() ? wrapText(`ملاحظات: ${info.notes.trim()}`, bodyFont) : [];

  const footerH = 18 + titleLines.length * 26 + (detailLines.length + noteLines.length) * 21 + 18;

  const canvas = document.createElement('canvas');
  canvas.width = photoW;
  canvas.height = photoH + footerH;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D unavailable');

  // White background + photo
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(img, 0, 0, photoW, photoH);

  // Draw markings on photo with automatic label collision avoidance
  const placedLabels: Array<{ x: number; y: number; w: number; h: number }> = [];
  const overlapsAny = (x: number, y: number, w: number, h: number) =>
    placedLabels.some((r) => x < r.x + r.w + 3 && x + w + 3 > r.x && y < r.y + r.h + 3 && y + h + 3 > r.y);

  const drawLabelPill = (text: string, anchorX: number, anchorY: number, color: string) => {
    if (!text) return;
    ctx.save();
    ctx.font = 'bold 13px system-ui, -apple-system, sans-serif';
    ctx.direction = 'rtl';
    ctx.textAlign = 'left';
    const tw = ctx.measureText(text).width;
    const pillW = tw + 14;
    const pillH = 22;
    const clampX = (v: number) => Math.max(4, Math.min(photoW - pillW - 4, v));
    const clampY = (v: number) => Math.max(4, Math.min(photoH - pillH - 4, v));

    const candidates: Array<[number, number]> = [
      [clampX(anchorX), clampY(anchorY)],
      [clampX(anchorX), clampY(anchorY - 26)],
      [clampX(anchorX), clampY(anchorY + 28)],
      [clampX(anchorX), clampY(anchorY - 52)],
      [clampX(anchorX), clampY(anchorY + 54)],
      [clampX(anchorX + 24), clampY(anchorY + 26)],
      [clampX(anchorX - 24), clampY(anchorY - 26)],
      [clampX(anchorX + 48), clampY(anchorY)],
      [clampX(anchorX - 48), clampY(anchorY)],
    ];
    let px = candidates[0][0];
    let py = candidates[0][1];
    for (const [cx, cy] of candidates) {
      if (!overlapsAny(cx, cy, pillW, pillH)) {
        px = cx;
        py = cy;
        break;
      }
    }
    placedLabels.push({ x: px, y: py, w: pillW, h: pillH });

    // Draw subtle connector line if shifted away from anchor
    if (Math.hypot(px - clampX(anchorX), py - clampY(anchorY)) > 16) {
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(px + pillW * 0.5, py + pillH * 0.5);
      ctx.lineTo(Math.max(4, Math.min(photoW - 4, anchorX + 8)), Math.max(4, Math.min(photoH - 4, anchorY + pillH)));
      ctx.stroke();
    }

    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.roundRect(px, py, pillW, pillH, 5);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.fillText(text, px + 7, py + 15);
    ctx.restore();
  };

  for (const mk of markings || []) {
    const color = mk.color || '#6366f1';
    const shape = mk.shape || 'rect';
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = 3;

    if (shape === 'polygon' && Array.isArray(mk.points) && mk.points.length >= 2) {
      ctx.beginPath();
      mk.points.forEach((pt, idx) => {
        const px = (pt.xPct / 100) * photoW;
        const py = (pt.yPct / 100) * photoH;
        if (idx === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      if (mk.points.length >= 3) ctx.closePath();
      ctx.fillStyle = `${color}28`;
      ctx.fill();
      ctx.stroke();
      const first = mk.points[0];
      drawLabelPill(mk.label, (first.xPct / 100) * photoW, (first.yPct / 100) * photoH - 26, color);
    } else if (shape === 'point') {
      const cx = (mk.xPct / 100) * photoW;
      const cy = (mk.yPct / 100) * photoH;
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(cx, cy, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.strokeStyle = color;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(cx - 12, cy);
      ctx.lineTo(cx + 12, cy);
      ctx.moveTo(cx, cy - 12);
      ctx.lineTo(cx, cy + 12);
      ctx.stroke();
      drawLabelPill(mk.label, cx - 20, cy - 32, color);
    } else {
      const rx = (mk.xPct / 100) * photoW;
      const ry = (mk.yPct / 100) * photoH;
      const rw = Math.max(8, (mk.wPct / 100) * photoW);
      const rh = Math.max(8, (mk.hPct / 100) * photoH);
      ctx.fillStyle = `${color}22`;
      ctx.fillRect(rx, ry, rw, rh);
      ctx.strokeRect(rx, ry, rw, rh);
      drawLabelPill(mk.label, rx, ry - 24 > 4 ? ry - 24 : ry + 4, color);
    }
    ctx.restore();
  }

  // Draw clean white RTL info footer
  ctx.save();
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, photoH, photoW, footerH);
  ctx.strokeStyle = '#e2e8f0';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, photoH);
  ctx.lineTo(photoW, photoH);
  ctx.stroke();

  ctx.direction = 'rtl';
  ctx.textAlign = 'right';
  let curY = photoH + 28;

  ctx.font = titleFont;
  ctx.fillStyle = '#0f172a';
  for (const tl of titleLines) {
    ctx.fillText(tl, photoW - padX, curY);
    curY += 26;
  }

  ctx.font = bodyFont;
  ctx.fillStyle = '#334155';
  for (const dl of detailLines) {
    ctx.fillText(dl, photoW - padX, curY);
    curY += 21;
  }
  if (noteLines.length > 0) {
    ctx.fillStyle = '#475569';
    for (const nl of noteLines) {
      ctx.fillText(nl, photoW - padX, curY);
      curY += 21;
    }
  }
  ctx.restore();

  return canvas.toDataURL('image/jpeg', 0.85);
}

export const TrainerApp: React.FC = () => {
  const [tab, setTab] = useState<'workshop' | 'library'>('workshop');
  const [driveConnected, setDriveConnected] = useState<boolean | null>(null);
  const [driveError, setDriveError] = useState<string | undefined>(undefined);
  const [driveItems, setDriveItems] = useState<DriveTrainingItem[]>([]);
  const [driveCount, setDriveCount] = useState<number>(0);
  const [loadingDrive, setLoadingDrive] = useState(false);
  const [showSketch, setShowSketch] = useState(true);
  const [rightColTab, setRightColTab] = useState<'queue' | 'cad'>('queue');
  const [inputMode, setInputMode] = useState<'photo' | 'sketch'>('photo');
  const [extraBackUrl, setExtraBackUrl] = useState<string>('');
  const [extraFabricUrl, setExtraFabricUrl] = useState<string>('');
  const [lastAnalyzedViews, setLastAnalyzedViews] = useState<string[]>([]);
  const [lastUsedCorrections, setLastUsedCorrections] = useState<{ count: number; topics: string[] } | null>(null);
  const [activeMarking, setActiveMarking] = useState<PhotoMarking | null>(null);
  const [savedPartsForEntry, setSavedPartsForEntry] = useState<SavedPatternPart[]>([]);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [failedImgIds, setFailedImgIds] = useState<Set<string>>(() => new Set());

  const [queue, setQueue] = useState<QueueItem[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  useEffect(() => {
    setSavedPartsForEntry([]);
  }, [selectedId]);
  const [paused, setPaused] = useState(false);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  // Library tab filters & inline edit
  const [librarySubTab, setLibrarySubTab] = useState<'examples' | 'parts'>('examples');
  const [searchQuery, setSearchQuery] = useState('');
  const [filterCat, setFilterCat] = useState('all');
  const [editingDriveItem, setEditingDriveItem] = useState<DriveTrainingItem | null>(null);
  const [driveParts, setDriveParts] = useState<SavedPatternPart[]>([]);
  const [loadingParts, setLoadingParts] = useState(false);
  const [partsError, setPartsError] = useState<string | null>(null);
  const [partsSlotFilter, setPartsSlotFilter] = useState<string>('all');
  const [partsSearch, setPartsSearch] = useState('');

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const processingRef = useRef(false);
  const pausedRef = useRef(paused);
  pausedRef.current = paused;

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => {
      setToast((cur) => (cur === msg ? null : cur));
    }, 3500);
  }, []);

  const fetchDriveParts = useCallback(async () => {
    setLoadingParts(true);
    setPartsError(null);
    let local: SavedPatternPart[] = [];
    try {
      const raw = localStorage.getItem('alkurdi_pattern_parts_v1');
      const parsed = raw ? JSON.parse(raw) : [];
      if (Array.isArray(parsed)) local = parsed as SavedPatternPart[];
    } catch (err) {
      console.warn('[TrainerApp] failed reading local CAD parts:', err);
    }
    try {
      const res = await fetch('/api/pattern-parts/list');
      const data = await res.json().catch(() => null);
      if (res.ok && data?.ok && Array.isArray(data.items)) {
        const merged: SavedPatternPart[] = [...data.items];
        for (const lp of local) {
          if (!merged.some((p) => p.id === lp.id)) merged.push(lp);
        }
        setDriveParts(merged);
      } else {
        setDriveParts(local);
        if (data?.error && data?.configured) {
          setPartsError(String(data.error));
        }
      }
    } catch (err) {
      console.warn('[TrainerApp] fetchDriveParts failed:', err);
      setDriveParts(local);
      setPartsError('تعذر جلب الأجزاء من Google Drive — يتم عرض الأجزاء المحفوظة محلياً.');
    } finally {
      setLoadingParts(false);
    }
  }, []);

  const handleDeleteDrivePart = useCallback(
    async (id: string) => {
      try {
        const raw = localStorage.getItem('alkurdi_pattern_parts_v1');
        const parsed = raw ? JSON.parse(raw) : [];
        if (Array.isArray(parsed)) {
          localStorage.setItem(
            'alkurdi_pattern_parts_v1',
            JSON.stringify(parsed.filter((p: any) => p?.id !== id)),
          );
        }
      } catch (err) {
        console.warn('[TrainerApp] failed updating local CAD parts on delete:', err);
      }
      setDriveParts((prev) => prev.filter((p) => p.id !== id));
      if (driveConnected) {
        try {
          const res = await fetch(`/api/pattern-parts/${encodeURIComponent(id)}`, { method: 'DELETE' });
          if (!res.ok) {
            const errData = await res.json().catch(() => ({}));
            throw new Error(errData?.error || 'تعذر الحذف من Google Drive');
          }
        } catch (err: any) {
          showToast(err?.message || 'تم الحذف محلياً، لكن تعذر الحذف من Google Drive');
          return;
        }
      }
      showToast('تم حذف قطعة CAD من المكتبة');
    },
    [driveConnected, showToast],
  );

  const fetchDriveList = useCallback(async () => {
    setLoadingDrive(true);
    try {
      const [statusRes, listRes] = await Promise.all([
        fetch('/api/training/status').catch(() => null),
        fetch('/api/training/list').catch(() => null),
      ]);

      const statusData = statusRes ? await statusRes.json().catch(() => null) : null;
      const listData = listRes ? await listRes.json().catch(() => null) : null;

      const isConnected = Boolean(statusData?.connected === true);
      setDriveConnected(isConnected);
      setDriveError(
        !isConnected
          ? String(statusData?.error || listData?.error || 'Google Drive غير متصل — تحقق من إعدادات الخادم')
          : undefined,
      );

      const list = Array.isArray(listData?.items) ? listData.items : [];
      setDriveItems(list);
      const countFromStatus = Number(statusData?.count);
      setDriveCount(list.length > 0 ? list.length : Number.isFinite(countFromStatus) ? countFromStatus : 0);
    } catch {
      setDriveConnected(false);
      setDriveError('تعذر الاتصال بالخادم للتحقق من Google Drive');
    } finally {
      setLoadingDrive(false);
    }
  }, []);

  useEffect(() => {
    if (tab === 'library') {
      fetchDriveParts();
    }
  }, [tab, fetchDriveParts]);

  useEffect(() => {
    fetchDriveList();
  }, [fetchDriveList]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const handoffId = params.get('handoff');
    if (!handoffId) return;

    // Remove ?handoff=... from URL immediately so page reloads never duplicate
    params.delete('handoff');
    const nextSearch = params.toString();
    const cleanUrl = `${window.location.pathname}${nextSearch ? `?${nextSearch}` : ''}${window.location.hash}`;
    window.history.replaceState({}, '', cleanUrl);

    let cancelled = false;
    consumeTrainerHandoff(handoffId)
      .then((payload) => {
        if (cancelled) return;
        if (!payload || !payload.imageDataUrl) {
          showToast('انتهت صلاحية رابط النقل المؤقت — يمكنك رفع الصورة مباشرة هنا.');
          return;
        }
        const p = payload.plan || null;
        const parsedLayers: string[] = Array.isArray(p?.skirtLayers)
          ? p.skirtLayers.map((l: any) => String(l?.role || l)).filter(Boolean)
          : [];
        const newItem: QueueItem = {
          id: `handoff_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          fileName: payload.fileName || 'studio-garment.jpg',
          fileSize: Math.round((payload.imageDataUrl.length * 3) / 4),
          imageDataUrl: payload.imageDataUrl,
          status: p ? 'ready' : 'pending',
          title: String(p?.garmentTitle || payload.fileName?.replace(/\.[^.]+$/, '') || 'تصميم من الاستوديو'),
          category: String(p?.category || 'dress'),
          neckline: String(p?.neckline || 'round'),
          collarType: String(p?.collarType || 'none'),
          sleeveType: String(p?.sleeveType || 'setIn'),
          skirtStyle: String(p?.skirtStyle || 'aline'),
          lengthPreset: normalizeLengthPreset(p?.lengthPreset),
          fit: String(p?.fit || 'regular'),
          fabricSpecific: String(p?.fabricSpecific || 'cotton'),
          stretchPercent: Number.isFinite(Number(p?.stretchPercent)) ? Number(p?.stretchPercent) : 0,
          closure: String(p?.closure || 'pullover'),
          shapingType: String(p?.shapingType || (p?.pleatType && p.pleatType !== 'none' ? 'pleats' : 'none')),
          slitPosition: String(p?.slitPosition || 'none'),
          hasLining: Boolean(p?.hasLining || p?.constructionHints?.includeLining),
          hasPockets: Boolean(p?.hasPockets || p?.hasChestPocket || p?.hasHipPocket || p?.hasWeltPocket || p?.hasKangarooPocket),
          hasBelt: Boolean(p?.hasBelt),
          hasCape: Boolean(p?.hasCape),
          isCorsetGown: Boolean(p?.isCorsetGown),
          corsetPanels: Number(p?.corsetPanels || 8),
          hasBoningChannels: Boolean(p?.hasBoningChannels || p?.constructionHints?.includeBoning),
          backClosureType: String(p?.backClosureType || 'zipper'),
          skirtLayers: parsedLayers,
          skirtLayersCount: Number(p?.skirtLayersCount) || parsedLayers.length,
          notes: String(payload.notes || (Array.isArray(p?.constructionNotes) ? p.constructionNotes.join(' · ') : '')),
          markings: Array.isArray(payload.markings) ? payload.markings : [],
          rawPlan: p as ExtractedPatternPlan | undefined,
          ...reconcileTrainerFieldsFromPlan(p, payload.notes || ''),
        };
        if (payload.backImageDataUrl) setExtraBackUrl(payload.backImageDataUrl);
        if (payload.detailImageDataUrl) setExtraFabricUrl(payload.detailImageDataUrl);
        if (payload.inputMode) setInputMode(payload.inputMode);
        setTab('workshop');
        setRightColTab('queue');
        setQueue((prev) => [newItem, ...prev]);
        setSelectedId(newItem.id);
        showToast('تم نقل الصورة ونتائج التحليل من الاستوديو — جاهزة للمراجعة والحفظ.');
      })
      .catch((err) => {
        console.warn('[TrainerApp] handoff consume failed:', err);
        if (!cancelled) {
          showToast('تعذر قراءة الصورة المنقولة — يمكنك رفعها مباشرة هنا.');
        }
      });

    return () => {
      cancelled = true;
    };
  }, [showToast]);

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
            fabricSpecific: 'cotton',
            stretchPercent: 0,
            fit: 'regular',
            skirtStyle: 'aline',
            lengthPreset: 'long',
            hasPockets: false,
            hasBelt: false,
            shapingType: 'none',
            slitPosition: 'none',
            hasCape: false,
            hasLining: false,
            isCorsetGown: false,
            corsetPanels: 8,
            backClosureType: 'lacing',
            hasBoningChannels: true,
            skirtLayers: ['lining', 'main'],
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
    const run = async () => {
      updateQueueItem(nextPending.id, { status: 'processing', errorMsg: undefined });
      try {
        let srcForAi = nextPending.imageDataUrl;
        if (!srcForAi.startsWith('data:')) {
          const imgResp = await fetch(srcForAi);
          if (!imgResp.ok) throw new Error(`تعذر تحميل الصورة الأصلية للتحليل (HTTP ${imgResp.status})`);
          const blob = await imgResp.blob();
          srcForAi = await new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(String(reader.result || ''));
            reader.onerror = () => reject(new Error('تعذر قراءة الصورة'));
            reader.readAsDataURL(blob);
          });
        }
        const resized = await resizeImageDataUrl(srcForAi, 1024);
        const commaIdx = resized.indexOf(',');
        const imageBase64 = commaIdx >= 0 ? resized.slice(commaIdx + 1) : resized;
        const extraImages: Array<{ role: 'back' | 'fabric'; dataUrl: string }> = [];
        if (extraBackUrl) {
          const backResized = await resizeImageDataUrl(extraBackUrl, 1024);
          extraImages.push({ role: 'back', dataUrl: backResized });
        }
        if (extraFabricUrl) {
          const fabResized = await resizeImageDataUrl(extraFabricUrl, 1024);
          extraImages.push({ role: 'fabric', dataUrl: fabResized });
        }
        const viewsUsed = ['الأمام', ...(extraBackUrl ? ['الظهر'] : []), ...(extraFabricUrl ? ['تفصيل القماش'] : [])];
        setLastAnalyzedViews(viewsUsed);
        const res = await fetch('/api/extract-pattern', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            imageBase64,
            mimeType: 'image/jpeg',
            inputMode,
            ...(extraImages.length ? { extraImages } : {}),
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
        const usedCnt = Number(data?.usedCorrectionsCount || 0);
        const usedTopics = Array.isArray(data?.usedCorrectionTopicsAr) ? data.usedCorrectionTopicsAr : [];
        setLastUsedCorrections(usedCnt > 0 ? { count: usedCnt, topics: usedTopics } : null);
        const plan = data?.plan || data;
        const parsedLayers: string[] = Array.isArray(plan?.skirtLayers)
          ? plan.skirtLayers.map((l: any) => String(l?.role || l)).filter(Boolean)
          : ['lining', 'main'];
        const autoNotes = Array.isArray(plan?.detectedDetails) && plan.detectedDetails.length > 0
          ? plan.detectedDetails.slice(0, 4).join(' · ')
          : (Array.isArray(plan?.constructionNotes) && plan.constructionNotes.length > 0 ? String(plan.constructionNotes[0]) : '');
        updateQueueItem(nextPending.id, {
          status: 'ready',
          errorMsg: undefined,
          title: plan?.garmentTitle || nextPending.title,
          category: plan?.category || 'dress',
          neckline: plan?.neckline || 'crew',
          collarType: plan?.collarType || 'none',
          sleeveType: plan?.sleeveType || 'setIn',
          closure: plan?.closure || 'pullover',
          fabricSpecific: plan?.fabricSpecific || (plan?.fabric === 'jersey' ? 'jersey' : 'cotton'),
          stretchPercent: Number(plan?.stretchPercent ?? (plan?.fabric === 'jersey' ? 30 : plan?.fabric === 'woven_stretch' ? 12 : 0)),
          fit: plan?.fit || 'regular',
          skirtStyle: plan?.skirtStyle || 'aline',
          lengthPreset: inferLengthPreset(plan?.lengthCm),
          hasPockets: Boolean(plan?.hasHipPocket || plan?.hasChestPocket || plan?.hasWeltPocket || plan?.hasKangarooPocket),
          hasBelt: Boolean(plan?.hasBelt),
          shapingType: plan?.shapingType || 'none',
          slitPosition: Number(plan?.slitLengthCm || 0) > 0 ? (plan?.slitPosition || 'back') : 'none',
          hasCape: Boolean(plan?.hasCape),
          hasLining: Boolean(plan?.hasLining || plan?.useTailoredDraft || plan?.isCorsetGown),
          isCorsetGown: Boolean(plan?.isCorsetGown),
          corsetPanels: Number(plan?.corsetPanels || 8),
          backClosureType: plan?.backClosureType || 'lacing',
          hasBoningChannels: plan?.hasBoningChannels !== false,
          skirtLayers: parsedLayers.length > 0 ? parsedLayers : ['lining', 'main'],
          skirtLayersCount: parsedLayers.length || 2,
          notes: autoNotes || nextPending.notes,
          markings: nextPending.markings.length > 0 ? nextPending.markings : buildSuggestedMarkings(plan),
          rawPlan: plan,
          ...reconcileTrainerFieldsFromPlan(plan),
        });
      } catch (err: any) {
        updateQueueItem(nextPending.id, {
          status: 'ready',
          errorMsg: err?.message || 'تعذر التحليل التلقائي، يمكنك التعبئة يدوياً',
        });
      } finally {
        await new Promise((r) => setTimeout(r, 1500));
        processingRef.current = false;
        if (!pausedRef.current) {
          setQueue((prev) => [...prev]);
        }
      }
    };

    run();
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
      setSaveError(null);
      try {
        const hasExistingImage = Boolean(item.imageFileId);
        let imageBase64: string | undefined;
        if (!hasExistingImage) {
          const resizedDataUrl = await resizeImageDataUrl(item.imageDataUrl, 768);
          const commaIdx = resizedDataUrl.indexOf(',');
          imageBase64 = commaIdx >= 0 ? resizedDataUrl.slice(commaIdx + 1) : resizedDataUrl;
        }

        const itemObj: DriveTrainingItem = {
          id: item.id,
          ...(item.imageFileId ? { imageFileId: item.imageFileId, fileId: item.imageFileId } : {}),
          ...(item.entryFolderId ? { entryFolderId: item.entryFolderId } : {}),
          createdAt: Date.now(),
          title: item.title.trim() || item.fileName,
          fileName: item.fileName,
          fileSize: item.fileSize,
          category: item.category,
          neckline: item.neckline,
          collarType: item.collarType,
          sleeveType: item.sleeveType,
          closure: item.closure,
          fabricSpecific: item.fabricSpecific,
          stretchPercent: item.stretchPercent,
          fit: item.fit,
          skirtStyle: item.skirtStyle,
          lengthPreset: normalizeLengthPreset(item.lengthPreset),
          hasPockets: item.hasPockets,
          hasBelt: item.hasBelt,
          shapingType: item.shapingType,
          slitPosition: item.slitPosition,
          hasCape: item.hasCape,
          hasLining: item.hasLining,
          hasEmbroidery: Boolean(item.hasEmbroidery),
          hasLace: Boolean(item.hasLace),
          hasBeading: Boolean(item.hasBeading),
          hasLacing: Boolean(item.hasLacing),
          hasLayers: Boolean(item.hasLayers),
          isCorsetGown: item.isCorsetGown,
          corsetPanels: item.corsetPanels,
          backClosureType: item.backClosureType,
          hasBoningChannels: item.hasBoningChannels,
          skirtLayers: item.skirtLayers,
          skirtLayersCount: item.skirtLayers.length,
          notes: item.notes,
          summary: buildSummaryText(item),
          markings: item.markings,
        };

        const annDataUrl = await renderAnnotatedImageBase64(item.imageDataUrl, item.markings, {
          title: itemObj.title,
          lines: buildAnnotatedInfoLines(itemObj),
          notes: item.notes,
        });
        const annComma = annDataUrl.indexOf(',');
        const annotatedImageBase64 = annComma >= 0 ? annDataUrl.slice(annComma + 1) : annDataUrl;
        if (!annotatedImageBase64 || annotatedImageBase64.length < 200) {
          throw new Error('تعذر توليد الصورة المعدّلة (bearbeitet.jpg) — حاول مرة أخرى.');
        }

        const payload = hasExistingImage
          ? {
              item: itemObj,
              ...itemObj,
              annotatedImageBase64,
            }
          : {
              item: itemObj,
              ...itemObj,
              imageBase64,
              mimeType: 'image/jpeg',
              annotatedImageBase64,
            };

        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 30000);
        let res: Response;
        try {
          res = await fetch('/api/training/save', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
            signal: controller.signal,
          });
        } finally {
          clearTimeout(timeoutId);
        }
        const savedData = await res.json().catch(() => ({}));
        if (!res.ok || savedData?.ok !== true) {
          throw new Error(savedData?.error || 'تعذر الحفظ في Google Drive');
        }
        const savedImageFileId =
          savedData?.item?.imageFileId ||
          savedData?.imageFileId ||
          savedData?.item?.fileId ||
          savedData?.fileId ||
          item.imageFileId;
        const savedAnnotatedFileId =
          savedData?.item?.annotatedFileId || savedData?.annotatedFileId || itemObj.annotatedFileId;

        const savedItem: DriveTrainingItem = {
          ...itemObj,
          ...(savedData?.item || {}),
          id: savedData?.item?.id || savedData?.id || itemObj.id,
          updatedAt: Date.now(),
          imageFileId: savedImageFileId,
          fileId: savedImageFileId,
          annotatedFileId: savedAnnotatedFileId,
          imageUrl:
            savedData?.item?.imageUrl ||
            (savedImageFileId ? `/api/training/image/${encodeURIComponent(savedImageFileId)}` : ''),
          annotatedImageUrl:
            savedData?.item?.annotatedImageUrl ||
            (savedAnnotatedFileId ? `/api/training/image/${encodeURIComponent(savedAnnotatedFileId)}` : ''),
        };

        setDriveItems((prev) => {
          const filtered = prev.filter((d) => d.id !== savedItem.id);
          return [savedItem, ...filtered];
        });
        if (Number.isFinite(Number(savedData?.total))) {
          setDriveCount(Number(savedData.total));
        } else {
          fetchDriveList();
        }

        updateQueueItem(item.id, {
          status: 'saved',
          errorMsg: undefined,
          imageFileId: savedImageFileId,
        });
        setSaveError(null);
        showToast(`تم حفظ "${itemObj.title}" في Google Drive ✅`);
        advanceToNext(item.id);
      } catch (err: any) {
        const msg =
          err?.name === 'AbortError'
            ? 'انتهت مهلة الحفظ (30 ثانية) — تحقق من الاتصال وحاول مرة أخرى'
            : err?.message || 'تعذر الحفظ في Google Drive';
        setSaveError(msg);
        showToast(msg);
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

  // Keyboard shortcuts in Workshop tab: NEVER trigger when focus is inside INPUT, TEXTAREA, SELECT, or contentEditable
  useEffect(() => {
    if (tab !== 'workshop') return;
    const onKeyDown = (e: KeyboardEvent) => {
      const active = document.activeElement as HTMLElement | null;
      const target = e.target as HTMLElement | null;
      const isFormControl = (el: HTMLElement | null) =>
        Boolean(
          el &&
            (el.tagName === 'INPUT' ||
              el.tagName === 'TEXTAREA' ||
              el.tagName === 'SELECT' ||
              el.isContentEditable),
        );
      if (isFormControl(active) || isFormControl(target)) return;

      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        if (queue.length === 0) return;
        e.preventDefault();
        const curIdx = queue.findIndex((q) => q.id === selectedId);
        const nextIdx =
          e.key === 'ArrowDown'
            ? (curIdx + 1) % queue.length
            : (curIdx - 1 + queue.length) % queue.length;
        setSelectedId(queue[nextIdx].id);
      } else if (e.key === 'Delete') {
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
      const delData = await res.json().catch(() => ({}));
      setDriveItems((prev) => prev.filter((it) => it.id !== id));
      if (Number.isFinite(Number(delData?.total))) {
        setDriveCount(Number(delData.total));
      } else {
        fetchDriveList();
      }
      if (editingDriveItem?.id === id) setEditingDriveItem(null);
      showToast('تم حذف المثال من Google Drive');
    } catch {
      showToast('تعذر حذف المثال');
    }
  };

  const handleUpdateDriveItem = async () => {
    if (!editingDriveItem) return;
    try {
      const origImgSrc = getDriveItemImageUrl(editingDriveItem);
      let annotatedImageBase64: string | undefined;
      if (origImgSrc) {
        const annDataUrl = await renderAnnotatedImageBase64(origImgSrc, editingDriveItem.markings || [], {
          title: editingDriveItem.title,
          lines: buildAnnotatedInfoLines(editingDriveItem),
          notes: editingDriveItem.notes,
        });
        const annComma = annDataUrl.indexOf(',');
        annotatedImageBase64 = annComma >= 0 ? annDataUrl.slice(annComma + 1) : annDataUrl;
        if (!annotatedImageBase64 || annotatedImageBase64.length < 200) {
          throw new Error('تعذر توليد الصورة المعدّلة (bearbeitet.jpg)');
        }
      }

      const updatedItem: DriveTrainingItem = {
        ...editingDriveItem,
        updatedAt: Date.now(),
      };
      const res = await fetch('/api/training/save', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          item: updatedItem,
          ...updatedItem,
          ...(annotatedImageBase64 ? { annotatedImageBase64 } : {}),
        }),
      });
      const savedData = await res.json().catch(() => ({}));
      if (!res.ok || savedData?.ok !== true) throw new Error(savedData?.error || 'فشل التحديث');
      showToast('تم تحديث بيانات المثال والصورة المشروحة ✅');
      setEditingDriveItem(null);
      fetchDriveList();
    } catch (err: any) {
      showToast(err?.message || 'تعذر تحديث المثال');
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
    <div
      className="h-[100dvh] w-full overflow-y-auto overflow-x-hidden bg-slate-50 text-slate-900 flex flex-col pb-12"
      style={{ paddingBottom: 'max(3rem, env(safe-area-inset-bottom, 0px))' }}
      dir="rtl"
    >
      {/* Top Bar */}
      <header className="sticky top-0 z-30 bg-white border-b border-slate-200 px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 shadow-xs">
        <div className="flex items-center gap-3 flex-wrap">
          <h1 className="text-base font-bold text-slate-900">ورشة تدريب الذكاء الاصطناعي · الكردي</h1>
          {driveConnected === true ? (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
              Google Drive متصل ✅ ({driveCount} مثال)
            </span>
          ) : driveConnected === false ? (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-rose-50 text-rose-700 border border-rose-300">
              ❌ Google Drive غير متصل{driveError ? `: ${driveError}` : ''}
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
              مكتبة Google Drive ({driveCount})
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
            {/* Column 1: Queue List / CAD Pattern Part Editor */}
            <section className="lg:col-span-3 bg-white border border-slate-200 rounded-xl p-3 flex flex-col gap-2 self-start overflow-x-hidden pb-4">
              <div className="flex items-center gap-1 pb-1.5 border-b border-slate-100">
                <button
                  type="button"
                  onClick={() => setRightColTab('queue')}
                  className={`flex-1 py-1 px-2 rounded-lg text-[11px] font-bold transition-colors cursor-pointer ${
                    rightColTab === 'queue'
                      ? 'bg-indigo-600 text-white'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  قائمة الصور ({queue.length})
                </button>
                <button
                  type="button"
                  onClick={() => setRightColTab('cad')}
                  className={`flex-1 py-1 px-2 rounded-lg text-[11px] font-bold transition-colors cursor-pointer ${
                    rightColTab === 'cad'
                      ? 'bg-emerald-600 text-white'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  قطعة CAD
                </button>
              </div>

              {rightColTab === 'queue' ? (
                <>
                  {queue.length > 0 && (
                    <div className="flex justify-end">
                      <button
                        type="button"
                        onClick={() => {
                          setQueue([]);
                          setSelectedId(null);
                          setActiveMarking(null);
                        }}
                        className="text-[11px] text-rose-600 hover:underline cursor-pointer"
                      >
                        تفريغ الطابور
                      </button>
                    </div>
                  )}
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
                </>
              ) : selectedItem ? (
                <CadPartPanel
                  selectedMarking={activeMarking}
                  allMarkings={selectedItem.markings}
                  sourceEntryId={selectedItem.driveItemId || selectedItem.id}
                  sourceTitle={selectedItem.title || selectedItem.fileName}
                  onSavedPartsChange={setSavedPartsForEntry}
                  entryContext={{
                    fabricSpecific: selectedItem.fabricSpecific,
                    stretchPercent: selectedItem.stretchPercent,
                    fit: selectedItem.fit,
                    collarType: selectedItem.collarType,
                    sleeveType: selectedItem.sleeveType,
                    neckline: selectedItem.neckline,
                    skirtStyle: selectedItem.skirtStyle,
                    lengthPreset: selectedItem.lengthPreset,
                    isCorsetGown: selectedItem.isCorsetGown,
                    corsetPanels: selectedItem.corsetPanels,
                    slitPosition: selectedItem.slitPosition,
                    shapingType: selectedItem.shapingType,
                  }}
                  driveConnected={Boolean(driveConnected)}
                  analysisHints={selectedItem.rawPlan?.constructionHints}
                />
              ) : (
                <div className="text-xs text-slate-400 text-center py-12">
                  اختر صورة وحدد مربعاً على الصورة لفتح قطعة CAD
                </div>
              )}
            </section>

            {/* Column 2: Center PhotoAnnotator */}
            <section className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-3 flex flex-col gap-2">
              <div className="flex items-center justify-between gap-2 pb-1 border-b border-slate-100">
                <h2 className="text-xs font-bold text-slate-700">تحديد التفاصيل على الصورة</h2>
                <div className="flex items-center gap-2 min-w-0">
                  {activeMarking && (
                    <button
                      type="button"
                      onClick={() => setRightColTab('cad')}
                      className="px-2 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-emerald-700 hover:bg-emerald-100 text-[10px] font-semibold shrink-0 cursor-pointer"
                    >
                      فتح كقطعة CAD
                    </button>
                  )}
                  {selectedItem && (
                    <span className="text-[11px] text-slate-500 truncate max-w-[160px]">
                      {selectedItem.fileName}
                    </span>
                  )}
                </div>
              </div>
              {selectedItem ? (
                <div className="space-y-2">
                  <ImageCheckBanner
                    imageDataUrl={selectedItem.imageDataUrl}
                    onCropped={({ dataUrl }) => {
                      updateQueueItem(selectedItem.id, {
                        imageDataUrl: dataUrl,
                        markings: [],
                      });
                    }}
                  />
                  <div className="space-y-1">
                    <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-[11px]">
                      <button
                        type="button"
                        onClick={() => setInputMode('photo')}
                        className={`px-2.5 py-1 rounded-md font-medium transition-colors cursor-pointer ${
                          inputMode === 'photo'
                            ? 'bg-sky-600 text-white'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        📷 صورة حقيقية
                      </button>
                      <button
                        type="button"
                        onClick={() => setInputMode('sketch')}
                        className={`px-2.5 py-1 rounded-md font-medium transition-colors cursor-pointer ${
                          inputMode === 'sketch'
                            ? 'bg-sky-600 text-white'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        ✏️ رسم / اسكتش
                      </button>
                    </div>
                    {inputMode === 'sketch' && (
                      <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1">
                        في وضع الرسم اليدوي تقرأ الأداة الخطوط والتفاصيل فقط — يُرجى تحديد نوع القماش والمطاطية يدوياً.
                      </p>
                    )}
                  </div>
                  {selectedItem.markings.some((m) => m.id.startsWith('ai_')) && (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-[11px] text-amber-900">
                      <span className="font-semibold">
                        ⚠️ مربعات مقترحة — يرجى تعديلها أو حذفها قبل الحفظ
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          updateQueueItem(selectedItem.id, {
                            markings: selectedItem.markings.filter((m) => !m.id.startsWith('ai_')),
                          })
                        }
                        className="px-2 py-0.5 rounded-md border border-amber-400 bg-white hover:bg-amber-100 text-amber-900 font-semibold text-[10px] cursor-pointer"
                      >
                        حذف المربعات المقترحة
                      </button>
                    </div>
                  )}
                  <PhotoAnnotator
                    imageUrl={selectedItem.imageDataUrl}
                    markings={selectedItem.markings}
                    onChange={(next) => updateQueueItem(selectedItem.id, { markings: next })}
                    onSelectMarking={(mk) => {
                      setActiveMarking(mk);
                      if (mk) setRightColTab('cad');
                    }}
                  />
                  {/* Optional extra angles for AI analysis only (does not alter Drive storage format) */}
                  <div className="rounded-lg border border-slate-200 bg-slate-50/80 p-2 space-y-1.5 text-[11px]">
                    <div className="flex flex-wrap items-center gap-2">
                      <label className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 font-medium cursor-pointer">
                        <span>+ صورة الظهر (اختياري)</span>
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (!f) return;
                            const r = new FileReader();
                            r.onload = () => setExtraBackUrl(String(r.result || ''));
                            r.readAsDataURL(f);
                            e.target.value = '';
                          }}
                        />
                      </label>
                      <label className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 font-medium cursor-pointer">
                        <span>+ صورة قريبة للقماش (اختياري)</span>
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (!f) return;
                            const r = new FileReader();
                            r.onload = () => setExtraFabricUrl(String(r.result || ''));
                            r.readAsDataURL(f);
                            e.target.value = '';
                          }}
                        />
                      </label>
                      {lastAnalyzedViews.length > 0 && (
                        <span className="text-[10px] text-sky-700 bg-sky-50 border border-sky-200 px-2 py-0.5 rounded-full">
                          تم التحليل من: {lastAnalyzedViews.join(' + ')}
                        </span>
                      )}
                      {lastUsedCorrections && lastUsedCorrections.count > 0 && (
                        <span className="text-[10px] text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full">
                          {formatUsedCorrectionsAr(lastUsedCorrections.count)}
                          {lastUsedCorrections.topics.length > 0 ? ` (${lastUsedCorrections.topics.join(' / ')})` : ''}
                        </span>
                      )}
                      {(selectedItem.rawPlan as any)?.secondPassRan && (
                        <span className="text-[10px] text-indigo-700 bg-indigo-50 border border-indigo-200 px-2 py-0.5 rounded-full">
                          🔍 تمت مراجعة ثانية تلقائية للتفاصيل غير الواضحة
                          {(selectedItem.rawPlan as any)?.secondPassSummaryAr
                            ? ` — ${(selectedItem.rawPlan as any).secondPassSummaryAr}`
                            : ''}
                        </span>
                      )}
                    </div>
                    {(extraBackUrl || extraFabricUrl) && (
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        {extraBackUrl && (
                          <div className="relative inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white p-1 pe-6">
                            <img src={extraBackUrl} alt="الظهر" className="w-9 h-9 rounded object-cover" />
                            <span className="text-[10px] font-medium text-slate-700">الظهر</span>
                            <button
                              type="button"
                              onClick={() => setExtraBackUrl('')}
                              className="absolute top-0.5 end-1 text-rose-600 hover:text-rose-800 font-bold cursor-pointer"
                              aria-label="إزالة صورة الظهر"
                            >
                              ×
                            </button>
                          </div>
                        )}
                        {extraFabricUrl && (
                          <div className="relative inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white p-1 pe-6">
                            <img src={extraFabricUrl} alt="تفصيل القماش" className="w-9 h-9 rounded object-cover" />
                            <span className="text-[10px] font-medium text-slate-700">تفصيل القماش</span>
                            <button
                              type="button"
                              onClick={() => setExtraFabricUrl('')}
                              className="absolute top-0.5 end-1 text-rose-600 hover:text-rose-800 font-bold cursor-pointer"
                              aria-label="إزالة صورة القماش"
                            >
                              ×
                            </button>
                          </div>
                        )}
                      </div>
                    )}
                    <p className="text-[10px] text-slate-500">
                      تُستخدم الصور الإضافية لتحسين تحليل الذكاء الاصطناعي فقط ولا تغيّر ملفات Google Drive المحفوظة.
                    </p>
                  </div>
                </div>
              ) : (
                <div className="flex-1 flex items-center justify-center text-xs text-slate-400">
                  اختر صورة من القائمة لتعديل المربعات الملونة
                </div>
              )}
            </section>

            {/* Column 3: Right Compact Pre-filled Form + Live Technical Flat Sketch */}
            <section className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-3.5 flex flex-col gap-3 self-start pb-4">
              <div className="flex items-center justify-between pb-1 border-b border-slate-100">
                <h2 className="text-xs font-bold text-slate-700">بيانات المثال التدريبي</h2>
                <div className="flex items-center gap-2">
                  {selectedItem && (
                    <button
                      type="button"
                      onClick={() => setShowSketch((v) => !v)}
                      className="text-[11px] font-semibold text-indigo-600 hover:underline cursor-pointer"
                    >
                      {showSketch ? 'إخفاء الرسم التقني' : 'إظهار الرسم التقني'}
                    </button>
                  )}
                  {selectedItem && statusBadge(selectedItem.status)}
                </div>
              </div>

              {selectedItem ? (
                <>
                  {selectedItem.status === 'processing' && (
                    <div className="text-[11px] text-sky-800 bg-sky-50 border border-sky-200 rounded-lg px-2.5 py-1.5 font-medium">
                      ⏳ جاري التحليل بالذكاء الاصطناعي وتعبئة الحقول...
                    </div>
                  )}
                  {selectedItem.status !== 'processing' && !selectedItem.errorMsg && (
                    <div className={`text-[11px] rounded-lg px-2.5 py-1.5 font-medium flex items-center justify-between gap-2 border ${
                      selectedItem.rawPlan
                        ? 'text-emerald-800 bg-emerald-50 border-emerald-200'
                        : 'text-indigo-800 bg-indigo-50 border-indigo-200'
                    }`}>
                      <span>
                        {selectedItem.rawPlan
                          ? '✓ تم تحديث التحليل بالذكاء الاصطناعي'
                          : 'يمكنك تحليل الصورة تلقائياً بالذكاء الاصطناعي'}
                      </span>
                      <button
                        type="button"
                        onClick={() => updateQueueItem(selectedItem.id, { status: 'pending', errorMsg: undefined })}
                        className="px-2.5 py-1 rounded-md bg-indigo-600 hover:bg-indigo-700 text-white text-[10px] font-semibold cursor-pointer shrink-0"
                      >
                        🔄 إعادة التحليل بالذكاء الاصطناعي
                      </button>
                    </div>
                  )}
                  {selectedItem.errorMsg && (
                    <div className="text-[11px] text-rose-800 bg-rose-50 border border-rose-200 rounded-lg px-2.5 py-1.5 flex items-center justify-between gap-2">
                      <span>✕ {selectedItem.errorMsg}</span>
                      <button
                        type="button"
                        onClick={() => updateQueueItem(selectedItem.id, { status: 'pending', errorMsg: undefined })}
                        className="px-2.5 py-1 rounded-md bg-rose-600 text-white hover:bg-rose-700 text-[10px] font-semibold cursor-pointer shrink-0"
                      >
                        🔄 إعادة التحليل بالذكاء الاصطناعي
                      </button>
                    </div>
                  )}

                  {(selectedItem.rawPlan?.multiPartSummary ||
                    (Array.isArray(selectedItem.rawPlan?.detectedComponents) && selectedItem.rawPlan.detectedComponents.length > 0) ||
                    (Array.isArray(selectedItem.rawPlan?.detectedViews) && selectedItem.rawPlan.detectedViews.length > 1)) && (
                    <div className="text-[11px] text-sky-900 bg-sky-50 border border-sky-200 rounded-lg px-2.5 py-1.5 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5 font-semibold">
                        <span>تفكيك التصميم:</span>
                        {Array.isArray(selectedItem.rawPlan?.detectedViews) && selectedItem.rawPlan.detectedViews.length > 1 && (
                          <span className="px-1.5 py-0.5 rounded bg-sky-100 text-[10px]">
                            {selectedItem.rawPlan.detectedViews.length} مناظر
                          </span>
                        )}
                      </div>
                      {selectedItem.rawPlan?.multiPartSummary && (
                        <div>{selectedItem.rawPlan.multiPartSummary}</div>
                      )}
                      {Array.isArray(selectedItem.rawPlan?.detectedComponents) && selectedItem.rawPlan.detectedComponents.length > 0 && (
                        <div className="flex flex-wrap gap-1">
                          {selectedItem.rawPlan.detectedComponents.map((comp: any, idx: number) => (
                            <span
                              key={idx}
                              className="px-1.5 py-0.5 rounded bg-white border border-sky-200 text-[10px] text-slate-800"
                            >
                              {comp.nameAr}
                              {comp.isRemovable ? ' (قابل للفصل)' : ''}
                              {comp.needsSeparatePattern ? ' · باترون منفصل' : ''}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {(selectedItem.rawPlan?.confidence ||
                    (Array.isArray(selectedItem.rawPlan?.qualityWarningsAr) && selectedItem.rawPlan.qualityWarningsAr.length > 0) ||
                    (Array.isArray(selectedItem.rawPlan?.clarifyingQuestionsAr) && selectedItem.rawPlan.clarifyingQuestionsAr.length > 0) ||
                    (Array.isArray(selectedItem.rawPlan?.suggestedSlots) && selectedItem.rawPlan.suggestedSlots.length > 0)) && (
                    <div className="space-y-1.5 text-[11px]">
                      <div className="flex flex-wrap items-center justify-between gap-1 text-[10px] text-slate-600 bg-slate-50 border border-slate-200 rounded-lg px-2 py-1">
                        <span>تقدير من الصورة — يُرجى مراجعة التفاصيل قبل الحفظ</span>
                        {selectedItem.rawPlan?.confidence?.overall && (
                          <span className={`px-1.5 py-0.5 rounded font-bold ${
                            selectedItem.rawPlan.confidence.overall === 'high'
                              ? 'bg-emerald-100 text-emerald-800'
                              : selectedItem.rawPlan.confidence.overall === 'low'
                                ? 'bg-rose-100 text-rose-800'
                                : 'bg-amber-100 text-amber-800'
                          }`}>
                            {selectedItem.rawPlan.confidence.overall === 'high'
                              ? 'ثقة عالية'
                              : selectedItem.rawPlan.confidence.overall === 'low'
                                ? 'ثقة منخفضة'
                                : 'ثقة متوسطة'}
                          </span>
                        )}
                      </div>

                      {Array.isArray(selectedItem.rawPlan?.qualityWarningsAr) && selectedItem.rawPlan.qualityWarningsAr.length > 0 && (
                        <div className="rounded-lg border border-amber-300 bg-amber-50 p-2 space-y-0.5 text-amber-900 text-[10px]">
                          <div className="font-bold">تنبيهات المراجعة التلقائية:</div>
                          {selectedItem.rawPlan.qualityWarningsAr.map((w: string, i: number) => (
                            <div key={i}>• {w}</div>
                          ))}
                        </div>
                      )}

                      {Array.isArray(selectedItem.rawPlan?.clarifyingQuestionsAr) && selectedItem.rawPlan.clarifyingQuestionsAr.length > 0 && (
                        <ClarifyingQuestionsPanel
                          compact
                          questionsAr={selectedItem.rawPlan.clarifyingQuestionsAr}
                          clarifyingItems={(selectedItem.rawPlan as any).clarifyingItems}
                          analysis={selectedItem.rawPlan}
                          onApplyAnswer={(patch, customNote) => {
                            const updatedPlan = recheckAfterAnswers(selectedItem.rawPlan || {}, patch, Boolean(extraBackUrl));
                            const nextNotes = customNote
                              ? [selectedItem.notes, customNote].filter(Boolean).join(' · ')
                              : selectedItem.notes;
                            updateQueueItem(selectedItem.id, {
                              rawPlan: updatedPlan as any,
                              ...(patch.suggestedClosure ? { closure: patch.suggestedClosure } : {}),
                              ...(patch.stretchPercent !== undefined ? { stretchPercent: patch.stretchPercent } : {}),
                              ...(patch.includeLining !== undefined ? { hasLining: patch.includeLining } : {}),
                              ...(patch.includeBoning !== undefined ? { hasBoningChannels: patch.includeBoning } : {}),
                              ...(customNote ? { notes: nextNotes } : {}),
                            });
                          }}
                        />
                      )}

                      {Array.isArray(selectedItem.rawPlan?.suggestedSlots) && selectedItem.rawPlan.suggestedSlots.length > 0 && (
                        <div className="flex flex-wrap gap-1">
                          {selectedItem.rawPlan.suggestedSlots.map((s: any, i: number) => (
                            <span
                              key={i}
                              className="px-1.5 py-0.5 rounded bg-white border border-slate-200 text-[10px] text-slate-700"
                              title={s?.reasonAr || ''}
                            >
                              {translateSlotLabelAr(s?.slot)}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {showSketch && (
                    selectedItem.category === 'set' || selectedItem.category === 'other' ? (
                      <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-[11px] text-slate-600">
                        {selectedItem.category === 'set'
                          ? '👚 + 👗 طقم (قطعتين: بلوزة + تنورة منفصلة) — الرسم التقني القياسي يخص القطعة الواحدة فقط.'
                          : '📐 تصنيف عام (أخرى) — اختر التصنيف الأدق (فستان / طقم / تنورة / قميص) لعرض الرسم التقني المطابق.'}
                      </div>
                    ) : (
                      <TechnicalFlatSketch plan={buildPlanFromQueueItem(selectedItem)} lang="ar" />
                    )
                  )}

                  <div className="grid grid-cols-2 gap-2 text-xs">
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

                    {/* Group: القماش والمرونة */}
                    <div className="col-span-2 pt-1.5 border-t border-slate-100">
                      <div className="text-[11px] font-bold text-slate-500 mb-1.5">القماش والمرونة</div>
                      <div className="grid grid-cols-2 gap-2">
                        <label className="flex flex-col gap-1">
                          <span className="font-semibold text-slate-600">نوع القماش</span>
                          <select
                            value={selectedItem.fabricSpecific}
                            onChange={(e) => updateQueueItem(selectedItem.id, { fabricSpecific: e.target.value })}
                            className="rounded-lg border border-slate-200 px-2 py-1.5 text-xs bg-white"
                          >
                            {FABRICS.map((f) => (
                              <option key={f.value} value={f.value}>{f.label}</option>
                            ))}
                          </select>
                        </label>
                        <label className="flex flex-col gap-1">
                          <span className="font-semibold text-slate-600">المرونة ({selectedItem.stretchPercent}%)</span>
                          <input
                            type="range"
                            min={0}
                            max={50}
                            step={5}
                            value={selectedItem.stretchPercent}
                            onChange={(e) => updateQueueItem(selectedItem.id, { stretchPercent: Number(e.target.value) })}
                            className="accent-indigo-600 mt-1.5"
                          />
                        </label>
                      </div>
                    </div>

                    {/* Group: القصة والطول */}
                    <div className="col-span-2 pt-1.5 border-t border-slate-100">
                      <div className="text-[11px] font-bold text-slate-500 mb-1.5">القصة والطول</div>
                      <div className="grid grid-cols-3 gap-1.5">
                        <label className="flex flex-col gap-1">
                          <span className="font-semibold text-slate-600">القصة</span>
                          <select
                            value={selectedItem.fit}
                            onChange={(e) => updateQueueItem(selectedItem.id, { fit: e.target.value })}
                            className="rounded-lg border border-slate-200 px-1.5 py-1.5 text-[11px] bg-white"
                          >
                            {FITS.map((f) => (
                              <option key={f.value} value={f.value}>{f.label}</option>
                            ))}
                          </select>
                        </label>
                        <label className="flex flex-col gap-1">
                          <span className="font-semibold text-slate-600">التنورة</span>
                          <select
                            value={selectedItem.skirtStyle}
                            onChange={(e) => updateQueueItem(selectedItem.id, { skirtStyle: e.target.value })}
                            className="rounded-lg border border-slate-200 px-1.5 py-1.5 text-[11px] bg-white"
                          >
                            {SKIRT_STYLES.map((s) => (
                              <option key={s.value} value={s.value}>{s.label}</option>
                            ))}
                          </select>
                        </label>
                        <label className="flex flex-col gap-1">
                          <span className="font-semibold text-slate-600">الطول</span>
                          <select
                            value={selectedItem.lengthPreset}
                            onChange={(e) => updateQueueItem(selectedItem.id, { lengthPreset: e.target.value })}
                            className="rounded-lg border border-slate-200 px-1.5 py-1.5 text-[11px] bg-white"
                          >
                            {LENGTH_PRESETS.map((l) => (
                              <option key={l.value} value={l.value}>{l.label}</option>
                            ))}
                          </select>
                        </label>
                      </div>
                    </div>

                    {/* Group: تفاصيل سريعة */}
                    <div className="col-span-2 pt-1.5 border-t border-slate-100 space-y-2">
                      <div className="text-[11px] font-bold text-slate-500">تفاصيل سريعة</div>
                      <div className="grid grid-cols-2 gap-2">
                        <label className="flex flex-col gap-1">
                          <span className="font-semibold text-slate-600">التشكيل</span>
                          <select
                            value={selectedItem.shapingType}
                            onChange={(e) => updateQueueItem(selectedItem.id, { shapingType: e.target.value })}
                            className="rounded-lg border border-slate-200 px-2 py-1 text-[11px] bg-white"
                          >
                            {SHAPING_TYPES.map((s) => (
                              <option key={s.value} value={s.value}>{s.label}</option>
                            ))}
                          </select>
                        </label>
                        <label className="flex flex-col gap-1">
                          <span className="font-semibold text-slate-600">الفتحة / الشق</span>
                          <select
                            value={selectedItem.slitPosition}
                            onChange={(e) => updateQueueItem(selectedItem.id, { slitPosition: e.target.value })}
                            className="rounded-lg border border-slate-200 px-2 py-1 text-[11px] bg-white"
                          >
                            {SLIT_POSITIONS.map((s) => (
                              <option key={s.value} value={s.value}>{s.label}</option>
                            ))}
                          </select>
                        </label>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {(
                          [
                            { key: 'hasPockets', label: 'جيوب' },
                            { key: 'hasBelt', label: 'حزام' },
                            { key: 'hasCape', label: 'كاب' },
                            { key: 'hasLining', label: 'بطانة' },
                            { key: 'hasEmbroidery', label: 'تطريز' },
                            { key: 'hasLace', label: 'دانتيل' },
                            { key: 'hasBeading', label: 'خرز / ترتر' },
                            { key: 'hasLacing', label: 'رباط' },
                            { key: 'hasLayers', label: 'طبقات' },
                          ] as const
                        ).map((t) => {
                          const active = Boolean(selectedItem[t.key]);
                          return (
                            <button
                              key={t.key}
                              type="button"
                              onClick={() => updateQueueItem(selectedItem.id, { [t.key]: !active } as any)}
                              className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border cursor-pointer transition-colors ${
                                active
                                  ? 'bg-indigo-600 text-white border-indigo-600'
                                  : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                              }`}
                            >
                              {active ? '✓ ' : '+ '}{t.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Corset Gown Section */}
                    <label className="col-span-2 flex items-center gap-2 pt-1.5 border-t border-slate-100 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={selectedItem.isCorsetGown}
                        onChange={(e) => updateQueueItem(selectedItem.id, { isCorsetGown: e.target.checked })}
                        className="rounded accent-indigo-600"
                      />
                      <span className="font-semibold text-slate-700">فستان زفاف / سهرة بكورسيه وطبقات</span>
                    </label>

                    {selectedItem.isCorsetGown && (
                      <div className="col-span-2 rounded-lg border border-indigo-200 bg-indigo-50/40 p-2.5 space-y-2">
                        <div className="grid grid-cols-2 gap-2">
                          <label className="flex flex-col gap-1">
                            <span className="font-semibold text-slate-600">ألواح الكورسيه</span>
                            <select
                              value={selectedItem.corsetPanels}
                              onChange={(e) => updateQueueItem(selectedItem.id, { corsetPanels: Number(e.target.value) })}
                              className="rounded-lg border border-slate-200 px-2 py-1 text-[11px] bg-white"
                            >
                              <option value={6}>6 ألواح</option>
                              <option value={8}>8 ألواح</option>
                              <option value={10}>10 ألواح</option>
                            </select>
                          </label>
                          <label className="flex flex-col gap-1">
                            <span className="font-semibold text-slate-600">إغلاق الظهر</span>
                            <select
                              value={selectedItem.backClosureType}
                              onChange={(e) => updateQueueItem(selectedItem.id, { backClosureType: e.target.value })}
                              className="rounded-lg border border-slate-200 px-2 py-1 text-[11px] bg-white"
                            >
                              <option value="lacing">رباط كورسيه</option>
                              <option value="invisible_zipper">سحاب مخفي</option>
                              <option value="button_loops">عراوي أزرار</option>
                            </select>
                          </label>
                        </div>
                        <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-700 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={selectedItem.hasBoningChannels}
                            onChange={(e) => updateQueueItem(selectedItem.id, { hasBoningChannels: e.target.checked })}
                            className="accent-indigo-600"
                          />
                          <span>قنوات أسلاك دعامات (Boning)</span>
                        </label>
                        <div className="flex flex-wrap gap-1.5">
                          {SKIRT_LAYER_OPTIONS.map((layer) => {
                            const active = selectedItem.skirtLayers.includes(layer.value);
                            return (
                              <button
                                key={layer.value}
                                type="button"
                                onClick={() => {
                                  const next = active
                                    ? selectedItem.skirtLayers.filter((x) => x !== layer.value)
                                    : [...selectedItem.skirtLayers, layer.value];
                                  updateQueueItem(selectedItem.id, {
                                    skirtLayers: next,
                                    skirtLayersCount: next.length,
                                  });
                                }}
                                className={`px-2 py-0.5 rounded-md text-[11px] font-semibold border cursor-pointer ${
                                  active
                                    ? 'bg-emerald-600 text-white border-emerald-600'
                                    : 'bg-white text-slate-600 border-slate-200'
                                }`}
                              >
                                {active ? '✓ ' : '+ '}{layer.label}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    <label className="col-span-2 flex flex-col gap-1">
                      <span className="font-semibold text-slate-600">ملاحظات تفصيلية للذكاء الاصطناعي</span>
                      <textarea
                        rows={4}
                        value={selectedItem.notes}
                        onChange={(e) => updateQueueItem(selectedItem.id, { notes: e.target.value })}
                        placeholder="أضف أي ملاحظة مهمة حول القصة أو القماش..."
                        className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs min-h-[96px] resize-y"
                      />
                    </label>
                  </div>

                  <div className="border-t border-slate-200 pt-3 pb-1 mt-1 flex flex-col gap-2">
                    {(() => {
                      const entryId = selectedItem.driveItemId || selectedItem.id;
                      let localParts: SavedPatternPart[] = [];
                      try {
                        const raw = localStorage.getItem('alkurdi_pattern_parts_v1');
                        const parsed = raw ? JSON.parse(raw) : [];
                        if (Array.isArray(parsed)) {
                          localParts = parsed.filter((p: any) => !entryId || p?.sourceEntryId === entryId);
                        }
                      } catch (err) {
                        console.warn('[TrainerApp] failed reading local CAD parts:', err);
                      }
                      const combinedParts = savedPartsForEntry.length > 0 ? savedPartsForEntry : localParts;
                      const savedSlots = new Set(combinedParts.map((sp) => sp.slot));
                      const savedLabels = new Set(combinedParts.map((sp) => String(sp.sourceLabelAr || '').trim()));
                      const seen = new Set<string>();
                      const missingLabels: string[] = [];
                      for (const mk of selectedItem.markings || []) {
                        const lbl = String(mk.label || '').trim();
                        if (!lbl) continue;
                        const mkSlot = mapLabelToPatternSlot(lbl);
                        const key = `${mkSlot}::${lbl}`;
                        if (seen.has(key)) continue;
                        seen.add(key);
                        if (!savedSlots.has(mkSlot) && !savedLabels.has(lbl)) {
                          missingLabels.push(lbl);
                        }
                      }
                      if (missingLabels.length === 0) return null;
                      return (
                        <div className="rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-[11px] text-amber-900 flex items-start justify-between gap-2">
                          <span>
                            💡 لم تُحفظ بعد {missingLabels.length}{' '}
                            {missingLabels.length === 1 ? 'قطعة محددة' : 'أجزاء محددة'} في مكتبة الأجزاء ({missingLabels.join('، ')}).
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              setRightColTab('cad');
                              if (!activeMarking && selectedItem.markings.length > 0) {
                                setActiveMarking(selectedItem.markings[0]);
                              }
                            }}
                            className="text-[10px] font-bold text-indigo-700 hover:underline shrink-0 cursor-pointer"
                          >
                            حفظ الأجزاء
                          </button>
                        </div>
                      );
                    })()}
                    {saveError && (
                      <div className="rounded-lg border border-rose-300 bg-rose-50 px-2.5 py-1.5 text-[11px] font-semibold text-rose-700 flex items-center justify-between gap-2">
                        <span>❌ {saveError}</span>
                        <button
                          type="button"
                          onClick={() => setSaveError(null)}
                          className="text-rose-500 hover:text-rose-800 font-bold cursor-pointer shrink-0"
                        >
                          ✕
                        </button>
                      </div>
                    )}
                    <button
                      type="button"
                      disabled={savingId !== null}
                      onClick={() => handleSaveToDrive(selectedItem)}
                      className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-sm font-bold shadow-sm transition-colors cursor-pointer"
                    >
                      {savingId !== null ? 'جاري الحفظ في Drive...' : 'حفظ في Drive والتالي (Enter) ✅'}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSkipItem(selectedItem)}
                      className="w-full py-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 text-xs font-semibold cursor-pointer"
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
        <main className="flex-1 p-3 sm:p-4 flex flex-col gap-3 sm:gap-4 max-w-[1600px] w-full mx-auto">
          {/* Sub-tabs: Training Examples vs Saved CAD Parts (bausteine) */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex items-center rounded-xl border border-slate-200 bg-white p-1 shadow-2xs">
              <button
                type="button"
                onClick={() => setLibrarySubTab('examples')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                  librarySubTab === 'examples'
                    ? 'bg-slate-900 text-white shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                📸 أمثلة التدريب ({driveItems.length})
              </button>
              <button
                type="button"
                onClick={() => {
                  setLibrarySubTab('parts');
                  fetchDriveParts();
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                  librarySubTab === 'parts'
                    ? 'bg-indigo-600 text-white shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                🧩 مكتبة الأجزاء CAD ({driveParts.length})
              </button>
            </div>
          </div>

          {librarySubTab === 'parts' ? (
            <>
              <div className="bg-white border border-slate-200 rounded-xl p-3 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 flex-wrap flex-1">
                  <input
                    type="text"
                    value={partsSearch}
                    onChange={(e) => setPartsSearch(e.target.value)}
                    placeholder="بحث باسم القطعة أو الموديل..."
                    className="w-full sm:w-64 rounded-lg border border-slate-200 px-3 py-1.5 text-xs"
                  />
                  <select
                    value={partsSlotFilter}
                    onChange={(e) => setPartsSlotFilter(e.target.value)}
                    className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs bg-white"
                  >
                    <option value="all">جميع الأجزاء ({driveParts.length})</option>
                    {PATTERN_SLOT_META.map((m) => {
                      const cnt = driveParts.filter((p) => p.slot === m.slot).length;
                      return (
                        <option key={m.slot} value={m.slot}>
                          {m.labelAr} ({cnt})
                        </option>
                      );
                    })}
                  </select>
                  <button
                    type="button"
                    onClick={fetchDriveParts}
                    className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold hover:bg-slate-50 cursor-pointer"
                  >
                    تحديث الأجزاء
                  </button>
                </div>
              </div>

              {partsError && (
                <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                  {partsError}
                </div>
              )}

              {loadingParts ? (
                <div className="text-center py-16 text-sm text-slate-500">جاري تحميل مكتبة الأجزاء (CAD)...</div>
              ) : (() => {
                const q = partsSearch.trim().toLowerCase();
                const filteredParts = driveParts.filter((p) => {
                  if (partsSlotFilter !== 'all' && p.slot !== partsSlotFilter) return false;
                  if (!q) return true;
                  return (
                    String(p.nameAr || '').toLowerCase().includes(q) ||
                    String(p.sourceTitle || '').toLowerCase().includes(q) ||
                    String(getSlotLabelAr(p.slot)).toLowerCase().includes(q)
                  );
                });
                if (filteredParts.length === 0) {
                  return (
                    <div className="text-center py-16 text-sm text-slate-400">
                      لا توجد أجزاء CAD محفوظة حالياً — احفظ الأجزاء من تبويب «قطعة CAD» في ورشة التدريب.
                    </div>
                  );
                }
                return (
                  <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3">
                    {filteredParts.map((part) => (
                      <div
                        key={part.id}
                        className="bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col shadow-2xs"
                      >
                        <div className="aspect-[4/3] bg-slate-50 relative flex items-center justify-center p-3 border-b border-slate-100">
                          {part.geometry?.svgPath ? (
                            <svg
                              viewBox={`0 0 ${Math.max(10, (part.geometry.widthCm || 20) + 4)} ${Math.max(10, (part.geometry.heightCm || 20) + 4)}`}
                              className="w-full h-full max-h-36"
                            >
                              <g transform="translate(2,2)">
                                <path
                                  d={part.geometry.svgPath}
                                  fill={`${part.color || '#0284c7'}22`}
                                  stroke={part.color || '#0284c7'}
                                  strokeWidth="0.7"
                                />
                              </g>
                            </svg>
                          ) : (
                            <span className="text-xs text-slate-400">معاينة CAD</span>
                          )}
                          <span
                            className="absolute top-2 right-2 px-2 py-0.5 rounded-full text-[10px] font-bold text-white"
                            style={{ backgroundColor: part.color || '#0284c7' }}
                          >
                            {getSlotLabelAr(part.slot)}
                          </span>
                          <span
                            className={`absolute top-2 left-2 px-1.5 py-0.5 rounded text-[9px] font-bold ${
                              part.verified
                                ? 'bg-emerald-100 text-emerald-800'
                                : 'bg-amber-100 text-amber-800'
                            }`}
                          >
                            {part.verified ? 'مُراجعة ✓' : 'مسودة'}
                          </span>
                        </div>
                        <div className="p-2.5 flex flex-col gap-1 flex-1">
                          <div className="text-xs font-bold text-slate-800 truncate">{part.nameAr}</div>
                          {part.sourceTitle && (
                            <div className="text-[11px] text-slate-500 truncate">من: {part.sourceTitle}</div>
                          )}
                          <div className="text-[10px] text-slate-500 flex flex-wrap gap-1.5 mt-0.5">
                            <span className="font-mono" dir="ltr">
                              {part.geometry?.widthCm || 0} × {part.geometry?.heightCm || 0} cm
                            </span>
                            {part.fabricBadge?.fabricNameAr && (
                              <span className="px-1.5 py-0.2 rounded bg-slate-100 text-slate-700">
                                {part.fabricBadge.fabricNameAr}
                              </span>
                            )}
                          </div>
                          <div className="mt-auto pt-2 flex items-center justify-between gap-2 border-t border-slate-100">
                            <a
                              href="/"
                              className="text-[11px] font-semibold text-indigo-600 hover:underline"
                            >
                              استخدام في المُجمّع
                            </a>
                            <button
                              type="button"
                              onClick={() => handleDeleteDrivePart(part.id)}
                              className="text-[11px] font-semibold text-rose-600 hover:underline cursor-pointer"
                            >
                              حذف
                            </button>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                );
              })()}
            </>
          ) : (
            <>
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
              {filteredDriveItems.map((item) => {
                const imgSrc = getDriveCardImageUrl(item);
                const showImg = Boolean(imgSrc) && !failedImgIds.has(item.id);
                return (
                  <div
                    key={item.id}
                    className="bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col shadow-2xs"
                  >
                    <div className="aspect-[4/3] bg-slate-100 relative overflow-hidden">
                      {showImg ? (
                        <img
                          src={imgSrc}
                          alt={item.title}
                          loading="lazy"
                          onError={() =>
                            setFailedImgIds((prev) => {
                              const next = new Set(prev);
                              next.add(item.id);
                              return next;
                            })
                          }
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
                          onClick={() => {
                            const origUrl = getDriveItemImageUrl(item);
                            const qItem: QueueItem = {
                              id: item.id,
                              fileName: item.fileName || `${item.title || 'item'}.jpg`,
                              fileSize: Number(item.fileSize) || 0,
                              imageDataUrl: origUrl,
                              status: 'ready',
                              title: item.title || '',
                              category: item.category || 'dress',
                              neckline: item.neckline || 'crew',
                              collarType: item.collarType || 'none',
                              sleeveType: item.sleeveType || 'setIn',
                              closure: item.closure || 'pullover',
                              fabricSpecific: item.fabricSpecific || 'cotton',
                              stretchPercent: Number(item.stretchPercent) || 0,
                              fit: item.fit || 'regular',
                              skirtStyle: item.skirtStyle || 'aline',
                              lengthPreset: normalizeLengthPreset(item.lengthPreset),
                              hasPockets: Boolean(item.hasPockets),
                              hasBelt: Boolean(item.hasBelt),
                              shapingType: item.shapingType || 'none',
                              slitPosition: item.slitPosition || 'none',
                              hasCape: Boolean(item.hasCape),
                              hasLining: Boolean(item.hasLining),
                              hasEmbroidery: Boolean(item.hasEmbroidery),
                              hasLace: Boolean(item.hasLace),
                              hasBeading: Boolean(item.hasBeading),
                              hasLacing: Boolean(item.hasLacing),
                              hasLayers: Boolean(item.hasLayers),
                              isCorsetGown: Boolean(item.isCorsetGown),
                              corsetPanels: Number(item.corsetPanels) || 8,
                              backClosureType: item.backClosureType || 'lacing',
                              hasBoningChannels: item.hasBoningChannels !== false,
                              skirtLayers: Array.isArray(item.skirtLayers) && item.skirtLayers.length > 0 ? item.skirtLayers : ['lining', 'main'],
                              skirtLayersCount: Number(item.skirtLayersCount) || (Array.isArray(item.skirtLayers) ? item.skirtLayers.length : 2),
                              notes: item.notes || '',
                              markings: Array.isArray(item.markings) ? item.markings.map((m) => ({ ...m })) : [],
                              imageFileId: item.imageFileId || item.fileId,
                              entryFolderId: item.entryFolderId,
                              driveItemId: item.id,
                            };
                            setQueue((prev) => {
                              const exists = prev.some((x) => x.id === qItem.id);
                              return exists ? prev.map((x) => (x.id === qItem.id ? qItem : x)) : [qItem, ...prev];
                            });
                            setSelectedId(qItem.id);
                            setSaveError('');
                            setTab('workshop');
                          }}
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
                );
              })}
            </div>
          )}
            </>
          )}

          {/* Quick Edit Modal for Drive Item — loads clean ORIGINAL image into PhotoAnnotator */}
          {editingDriveItem && (() => {
            const editOrigImgSrc = getDriveItemImageUrl(editingDriveItem);
            return (
            <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
              <div className="bg-white rounded-2xl w-[calc(100vw-16px)] max-w-xl max-h-[90dvh] overflow-y-auto p-4 flex flex-col gap-3 shadow-xl">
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
                {editOrigImgSrc ? (
                  <PhotoAnnotator
                    imageUrl={editOrigImgSrc}
                    markings={editingDriveItem.markings || []}
                    onChange={(next) => setEditingDriveItem({ ...editingDriveItem, markings: next })}
                    compact
                  />
                ) : (
                  <div className="w-full h-32 rounded-xl bg-slate-100 border border-slate-200 flex items-center justify-center text-xs text-slate-400">
                    بدون صورة
                  </div>
                )}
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
            );
          })()}
        </main>
      )}
    </div>
  );
};

export default TrainerApp;
