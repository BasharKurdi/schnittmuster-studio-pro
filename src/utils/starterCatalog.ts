import {
  DEFAULT_BASE_MEASUREMENTS,
  PATTERN_SLOT_META,
  getSlotLabelAr,
  type BaseMeasurements,
  type PatternPartParams,
  type PatternSlot,
  type SavedPatternPart,
} from '../types/patternPart';
import { computeFabricBadge, generateCadPart, type EntryFormContext } from './cadPartGenerator';

export interface StarterTemplate {
  id: string;
  titleAr: string;
  descriptionAr: string;
  difficultyAr: 'سهل' | 'متوسط' | 'متقدم';
  estimatedHoursAr: string;
  fabricTipAr: string;
  slots: PatternSlot[];
  defaultSeamAllowanceCm: 0 | 1 | 1.5 | 2;
  buildTemplateParts: (baseMeasurements?: BaseMeasurements) => SavedPatternPart[];
}

function makeCatalogPart(
  templateId: string,
  templateTitle: string,
  slot: PatternSlot,
  ctx: EntryFormContext,
  baseMeasurements: BaseMeasurements,
  overrides?: Partial<PatternPartParams>,
): SavedPatternPart {
  const gen = generateCadPart(slot, ctx, baseMeasurements, overrides);
  const color = PATTERN_SLOT_META.find((m) => m.slot === slot)?.defaultColor || '#0284c7';
  const nowIso = new Date().toISOString();
  return {
    id: `catalog_${templateId}_${slot}`,
    nameAr: `${getSlotLabelAr(slot)} — ${templateTitle.split(' ').slice(0, 3).join(' ')}`,
    slot,
    sourceLabelAr: getSlotLabelAr(slot),
    color,
    sourceTitle: templateTitle,
    verified: true,
    baseMeasurements: gen.baseMeasurements,
    anchors: gen.anchors,
    params: gen.params,
    geometry: gen.geometry,
    notesAr: `قالب بداية محلي (${templateTitle})`,
    cutSpec: gen.cutSpec,
    fabricBadge: computeFabricBadge(gen.params.fabricSpecific, gen.params.stretchPercent),
    createdAt: nowIso,
    updatedAt: nowIso,
  };
}

export const STARTER_CATALOG: StarterTemplate[] = [
  {
    id: 'evening_corset_6',
    titleAr: 'فستان سهرة بكورسيه 6 ألواح وتنورة واسعة',
    descriptionAr: 'كورسيه منظم بـ 3 ألواح لكل نصف مع عظام + تنورة واسعة مبطّنة + شريط إغلاق.',
    difficultyAr: 'متقدم',
    estimatedHoursAr: '8–12 ساعة',
    fabricTipAr: 'ساتان ثقيل أو ميكادو مع بطانة قطنية/ساتان وفازلين للكورسيه.',
    slots: ['corset', 'skirt', 'closure_strip'],
    defaultSeamAllowanceCm: 1.5,
    buildTemplateParts: (m = DEFAULT_BASE_MEASUREMENTS) => [
      makeCatalogPart('evening_corset_6', 'فستان سهرة بكورسيه', 'corset', { fabricSpecific: 'satin', stretchPercent: 0, fit: 'tight', corsetPanels: 6 }, m, { includeBoning: true, corsetPanels: 3, includeLining: true }),
      makeCatalogPart('evening_corset_6', 'فستان سهرة بكورسيه', 'skirt', { fabricSpecific: 'satin', stretchPercent: 0, skirtStyle: 'flared', lengthPreset: 'floor' }, m, { includeLining: true }),
      makeCatalogPart('evening_corset_6', 'فستان سهرة بكورسيه', 'closure_strip', { fabricSpecific: 'satin', stretchPercent: 0 }, m),
    ],
  },
  {
    id: 'lace_long_sleeve',
    titleAr: 'فستان دانتيل بكم طويل وياقة دائرية',
    descriptionAr: 'صدر مع سجاف رقبة وأكمام طويلة وتنورة مبطّنة — مناسب للدانتيل.',
    difficultyAr: 'متوسط',
    estimatedHoursAr: '6–8 ساعات',
    fabricTipAr: 'دانتيل ناعم مع بطانة كاملة وإبرة رفيعة مقاس 70.',
    slots: ['bodice', 'neckline', 'sleeve_right', 'sleeve_left', 'skirt'],
    defaultSeamAllowanceCm: 1.5,
    buildTemplateParts: (m = DEFAULT_BASE_MEASUREMENTS) => [
      makeCatalogPart('lace_long_sleeve', 'فستان دانتيل', 'bodice', { fabricSpecific: 'lace', stretchPercent: 0, fit: 'regular' }, m, { includeLining: true, includeDarts: true }),
      makeCatalogPart('lace_long_sleeve', 'فستان دانتيل', 'neckline', { fabricSpecific: 'lace', stretchPercent: 0, neckline: 'crew' }, m),
      makeCatalogPart('lace_long_sleeve', 'فستان دانتيل', 'sleeve_right', { fabricSpecific: 'lace', stretchPercent: 0, sleeveType: 'setIn' }, m),
      makeCatalogPart('lace_long_sleeve', 'فستان دانتيل', 'sleeve_left', { fabricSpecific: 'lace', stretchPercent: 0, sleeveType: 'setIn' }, m),
      makeCatalogPart('lace_long_sleeve', 'فستان دانتيل', 'skirt', { fabricSpecific: 'lace', stretchPercent: 0, skirtStyle: 'aline', lengthPreset: 'maxi' }, m, { includeLining: true }),
    ],
  },
  {
    id: 'mermaid_train_slit',
    titleAr: 'فستان حوريات ضيق بذيل وشق',
    descriptionAr: 'قصة ضيقة بكورسيه وتنورة حوريات مع ذيل خلفي وشق أنيق.',
    difficultyAr: 'متقدم',
    estimatedHoursAr: '9–13 ساعة',
    fabricTipAr: 'كريب ثقيل أو ساتان بقليل من الليونة لراحة المشي.',
    slots: ['corset', 'skirt', 'train', 'slit'],
    defaultSeamAllowanceCm: 1.5,
    buildTemplateParts: (m = DEFAULT_BASE_MEASUREMENTS) => [
      makeCatalogPart('mermaid_train_slit', 'فستان حوريات', 'corset', { fabricSpecific: 'crepe', stretchPercent: 5, fit: 'tight' }, m, { includeBoning: true, corsetPanels: 3 }),
      makeCatalogPart('mermaid_train_slit', 'فستان حوريات', 'skirt', { fabricSpecific: 'crepe', stretchPercent: 5, skirtStyle: 'pencil', lengthPreset: 'floor' }, m, { includeLining: true }),
      makeCatalogPart('mermaid_train_slit', 'فستان حوريات', 'train', { fabricSpecific: 'crepe', stretchPercent: 5 }, m),
      makeCatalogPart('mermaid_train_slit', 'فستان حوريات', 'slit', { fabricSpecific: 'crepe', stretchPercent: 5 }, m),
    ],
  },
  {
    id: 'blouse_collar_pocket',
    titleAr: 'طقم بلوزة بياقة وأكمام مع جيب',
    descriptionAr: 'بلوزة عملية بياقة كلاسيكية وأكمام طويلة وجيب أمامي.',
    difficultyAr: 'سهل',
    estimatedHoursAr: '3–5 ساعات',
    fabricTipAr: 'قطن أو كتان أو بوبلين خفيف مع فازلين للياقة.',
    slots: ['bodice', 'collar', 'sleeve_right', 'sleeve_left', 'pocket'],
    defaultSeamAllowanceCm: 1.5,
    buildTemplateParts: (m = DEFAULT_BASE_MEASUREMENTS) => [
      makeCatalogPart('blouse_collar_pocket', 'بلوزة بياقة', 'bodice', { fabricSpecific: 'cotton', stretchPercent: 0, fit: 'regular' }, m, { includeDarts: true, includeLining: false }),
      makeCatalogPart('blouse_collar_pocket', 'بلوزة بياقة', 'collar', { fabricSpecific: 'cotton', stretchPercent: 0, collarType: 'shirt' }, m),
      makeCatalogPart('blouse_collar_pocket', 'بلوزة بياقة', 'sleeve_right', { fabricSpecific: 'cotton', stretchPercent: 0, sleeveType: 'setIn' }, m),
      makeCatalogPart('blouse_collar_pocket', 'بلوزة بياقة', 'sleeve_left', { fabricSpecific: 'cotton', stretchPercent: 0, sleeveType: 'setIn' }, m),
      makeCatalogPart('blouse_collar_pocket', 'بلوزة بياقة', 'pocket', { fabricSpecific: 'cotton', stretchPercent: 0 }, m),
    ],
  },
  {
    id: 'pleated_skirt_waistband',
    titleAr: 'تنورة بكسر وحزام خصر',
    descriptionAr: 'تنورة أنيقة بحزام خصر مقوى ومنطقة كسرات مع شق خلفي.',
    difficultyAr: 'سهل',
    estimatedHoursAr: '2–4 ساعات',
    fabricTipAr: 'كريب متوسط أو صوف خفيف يحافظ على كيّ الكسرات.',
    slots: ['skirt', 'waistband', 'pleat_zone', 'slit'],
    defaultSeamAllowanceCm: 1.5,
    buildTemplateParts: (m = DEFAULT_BASE_MEASUREMENTS) => [
      makeCatalogPart('pleated_skirt_waistband', 'تنورة بكسر', 'skirt', { fabricSpecific: 'crepe', stretchPercent: 0, skirtStyle: 'pleated', lengthPreset: 'midi' }, m),
      makeCatalogPart('pleated_skirt_waistband', 'تنورة بكسر', 'waistband', { fabricSpecific: 'crepe', stretchPercent: 0 }, m),
      makeCatalogPart('pleated_skirt_waistband', 'تنورة بكسر', 'pleat_zone', { fabricSpecific: 'crepe', stretchPercent: 0 }, m),
      makeCatalogPart('pleated_skirt_waistband', 'تنورة بكسر', 'slit', { fabricSpecific: 'crepe', stretchPercent: 0 }, m),
    ],
  },
  {
    id: 'standalone_corset_8',
    titleAr: 'كورسيه منفصل بـ 8 ألواح وعظام',
    descriptionAr: 'كورسيه احترافي بـ 4 ألواح لكل نصف (8 إجمالاً) مع عظام وبطانة وإغلاق.',
    difficultyAr: 'متقدم',
    estimatedHoursAr: '6–9 ساعات',
    fabricTipAr: 'ساتان أو بروكار ثابت (0% تمدد) مع فازلين قوي وبطانة قطنية.',
    slots: ['corset', 'closure_strip'],
    defaultSeamAllowanceCm: 1.5,
    buildTemplateParts: (m = DEFAULT_BASE_MEASUREMENTS) => [
      makeCatalogPart('standalone_corset_8', 'كورسيه 8 ألواح', 'corset', { fabricSpecific: 'satin', stretchPercent: 0, fit: 'tight', corsetPanels: 8 }, m, { includeBoning: true, corsetPanels: 4, includeLining: true }),
      makeCatalogPart('standalone_corset_8', 'كورسيه 8 ألواح', 'closure_strip', { fabricSpecific: 'satin', stretchPercent: 0 }, m),
    ],
  },
  {
    id: 'simple_daily_dress',
    titleAr: 'فستان بسيط للمناسبات اليومية',
    descriptionAr: 'تصميم مريح وسهل التنفيذ: صدر + فتحة رقبة + تنورة + حزام خصر.',
    difficultyAr: 'سهل',
    estimatedHoursAr: '3–4 ساعات',
    fabricTipAr: 'قطن أو فيسكوز أو كريب ناعم.',
    slots: ['bodice', 'neckline', 'skirt', 'waistband'],
    defaultSeamAllowanceCm: 1.5,
    buildTemplateParts: (m = DEFAULT_BASE_MEASUREMENTS) => [
      makeCatalogPart('simple_daily_dress', 'فستان يومي', 'bodice', { fabricSpecific: 'cotton', stretchPercent: 0, fit: 'regular' }, m, { includeDarts: true, includeLining: false }),
      makeCatalogPart('simple_daily_dress', 'فستان يومي', 'neckline', { fabricSpecific: 'cotton', stretchPercent: 0, neckline: 'vneck' }, m),
      makeCatalogPart('simple_daily_dress', 'فستان يومي', 'skirt', { fabricSpecific: 'cotton', stretchPercent: 0, skirtStyle: 'aline', lengthPreset: 'midi' }, m, { includeLining: false }),
      makeCatalogPart('simple_daily_dress', 'فستان يومي', 'waistband', { fabricSpecific: 'cotton', stretchPercent: 0 }, m),
    ],
  },
  {
    id: 'stand_collar_detail_dress',
    titleAr: 'فستان بياقة واقفة وتفاصيل زخرفية',
    descriptionAr: 'فستان أنيق بياقة واقفة وأكمام وتنورة مع قطعة زخرفة يدوية.',
    difficultyAr: 'متوسط',
    estimatedHoursAr: '5–7 ساعات',
    fabricTipAr: 'شيفون مبطّن أو ساتان حريري مع فازلين خفيف للياقة الواقفة.',
    slots: ['bodice', 'collar', 'sleeve_right', 'sleeve_left', 'skirt', 'detail'],
    defaultSeamAllowanceCm: 1.5,
    buildTemplateParts: (m = DEFAULT_BASE_MEASUREMENTS) => [
      makeCatalogPart('stand_collar_detail_dress', 'فستان بياقة واقفة', 'bodice', { fabricSpecific: 'chiffon', stretchPercent: 0, fit: 'regular' }, m, { includeLining: true }),
      makeCatalogPart('stand_collar_detail_dress', 'فستان بياقة واقفة', 'collar', { fabricSpecific: 'chiffon', stretchPercent: 0, collarType: 'stand' }, m),
      makeCatalogPart('stand_collar_detail_dress', 'فستان بياقة واقفة', 'sleeve_right', { fabricSpecific: 'chiffon', stretchPercent: 0, sleeveType: 'setIn' }, m),
      makeCatalogPart('stand_collar_detail_dress', 'فستان بياقة واقفة', 'sleeve_left', { fabricSpecific: 'chiffon', stretchPercent: 0, sleeveType: 'setIn' }, m),
      makeCatalogPart('stand_collar_detail_dress', 'فستان بياقة واقفة', 'skirt', { fabricSpecific: 'chiffon', stretchPercent: 0, skirtStyle: 'flared', lengthPreset: 'maxi' }, m, { includeLining: true }),
      makeCatalogPart('stand_collar_detail_dress', 'فستان بياقة واقفة', 'detail', { fabricSpecific: 'lace', stretchPercent: 0 }, m),
    ],
  },
];
