import { offsetPolygon, polylineLength, type Pt } from '../studio/geometry';
import {
  DEFAULT_BASE_MEASUREMENTS,
  type BaseMeasurements,
  type CutSpec,
  type FabricBadge,
  type InternalPatternLine,
  type InternalPatternLineKind,
  type PatternAnchors,
  type PatternPartGeometry,
  type PatternPartParams,
  type PatternPoint,
  type PatternSlot,
  type SavedPatternPart,
} from '../types/patternPart';

export interface EntryFormContext {
  fabricSpecific?: string;
  stretchPercent?: number;
  fit?: string;
  collarType?: string;
  sleeveType?: string;
  neckline?: string;
  skirtStyle?: string;
  lengthPreset?: string;
  isCorsetGown?: boolean;
  corsetPanels?: number;
  slitPosition?: string;
  shapingType?: string;
}

function r1(n: number): number {
  return Math.round(n * 10) / 10;
}

function clamp(n: number, min: number, max: number): number {
  return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : min;
}

function dist(a: PatternPoint, b: PatternPoint): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

/**
 * Builds a smooth closed SVG path in cm coordinates from PatternPoints.
 * Points marked `curve: true` are connected using smooth quadratic Bezier midpoints.
 */
export function buildSvgPathFromPoints(points: PatternPoint[]): string {
  if (!points.length) return '';
  if (points.length === 1) return `M ${r1(points[0].x)} ${r1(points[0].y)} Z`;
  const parts: string[] = [`M ${r1(points[0].x)} ${r1(points[0].y)}`];
  const n = points.length;
  for (let i = 1; i < n; i++) {
    const prev = points[i - 1];
    const cur = points[i];
    const next = points[(i + 1) % n];
    if (cur.curve) {
      const mx = r1((cur.x + next.x) / 2);
      const my = r1((cur.y + next.y) / 2);
      parts.push(`Q ${r1(cur.x)} ${r1(cur.y)} ${mx} ${my}`);
    } else if (prev.curve) {
      parts.push(`L ${r1(cur.x)} ${r1(cur.y)}`);
    } else {
      parts.push(`L ${r1(cur.x)} ${r1(cur.y)}`);
    }
  }
  parts.push('Z');
  return parts.join(' ');
}

/**
 * Computes an outward seam allowance SVG path using the existing `offsetPolygon` from studio/geometry.ts.
 */
export function computeSeamAllowanceSvgPath(points: PatternPoint[], seamAllowanceCm: number): string {
  if (seamAllowanceCm <= 0 || points.length < 3) return '';
  const pts: Pt[] = points.map((p) => [p.x, p.y]);
  const allowances = pts.map(() => seamAllowanceCm);
  const offset = offsetPolygon(pts, allowances);
  if (!offset.length) return '';
  const d = offset.map((p, i) => `${i === 0 ? 'M' : 'L'} ${r1(p[0])} ${r1(p[1])}`).join(' ');
  return `${d} Z`;
}

export function normalizePointsToOrigin(points: PatternPoint[]): {
  points: PatternPoint[];
  widthCm: number;
  heightCm: number;
  shiftX: number;
  shiftY: number;
} {
  if (!points.length) return { points: [], widthCm: 0, heightCm: 0, shiftX: 0, shiftY: 0 };
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of points) {
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }
  const normalized = points.map((p) => ({
    ...p,
    x: r1(p.x - minX),
    y: r1(p.y - minY),
  }));
  return {
    points: normalized,
    widthCm: r1(Math.max(1, maxX - minX)),
    heightCm: r1(Math.max(1, maxY - minY)),
    shiftX: minX,
    shiftY: minY,
  };
}

export function computeAnchorsForSlot(slot: PatternSlot, points: PatternPoint[]): PatternAnchors {
  if (points.length < 3) return {};
  const segLen = (i1: number, i2: number): number => {
    const a = points[Math.max(0, Math.min(points.length - 1, i1))];
    const b = points[Math.max(0, Math.min(points.length - 1, i2))];
    return r1(dist(a, b));
  };
  const arcLen = (indices: number[]): number => {
    const poly: Pt[] = indices
      .filter((i) => i >= 0 && i < points.length)
      .map((i) => [points[i].x, points[i].y]);
    return r1(polylineLength(poly));
  };

  switch (slot) {
    case 'collar':
      return { necklineArcCm: r1(arcLen([0, 1, 2]) * 2) };
    case 'neckline':
      return {
        necklineArcCm: r1(arcLen([0, 1, 2]) * 2),
        shoulderSeamCm: segLen(2, 3),
      };
    case 'bodice':
      return {
        necklineArcCm: r1(arcLen([0, 1]) * 2),
        shoulderSeamCm: segLen(1, 2),
        armholeArcCm: arcLen([2, 3, 4]),
        sideSeamCm: segLen(4, 5),
        waistArcCm: r1(segLen(5, 6) * 2),
      };
    case 'corset':
      return {
        waistArcCm: r1(segLen(4, 5) * 2),
        sideSeamCm: segLen(3, 4),
        hemArcCm: r1(segLen(4, 5) * 2),
      };
    case 'sleeve_right':
    case 'sleeve_left':
      return {
        sleeveCapArcCm: arcLen([0, 1, 2, 3, 4]),
        sideSeamCm: segLen(4, 5),
        hemArcCm: segLen(5, 6),
      };
    case 'skirt':
      return {
        waistArcCm: r1(arcLen([0, 1, 2]) * 2),
        sideSeamCm: segLen(2, 3),
        hemArcCm: r1(arcLen([3, 4, 5]) * 2),
      };
    case 'waistband':
      return { waistArcCm: segLen(0, 1) };
    case 'train':
      return {
        waistArcCm: r1(segLen(0, 1) * 2),
        sideSeamCm: segLen(1, 2),
        hemArcCm: r1(arcLen([2, 3, 4]) * 2),
      };
    case 'pocket':
      return { hemArcCm: segLen(0, 1), sideSeamCm: segLen(1, 2) };
    case 'closure_strip':
      return { sideSeamCm: segLen(1, 2) };
    case 'pleat_zone':
      return { waistArcCm: segLen(0, 1), sideSeamCm: segLen(1, 2), hemArcCm: segLen(2, 3) };
    case 'slit':
      return { sideSeamCm: segLen(1, 2) };
    case 'detail':
    default:
      return { hemArcCm: segLen(0, 1), sideSeamCm: segLen(1, 2) };
  }
}

const FABRIC_NAME_AR_MAP: Record<string, string> = {
  cotton: 'قطن',
  linen: 'كتان',
  satin: 'ساتان',
  silk: 'حرير',
  chiffon: 'شيفون',
  tulle: 'تول',
  lace: 'دانتيل',
  organza: 'أورجانزا',
  wool: 'صوف',
  denim: 'جينز',
  leather: 'جلد',
  jersey: 'جيرسي',
  velvet: 'مخمل',
  crepe: 'كريب',
  scuba: 'سكوبا',
};

export function computeFabricBadge(fabricSpecific?: string, stretchPercent?: number): FabricBadge {
  const key = String(fabricSpecific || 'cotton').trim().toLowerCase();
  const stretch = Math.round(clamp(Number(stretchPercent ?? 0), 0, 50));
  const fabricNameAr = FABRIC_NAME_AR_MAP[key] || (fabricSpecific && fabricSpecific.trim() ? fabricSpecific.trim() : 'قطن');
  const isSheerOrLace = /lace|tulle|organza|chiffon|sheer|mesh|دانتيل|تول|شيفون|أورجانزا|شفاف/i.test(
    `${key} ${fabricNameAr}`,
  );
  return { fabricNameAr, stretchPercent: stretch, isSheerOrLace };
}

export function getDefaultCutSpecForSlot(slot: PatternSlot): CutSpec {
  switch (slot) {
    case 'collar':
      return { cutMain: 2, cutLining: 0, cutInterfacing: 1, onFold: true, mirrorPair: false };
    case 'neckline':
      return { cutMain: 1, cutLining: 0, cutInterfacing: 1, onFold: true, mirrorPair: false };
    case 'bodice':
      return { cutMain: 1, cutLining: 1, cutInterfacing: 0, onFold: true, mirrorPair: false };
    case 'corset':
      return { cutMain: 2, cutLining: 2, cutInterfacing: 2, onFold: false, mirrorPair: true };
    case 'sleeve_right':
    case 'sleeve_left':
      return { cutMain: 1, cutLining: 0, cutInterfacing: 0, onFold: false, mirrorPair: false };
    case 'skirt':
      return { cutMain: 1, cutLining: 1, cutInterfacing: 0, onFold: true, mirrorPair: false };
    case 'waistband':
      return { cutMain: 1, cutLining: 0, cutInterfacing: 1, onFold: true, mirrorPair: false };
    case 'train':
      return { cutMain: 1, cutLining: 1, cutInterfacing: 0, onFold: true, mirrorPair: false };
    case 'pocket':
      return { cutMain: 2, cutLining: 0, cutInterfacing: 0, onFold: false, mirrorPair: true };
    case 'closure_strip':
      return { cutMain: 2, cutLining: 0, cutInterfacing: 2, onFold: false, mirrorPair: false };
    default:
      return { cutMain: 1, cutLining: 0, cutInterfacing: 0, onFold: false, mirrorPair: false };
  }
}

export function formatCutSpecSummaryAr(cutSpec?: CutSpec): string {
  if (!cutSpec) return '';
  const parts: string[] = [];
  if (cutSpec.cutMain > 0) parts.push(`${cutSpec.cutMain}× أساسي`);
  if (cutSpec.cutLining > 0) parts.push(`${cutSpec.cutLining}× بطانة`);
  if (cutSpec.cutInterfacing > 0) parts.push(`${cutSpec.cutInterfacing}× فازلين`);
  if (cutSpec.onFold) parts.push('على الطي');
  if (cutSpec.mirrorPair) parts.push('زوج متناظر');
  return parts.join(' | ');
}

export function getInternalLineStyle(kind: InternalPatternLineKind): {
  stroke: string;
  dash?: string;
  strokeWidth: number;
  legendAr: string;
} {
  switch (kind) {
    case 'dart':
      return { stroke: '#dc2626', strokeWidth: 0.22, legendAr: 'بنس' };
    case 'princess_line':
      return { stroke: '#ef4444', dash: '1.2 0.5', strokeWidth: 0.24, legendAr: 'قصة برنسيس' };
    case 'panel_seam':
      return { stroke: '#b91c1c', dash: '0.9 0.45', strokeWidth: 0.24, legendAr: 'خياطة ألواح' };
    case 'boning':
      return { stroke: '#2563eb', dash: '1.4 0.4 0.3 0.4', strokeWidth: 0.24, legendAr: 'عظام كورسيه' };
    case 'bust_cup':
      return { stroke: '#9333ea', dash: '0.7 0.45', strokeWidth: 0.24, legendAr: 'قوس الصدر' };
    case 'lining_line':
      return { stroke: '#16a34a', dash: '0.9 0.45', strokeWidth: 0.24, legendAr: 'حد البطانة' };
    case 'fold_line':
      return { stroke: '#0f172a', dash: '1.6 0.4 0.3 0.4', strokeWidth: 0.28, legendAr: 'خط الطي' };
    case 'zone_note':
    default:
      return { stroke: '#64748b', dash: '0.6 0.4', strokeWidth: 0.18, legendAr: 'خط إرشادي' };
  }
}

export function getDefaultParamsForSlot(slot: PatternSlot, ctx: EntryFormContext): PatternPartParams {
  const stretch = clamp(Number(ctx.stretchPercent ?? 0), 0, 50);
  const fit = ctx.fit || 'regular';
  const baseEase = fit === 'tight' ? 1 : fit === 'loose' ? 8 : fit === 'oversized' ? 14 : 4;
  const easeCm = r1(stretch >= 20 ? Math.max(-2, baseEase - 4) : baseEase);
  const lengthMap: Record<string, number> = { mini: 50, midi: 75, maxi: 105, floor: 118 };
  const skirtLen = lengthMap[ctx.lengthPreset || 'midi'] || 75;
  const cutSpec = getDefaultCutSpecForSlot(slot);
  const rawPanels = Number(ctx.corsetPanels ?? 6);
  const panelsPerHalf: 2 | 3 | 4 = rawPanels >= 8 ? 4 : rawPanels <= 4 ? 2 : 3;

  return {
    fabricSpecific: ctx.fabricSpecific || 'cotton',
    stretchPercent: stretch,
    fit,
    collarType: ctx.collarType || 'stand',
    collarHeightCm: slot === 'collar' ? (ctx.collarType === 'shirt' ? 6.5 : 4.5) : 4,
    sleeveType: ctx.sleeveType || 'setIn',
    sleeveLengthCm: ctx.sleeveType === 'short' ? 24 : ctx.sleeveType === 'threequarter' ? 44 : 60,
    necklineDepthCm: ctx.neckline === 'vneck' ? 16 : ctx.neckline === 'square' ? 12 : 9,
    skirtStyle: ctx.skirtStyle || 'aline',
    lengthCm: slot === 'skirt' ? skirtLen : slot === 'train' ? 95 : 42,
    seamAllowanceCm: 1.5,
    easeCm,
    includeDarts: slot === 'bodice' || slot === 'skirt',
    includeBoning: slot === 'corset',
    corsetPanels: panelsPerHalf,
    includeLining: cutSpec.cutLining > 0,
    cutSpec,
  };
}

export function generateCadPart(
  slot: PatternSlot,
  ctx: EntryFormContext,
  baseMeasurementsInput?: Partial<BaseMeasurements>,
  paramOverrides?: Partial<PatternPartParams>,
): {
  baseMeasurements: BaseMeasurements;
  params: PatternPartParams;
  geometry: PatternPartGeometry;
  anchors: PatternAnchors;
  cutSpec: CutSpec;
  fabricBadge: FabricBadge;
} {
  const m: BaseMeasurements = {
    ...DEFAULT_BASE_MEASUREMENTS,
    ...(baseMeasurementsInput || {}),
  };
  const params: PatternPartParams = {
    ...getDefaultParamsForSlot(slot, ctx),
    ...(paramOverrides || {}),
  };

  let rawPoints: PatternPoint[] = [];
  let notches: Array<{ x: number; y: number; label?: string }> = [];
  let grainline: { x1: number; y1: number; x2: number; y2: number } | undefined;

  const halfNeck = clamp(m.neckCm / 2, 14, 26);
  const quarterBust = clamp((m.bustCm + params.easeCm) / 4, 18, 42);
  const quarterWaist = clamp((m.waistCm + params.easeCm * 0.7) / 4, 14, 38);
  const quarterHip = clamp((m.hipCm + params.easeCm) / 4, 19, 44);
  const halfShoulder = clamp(m.shoulderCm / 2, 16, 26);
  const armholeDepth = clamp(m.bustCm * 0.21 + 2.5, 18, 28);

  switch (slot) {
    case 'collar': {
      const h = clamp(params.collarHeightCm ?? 4.5, 2, 14);
      const lift = params.collarType === 'shirt' ? 1.8 : 1.0;
      rawPoints = [
        { x: 0, y: lift, label: 'منتصف الخلف' },
        { x: r1(halfNeck * 0.55), y: r1(lift * 0.6), curve: true },
        { x: r1(halfNeck), y: 0, label: 'طرف الياقة' },
        { x: r1(halfNeck + (params.collarType === 'shirt' ? 1.5 : 0)), y: r1(h), label: 'أعلى الطرف' },
        { x: r1(halfNeck * 0.55), y: r1(h + lift * 0.6), curve: true },
        { x: 0, y: r1(h + lift), label: 'أعلى الخلف' },
      ];
      notches = [{ x: r1(halfNeck * 0.45), y: r1(lift * 0.7), label: 'كتف' }];
      break;
    }

    case 'neckline': {
      const nw = clamp(m.neckCm / 5.2, 6.5, 12);
      const nd = clamp(params.necklineDepthCm ?? 9, 4, 24);
      const facing = 4.5;
      rawPoints = [
        { x: 0, y: r1(nd), label: 'منتصف الأمام' },
        { x: r1(nw * 0.65), y: r1(nd * 0.72), curve: true },
        { x: r1(nw), y: 0, label: 'نقطة الكتف' },
        { x: r1(nw + facing), y: 1.0, label: 'عرض السجاف' },
        { x: r1(nw * 0.8 + facing), y: r1(nd * 0.82 + facing * 0.7), curve: true },
        { x: 0, y: r1(nd + facing), label: 'أسفل السجاف' },
      ];
      notches = [{ x: r1(nw), y: 0, label: 'كتف' }];
      break;
    }

    case 'bodice': {
      const nw = clamp(m.neckCm / 5.2, 6.5, 11);
      const nd = clamp(params.necklineDepthCm ?? 8.5, 4, 22);
      const len = clamp(m.backLengthCm + 2, 34, 56);
      rawPoints = [
        { x: 0, y: r1(nd), label: 'رقبة أمام' },
        { x: r1(nw), y: 0, curve: true, label: 'أعلى الكتف' },
        { x: r1(halfShoulder), y: 2.5, label: 'طرف الكتف' },
        { x: r1(halfShoulder - 1.2), y: r1(armholeDepth * 0.65), curve: true, label: 'حفرة الإبط' },
        { x: r1(quarterBust), y: r1(armholeDepth), label: 'الإبط' },
        { x: r1(quarterWaist + 2), y: r1(len), label: 'خصر جانبي' },
        { x: 0, y: r1(len + 1), label: 'خصر وسط' },
      ];
      notches = [
        { x: r1(halfShoulder - 0.8), y: r1(armholeDepth * 0.55), label: 'إبط' },
        { x: r1(quarterBust * 0.5), y: r1(armholeDepth + 3), label: 'صدر' },
      ];
      break;
    }

    case 'corset': {
      const panels = clamp(Number(ctx.corsetPanels ?? 8), 6, 10);
      const panelBustW = r1((m.bustCm - 2) / panels);
      const panelWaistW = r1((m.waistCm - 4) / panels);
      const h = clamp(params.lengthCm ?? 34, 24, 48);
      const inset = r1(Math.max(0.5, (panelBustW - panelWaistW) / 2));
      rawPoints = [
        { x: 0, y: 1.2, label: 'أعلى وسط' },
        { x: r1(panelBustW * 0.5), y: 0, curve: true, label: 'قوس الصدر' },
        { x: r1(panelBustW), y: 1.2, label: 'أعلى جانب' },
        { x: r1(panelBustW - inset), y: r1(h * 0.68), curve: true, label: 'خصر يمين' },
        { x: r1(panelBustW - inset * 0.4), y: r1(h), label: 'أسفل يمين' },
        { x: r1(inset * 0.4), y: r1(h), label: 'أسفل يسار' },
        { x: r1(inset), y: r1(h * 0.68), curve: true, label: 'خصر يسار' },
      ];
      notches = [
        { x: r1(inset), y: r1(h * 0.68), label: 'خصر' },
        { x: r1(panelBustW - inset), y: r1(h * 0.68), label: 'خصر' },
      ];
      break;
    }

    case 'sleeve_right':
    case 'sleeve_left': {
      const capH = clamp(armholeDepth * 0.62, 11, 18);
      const halfBicep = clamp(m.bustCm * 0.18 + params.easeCm * 0.25, 14, 24);
      const halfWrist = clamp(halfBicep * 0.62, 9, 17);
      const slLen = clamp(params.sleeveLengthCm ?? m.armLengthCm, 16, 75);
      const isLeft = slot === 'sleeve_left';
      const frontOffset = isLeft ? -1.0 : 1.0;
      rawPoints = [
        { x: 0, y: r1(capH), label: isLeft ? 'إبط خلف' : 'إبط أمام' },
        { x: r1(halfBicep * 0.45), y: r1(capH * 0.35 + frontOffset * 0.4), curve: true },
        { x: r1(halfBicep), y: 0, curve: true, label: 'رأس الكم' },
        { x: r1(halfBicep * 1.55), y: r1(capH * 0.35 - frontOffset * 0.4), curve: true },
        { x: r1(halfBicep * 2), y: r1(capH), label: isLeft ? 'إبط أمام' : 'إبط خلف' },
        { x: r1(halfBicep + halfWrist), y: r1(slLen), label: 'معصم' },
        { x: r1(halfBicep - halfWrist), y: r1(slLen), label: 'معصم' },
      ];
      notches = [
        { x: r1(halfBicep), y: 0, label: 'كتف' },
        { x: r1(isLeft ? halfBicep * 1.55 : halfBicep * 0.45), y: r1(capH * 0.38), label: 'أمام' },
      ];
      break;
    }

    case 'skirt': {
      const len = clamp(params.lengthCm ?? 75, 35, 130);
      const flare = params.skirtStyle === 'flared' || params.skirtStyle === 'circle' ? 18
        : params.skirtStyle === 'pencil' ? -2
        : params.skirtStyle === 'gathered' || params.skirtStyle === 'pleated' ? 14
        : 9;
      const hemW = clamp(quarterHip + flare, 18, 65);
      rawPoints = [
        { x: 0, y: 1.0, label: 'وسط الخصر' },
        { x: r1(quarterWaist * 0.55), y: 0.4, curve: true },
        { x: r1(quarterWaist + 1.5), y: 0, label: 'خصر جانبي' },
        { x: r1(hemW), y: r1(len), label: 'ذيل جانبي' },
        { x: r1(hemW * 0.5), y: r1(len + 1.5), curve: true },
        { x: 0, y: r1(len + 1.0), label: 'ذيل وسط' },
      ];
      notches = [{ x: r1(quarterWaist + 1.5), y: 18, label: 'خط الورك' }];
      break;
    }

    case 'waistband': {
      const w = clamp(m.waistCm + params.easeCm + 3, 58, 135);
      const h = clamp(params.collarHeightCm ?? 8, 4, 18);
      rawPoints = [
        { x: 0, y: 0, label: 'بداية الكمر' },
        { x: r1(w), y: 0, label: 'نهاية الكمر' },
        { x: r1(w), y: r1(h), label: 'أسفل الكمر' },
        { x: 0, y: r1(h) },
      ];
      notches = [{ x: r1(w / 2), y: 0, label: 'منتصف' }];
      break;
    }

    case 'train': {
      const len = clamp(params.lengthCm ?? 95, 45, 180);
      const topW = clamp(quarterHip + 4, 22, 46);
      const hemW = clamp(topW + 26, 40, 85);
      rawPoints = [
        { x: 0, y: 0, label: 'أعلى الخلف' },
        { x: r1(topW), y: 0, label: 'جانب' },
        { x: r1(hemW), y: r1(len * 0.78), label: 'ذيل جانبي' },
        { x: r1(hemW * 0.52), y: r1(len), curve: true, label: 'قوس الذيل' },
        { x: 0, y: r1(len), label: 'أقصى الذيل' },
      ];
      break;
    }

    case 'pocket': {
      const w = 14;
      const h = 16;
      rawPoints = [
        { x: 0, y: 0, label: 'فم الجيب' },
        { x: w, y: 0 },
        { x: w, y: r1(h - 3) },
        { x: r1(w * 0.5), y: h, curve: true, label: 'قاعدة الجيب' },
        { x: 0, y: r1(h - 3) },
      ];
      break;
    }

    case 'closure_strip': {
      const w = 4.5;
      const h = clamp(params.lengthCm ?? m.backLengthCm, 20, 120);
      rawPoints = [
        { x: 0, y: 0, label: 'أعلى المرد' },
        { x: w, y: 0 },
        { x: w, y: r1(h) },
        { x: 0, y: r1(h), label: 'أسفل المرد' },
      ];
      notches = [
        { x: r1(w / 2), y: 4, label: 'زر 1' },
        { x: r1(w / 2), y: r1(h * 0.5), label: 'منتصف' },
      ];
      break;
    }

    case 'pleat_zone': {
      const w = 18;
      const h = clamp(params.lengthCm ?? 45, 18, 95);
      rawPoints = [
        { x: 0, y: 0, label: 'بداية الكسرة' },
        { x: w, y: 0, label: 'نهاية الكسرة' },
        { x: r1(w + 4), y: r1(h) },
        { x: 0, y: r1(h) },
      ];
      notches = [
        { x: r1(w * 0.33), y: 0, label: 'كسرة' },
        { x: r1(w * 0.66), y: 0, label: 'كسرة' },
      ];
      break;
    }

    case 'slit': {
      const w = 6;
      const h = clamp(params.lengthCm ?? 28, 12, 55);
      rawPoints = [
        { x: 0, y: 0, label: 'بداية الفتحة' },
        { x: w, y: 0 },
        { x: w, y: r1(h) },
        { x: 0, y: r1(h), label: 'حافة الفتحة' },
      ];
      notches = [{ x: 0, y: 2, label: 'تثبيت' }];
      break;
    }

    case 'detail':
    default: {
      const w = 14;
      const h = 14;
      rawPoints = [
        { x: r1(w * 0.5), y: 0, curve: true, label: 'أعلى' },
        { x: w, y: r1(h * 0.5), curve: true, label: 'يمين' },
        { x: r1(w * 0.5), y: h, curve: true, label: 'أسفل' },
        { x: 0, y: r1(h * 0.5), curve: true, label: 'يسار' },
      ];
      break;
    }
  }

  const norm = normalizePointsToOrigin(rawPoints);
  const shiftedNotches = notches.map((nt) => ({
    ...nt,
    x: r1(nt.x - norm.shiftX),
    y: r1(nt.y - norm.shiftY),
  }));

  grainline = {
    x1: r1(norm.widthCm * 0.5),
    y1: r1(Math.max(1, norm.heightCm * 0.18)),
    x2: r1(norm.widthCm * 0.5),
    y2: r1(Math.min(norm.heightCm - 1, norm.heightCm * 0.82)),
  };

  const cutSpec: CutSpec = params.cutSpec || getDefaultCutSpecForSlot(slot);
  const fabricBadge: FabricBadge = computeFabricBadge(params.fabricSpecific, params.stretchPercent);
  const internalLines: InternalPatternLine[] = [];

  if (cutSpec.onFold) {
    internalLines.push({
      id: `${slot}_fold`,
      kind: 'fold_line',
      labelAr: 'خط الطي',
      points: [
        { x: 0.2, y: r1(Math.min(4, norm.heightCm * 0.12)) },
        { x: 0.2, y: r1(Math.max(norm.heightCm - 2, norm.heightCm * 0.88)) },
      ],
    });
  }

  if (slot === 'bodice') {
    const bustApexX = r1(norm.widthCm * 0.44);
    const bustApexY = r1(norm.heightCm * 0.56);
    if (params.includeDarts !== false) {
      internalLines.push({
        id: 'bodice_waist_dart',
        kind: 'dart',
        labelAr: 'بنس الخصر',
        points: [
          { x: r1(bustApexX - 1.4), y: norm.heightCm },
          { x: bustApexX, y: bustApexY },
          { x: r1(bustApexX + 1.4), y: norm.heightCm },
        ],
      });
      internalLines.push({
        id: 'bodice_bust_dart',
        kind: 'dart',
        labelAr: 'بنس الصدر',
        points: [
          { x: norm.widthCm, y: r1(bustApexY - 1.5) },
          { x: r1(bustApexX + 1.8), y: bustApexY },
          { x: norm.widthCm, y: r1(bustApexY + 1.5) },
        ],
      });
      internalLines.push({
        id: 'bodice_princess',
        kind: 'princess_line',
        labelAr: 'قصة برنسيس',
        points: [
          { x: r1(norm.widthCm * 0.48), y: 2.0 },
          { x: bustApexX, y: bustApexY },
          { x: bustApexX, y: norm.heightCm },
        ],
      });
    }
  } else if (slot === 'corset') {
    const panels = params.corsetPanels || 3;
    const waistY = r1(norm.heightCm * 0.68);
    const bustY = r1(norm.heightCm * 0.34);
    internalLines.push({
      id: 'corset_waist_line',
      kind: 'zone_note',
      labelAr: 'خط الخصر',
      points: [
        { x: 0.4, y: waistY },
        { x: r1(norm.widthCm - 0.4), y: waistY },
      ],
    });
    for (let i = 1; i < panels; i++) {
      const xPos = r1((norm.widthCm * i) / panels);
      internalLines.push({
        id: `corset_panel_seam_${i}`,
        kind: 'panel_seam',
        labelAr: `فاصل ${i}`,
        points: [
          { x: xPos, y: 0.8 },
          { x: xPos, y: norm.heightCm - 0.4 },
        ],
      });
      if (params.includeBoning !== false) {
        internalLines.push({
          id: `corset_boning_${i}`,
          kind: 'boning',
          labelAr: 'عظم',
          points: [
            { x: r1(xPos + 0.45), y: 1.4 },
            { x: r1(xPos + 0.45), y: r1(norm.heightCm - 1.2) },
          ],
        });
      }
    }
    if (params.includeBoning !== false) {
      internalLines.push({
        id: 'corset_boning_center',
        kind: 'boning',
        labelAr: 'عظم',
        points: [
          { x: r1(norm.widthCm * 0.5), y: 1.4 },
          { x: r1(norm.widthCm * 0.5), y: r1(norm.heightCm - 1.2) },
        ],
      });
    }
    internalLines.push({
      id: 'corset_bust_cup',
      kind: 'bust_cup',
      labelAr: 'قوس الصدر',
      points: [
        { x: r1(norm.widthCm * 0.18), y: bustY },
        { x: r1(norm.widthCm * 0.5), y: r1(bustY + 3.2) },
        { x: r1(norm.widthCm * 0.82), y: bustY },
      ],
    });
  } else if (slot === 'skirt') {
    if (params.includeDarts !== false) {
      const dartX = r1(norm.widthCm * 0.28);
      internalLines.push({
        id: 'skirt_waist_dart',
        kind: 'dart',
        labelAr: 'بنس الخصر',
        points: [
          { x: r1(dartX - 1.2), y: 0.6 },
          { x: dartX, y: r1(Math.min(13, norm.heightCm * 0.22)) },
          { x: r1(dartX + 1.2), y: 0.6 },
        ],
      });
    }
    if (params.includeLining !== false) {
      const liningY = r1(Math.max(10, norm.heightCm - 3));
      internalLines.push({
        id: 'skirt_lining_line',
        kind: 'lining_line',
        labelAr: 'حد البطانة (-3 سم)',
        points: [
          { x: 0.5, y: liningY },
          { x: r1(norm.widthCm - 0.5), y: liningY },
        ],
      });
    }
  }

  const geometry: PatternPartGeometry = {
    points: norm.points,
    svgPath: buildSvgPathFromPoints(norm.points),
    widthCm: norm.widthCm,
    heightCm: norm.heightCm,
    grainline,
    notches: shiftedNotches,
    internalLines,
  };

  const anchors = computeAnchorsForSlot(slot, norm.points);
  return { baseMeasurements: m, params: { ...params, cutSpec }, geometry, anchors, cutSpec, fabricBadge };
}

export function recomputeGeometryFromPoints(
  slot: PatternSlot,
  points: PatternPoint[],
  prevGeometry: PatternPartGeometry,
): { geometry: PatternPartGeometry; anchors: PatternAnchors } {
  const norm = normalizePointsToOrigin(points);
  const geometry: PatternPartGeometry = {
    ...prevGeometry,
    points: norm.points,
    svgPath: buildSvgPathFromPoints(norm.points),
    widthCm: norm.widthCm,
    heightCm: norm.heightCm,
    grainline: {
      x1: r1(norm.widthCm * 0.5),
      y1: r1(Math.max(1, norm.heightCm * 0.18)),
      x2: r1(norm.widthCm * 0.5),
      y2: r1(Math.min(norm.heightCm - 1, norm.heightCm * 0.82)),
    },
    internalLines: prevGeometry.internalLines,
  };
  const anchors = computeAnchorsForSlot(slot, norm.points);
  return { geometry, anchors };
}

/**
 * Splits a corset pattern part into numbered individual panels (e.g. for printing and cutting layouts).
 */
export function splitCorsetIntoPanels(part: SavedPatternPart): SavedPatternPart[] {
  const panels = part.params?.corsetPanels || 3;
  const totalW = Math.max(8, part.geometry?.widthCm || 24);
  const totalH = Math.max(18, part.geometry?.heightCm || 34);
  const panelW = r1(totalW / panels);
  const panelNames = ['أمام وسط', 'أمام جانب', 'جانب', 'خلف جانب'];

  return Array.from({ length: panels }, (_, idx) => {
    const labelSuffix = panelNames[idx] || `لوحة ${idx + 1}`;
    const inset = r1(Math.min(1.2, panelW * 0.1));
    const pts: PatternPoint[] = [
      { x: 0, y: 0.6 },
      { x: r1(panelW * 0.5), y: 0, curve: true },
      { x: panelW, y: 0.6 },
      { x: r1(panelW - inset), y: r1(totalH * 0.68), curve: true },
      { x: panelW, y: totalH },
      { x: 0, y: totalH },
      { x: inset, y: r1(totalH * 0.68), curve: true },
    ];
    const norm = normalizePointsToOrigin(pts);
    const panelCutSpec: CutSpec = {
      cutMain: idx === 0 && part.cutSpec?.onFold ? 1 : 2,
      cutLining: idx === 0 && part.cutSpec?.onFold ? 1 : 2,
      cutInterfacing: idx === 0 && part.cutSpec?.onFold ? 1 : 2,
      onFold: idx === 0 && Boolean(part.cutSpec?.onFold),
      mirrorPair: !(idx === 0 && Boolean(part.cutSpec?.onFold)),
      noteAr: `لوحة ${idx + 1} من ${panels}`,
    };
    const panelInternal: InternalPatternLine[] =
      part.params?.includeBoning !== false
        ? [
            {
              id: `${part.id}_p${idx + 1}_boning`,
              kind: 'boning',
              labelAr: 'عظم',
              points: [
                { x: r1(norm.widthCm * 0.5), y: 1.5 },
                { x: r1(norm.widthCm * 0.5), y: r1(norm.heightCm - 1.5) },
              ],
            },
          ]
        : [];
    return {
      ...part,
      id: `${part.id}_panel_${idx + 1}`,
      nameAr: `لوحة الكورسيه ${idx + 1} (${labelSuffix})`,
      cutSpec: panelCutSpec,
      geometry: {
        points: norm.points,
        svgPath: buildSvgPathFromPoints(norm.points),
        widthCm: norm.widthCm,
        heightCm: norm.heightCm,
        grainline: {
          x1: r1(norm.widthCm * 0.5),
          y1: r1(norm.heightCm * 0.18),
          x2: r1(norm.widthCm * 0.5),
          y2: r1(norm.heightCm * 0.82),
        },
        notches: [
          { x: inset, y: r1(totalH * 0.68), label: 'خصر' },
          { x: r1(panelW - inset), y: r1(totalH * 0.68), label: 'خصر' },
        ],
        internalLines: panelInternal,
      },
      anchors: computeAnchorsForSlot('corset', norm.points),
    };
  });
}

export function buildStandalonePartSvg(
  nameAr: string,
  geometry: PatternPartGeometry,
  seamAllowanceCm: number,
  color = '#0284c7',
): string {
  const pad = Math.max(3, seamAllowanceCm + 2);
  const vbW = r1(geometry.widthCm + pad * 2);
  const vbH = r1(geometry.heightCm + pad * 2 + 2);
  const saPath = computeSeamAllowanceSvgPath(geometry.points, seamAllowanceCm);
  const gl = geometry.grainline;
  const notchesSvg = (geometry.notches || [])
    .map(
      (n) =>
        `<circle cx="${r1(n.x + pad)}" cy="${r1(n.y + pad)}" r="0.35" fill="#dc2626" />`,
    )
    .join('');
  const internalSvg = (geometry.internalLines || [])
    .map((line) => {
      if (!line.points || line.points.length < 2) return '';
      const st = getInternalLineStyle(line.kind);
      const ptsStr = line.points.map((p) => `${r1(p.x)},${r1(p.y)}`).join(' ');
      return `<polyline points="${ptsStr}" fill="none" stroke="${st.stroke}" stroke-width="${st.strokeWidth}"${st.dash ? ` stroke-dasharray="${st.dash}"` : ''}/>`;
    })
    .join('');

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${vbW}cm" height="${vbH}cm" viewBox="0 0 ${vbW} ${vbH}">`,
    `<rect x="0" y="0" width="${vbW}" height="${vbH}" fill="#ffffff"/>`,
    `<g transform="translate(${pad}, ${pad})">`,
    saPath
      ? `<path d="${saPath}" fill="none" stroke="#94a3b8" stroke-width="0.18" stroke-dasharray="0.6 0.4"/>`
      : '',
    `<path d="${geometry.svgPath}" fill="${color}18" stroke="${color}" stroke-width="0.28"/>`,
    internalSvg,
    gl
      ? `<line x1="${gl.x1}" y1="${gl.y1}" x2="${gl.x2}" y2="${gl.y2}" stroke="#334155" stroke-width="0.16" stroke-dasharray="0.5 0.3"/>`
      : '',
    `</g>`,
    notchesSvg,
    `<text x="${r1(vbW / 2)}" y="${r1(vbH - 0.8)}" text-anchor="middle" font-size="1.4" fill="#0f172a">${nameAr.replace(/[<>&"]/g, '')} (${geometry.widthCm} × ${geometry.heightCm} cm)</text>`,
    `</svg>`,
  ].join('');
}
