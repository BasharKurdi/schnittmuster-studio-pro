import { offsetPolygon, polylineLength, type Pt } from '../studio/geometry';
import {
  DEFAULT_BASE_MEASUREMENTS,
  type BaseMeasurements,
  type PatternAnchors,
  type PatternPartGeometry,
  type PatternPartParams,
  type PatternPoint,
  type PatternSlot,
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

export function getDefaultParamsForSlot(slot: PatternSlot, ctx: EntryFormContext): PatternPartParams {
  const stretch = clamp(Number(ctx.stretchPercent ?? 0), 0, 50);
  const fit = ctx.fit || 'regular';
  const baseEase = fit === 'tight' ? 1 : fit === 'loose' ? 8 : fit === 'oversized' ? 14 : 4;
  const easeCm = r1(stretch >= 20 ? Math.max(-2, baseEase - 4) : baseEase);
  const lengthMap: Record<string, number> = { mini: 50, midi: 75, maxi: 105, floor: 118 };
  const skirtLen = lengthMap[ctx.lengthPreset || 'midi'] || 75;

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

  const geometry: PatternPartGeometry = {
    points: norm.points,
    svgPath: buildSvgPathFromPoints(norm.points),
    widthCm: norm.widthCm,
    heightCm: norm.heightCm,
    grainline,
    notches: shiftedNotches,
  };

  const anchors = computeAnchorsForSlot(slot, norm.points);
  return { baseMeasurements: m, params, geometry, anchors };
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
  };
  const anchors = computeAnchorsForSlot(slot, norm.points);
  return { geometry, anchors };
}

export function buildStandalonePartSvg(
  nameAr: string,
  geometry: PatternPartGeometry,
  seamAllowanceCm: number,
  color = '#0284c7',
): string {
  const pad = Math.max(3, seamAllowanceCm + 2);
  const vbW = r1(geometry.widthCm + pad * 2);
  const vbH = r1(geometry.heightCm + pad * 2);
  const saPath = computeSeamAllowanceSvgPath(geometry.points, seamAllowanceCm);
  const gl = geometry.grainline;
  const notchesSvg = (geometry.notches || [])
    .map(
      (n) =>
        `<circle cx="${r1(n.x + pad)}" cy="${r1(n.y + pad)}" r="0.35" fill="#dc2626" />`,
    )
    .join('');

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${vbW}cm" height="${vbH}cm" viewBox="0 0 ${vbW} ${vbH}">`,
    `<rect x="0" y="0" width="${vbW}" height="${vbH}" fill="#ffffff"/>`,
    `<g transform="translate(${pad}, ${pad})">`,
    saPath
      ? `<path d="${saPath}" fill="none" stroke="#94a3b8" stroke-width="0.18" stroke-dasharray="0.6 0.4"/>`
      : '',
    `<path d="${geometry.svgPath}" fill="${color}18" stroke="${color}" stroke-width="0.28"/>`,
    gl
      ? `<line x1="${gl.x1}" y1="${gl.y1}" x2="${gl.x2}" y2="${gl.y2}" stroke="#334155" stroke-width="0.16" stroke-dasharray="0.5 0.3"/>`
      : '',
    `</g>`,
    notchesSvg,
    `<text x="${r1(vbW / 2)}" y="${r1(vbH - 0.8)}" text-anchor="middle" font-size="1.4" fill="#0f172a">${nameAr.replace(/[<>&"]/g, '')} (${geometry.widthCm} × ${geometry.heightCm} cm)</text>`,
    `</svg>`,
  ].join('');
}
