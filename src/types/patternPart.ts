export type PatternSlot =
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

export const PRESET_LABEL_TO_SLOT: Record<string, PatternSlot> = {
  'ياقة': 'collar',
  'فتحة الرقبة': 'neckline',
  'صدر': 'bodice',
  'كورسيه': 'corset',
  'كم أيمن': 'sleeve_right',
  'كم أيسر': 'sleeve_left',
  'تنورة': 'skirt',
  'خصر / حزام': 'waistband',
  'ذيل / حافة': 'train',
  'جيب': 'pocket',
  'أزرار / سحاب': 'closure_strip',
  'وردة / زخرفة': 'detail',
  'كسرة / زم': 'pleat_zone',
  'فتحة / شق': 'slit',
};

export const PATTERN_SLOT_META: Array<{ slot: PatternSlot; labelAr: string; defaultColor: string }> = [
  { slot: 'collar', labelAr: 'ياقة', defaultColor: '#0284c7' },
  { slot: 'neckline', labelAr: 'فتحة الرقبة', defaultColor: '#4f46e5' },
  { slot: 'bodice', labelAr: 'صدر', defaultColor: '#ea580c' },
  { slot: 'corset', labelAr: 'كورسيه', defaultColor: '#dc2626' },
  { slot: 'sleeve_right', labelAr: 'كم أيمن', defaultColor: '#16a34a' },
  { slot: 'sleeve_left', labelAr: 'كم أيسر', defaultColor: '#0d9488' },
  { slot: 'skirt', labelAr: 'تنورة', defaultColor: '#9333ea' },
  { slot: 'waistband', labelAr: 'خصر / حزام', defaultColor: '#db2777' },
  { slot: 'train', labelAr: 'ذيل / حافة', defaultColor: '#d97706' },
  { slot: 'pocket', labelAr: 'جيب', defaultColor: '#65a30d' },
  { slot: 'closure_strip', labelAr: 'أزرار / سحاب', defaultColor: '#475569' },
  { slot: 'detail', labelAr: 'وردة / زخرفة', defaultColor: '#c026d3' },
  { slot: 'pleat_zone', labelAr: 'كسرة / زم', defaultColor: '#0891b2' },
  { slot: 'slit', labelAr: 'فتحة / شق', defaultColor: '#e11d48' },
];

export function mapLabelToPatternSlot(label: string): PatternSlot {
  const cleaned = String(label || '').trim();
  if (cleaned in PRESET_LABEL_TO_SLOT) {
    return PRESET_LABEL_TO_SLOT[cleaned];
  }
  return 'detail';
}

export function getSlotLabelAr(slot: PatternSlot): string {
  return PATTERN_SLOT_META.find((m) => m.slot === slot)?.labelAr || 'قطعة';
}

export interface BaseMeasurements {
  bustCm: number;
  waistCm: number;
  hipCm: number;
  shoulderCm: number;
  armLengthCm: number;
  neckCm: number;
  backLengthCm: number;
}

export const DEFAULT_BASE_MEASUREMENTS: BaseMeasurements = {
  bustCm: 92,
  waistCm: 74,
  hipCm: 98,
  shoulderCm: 40,
  armLengthCm: 60,
  neckCm: 37,
  backLengthCm: 41,
};

export interface PatternAnchors {
  necklineArcCm?: number;
  shoulderSeamCm?: number;
  armholeArcCm?: number;
  sleeveCapArcCm?: number;
  waistArcCm?: number;
  hipArcCm?: number;
  sideSeamCm?: number;
  hemArcCm?: number;
}

export interface PatternPoint {
  x: number;
  y: number;
  curve?: boolean;
  label?: string;
}

export type InternalPatternLineKind =
  | 'dart'
  | 'boning'
  | 'panel_seam'
  | 'princess_line'
  | 'bust_cup'
  | 'lining_line'
  | 'fold_line'
  | 'zone_note';

export interface InternalPatternLine {
  id: string;
  kind: InternalPatternLineKind;
  labelAr?: string;
  points: Array<{ x: number; y: number }>;
}

export interface CutSpec {
  cutMain: number;
  cutLining: number;
  cutInterfacing: number;
  onFold: boolean;
  mirrorPair: boolean;
  noteAr?: string;
}

export interface FabricBadge {
  fabricNameAr: string;
  stretchPercent: number;
  isSheerOrLace?: boolean;
}

export interface PatternPartParams {
  fabricSpecific: string;
  stretchPercent: number;
  fit: string;
  collarType?: string;
  collarHeightCm?: number;
  sleeveType?: string;
  sleeveLengthCm?: number;
  necklineDepthCm?: number;
  skirtStyle?: string;
  lengthCm?: number;
  seamAllowanceCm: number;
  easeCm: number;
  includeDarts?: boolean;
  includeBoning?: boolean;
  corsetPanels?: 2 | 3 | 4;
  includeLining?: boolean;
  cutSpec?: CutSpec;
}

export interface PatternPartGeometry {
  points: PatternPoint[];
  svgPath: string;
  widthCm: number;
  heightCm: number;
  grainline?: { x1: number; y1: number; x2: number; y2: number };
  notches?: Array<{ x: number; y: number; label?: string }>;
  internalLines?: InternalPatternLine[];
}

export interface SavedPatternPart {
  id: string;
  nameAr: string;
  slot: PatternSlot;
  sourceLabelAr: string;
  color: string;
  sourceEntryId?: string;
  sourceTitle?: string;
  verified: boolean;
  baseMeasurements: BaseMeasurements;
  anchors: PatternAnchors;
  params: PatternPartParams;
  geometry: PatternPartGeometry;
  notesAr: string;
  cutSpec?: CutSpec;
  fabricBadge?: FabricBadge;
  partFileId?: string;
  svgFileId?: string;
  createdAt: string;
  updatedAt: string;
}
