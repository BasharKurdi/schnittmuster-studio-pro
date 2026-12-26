export type ValidPatternSlot =
  | 'collar'
  | 'neckline'
  | 'bodice'
  | 'corset'
  | 'sleeve_right'
  | 'sleeve_left'
  | 'skirt'
  | 'waistband'
  | 'train'
  | 'pocket'
  | 'closure_strip'
  | 'detail'
  | 'pleat_zone'
  | 'slit';

export type ConfidenceLevel = 'high' | 'medium' | 'low';

export interface AnalysisConfidence {
  overall: ConfidenceLevel;
  fabric: ConfidenceLevel;
  closure: ConfidenceLevel;
  construction: ConfidenceLevel;
}

export interface AnalysisConstructionHints {
  includeDarts?: boolean;
  includeBoning?: boolean;
  corsetPanels?: 2 | 3 | 4;
  includeLining?: boolean;
  isSheerOrLace?: boolean;
  fabricNameAr?: string;
  suggestedClosure?: string;
}

export interface SuggestedSlotItem {
  slot: ValidPatternSlot;
  reasonAr?: string;
}

export interface NormalizedAnalysisExtras {
  confidence: AnalysisConfidence;
  clarifyingQuestionsAr: string[];
  qualityWarningsAr: string[];
  constructionHints: AnalysisConstructionHints;
  suggestedSlots: SuggestedSlotItem[];
  recommendedMuslinTest: boolean;
}

const VALID_SLOT_SET = new Set<string>([
  'collar',
  'neckline',
  'bodice',
  'corset',
  'sleeve_right',
  'sleeve_left',
  'skirt',
  'waistband',
  'train',
  'pocket',
  'closure_strip',
  'detail',
  'pleat_zone',
  'slit',
]);

/**
 * Maps common Latin/Arabic/typo slot labels safely onto the 14 official PatternSlot keys.
 */
export function normalizeSlotKey(raw: unknown, isCorsetContext = false): ValidPatternSlot | null {
  const s = String(raw || '').trim().toLowerCase();
  if (!s) return null;
  if (VALID_SLOT_SET.has(s)) return s as ValidPatternSlot;

  if (/^(ياقة|collar|kragen)$/.test(s)) return 'collar';
  if (/^(فتحة الرقبة|neckline|ausschnitt)$/.test(s)) return 'neckline';
  if (/^(كورسيه|corset|korsett|corsage)$/.test(s)) return 'corset';
  if (/^(صدر|sader|sadr|bodice|oberteil)$/.test(s)) return isCorsetContext ? 'corset' : 'bodice';
  if (/^(كم أيمن|kim\s*1|right\s*sleeve|sleeve_r|كم يمين)$/.test(s)) return 'sleeve_right';
  if (/^(كم أيسر|kim\s*2|left\s*sleeve|sleeve_l|كم يسار)$/.test(s)) return 'sleeve_left';
  if (/^(كم|kim|sleeve|ärmel)$/.test(s)) return 'sleeve_right';
  if (/^(تنورة|tannoura|tanoura|skirt|rock)$/.test(s)) return 'skirt';
  if (/^(خصر|حزام|خصر \/ حزام|waistband|belt|bund)$/.test(s)) return 'waistband';
  if (/^(ذيل|حافة|ذيل \/ حافة|train|schleppe)$/.test(s)) return 'train';
  if (/^(جيب|pocket|tasche)$/.test(s)) return 'pocket';
  if (/^(أزرار|سحاب|أزرار \/ سحاب|closure|zipper|buttons)$/.test(s)) return 'closure_strip';
  if (/^(وردة|زخرفة|وردة \/ زخرفة|detail|flower|applique|blume)$/.test(s)) return 'detail';
  if (/^(كسرة|زم|كسرة \/ زم|pleat|gather|falte)$/.test(s)) return 'pleat_zone';
  if (/^(فتحة|شق|فتحة \/ شق|slit|schlitz)$/.test(s)) return 'slit';

  return null;
}

function pickConfidence(val: unknown, fallback: ConfidenceLevel = 'medium'): ConfidenceLevel {
  if (val === 'high' || val === 'medium' || val === 'low') return val;
  return fallback;
}

/**
 * Deterministic, fast quality & contradiction checker for photo analysis results.
 * Runs without any extra AI call and never throws on older/partial payloads.
 */
export function validateAndNormalizeAnalysis(
  raw: Record<string, any>,
  hasBackPhoto = false,
  inputMode: 'photo' | 'sketch' = 'photo',
): {
  planPatches: Record<string, any>;
  extras: NormalizedAnalysisExtras;
} {
  const qualityWarningsAr: string[] = [];
  const clarifyingQuestionsAr: string[] = [];
  const planPatches: Record<string, any> = {};

  if (inputMode === 'sketch') {
    qualityWarningsAr.push('تم التحليل في وضع الرسم اليدوي — القماش والمطاطية والبطانة تحتاج تأكيداً يدوياً.');
    clarifyingQuestionsAr.push('ما نوع القماش المقصود لهذا التصميم (ساتان، كريب، دانتيل، قطن، جيرسي)؟');
    clarifyingQuestionsAr.push('هل القماش مطاطي أم ثابت؟ وهل يحتاج إلى بطانة داخلية؟');
  }

  const title = String(raw?.garmentTitle || '');
  const detailsText = Array.isArray(raw?.detectedDetails) ? raw.detectedDetails.join(' ') : '';
  const notesText = Array.isArray(raw?.constructionNotes) ? raw.constructionNotes.join(' ') : '';
  const fabricSpecific = String(raw?.fabricSpecific || '').trim().toLowerCase();
  const fabricNameArRaw = String(raw?.constructionHints?.fabricNameAr || '').trim();
  const combinedText = `${title} ${detailsText} ${notesText} ${fabricSpecific} ${fabricNameArRaw}`.toLowerCase();

  const isCorsetOrBridal = Boolean(
    raw?.isCorsetGown ||
      raw?.bodiceStyle === 'corset' ||
      raw?.hasCorsetLacing ||
      /كورسيه|زفاف|عروس|سهرة|corset|bridal|wedding|evening\s*gown/i.test(combinedText),
  );

  // 1. Normalize suggestedSlots
  const seenSlots = new Set<ValidPatternSlot>();
  const suggestedSlots: SuggestedSlotItem[] = [];
  if (Array.isArray(raw?.suggestedSlots)) {
    for (const entry of raw.suggestedSlots.slice(0, 14)) {
      const rawKey = typeof entry === 'string' ? entry : entry?.slot;
      const reasonAr = typeof entry === 'object' && typeof entry?.reasonAr === 'string' ? entry.reasonAr.trim().slice(0, 80) : undefined;
      const norm = normalizeSlotKey(rawKey, isCorsetOrBridal);
      if (norm && !seenSlots.has(norm)) {
        seenSlots.add(norm);
        suggestedSlots.push({ slot: norm, ...(reasonAr ? { reasonAr } : {}) });
      }
    }
  }

  // 2. Fabric & sheer/lace contradiction check (only for real photos; pencil hatching in sketches is not lace)
  const mentionsSheerOrLace = inputMode === 'photo' && /دانتيل|تول|أورجانزا|شيفون|شبك|شفاف|lace|tulle|organza|chiffon|sheer|mesh/i.test(combinedText);
  let isSheerOrLace = inputMode === 'photo' ? Boolean(raw?.constructionHints?.isSheerOrLace || mentionsSheerOrLace) : false;
  let resolvedFabricSpecific = fabricSpecific || 'cotton';
  let resolvedFabricNameAr = fabricNameArRaw;

  if (inputMode === 'photo' && mentionsSheerOrLace && (resolvedFabricSpecific === 'cotton' || resolvedFabricSpecific === '')) {
    if (/دانتيل|lace/i.test(combinedText)) {
      resolvedFabricSpecific = 'lace';
      if (!resolvedFabricNameAr) resolvedFabricNameAr = 'دانتيل';
    } else if (/تول|tulle/i.test(combinedText)) {
      resolvedFabricSpecific = 'tulle';
      if (!resolvedFabricNameAr) resolvedFabricNameAr = 'تول';
    } else if (/شيفون|chiffon/i.test(combinedText)) {
      resolvedFabricSpecific = 'chiffon';
      if (!resolvedFabricNameAr) resolvedFabricNameAr = 'شيفون';
    } else if (/أورجانزا|organza/i.test(combinedText)) {
      resolvedFabricSpecific = 'organza';
      if (!resolvedFabricNameAr) resolvedFabricNameAr = 'أورجانزا';
    }
    planPatches.fabricSpecific = resolvedFabricSpecific;
    isSheerOrLace = true;
    qualityWarningsAr.push('تم تصحيح نوع القماش تلقائياً من «قطن» إلى قماش شفاف/دانتيل بناءً على تفاصيل الصورة.');
  }

  // 3. Corset / bridal gown contradiction check
  const rawHints = raw?.constructionHints && typeof raw.constructionHints === 'object' ? raw.constructionHints : {};
  let includeBoning = rawHints.includeBoning !== undefined ? Boolean(rawHints.includeBoning) : Boolean(raw?.hasBoningChannels);
  let includeLining = rawHints.includeLining !== undefined ? Boolean(rawHints.includeLining) : Boolean(isSheerOrLace || isCorsetOrBridal);
  const includeDarts = rawHints.includeDarts !== undefined ? Boolean(rawHints.includeDarts) : true;
  const rawPanels = Number(rawHints.corsetPanels ?? (Number(raw?.corsetPanels) >= 8 ? 4 : Number(raw?.corsetPanels) <= 4 ? 2 : 3));
  const corsetPanels: 2 | 3 | 4 | undefined = isCorsetOrBridal
    ? (rawPanels <= 2 ? 2 : rawPanels >= 4 ? 4 : 3)
    : undefined;

  let suggestedClosure = typeof rawHints.suggestedClosure === 'string' && rawHints.suggestedClosure.trim()
    ? rawHints.suggestedClosure.trim()
    : undefined;

  if (isCorsetOrBridal) {
    if (!includeBoning) {
      includeBoning = true;
      qualityWarningsAr.push('تم رصد كورسيه/فستان سهرة ضيق — تم اقتراح تفعيل عظام الكورسيه (يمكنك إيقافها يدوياً).');
    }
    if (String(raw?.closure || '') === 'pullover') {
      planPatches.closure = 'zipper';
      suggestedClosure = 'سحاب خلفي مخفي';
      qualityWarningsAr.push('الفستان ضيق/كورسيه ولا يناسبه «مغلق (بلوفر)» — تم اقتراح سحاب خلفي مخفي (يرجى تأكيد نوع إغلاق الظهر).');
      clarifyingQuestionsAr.push('ما نوع إغلاق الظهر المطلوب لهذا الفستان (سحاب مخفي، أربطة كورسيه، أم أزرار)؟');
    }
  }

  // 4. Missing back photo & sleeve/detail cross-check
  if (!hasBackPhoto && isCorsetOrBridal && !clarifyingQuestionsAr.some((q) => q.includes('الظهر'))) {
    clarifyingQuestionsAr.push('صورة الظهر غير مرفقة — هل الإغلاق الخلفي سحاب مخفي أم أربطة كورسيه؟');
  }
  if (isSheerOrLace && (String(raw?.sleeveType || '') !== 'sleeveless')) {
    clarifyingQuestionsAr.push('هل الأكمام شفافة من الدانتيل/التول فقط أم مبطّنة بالكامل؟');
  }

  if (seenSlots.size > 0) {
    if (/كم|أكمام|sleeve/i.test(detailsText) && !seenSlots.has('sleeve_right') && !seenSlots.has('sleeve_left')) {
      qualityWarningsAr.push('ذُكرت الأكمام في الوصف لكنها غير مضافة في قائمة الأجزاء المقترحة.');
    }
    if (/شق|فتحة|slit/i.test(detailsText) && !seenSlots.has('slit')) {
      qualityWarningsAr.push('ذُكرت فتحة/شق في الوصف ولم تُضف في قائمة الأجزاء المقترحة.');
    }
    if (/ذيل|train/i.test(detailsText) && !seenSlots.has('train')) {
      qualityWarningsAr.push('ذُكر ذيل خلفي في الوصف ولم يُضف في قائمة الأجزاء المقترحة.');
    }
  }

  // Merge AI clarifyingQuestionsAr (max 4 total, deduplicated)
  if (Array.isArray(raw?.clarifyingQuestionsAr)) {
    for (const q of raw.clarifyingQuestionsAr) {
      const clean = String(q || '').trim().slice(0, 140);
      if (clean && !clarifyingQuestionsAr.includes(clean) && clarifyingQuestionsAr.length < 4) {
        clarifyingQuestionsAr.push(clean);
      }
    }
  }

  // 5. Confidence & Muslin Test Recommendation
  const rawConf = raw?.confidence && typeof raw.confidence === 'object' ? raw.confidence : {};
  const confidence: AnalysisConfidence = {
    overall: pickConfidence(rawConf.overall, 'medium'),
    fabric: pickConfidence(rawConf.fabric, mentionsSheerOrLace ? 'medium' : 'high'),
    closure: pickConfidence(rawConf.closure, hasBackPhoto ? 'high' : 'low'),
    construction: pickConfidence(rawConf.construction, 'medium'),
  };

  const recommendedMuslinTest = Boolean(
    isCorsetOrBridal || isSheerOrLace || confidence.overall === 'low',
  );
  if (recommendedMuslinTest) {
    qualityWarningsAr.push('يُنصح بعمل قطعة تجربة (بروفة أولية) قبل قص القماش النهائي.');
  }

  return {
    planPatches,
    extras: {
      confidence,
      clarifyingQuestionsAr: clarifyingQuestionsAr.slice(0, 4),
      qualityWarningsAr: Array.from(new Set(qualityWarningsAr)),
      constructionHints: {
        includeDarts,
        includeBoning,
        ...(corsetPanels ? { corsetPanels } : {}),
        includeLining,
        isSheerOrLace,
        ...(resolvedFabricNameAr ? { fabricNameAr: resolvedFabricNameAr } : {}),
        ...(suggestedClosure ? { suggestedClosure } : {}),
      },
      suggestedSlots,
      recommendedMuslinTest,
    },
  };
}

export type ClarifyingTopic = 'closure' | 'lining' | 'sleeves' | 'fabric' | 'boning' | 'length' | 'other';

export interface ClarifyingAnswerPatch {
  suggestedClosure?: string;
  includeLining?: boolean;
  includeBoning?: boolean;
  isSheerOrLace?: boolean;
  stretchPercent?: number;
  fabricNameAr?: string;
}

export interface ClarifyingOption {
  labelAr: string;
  patch: ClarifyingAnswerPatch;
}

export interface ClarifyingItem {
  id: string;
  questionAr: string;
  topic: ClarifyingTopic;
  options: ClarifyingOption[];
}

export function buildClarifyingItemsFromQuestions(
  questionsAr: string[],
  _analysis?: Record<string, any>,
): ClarifyingItem[] {
  if (!Array.isArray(questionsAr)) return [];
  return questionsAr
    .filter((q): q is string => typeof q === 'string' && q.trim().length > 0)
    .map((q, idx) => {
      const lower = q.toLowerCase();
      if (/(إغلاق|الظهر|سحاب|أربطة|أزرار|closure|zipper|lacing)/i.test(lower)) {
        return {
          id: `q_closure_${idx}`,
          questionAr: q,
          topic: 'closure' as const,
          options: [
            { labelAr: 'سحاب خلفي مخفي', patch: { suggestedClosure: 'zipper' } },
            { labelAr: 'أربطة كورسيه', patch: { suggestedClosure: 'lacing' } },
            { labelAr: 'أزرار', patch: { suggestedClosure: 'buttons' } },
            { labelAr: 'مغلق (بدون سحاب)', patch: { suggestedClosure: 'pullover' } },
          ],
        };
      }
      if (/(أكمام|الأكمام|شفافة|بطانة|مبطّن|مبطن|lining|sheer|sleeve)/i.test(lower)) {
        return {
          id: `q_lining_${idx}`,
          questionAr: q,
          topic: /(أكمام|الأكمام|sleeve)/i.test(lower) ? ('sleeves' as const) : ('lining' as const),
          options: [
            { labelAr: 'مبطّن بالكامل', patch: { includeLining: true, isSheerOrLace: false } },
            { labelAr: 'شفاف بدون بطانة', patch: { includeLining: false, isSheerOrLace: true } },
            { labelAr: 'بدون بطانة (قماش غير شفاف)', patch: { includeLining: false, isSheerOrLace: false } },
          ],
        };
      }
      if (/(عظام|دعامات|كورسيه|boning|corset)/i.test(lower)) {
        return {
          id: `q_boning_${idx}`,
          questionAr: q,
          topic: 'boning' as const,
          options: [
            { labelAr: 'مع عظام كورسيه', patch: { includeBoning: true } },
            { labelAr: 'بدون عظام', patch: { includeBoning: false } },
          ],
        };
      }
      if (/(مطاط|تمدد|مرن|stretch|elast)/i.test(lower)) {
        return {
          id: `q_stretch_${idx}`,
          questionAr: q,
          topic: 'fabric' as const,
          options: [
            { labelAr: 'غير مطاطي (0%)', patch: { stretchPercent: 0 } },
            { labelAr: 'مطاطي خفيف (10%)', patch: { stretchPercent: 10 } },
            { labelAr: 'مطاطي عالي (25%)', patch: { stretchPercent: 25 } },
          ],
        };
      }
      if (/(قماش|ساتان|دانتيل|كريب|قطن|جيرسي|fabric)/i.test(lower)) {
        return {
          id: `q_fabric_${idx}`,
          questionAr: q,
          topic: 'fabric' as const,
          options: [
            { labelAr: 'ساتان / ميكادو (0%)', patch: { fabricNameAr: 'ساتان', stretchPercent: 0, isSheerOrLace: false } },
            { labelAr: 'دانتيل / تول (0%)', patch: { fabricNameAr: 'دانتيل', stretchPercent: 0, isSheerOrLace: true, includeLining: true } },
            { labelAr: 'كريب (5%)', patch: { fabricNameAr: 'كريب', stretchPercent: 5, isSheerOrLace: false } },
            { labelAr: 'جيرسي مطاطي (25%)', patch: { fabricNameAr: 'جيرسي', stretchPercent: 25, isSheerOrLace: false } },
          ],
        };
      }
      return {
        id: `q_other_${idx}`,
        questionAr: q,
        topic: 'other' as const,
        options: [
          { labelAr: 'مع بطانة', patch: { includeLining: true } },
          { labelAr: 'بدون بطانة', patch: { includeLining: false } },
        ],
      };
    });
}

export function recheckAfterAnswers(
  analysis: Record<string, any>,
  answersPatch: ClarifyingAnswerPatch,
  hasBackPhoto = false,
): Record<string, any> {
  const prevHints = analysis?.constructionHints && typeof analysis.constructionHints === 'object'
    ? analysis.constructionHints
    : {};
  const nextHints = {
    ...prevHints,
    ...(answersPatch.suggestedClosure !== undefined ? { suggestedClosure: answersPatch.suggestedClosure } : {}),
    ...(answersPatch.includeLining !== undefined ? { includeLining: answersPatch.includeLining } : {}),
    ...(answersPatch.includeBoning !== undefined ? { includeBoning: answersPatch.includeBoning } : {}),
    ...(answersPatch.isSheerOrLace !== undefined ? { isSheerOrLace: answersPatch.isSheerOrLace } : {}),
    ...(answersPatch.fabricNameAr !== undefined ? { fabricNameAr: answersPatch.fabricNameAr } : {}),
  };

  const patched = {
    ...analysis,
    ...(answersPatch.suggestedClosure ? { closure: answersPatch.suggestedClosure } : {}),
    ...(answersPatch.stretchPercent !== undefined ? { stretchPercent: answersPatch.stretchPercent } : {}),
    ...(answersPatch.includeBoning !== undefined ? { hasBoningChannels: answersPatch.includeBoning } : {}),
    constructionHints: nextHints,
  };

  const rechecked = validateAndNormalizeAnalysis(
    patched,
    hasBackPhoto || Boolean(answersPatch.suggestedClosure),
    'photo',
  );

  return {
    ...patched,
    ...rechecked.planPatches,
    confidence: rechecked.extras.confidence,
    qualityWarningsAr: rechecked.extras.qualityWarningsAr,
    constructionHints: {
      ...rechecked.extras.constructionHints,
      ...nextHints,
    },
    suggestedSlots: rechecked.extras.suggestedSlots,
    recommendedMuslinTest: rechecked.extras.recommendedMuslinTest,
  };
}

