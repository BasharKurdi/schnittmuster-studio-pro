import {
  PATTERN_SLOT_META,
  getSlotLabelAr,
  type PatternSlot,
} from '../types/patternPart.ts';

export type ComposePartSource = 'drive' | 'catalog' | 'generated_slot';

export interface ComposePartProposal {
  source: ComposePartSource;
  id: string;
  slot: PatternSlot;
  titleAr: string;
  reasonAr: string;
  replaceExistingSlot?: boolean;
}

export interface ComposeOptions {
  seamAllowanceCm?: 0 | 1 | 1.5 | 2;
  splitCorsetPanels?: boolean;
  includeDarts?: boolean;
  includeBoning?: boolean;
  corsetPanels?: 2 | 3 | 4;
  includeLining?: boolean;
  fabricNameAr?: string;
  isSheerOrLace?: boolean;
  stretchPercent?: number;
}

export interface AiComposePlan {
  mode: 'replace_all' | 'add_or_replace_parts';
  selectedTemplateId?: string;
  partsToUse: ComposePartProposal[];
  options: ComposeOptions;
  summaryAr: string;
  missingOrUnsupportedAr: string;
  warningsAr: string[];
}

export interface DrivePartSummary {
  id: string;
  title: string;
  slot: PatternSlot;
  fabricNameAr?: string;
  verified?: boolean;
}

export interface CatalogTemplateSummary {
  id: string;
  titleAr: string;
  slots: PatternSlot[];
  fabricTipAr?: string;
}

export interface CurrentPartSummary {
  id: string;
  slot: PatternSlot;
  title: string;
}

const VALID_SLOTS = new Set<string>(PATTERN_SLOT_META.map((m) => m.slot));
const ALLOWED_SEAM = [0, 1, 1.5, 2] as const;

function clampSeam(v: unknown): 0 | 1 | 1.5 | 2 | undefined {
  const n = Number(v);
  if (!Number.isFinite(n)) return undefined;
  let best: 0 | 1 | 1.5 | 2 = 1.5;
  let bestDist = Infinity;
  for (const s of ALLOWED_SEAM) {
    const d = Math.abs(s - n);
    if (d < bestDist) {
      bestDist = d;
      best = s;
    }
  }
  return best;
}

function clampCorsetPanels(v: unknown): 2 | 3 | 4 | undefined {
  const n = Math.round(Number(v));
  if (!Number.isFinite(n)) return undefined;
  if (n <= 2) return 2;
  if (n >= 4) return 4;
  return 3;
}

export function sanitizeComposePlan(
  raw: unknown,
  availableDriveParts: DrivePartSummary[],
  availableCatalogTemplates: CatalogTemplateSummary[],
): AiComposePlan {
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const mode: 'replace_all' | 'add_or_replace_parts' =
    obj.mode === 'add_or_replace_parts' ? 'add_or_replace_parts' : 'replace_all';

  const driveById = new Map<string, DrivePartSummary>();
  for (const dp of availableDriveParts) driveById.set(dp.id, dp);

  const catalogById = new Map<string, CatalogTemplateSummary>();
  for (const ct of availableCatalogTemplates) catalogById.set(ct.id, ct);

  const selectedTemplateId =
    typeof obj.selectedTemplateId === 'string' && catalogById.has(obj.selectedTemplateId)
      ? obj.selectedTemplateId
      : undefined;

  const rawParts = Array.isArray(obj.partsToUse) ? obj.partsToUse : [];
  const partsToUse: ComposePartProposal[] = [];
  const seenKeys = new Set<string>();

  for (const item of rawParts) {
    if (!item || typeof item !== 'object') continue;
    const p = item as Record<string, unknown>;
    const source = p.source as ComposePartSource;
    const slotStr = typeof p.slot === 'string' ? p.slot : '';
    if (!VALID_SLOTS.has(slotStr)) continue;
    const slot = slotStr as PatternSlot;
    const rawId = typeof p.id === 'string' ? p.id.trim() : '';

    if (source === 'drive') {
      const real = driveById.get(rawId);
      if (!real) continue; // Strictly reject invented Drive IDs
      const dedup = `drive:${real.id}`;
      if (seenKeys.has(dedup)) continue;
      seenKeys.add(dedup);
      partsToUse.push({
        source: 'drive',
        id: real.id,
        slot: real.slot,
        titleAr: typeof p.titleAr === 'string' && p.titleAr.trim() ? p.titleAr.trim().slice(0, 80) : real.title,
        reasonAr: typeof p.reasonAr === 'string' && p.reasonAr.trim() ? p.reasonAr.trim().slice(0, 140) : 'قالب محفوظ من Google Drive',
        replaceExistingSlot: Boolean(p.replaceExistingSlot),
      });
    } else if (source === 'catalog') {
      // Allow either templateId directly or catalog_<templateId>_<slot>
      let tpl = catalogById.get(rawId);
      if (!tpl && rawId.startsWith('catalog_')) {
        for (const ct of availableCatalogTemplates) {
          if (rawId === `catalog_${ct.id}_${slot}` || rawId.startsWith(`catalog_${ct.id}_`)) {
            tpl = ct;
            break;
          }
        }
      }
      if (!tpl || !tpl.slots.includes(slot)) continue; // Strictly reject invented catalog IDs
      const canonicalId = `catalog_${tpl.id}_${slot}`;
      if (seenKeys.has(canonicalId)) continue;
      seenKeys.add(canonicalId);
      partsToUse.push({
        source: 'catalog',
        id: canonicalId,
        slot,
        titleAr:
          typeof p.titleAr === 'string' && p.titleAr.trim()
            ? p.titleAr.trim().slice(0, 80)
            : `${getSlotLabelAr(slot)} — ${tpl.titleAr.split(' ').slice(0, 3).join(' ')}`,
        reasonAr: typeof p.reasonAr === 'string' && p.reasonAr.trim() ? p.reasonAr.trim().slice(0, 140) : `من كتالوج البداية (${tpl.titleAr})`,
        replaceExistingSlot: Boolean(p.replaceExistingSlot),
      });
    } else if (source === 'generated_slot') {
      const genId = `generated_${slot}`;
      if (seenKeys.has(genId)) continue;
      seenKeys.add(genId);
      partsToUse.push({
        source: 'generated_slot',
        id: genId,
        slot,
        titleAr: typeof p.titleAr === 'string' && p.titleAr.trim() ? p.titleAr.trim().slice(0, 80) : getSlotLabelAr(slot),
        reasonAr: 'مُولّد تلقائياً لعدم وجود قالب محفوظ',
        replaceExistingSlot: Boolean(p.replaceExistingSlot),
      });
    }
    if (partsToUse.length >= 12) break;
  }

  const rawOpts = obj.options && typeof obj.options === 'object' ? (obj.options as Record<string, unknown>) : {};
  const options: ComposeOptions = {};
  const sa = clampSeam(rawOpts.seamAllowanceCm);
  if (sa !== undefined) options.seamAllowanceCm = sa;
  if (typeof rawOpts.splitCorsetPanels === 'boolean') options.splitCorsetPanels = rawOpts.splitCorsetPanels;
  if (typeof rawOpts.includeDarts === 'boolean') options.includeDarts = rawOpts.includeDarts;
  if (typeof rawOpts.includeBoning === 'boolean') options.includeBoning = rawOpts.includeBoning;
  const cp = clampCorsetPanels(rawOpts.corsetPanels);
  if (cp !== undefined) options.corsetPanels = cp;
  if (typeof rawOpts.includeLining === 'boolean') options.includeLining = rawOpts.includeLining;
  if (typeof rawOpts.fabricNameAr === 'string' && rawOpts.fabricNameAr.trim()) {
    options.fabricNameAr = rawOpts.fabricNameAr.trim().slice(0, 40);
  }
  if (typeof rawOpts.isSheerOrLace === 'boolean') options.isSheerOrLace = rawOpts.isSheerOrLace;
  if (rawOpts.stretchPercent !== undefined && Number.isFinite(Number(rawOpts.stretchPercent))) {
    options.stretchPercent = Math.max(0, Math.min(100, Math.round(Number(rawOpts.stretchPercent))));
  }

  const warningsAr = Array.isArray(obj.warningsAr)
    ? obj.warningsAr.filter((w): w is string => typeof w === 'string' && w.trim().length > 0).slice(0, 5)
    : [];

  const summaryAr =
    typeof obj.summaryAr === 'string' && obj.summaryAr.trim()
      ? obj.summaryAr.trim().slice(0, 220)
      : partsToUse.length > 0
        ? `تم اقتراح ${partsToUse.length} أجزاء من القوالب المتوفرة.`
        : 'لم يتم العثور على أجزاء مطابقة للطلب.';

  const missingOrUnsupportedAr =
    typeof obj.missingOrUnsupportedAr === 'string' ? obj.missingOrUnsupportedAr.trim().slice(0, 240) : '';

  return {
    mode,
    selectedTemplateId,
    partsToUse,
    options,
    summaryAr,
    missingOrUnsupportedAr,
    warningsAr,
  };
}

function pickPartForSlot(
  slot: PatternSlot,
  driveParts: DrivePartSummary[],
  catalogTemplates: CatalogTemplateSummary[],
  replaceExistingSlot: boolean,
): ComposePartProposal {
  const driveMatch = driveParts.find((p) => p.slot === slot && p.verified) || driveParts.find((p) => p.slot === slot);
  if (driveMatch) {
    return {
      source: 'drive',
      id: driveMatch.id,
      slot,
      titleAr: driveMatch.title,
      reasonAr: 'قالب محفوظ في مكتبة Google Drive',
      replaceExistingSlot,
    };
  }
  const catMatch = catalogTemplates.find((t) => t.slots.includes(slot));
  if (catMatch) {
    return {
      source: 'catalog',
      id: `catalog_${catMatch.id}_${slot}`,
      slot,
      titleAr: `${getSlotLabelAr(slot)} — ${catMatch.titleAr.split(' ').slice(0, 3).join(' ')}`,
      reasonAr: `من كتالوج البداية (${catMatch.titleAr})`,
      replaceExistingSlot,
    };
  }
  return {
    source: 'generated_slot',
    id: `generated_${slot}`,
    slot,
    titleAr: getSlotLabelAr(slot),
    reasonAr: 'مُولّد تلقائياً لعدم وجود قالب محفوظ',
    replaceExistingSlot,
  };
}

export function parseLocalComposePlan(
  request: string,
  availableDriveParts: DrivePartSummary[],
  availableCatalogTemplates: CatalogTemplateSummary[],
  currentSlots: PatternSlot[] = [],
): AiComposePlan {
  const txt = request.trim().toLowerCase();
  const isAddOrReplace =
    currentSlots.length > 0 &&
    /(أضف|اضف|إضافة|اضافة|زد|أضيفي|استبدل|غيّر|غير|بدّل|بدل|hinzufüg|füge|ergänz|ersetz|tausch|add|replace)/i.test(txt) &&
    !/(فستان كامل|فستان سهرة|بلوزة كاملة|komplett|ganzes kleid|full dress)/i.test(txt);

  const mode: 'replace_all' | 'add_or_replace_parts' = isAddOrReplace ? 'add_or_replace_parts' : 'replace_all';
  const replaceExisting = /(استبدل|غيّر|غير|بدّل|بدل|ersetz|tausch|replace)/i.test(txt);

  const options: ComposeOptions = { seamAllowanceCm: 1.5 };
  const warningsAr: string[] = [];
  const missingList: string[] = [];

  if (/(دانتيل|شيفون|تول|spitze|lace|chiffon|tüll)/i.test(txt)) {
    options.fabricNameAr = 'دانتيل / شيفون';
    options.isSheerOrLace = true;
    options.includeLining = true;
    options.stretchPercent = 0;
  } else if (/(ساتان|satin|ميكادو)/i.test(txt)) {
    options.fabricNameAr = 'ساتان';
    options.includeLining = true;
    options.stretchPercent = 0;
  } else if (/(جيرسي|ستريتش|مطاط|jersey|stretch)/i.test(txt)) {
    options.fabricNameAr = 'جيرسي مطاطي';
    options.stretchPercent = 20;
  }

  if (/(بطانة|مبطن|futter|lining)/i.test(txt)) options.includeLining = true;
  if (/(عظام|دعامات|stäbchen|boning)/i.test(txt)) options.includeBoning = true;
  if (/(بنس|abnäher|dart)/i.test(txt)) options.includeDarts = true;

  const seamMatch = txt.match(/(?:هامش|nahtzugabe|seam)\s*([0-9]+(?:[.,][0-9]+)?)/i);
  if (seamMatch) {
    const sa = clampSeam(seamMatch[1].replace(',', '.'));
    if (sa !== undefined) options.seamAllowanceCm = sa;
  }

  if (/(قبعة|هودي|kapuze|hood)/i.test(txt)) {
    missingList.push('القبعة (Hood) غير متوفرة كقالب مستقل حالياً.');
  }
  if (/(منفوخ|بوف|puff)/i.test(txt)) {
    missingList.push('الكم المنفوخ الخاص غير محفوظ كقالب مستقل — تم اختيار الكم القياسي ويمكن توسيعه يدوياً.');
  }

  const wantedSlots: PatternSlot[] = [];
  const addSlot = (s: PatternSlot) => {
    if (!wantedSlots.includes(s)) wantedSlots.push(s);
  };

  if (/(كورسيه|كورسيت|korsett|corset)/i.test(txt)) {
    addSlot('corset');
    options.includeBoning = true;
    options.corsetPanels = 3;
    warningsAr.push('يُنصح بعمل قطعة تجربة (بروفة) للكورسيه والفساتين الضيقة.');
  }
  if (/(صدر|بلوزة|قميص|oberteil|bluse|bodice|top)/i.test(txt) && !wantedSlots.includes('corset')) {
    addSlot('bodice');
  }
  if (/(كم|أكمام|اكمام|ärmel|sleeve)/i.test(txt)) {
    addSlot('sleeve_right');
    addSlot('sleeve_left');
  }
  if (/(تنورة|فستان|rock|skirt|kleid|dress)/i.test(txt)) {
    if (!wantedSlots.includes('corset') && !wantedSlots.includes('bodice') && /(فستان|kleid|dress)/i.test(txt)) {
      addSlot('bodice');
    }
    addSlot('skirt');
  }
  if (/(ياقة|kragen|collar)/i.test(txt)) addSlot('collar');
  if (/(فتحة رقبة|رقبة|ausschnitt|neckline)/i.test(txt)) addSlot('neckline');
  if (/(ذيل|schleppe|train)/i.test(txt)) addSlot('train');
  if (/(شق|فتحة ساق|schlitz|slit)/i.test(txt)) addSlot('slit');
  if (/(جيب|جيوب|tasche|pocket)/i.test(txt)) addSlot('pocket');
  if (/(حزام|خصر|gürtel|belt)/i.test(txt)) addSlot('waist_belt');
  if (/(كسرة|زم|falte|pleat)/i.test(txt)) addSlot('pleat_gather');
  if (/(وردة|زخرفة|blume|motif)/i.test(txt)) addSlot('motif_flower');
  if (/(سحاب|أزرار|ازرار|reißverschluss|closure)/i.test(txt)) addSlot('closure_strip');

  // If full dress / evening gown requested with no explicit slots, default to evening corset gown
  let selectedTemplateId: string | undefined;
  if (wantedSlots.length === 0) {
    const defaultTpl = availableCatalogTemplates[0];
    if (defaultTpl) {
      selectedTemplateId = defaultTpl.id;
      for (const s of defaultTpl.slots) addSlot(s);
    } else {
      addSlot('bodice');
      addSlot('skirt');
    }
  } else if (mode === 'replace_all') {
    // Check if an existing catalog template matches most wanted slots
    const matchedTpl = availableCatalogTemplates.find((t) =>
      wantedSlots.every((s) => t.slots.includes(s)),
    );
    if (matchedTpl) selectedTemplateId = matchedTpl.id;
  }

  const partsToUse = wantedSlots.map((slot) =>
    pickPartForSlot(slot, availableDriveParts, availableCatalogTemplates, replaceExisting),
  );

  const summaryAr =
    mode === 'add_or_replace_parts'
      ? `سيتم ${replaceExisting ? 'استبدال' : 'إضافة'} ${partsToUse.length} أجزاء مع الحفاظ على باقي أجزاء الباترون الحالية.`
      : `تم تجهيز تجميع كامل من ${partsToUse.length} أجزاء من القوالب المتوفرة.`;

  return {
    mode,
    selectedTemplateId,
    partsToUse,
    options,
    summaryAr,
    missingOrUnsupportedAr: missingList.join(' '),
    warningsAr,
  };
}
