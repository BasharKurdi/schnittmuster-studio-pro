import {
  DEFAULT_BASE_MEASUREMENTS,
  type BaseMeasurements,
  type CutSpec,
  type FabricBadge,
  type PatternAnchors,
  type PatternPartGeometry,
  type PatternSlot,
  type SavedPatternPart,
} from '../types/patternPart';
import {
  buildSvgPathFromPoints,
  computeAnchorsForSlot,
  computeFabricBadge,
  computeSeamAllowanceSvgPath,
  formatCutSpecSummaryAr,
  generateCadPart,
  getDefaultCutSpecForSlot,
  getInternalLineStyle,
  normalizePointsToOrigin,
} from './cadPartGenerator';

export const PRIMARY_SLOTS: PatternSlot[] = [
  'collar',
  'neckline',
  'bodice',
  'corset',
  'sleeve_right',
  'sleeve_left',
  'skirt',
  'waistband',
  'train',
];

export const EXTRA_SLOTS: PatternSlot[] = [
  'pocket',
  'closure_strip',
  'detail',
  'pleat_zone',
  'slit',
];

export interface PlacedAssemblyPart {
  instanceId: string;
  part: SavedPatternPart;
  geometry: PatternPartGeometry;
  anchors: PatternAnchors;
  cutSpec: CutSpec;
  fabricBadge: FabricBadge;
  scaledProportionally: boolean;
  xCm: number;
  yCm: number;
  rotationDeg: 0 | 90 | 180 | 270;
  mirrored: boolean;
}

export interface ConnectionCheckRow {
  id: string;
  labelAr: string;
  status: 'green' | 'amber' | 'red';
  diffCm: number;
  detailAr: string;
}

function r1(n: number): number {
  return Math.round(n * 10) / 10;
}

function isPartManuallyEdited(part: SavedPatternPart): boolean {
  if (!part.geometry?.points?.length) return false;
  const baseline = generateCadPart(
    part.slot,
    {
      fabricSpecific: part.params?.fabricSpecific,
      stretchPercent: part.params?.stretchPercent,
      fit: part.params?.fit,
      collarType: part.params?.collarType,
      sleeveType: part.params?.sleeveType,
      skirtStyle: part.params?.skirtStyle,
    },
    part.baseMeasurements,
    part.params,
  );
  if (baseline.geometry.points.length !== part.geometry.points.length) return true;
  for (let i = 0; i < baseline.geometry.points.length; i++) {
    const a = baseline.geometry.points[i];
    const b = part.geometry.points[i];
    if (Math.hypot(a.x - b.x, a.y - b.y) > 0.35) return true;
  }
  return false;
}

function getSlotScaleRatios(slot: PatternSlot, orig: BaseMeasurements, target: BaseMeasurements): { sx: number; sy: number } {
  const safeRatio = (a: number, b: number) => {
    if (!a || !b || !Number.isFinite(a) || !Number.isFinite(b)) return 1;
    return Math.max(0.65, Math.min(1.55, a / b));
  };
  switch (slot) {
    case 'collar':
    case 'neckline':
      return { sx: safeRatio(target.neckCm, orig.neckCm), sy: 1 };
    case 'bodice':
    case 'corset':
      return { sx: safeRatio(target.bustCm, orig.bustCm), sy: safeRatio(target.backLengthCm, orig.backLengthCm) };
    case 'sleeve_right':
    case 'sleeve_left':
      return { sx: safeRatio(target.bustCm, orig.bustCm), sy: safeRatio(target.armLengthCm, orig.armLengthCm) };
    case 'skirt':
    case 'train':
      return { sx: safeRatio(target.hipCm, orig.hipCm), sy: safeRatio(target.backLengthCm, orig.backLengthCm) };
    case 'waistband':
      return { sx: safeRatio(target.waistCm, orig.waistCm), sy: 1 };
    default:
      return { sx: safeRatio(target.bustCm, orig.bustCm), sy: safeRatio(target.backLengthCm, orig.backLengthCm) };
  }
}

export function scalePartToMeasurements(
  part: SavedPatternPart,
  target: BaseMeasurements,
): {
  geometry: PatternPartGeometry;
  anchors: PatternAnchors;
  cutSpec: CutSpec;
  fabricBadge: FabricBadge;
  scaledProportionally: boolean;
} {
  const orig: BaseMeasurements = { ...DEFAULT_BASE_MEASUREMENTS, ...(part.baseMeasurements || {}) };
  const cutSpec: CutSpec = part.cutSpec || part.params?.cutSpec || getDefaultCutSpecForSlot(part.slot);
  const fabricBadge: FabricBadge =
    part.fabricBadge || computeFabricBadge(part.params?.fabricSpecific, part.params?.stretchPercent);
  const manuallyEdited = isPartManuallyEdited(part);

  if (!manuallyEdited) {
    const gen = generateCadPart(
      part.slot,
      {
        fabricSpecific: part.params?.fabricSpecific,
        stretchPercent: part.params?.stretchPercent,
        fit: part.params?.fit,
        collarType: part.params?.collarType,
        sleeveType: part.params?.sleeveType,
        skirtStyle: part.params?.skirtStyle,
      },
      target,
      { ...part.params, cutSpec },
    );
    return {
      geometry: gen.geometry,
      anchors: gen.anchors,
      cutSpec,
      fabricBadge,
      scaledProportionally: false,
    };
  }

  const { sx, sy } = getSlotScaleRatios(part.slot, orig, target);
  const scaledPts = part.geometry.points.map((p) => ({
    ...p,
    x: r1(p.x * sx),
    y: r1(p.y * sy),
  }));
  const norm = normalizePointsToOrigin(scaledPts);
  const scaledInternalLines = (part.geometry.internalLines || []).map((line) => ({
    ...line,
    points: (line.points || []).map((pt) => ({
      x: r1(pt.x * sx - norm.shiftX),
      y: r1(pt.y * sy - norm.shiftY),
    })),
  }));
  const geometry: PatternPartGeometry = {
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
    notches: (part.geometry.notches || []).map((nt) => ({
      ...nt,
      x: r1(nt.x * sx - norm.shiftX),
      y: r1(nt.y * sy - norm.shiftY),
    })),
    internalLines: scaledInternalLines,
  };
  const anchors = computeAnchorsForSlot(part.slot, norm.points);
  return { geometry, anchors, cutSpec, fabricBadge, scaledProportionally: true };
}

export function checkAssemblyConnections(placed: PlacedAssemblyPart[]): ConnectionCheckRow[] {
  const rows: ConnectionCheckRow[] = [];
  const bySlot = (slot: PatternSlot) => placed.find((p) => p.part.slot === slot);
  const upper = bySlot('bodice') || bySlot('corset');
  if (!upper) return rows;

  const collar = bySlot('collar');
  if (collar && upper.anchors.necklineArcCm && collar.anchors.necklineArcCm) {
    const diff = r1(collar.anchors.necklineArcCm - upper.anchors.necklineArcCm);
    const abs = Math.abs(diff);
    rows.push({
      id: 'collar-upper',
      labelAr: 'الياقة ↔ الصدر',
      status: abs <= 1.2 ? 'green' : abs <= 3.0 ? 'amber' : 'red',
      diffCm: diff,
      detailAr: `قوس الرقبة: الياقة ${collar.anchors.necklineArcCm} سم مقابل الصدر ${upper.anchors.necklineArcCm} سم (الفرق ${diff > 0 ? '+' : ''}${diff} سم)`,
    });
  }

  for (const slSlot of ['sleeve_right', 'sleeve_left'] as PatternSlot[]) {
    const sleeve = bySlot(slSlot);
    if (sleeve && upper.anchors.armholeArcCm && sleeve.anchors.sleeveCapArcCm) {
      // Standard sleeve cap ease is 0 to +4 cm relative to armhole
      const ease = r1(sleeve.anchors.sleeveCapArcCm - upper.anchors.armholeArcCm);
      const status = ease >= 0 && ease <= 4.0 ? 'green' : ease >= -1.5 && ease <= 6.0 ? 'amber' : 'red';
      rows.push({
        id: `${slSlot}-upper`,
        labelAr: `${slSlot === 'sleeve_right' ? 'الكم الأيمن' : 'الكم الأيسر'} ↔ حفرة الإبط`,
        status,
        diffCm: ease,
        detailAr: `رأس الكم ${sleeve.anchors.sleeveCapArcCm} سم مقابل الإبط ${upper.anchors.armholeArcCm} سم (تشريب ${ease > 0 ? '+' : ''}${ease} سم، المثالي 0 إلى +4 سم)`,
      });
    }
  }

  for (const lowSlot of ['skirt', 'waistband'] as PatternSlot[]) {
    const lower = bySlot(lowSlot);
    if (lower && upper.anchors.waistArcCm && lower.anchors.waistArcCm) {
      const diff = r1(lower.anchors.waistArcCm - upper.anchors.waistArcCm);
      const abs = Math.abs(diff);
      rows.push({
        id: `${lowSlot}-upper`,
        labelAr: `${lowSlot === 'skirt' ? 'التنورة' : 'الكمر / الحزام'} ↔ الخصر`,
        status: abs <= 1.5 ? 'green' : abs <= 4.0 ? 'amber' : 'red',
        diffCm: diff,
        detailAr: `الخصر: ${lower.anchors.waistArcCm} سم مقابل الصدر ${upper.anchors.waistArcCm} سم (الفرق ${diff > 0 ? '+' : ''}${diff} سم)`,
      });
    }
  }

  return rows;
}

function scalePartX(item: PlacedAssemblyPart, factorX: number): PlacedAssemblyPart {
  const clamped = Math.max(0.75, Math.min(1.35, factorX));
  const nextPts = item.geometry.points.map((p) => ({ ...p, x: r1(p.x * clamped) }));
  const norm = normalizePointsToOrigin(nextPts);
  const geometry: PatternPartGeometry = {
    ...item.geometry,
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
    notches: (item.geometry.notches || []).map((nt) => ({
      ...nt,
      x: r1(nt.x * clamped - norm.shiftX),
    })),
    internalLines: (item.geometry.internalLines || []).map((line) => ({
      ...line,
      points: (line.points || []).map((pt) => ({
        x: r1(pt.x * clamped - norm.shiftX),
        y: pt.y,
      })),
    })),
  };
  return {
    ...item,
    geometry,
    anchors: computeAnchorsForSlot(item.part.slot, norm.points),
  };
}

export function autoFitDependentParts(placed: PlacedAssemblyPart[]): {
  parts: PlacedAssemblyPart[];
  logs: string[];
} {
  const upper = placed.find((p) => p.part.slot === 'bodice' || p.part.slot === 'corset');
  if (!upper) return { parts: placed, logs: [] };
  const logs: string[] = [];

  const next = placed.map((item) => {
    if (item.part.slot === 'collar' && upper.anchors.necklineArcCm && item.anchors.necklineArcCm) {
      const ratio = upper.anchors.necklineArcCm / item.anchors.necklineArcCm;
      if (Math.abs(ratio - 1) > 0.02) {
        const updated = scalePartX(item, ratio);
        logs.push(`تمت مواءمة عرض الياقة من ${item.anchors.necklineArcCm} إلى ${updated.anchors.necklineArcCm} سم`);
        return updated;
      }
    }
    if ((item.part.slot === 'sleeve_right' || item.part.slot === 'sleeve_left') && upper.anchors.armholeArcCm && item.anchors.sleeveCapArcCm) {
      const targetCap = upper.anchors.armholeArcCm + 2.0; // ideal +2cm ease
      const ratio = targetCap / item.anchors.sleeveCapArcCm;
      if (Math.abs(ratio - 1) > 0.03) {
        const updated = scalePartX(item, ratio);
        logs.push(`تمت مواءمة ${item.part.slot === 'sleeve_right' ? 'الكم الأيمن' : 'الكم الأيسر'} إلى ${updated.anchors.sleeveCapArcCm} سم`);
        return updated;
      }
    }
    if ((item.part.slot === 'waistband' || item.part.slot === 'skirt') && upper.anchors.waistArcCm && item.anchors.waistArcCm) {
      const ratio = upper.anchors.waistArcCm / item.anchors.waistArcCm;
      if (Math.abs(ratio - 1) > 0.02) {
        const updated = scalePartX(item, ratio);
        logs.push(`تمت مواءمة خصر ${item.part.slot === 'skirt' ? 'التنورة' : 'الكمر'} إلى ${updated.anchors.waistArcCm} سم`);
        return updated;
      }
    }
    return item;
  });

  return { parts: next, logs };
}

export function getRotatedDims(item: PlacedAssemblyPart): { w: number; h: number } {
  const swapped = item.rotationDeg === 90 || item.rotationDeg === 270;
  return {
    w: swapped ? item.geometry.heightCm : item.geometry.widthCm,
    h: swapped ? item.geometry.widthCm : item.geometry.heightCm,
  };
}

export function autoLayoutParts(placed: PlacedAssemblyPart[], maxRowWidthCm = 120, gapCm = 9): PlacedAssemblyPart[] {
  let cursorX = gapCm;
  let cursorY = gapCm;
  let rowH = 0;

  return placed.map((item) => {
    const { w, h } = getRotatedDims(item);
    if (cursorX > gapCm && cursorX + w + gapCm > maxRowWidthCm) {
      cursorX = gapCm;
      cursorY = r1(cursorY + rowH + gapCm + 6);
      rowH = 0;
    }
    const out: PlacedAssemblyPart = {
      ...item,
      xCm: r1(cursorX),
      yCm: r1(cursorY),
    };
    cursorX = r1(cursorX + w + gapCm);
    rowH = Math.max(rowH, h);
    return out;
  });
}

export function buildAssemblySheetSvg(placed: PlacedAssemblyPart[], seamAllowanceCm: number): {
  svg: string;
  sheetWidthCm: number;
  sheetHeightCm: number;
} {
  let maxX = 40;
  let maxY = 40;
  for (const item of placed) {
    const { w, h } = getRotatedDims(item);
    maxX = Math.max(maxX, item.xCm + w + seamAllowanceCm + 8);
    maxY = Math.max(maxY, item.yCm + h + seamAllowanceCm + 14);
  }
  const sheetWidthCm = r1(Math.max(40, maxX));
  const sheetHeightCm = r1(Math.max(40, maxY + 14));

  const piecesSvg = placed
    .map((item) => {
      const { w, h } = getRotatedDims(item);
      const saPath = computeSeamAllowanceSvgPath(item.geometry.points, seamAllowanceCm);
      const cx = r1(item.geometry.widthCm / 2);
      const cy = r1(item.geometry.heightCm / 2);
      const tx = r1(item.xCm + w / 2);
      const ty = r1(item.yCm + h / 2);
      const scaleX = item.mirrored ? -1 : 1;
      const gl = item.geometry.grainline;
      const notches = (item.geometry.notches || [])
        .map((nt) => `<circle cx="${nt.x}" cy="${nt.y}" r="0.38" fill="#dc2626"/>`)
        .join('');
      const internalSvg = (item.geometry.internalLines || [])
        .map((line) => {
          if (!line.points || line.points.length < 2) return '';
          const st = getInternalLineStyle(line.kind);
          const ptsStr = line.points.map((p) => `${r1(p.x)},${r1(p.y)}`).join(' ');
          return `<polyline points="${ptsStr}" fill="none" stroke="${st.stroke}" stroke-width="${st.strokeWidth}"${st.dash ? ` stroke-dasharray="${st.dash}"` : ''}/>`;
        })
        .join('');
      const safeName = (item.part.nameAr || '').replace(/[<>&"]/g, '');
      const labelBaseY = r1(item.yCm + h + seamAllowanceCm + 2.6);
      const cutSummary = formatCutSpecSummaryAr(item.cutSpec).replace(/[<>&"]/g, '');
      const fabText = `${item.fabricBadge.fabricNameAr} — ${item.fabricBadge.stretchPercent}%`.replace(/[<>&"]/g, '');
      return [
        `<g transform="translate(${tx}, ${ty}) rotate(${item.rotationDeg}) scale(${scaleX}, 1) translate(${-cx}, ${-cy})">`,
        saPath
          ? `<path d="${saPath}" fill="none" stroke="#94a3b8" stroke-width="0.2" stroke-dasharray="0.7 0.45"/>`
          : '',
        `<path d="${item.geometry.svgPath}" fill="${item.part.color || '#0284c7'}16" stroke="${item.part.color || '#0284c7'}" stroke-width="0.3"/>`,
        internalSvg,
        gl
          ? `<line x1="${gl.x1}" y1="${gl.y1}" x2="${gl.x2}" y2="${gl.y2}" stroke="#334155" stroke-width="0.18" stroke-dasharray="0.6 0.35"/>`
          : '',
        notches,
        `</g>`,
        `<text x="${tx}" y="${labelBaseY}" text-anchor="middle" font-size="1.5" fill="#0f172a">${safeName} (${item.geometry.widthCm}×${item.geometry.heightCm} cm)</text>`,
        `<text x="${tx}" y="${r1(labelBaseY + 1.9)}" text-anchor="middle" font-size="1.2" fill="#475569">${fabText}${cutSummary ? ` · ${cutSummary}` : ''}</text>`,
      ].join('');
    })
    .join('\n');

  // 10x10 cm calibration square at bottom-left
  const calY = r1(sheetHeightCm - 12);
  const calibrationBox = [
    `<g transform="translate(3, ${calY})">`,
    `<rect x="0" y="0" width="10" height="10" fill="none" stroke="#0f172a" stroke-width="0.25"/>`,
    `<text x="5" y="5.4" text-anchor="middle" font-size="1.4" fill="#0f172a">10 × 10 cm</text>`,
    `<text x="12" y="5.4" font-size="1.5" fill="#334155">لوح التجميع: ${sheetWidthCm} × ${sheetHeightCm} cm · هامش الخياطة: ${seamAllowanceCm} cm</text>`,
    `</g>`,
  ].join('');

  const svg = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${sheetWidthCm}cm" height="${sheetHeightCm}cm" viewBox="0 0 ${sheetWidthCm} ${sheetHeightCm}">`,
    `<rect x="0" y="0" width="${sheetWidthCm}" height="${sheetHeightCm}" fill="#ffffff"/>`,
    piecesSvg,
    calibrationBox,
    `</svg>`,
  ].join('\n');

  return { svg, sheetWidthCm, sheetHeightCm };
}
