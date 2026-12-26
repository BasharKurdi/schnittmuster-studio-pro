import {
  getSlotLabelAr,
  type BaseMeasurements,
  type PatternPartParams,
  type PatternSlot,
} from '../types/patternPart';
import {
  computeFabricBadge,
  generateCadPart,
  getDefaultCutSpecForSlot,
} from './cadPartGenerator';
import {
  autoFitDependentParts,
  autoLayoutParts,
  scalePartToMeasurements,
  type PlacedAssemblyPart,
} from './patternAssembly';
import type { FabricLayMode } from './cutPlanAndPrint';

export type EditablePartParamKey =
  | 'collarHeightCm'
  | 'sleeveLengthCm'
  | 'necklineDepthCm'
  | 'lengthCm'
  | 'easeCm'
  | 'stretchPercent';

export type EditablePartFlagKey =
  | 'includeDarts'
  | 'includeBoning'
  | 'includeLining'
  | 'onFold'
  | 'mirrorPair';

export type PatternEditAction =
  | { type: 'set_seam_allowance'; value: 0 | 1 | 1.5 | 2 }
  | { type: 'set_split_corset_panels'; value: boolean }
  | { type: 'set_part_flag'; slot?: PatternSlot; flag: EditablePartFlagKey; value: boolean }
  | { type: 'set_corset_panels'; value: 2 | 3 | 4 }
  | { type: 'set_cut_spec'; slot?: PatternSlot; cutMain?: number; cutLining?: number; cutInterfacing?: number }
  | { type: 'set_fabric_badge'; slot?: PatternSlot; fabricNameAr?: string; stretchPercent?: number; isSheerOrLace?: boolean }
  | { type: 'set_part_param'; slot?: PatternSlot; param: EditablePartParamKey; mode: 'set' | 'delta'; value: number }
  | { type: 'adjust_target_measurement'; key: keyof BaseMeasurements; mode: 'set' | 'delta'; value: number }
  | { type: 'set_part_note'; slot?: PatternSlot; noteAr: string }
  | { type: 'run_auto_fit' }
  | { type: 'set_fabric_layout_prefs'; fabricWidthCm?: number; fabricLayout?: FabricLayMode };

export interface PatternEditContextSnapshot {
  seamAllowanceCm: number;
  splitCorsetPanels: boolean;
  fabricWidthCm: number;
  fabricLayout: FabricLayMode;
  targetMeasurements: BaseMeasurements;
  parts: Array<{
    partId: string;
    nameAr: string;
    slot: PatternSlot;
    scaledProportionally: boolean;
    params: PatternPartParams;
    cutSpec: { cutMain: number; cutLining: number; cutInterfacing: number; onFold: boolean; mirrorPair: boolean; noteAr?: string };
    fabricBadge: { fabricNameAr: string; stretchPercent: number; isSheerOrLace?: boolean };
  }>;
}

export interface PatternEditState {
  placedParts: PlacedAssemblyPart[];
  seamAllowanceCm: number;
  splitCorsetPanels: boolean;
  fabricWidthCm: number;
  layMode: FabricLayMode;
  targetMeas: BaseMeasurements;
}

export interface PatternEditPreviewRow {
  labelAr: string;
  beforeAr: string;
  afterAr: string;
}

export interface ParsedPatternEditResult {
  actions: PatternEditAction[];
  summaryAr: string;
  warningsAr: string[];
  unsupportedAr?: string;
  source: 'ai' | 'local';
}

const VALID_SLOTS = new Set<string>([
  'collar', 'neckline', 'bodice', 'corset', 'sleeve_right', 'sleeve_left',
  'skirt', 'waistband', 'train', 'pocket', 'closure_strip', 'detail', 'pleat_zone', 'slit',
]);

const VALID_FLAGS = new Set<string>(['includeDarts', 'includeBoning', 'includeLining', 'onFold', 'mirrorPair']);

const PARAM_BOUNDS: Record<EditablePartParamKey, [number, number]> = {
  collarHeightCm: [2, 14],
  sleeveLengthCm: [16, 75],
  necklineDepthCm: [4, 24],
  lengthCm: [15, 180],
  easeCm: [-4, 24],
  stretchPercent: [0, 50],
};

const VALID_MEAS_KEYS = new Set<string>([
  'bustCm', 'waistCm', 'hipCm', 'shoulderCm', 'armLengthCm', 'neckCm', 'backLengthCm',
]);

function clamp(n: number, min: number, max: number): number {
  return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : min;
}

function r1(n: number): number {
  return Math.round(n * 10) / 10;
}

export function sanitizePatternEditActions(
  rawActions: unknown,
): { actions: PatternEditAction[]; warningsAr: string[] } {
  const actions: PatternEditAction[] = [];
  const warningsAr: string[] = [];
  if (!Array.isArray(rawActions)) return { actions, warningsAr };

  for (const item of rawActions.slice(0, 12)) {
    if (!item || typeof item !== 'object') continue;
    const a = item as Record<string, unknown>;
    const type = String(a.type || '');
    const slot = typeof a.slot === 'string' && VALID_SLOTS.has(a.slot) ? (a.slot as PatternSlot) : undefined;

    switch (type) {
      case 'set_seam_allowance': {
        const v = Number(a.value);
        const allowed: Array<0 | 1 | 1.5 | 2> = [0, 1, 1.5, 2];
        const closest = allowed.reduce((prev, cur) => (Math.abs(cur - v) < Math.abs(prev - v) ? cur : prev), 1.5);
        actions.push({ type: 'set_seam_allowance', value: closest });
        break;
      }
      case 'set_split_corset_panels':
        actions.push({ type: 'set_split_corset_panels', value: Boolean(a.value) });
        break;
      case 'set_part_flag': {
        const flag = String(a.flag || '');
        if (!VALID_FLAGS.has(flag)) {
          warningsAr.push(`تم تجاهل خيار غير معروف: ${flag}`);
          break;
        }
        actions.push({ type: 'set_part_flag', slot, flag: flag as EditablePartFlagKey, value: Boolean(a.value) });
        break;
      }
      case 'set_corset_panels': {
        const v = Number(a.value);
        const panels: 2 | 3 | 4 = v <= 2 ? 2 : v >= 4 ? 4 : 3;
        actions.push({ type: 'set_corset_panels', value: panels });
        break;
      }
      case 'set_cut_spec': {
        const out: PatternEditAction = { type: 'set_cut_spec', slot };
        if (a.cutMain !== undefined) out.cutMain = Math.round(clamp(Number(a.cutMain), 0, 20));
        if (a.cutLining !== undefined) out.cutLining = Math.round(clamp(Number(a.cutLining), 0, 20));
        if (a.cutInterfacing !== undefined) out.cutInterfacing = Math.round(clamp(Number(a.cutInterfacing), 0, 20));
        if (out.cutMain !== undefined || out.cutLining !== undefined || out.cutInterfacing !== undefined) {
          actions.push(out);
        }
        break;
      }
      case 'set_fabric_badge': {
        const out: PatternEditAction = { type: 'set_fabric_badge', slot };
        if (typeof a.fabricNameAr === 'string' && a.fabricNameAr.trim()) {
          out.fabricNameAr = a.fabricNameAr.trim().slice(0, 40);
        }
        if (a.stretchPercent !== undefined) {
          out.stretchPercent = Math.round(clamp(Number(a.stretchPercent), 0, 100));
        }
        if (a.isSheerOrLace !== undefined) {
          out.isSheerOrLace = Boolean(a.isSheerOrLace);
        }
        actions.push(out);
        break;
      }
      case 'set_part_param': {
        const param = String(a.param || '') as EditablePartParamKey;
        if (!(param in PARAM_BOUNDS)) {
          warningsAr.push(`تم تجاهل معامل غير مدعوم: ${param}`);
          break;
        }
        const mode: 'set' | 'delta' = a.mode === 'delta' ? 'delta' : 'set';
        const val = Number(a.value);
        if (!Number.isFinite(val)) break;
        const [min, max] = PARAM_BOUNDS[param];
        const safeVal = mode === 'delta' ? r1(clamp(val, -60, 60)) : r1(clamp(val, min, max));
        actions.push({ type: 'set_part_param', slot, param, mode, value: safeVal });
        break;
      }
      case 'adjust_target_measurement': {
        const key = String(a.key || '');
        if (!VALID_MEAS_KEYS.has(key)) {
          warningsAr.push(`تم تجاهل مقاس غير معروف: ${key}`);
          break;
        }
        const mode: 'set' | 'delta' = a.mode === 'delta' ? 'delta' : 'set';
        const val = Number(a.value);
        if (!Number.isFinite(val)) break;
        const safeVal = mode === 'delta' ? r1(clamp(val, -40, 40)) : r1(clamp(val, 15, 220));
        actions.push({
          type: 'adjust_target_measurement',
          key: key as keyof BaseMeasurements,
          mode,
          value: safeVal,
        });
        break;
      }
      case 'set_part_note': {
        const noteAr = typeof a.noteAr === 'string' ? a.noteAr.trim().slice(0, 120) : '';
        if (noteAr) actions.push({ type: 'set_part_note', slot, noteAr });
        break;
      }
      case 'run_auto_fit':
        actions.push({ type: 'run_auto_fit' });
        break;
      case 'set_fabric_layout_prefs': {
        const out: PatternEditAction = { type: 'set_fabric_layout_prefs' };
        if (a.fabricWidthCm !== undefined) out.fabricWidthCm = Math.round(clamp(Number(a.fabricWidthCm), 60, 300));
        if (a.fabricLayout === 'folded' || a.fabricLayout === 'open') out.fabricLayout = a.fabricLayout;
        if (out.fabricWidthCm !== undefined || out.fabricLayout !== undefined) actions.push(out);
        break;
      }
      default:
        warningsAr.push(`تم تجاهل إجراء غير مدعوم: ${type}`);
        break;
    }
  }

  return { actions, warningsAr };
}

/**
 * Fast local rule parser for common Arabic, German, and English commands.
 * Used both as instant fallback when AI is unavailable and for common deterministic edits.
 */
export function parseLocalPatternEdit(rawText: string): ParsedPatternEditResult {
  const text = String(rawText || '').trim();
  const lower = text.toLowerCase();
  const actions: PatternEditAction[] = [];

  // Seam allowance
  const saMatch = lower.match(/(?:هامش|ناhtzugabe|nahtzugabe|seam\s*allowance)\s*[:=]?\s*(0|1(?:\.5)?|1,5|2)/i);
  if (saMatch) {
    const val = Number(saMatch[1].replace(',', '.')) as 0 | 1 | 1.5 | 2;
    actions.push({ type: 'set_seam_allowance', value: val });
  }

  // Split corset panels
  if (/فصل\s*لوحات\s*الكورسيه|split\s*corset|korsett.*trennen/i.test(lower)) {
    const off = /إلغاء|بدون|off|nicht/i.test(lower);
    actions.push({ type: 'set_split_corset_panels', value: !off });
  }

  // Corset panels count (2/3/4)
  const panelsMatch = lower.match(/(2|3|4)\s*(?:ألواح|لوحات|bahnen|panels)/i);
  if (panelsMatch) {
    actions.push({ type: 'set_corset_panels', value: Number(panelsMatch[1]) as 2 | 3 | 4 });
  }

  // Boning
  if (/عظام|stäbchen|boning/i.test(lower)) {
    const off = /بدون|إزالة|إلغاء|ohne|no\s+boning/i.test(lower);
    actions.push({ type: 'set_part_flag', slot: 'corset', flag: 'includeBoning', value: !off });
  }

  // Darts
  if (/بنس|abnäher|darts/i.test(lower)) {
    const off = /بدون|إزالة|إلغاء|ohne|no\s+darts/i.test(lower);
    actions.push({ type: 'set_part_flag', flag: 'includeDarts', value: !off });
  }

  // Lining
  if (/بطانة|futter|lining/i.test(lower)) {
    const off = /بدون|إزالة|إلغاء|ohne|no\s+lining/i.test(lower);
    actions.push({ type: 'set_part_flag', flag: 'includeLining', value: !off });
    if (!off) actions.push({ type: 'set_cut_spec', cutLining: 1 });
  }

  // On fold
  if (/على\s*الطي|خط\s*الطي|im\s*bruch|on\s*fold/i.test(lower)) {
    const off = /بدون|إلغاء|مفتوح|nicht/i.test(lower);
    actions.push({ type: 'set_part_flag', flag: 'onFold', value: !off });
  }

  // Skirt length delta (e.g. "طوّل التنورة 10 سم", "قصّر التنورة 5 سم", "Rock 8 cm länger")
  const skirtDelta = lower.match(/(?:طو[ّ]?ل|أطول|länger|longer|قص[ّ]?ر|أقصر|kürzer|shorter).*?(?:التنورة|تنورة|rock|skirt)?\s*(\d+(?:\.\d+)?)/i)
    || lower.match(/(?:التنورة|تنورة|rock|skirt).*?(\d+(?:\.\d+)?)\s*(?:سم|cm)?\s*(?:أطول|länger|longer|أقصر|kürzer|shorter)/i);
  if (skirtDelta) {
    const num = Number(skirtDelta[1]);
    const isShorter = /قص[ّ]?ر|أقصر|kürzer|shorter/i.test(lower);
    if (Number.isFinite(num) && num > 0) {
      actions.push({ type: 'set_part_param', slot: 'skirt', param: 'lengthCm', mode: 'delta', value: isShorter ? -num : num });
    }
  }

  // Auto-fit
  if (/مواءمة\s*تلقائية|auto\s*fit|automatisch\s*anpassen/i.test(lower)) {
    actions.push({ type: 'run_auto_fit' });
  }

  // Fabric width
  const widthMatch = lower.match(/(?:عرض\s*القماش|stoffbreite|fabric\s*width)\s*[:=]?\s*(\d{2,3})/i);
  if (widthMatch) {
    actions.push({ type: 'set_fabric_layout_prefs', fabricWidthCm: Number(widthMatch[1]) });
  }

  const { actions: clean, warningsAr } = sanitizePatternEditActions(actions);
  return {
    actions: clean,
    summaryAr: clean.length > 0 ? `تم التعرف محلياً على ${clean.length} تعديل.` : '',
    warningsAr,
    unsupportedAr:
      clean.length === 0
        ? 'لم يتم التعرف محلياً على هذا الطلب. جرب صياغة أبسط مثل: «هامش 2 سم» أو «أضف بطانة» أو «طوّل التنورة 10 سم».'
        : undefined,
    source: 'local',
  };
}

const FLAG_LABELS_AR: Record<EditablePartFlagKey, string> = {
  includeDarts: 'البنس',
  includeBoning: 'عظام الكورسيه',
  includeLining: 'البطانة',
  onFold: 'على طيّة القماش',
  mirrorPair: 'زوج متناظر',
};

const PARAM_LABELS_AR: Record<EditablePartParamKey, string> = {
  collarHeightCm: 'ارتفاع الياقة',
  sleeveLengthCm: 'طول الكم',
  necklineDepthCm: 'عمق فتحة الرقبة',
  lengthCm: 'الطول',
  easeCm: 'الوسع',
  stretchPercent: 'نسبة التمدد',
};

const MEAS_LABELS_AR: Record<keyof BaseMeasurements, string> = {
  bustCm: 'الصدر',
  waistCm: 'الخصر',
  hipCm: 'الورك',
  shoulderCm: 'الكتف',
  armLengthCm: 'طول الذراع',
  neckCm: 'الرقبة',
  backLengthCm: 'طول الظهر',
};

export function buildEditPreview(
  actions: PatternEditAction[],
  state: PatternEditState,
): { rows: PatternEditPreviewRow[]; warningsAr: string[] } {
  const rows: PatternEditPreviewRow[] = [];
  const warningsAr: string[] = [];

  for (const act of actions) {
    switch (act.type) {
      case 'set_seam_allowance':
        rows.push({
          labelAr: 'هامش الخياطة',
          beforeAr: `${state.seamAllowanceCm} سم`,
          afterAr: `${act.value} سم`,
        });
        break;
      case 'set_split_corset_panels':
        rows.push({
          labelAr: 'فصل لوحات الكورسيه للقص والطباعة',
          beforeAr: state.splitCorsetPanels ? 'مفعّل' : 'غير مفعّل',
          afterAr: act.value ? 'مفعّل' : 'غير مفعّل',
        });
        break;
      case 'set_part_flag': {
        const targets = act.slot
          ? state.placedParts.filter((p) => p.part.slot === act.slot)
          : state.placedParts;
        const targetLabel = act.slot ? getSlotLabelAr(act.slot) : `جميع الأجزاء (${targets.length})`;
        rows.push({
          labelAr: `${FLAG_LABELS_AR[act.flag]} (${targetLabel})`,
          beforeAr: 'الحالة الحالية',
          afterAr: act.value ? 'مفعّل ✓' : 'موقوف ✕',
        });
        break;
      }
      case 'set_corset_panels': {
        const corset = state.placedParts.find((p) => p.part.slot === 'corset');
        rows.push({
          labelAr: 'عدد ألواح الكورسيه (لكل نصف)',
          beforeAr: `${corset?.part.params?.corsetPanels || 3} ألواح`,
          afterAr: `${act.value} ألواح`,
        });
        break;
      }
      case 'set_cut_spec': {
        const targetLabel = act.slot ? getSlotLabelAr(act.slot) : 'الأجزاء المختارة';
        const partsText = [
          act.cutMain !== undefined ? `أساسي: ${act.cutMain}` : '',
          act.cutLining !== undefined ? `بطانة: ${act.cutLining}` : '',
          act.cutInterfacing !== undefined ? `فازلين: ${act.cutInterfacing}` : '',
        ].filter(Boolean).join(' · ');
        rows.push({
          labelAr: `كميات القص (${targetLabel})`,
          beforeAr: 'الكميات الحالية',
          afterAr: partsText,
        });
        break;
      }
      case 'set_fabric_badge': {
        const targetLabel = act.slot ? getSlotLabelAr(act.slot) : 'جميع الأجزاء';
        const desc = [
          act.fabricNameAr ? act.fabricNameAr : '',
          act.stretchPercent !== undefined ? `تمدد ${act.stretchPercent}%` : '',
          act.isSheerOrLace !== undefined ? (act.isSheerOrLace ? 'شفاف/دانتيل' : 'عادي') : '',
        ].filter(Boolean).join(' · ');
        rows.push({
          labelAr: `القماش (${targetLabel})`,
          beforeAr: 'الحالي',
          afterAr: desc,
        });
        break;
      }
      case 'set_part_param': {
        const targets = act.slot
          ? state.placedParts.filter((p) => p.part.slot === act.slot)
          : state.placedParts;
        const first = targets[0];
        const beforeVal = Number(first?.part.params?.[act.param] ?? 0);
        const afterVal = act.mode === 'delta' ? r1(beforeVal + act.value) : act.value;
        rows.push({
          labelAr: `${PARAM_LABELS_AR[act.param]} (${act.slot ? getSlotLabelAr(act.slot) : 'الأجزاء'})`,
          beforeAr: `${beforeVal}`,
          afterAr: `${afterVal}${act.mode === 'delta' ? ` (${act.value > 0 ? '+' : ''}${act.value})` : ''}`,
        });
        if (targets.some((t) => t.scaledProportionally)) {
          warningsAr.push('هذا الجزء معدّل يدويًا — قد يؤثر إعادة التوليد على التعديلات اليدوية.');
        }
        break;
      }
      case 'adjust_target_measurement': {
        const cur = state.targetMeas[act.key];
        const next = act.mode === 'delta' ? r1(clamp(cur + act.value, 15, 220)) : act.value;
        rows.push({
          labelAr: `المقاس المستهدف: ${MEAS_LABELS_AR[act.key]}`,
          beforeAr: `${cur} سم`,
          afterAr: `${next} سم`,
        });
        break;
      }
      case 'set_part_note':
        rows.push({
          labelAr: `ملاحظة (${act.slot ? getSlotLabelAr(act.slot) : 'الأجزاء'})`,
          beforeAr: '—',
          afterAr: act.noteAr,
        });
        break;
      case 'run_auto_fit':
        rows.push({
          labelAr: 'مواءمة تلقائية للقياسات',
          beforeAr: 'القياسات الحالية',
          afterAr: 'ضبط الياقة/الأكمام/الخصر تلقائياً',
        });
        break;
      case 'set_fabric_layout_prefs':
        if (act.fabricWidthCm !== undefined) {
          rows.push({
            labelAr: 'عرض القماش (خطة القص)',
            beforeAr: `${state.fabricWidthCm} سم`,
            afterAr: `${act.fabricWidthCm} سم`,
          });
        }
        if (act.fabricLayout !== undefined) {
          rows.push({
            labelAr: 'وضعية القماش',
            beforeAr: state.layMode === 'folded' ? 'مطوي' : 'مفتوح',
            afterAr: act.fabricLayout === 'folded' ? 'مطوي' : 'مفتوح',
          });
        }
        break;
    }
  }

  return { rows, warningsAr: Array.from(new Set(warningsAr)) };
}

export function applyPatternEditActions(
  actions: PatternEditAction[],
  state: PatternEditState,
): { nextState: PatternEditState; measurementsChanged: boolean } {
  let nextParts = state.placedParts.map((p) => ({
    ...p,
    part: {
      ...p.part,
      params: { ...p.part.params },
    },
    cutSpec: { ...p.cutSpec },
    fabricBadge: { ...p.fabricBadge },
  }));
  let seamAllowanceCm = state.seamAllowanceCm;
  let splitCorsetPanels = state.splitCorsetPanels;
  let fabricWidthCm = state.fabricWidthCm;
  let layMode = state.layMode;
  let targetMeas = { ...state.targetMeas };
  let measurementsChanged = false;
  let needsRelayout = false;

  for (const act of actions) {
    switch (act.type) {
      case 'set_seam_allowance':
        seamAllowanceCm = act.value;
        break;
      case 'set_split_corset_panels':
        splitCorsetPanels = act.value;
        break;
      case 'set_fabric_layout_prefs':
        if (act.fabricWidthCm !== undefined) fabricWidthCm = act.fabricWidthCm;
        if (act.fabricLayout !== undefined) layMode = act.fabricLayout;
        break;
      case 'adjust_target_measurement': {
        const cur = targetMeas[act.key];
        targetMeas[act.key] = act.mode === 'delta' ? r1(clamp(cur + act.value, 15, 220)) : act.value;
        measurementsChanged = true;
        break;
      }
      case 'set_part_flag': {
        nextParts = nextParts.map((item) => {
          if (act.slot && item.part.slot !== act.slot) return item;
          const nextCut = { ...item.cutSpec };
          const nextParams = { ...item.part.params };
          if (act.flag === 'onFold') nextCut.onFold = act.value;
          else if (act.flag === 'mirrorPair') nextCut.mirrorPair = act.value;
          else if (act.flag === 'includeDarts') nextParams.includeDarts = act.value;
          else if (act.flag === 'includeBoning') nextParams.includeBoning = act.value;
          else if (act.flag === 'includeLining') {
            nextParams.includeLining = act.value;
            if (act.value && nextCut.cutLining === 0) nextCut.cutLining = 1;
            if (!act.value) nextCut.cutLining = 0;
          }
          const gen = generateCadPart(item.part.slot, nextParams, targetMeas, { ...nextParams, cutSpec: nextCut });
          needsRelayout = true;
          return {
            ...item,
            part: { ...item.part, params: { ...nextParams, cutSpec: nextCut }, cutSpec: nextCut },
            cutSpec: nextCut,
            geometry: gen.geometry,
            anchors: gen.anchors,
          };
        });
        break;
      }
      case 'set_corset_panels': {
        nextParts = nextParts.map((item) => {
          if (item.part.slot !== 'corset') return item;
          const nextParams: PatternPartParams = { ...item.part.params, corsetPanels: act.value };
          const gen = generateCadPart('corset', nextParams, targetMeas, { ...nextParams, cutSpec: item.cutSpec });
          return {
            ...item,
            part: { ...item.part, params: nextParams },
            geometry: gen.geometry,
            anchors: gen.anchors,
          };
        });
        break;
      }
      case 'set_cut_spec': {
        nextParts = nextParts.map((item) => {
          if (act.slot && item.part.slot !== act.slot) return item;
          const nextCut = {
            ...(item.cutSpec || getDefaultCutSpecForSlot(item.part.slot)),
            ...(act.cutMain !== undefined ? { cutMain: act.cutMain } : {}),
            ...(act.cutLining !== undefined ? { cutLining: act.cutLining } : {}),
            ...(act.cutInterfacing !== undefined ? { cutInterfacing: act.cutInterfacing } : {}),
          };
          return {
            ...item,
            cutSpec: nextCut,
            part: { ...item.part, cutSpec: nextCut },
          };
        });
        break;
      }
      case 'set_fabric_badge': {
        nextParts = nextParts.map((item) => {
          if (act.slot && item.part.slot !== act.slot) return item;
          const nextBadge = {
            ...item.fabricBadge,
            ...(act.fabricNameAr !== undefined ? { fabricNameAr: act.fabricNameAr } : {}),
            ...(act.stretchPercent !== undefined ? { stretchPercent: act.stretchPercent } : {}),
            ...(act.isSheerOrLace !== undefined ? { isSheerOrLace: act.isSheerOrLace } : {}),
          };
          if (act.fabricNameAr && act.isSheerOrLace === undefined) {
            nextBadge.isSheerOrLace = computeFabricBadge(act.fabricNameAr, nextBadge.stretchPercent).isSheerOrLace;
          }
          return {
            ...item,
            fabricBadge: nextBadge,
            part: { ...item.part, fabricBadge: nextBadge },
          };
        });
        break;
      }
      case 'set_part_param': {
        nextParts = nextParts.map((item) => {
          if (act.slot && item.part.slot !== act.slot) return item;
          const [min, max] = PARAM_BOUNDS[act.param];
          const cur = Number(item.part.params?.[act.param] ?? min);
          const nextVal = act.mode === 'delta' ? r1(clamp(cur + act.value, min, max)) : r1(clamp(act.value, min, max));
          const nextParams: PatternPartParams = { ...item.part.params, [act.param]: nextVal };
          const gen = generateCadPart(item.part.slot, nextParams, targetMeas, { ...nextParams, cutSpec: item.cutSpec });
          needsRelayout = true;
          return {
            ...item,
            part: { ...item.part, params: nextParams },
            geometry: gen.geometry,
            anchors: gen.anchors,
            scaledProportionally: false,
          };
        });
        break;
      }
      case 'set_part_note': {
        nextParts = nextParts.map((item) => {
          if (act.slot && item.part.slot !== act.slot) return item;
          return {
            ...item,
            cutSpec: { ...item.cutSpec, noteAr: act.noteAr },
            part: { ...item.part, notesAr: act.noteAr },
          };
        });
        break;
      }
      case 'run_auto_fit': {
        const fitRes = autoFitDependentParts(nextParts);
        nextParts = fitRes.parts;
        needsRelayout = true;
        break;
      }
    }
  }

  if (measurementsChanged) {
    nextParts = nextParts.map((item) => {
      const s = scalePartToMeasurements(item.part, targetMeas);
      return {
        ...item,
        geometry: s.geometry,
        anchors: s.anchors,
        cutSpec: item.cutSpec,
        fabricBadge: item.fabricBadge,
        scaledProportionally: s.scaledProportionally,
      };
    });
    needsRelayout = true;
  }

  if (needsRelayout && nextParts.length > 0) {
    nextParts = autoLayoutParts(nextParts);
  }

  return {
    nextState: {
      placedParts: nextParts,
      seamAllowanceCm,
      splitCorsetPanels,
      fabricWidthCm,
      layMode,
      targetMeas,
    },
    measurementsChanged,
  };
}
