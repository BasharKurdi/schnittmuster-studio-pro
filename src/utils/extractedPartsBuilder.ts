import type { ExtractedPatternPlan } from '../studio/photoPattern';
import {
  DEFAULT_BASE_MEASUREMENTS,
  PATTERN_SLOT_META,
  getSlotLabelAr,
  type BaseMeasurements,
  type PatternSlot,
  type SavedPatternPart,
} from '../types/patternPart';
import {
  buildStandalonePartSvg,
  generateCadPart,
  getDefaultParamsForSlot,
  type EntryFormContext,
} from './cadPartGenerator';

const LOCAL_PARTS_KEY = 'alkurdi_pattern_parts_v1';

export type PartCandidateStatus = 'ready' | 'review';

export interface DetectedPartCandidate {
  key: string;
  nameAr: string;
  slot: PatternSlot;
  slotLabelAr: string;
  status: PartCandidateStatus;
  statusReasonAr: string;
  selected: boolean;
  notesAr: string;
  buildSavedPart: () => SavedPatternPart;
}

function getSlotColor(slot: PatternSlot): string {
  return PATTERN_SLOT_META.find((m) => m.slot === slot)?.defaultColor || '#2563eb';
}

function toBaseMeasurements(measurements: Record<string, number>): BaseMeasurements {
  const n = (v: unknown, fb: number) => {
    const num = Number(v);
    return Number.isFinite(num) && num > 0 ? Math.round(num * 10) / 10 : fb;
  };
  return {
    bustCm: n(measurements.bust, DEFAULT_BASE_MEASUREMENTS.bustCm),
    waistCm: n(measurements.waist, DEFAULT_BASE_MEASUREMENTS.waistCm),
    hipCm: n(measurements.hip, DEFAULT_BASE_MEASUREMENTS.hipCm),
    shoulderCm: n(measurements.shoulder, DEFAULT_BASE_MEASUREMENTS.shoulderCm),
    armLengthCm: n(measurements.sleeveLength, DEFAULT_BASE_MEASUREMENTS.armLengthCm),
    neckCm: n(measurements.neck, DEFAULT_BASE_MEASUREMENTS.neckCm),
    backLengthCm: n(measurements.backLength, DEFAULT_BASE_MEASUREMENTS.backLengthCm),
  };
}

function slugKey(text: string): string {
  return String(text || '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 36);
}

function buildDeterministicPartId(sourceTitle: string, slot: PatternSlot, key: string): string {
  const base = slugKey(sourceTitle) || 'model';
  return `photo_${base}_${slot}_${slugKey(key)}`.slice(0, 80);
}

export function buildDetectedPartCandidates(
  plan: ExtractedPatternPlan,
  measurements: Record<string, number>,
): DetectedPartCandidate[] {
  const p = plan as any;
  const baseM = toBaseMeasurements(measurements);
  const sourceTitle = String(plan.garmentTitle || 'نموذج من صورة').trim();

  const ctx: EntryFormContext = {
    fabricSpecific: String(p.fabricSpecific || plan.fabric || 'woven'),
    stretchPercent: Number.isFinite(Number(p.stretchPercent)) ? Number(p.stretchPercent) : 0,
    fit: String(plan.fit || 'regular'),
    collarType: String(plan.collarType || 'none'),
    sleeveType: String(plan.sleeveType || 'set_in'),
    neckline: String(plan.neckline || 'round'),
    skirtStyle: String(p.skirtStyle || 'aline'),
    lengthPreset:
      Number(plan.lengthCm) >= 120
        ? 'long'
        : Number(plan.lengthCm) >= 85
          ? 'midi'
          : 'mini',
    isCorsetGown: Boolean(p.isCorsetGown),
    corsetPanels: Number(p.corsetPanels) || 6,
    slitPosition: String(p.slitPosition || 'none'),
    shapingType: String(p.shapingType || 'darts'),
  };

  const list: DetectedPartCandidate[] = [];
  const seenKeys = new Set<string>();

  const pushCandidate = (opts: {
    key: string;
    nameAr: string;
    slot: PatternSlot;
    status: PartCandidateStatus;
    statusReasonAr: string;
    selected: boolean;
    notesAr: string;
    paramOverrides?: Partial<ReturnType<typeof getDefaultParamsForSlot>>;
  }) => {
    if (seenKeys.has(opts.key)) return;
    seenKeys.add(opts.key);

    const slot = opts.slot;
    const slotLabelAr = getSlotLabelAr(slot);
    const color = getSlotColor(slot);
    const id = buildDeterministicPartId(sourceTitle, slot, opts.key);

    list.push({
      key: opts.key,
      nameAr: opts.nameAr,
      slot,
      slotLabelAr,
      status: opts.status,
      statusReasonAr: opts.statusReasonAr,
      selected: opts.selected,
      notesAr: opts.notesAr,
      buildSavedPart: () => {
        const nowIso = new Date().toISOString();
        const generated = generateCadPart(slot, ctx, baseM, opts.paramOverrides);
        return {
          id,
          nameAr: opts.nameAr,
          slot,
          sourceLabelAr: slotLabelAr,
          color,
          sourceTitle,
          verified: opts.status === 'ready',
          baseMeasurements: generated.baseMeasurements,
          anchors: generated.anchors,
          params: generated.params,
          geometry: generated.geometry,
          notesAr: opts.notesAr,
          cutSpec: generated.cutSpec,
          fabricBadge: generated.fabricBadge,
          createdAt: nowIso,
          updatedAt: nowIso,
        };
      },
    });
  };

  const category = String(plan.category || 'dress').toLowerCase();
  const isSkirtOnly = category === 'skirt';
  const isPantsOnly = category === 'pants';
  const isCorset = Boolean(p.isCorsetGown || p.bodiceStyle === 'corset');

  // 1. Main upper body (Bodice or Corset)
  if (!isSkirtOnly && !isPantsOnly) {
    if (isCorset) {
      const panels = Number(p.corsetPanels) || 8;
      pushCandidate({
        key: 'corset_main',
        nameAr: `كورسيه (${panels} ألواح) — أمام وخلف`,
        slot: 'corset',
        status: 'ready',
        statusReasonAr: 'قالب محسوب تلقائياً بمقاساتك مع خطوط الدعامات',
        selected: true,
        notesAr: `كورسيه مستخرج من "${sourceTitle}" · ${panels} قطع`,
        paramOverrides: {
          includeBoning: p.hasBoningChannels !== false,
          includeLining: true,
          corsetPanels: panels >= 8 ? 4 : panels >= 6 ? 3 : 2,
        },
      });
    } else {
      pushCandidate({
        key: 'bodice_main',
        nameAr: 'صدر وظهر أساسي (الكورساج)',
        slot: 'bodice',
        status: 'ready',
        statusReasonAr: 'قالب محسوب تلقائياً بمقاساتك',
        selected: true,
        notesAr: `صدر وظهر مستخرج من "${sourceTitle}"${plan.hasPrincessSeam ? ' · قصات برنسيس' : ''}`,
        paramOverrides: {
          includeDarts: true,
          lengthCm: Math.max(36, Math.min(75, Number(plan.lengthCm) || baseM.backLengthCm)),
        },
      });
    }
  }

  // 2. Skirt / lower section
  if (isSkirtOnly || category === 'dress' || category === 'abaya' || (Array.isArray(p.skirtLayers) && p.skirtLayers.length > 0)) {
    const skirtLen = Math.max(35, Math.min(130, Number(plan.lengthCm) ? Number(plan.lengthCm) - (isSkirtOnly ? 0 : baseM.backLengthCm) : 68));
    pushCandidate({
      key: 'skirt_main',
      nameAr: isSkirtOnly ? 'تنورة أساسية (أمام وخلف)' : 'تنورة الفستان (أمام وخلف)',
      slot: 'skirt',
      status: 'ready',
      statusReasonAr: 'قالب محسوب تلقائياً بمقاساتك',
      selected: true,
      notesAr: `تنورة ${String(p.skirtStyle || 'A-Line')} مستخرجة من "${sourceTitle}"`,
      paramOverrides: {
        lengthCm: Math.max(35, skirtLen),
        skirtStyle: String(p.skirtStyle || 'aline'),
      },
    });
  }

  // 3. Sleeves (right & left)
  const sleeveType = String(plan.sleeveType || 'none').toLowerCase();
  const hasSleeves = sleeveType !== 'none' && sleeveType !== 'sleeveless' && sleeveType !== 'strapless' && sleeveType !== 'straps';
  if (hasSleeves && !isSkirtOnly && !isPantsOnly) {
    const isComplexSleeve =
      sleeveType.includes('two_piece') ||
      sleeveType.includes('tailored') ||
      sleeveType.includes('raglan') ||
      sleeveType.includes('batwing') ||
      sleeveType.includes('kimono') ||
      sleeveType.includes('bishop') ||
      sleeveType.includes('puff') ||
      category === 'jacket' ||
      category === 'coat' ||
      category === 'blazer';

    const sleeveStatus: PartCandidateStatus = isComplexSleeve ? 'review' : 'ready';
    const sleeveReason = isComplexSleeve
      ? 'كم مخصّص (مثل كم جاكيت من قطعتين أو كم واسع) — يُحفظ كقاعدة ويحتاج مراجعة يدوية'
      : 'قالب كم محسوب تلقائياً بمقاساتك';

    pushCandidate({
      key: 'sleeve_right',
      nameAr: isComplexSleeve ? 'كم أيمن (تفصيل خاص)' : 'كم أيمن',
      slot: 'sleeve_right',
      status: sleeveStatus,
      statusReasonAr: sleeveReason,
      selected: true,
      notesAr: `كم أيمن (${sleeveType}) من "${sourceTitle}"`,
    });
    pushCandidate({
      key: 'sleeve_left',
      nameAr: isComplexSleeve ? 'كم أيسر (تفصيل خاص)' : 'كم أيسر',
      slot: 'sleeve_left',
      status: sleeveStatus,
      statusReasonAr: sleeveReason,
      selected: true,
      notesAr: `كم أيسر (${sleeveType}) من "${sourceTitle}"`,
    });
  }

  // 4. Collar / Lapel / Hood
  const collarType = String(plan.collarType || 'none').toLowerCase();
  if (collarType !== 'none') {
    const isComplexCollar =
      collarType.includes('lapel') ||
      collarType.includes('notched') ||
      collarType.includes('shawl') ||
      collarType.includes('hood') ||
      collarType.includes('revers') ||
      Number(p.lapelWidthCm) >= 5;
    pushCandidate({
      key: 'collar_main',
      nameAr:
        collarType === 'hood'
          ? 'قبعة (Hood)'
          : isComplexCollar
            ? 'ياقة بطية ريفير / شال'
            : 'ياقة أساسية',
      slot: 'collar',
      status: isComplexCollar ? 'review' : 'ready',
      statusReasonAr: isComplexCollar
        ? 'طية ريفير أو قبعة تحتاج ضبطاً يدوياً بعد المعاينة'
        : 'قالب ياقة محسوب تلقائياً على مقاس الرقبة',
      selected: true,
      notesAr: `ياقة (${collarType}) من "${sourceTitle}"`,
    });
  } else if (!isSkirtOnly && !isPantsOnly) {
    // Neckline facing / سجاف الرقبة
    pushCandidate({
      key: 'neckline_facing',
      nameAr: 'سجاف فتحة الرقبة',
      slot: 'neckline',
      status: 'ready',
      statusReasonAr: 'قالب سجاف محسوب على مقاس فتحة الرقبة',
      selected: false,
      notesAr: `سجاف فتحة الرقبة (${String(plan.neckline || 'round')}) من "${sourceTitle}"`,
    });
  }

  // 5. Waistband / Belt
  if (plan.hasBelt || isSkirtOnly || isPantsOnly || Number(p.waistbandWidthCm) > 0) {
    pushCandidate({
      key: 'waistband_main',
      nameAr: plan.hasBelt ? 'حزام الخصر' : 'كمر الخصر',
      slot: 'waistband',
      status: 'ready',
      statusReasonAr: 'قالب شريط خصر محسوب على محيط الخصر',
      selected: true,
      notesAr: `${plan.hasBelt ? 'حزام' : 'كمر خصر'} من "${sourceTitle}"`,
    });
  }

  // 6. Closure strip (buttons / zipper / lacing)
  const closure = String(plan.closure || 'pullover').toLowerCase();
  if (closure === 'buttons' || closure === 'zipper' || p.hasCorsetLacing) {
    pushCandidate({
      key: 'closure_strip',
      nameAr:
        closure === 'buttons'
          ? 'مرد أزرار / سجاف أمامي'
          : p.hasCorsetLacing
            ? 'لسان ورباط الكورسيه الخلفي'
            : 'شريط السحاب',
      slot: 'closure_strip',
      status: 'ready',
      statusReasonAr: 'شريط إغلاق محسوب تلقائياً',
      selected: true,
      notesAr: `إغلاق (${closure}) من "${sourceTitle}"`,
    });
  }

  // 7. Pockets
  if (plan.hasChestPocket || plan.hasHipPocket || p.hasWeltPocket || p.hasKangarooPocket) {
    const isComplexPocket = Boolean(p.hasWeltPocket || p.hasKangarooPocket);
    pushCandidate({
      key: 'pocket_main',
      nameAr: plan.hasChestPocket && plan.hasHipPocket ? 'جيوب (صدر وجوانب)' : plan.hasChestPocket ? 'جيب صدر' : 'جيوب جانبية',
      slot: 'pocket',
      status: isComplexPocket ? 'review' : 'ready',
      statusReasonAr: isComplexPocket
        ? 'جيب شق/كنغر يحتاج مراجعة يدوية للشفة والتبطين'
        : 'قالب جيب محسوب تلقائياً',
      selected: true,
      notesAr: `جيب مستخرج من "${sourceTitle}"`,
    });
  }

  // 8. Pleat / Gather zone
  if (Number(p.pleatCount) > 0 || Number(p.gatherRatio) > 1.2 || String(p.shapingType || '').includes('pleat') || String(p.shapingType || '').includes('gather')) {
    pushCandidate({
      key: 'pleat_zone_main',
      nameAr: Number(p.pleatCount) > 0 ? `منطقة كسرات (${p.pleatCount})` : 'منطقة زم / كشكش',
      slot: 'pleat_zone',
      status: 'review',
      statusReasonAr: 'توزيع الكسرات أو الكشكش يحتاج مراجعة حسب نوع القماش',
      selected: false,
      notesAr: `كسرات/كشكش من "${sourceTitle}"`,
    });
  }

  // 9. Slit
  if (Number(p.slitLengthCm) > 0 || (p.slitPosition && p.slitPosition !== 'none')) {
    pushCandidate({
      key: 'slit_main',
      nameAr: 'فتحة / شق مع سجاف',
      slot: 'slit',
      status: 'ready',
      statusReasonAr: 'قالب شق محسوب تلقائياً',
      selected: false,
      notesAr: `فتحة بطول ${Math.round(Number(p.slitLengthCm) || 20)} سم من "${sourceTitle}"`,
    });
  }

  // 10. Back Train
  if (Number(p.backTrainCm) > 5) {
    pushCandidate({
      key: 'train_main',
      nameAr: `ذيل خلفي (${Math.round(Number(p.backTrainCm))} سم)`,
      slot: 'train',
      status: 'ready',
      statusReasonAr: 'قالب ذيل خلفي محسوب تلقائياً',
      selected: true,
      notesAr: `ذيل خلفي بطول ${Math.round(Number(p.backTrainCm))} سم من "${sourceTitle}"`,
    });
  }

  // 11. Embroidery / Lace / 3D Motifs -> ALWAYS honest "جزء إضافي / يحتاج مراجعة"
  const motifs: any[] = Array.isArray(p.motifs) ? p.motifs.filter((m: any) => m?.enabled !== false) : [];
  if (motifs.length > 0) {
    const names = motifs
      .slice(0, 3)
      .map((m) => String(m?.nameAr || '').trim())
      .filter(Boolean)
      .join('، ');
    pushCandidate({
      key: 'detail_motifs',
      nameAr: names ? `تفاصيل تطريز / زخرفة (${names})` : 'تفاصيل تطريز / دانتيل',
      slot: 'detail',
      status: 'review',
      statusReasonAr: 'منطقة تطريز أو زخرفة — لا يوجد قالب قص تلقائي دقيق لها وتحتاج مراجعة يدوية',
      selected: false,
      notesAr: `تفاصيل زخرفية من "${sourceTitle}": ${names || 'تطريز / دانتيل'}`,
    });
  }

  // 12. Extra detected secondary components (cape, overskirt, separate bolero, lining)
  const extraComps: any[] = Array.isArray(p.detectedComponents) ? p.detectedComponents : [];
  extraComps.slice(0, 4).forEach((comp, idx) => {
    const name = String(comp?.nameAr || '').trim();
    if (!name) return;
    pushCandidate({
      key: `extra_comp_${idx}_${slugKey(name)}`,
      nameAr: `${name}${comp?.isRemovable ? ' (قابل للفصل)' : ''}`,
      slot: 'detail',
      status: 'review',
      statusReasonAr: 'قطعة إضافية منفصلة — تحتاج مراجعة أو رسم مخصص في ورشة الأجزاء',
      selected: false,
      notesAr: String(comp?.notesAr || `قطعة إضافية من "${sourceTitle}"`),
    });
  });

  // 13. Separate lining note if lace/sheer or corset gown
  if (p.constructionHints?.includeLining || p.constructionHints?.isSheerOrLace) {
    pushCandidate({
      key: 'lining_note',
      nameAr: 'بطانة / تبطين داخلي',
      slot: 'detail',
      status: 'review',
      statusReasonAr: 'مرجع تبطين داخلي (يُقص عادةً على نفس قالب الصدر/التنورة مع تقصير 3 سم)',
      selected: false,
      notesAr: `تبطين مقترح لـ "${sourceTitle}" بسبب طبيعة القماش أو الدانتيل`,
    });
  }

  return list;
}

export function loadLocalSavedParts(): SavedPatternPart[] {
  try {
    const raw = localStorage.getItem(LOCAL_PARTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch (err) {
    console.warn('[extractedPartsBuilder] Failed to read alkurdi_pattern_parts_v1:', err);
    return [];
  }
}

export interface SavePartsResult {
  savedLocalCount: number;
  updatedLocalCount: number;
  savedDriveCount: number;
  driveErrors: string[];
  savedParts: SavedPatternPart[];
}

export async function saveSelectedCandidates(
  candidates: DetectedPartCandidate[],
  options: { syncToDrive: boolean },
): Promise<SavePartsResult> {
  const chosen = candidates.filter((c) => c.selected);
  const builtParts = chosen.map((c) => c.buildSavedPart());

  const existing = loadLocalSavedParts();
  const byId = new Map<string, SavedPatternPart>();
  for (const item of existing) {
    if (item && typeof item.id === 'string') {
      byId.set(item.id, item);
    }
  }

  let savedLocalCount = 0;
  let updatedLocalCount = 0;

  for (const part of builtParts) {
    if (byId.has(part.id)) {
      updatedLocalCount += 1;
    } else {
      savedLocalCount += 1;
    }
    byId.set(part.id, part);
  }

  const nextList = [
    ...builtParts,
    ...existing.filter((p) => !builtParts.some((b) => b.id === p.id)),
  ];

  localStorage.setItem(LOCAL_PARTS_KEY, JSON.stringify(nextList));

  let savedDriveCount = 0;
  const driveErrors: string[] = [];

  if (options.syncToDrive && builtParts.length > 0) {
    for (const part of builtParts) {
      try {
        const svgContent = buildStandalonePartSvg(
          part.nameAr,
          part.geometry,
          part.params.seamAllowanceCm || 0,
          part.color,
        );
        const resp = await fetch('/api/pattern-parts/save', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ part, svgContent }),
        });
        const data = await resp.json().catch(() => ({}));
        if (!resp.ok || !data?.ok) {
          driveErrors.push(`${part.nameAr}: ${data?.error || 'تعذر الرفع إلى Google Drive'}`);
        } else {
          savedDriveCount += 1;
        }
      } catch (err) {
        driveErrors.push(
          `${part.nameAr}: ${err instanceof Error ? err.message : 'تعذر الاتصال بخدمة Drive'}`,
        );
      }
    }
  }

  return {
    savedLocalCount,
    updatedLocalCount,
    savedDriveCount,
    driveErrors,
    savedParts: builtParts,
  };
}
