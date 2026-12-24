import type { Pt } from './geometry.ts';
import { buildExtraShapeLibrary, EXTRA_SHAPE_IDS } from './shapeLibraryExtra.ts';

export interface ShapeMetrics {
  bust: number;
  waist: number;
  hip: number;
  shoulder: number;
  sleeveLength: number;
  neckHalf: number;
  armhole: number;
  skirtLength: number;
}

export interface ParametricShapeDef {
  id: string;
  category: string;
  nameAr: string;
  nameEn: string;
  cutQty: number;
  onFold: boolean;
  noteAr: string;
  buildPts: (m: ShapeMetrics) => Pt[];
}

type Archetype =
  | 'strip'
  | 'curved_collar'
  | 'sailor'
  | 'sleeve_puff'
  | 'sleeve_bell'
  | 'sleeve_raglan'
  | 'sleeve_batwing'
  | 'sleeve_bishop'
  | 'sleeve_tulip'
  | 'pocket_rect'
  | 'pocket_pointed'
  | 'pocket_curved'
  | 'pocket_bag'
  | 'flap_pointed'
  | 'hood'
  | 'cape'
  | 'peplum'
  | 'godet'
  | 'yoke'
  | 'facing_curve'
  | 'bow'
  | 'tab'
  | 'bib'
  | 'panel';

interface ShapeSeed {
  id: string;
  cat: string;
  ar: string;
  en: string;
  qty: number;
  fold?: boolean;
  arch: Archetype;
  w?: number;
  h?: number;
  scaleBy?: 'neck' | 'waist' | 'hip' | 'bust' | 'armhole' | 'shoulder' | 'sleeve' | 'skirt';
}

function buildArchetypePts(s: ShapeSeed, m: ShapeMetrics): Pt[] {
  const ref =
    s.scaleBy === 'neck' ? m.neckHalf
      : s.scaleBy === 'waist' ? m.waist / 2
        : s.scaleBy === 'hip' ? m.hip / 2
          : s.scaleBy === 'bust' ? m.bust / 2
            : s.scaleBy === 'armhole' ? m.armhole
              : s.scaleBy === 'shoulder' ? m.shoulder / 2
                : s.scaleBy === 'sleeve' ? m.sleeveLength
                  : s.scaleBy === 'skirt' ? m.skirtLength
                    : 0;

  const w = Math.max(4, Math.min(76, s.w || (ref > 0 ? ref : 24)));
  const h = Math.max(3, Math.min(85, s.h || 14));

  switch (s.arch) {
    case 'strip':
      return [[0, 0], [w, 0], [w, h], [0, h]];
    case 'curved_collar':
      return [[0, h * 0.25], [w * 0.5, 0], [w, h * 0.15], [w + 1.5, h], [w * 0.5, h * 0.88], [0, h]];
    case 'sailor':
      return [[0, 0], [w, 0], [w + 2, h * 0.65], [w * 0.6, h], [w * 0.35, h * 0.7], [0, h * 0.7]];
    case 'sleeve_puff': {
      const sc = Math.max(0.8, Math.min(1.35, m.armhole / 44));
      const sw = 44 * sc;
      return [[0, 16], [sw * 0.14, 6], [sw * 0.35, 1], [sw * 0.5, 0], [sw * 0.65, 1], [sw * 0.86, 6], [sw, 16], [sw * 0.9, h], [sw * 0.5, h + 2], [sw * 0.1, h]];
    }
    case 'sleeve_bell': {
      const sc = Math.max(0.8, Math.min(1.35, m.armhole / 44));
      const sw = 34 * sc;
      return [[4, 14], [sw * 0.3, 4], [sw * 0.5, 0], [sw * 0.7, 4], [sw - 4, 14], [sw + 8, h], [sw * 0.5, h + 2], [-8, h]];
    }
    case 'sleeve_raglan':
      return [[w * 0.35, 0], [w * 0.65, 0], [w * 0.95, 16], [w, 26], [w * 0.84, h], [w * 0.16, h], [0, 26], [w * 0.05, 16]];
    case 'sleeve_batwing':
      return [[0, 4], [w * 0.5, 0], [w, 4], [w + 4, h * 0.48], [w * 0.75, h], [w * 0.25, h], [-4, h * 0.48]];
    case 'sleeve_bishop':
      return [[w * 0.2, 14], [w * 0.35, 4], [w * 0.5, 0], [w * 0.65, 4], [w * 0.8, 14], [w + 6, h], [w * 0.5, h + 3], [-6, h]];
    case 'sleeve_tulip':
      return [[0, 14], [w * 0.22, 4], [w * 0.55, 0], [w * 0.88, 5], [w, 16], [w * 0.75, h], [w * 0.3, h * 0.92]];
    case 'pocket_rect':
      return [[0, 0], [w, 0], [w, h], [0, h]];
    case 'pocket_pointed':
      return [[0, 0], [w, 0], [w, h * 0.85], [w * 0.5, h], [0, h * 0.85]];
    case 'pocket_curved':
      return [[0, 0], [w, 0], [w, h * 0.72], [w * 0.82, h * 0.95], [w * 0.5, h], [w * 0.18, h * 0.95], [0, h * 0.72]];
    case 'pocket_bag':
      return [[0, 0], [w * 0.62, 0], [w, h * 0.24], [w, h * 0.78], [w * 0.75, h], [w * 0.25, h], [0, h * 0.74]];
    case 'flap_pointed':
      return [[0, 0], [w, 0], [w, h * 0.75], [w * 0.5, h], [0, h * 0.75]];
    case 'hood': {
      const sc = Math.max(0.8, Math.min(1.35, m.neckHalf / 22));
      return [[0, 35], [0, 4], [6, 0], [20, 0], [27, 6], [28, 22], [23, 33], [12, 36]].map(([x, y]) => [+(x * sc).toFixed(1), +(y * Math.min(1.2, 0.88 + sc * 0.12)).toFixed(1)]);
    }
    case 'cape':
      return [[0, 0], [w * 0.2, 1], [w * 0.38, 5], [w, h * 0.62], [w * 0.76, h * 0.96], [w * 0.36, h], [0, h * 0.97]];
    case 'peplum':
      return [[0, 2], [w * 0.5, 0], [w, 2], [w + 6, h], [w * 0.5, h + 2], [0, h]];
    case 'godet':
      return [[w * 0.5, 0], [w, h * 0.92], [w * 0.5, h], [0, h * 0.92]];
    case 'yoke':
      return [[0, 3], [7.5, 0], [w, 2.8], [w + 2, h], [w * 0.5, h - 2], [0, h]];
    case 'facing_curve':
      return [[0, 0], [w * 0.45, 0], [w, h * 0.4], [w, h], [w * 0.55, h], [0, h * 0.55]];
    case 'bow':
      return [[0, 0], [w, 0], [w + 3, h * 0.5], [w, h], [0, h]];
    case 'tab':
      return [[0, 0], [w * 0.86, 0], [w, h * 0.5], [w * 0.86, h], [0, h]];
    case 'bib':
      return [[0, 0], [w * 0.75, 0], [w, h], [0, h]];
    case 'panel':
    default:
      return [[0, 0], [w, 0], [w * 0.94, h], [0, h]];
  }
}

const SEEDS: ShapeSeed[] = [
  // 1. COLLARS (30)
  { id: 'shirt_collar', cat: 'collar', ar: 'ياقة قميص كلاسيكية', en: 'Classic Shirt Collar', qty: 2, fold: true, arch: 'curved_collar', h: 7, scaleBy: 'neck' },
  { id: 'stand_collar', cat: 'collar', ar: 'ياقة واقفة (صينية)', en: 'Stand / Mandarin Collar', qty: 2, fold: true, arch: 'curved_collar', h: 4.5, scaleBy: 'neck' },
  { id: 'nehru_collar', cat: 'collar', ar: 'ياقة نهرو مستقيمة', en: 'Nehru Collar', qty: 2, fold: true, arch: 'curved_collar', h: 4, scaleBy: 'neck' },
  { id: 'peter_pan_collar', cat: 'collar', ar: 'ياقة بيتر بان دائرية', en: 'Peter Pan Collar', qty: 4, arch: 'curved_collar', h: 9.5, scaleBy: 'neck' },
  { id: 'sailor_collar', cat: 'collar', ar: 'ياقة بحارة مربعة', en: 'Sailor Collar', qty: 2, fold: true, arch: 'sailor', w: 22, h: 32 },
  { id: 'shawl_collar', cat: 'collar', ar: 'ياقة شال مقوسة', en: 'Shawl Collar', qty: 2, fold: true, arch: 'curved_collar', h: 12, scaleBy: 'neck' },
  { id: 'notched_lapel_collar', cat: 'collar', ar: 'ياقة ريفير كلاسيكية', en: 'Notched Lapel Collar', qty: 2, fold: true, arch: 'curved_collar', h: 10, scaleBy: 'neck' },
  { id: 'peak_lapel_collar', cat: 'collar', ar: 'ياقة ريفير مدببة', en: 'Peak Lapel Collar', qty: 2, fold: true, arch: 'curved_collar', h: 11.5, scaleBy: 'neck' },
  { id: 'chelsea_collar', cat: 'collar', ar: 'ياقة تشيلسي مدببة', en: 'Chelsea Collar', qty: 4, arch: 'sailor', w: 20, h: 24 },
  { id: 'puritan_collar', cat: 'collar', ar: 'ياقة بيوريتان عريضة', en: 'Puritan Wide Collar', qty: 4, arch: 'curved_collar', h: 14, scaleBy: 'neck' },
  { id: 'bertha_collar', cat: 'collar', ar: 'ياقة بيرثا منسدلة', en: 'Bertha Cape Collar', qty: 2, fold: true, arch: 'peplum', w: 36, h: 18 },
  { id: 'jabot_collar', cat: 'collar', ar: 'ياقة جابو بكشكش', en: 'Jabot Ruffle Collar', qty: 2, arch: 'peplum', w: 24, h: 22 },
  { id: 'ruffle_collar', cat: 'collar', ar: 'ياقة كشكش مزمومة', en: 'Gathered Ruffle Collar', qty: 1, fold: true, arch: 'strip', w: 46, h: 8 },
  { id: 'funnel_collar', cat: 'collar', ar: 'ياقة قمعية مرتفعة', en: 'Funnel Neck Collar', qty: 2, fold: true, arch: 'curved_collar', h: 11, scaleBy: 'neck' },
  { id: 'turtleneck_band', cat: 'collar', ar: 'ياقة سلحفاة (هاي نك)', en: 'Turtleneck Band', qty: 1, fold: true, arch: 'strip', h: 16, scaleBy: 'neck' },
  { id: 'cowl_collar', cat: 'collar', ar: 'ياقة شلال منسدلة', en: 'Draped Cowl Collar', qty: 1, fold: true, arch: 'peplum', w: 34, h: 24 },
  { id: 'bishop_collar', cat: 'collar', ar: 'ياقة بيشوب عريضة', en: 'Bishop Collar', qty: 2, fold: true, arch: 'curved_collar', h: 11, scaleBy: 'neck' },
  { id: 'wing_collar', cat: 'collar', ar: 'ياقة جناح رسمية', en: 'Wingtip Tuxedo Collar', qty: 2, fold: true, arch: 'curved_collar', h: 5.5, scaleBy: 'neck' },
  { id: 'convertible_collar', cat: 'collar', ar: 'ياقة مفتوحة قابلة للطي', en: 'Convertible Camp Collar', qty: 2, fold: true, arch: 'curved_collar', h: 9, scaleBy: 'neck' },
  { id: 'flat_round_collar', cat: 'collar', ar: 'ياقة دائرية مسطحة', en: 'Flat Round Collar', qty: 2, fold: true, arch: 'curved_collar', h: 8.5, scaleBy: 'neck' },
  { id: 'square_collar', cat: 'collar', ar: 'ياقة مربعة كلاسيكية', en: 'Square Collar', qty: 2, fold: true, arch: 'sailor', w: 20, h: 20 },
  { id: 'asymmetric_collar', cat: 'collar', ar: 'ياقة غير متماثلة', en: 'Asymmetric Collar', qty: 2, arch: 'curved_collar', h: 12, scaleBy: 'neck' },
  { id: 'bow_collar', cat: 'collar', ar: 'ياقة برباط فيونكة', en: 'Pussy-Bow Collar', qty: 1, fold: true, arch: 'bow', w: 72, h: 12 },
  { id: 'frill_stand_collar', cat: 'collar', ar: 'ياقة واقفة بكشكش علوي', en: 'Frill Stand Collar', qty: 2, fold: true, arch: 'strip', h: 6.5, scaleBy: 'neck' },
  { id: 'medici_collar', cat: 'collar', ar: 'ياقة ميديتشي مرتفعة', en: 'Medici High Collar', qty: 2, fold: true, arch: 'curved_collar', h: 13, scaleBy: 'neck' },
  { id: 'sweetheart_collar', cat: 'collar', ar: 'ياقة قلب بارزة', en: 'Sweetheart Collar', qty: 2, arch: 'curved_collar', h: 8, scaleBy: 'neck' },
  { id: 'tuxedo_shawl_collar', cat: 'collar', ar: 'ياقة سموكنغ ساتان', en: 'Tuxedo Satin Shawl', qty: 2, fold: true, arch: 'curved_collar', h: 10.5, scaleBy: 'neck' },
  { id: 'fur_collar', cat: 'collar', ar: 'ياقة فرو شتوية عريضة', en: 'Wide Fur Collar', qty: 2, fold: true, arch: 'curved_collar', h: 14, scaleBy: 'neck' },
  { id: 'detachable_collar', cat: 'collar', ar: 'ياقة منفصلة قابلة للفك', en: 'Detachable Collar', qty: 2, fold: true, arch: 'curved_collar', h: 8, scaleBy: 'neck' },
  { id: 'ribbed_bomber_collar', cat: 'collar', ar: 'ياقة ريب مطاطية (بومبر)', en: 'Ribbed Bomber Collar', qty: 1, fold: true, arch: 'strip', h: 9, scaleBy: 'neck' },

  // 2. SLEEVES (30)
  { id: 'set_in_long_sleeve', cat: 'sleeve', ar: 'كم طويل كلاسيكي', en: 'Classic Long Sleeve', qty: 2, arch: 'sleeve_bell', h: 60 },
  { id: 'set_in_short_sleeve', cat: 'sleeve', ar: 'كم قصير كلاسيكي', en: 'Classic Short Sleeve', qty: 2, arch: 'sleeve_bell', h: 24 },
  { id: 'three_quarter_sleeve', cat: 'sleeve', ar: 'كم ثلاثة أرباع', en: 'Three-Quarter Sleeve', qty: 2, arch: 'sleeve_bell', h: 44 },
  { id: 'puff_short_sleeve', cat: 'sleeve', ar: 'كم منفوخ قصير', en: 'Short Puff Sleeve', qty: 2, arch: 'sleeve_puff', h: 28 },
  { id: 'puff_long_sleeve', cat: 'sleeve', ar: 'كم منفوخ طويل', en: 'Long Puff Sleeve', qty: 2, arch: 'sleeve_puff', h: 60 },
  { id: 'leg_of_mutton_sleeve', cat: 'sleeve', ar: 'كم فخذ الخروف (منفوخ علوي)', en: 'Leg-of-Mutton Sleeve', qty: 2, arch: 'sleeve_puff', h: 60 },
  { id: 'bishop_sleeve', cat: 'sleeve', ar: 'كم بيشوب (منفوخ عند المعصم)', en: 'Bishop Sleeve', qty: 2, arch: 'sleeve_bishop', w: 42, h: 60 },
  { id: 'bell_short_sleeve', cat: 'sleeve', ar: 'كم جرس قصير', en: 'Short Bell Sleeve', qty: 2, arch: 'sleeve_bell', h: 30 },
  { id: 'bell_long_sleeve', cat: 'sleeve', ar: 'كم جرس طويل', en: 'Long Bell Sleeve', qty: 2, arch: 'sleeve_bell', h: 60 },
  { id: 'trumpet_sleeve', cat: 'sleeve', ar: 'كم بوق (ترامبيت)', en: 'Trumpet Sleeve', qty: 2, arch: 'sleeve_bell', h: 58 },
  { id: 'flare_cuff_sleeve', cat: 'sleeve', ar: 'كم بأسورة واسعة', en: 'Flared Cuff Sleeve', qty: 2, arch: 'sleeve_bell', h: 56 },
  { id: 'flutter_sleeve', cat: 'sleeve', ar: 'كم فراشة قصير منسدل', en: 'Flutter Sleeve', qty: 2, arch: 'sleeve_tulip', w: 38, h: 22 },
  { id: 'cap_sleeve', cat: 'sleeve', ar: 'كم كاب صغير', en: 'Cap Sleeve', qty: 2, arch: 'sleeve_tulip', w: 32, h: 16 },
  { id: 'tulip_sleeve', cat: 'sleeve', ar: 'كم توليب متداخل', en: 'Tulip Petal Sleeve', qty: 4, arch: 'sleeve_tulip', w: 34, h: 24 },
  { id: 'raglan_long_sleeve', cat: 'sleeve', ar: 'كم راجلان طويل', en: 'Long Raglan Sleeve', qty: 2, arch: 'sleeve_raglan', w: 38, h: 70 },
  { id: 'raglan_short_sleeve', cat: 'sleeve', ar: 'كم راجلان قصير', en: 'Short Raglan Sleeve', qty: 2, arch: 'sleeve_raglan', w: 36, h: 34 },
  { id: 'batwing_sleeve', cat: 'sleeve', ar: 'كم فراشة واسع (باتوينغ)', en: 'Batwing Sleeve', qty: 2, arch: 'sleeve_batwing', w: 46, h: 58 },
  { id: 'dolman_sleeve', cat: 'sleeve', ar: 'كم دولمان واسع', en: 'Dolman Sleeve', qty: 2, arch: 'sleeve_batwing', w: 44, h: 52 },
  { id: 'kimono_sleeve', cat: 'sleeve', ar: 'كم كيمونو عريض', en: 'Kimono Sleeve', qty: 2, arch: 'sleeve_batwing', w: 48, h: 50 },
  { id: 'lantern_sleeve', cat: 'sleeve', ar: 'كم فانوس (لانترن)', en: 'Lantern Sleeve', qty: 2, arch: 'sleeve_puff', h: 54 },
  { id: 'juliet_sleeve', cat: 'sleeve', ar: 'كم جولييت منفوخ وضيق', en: 'Juliet Sleeve', qty: 2, arch: 'sleeve_puff', h: 60 },
  { id: 'balloon_sleeve', cat: 'sleeve', ar: 'كم بالون واسع', en: 'Balloon Sleeve', qty: 2, arch: 'sleeve_bishop', w: 46, h: 58 },
  { id: 'cold_shoulder_sleeve', cat: 'sleeve', ar: 'كم بكتف مكشوف', en: 'Cold-Shoulder Sleeve', qty: 2, arch: 'sleeve_bell', h: 52 },
  { id: 'slit_sleeve', cat: 'sleeve', ar: 'كم مفتوح الجانب (شق)', en: 'Slit Sleeve', qty: 2, arch: 'sleeve_bell', h: 58 },
  { id: 'layered_ruffle_sleeve', cat: 'sleeve', ar: 'كم بطبقات كشكش', en: 'Layered Ruffle Sleeve', qty: 4, arch: 'peplum', w: 36, h: 16 },
  { id: 'poet_sleeve', cat: 'sleeve', ar: 'كم شاعر واسع بكشكش', en: 'Poet Sleeve', qty: 2, arch: 'sleeve_bishop', w: 44, h: 60 },
  { id: 'tailored_two_piece_sleeve', cat: 'sleeve', ar: 'كم جاكيت قطعتين', en: 'Two-Piece Tailored Sleeve', qty: 2, arch: 'sleeve_bell', h: 60 },
  { id: 'pleated_cap_sleeve', cat: 'sleeve', ar: 'كم بكسرات على الكتف', en: 'Pleated Cap Sleeve', qty: 2, arch: 'sleeve_puff', h: 58 },
  { id: 'gathered_wrist_sleeve', cat: 'sleeve', ar: 'كم مزموم المعصم', en: 'Gathered Wrist Sleeve', qty: 2, arch: 'sleeve_bishop', w: 40, h: 60 },
  { id: 'angel_sleeve', cat: 'sleeve', ar: 'كم ملائكي منسدل طويل', en: 'Angel Flowing Sleeve', qty: 2, arch: 'sleeve_batwing', w: 48, h: 64 },

  // 3. CUFFS & BANDS (25)
  { id: 'classic_cuff', cat: 'cuff', ar: 'أسورة كم كلاسيكية', en: 'Classic Shirt Cuff', qty: 2, arch: 'strip', w: 23, h: 12 },
  { id: 'french_cuff', cat: 'cuff', ar: 'أسورة فرنسية مزدوجة', en: 'French Double Cuff', qty: 2, arch: 'strip', w: 24, h: 20 },
  { id: 'flared_cuff', cat: 'cuff', ar: 'أسورة جرس واسعة', en: 'Flared Bell Cuff', qty: 2, arch: 'peplum', w: 26, h: 14 },
  { id: 'elastic_cuff', cat: 'cuff', ar: 'أسورة كم مطاطية', en: 'Elastic Wrist Cuff', qty: 2, arch: 'strip', w: 24, h: 8 },
  { id: 'rib_cuff', cat: 'cuff', ar: 'أسورة ريب (سويت شيرت)', en: 'Rib Knit Cuff', qty: 2, arch: 'strip', w: 21, h: 14 },
  { id: 'tie_cuff', cat: 'cuff', ar: 'أسورة برباط فيونكة', en: 'Tie-Bow Cuff', qty: 2, arch: 'bow', w: 46, h: 7 },
  { id: 'scalloped_cuff', cat: 'cuff', ar: 'أسورة بحافة مقوسة', en: 'Scalloped Cuff', qty: 2, arch: 'curved_collar', w: 24, h: 10 },
  { id: 'buttoned_tab_cuff', cat: 'cuff', ar: 'أسورة بلسان وزر', en: 'Buttoned Tab Cuff', qty: 2, arch: 'tab', w: 24, h: 7 },
  { id: 'turnback_cuff', cat: 'cuff', ar: 'أسورة مقلوبة للخارج', en: 'Turnback Cuff', qty: 2, arch: 'strip', w: 26, h: 15 },
  { id: 'double_ruffle_cuff', cat: 'cuff', ar: 'أسورة بكشكش مزدوج', en: 'Double Ruffle Cuff', qty: 4, arch: 'strip', w: 36, h: 10 },
  { id: 'jogger_ankle_cuff', cat: 'cuff', ar: 'أسورة كاحل جوجر', en: 'Jogger Ankle Cuff', qty: 2, arch: 'strip', w: 24, h: 12 },
  { id: 'bomber_hem_band', cat: 'band', ar: 'كمر ذيل جاكيت بومبر', en: 'Bomber Rib Hem Band', qty: 1, fold: true, arch: 'strip', h: 14, scaleBy: 'hip' },
  { id: 'ribbed_waistband', cat: 'band', ar: 'حزام خصر ريب مطاطي', en: 'Ribbed Waistband', qty: 1, fold: true, arch: 'strip', h: 12, scaleBy: 'waist' },
  { id: 'contour_waistband', cat: 'band', ar: 'حزام خصر مقوس مريح', en: 'Contoured Waistband', qty: 2, fold: true, arch: 'curved_collar', h: 8, scaleBy: 'waist' },
  { id: 'straight_waistband', cat: 'band', ar: 'حزام خصر مستقيم كلاسيكي', en: 'Straight Waistband', qty: 1, fold: true, arch: 'strip', h: 9, scaleBy: 'waist' },
  { id: 'elastic_waistband', cat: 'band', ar: 'كمر مطاطي للخصر', en: 'Elastic Waistband', qty: 1, fold: true, arch: 'strip', h: 10, scaleBy: 'waist' },
  { id: 'drawstring_casing', cat: 'band', ar: 'مجرى رباط الخصر', en: 'Drawstring Casing', qty: 1, fold: true, arch: 'strip', h: 6, scaleBy: 'waist' },
  { id: 'high_corset_waistband', cat: 'band', ar: 'حزام خصر عريض (كورسيه)', en: 'High Corset Waistband', qty: 2, fold: true, arch: 'curved_collar', h: 15, scaleBy: 'waist' },
  { id: 'paperbag_waistband', cat: 'band', ar: 'كمر خصر بيبر باج مزموم', en: 'Paperbag Waistband', qty: 1, fold: true, arch: 'strip', h: 14, scaleBy: 'hip' },
  { id: 'cummerbund', cat: 'band', ar: 'حزام سهرة عريض بكسرات', en: 'Pleated Cummerbund', qty: 1, fold: true, arch: 'curved_collar', h: 16, scaleBy: 'waist' },
  { id: 'obi_belt', cat: 'band', ar: 'حزام أوبي ياباني عريض', en: 'Obi Wrap Belt', qty: 1, fold: true, arch: 'bow', w: 74, h: 14 },
  { id: 'sash_belt', cat: 'band', ar: 'حزام ربط طويل للخصر', en: 'Long Tie Sash Belt', qty: 1, fold: true, arch: 'strip', w: 75, h: 10 },
  { id: 'tie_belt', cat: 'band', ar: 'حزام ربط رفيع', en: 'Slim Tie Belt', qty: 1, fold: true, arch: 'strip', w: 72, h: 6 },
  { id: 'buckled_belt', cat: 'band', ar: 'حزام قماش بإبزيم', en: 'Buckled Fabric Belt', qty: 1, arch: 'tab', w: 74, h: 9 },
  { id: 'corset_belt', cat: 'band', ar: 'حزام كورسيه خارجي', en: 'Outer Corset Belt', qty: 2, fold: true, arch: 'curved_collar', h: 18, scaleBy: 'waist' },

  // 4. POCKETS & FLAPS (30)
  { id: 'patch_square_pocket', cat: 'pocket', ar: 'جيب خارجي مربع', en: 'Square Patch Pocket', qty: 2, arch: 'pocket_rect', w: 15, h: 17 },
  { id: 'patch_rounded_pocket', cat: 'pocket', ar: 'جيب خارجي دائري الأسفل', en: 'Rounded Patch Pocket', qty: 2, arch: 'pocket_curved', w: 15, h: 17 },
  { id: 'patch_pointed_pocket', cat: 'pocket', ar: 'جيب خارجي مدبب الأسفل', en: 'Pointed Patch Pocket', qty: 2, arch: 'pocket_pointed', w: 14, h: 16 },
  { id: 'chest_pocket', cat: 'pocket', ar: 'جيب صدر كلاسيكي', en: 'Classic Chest Pocket', qty: 1, arch: 'pocket_pointed', w: 12, h: 14.5 },
  { id: 'cargo_bellows_pocket', cat: 'pocket', ar: 'جيب كارجو جانبي واسع', en: 'Cargo Bellows Pocket', qty: 2, arch: 'pocket_rect', w: 19, h: 22 },
  { id: 'cargo_flap', cat: 'pocket', ar: 'غطاء جيب كارجو', en: 'Cargo Pocket Flap', qty: 4, arch: 'flap_pointed', w: 19.5, h: 7.5 },
  { id: 'welt_pocket', cat: 'pocket', ar: 'جيب شق (فلتو مفرد)', en: 'Single Welt Pocket', qty: 2, arch: 'strip', w: 16, h: 5 },
  { id: 'double_welt_pocket', cat: 'pocket', ar: 'جيب شق مزدوج رسمي', en: 'Double Welt Pocket', qty: 4, arch: 'strip', w: 16, h: 4 },
  { id: 'jetted_pocket_bag', cat: 'pocket', ar: 'كيس جيب شق داخلي', en: 'Jetted Pocket Bag', qty: 4, arch: 'pocket_curved', w: 18, h: 22 },
  { id: 'side_seam_pocket', cat: 'pocket', ar: 'كيس جيب جانبي مخفي', en: 'Side Seam Pocket Bag', qty: 4, arch: 'pocket_bag', w: 16, h: 26 },
  { id: 'slant_front_pocket', cat: 'pocket', ar: 'جيب بنطال أمامي مائل', en: 'Slant Trouser Pocket', qty: 4, arch: 'pocket_bag', w: 18, h: 28 },
  { id: 'coin_pocket', cat: 'pocket', ar: 'جيب عملات صغير (جينز)', en: 'Jeans Coin Pocket', qty: 1, arch: 'pocket_rect', w: 9, h: 10 },
  { id: 'kangaroo_pocket', cat: 'pocket', ar: 'جيب كنغر أمامي (هودي)', en: 'Hoodie Kangaroo Pocket', qty: 1, fold: true, arch: 'bib', w: 19, h: 22 },
  { id: 'heart_pocket', cat: 'pocket', ar: 'جيب على شكل قلب', en: 'Heart-Shaped Pocket', qty: 2, arch: 'pocket_pointed', w: 14, h: 14 },
  { id: 'scalloped_pocket', cat: 'pocket', ar: 'جيب بحافة مقوسة', en: 'Scalloped Pocket', qty: 2, arch: 'pocket_curved', w: 15, h: 16 },
  { id: 'pleated_patch_pocket', cat: 'pocket', ar: 'جيب بكسرة وسطية (سفاري)', en: 'Pleated Safari Pocket', qty: 2, arch: 'pocket_rect', w: 18, h: 20 },
  { id: 'zippered_pocket', cat: 'pocket', ar: 'جيب بسحاب خارجي', en: 'Zippered Pocket Bag', qty: 4, arch: 'pocket_rect', w: 17, h: 20 },
  { id: 'western_flap', cat: 'pocket', ar: 'غطاء جيب ويسترن مقوس', en: 'Western Pocket Flap', qty: 4, arch: 'flap_pointed', w: 14, h: 7 },
  { id: 'curved_flap', cat: 'pocket', ar: 'غطاء جيب دائري', en: 'Curved Pocket Flap', qty: 4, arch: 'pocket_curved', w: 16, h: 6.5 },
  { id: 'asymmetric_flap', cat: 'pocket', ar: 'غطاء جيب مائل', en: 'Asymmetric Pocket Flap', qty: 4, arch: 'tab', w: 16, h: 7 },
  { id: 'interior_lining_pocket', cat: 'pocket', ar: 'جيب بطانة داخلي للجاكيت', en: 'Interior Jacket Pocket', qty: 2, arch: 'pocket_rect', w: 15, h: 19 },
  { id: 'breast_welt', cat: 'pocket', ar: 'شريط جيب صدر رسمي (بليزر)', en: 'Blazer Breast Welt', qty: 1, arch: 'strip', w: 12, h: 4.5 },
  { id: 'phone_pocket', cat: 'pocket', ar: 'جيب هاتف جانبي', en: 'Side Phone Pocket', qty: 2, arch: 'pocket_rect', w: 11, h: 18 },
  { id: 'tool_pocket', cat: 'pocket', ar: 'جيب أدوات مزدوج', en: 'Utility Tool Pocket', qty: 2, arch: 'pocket_rect', w: 14, h: 19 },
  { id: 'hip_patch_pocket', cat: 'pocket', ar: 'جيب ورك خارجي كبير', en: 'Large Hip Patch Pocket', qty: 2, arch: 'pocket_curved', w: 17, h: 20 },
  { id: 'back_jean_pocket', cat: 'pocket', ar: 'جيب جينز خلفي', en: 'Back Jeans Pocket', qty: 2, arch: 'pocket_pointed', w: 15, h: 17 },
  { id: 'diamond_pocket', cat: 'pocket', ar: 'جيب معيني الشكل', en: 'Diamond Pocket', qty: 2, arch: 'pocket_pointed', w: 15, h: 18 },
  { id: 'ruffle_pocket', cat: 'pocket', ar: 'جيب مزين بكشكش علوي', en: 'Ruffle-Top Pocket', qty: 2, arch: 'pocket_curved', w: 15, h: 18 },
  { id: 'draped_pocket', cat: 'pocket', ar: 'جيب منسدل واسع', en: 'Draped Cowl Pocket', qty: 2, arch: 'peplum', w: 20, h: 18 },
  { id: 'faux_flap', cat: 'pocket', ar: 'غطاء جيب ديكور', en: 'Faux Decorative Flap', qty: 4, arch: 'flap_pointed', w: 15, h: 6 },

  // 5. SKIRTS, PEPLUMS & TRAINS (30)
  { id: 'aline_skirt_panel', cat: 'skirt', ar: 'قطعة تنورة قصة A', en: 'A-Line Skirt Panel', qty: 2, arch: 'panel', w: 34, h: 62 },
  { id: 'pencil_skirt_panel', cat: 'skirt', ar: 'قطعة تنورة قلم رصاص ضيقة', en: 'Pencil Skirt Panel', qty: 2, arch: 'panel', w: 25, h: 62 },
  { id: 'straight_skirt_panel', cat: 'skirt', ar: 'قطعة تنورة مستقيمة', en: 'Straight Skirt Panel', qty: 2, arch: 'panel', w: 27, h: 60 },
  { id: 'mermaid_godet', cat: 'skirt', ar: 'مثلث اتساع سمكة (جوديه)', en: 'Mermaid Godet Insert', qty: 6, arch: 'godet', w: 24, h: 42 },
  { id: 'godet_insert', cat: 'skirt', ar: 'قطعة جوديه جانبية للتنورة', en: 'Skirt Godet Insert', qty: 4, arch: 'godet', w: 20, h: 35 },
  { id: 'circle_quarter_panel', cat: 'skirt', ar: 'ربع كلوش دائري', en: 'Quarter-Circle Panel', qty: 2, arch: 'cape', w: 48, h: 60 },
  { id: 'half_circle_panel', cat: 'skirt', ar: 'نصف كلوش دائري', en: 'Half-Circle Panel', qty: 2, fold: true, arch: 'cape', w: 56, h: 64 },
  { id: 'full_circle_panel', cat: 'skirt', ar: 'كلوش دائري كامل', en: 'Full-Circle Panel', qty: 2, fold: true, arch: 'cape', w: 62, h: 66 },
  { id: 'pleated_skirt_panel', cat: 'skirt', ar: 'قطعة تنورة بكسرات', en: 'Pleated Skirt Panel', qty: 2, arch: 'strip', w: 46, h: 60 },
  { id: 'box_pleat_panel', cat: 'skirt', ar: 'قطعة كسرة صندوقية (بوكس بليت)', en: 'Box Pleat Panel', qty: 2, arch: 'strip', w: 42, h: 60 },
  { id: 'knife_pleat_panel', cat: 'skirt', ar: 'قطعة كسرات سكين متتالية', en: 'Knife Pleat Panel', qty: 2, arch: 'strip', w: 54, h: 60 },
  { id: 'tiered_ruffle_1', cat: 'skirt', ar: 'طبقة كشكش تنورة علوية', en: 'Skirt Tier 1 Ruffle', qty: 2, fold: true, arch: 'strip', w: 52, h: 24 },
  { id: 'tiered_ruffle_2', cat: 'skirt', ar: 'طبقة كشكش تنورة وسطى', en: 'Skirt Tier 2 Ruffle', qty: 2, fold: true, arch: 'strip', w: 64, h: 26 },
  { id: 'tiered_ruffle_3', cat: 'skirt', ar: 'طبقة كشكش تنورة سفلية', en: 'Skirt Tier 3 Ruffle', qty: 2, fold: true, arch: 'strip', w: 74, h: 28 },
  { id: 'asymmetric_hem_panel', cat: 'skirt', ar: 'ذيل تنورة غير متماثل', en: 'Asymmetric Hem Panel', qty: 2, arch: 'sailor', w: 36, h: 55 },
  { id: 'high_low_hem_panel', cat: 'skirt', ar: 'ذيل قصير من الأمام وطويل من الخلف', en: 'High-Low Hem Panel', qty: 2, arch: 'cape', w: 42, h: 62 },
  { id: 'wrap_skirt_front', cat: 'skirt', ar: 'تداخل تنورة لف أمامي', en: 'Wrap Skirt Front Overlap', qty: 2, arch: 'panel', w: 38, h: 60 },
  { id: 'tulip_skirt_front', cat: 'skirt', ar: 'أمام تنورة توليب متداخلة', en: 'Tulip Skirt Front', qty: 2, arch: 'pocket_curved', w: 34, h: 58 },
  { id: 'bubble_hem_lining', cat: 'skirt', ar: 'بطانة تنورة بابل منفوخة', en: 'Bubble Hem Lining', qty: 2, arch: 'panel', w: 30, h: 52 },
  { id: 'handkerchief_hem', cat: 'skirt', ar: 'تنورة أطراف منديل مدببة', en: 'Handkerchief Hem Panel', qty: 4, arch: 'pocket_pointed', w: 36, h: 64 },
  { id: 'peplum_short', cat: 'skirt', ar: 'بيبلوم خصر قصير', en: 'Short Waist Peplum', qty: 2, fold: true, arch: 'peplum', w: 42, h: 18 },
  { id: 'peplum_long', cat: 'skirt', ar: 'بيبلوم خصر طويل', en: 'Long Waist Peplum', qty: 2, fold: true, arch: 'peplum', w: 46, h: 28 },
  { id: 'peplum_asymmetric', cat: 'skirt', ar: 'بيبلوم خصر غير متماثل', en: 'Asymmetric Peplum', qty: 2, arch: 'peplum', w: 44, h: 26 },
  { id: 'bridal_chapel_train', cat: 'skirt', ar: 'ذيل فستان زفاف متوسط (شابل)', en: 'Chapel Bridal Train', qty: 1, fold: true, arch: 'cape', w: 54, h: 80 },
  { id: 'cathedral_train', cat: 'skirt', ar: 'ذيل فستان زفاف ملكي طويل', en: 'Cathedral Bridal Train', qty: 1, fold: true, arch: 'cape', w: 62, h: 85 },
  { id: 'watteau_train', cat: 'skirt', ar: 'ذيل واتو منسدل من الكتف', en: 'Watteau Shoulder Train', qty: 1, fold: true, arch: 'panel', w: 38, h: 85 },
  { id: 'overskirt_panel', cat: 'skirt', ar: 'تنورة علوية إضافية (أوفرسكيرت)', en: 'Detachable Overskirt', qty: 2, arch: 'cape', w: 52, h: 75 },
  { id: 'slit_facing', cat: 'skirt', ar: 'بطانة فتحة التنورة الجانبية', en: 'Skirt Slit Facing', qty: 2, arch: 'strip', w: 6, h: 32 },
  { id: 'kick_pleat_underlay', cat: 'skirt', ar: 'بطانة كسرة المشي الخلفية', en: 'Kick Pleat Underlay', qty: 1, arch: 'strip', w: 12, h: 26 },
  { id: 'bustle_drape', cat: 'skirt', ar: 'درابيه خلفي للخصر (باستل)', en: 'Back Bustle Drape', qty: 2, arch: 'peplum', w: 38, h: 32 },

  // 6. BODICES, YOKES & PANELS (30)
  { id: 'princess_front_center', cat: 'bodice', ar: 'أمام منتصف (قصة برنسيس)', en: 'Princess Front Center', qty: 1, fold: true, arch: 'panel', w: 12, h: 42 },
  { id: 'princess_front_side', cat: 'bodice', ar: 'أمام جانبي (قصة برنسيس)', en: 'Princess Front Side', qty: 2, arch: 'panel', w: 14, h: 42 },
  { id: 'princess_back_center', cat: 'bodice', ar: 'خلف منتصف (قصة برنسيس)', en: 'Princess Back Center', qty: 2, arch: 'panel', w: 12, h: 42 },
  { id: 'princess_back_side', cat: 'bodice', ar: 'خلف جانبي (قصة برنسيس)', en: 'Princess Back Side', qty: 2, arch: 'panel', w: 13, h: 42 },
  { id: 'corset_center_front', cat: 'bodice', ar: 'منتصف أمام كورسيه', en: 'Corset Center Front', qty: 1, fold: true, arch: 'panel', w: 10, h: 36 },
  { id: 'corset_side_front', cat: 'bodice', ar: 'جانب أمام كورسيه', en: 'Corset Side Front', qty: 2, arch: 'panel', w: 11, h: 36 },
  { id: 'corset_back_panel', cat: 'bodice', ar: 'قطعة خلف كورسيه', en: 'Corset Back Panel', qty: 2, arch: 'panel', w: 12, h: 34 },
  { id: 'corset_modesty_panel', cat: 'bodice', ar: 'بطانة رباط الكورسيه الخلفي', en: 'Corset Modesty Panel', qty: 1, arch: 'bib', w: 14, h: 34 },
  { id: 'sweetheart_bust_cup', cat: 'bodice', ar: 'كب صدر قصة قلب', en: 'Sweetheart Bust Cup', qty: 4, arch: 'pocket_curved', w: 16, h: 18 },
  { id: 'empire_bodice_front', cat: 'bodice', ar: 'صدر إمباير قصير تحت الصدر', en: 'Empire Short Bodice', qty: 1, fold: true, arch: 'panel', w: 24, h: 30 },
  { id: 'wrap_front_overlay', cat: 'bodice', ar: 'تداخل صدر لف أمامي', en: 'Wrap Front Overlay', qty: 2, arch: 'sailor', w: 28, h: 42 },
  { id: 'surplice_bodice', cat: 'bodice', ar: 'صدر متقاطع V', en: 'Surplice Crossover Bodice', qty: 2, arch: 'sailor', w: 26, h: 42 },
  { id: 'draped_cowl_front', cat: 'bodice', ar: 'صدر شلال بدرابيه', en: 'Draped Cowl Front', qty: 1, fold: true, arch: 'peplum', w: 30, h: 44 },
  { id: 'halter_front_panel', cat: 'bodice', ar: 'صدر هالتر مربوط بالرقبة', en: 'Halter Front Panel', qty: 1, fold: true, arch: 'bib', w: 22, h: 40 },
  { id: 'off_shoulder_bodice', cat: 'bodice', ar: 'صدر مكشوف الأكتاف', en: 'Off-Shoulder Bodice', qty: 1, fold: true, arch: 'panel', w: 24, h: 32 },
  { id: 'one_shoulder_bodice', cat: 'bodice', ar: 'صدر بكتف واحد غير متماثل', en: 'One-Shoulder Bodice', qty: 1, arch: 'sailor', w: 26, h: 42 },
  { id: 'upper_lace_yoke', cat: 'bodice', ar: 'سفرة علوية دانتيل / تول', en: 'Upper Lace Illusion Yoke', qty: 2, fold: true, arch: 'yoke', h: 17, scaleBy: 'shoulder' },
  { id: 'back_shirt_yoke', cat: 'bodice', ar: 'سفرة خلفية للقميص', en: 'Back Shirt Yoke', qty: 2, fold: true, arch: 'yoke', h: 12, scaleBy: 'shoulder' },
  { id: 'western_yoke_front', cat: 'bodice', ar: 'سفرة ويسترن أمامية مدببة', en: 'Western Front Yoke', qty: 2, arch: 'pocket_pointed', w: 20, h: 16 },
  { id: 'western_yoke_back', cat: 'bodice', ar: 'سفرة ويسترن خلفية مدببة', en: 'Western Back Yoke', qty: 1, fold: true, arch: 'pocket_pointed', w: 22, h: 15 },
  { id: 'bib_front_panel', cat: 'bodice', ar: 'صدرية قميص أمامية (بيب)', en: 'Shirt Front Bib', qty: 1, fold: true, arch: 'pocket_curved', w: 18, h: 28 },
  { id: 'overall_bib', cat: 'bodice', ar: 'صدرية سالوبيت أمامية', en: 'Overall Front Bib', qty: 2, fold: true, arch: 'bib', w: 15, h: 26 },
  { id: 'tuxedo_bib', cat: 'bodice', ar: 'صدرية قميص سموكنغ بكسرات', en: 'Pleated Tuxedo Bib', qty: 1, fold: true, arch: 'panel', w: 18, h: 32 },
  { id: 'sweetheart_yoke', cat: 'bodice', ar: 'سفرة علوية لقصة قلب', en: 'Sweetheart Upper Yoke', qty: 2, fold: true, arch: 'yoke', h: 16, scaleBy: 'shoulder' },
  { id: 'cutout_side_panel', cat: 'bodice', ar: 'قطعة جانبية للخصر المفتوح', en: 'Cutout Side Panel', qty: 2, arch: 'panel', w: 10, h: 22 },
  { id: 'keyhole_facing', cat: 'bodice', ar: 'سجاف فتحة الدمع (كيهول)', en: 'Keyhole Neck Facing', qty: 1, arch: 'pocket_curved', w: 10, h: 16 },
  { id: 'bustier_bone_casing', cat: 'bodice', ar: 'أشرطة تثبيت بالينات الكورسيه', en: 'Corset Boning Channels', qty: 6, arch: 'strip', w: 3, h: 34 },
  { id: 'midriff_band', cat: 'bodice', ar: 'شريط أسفل الصدر (إمباير)', en: 'Underbust Midriff Band', qty: 2, fold: true, arch: 'curved_collar', h: 9, scaleBy: 'waist' },
  { id: 'waist_inset', cat: 'bodice', ar: 'قطعة وصل خصر وسطية', en: 'Waist Inset Panel', qty: 2, fold: true, arch: 'strip', h: 10, scaleBy: 'waist' },
  { id: 'side_gusset', cat: 'bodice', ar: 'قطعة توسيع تحت الإبط (غوسيت)', en: 'Underarm Side Gusset', qty: 2, arch: 'godet', w: 12, h: 18 },

  // 7. HOODS, CAPES & OVERLAYS (25)
  { id: 'two_piece_hood', cat: 'hood', ar: 'قبعة من قطعتين (هودي)', en: 'Two-Piece Hood', qty: 2, arch: 'hood', scaleBy: 'neck' },
  { id: 'three_piece_hood', cat: 'hood', ar: 'قبعة من 3 قطع بشريط أوسط', en: 'Three-Piece Hood Center', qty: 1, arch: 'strip', w: 11, h: 52 },
  { id: 'pointed_hood', cat: 'hood', ar: 'قبعة مدببة طويلة', en: 'Pointed Hood', qty: 2, arch: 'hood', scaleBy: 'neck' },
  { id: 'oversized_hood', cat: 'hood', ar: 'قبعة واسعة جداً (أوفرسايز)', en: 'Oversized Hood', qty: 2, arch: 'hood', scaleBy: 'neck' },
  { id: 'fur_trim_hood', cat: 'hood', ar: 'شريط فرو لحافة القبعة', en: 'Hood Fur Trim Strip', qty: 1, arch: 'strip', w: 64, h: 9 },
  { id: 'detachable_hood_band', cat: 'hood', ar: 'شريط تثبيت القبعة القابلة للفك', en: 'Detachable Hood Band', qty: 1, arch: 'strip', w: 42, h: 5 },
  { id: 'cowl_hood', cat: 'hood', ar: 'قبعة متصلة بياقة شلال', en: 'Cowl Neck Hood', qty: 2, arch: 'hood', scaleBy: 'neck' },
  { id: 'shoulder_cape', cat: 'cape', ar: 'كاب أكتاف منسدل', en: 'Shoulder Cape', qty: 1, fold: true, arch: 'cape', w: 54, h: 56 },
  { id: 'bridal_cape', cat: 'cape', ar: 'كاب زفاف طويل شفاف', en: 'Long Bridal Cape', qty: 1, fold: true, arch: 'cape', w: 62, h: 82 },
  { id: 'opera_cape', cat: 'cape', ar: 'كاب سهرة ملكي طويل', en: 'Opera Evening Cape', qty: 1, fold: true, arch: 'cape', w: 60, h: 80 },
  { id: 'poncho_panel', cat: 'cape', ar: 'قطعة بونشو شتوي', en: 'Poncho Panel', qty: 2, fold: true, arch: 'cape', w: 64, h: 72 },
  { id: 'bolero_front', cat: 'cape', ar: 'أمام بوليرو قصير', en: 'Bolero Front', qty: 2, arch: 'pocket_curved', w: 22, h: 32 },
  { id: 'bolero_back', cat: 'cape', ar: 'خلف بوليرو قصير', en: 'Bolero Back', qty: 1, fold: true, arch: 'panel', w: 22, h: 32 },
  { id: 'shrug_sleeve', cat: 'cape', ar: 'شراغ أكتاف قصير', en: 'Shrug Wrap Piece', qty: 1, fold: true, arch: 'strip', w: 68, h: 34 },
  { id: 'storm_flap_front', cat: 'cape', ar: 'غطاء صدر ترنش كوت', en: 'Trench Front Storm Flap', qty: 2, arch: 'pocket_curved', w: 20, h: 22 },
  { id: 'rain_shield_back', cat: 'cape', ar: 'غطاء ظهر ترنش كوت', en: 'Trench Back Rain Shield', qty: 1, fold: true, arch: 'yoke', w: 24, h: 22 },
  { id: 'epaulette_strap', cat: 'cape', ar: 'شريط كتف عسكري / ترنش', en: 'Shoulder Epaulette', qty: 4, arch: 'tab', w: 15, h: 5 },
  { id: 'sleeve_tab', cat: 'cape', ar: 'حزام معصم ترنش كوت', en: 'Trench Sleeve Tab', qty: 4, arch: 'tab', w: 28, h: 4.5 },
  { id: 'collar_latch_tab', cat: 'cape', ar: 'لسان قفل الياقة', en: 'Collar Throat Latch', qty: 2, arch: 'tab', w: 12, h: 4 },
  { id: 'neck_shield', cat: 'cape', ar: 'حامي رقبة شتوي', en: 'Winter Neck Guard', qty: 2, arch: 'curved_collar', w: 22, h: 8 },
  { id: 'capelet_ruffle', cat: 'cape', ar: 'كشكش كاب أكتاف', en: 'Capelet Ruffle', qty: 1, fold: true, arch: 'peplum', w: 50, h: 24 },
  { id: 'sheer_overlay', cat: 'cape', ar: 'طبقة تول شفافة خارجية', en: 'Sheer Tulle Overlay', qty: 2, arch: 'panel', w: 36, h: 72 },
  { id: 'kimono_band', cat: 'cape', ar: 'شريط حافة كيمونو أمامي', en: 'Kimono Front Band', qty: 2, arch: 'strip', w: 10, h: 76 },
  { id: 'abaya_front_facing', cat: 'cape', ar: 'بطانة فتحة العباية الأمامية', en: 'Abaya Front Facing', qty: 2, arch: 'strip', w: 9, h: 80 },
  { id: 'bisht_trim', cat: 'cape', ar: 'شريط تزيين بشت عربي', en: 'Bisht Decorative Trim', qty: 2, arch: 'strip', w: 6, h: 80 },

  // 8. PLACKETS, FACINGS & CLOSURES (25)
  { id: 'button_placket', cat: 'placket', ar: 'مرد أزرار كلاسيكي', en: 'Classic Button Placket', qty: 2, arch: 'strip', w: 6.5, h: 68 },
  { id: 'concealed_placket', cat: 'placket', ar: 'مرد أزرار مخفي', en: 'Concealed Button Placket', qty: 2, arch: 'strip', w: 10, h: 68 },
  { id: 'polo_placket', cat: 'placket', ar: 'مرد بولو قصير', en: 'Polo Front Placket', qty: 2, arch: 'strip', w: 6, h: 20 },
  { id: 'zipper_facing', cat: 'placket', ar: 'سجاف سحاب أمامي / خلفي', en: 'Zipper Facing', qty: 2, arch: 'strip', w: 5.5, h: 48 },
  { id: 'invisible_zip_facing', cat: 'placket', ar: 'بطانة سحاب مخفي', en: 'Invisible Zipper Facing', qty: 2, arch: 'strip', w: 5, h: 52 },
  { id: 'fly_shield', cat: 'placket', ar: 'بطانة سحاب البنطال (فلاي)', en: 'Trouser Fly Shield', qty: 1, fold: true, arch: 'pocket_curved', w: 8, h: 20 },
  { id: 'fly_facing', cat: 'placket', ar: 'سجاف سحاب البنطال', en: 'Trouser Fly Facing', qty: 1, arch: 'pocket_curved', w: 5.5, h: 20 },
  { id: 'front_neck_facing', cat: 'placket', ar: 'سجاف فتحة الرقبة الأمامية', en: 'Front Neckline Facing', qty: 1, fold: true, arch: 'facing_curve', w: 16, h: 16 },
  { id: 'back_neck_facing', cat: 'placket', ar: 'سجاف فتحة الرقبة الخلفية', en: 'Back Neckline Facing', qty: 2, arch: 'facing_curve', w: 14, h: 10 },
  { id: 'all_in_one_facing', cat: 'placket', ar: 'سجاف كامل للرقبة والإبط', en: 'All-in-One Neck & Armhole Facing', qty: 2, arch: 'yoke', w: 22, h: 24 },
  { id: 'armhole_facing', cat: 'placket', ar: 'سجاف حردة الإبط', en: 'Armhole Facing', qty: 4, arch: 'facing_curve', w: 14, h: 22 },
  { id: 'bias_binding', cat: 'placket', ar: 'شريط بييه مائل للتشطيب', en: 'Bias Binding Strip', qty: 1, arch: 'strip', w: 72, h: 4 },
  { id: 'hem_facing', cat: 'placket', ar: 'سجاف الذيل السفلي', en: 'Bottom Hem Facing', qty: 2, fold: true, arch: 'strip', w: 50, h: 7 },
  { id: 'curved_hem_facing', cat: 'placket', ar: 'سجاف ذيل مقوس', en: 'Curved Hem Facing', qty: 2, fold: true, arch: 'curved_collar', w: 48, h: 7 },
  { id: 'vent_facing', cat: 'placket', ar: 'بطانة فتحة الظهر (فنت)', en: 'Back Vent Facing', qty: 2, arch: 'strip', w: 7, h: 26 },
  { id: 'lapel_facing', cat: 'placket', ar: 'بطانة أمام الجاكيت والريفير', en: 'Jacket Lapel Facing', qty: 2, arch: 'panel', w: 12, h: 64 },
  { id: 'tuxedo_facing', cat: 'placket', ar: 'بطانة سموكنغ داخلية', en: 'Tuxedo Front Facing', qty: 2, arch: 'panel', w: 13, h: 68 },
  { id: 'hook_eye_placket', cat: 'placket', ar: 'شريط مشابك إغلاق', en: 'Hook & Eye Placket', qty: 2, arch: 'strip', w: 4.5, h: 36 },
  { id: 'frog_closure_tab', cat: 'placket', ar: 'عراوي أزرار صينية (فروغ)', en: 'Frog Closure Tabs', qty: 6, arch: 'tab', w: 10, h: 3 },
  { id: 'tie_front_placket', cat: 'placket', ar: 'مرد برباطات أمامية', en: 'Tie-Front Placket', qty: 2, arch: 'strip', w: 5.5, h: 44 },
  { id: 'drawstring_placket', cat: 'placket', ar: 'مرد برباط شد', en: 'Drawstring Placket', qty: 2, arch: 'strip', w: 5, h: 32 },
  { id: 'snap_placket', cat: 'placket', ar: 'مرد كباسات معدنية', en: 'Snap Button Placket', qty: 2, arch: 'strip', w: 6, h: 62 },
  { id: 'corset_lacing_strip', cat: 'placket', ar: 'شريط حلقات رباط الكورسيه', en: 'Corset Lacing Strip', qty: 2, arch: 'strip', w: 4, h: 34 },
  { id: 'button_loop_strip', cat: 'placket', ar: 'شريط عراوي أزرار فستان الزفاف', en: 'Bridal Button Loop Strip', qty: 1, arch: 'strip', w: 60, h: 3 },
  { id: 'keyhole_binding', cat: 'placket', ar: 'شريط تشطيب فتحة الظهر', en: 'Back Keyhole Binding', qty: 1, arch: 'strip', w: 28, h: 3.5 },

  // 9. BOWS, STRAPS & DECORATIVE TRIMS (25)
  { id: 'oversized_bow', cat: 'trim', ar: 'فيونكة كبيرة للظهر / الخصر', en: 'Oversized Decorative Bow', qty: 2, arch: 'strip', w: 42, h: 18 },
  { id: 'bow_center_knot', cat: 'trim', ar: 'عقدة منتصف الفيونكة', en: 'Bow Center Knot', qty: 1, arch: 'strip', w: 16, h: 8 },
  { id: 'bow_tails', cat: 'trim', ar: 'أطراف فيونكة طويلة منسدلة', en: 'Long Bow Tails', qty: 2, arch: 'bow', w: 56, h: 12 },
  { id: 'pussy_bow_sash', cat: 'trim', ar: 'شريط فيونكة للرقبة', en: 'Neck Bow-Tie Sash', qty: 1, fold: true, arch: 'bow', w: 72, h: 12 },
  { id: 'shoulder_tie_strap', cat: 'trim', ar: 'أربطة كتف (فيونكة)', en: 'Shoulder Tie Straps', qty: 4, arch: 'bow', w: 58, h: 7 },
  { id: 'spaghetti_strap', cat: 'trim', ar: 'حمالات رفيعة (سباغيتي)', en: 'Spaghetti Straps', qty: 2, arch: 'strip', w: 44, h: 3.5 },
  { id: 'wide_tank_strap', cat: 'trim', ar: 'حمالات كتف عريضة', en: 'Wide Tank Straps', qty: 2, arch: 'strip', w: 42, h: 8 },
  { id: 'halter_neck_tie', cat: 'trim', ar: 'رباط رقبة هالتر', en: 'Halter Neck Tie', qty: 2, arch: 'strip', w: 52, h: 6 },
  { id: 'criss_cross_strap', cat: 'trim', ar: 'حمالات ظهر متقاطعة', en: 'Criss-Cross Back Straps', qty: 2, arch: 'strip', w: 62, h: 4.5 },
  { id: 'ruffled_shoulder_strap', cat: 'trim', ar: 'حمالات كتف بكشكش', en: 'Ruffled Shoulder Straps', qty: 2, arch: 'peplum', w: 46, h: 10 },
  { id: 'carmen_off_shoulder_ruffle', cat: 'trim', ar: 'كشكش أكتاف كارمن', en: 'Carmen Off-Shoulder Ruffle', qty: 2, fold: true, arch: 'strip', w: 64, h: 16 },
  { id: 'jabot_ruffle', cat: 'trim', ar: 'كشكش صدر أمامي (جابو)', en: 'Front Jabot Ruffle', qty: 2, arch: 'peplum', w: 28, h: 14 },
  { id: 'cascade_flounce', cat: 'trim', ar: 'فولانت حلزوني منسدل', en: 'Cascade Flounce', qty: 2, arch: 'cape', w: 32, h: 46 },
  { id: 'spiral_flounce', cat: 'trim', ar: 'كشكش حلزوني دائري', en: 'Spiral Ruffle Flounce', qty: 2, arch: 'pocket_curved', w: 28, h: 28 },
  { id: 'bias_frill', cat: 'trim', ar: 'شريط كشكش رفيع مائل', en: 'Bias Frill Trim', qty: 2, arch: 'strip', w: 66, h: 6 },
  { id: 'fur_seam_trim', cat: 'trim', ar: 'شرائط فرو على القصات', en: 'Fur Seam Trim Strips', qty: 4, arch: 'strip', w: 50, h: 4 },
  { id: 'fur_sleeve_band', cat: 'trim', ar: 'شرائط فرو أفقية للأكمام', en: 'Fur Sleeve Trim Bands', qty: 4, arch: 'strip', w: 38, h: 4 },
  { id: 'fur_hem_trim', cat: 'trim', ar: 'شريط فرو للذيل السفلي', en: 'Fur Hem Trim Band', qty: 1, fold: true, arch: 'strip', w: 62, h: 8 },
  { id: 'piping_strip', cat: 'trim', ar: 'شريط بايبينغ للتزيين', en: 'Piping Trim Strip', qty: 1, arch: 'strip', w: 72, h: 3.5 },
  { id: 'pleated_trim', cat: 'trim', ar: 'شريط تزيين بكسرات دقيقة', en: 'Pleated Trim Strip', qty: 2, arch: 'strip', w: 64, h: 7 },
  { id: 'smocked_panel', cat: 'trim', ar: 'قطعة مطاط سموك (تزميم)', en: 'Smocked Elastic Panel', qty: 2, arch: 'strip', w: 48, h: 18 },
  { id: 'belt_loops_strip', cat: 'trim', ar: 'شريط عراوي الحزام (6×)', en: 'Belt Loops Strip', qty: 1, arch: 'strip', w: 48, h: 3.5 },
  { id: 'sash_ribbon', cat: 'trim', ar: 'شريط ساتان للخصر', en: 'Satin Waist Ribbon', qty: 1, fold: true, arch: 'strip', w: 74, h: 8 },
  { id: 'rosette_strip', cat: 'trim', ar: 'شريط وردة قماش ثلاثية الأبعاد', en: '3D Fabric Rosette Strip', qty: 1, arch: 'strip', w: 44, h: 9 },
  { id: 'decorative_tab', cat: 'trim', ar: 'لسان تزيين مع زر', en: 'Decorative Button Tab', qty: 4, arch: 'tab', w: 12, h: 4 },

  // 10. PANTS & JUMPSUIT DETAILS (25)
  { id: 'palazzo_leg_extension', cat: 'pants', ar: 'توسيع ساق بنطال بالازو', en: 'Palazzo Wide Leg Extension', qty: 4, arch: 'panel', w: 22, h: 78 },
  { id: 'culotte_hem_band', cat: 'pants', ar: 'كمر سفلي لبنطال كولوت', en: 'Culotte Wide Hem Band', qty: 2, arch: 'strip', w: 54, h: 8 },
  { id: 'trouser_front_pleat', cat: 'pants', ar: 'زيادة كسرات البنطال الأمامية', en: 'Front Pleat Allowance', qty: 2, arch: 'strip', w: 8, h: 24 },
  { id: 'trouser_back_dart_stay', cat: 'pants', ar: 'تثبيت بنسة البنطال الخلفية', en: 'Back Dart Stay', qty: 2, arch: 'strip', w: 6, h: 14 },
  { id: 'crotch_gusset', cat: 'pants', ar: 'قطعة راحة الحجر (غوسيت)', en: 'Crotch Comfort Gusset', qty: 1, arch: 'pocket_pointed', w: 12, h: 18 },
  { id: 'knee_patch', cat: 'pants', ar: 'رقعة ركبة مزدوجة', en: 'Reinforced Knee Patch', qty: 2, arch: 'pocket_curved', w: 18, h: 22 },
  { id: 'cargo_knee_pleat', cat: 'pants', ar: 'قطعة كسرة ركبة كارجو', en: 'Cargo Articulated Knee', qty: 2, arch: 'panel', w: 24, h: 18 },
  { id: 'stirrup_strap', cat: 'pants', ar: 'شريط قدم لبنطال ستيروب', en: 'Stirrup Foot Strap', qty: 2, arch: 'strip', w: 20, h: 5 },
  { id: 'suspender_strap', cat: 'pants', ar: 'حمالات سالوبيت / بنطال', en: 'Overall Suspender Straps', qty: 2, arch: 'strip', w: 68, h: 7 },
  { id: 'side_tuxedo_stripe', cat: 'pants', ar: 'شريط جانبي لبنطال سموكنغ', en: 'Tuxedo Side Stripe', qty: 2, arch: 'strip', w: 4, h: 84 },
  { id: 'waistband_extension', cat: 'pants', ar: 'لسان إغلاق حزام البنطال', en: 'Waistband Extension Tab', qty: 1, arch: 'tab', w: 14, h: 8 },
  { id: 'elastic_tunnel', cat: 'pants', ar: 'مجرى مطاط خلفي للخصر', en: 'Back Elastic Waist Tunnel', qty: 1, arch: 'strip', w: 44, h: 9 },
  { id: 'ankle_tie_strap', cat: 'pants', ar: 'أربطة كاحل للبنطال', en: 'Ankle Tie Straps', qty: 2, arch: 'bow', w: 46, h: 5 },
  { id: 'turnup_cuff', cat: 'pants', ar: 'ثنية سفلية مقلوبة للبنطال', en: 'Trouser Turn-Up Cuff', qty: 2, arch: 'strip', w: 42, h: 10 },
  { id: 'gusset_diamond', cat: 'pants', ar: 'معين توسيع رياضي', en: 'Athletic Diamond Gusset', qty: 1, arch: 'pocket_pointed', w: 14, h: 20 },
  { id: 'flared_leg_godet', cat: 'pants', ar: 'جوديه توسيع أسفل الساق', en: 'Flared Leg Godet', qty: 4, arch: 'godet', w: 18, h: 36 },
  { id: 'bootcut_panel', cat: 'pants', ar: 'توسيع ساق بوت كات', en: 'Bootcut Hem Panel', qty: 4, arch: 'godet', w: 14, h: 30 },
  { id: 'harem_drop_crotch', cat: 'pants', ar: 'قطعة حجر واسع (شروال)', en: 'Harem Drop-Crotch Panel', qty: 2, arch: 'cape', w: 42, h: 48 },
  { id: 'dhoti_drape', cat: 'pants', ar: 'درابيه بنطال شروال منسدل', en: 'Dhoti Draped Panel', qty: 2, arch: 'peplum', w: 48, h: 42 },
  { id: 'jumpsuit_waist_casing', cat: 'pants', ar: 'مجرى حزام الجمبسوت', en: 'Jumpsuit Waist Casing', qty: 1, fold: true, arch: 'strip', h: 6, scaleBy: 'waist' },
  { id: 'bib_pocket', cat: 'pants', ar: 'جيب صدرية السالوبيت', en: 'Overall Bib Pocket', qty: 1, arch: 'pocket_pointed', w: 14, h: 15 },
  { id: 'hammer_loop', cat: 'pants', ar: 'عروة جانبية لبنطال كارجو', en: 'Utility Hammer Loop', qty: 1, arch: 'strip', w: 16, h: 4 },
  { id: 'back_yoke_jeans', cat: 'pants', ar: 'سفرة الجينز الخلفية', en: 'Jeans Back Yoke', qty: 2, arch: 'curved_collar', w: 22, h: 10 },
  { id: 'front_pocket_facing', cat: 'pants', ar: 'سجاف جيب البنطال الأمامي', en: 'Front Pocket Facing', qty: 2, arch: 'facing_curve', w: 12, h: 18 },
  { id: 'coin_pocket_bag', cat: 'pants', ar: 'كيس جيب صغير داخلي', en: 'Inner Coin Pocket Bag', qty: 1, arch: 'pocket_rect', w: 10, h: 12 },

  // 11. ABAYA, KAFTAN & TRADITIONAL (25)
  { id: 'bisht_sleeve_panel', cat: 'abaya', ar: 'جناح كم عباية بشت', en: 'Bisht Abaya Wing Panel', qty: 2, arch: 'cape', w: 58, h: 64 },
  { id: 'cloche_skirt_gore', cat: 'abaya', ar: 'قطعة توسيع عباية كلوش', en: 'Cloche Abaya Gore', qty: 4, arch: 'godet', w: 32, h: 80 },
  { id: 'kaftan_front_trim', cat: 'abaya', ar: 'شريط تطريز قفطان أمامي', en: 'Kaftan Front Trim Band', qty: 1, arch: 'strip', w: 8, h: 80 },
  { id: 'jalabiya_yoke', cat: 'abaya', ar: 'سفرة صدر جلابية مطرزة', en: 'Jalabiya Embroidered Yoke', qty: 2, fold: true, arch: 'yoke', w: 22, h: 20 },
  { id: 'moroccan_sfifa_band', cat: 'abaya', ar: 'شريط سفيفة مغربية', en: 'Moroccan Sfifa Trim', qty: 2, arch: 'strip', w: 4, h: 82 },
  { id: 'djellaba_hood', cat: 'abaya', ar: 'قبعة جلابة مغربية مدببة', en: 'Moroccan Djellaba Hood', qty: 2, arch: 'hood', scaleBy: 'neck' },
  { id: 'thobe_placket', cat: 'abaya', ar: 'جيب ومرد ثوب رجالي', en: 'Thobe Front Placket', qty: 2, arch: 'strip', w: 5.5, h: 32 },
  { id: 'thobe_collar_band', cat: 'abaya', ar: 'ياقة ثوب واقفة مقواة', en: 'Thobe Stand Collar', qty: 2, fold: true, arch: 'curved_collar', h: 4.5, scaleBy: 'neck' },
  { id: 'shalwar_kali_panel', cat: 'abaya', ar: 'قطعة توسيع جانبية (كالي)', en: 'Shalwar Kali Side Panel', qty: 4, arch: 'panel', w: 18, h: 80 },
  { id: 'kurta_side_slit_facing', cat: 'abaya', ar: 'سجاف فتحات الكورتا الجانبية', en: 'Kurta Side Slit Facing', qty: 4, arch: 'strip', w: 5, h: 38 },
  { id: 'dupatta_border', cat: 'abaya', ar: 'شريط حافة شال / طرحة', en: 'Scarf / Dupatta Border', qty: 2, arch: 'strip', w: 74, h: 8 },
  { id: 'cape_abaya_back', cat: 'abaya', ar: 'كاب خلفي متصل بالعباية', en: 'Attached Abaya Cape Back', qty: 1, fold: true, arch: 'cape', w: 58, h: 78 },
  { id: 'pleated_abaya_insert', cat: 'abaya', ar: 'قطعة بليسيه جانبية للعباية', en: 'Pleated Abaya Side Insert', qty: 2, arch: 'strip', w: 34, h: 82 },
  { id: 'kimono_cuff_band', cat: 'abaya', ar: 'أسورة كم عباية عريضة', en: 'Wide Abaya Cuff Band', qty: 2, arch: 'strip', w: 36, h: 12 },
  { id: 'wrap_abaya_tie', cat: 'abaya', ar: 'رباط داخلي وخارجي لعباية اللف', en: 'Wrap Abaya Ties', qty: 2, arch: 'strip', w: 64, h: 5 },
  { id: 'modesty_underdress_strap', cat: 'abaya', ar: 'حمالات فستان داخلي للعباية', en: 'Underdress Slip Straps', qty: 2, arch: 'strip', w: 40, h: 4 },
  { id: 'sleeve_lace_insert', cat: 'abaya', ar: 'قطعة دانتيل لطرف الكم', en: 'Sleeve Lace Insert', qty: 2, arch: 'strip', w: 34, h: 14 },
  { id: 'hem_border_band', cat: 'abaya', ar: 'شريط دانتيل / ساتان للذيل', en: 'Contrast Hem Border', qty: 2, fold: true, arch: 'strip', w: 68, h: 12 },
  { id: 'chest_embroidery_panel', cat: 'abaya', ar: 'لوحة تطريز صدر أمامية', en: 'Chest Embroidery Panel', qty: 1, fold: true, arch: 'pocket_pointed', w: 16, h: 30 },
  { id: 'back_pleat_insert', cat: 'abaya', ar: 'كسرة ظهر واسعة للعباية', en: 'Abaya Back Pleat Insert', qty: 1, fold: true, arch: 'strip', w: 16, h: 80 },
  { id: 'raglan_abaya_sleeve', cat: 'abaya', ar: 'كم راجلان واسع للعباية', en: 'Wide Raglan Abaya Sleeve', qty: 2, arch: 'sleeve_raglan', w: 42, h: 72 },
  { id: 'butterfly_abaya_wing', cat: 'abaya', ar: 'جناح عباية فراشة كامل', en: 'Full Butterfly Abaya Wing', qty: 2, arch: 'sleeve_batwing', w: 54, h: 74 },
  { id: 'layered_abaya_front', cat: 'abaya', ar: 'طبقة أمامية مزدوجة للعباية', en: 'Double-Layer Abaya Front', qty: 2, arch: 'panel', w: 32, h: 82 },
  { id: 'belt_casing_strip', cat: 'abaya', ar: 'مجرى حزام داخلي للعباية', en: 'Internal Abaya Belt Casing', qty: 1, fold: true, arch: 'strip', h: 5.5, scaleBy: 'waist' },
  { id: 'scarf_attached_panel', cat: 'abaya', ar: 'طرحة متصلة بياقة العباية', en: 'Attached Abaya Scarf', qty: 1, arch: 'strip', w: 76, h: 48 },
];

export const SHAPE_LIBRARY: Record<string, ParametricShapeDef> = {
  ...Object.fromEntries(
    SEEDS.map((s) => [
      s.id,
      {
        id: s.id,
        category: s.cat,
        nameAr: s.ar,
        nameEn: s.en,
        cutQty: s.qty,
        onFold: Boolean(s.fold),
        noteAr: `${s.ar} — قطعة مُعايرة تلقائياً حسب مقاساتك.`,
        buildPts: (m: ShapeMetrics) => buildArchetypePts(s, m),
      },
    ]),
  ),
  ...buildExtraShapeLibrary(buildArchetypePts),
};

export const ALL_SHAPE_IDS: string[] = [...SEEDS.map((s) => s.id), ...EXTRA_SHAPE_IDS];

export type ShapeGroupKey = 'outerwear' | 'dress' | 'top' | 'bottoms' | 'abaya' | 'common';

const GROUP_CATEGORY_MAP: Record<ShapeGroupKey, readonly string[]> = {
  outerwear: ['outerwear', 'collar', 'hood', 'cape', 'menswear', 'denim_work'],
  dress: ['bridal', 'drapery', 'bodice', 'skirt', 'sleeve', 'lingerie_swim', 'kids'],
  top: ['bodice', 'collar', 'sleeve', 'hood', 'menswear', 'sport', 'knit_lounge', 'kids', 'lingerie_swim'],
  bottoms: ['pants', 'skirt', 'denim_work', 'sport', 'drapery'],
  abaya: ['abaya', 'oriental', 'cape', 'sleeve', 'hood', 'drapery'],
  common: ['pocket', 'trim', 'band', 'cuff', 'placket', 'accessories'],
};

export const SHAPE_GROUPS: Record<ShapeGroupKey, string[]> = {
  outerwear: [],
  dress: [],
  top: [],
  bottoms: [],
  abaya: [],
  common: [],
};

for (const id of ALL_SHAPE_IDS) {
  const cat = SHAPE_LIBRARY[id]?.category || '';
  let assigned = false;
  (Object.keys(GROUP_CATEGORY_MAP) as ShapeGroupKey[]).forEach((g) => {
    if (GROUP_CATEGORY_MAP[g].includes(cat)) {
      SHAPE_GROUPS[g].push(id);
      assigned = true;
    }
  });
  if (!assigned) SHAPE_GROUPS.common.push(id);
}

export function getShapeGroupCounts(): Record<ShapeGroupKey, number> & { totalUnique: number } {
  const unique = new Set<string>();
  (Object.keys(SHAPE_GROUPS) as ShapeGroupKey[]).forEach((g) => {
    for (const id of SHAPE_GROUPS[g]) unique.add(id);
  });
  return {
    outerwear: SHAPE_GROUPS.outerwear.length,
    dress: SHAPE_GROUPS.dress.length,
    top: SHAPE_GROUPS.top.length,
    bottoms: SHAPE_GROUPS.bottoms.length,
    abaya: SHAPE_GROUPS.abaya.length,
    common: SHAPE_GROUPS.common.length,
    totalUnique: unique.size,
  };
}

export function getShapeIdsForGarment(groups: ShapeGroupKey[] | string): string[] {
  const list: ShapeGroupKey[] = Array.isArray(groups)
    ? groups
    : [groups as ShapeGroupKey];
  const validGroups = list.filter((g): g is ShapeGroupKey => g in SHAPE_GROUPS);
  const selected = new Set<string>();
  if (validGroups.length === 0) {
    // Safety net: if garment type is unclear, combine the core groups
    for (const g of ['dress', 'top', 'outerwear', 'common'] as ShapeGroupKey[]) {
      for (const id of SHAPE_GROUPS[g]) selected.add(id);
    }
    return Array.from(selected);
  }
  for (const g of validGroups) {
    for (const id of SHAPE_GROUPS[g]) selected.add(id);
  }
  // Always include relevant general extras (pockets, trims, bands, cuffs, plackets, accessories)
  for (const id of SHAPE_GROUPS.common) selected.add(id);
  return Array.from(selected);
}
