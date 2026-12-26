import {
  getSlotLabelAr,
  type PatternSlot,
} from '../types/patternPart';
import { formatCutSpecSummaryAr } from './cadPartGenerator';
import type { ConnectionCheckRow, PlacedAssemblyPart } from './patternAssembly';

export type SewingPhaseKey =
  | 'prep'
  | 'darts_corset'
  | 'bodice_closure'
  | 'collar_sleeves'
  | 'skirt_details'
  | 'finishing';

export interface SewingGuideStep {
  id: string;
  phaseKey: SewingPhaseKey;
  phaseTitleAr: string;
  titleAr: string;
  descriptionAr: string;
  tipAr?: string;
  estimatedMinutes?: number;
  relatedSlots: PatternSlot[];
  isWarning?: boolean;
}

export interface SewingGuideInput {
  parts: PlacedAssemblyPart[];
  seamAllowanceCm: number;
  splitCorsetPanels: boolean;
  connectionRows: ConnectionCheckRow[];
}

export interface SewingGuideResult {
  steps: SewingGuideStep[];
  totalMinutes: number;
  phases: Array<{ key: SewingPhaseKey; titleAr: string; steps: SewingGuideStep[] }>;
}

const PHASE_TITLES: Record<SewingPhaseKey, string> = {
  prep: '1. التحضير والقص والفازلين',
  darts_corset: '2. البنس ولوحات الكورسيه والعظام',
  bodice_closure: '3. الصدر والظهر والإغلاق',
  collar_sleeves: '4. الكتف والياقة والأكمام',
  skirt_details: '5. التنورة والخصر والذيل والتفاصيل',
  finishing: '6. الكيّ النهائي والتجربة والتشطيب',
};

function escHtml(s: string): string {
  return String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function buildSewingGuide(input: SewingGuideInput): SewingGuideResult {
  const { parts, seamAllowanceCm, splitCorsetPanels, connectionRows } = input;
  const steps: SewingGuideStep[] = [];
  if (!parts.length) {
    return { steps: [], totalMinutes: 0, phases: [] };
  }

  const bySlot = (slot: PatternSlot) => parts.filter((p) => p.part.slot === slot);
  const hasSlot = (slot: PatternSlot) => bySlot(slot).length > 0;
  const hasInterfacing = parts.some((p) => (p.cutSpec?.cutInterfacing || 0) > 0);
  const hasLining = parts.some((p) => (p.cutSpec?.cutLining || 0) > 0 || p.part.params?.includeLining);
  const hasSheerOrLace = parts.some((p) => Boolean(p.fabricBadge?.isSheerOrLace));
  const maxStretch = Math.max(0, ...parts.map((p) => Number(p.fabricBadge?.stretchPercent || 0)));
  const hasRedWarning = connectionRows.some((r) => r.status === 'red');
  const hasCorset = hasSlot('corset');
  const hasDarts = parts.some((p) => p.part.params?.includeDarts !== false && (p.part.slot === 'bodice' || p.part.slot === 'skirt'));
  const hasBoning = parts.some((p) => p.part.slot === 'corset' && p.part.params?.includeBoning !== false);

  const add = (step: Omit<SewingGuideStep, 'phaseTitleAr'>) => {
    steps.push({ ...step, phaseTitleAr: PHASE_TITLES[step.phaseKey] });
  };

  // ── PHASE 1: Prep, Cutting & Interfacing ──
  add({
    id: 'prep_check_print',
    phaseKey: 'prep',
    titleAr: 'فحص طباعة الباترون وقص القطع',
    descriptionAr: `تأكد من قياس مربع التحقق (10×10 سم) قبل قص القماش، وانقل جميع علامات التطابق (الكرنات) وخط النسيج. هامش الخياطة المعتمد هو ${seamAllowanceCm} سم.`,
    tipAr: 'استخدم دبابيس رفيعة أو أثقال قص لتحافظ على دقة الحواف.',
    estimatedMinutes: 20,
    relatedSlots: parts.map((p) => p.part.slot),
  });

  if (hasInterfacing) {
    const intSlots = parts.filter((p) => (p.cutSpec?.cutInterfacing || 0) > 0).map((p) => p.part.slot);
    add({
      id: 'prep_interfacing',
      phaseKey: 'prep',
      titleAr: 'كوي الفازلين (الحشوة اللاصقة)',
      descriptionAr: 'ثبّت الفازلين على الوجه الخلفي للقطع المحددة بالضغط الهادئ بالمكواة دون سحب القماش لتجنب التمطيط.',
      tipAr: 'جرّب حرارة المكواة على قصاصة صغيرة أولاً.',
      estimatedMinutes: 12,
      relatedSlots: intSlots,
    });
  }

  if (hasSheerOrLace) {
    add({
      id: 'prep_sheer_lace',
      phaseKey: 'prep',
      titleAr: 'تنبيه للأقمشة الشفافة والدانتيل',
      descriptionAr: 'استخدم إبرة رفيعة (مقاس 60 أو 70) وخيوطاً ناعمة، وفضّل الخياطة الفرنسية (French Seam) أو التبطين النظيف لإخفاء الحواف.',
      estimatedMinutes: 10,
      relatedSlots: parts.filter((p) => p.fabricBadge?.isSheerOrLace).map((p) => p.part.slot),
      isWarning: true,
    });
  }

  if (maxStretch > 0) {
    add({
      id: 'prep_stretch',
      phaseKey: 'prep',
      titleAr: `تنبيه للقماش المطاطي (${maxStretch}%)`,
      descriptionAr: 'استخدم إبرة جيرسي/ستريتش (Ballpoint/Stretch) وغرزة زجزاج ضيقة أو أوفرلوك حتى لا تنقطع الخياطة عند التمدد.',
      estimatedMinutes: 5,
      relatedSlots: parts.filter((p) => (p.fabricBadge?.stretchPercent || 0) > 0).map((p) => p.part.slot),
      isWarning: true,
    });
  }

  if (hasCorset || hasRedWarning) {
    add({
      id: 'prep_muslin_warning',
      phaseKey: 'prep',
      titleAr: 'يُنصح بعمل قطعة تجربة (بروفة أولية)',
      descriptionAr: hasRedWarning
        ? 'توجد ملاحظة حمراء في فحص تطابق نقاط التوصيل — يُنصح بعمل بروفة سريعة على قماش رخيص للتأكد من المقاس قبل قص القماش الأساسي.'
        : 'الكورسيه قطعة دقيقة وملاصقة للجسم — يُنصح بعمل قطعة تجربة (قطعة تجربة / Muslin) لضبط الصدر والخصر قبل قص القماش الأساسي.',
      estimatedMinutes: 25,
      relatedSlots: hasCorset ? ['corset'] : parts.slice(0, 2).map((p) => p.part.slot),
      isWarning: true,
    });
  }

  // ── PHASE 2: Darts, Corset Panels & Boning ──
  if (hasDarts) {
    add({
      id: 'darts_sew',
      phaseKey: 'darts_corset',
      titleAr: 'خياطة البنس وكيّها',
      descriptionAr: 'خِط بنس الصدر والخصر من القاعدة باتجاه الرأس مع إنهاء الغرزة بسلاسة دون عقدة بارزة، ثم اكوِ بنس الصدر للأسفل وبنس الخصر باتجاه المنتصف.',
      estimatedMinutes: 15,
      relatedSlots: parts.filter((p) => p.part.slot === 'bodice' || p.part.slot === 'skirt').map((p) => p.part.slot),
    });
  }

  if (hasCorset) {
    const panelsPerHalf = bySlot('corset')[0]?.part.params?.corsetPanels || 3;
    add({
      id: 'corset_panels_sew',
      phaseKey: 'darts_corset',
      titleAr: `تجميع ألواح الكورسيه (${panelsPerHalf * 2} ألواح إجمالاً)`,
      descriptionAr: splitCorsetPanels
        ? 'طابق أرقام ألواح الكورسيه بالترتيب من الأمام إلى الخلف، وخِط كل لوحين وجهاً لوجه على هامش الخياطة المحدد، ثم افتح الهوامش بالمكواة على وسادة الكيّ.'
        : 'خِط خطوط تقسيم ألواح الكورسيه بدقة مع مطابقة علامات الخصر والصدر، ثم افتح هوامش الخياطة بالمكواة.',
      tipAr: 'قصّ شقوقاً صغيرة (Clips) عند انحناءة الخصر لتسهيل فرد القماش.',
      estimatedMinutes: 35,
      relatedSlots: ['corset'],
    });

    if (hasBoning) {
      add({
        id: 'corset_boning_channels',
        phaseKey: 'darts_corset',
        titleAr: 'تجهيز مجاري العظام وإدخال عظام الكورسيه',
        descriptionAr: 'خِط مجاري العظام على هوامش الخياطة أو على شريط مخصص، ثم قصّ العظام أقصر بمقدار 1.5 سم من الطول الكلي وأدخلها بعد تغليف أطرافها بشريط حماية.',
        tipAr: 'لا تجعل العظام تصل إلى خط الخياطة العلوي أو السفلي حتى لا تكسر الإبرة.',
        estimatedMinutes: 25,
        relatedSlots: ['corset'],
      });
    }
  }

  // ── PHASE 3: Bodice, Back & Closure ──
  if (hasSlot('bodice') || hasCorset) {
    add({
      id: 'bodice_sides',
      phaseKey: 'bodice_closure',
      titleAr: 'إغلاق الخياطات الجانبية للصدر',
      descriptionAr: 'ضع الأمام والخلف وجهاً لوجه وطابق علامات الإبط والخصر، ثم خِط الجوانب وافتح هوامش الخياطة بالمكواة.',
      estimatedMinutes: 15,
      relatedSlots: hasCorset ? ['corset'] : ['bodice'],
    });
  }

  if (hasSlot('closure_strip')) {
    add({
      id: 'closure_install',
      phaseKey: 'bodice_closure',
      titleAr: 'تركيب مرد الأزرار أو السحاب',
      descriptionAr: 'ثبّت شريط الإغلاق أو السحاب المخفي بدقة مع السراجة المؤقتة أولاً لضمان استقامة الخط وتطابق الطرفين.',
      estimatedMinutes: 20,
      relatedSlots: ['closure_strip'],
    });
  }

  if (hasLining) {
    add({
      id: 'lining_attach',
      phaseKey: 'bodice_closure',
      titleAr: 'تجهيز البطانة وتثبيتها مع القماش الأساسي',
      descriptionAr: 'جمّع قطع البطانة بنفس خطوات القماش الأساسي، ثم ثبّت البطانة عند فتحة الرقبة وخط الإغلاق واقلبها للداخل مع عمل غرزة تثبيت داخلية (Understitch).',
      estimatedMinutes: 25,
      relatedSlots: parts.filter((p) => (p.cutSpec?.cutLining || 0) > 0).map((p) => p.part.slot),
    });
  }

  // ── PHASE 4: Shoulders, Collar & Sleeves ──
  if (hasSlot('bodice') || hasSlot('collar') || hasSlot('neckline')) {
    add({
      id: 'shoulders_collar',
      phaseKey: 'collar_sleeves',
      titleAr: hasSlot('collar') ? 'خياطة الكتف وتركيب الياقة' : 'خياطة الكتف وتنظيف فتحة الرقبة',
      descriptionAr: hasSlot('collar')
        ? 'أغلق خياطات الكتف أولاً، ثم جهّز الياقة وركّبها على فتحة الرقبة مع مطابقة علامة منتصف الخلف والكتفين.'
        : 'أغلق خياطات الكتف ثم ثبّت سجاف فتحة الرقبة واقلبه للداخل مع كيّ نظيف.',
      tipAr: connectionRows.find((r) => r.id === 'collar-upper')?.detailAr,
      estimatedMinutes: 20,
      relatedSlots: (['bodice', 'collar', 'neckline'] as PatternSlot[]).filter(hasSlot),
    });
  }

  if (hasSlot('sleeve_right') || hasSlot('sleeve_left')) {
    const sleeveWarn = connectionRows.find((r) => r.id.startsWith('sleeve_'));
    add({
      id: 'sleeves_setin',
      phaseKey: 'collar_sleeves',
      titleAr: 'تشريب رأس الكم وتركيب الأكمام',
      descriptionAr: 'اعمل سطرين من غرزة التجميع الواسعة على رأس الكم، واسحب الخيط بلطف لتشريب الزيادة ومطابقة علامات الأمام والكتف في حفرة الإبط دون كسرات.',
      tipAr: sleeveWarn?.detailAr || 'التشريب المثالي لرأس الكم يكون بين 0 و 4 سم.',
      estimatedMinutes: 25,
      relatedSlots: (['sleeve_right', 'sleeve_left'] as PatternSlot[]).filter(hasSlot),
    });
  }

  // ── PHASE 5: Skirt, Waistband, Train & Details ──
  if (hasSlot('skirt') || hasSlot('waistband')) {
    add({
      id: 'skirt_waist_join',
      phaseKey: 'skirt_details',
      titleAr: hasSlot('waistband') ? 'تجميع التنورة وتركيب الكمر / الحزام' : 'تجميع التنورة وتوصيلها بالخصر',
      descriptionAr: 'أغلق جوانب التنورة وطابق خط الخصر مع الجزء العلوي أو الكمر بدبابيس متوزعة بالتساوي قبل الخياطة.',
      tipAr: connectionRows.find((r) => r.id.includes('skirt') || r.id.includes('waistband'))?.detailAr,
      estimatedMinutes: 25,
      relatedSlots: (['skirt', 'waistband'] as PatternSlot[]).filter(hasSlot),
    });
  }

  if (hasSlot('train')) {
    add({
      id: 'train_finish',
      phaseKey: 'skirt_details',
      titleAr: 'تجهيز الذيل وتثبيت الحافة',
      descriptionAr: 'ركّب قطعة الذيل بسلاسة مع الخلف وتأكد من توازن انسيابية القماش على الأرض قبل تنظيف الحافة السفلية بشريط الكرينولين أو ثنية رفيعة.',
      estimatedMinutes: 20,
      relatedSlots: ['train'],
    });
  }

  if (hasSlot('pocket')) {
    add({
      id: 'pocket_attach',
      phaseKey: 'skirt_details',
      titleAr: 'تجهيز وتركيب الجيوب',
      descriptionAr: 'اكوِ حواف الجيب أولاً وثبّته في موضعه المحدد مع تقوية الزوايا العلوية بغرزة تثبيت مزدوجة.',
      estimatedMinutes: 15,
      relatedSlots: ['pocket'],
    });
  }

  if (hasSlot('pleat_zone')) {
    add({
      id: 'pleats_form',
      phaseKey: 'skirt_details',
      titleAr: 'تشكيل الكسرات أو الزم وتثبيتها',
      descriptionAr: 'طابق علامات الكسرات وثبّتها بسراجة خفيفة وكيّ بالبخار قبل وصلها بقطعة الخصر.',
      estimatedMinutes: 15,
      relatedSlots: ['pleat_zone'],
    });
  }

  if (hasSlot('slit')) {
    add({
      id: 'slit_finish',
      phaseKey: 'skirt_details',
      titleAr: 'تنظيف الفتحة / الشق وتقوية نهايتها',
      descriptionAr: 'نظّف حواف الشق بالبطانة أو السجاف واعمل غرزة تثبيت قوية عند بداية الفتحة لمنع التمزق أثناء المشي.',
      estimatedMinutes: 12,
      relatedSlots: ['slit'],
    });
  }

  if (hasSlot('detail')) {
    add({
      id: 'detail_applique',
      phaseKey: 'skirt_details',
      titleAr: 'تثبيت الزخارف والورود اليدوية',
      descriptionAr: 'ثبّت القطع الزخرفية (ورود / دانتيل / تطريز) يدوياً بغرز خفية بعد الانتهاء من الخياطات الأساسية.',
      estimatedMinutes: 15,
      relatedSlots: ['detail'],
    });
  }

  // ── PHASE 6: Final Press, Fitting & Hemming ──
  add({
    id: 'final_fitting_hem',
    phaseKey: 'finishing',
    titleAr: 'البروفة النهائية وضبط طول الذيل والكيّ الأخير',
    descriptionAr: 'جرّب القطعة للتأكد من توازن الطول، ثم أنهِ الذيل السفلـي واكوِ التصميم كاملاً بحرارة مناسبة لنوع القماش.',
    tipAr: hasSheerOrLace ? 'استخدم قطعة قماش قطنية عازلة عند كيّ الدانتيل أو التول.' : 'اكوِ كل خياطة من الداخل أولاً للحصول على مظهر احترافي.',
    estimatedMinutes: 20,
    relatedSlots: parts.map((p) => p.part.slot),
  });

  const phaseOrder: SewingPhaseKey[] = [
    'prep',
    'darts_corset',
    'bodice_closure',
    'collar_sleeves',
    'skirt_details',
    'finishing',
  ];

  const phases = phaseOrder
    .map((key) => ({
      key,
      titleAr: PHASE_TITLES[key],
      steps: steps.filter((s) => s.phaseKey === key),
    }))
    .filter((ph) => ph.steps.length > 0);

  const totalMinutes = steps.reduce((acc, s) => acc + (s.estimatedMinutes || 0), 0);
  return { steps, totalMinutes, phases };
}

export function buildSewingGuideHtmlDocument(
  guide: SewingGuideResult,
  parts: PlacedAssemblyPart[],
  seamAllowanceCm: number,
): string {
  const cutRows = parts
    .map(
      (p) =>
        `<tr><td>${escHtml(p.part.nameAr)}</td><td>${escHtml(p.fabricBadge.fabricNameAr)} (${p.fabricBadge.stretchPercent}%)</td><td>${escHtml(formatCutSpecSummaryAr(p.cutSpec))}</td><td>${p.geometry.widthCm}×${p.geometry.heightCm} سم</td></tr>`,
    )
    .join('');

  const phasesHtml = guide.phases
    .map(
      (ph) =>
        `<section class="phase"><h2>${escHtml(ph.titleAr)}</h2>` +
        ph.steps
          .map(
            (st) =>
              `<div class="step${st.isWarning ? ' warn' : ''}">` +
              `<label><input type="checkbox"/> <strong>${escHtml(st.titleAr)}</strong>${st.estimatedMinutes ? ` <span class="time">(~${st.estimatedMinutes} دقيقة)</span>` : ''}</label>` +
              `<p>${escHtml(st.descriptionAr)}</p>` +
              (st.tipAr ? `<div class="tip">نصيحة: ${escHtml(st.tipAr)}</div>` : '') +
              `</div>`,
          )
          .join('') +
        `</section>`,
    )
    .join('\n');

  return [
    `<!DOCTYPE html><html dir="rtl" lang="ar"><head><meta charset="utf-8"/>`,
    `<title>دليل الخياطة خطوة بخطوة</title>`,
    `<style>`,
    `body{font-family:system-ui,-apple-system,sans-serif;max-width:840px;margin:20px auto;padding:0 16px;color:#0f172a;line-height:1.6;}`,
    `h1{font-size:20px;margin-bottom:4px;} .meta{font-size:12px;color:#475569;margin-bottom:16px;}`,
    `table{width:100%;border-collapse:collapse;font-size:12px;margin-bottom:20px;} th,td{border:1px solid #cbd5e1;padding:6px 8px;text-align:right;} th{background:#0f172a;color:#fff;}`,
    `.phase{margin-bottom:18px;} .phase h2{font-size:15px;border-bottom:2px solid #e2e8f0;padding-bottom:4px;margin-bottom:10px;}`,
    `.step{border:1px solid #e2e8f0;border-radius:8px;padding:10px 12px;margin-bottom:8px;} .step.warn{border-color:#f59e0b;background:#fffbeb;}`,
    `.step p{margin:4px 0 0;font-size:13px;color:#334155;} .time{font-size:11px;color:#64748b;font-weight:normal;} .tip{margin-top:6px;font-size:12px;color:#0369a1;}`,
    `@media print{.no-print{display:none!important;}}`,
    `</style></head><body>`,
    `<div style="display:flex;justify-content:space-between;align-items:center;"><h1>دليل الخياطة خطوة بخطوة</h1><button class="no-print" onclick="window.print()" style="padding:6px 12px;cursor:pointer;">طباعة</button></div>`,
    `<div class="meta">عدد الخطوات: ${guide.steps.length} · الوقت التقديري الإجمالي: ~${guide.totalMinutes} دقيقة · هامش الخياطة: ${seamAllowanceCm} سم</div>`,
    `<table><thead><tr><th>القطعة</th><th>القماش</th><th>الكميات</th><th>المقاس</th></tr></thead><tbody>${cutRows}</tbody></table>`,
    phasesHtml,
    `</body></html>`,
  ].join('\n');
}

export function buildSewingGuidePrintSection(guide: SewingGuideResult): string {
  const lines = guide.steps
    .slice(0, 14)
    .map((st, idx) => `${idx + 1}. ${st.titleAr}${st.estimatedMinutes ? ` (~${st.estimatedMinutes} د)` : ''}`);
  return lines.join('\n');
}

export { getSlotLabelAr };
