import { polylineLength, type Pt, sampleCubic, sampleQuad } from './geometry.ts';
import { SHAPE_LIBRARY } from './shapeLibrary.ts';

export interface CustomPhotoPieceSpec {
  name: string;
  cutQty: number;
  onFold: boolean;
  points: Pt[];
}

export interface ExtractedPatternPlan {
  garmentTitle: string;
  category: 'jacket' | 'coat' | 'vest' | 'hoodie' | 'tshirt' | 'shirt' | 'dress' | 'skirt' | 'pants' | 'abaya' | 'other';
  baseGarment: 'tshirt' | 'shirt' | 'dress' | 'skirt' | 'pants' | 'abaya';
  useTailoredDraft: boolean;
  fabric: 'woven' | 'woven_stretch' | 'jersey' | 'rib_stretch';
  fabricSpecific?: string;
  stretchPercent?: number;
  fit: 'slim' | 'regular' | 'oversized';
  closure: 'buttons' | 'zipper' | 'open' | 'pullover';
  buttonCount: number;
  isDoubleBreasted: boolean;
  lengthCm: number;
  easeBustCm: number;
  easeWaistCm: number;
  easeHipCm: number;
  sleeveType: 'twoPiece' | 'setIn' | 'short' | 'threequarter' | 'sleeveless';
  collarType: 'none' | 'lapel' | 'shirt' | 'stand' | 'hood' | 'shawl';
  lapelWidthCm: number;
  neckline: 'crew' | 'vneck' | 'boat' | 'square';
  necklineDepthCm?: number;
  backNeckDepthCm?: number;
  necklineWidthCm?: number;
  strapWidthCm?: number;
  waistbandWidthCm?: number;
  waistPosition?: 'empire' | 'high' | 'natural' | 'low';
  gatherRatio?: number;
  slitLengthCm?: number;
  slitPosition?: 'back' | 'side' | 'front';
  shapingType?: 'darts' | 'pleats' | 'gathers' | 'none';
  pleatCount?: number;
  pleatDepthCm?: number;
  backTrainCm?: number;
  hasUpperYoke?: boolean;
  bodiceStyle?: 'standard' | 'wrap' | 'corset' | 'draped';
  sleeveStyleDetail?: 'standard' | 'puff' | 'bell' | 'raglan' | 'flutter';
  skirtTiers?: number;
  hasPrincessSeam: boolean;
  hasBackYoke: boolean;
  hasChestPocket: boolean;
  hasHipPocket: boolean;
  hasPocketFlap: boolean;
  hasCuff: boolean;
  hasHemBand: boolean;
  hasBelt: boolean;
  skirtStyle: 'aline' | 'pencil' | 'flared' | 'straight' | 'pleated' | 'gathered';
  pantsFit: 'slim' | 'straight' | 'wide';
  detectedDetails: string[];
  constructionNotes: string[];
  customPieces?: CustomPhotoPieceSpec[];
}

function dedupePts(pts: Pt[]): Pt[] {
  const out: Pt[] = [];
  for (const pt of pts) {
    if (!out.length || Math.hypot(pt[0] - out[out.length - 1][0], pt[1] - out[out.length - 1][1]) > 0.08) {
      out.push([Math.round(pt[0] * 100) / 100, Math.round(pt[1] * 100) / 100]);
    }
  }
  if (out.length >= 2 && Math.hypot(out[0][0] - out[out.length - 1][0], out[0][1] - out[out.length - 1][1]) <= 0.08) {
    out.pop();
  }
  return out;
}

function smoothCurvedPolygon(pts: Pt[]): Pt[] {
  if (pts.length < 6) return pts;
  let cur = pts;
  const passes = pts.length <= 24 ? 2 : 1;
  for (let pass = 0; pass < passes; pass++) {
    const out: Pt[] = [];
    const n = cur.length;
    for (let i = 0; i < n; i++) {
      const p0 = cur[i];
      const p1 = cur[(i + 1) % n];
      out.push([p0[0] * 0.75 + p1[0] * 0.25, p0[1] * 0.75 + p1[1] * 0.25]);
      out.push([p0[0] * 0.25 + p1[0] * 0.75, p0[1] * 0.25 + p1[1] * 0.75]);
    }
    cur = out;
  }
  return cur;
}

function normalizeDraftPiece(p: any) {
  const rawPts = smoothCurvedPolygon(dedupePts(p.sewPts as Pt[]));
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const pt of rawPts) {
    if (pt[0] < minX) minX = pt[0];
    if (pt[1] < minY) minY = pt[1];
    if (pt[0] > maxX) maxX = pt[0];
    if (pt[1] > maxY) maxY = pt[1];
  }
  const shift = (pt: Pt): Pt => [pt[0] - minX, pt[1] - minY];
  const sewPts = rawPts.map(shift);
  const w = Math.max(2, maxX - minX);
  const h = Math.max(2, maxY - minY);
  const notches = (p.notches || []).map((n: any) => ({ ...n, p: shift(n.p) }));
  const darts = (p.darts || []).map((d: Pt[]) => d.map(shift));
  const buttons = (p.buttons || []).map((b: any) => ({ ...b, p: shift(b.p) }));
  const annotations = (p.annotations || []).map((a: any) => ({ ...a, p: shift(a.p) }));
  const pleatMarks = (p.pleatMarks || []).map((pm: any) => ({
    ...pm,
    a: shift(pm.a),
    b: shift(pm.b),
    ...(pm.target ? { target: shift(pm.target) } : {}),
  }));
  const gatherMarks = (p.gatherMarks || []).map((gm: any) => ({
    ...gm,
    a: shift(gm.a),
    b: shift(gm.b),
  }));
  const grainline = p.grainline
    ? [shift(p.grainline[0]), shift(p.grainline[1])]
    : [[w * 0.5, Math.min(4, h * 0.18)], [w * 0.5, Math.max(h - 4, h * 0.82)]];
  const foldEdge = p.foldEdge
    ? [shift(p.foldEdge[0]), shift(p.foldEdge[1])]
    : (p.onFold ? [[0, Math.min(2, h * 0.1)], [0, Math.max(h - 2, h * 0.9)]] : null);
  const dims = [
    { a: [0, h - 1.5] as Pt, b: [w, h - 1.5] as Pt, label: `${w.toFixed(1)} cm` },
    { a: [1.5, 0] as Pt, b: [1.5, h] as Pt, label: `${h.toFixed(1)} cm` },
  ];
  const cleanSeams: Record<string, number> = {};
  if (p.seams && typeof p.seams === 'object') {
    for (const [k, v] of Object.entries(p.seams)) {
      const n = Number(v);
      if (Number.isFinite(n) && n > 0) cleanSeams[k] = Math.round(n * 100) / 100;
    }
  }
  const segLengths = Array.isArray(p.segLengths) ? p.segLengths.map((v: any) => Number(v) || 0) : [];
  return {
    ...p,
    sewPts,
    cutPts: sewPts,
    notches,
    darts,
    buttons,
    annotations,
    pleatMarks,
    gatherMarks,
    needsInterfacing: Boolean(p.needsInterfacing || /interfac|فازلين|vlieseline|einlage/i.test(`${p.pdfCutLabel || ''} ${p.cutLabel || ''}`)),
    grainline,
    foldEdge,
    dims,
    w,
    h,
    isCustom: true,
    segLengths,
    seams: cleanSeams,
  };
}

function mirrorPtsX(pts: Pt[]): Pt[] {
  return pts.map(([x, y]) => [-x, y] as Pt).reverse();
}

/**
 * Calibrates the attachment edge (armhole cap for sleeves, neckline edge for collars)
 * directly to the target arc length via iterative polylineLength refinement.
 */
export function calibrateShapeAttachmentEdge(
  pts: Pt[],
  kind: 'sleeve' | 'collar',
  targetArcCm: number,
  options?: { isPuff?: boolean; isGathered?: boolean },
): { pts: Pt[]; measuredArc: number } {
  if (!Array.isArray(pts) || pts.length < 3 || !Number.isFinite(targetArcCm) || targetArcCm <= 4) {
    return { pts, measuredArc: 0 };
  }
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const pt of pts) {
    if (pt[0] < minX) minX = pt[0];
    if (pt[0] > maxX) maxX = pt[0];
    if (pt[1] < minY) minY = pt[1];
    if (pt[1] > maxY) maxY = pt[1];
  }
  const height = Math.max(1, maxY - minY);
  const midX = (minX + maxX) / 2;

  if (kind === 'sleeve') {
    const capBandY = minY + Math.min(height * 0.75, Math.max(18.5, height * 0.44));
    const capIndices: number[] = [];
    for (let i = 0; i < pts.length; i++) {
      if (pts[i][1] <= capBandY) capIndices.push(i);
    }
    if (capIndices.length < 3) {
      return { pts, measuredArc: 0 };
    }
    const desiredCap = options?.isPuff ? targetArcCm * 1.25 : targetArcCm + 2.0;
    const measureCapForScale = (sx: number): number => {
      const scaledCap = capIndices.map((idx) => [midX + (pts[idx][0] - midX) * sx, pts[idx][1]] as Pt);
      scaledCap.sort((a, b) => a[0] - b[0]);
      return polylineLength(scaledCap);
    };
    const baseCap = measureCapForScale(1);
    if (baseCap < 8) return { pts, measuredArc: baseCap };

    let sx = Math.max(0.62, Math.min(1.85, desiredCap / baseCap));
    for (let iter = 0; iter < 5; iter++) {
      const cur = measureCapForScale(sx);
      if (cur <= 0.1 || Math.abs(cur - desiredCap) < 0.06) break;
      sx = Math.max(0.62, Math.min(1.85, sx * (desiredCap / cur)));
    }
    const scaled: Pt[] = pts.map(([x, y]) => {
      const factor = y <= capBandY ? sx : 1 + (sx - 1) * 0.45;
      return [Math.round((midX + (x - midX) * factor) * 100) / 100, y] as Pt;
    });
    return { pts: scaled, measuredArc: Math.round(measureCapForScale(sx) * 100) / 100 };
  }

  // Collar / neckline attachment calibration (top edge of collar, anchored at minX so onFold x=0 stays intact)
  const neckBandY = minY + height * 0.48;
  const neckIndices: number[] = [];
  for (let i = 0; i < pts.length; i++) {
    if (pts[i][1] <= neckBandY) neckIndices.push(i);
  }
  if (neckIndices.length < 2) return { pts, measuredArc: 0 };

  const desiredNeck = options?.isGathered ? targetArcCm * 1.85 : targetArcCm;
  const measureNeckForScale = (sx: number): number => {
    const scaledEdge = neckIndices.map((idx) => [minX + (pts[idx][0] - minX) * sx, pts[idx][1]] as Pt);
    scaledEdge.sort((a, b) => a[0] - b[0]);
    return polylineLength(scaledEdge);
  };
  const baseNeck = measureNeckForScale(1);
  if (baseNeck < 4) return { pts, measuredArc: baseNeck };

  let sx = Math.max(0.62, Math.min(1.6, desiredNeck / baseNeck));
  for (let iter = 0; iter < 4; iter++) {
    const cur = measureNeckForScale(sx);
    if (cur <= 0.1 || Math.abs(cur - desiredNeck) < 0.08) break;
    sx = Math.max(0.62, Math.min(1.6, sx * (desiredNeck / cur)));
  }
  const scaled: Pt[] = pts.map(([x, y]) => [
    Math.round((minX + (x - minX) * sx) * 100) / 100,
    y,
  ] as Pt);
  return { pts: scaled, measuredArc: Math.round(measureNeckForScale(sx) * 100) / 100 };
}

function layoutPiecesOnSheet(pieces: any[]) {
  const margin = 2.5;
  const gap = 3.5;
  const maxRowW = 78;
  let cx = margin;
  let cy = margin + 15;
  let rowH = 0;

  return pieces.map((p) => {
    if (cx > margin && cx + p.w + margin > maxRowW) {
      cx = margin;
      cy += rowH + gap;
      rowH = 0;
    }
    const placed = { ...p, x: cx, y: cy };
    cx += p.w + gap;
    if (p.h > rowH) rowH = p.h;
    return placed;
  });
}

export function summarizeExtractedPieces(plan: ExtractedPatternPlan, lang: 'ar' | 'de'): string[] {
  const ar = lang === 'ar';
  if (!plan.useTailoredDraft) {
    const map: Record<string, string[]> = {
      tshirt: ar ? ['الأمام', 'الخلف', 'الكم', 'شريط الرقبة'] : ['Vorderteil', 'Rückenteil', 'Ärmel', 'Halsbündchen'],
      shirt: ar ? ['أمام القميص', 'خلف القميص', 'السفرة', 'الكم', 'الياقة والأساور'] : ['Vorderteil', 'Rückenteil', 'Rückenpasse', 'Hemdsärmel', 'Kragen & Manschetten'],
      dress: ar ? ['أمام الفستان', 'خلف الفستان', 'الأكمام / التنورة'] : ['Vorderteil', 'Rückenteil', 'Rock / Ärmel'],
      skirt: ar ? ['أمام التنورة', 'خلف التنورة', 'حزام الخصر'] : ['Rock Vorne', 'Rock Hinten', 'Bund'],
      pants: ar ? ['أمام البنطال', 'خلف البنطال', 'حزام البنطال'] : ['Vorderhose', 'Hinterhose', 'Hosenbund'],
      abaya: ar ? ['أمام العباية', 'خلف العباية', 'الحزام / البطانة'] : ['Abaya Vorne', 'Abaya Hinten', 'Gürtel / Beleg'],
    };
    return map[plan.baseGarment] || map.tshirt;
  }

  if (plan.category === 'other' && plan.customPieces && plan.customPieces.length > 0) {
    return plan.customPieces.map((cp) => `${cp.name} (${cp.cutQty}×)`);
  }

  const list: string[] = [];
  const isAsymmetricFront = plan.closure !== 'pullover' && (plan.isDoubleBreasted || plan.hasChestPocket);
  if (plan.hasPrincessSeam) {
    if (isAsymmetricFront) {
      list.push(ar ? 'أمام منتصف أيسر (1×)' : 'Vorderes Mittelteil links (1×)');
      list.push(ar ? 'أمام منتصف أيمن (1×)' : 'Vorderes Mittelteil rechts (1×)');
    } else {
      list.push(ar ? 'أمام منتصف (2×)' : 'Vorderes Mittelteil (2×)');
    }
    list.push(ar ? 'أمام جانبي (2×)' : 'Vorderes Seitenteil (2×)');
  } else if (isAsymmetricFront) {
    list.push(ar ? 'أمام أيسر (1×)' : 'Vorderteil links (1×)');
    list.push(ar ? 'أمام أيمن (1×)' : 'Vorderteil rechts (1×)');
  } else {
    list.push(ar ? (plan.closure === 'pullover' ? 'الأمام (1× طية)' : 'الأمام (2× متقابلان)') : (plan.closure === 'pullover' ? 'Vorderteil (1× Bruch)' : 'Vorderteil (2× gegengleich)'));
  }
  if (plan.closure !== 'pullover') {
    list.push(ar ? 'بطانة الأمام / المرد (2×)' : 'Vorderer Beleg / Revers (2×)');
  }
  if (plan.hasBackYoke) {
    list.push(ar ? 'السفرة الخلفية (2×)' : 'Rückenpasse (2×)');
  }
  list.push(ar ? 'الخلف (1× طية / 2×)' : 'Rückenteil (1× Bruch / 2×)');

  if (plan.sleeveType === 'twoPiece') {
    list.push(ar ? 'الكم العلوي (2×)' : 'Oberärmel (2×)');
    list.push(ar ? 'الكم السفلي (2×)' : 'Unterärmel (2×)');
  } else if (plan.sleeveType !== 'sleeveless') {
    list.push(ar ? 'الكم (2×)' : 'Ärmel (2×)');
  }

  if (plan.collarType === 'lapel' || plan.collarType === 'shawl') {
    list.push(ar ? 'ياقة الريفير (2×)' : 'Reverskragen (2×)');
  } else if (plan.collarType === 'shirt') {
    list.push(ar ? 'ياقة القميص + القاعدة' : 'Hemdkragen + Steg');
  } else if (plan.collarType === 'stand') {
    list.push(ar ? 'ياقة واقفة (2×)' : 'Stehkragen (2×)');
  } else if (plan.collarType === 'hood') {
    list.push(ar ? 'القبعة / الهودي (2×)' : 'Kapuze (2×)');
  }

  if (plan.hasChestPocket) list.push(ar ? 'جيب الصدر (2×)' : 'Brusttasche (2×)');
  if (plan.hasHipPocket) list.push(ar ? 'جيب جانبي / سفلي (2×)' : 'Hüfttasche (2×)');
  if (plan.hasPocketFlap && (plan.hasChestPocket || plan.hasHipPocket)) list.push(ar ? 'غطاء الجيب (2×)' : 'Taschenpatte (2×)');
  if (plan.hasCuff && plan.sleeveType !== 'sleeveless') list.push(ar ? 'أسورة الكم (2×)' : 'Ärmelmanschette (2×)');
  if (plan.hasHemBand) list.push(ar ? 'شريط الذيل السفلي (1×)' : 'Saumbund (1×)');
  if (plan.hasBelt) list.push(ar ? 'حزام الربط (1×)' : 'Taillengürtel (1×)');
  return list;
}

export function buildTailoredPiecesFromPlan(
  plan: ExtractedPatternPlan,
  m: Record<string, number>,
  lang: 'ar' | 'de',
): any[] {
  const ar = lang === 'ar';
  const uid = Date.now();
  let seq = 1;
  const nextId = (slug: string) => `ai_${slug}_${uid}_${seq++}`;

  // Pure custom shapes (cape, apron, bag, poncho, etc.)
  if (plan.category === 'other' && plan.customPieces && plan.customPieces.length > 0) {
    const rawPieces = plan.customPieces.map((cp) => {
      const pts = dedupePts(cp.points);
      const foldEdge = cp.onFold && pts.length >= 2 ? [pts[0], pts[pts.length - 1]] : null;
      return normalizeDraftPiece({
        id: nextId('custom'),
        name: cp.name,
        pdfName: cp.name,
        cutLabel: cp.onFold
          ? (ar ? '1× على طية القماش' : '1× im Stoffbruch')
          : (ar ? `${cp.cutQty}× من القماش` : `${cp.cutQty}× zuschneiden`),
        pdfCutLabel: cp.onFold ? '1x on fold' : `${cp.cutQty}x cut`,
        cutQty: cp.cutQty,
        onFold: cp.onFold,
        foldEdge,
        note: plan.garmentTitle,
        sewPts: pts,
      });
    });
    return layoutPiecesOnSheet(rawPieces);
  }

  const bust = m.bust || 94;
  const waist = m.waist || 76;
  const hip = m.hip || 100;
  const shoulder = m.shoulder || 41;
  const backLen = m.backLength || 42;
  const sleeveLenBase = m.sleeveLength || 60;

  const isOpen = plan.closure !== 'pullover';
  const isLapel = plan.collarType === 'lapel' || plan.collarType === 'shawl';
  const overlap = !isOpen ? 0 : plan.closure === 'zipper' ? 0.5 : plan.isDoubleBreasted ? 6.5 : 2.5;
  const lapelW = isLapel ? Math.max(5.5, Math.min(11, plan.lapelWidthCm || 7.5)) : 0;

  const totalLen = Math.max(42, Math.min(138, plan.lengthCm || (plan.category === 'coat' ? 102 : 66)));
  const hemBandH = plan.hasHemBand ? 5.5 : 0;
  const bodyLen = Math.max(36, totalLen - hemBandH);

  // Fabric & stretch-aware ease adjustment
  const stretchPct = Math.max(0, Math.min(50, Number(plan.stretchPercent || 0)));
  const isHighStretch = plan.fabric === 'jersey' || plan.fabric === 'rib_stretch' || stretchPct >= 25;
  const fabricEaseMult =
    plan.fabric === 'rib_stretch' ? 0.1 :
    plan.fabric === 'jersey' ? 0.35 :
    plan.fabric === 'woven_stretch' ? (stretchPct >= 25 ? 0.45 : 0.7) :
    1.0;
  const fabricEaseDelta =
    plan.fabric === 'rib_stretch' ? -6 :
    plan.fabric === 'jersey' ? -3 :
    plan.fabric === 'woven_stretch' ? -1 :
    0;
  const effEaseBust = plan.easeBustCm * fabricEaseMult + fabricEaseDelta;
  const effEaseWaist = plan.easeWaistCm * fabricEaseMult + fabricEaseDelta;
  const effEaseHip = plan.easeHipCm * fabricEaseMult + fabricEaseDelta;

  const qBust = (bust + effEaseBust) / 4;
  const qWaist = (waist + effEaseWaist) / 4;
  const qHip = (hip + effEaseHip) / 4;

  // Pleat / gather extra width calculation
  const isPleated = plan.shapingType === 'pleats' || plan.skirtStyle === 'pleated';
  const pleatCount = isPleated ? Math.max(1, Math.min(12, Math.round(plan.pleatCount || 2))) : 0;
  const pleatDepth = isPleated ? Math.max(1.5, Math.min(8, Number(plan.pleatDepthCm || 3))) : 0;
  const pleatExtraHalf = isPleated ? Math.min(24, (pleatCount * pleatDepth * 2) / 2) : 0;
  const isGathered = plan.shapingType === 'gathers' || plan.skirtStyle === 'gathered' || Number(plan.gatherRatio || 1) > 1.05;
  const gatherMult = isGathered ? Math.max(1.25, Math.min(2.2, Number(plan.gatherRatio || 1.6))) : 1.0;

  const halfSh = shoulder / 2 + (plan.category === 'coat' ? 1.4 : plan.category === 'jacket' ? 1.0 : 0.4);
  const neckW = Math.max(6.8, bust * 0.075 + (plan.category === 'coat' ? 0.8 : 0.4));
  const frontNeckD = plan.necklineDepthCm
    ? Math.min(bodyLen * 0.55, Math.max(5, plan.necklineDepthCm))
    : (isLapel ? Math.min(bodyLen * 0.48, 22) : (plan.neckline === 'vneck' ? 16 : 8.5));
  const backNeckD = 2.6;
  const shDrop = 2.6;
  const armDepth = Math.max(19.5, bust * 0.195 + (plan.category === 'coat' ? 3.2 : 2.2));
  const waistY = Math.min(bodyLen - 6, backLen);

  // Subtle front vs back width balance (+0.8 cm front, -0.8 cm back)
  const frontW = qBust + 0.8;
  const backW = Math.max(16, qBust - 0.8);
  const frontWaistX = (plan.fit === 'oversized' ? frontW : Math.min(frontW, qWaist + 2.2)) + pleatExtraHalf * 0.35;
  const backWaistX = (plan.fit === 'oversized' ? backW : Math.min(backW, qWaist + 1.2)) + pleatExtraHalf * 0.35;
  const frontHemX = Math.max(frontWaistX, qHip + 0.6) * (isGathered ? Math.min(1.8, gatherMult * 0.85) : 1) + pleatExtraHalf;
  const backHemX = Math.max(backWaistX, qHip - 0.6) * (isGathered ? Math.min(1.8, gatherMult * 0.85) : 1) + pleatExtraHalf;

  const pieces: any[] = [];

  // Shared front armhole curve (from shoulder tip down to underarm)
  const shoulderLen = Math.hypot(halfSh - neckW, shDrop);
  const fArmPts = sampleCubic(
    [halfSh, shDrop],
    [halfSh - 0.5, armDepth * 0.48],
    [frontW - 4.2, armDepth - 0.5],
    [frontW, armDepth],
    12,
  );
  const frontArmLen = polylineLength(fArmPts);

  // Front neckline curve
  const fNeckPts = isLapel
    ? [[neckW, 0] as Pt, [-overlap - lapelW * 0.65, frontNeckD * 0.38] as Pt, [-overlap, frontNeckD] as Pt]
    : sampleQuad([neckW, 0], [neckW * 0.45, frontNeckD * 0.92], [-overlap, frontNeckD], 10);
  const frontNeckArc = isLapel ? Math.hypot(neckW, frontNeckD * 0.35) + 4 : polylineLength(fNeckPts);

  // Buttonhole positions along CF (x = 0)
  const frontButtons: Array<{ p: Pt; angle: number }> = [];
  if (plan.closure === 'buttons' && plan.buttonCount > 0) {
    const startY = Math.max(frontNeckD + 2.5, 11);
    const endY = Math.min(bodyLen - 6, startY + Math.max(18, (bodyLen - startY) * 0.78));
    const count = Math.min(10, Math.max(1, plan.buttonCount));
    for (let i = 0; i < count; i++) {
      const u = count === 1 ? 0.5 : i / (count - 1);
      const by = startY + (endY - startY) * u;
      frontButtons.push({ p: [0, by], angle: 0 });
      if (plan.isDoubleBreasted) {
        frontButtons.push({ p: [-overlap * 0.6, by], angle: 0 });
      }
    }
  }

  const frontAnnotations: Array<{ p: Pt; text: string }> = [];
  if (plan.closure === 'zipper') {
    frontAnnotations.push({ p: [-overlap + 1.2, (frontNeckD + bodyLen) * 0.48], text: ar ? 'سحاب أمامي' : 'Reißverschluss' });
  }
  if (isLapel) {
    frontAnnotations.push({ p: [neckW * 0.35, frontNeckD * 0.58], text: ar ? 'خط طي الريفير' : 'Bruchlinie Revers' });
  }

  const splitFrontLR = isOpen && (plan.isDoubleBreasted || plan.hasChestPocket);

  // 1. FRONT PIECE (or Princess-split Center Front + Side Front; split Left & Right when asymmetric)
  if (plan.hasPrincessSeam) {
    const prinX = Math.max(8.5, frontW * 0.46);
    const midArmIdx = Math.floor(fArmPts.length * 0.52);
    const prinTop = fArmPts[midArmIdx];
    const cfSideCurve = sampleCubic(
      prinTop,
      [prinX + 1.4, armDepth + 4],
      [prinX - 0.8, waistY],
      [prinX, bodyLen],
      12,
    );
    const sfInnerCurve = sampleCubic(
      prinTop,
      [prinX + 2.6, armDepth + 4],
      [prinX + 1.2, waistY],
      [prinX + 1.0, bodyLen],
      12,
    );

    const cfPts: Pt[] = [
      ...fNeckPts.slice().reverse(),
      [halfSh, shDrop],
      ...fArmPts.slice(1, midArmIdx + 1),
      ...cfSideCurve.slice(1),
      [-overlap, bodyLen],
    ];
    const cfSeams = {
      neck: frontNeckArc,
      shoulder: shoulderLen,
      armhole: polylineLength(fArmPts.slice(0, midArmIdx + 1)),
      side: polylineLength(cfSideCurve),
    };
    const cfWaistNotch = { p: cfSideCurve[Math.floor(cfSideCurve.length * 0.55)], dir: [1, 0], label: ar ? 'خصر' : 'Taille' };

    if (splitFrontLR) {
      const leftAnn = [
        ...frontAnnotations,
        ...(plan.hasChestPocket ? [{ p: [prinX * 0.48, armDepth * 0.84] as Pt, text: ar ? 'موضع جيب الصدر (يسار)' : 'Brusttasche (links)' }] : []),
        ...(plan.closure === 'buttons' ? [{ p: [-overlap * 0.35, Math.max(frontNeckD + 4, 15)] as Pt, text: ar ? 'عراوي الأزرار' : 'Knopflöcher' }] : []),
      ];
      pieces.push(normalizeDraftPiece({
        id: nextId('center_front_left'),
        name: ar ? 'أمام منتصف أيسر' : 'Vorderteil links (Mitte)',
        pdfName: 'Front Left (Center)',
        cutLabel: ar ? '1× من القماش (يسار)' : '1× Stoff (links)',
        pdfCutLabel: '1x fabric (left)',
        cutQty: 1,
        onFold: false,
        buttons: frontButtons,
        annotations: leftAnn,
        notches: [cfWaistNotch],
        seams: cfSeams,
        note: `${plan.garmentTitle} — ${ar ? 'الأمام الأيسر (موضع الجيب والعراوي)' : 'Linkes Vorderteil (Brusttasche / Knopflöcher)'}`,
        sewPts: cfPts,
      }));

      const rightAnn = [
        ...frontAnnotations.map((a) => ({ ...a, p: [-a.p[0], a.p[1]] as Pt })),
        ...(plan.closure === 'buttons' ? [{ p: [overlap * 0.35, Math.max(frontNeckD + 4, 15)] as Pt, text: ar ? 'موضع الأزرار' : 'Knöpfe' }] : []),
      ];
      pieces.push(normalizeDraftPiece({
        id: nextId('center_front_right'),
        name: ar ? 'أمام منتصف أيمن' : 'Vorderteil rechts (Mitte)',
        pdfName: 'Front Right (Center)',
        cutLabel: ar ? '1× من القماش (يمين)' : '1× Stoff (rechts)',
        pdfCutLabel: '1x fabric (right)',
        cutQty: 1,
        onFold: false,
        buttons: frontButtons.map((b) => ({ ...b, p: [-b.p[0], b.p[1]] as Pt })),
        annotations: rightAnn,
        notches: [{ ...cfWaistNotch, p: [-cfWaistNotch.p[0], cfWaistNotch.p[1]] as Pt, dir: [-1, 0] }],
        seams: cfSeams,
        note: `${plan.garmentTitle} — ${ar ? 'الأمام الأيمن (موضع الأزرار)' : 'Rechtes Vorderteil (Knopfseite)'}`,
        sewPts: mirrorPtsX(cfPts),
      }));
    } else {
      pieces.push(normalizeDraftPiece({
        id: nextId('center_front'),
        name: ar ? 'أمام منتصف' : 'Vorderes Mittelteil',
        pdfName: 'Center Front',
        cutLabel: isOpen ? (ar ? '2× متقابلان' : '2× gegengleich') : (ar ? '1× على طية القماش' : '1× im Stoffbruch'),
        pdfCutLabel: isOpen ? '2x mirrored' : '1x on fold',
        cutQty: isOpen ? 2 : 1,
        onFold: !isOpen,
        foldEdge: !isOpen ? [[0, frontNeckD], [0, bodyLen]] : null,
        buttons: frontButtons,
        annotations: frontAnnotations,
        notches: [cfWaistNotch],
        seams: cfSeams,
        note: `${plan.garmentTitle} — ${ar ? 'جزء أمامي أوسط بقصة برنسيس' : 'Vorderes Mittelteil mit Teilungsnaht'}`,
        sewPts: cfPts,
      }));
    }

    const sfSideCurve = sampleQuad([frontW, armDepth], [frontWaistX, waistY], [frontHemX, bodyLen], 10);
    const sfPts: Pt[] = [
      ...fArmPts.slice(midArmIdx),
      ...sfSideCurve.slice(1),
      ...sfInnerCurve.slice().reverse(),
    ];
    pieces.push(normalizeDraftPiece({
      id: nextId('side_front'),
      name: ar ? 'أمام جانبي' : 'Vorderes Seitenteil',
      pdfName: 'Side Front',
      cutLabel: ar ? '2× متقابلان' : '2× gegengleich',
      pdfCutLabel: '2x mirrored',
      cutQty: 2,
      onFold: false,
      notches: [{ p: sfInnerCurve[Math.floor(sfInnerCurve.length * 0.55)], dir: [-1, 0], label: ar ? 'خصر' : 'Taille' }],
      seams: {
        armhole: polylineLength(fArmPts.slice(midArmIdx)),
        side: polylineLength(sfSideCurve),
      },
      note: `${plan.garmentTitle} — ${ar ? 'الجزء الجانبي للأمام' : 'Vorderes Seitenteil'}`,
      sewPts: sfPts,
    }));
  } else {
    const fSideCurve = sampleQuad([frontW, armDepth], [frontWaistX, waistY], [frontHemX, bodyLen], 10);
    const frontPts: Pt[] = [
      ...fNeckPts.slice().reverse(),
      [halfSh, shDrop],
      ...fArmPts.slice(1),
      ...fSideCurve.slice(1),
      [-overlap, bodyLen],
    ];
    const frontSeams = {
      neck: frontNeckArc,
      shoulder: shoulderLen,
      armhole: frontArmLen,
      side: polylineLength(fSideCurve),
    };
    const frontDarts: Pt[][] = !isHighStretch && plan.fit !== 'oversized' && plan.shapingType !== 'none' && !isPleated && !isGathered && waistY < bodyLen - 8
      ? [[[frontW * 0.46 - 1.1, waistY], [frontW * 0.46, armDepth + 5], [frontW * 0.46 + 1.1, waistY], [frontW * 0.46, Math.min(bodyLen - 4, waistY + 11)]]]
      : [];
    const frontPleatMarks: Array<{ a: Pt; b: Pt; target?: Pt; dir?: 1 | -1 }> = [];
    if (isPleated && pleatCount > 0) {
      const nHalf = Math.max(1, Math.ceil(pleatCount / 2));
      const spacing = Math.max(2.4, (frontWaistX * 0.72) / (nHalf + 1));
      const y1 = Math.max(waistY - 2, armDepth + 4);
      const y2 = Math.min(bodyLen - 2, y1 + Math.max(12, (bodyLen - y1) * 0.65));
      for (let i = 1; i <= nHalf; i++) {
        const px = spacing * i;
        frontPleatMarks.push({
          a: [px, y1],
          b: [px, y2],
          target: [Math.min(frontWaistX - 1, px + Math.min(pleatDepth, spacing * 0.7)), y1 + 3],
          dir: 1,
        });
      }
    }
    const frontGatherMarks: Array<{ a: Pt; b: Pt; label?: string }> = isGathered
      ? [{ a: [Math.max(1.5, -overlap + 2), waistY], b: [frontWaistX - 1.5, waistY], label: ar ? 'زم / كشكش' : 'Einkräuseln' }]
      : [];

    if (splitFrontLR) {
      const leftAnnotations = [
        ...frontAnnotations,
        ...(plan.hasChestPocket ? [{ p: [frontW * 0.42, armDepth * 0.82] as Pt, text: ar ? 'موضع جيب الصدر (يسار)' : 'Brusttasche (links)' }] : []),
        ...(plan.closure === 'buttons' ? [{ p: [-overlap * 0.35, Math.max(frontNeckD + 4, 15)] as Pt, text: ar ? 'عراوي الأزرار' : 'Knopflöcher' }] : []),
      ];
      pieces.push(normalizeDraftPiece({
        id: nextId('front_left'),
        name: ar ? 'أمام أيسر' : 'Vorderteil links',
        pdfName: 'Front Left',
        cutLabel: ar ? '1× من القماش (يسار)' : '1× Stoff (links)',
        pdfCutLabel: '1x fabric (left)',
        cutQty: 1,
        onFold: false,
        darts: frontDarts,
        pleatMarks: frontPleatMarks,
        gatherMarks: frontGatherMarks,
        buttons: frontButtons,
        annotations: leftAnnotations,
        notches: [{ p: [frontWaistX, waistY], dir: [1, 0], label: ar ? 'خصر' : 'Taille' }],
        seams: frontSeams,
        note: `${plan.garmentTitle} — ${ar ? 'قطعة الأمام اليسرى (الجيب وعراوي الأزرار)' : 'Linkes Vorderteil (Brusttasche / Knopflöcher)'}`,
        sewPts: frontPts,
      }));

      const rightAnnotations = [
        ...frontAnnotations.map((a) => ({ ...a, p: [-a.p[0], a.p[1]] as Pt })),
        ...(plan.closure === 'buttons' ? [{ p: [overlap * 0.35, Math.max(frontNeckD + 4, 15)] as Pt, text: ar ? 'موضع الأزرار' : 'Knöpfe' }] : []),
      ];
      pieces.push(normalizeDraftPiece({
        id: nextId('front_right'),
        name: ar ? 'أمام أيمن' : 'Vorderteil rechts',
        pdfName: 'Front Right',
        cutLabel: ar ? '1× من القماش (يمين)' : '1× Stoff (rechts)',
        pdfCutLabel: '1x fabric (right)',
        cutQty: 1,
        onFold: false,
        darts: frontDarts.map((d) => d.map(([x, y]) => [-x, y] as Pt)),
        pleatMarks: frontPleatMarks.map((pm) => ({
          ...pm,
          a: [-pm.a[0], pm.a[1]] as Pt,
          b: [-pm.b[0], pm.b[1]] as Pt,
          ...(pm.target ? { target: [-pm.target[0], pm.target[1]] as Pt } : {}),
          dir: (pm.dir === 1 ? -1 : 1) as 1 | -1,
        })),
        gatherMarks: frontGatherMarks.map((gm) => ({
          ...gm,
          a: [-gm.a[0], gm.a[1]] as Pt,
          b: [-gm.b[0], gm.b[1]] as Pt,
        })),
        buttons: frontButtons.map((b) => ({ ...b, p: [-b.p[0], b.p[1]] as Pt })),
        annotations: rightAnnotations,
        notches: [{ p: [-frontWaistX, waistY], dir: [-1, 0], label: ar ? 'خصر' : 'Taille' }],
        seams: frontSeams,
        note: `${plan.garmentTitle} — ${ar ? 'قطعة الأمام اليمنى (موضع الأزرار)' : 'Rechtes Vorderteil (Knopfseite)'}`,
        sewPts: mirrorPtsX(frontPts),
      }));
    } else {
      pieces.push(normalizeDraftPiece({
        id: nextId('front'),
        name: ar ? 'أمام القطعة' : 'Vorderteil',
        pdfName: 'Front',
        cutLabel: isOpen ? (ar ? '2× متقابلان' : '2× gegengleich') : (ar ? '1× على طية القماش' : '1× im Stoffbruch'),
        pdfCutLabel: isOpen ? '2x mirrored' : '1x on fold',
        cutQty: isOpen ? 2 : 1,
        onFold: !isOpen,
        foldEdge: !isOpen ? [[0, frontNeckD], [0, bodyLen]] : null,
        darts: frontDarts,
        pleatMarks: frontPleatMarks,
        gatherMarks: frontGatherMarks,
        buttons: frontButtons,
        annotations: frontAnnotations,
        notches: [{ p: [frontWaistX, waistY], dir: [1, 0], label: ar ? 'خصر' : 'Taille' }],
        seams: frontSeams,
        note: `${plan.garmentTitle} — ${ar ? 'قطعة الأمام المعايرة لمقاساتك' : 'Auf deine Maße skaliertes Vorderteil'}`,
        sewPts: frontPts,
      }));
    }
  }

  // 2. FRONT FACING (for open-front jackets, coats, blazers, vests)
  if (isOpen) {
    const facingShW = 4.5;
    const facingHemW = 6.5;
    const facingPts: Pt[] = [
      ...fNeckPts.slice().reverse(),
      [neckW + facingShW, shDrop * (facingShW / Math.max(1, halfSh - neckW))],
      [facingHemW, bodyLen],
      [-overlap, bodyLen],
    ];
    pieces.push(normalizeDraftPiece({
      id: nextId('facing'),
      name: ar ? 'بطانة الأمام (Beleg)' : 'Vorderer Beleg',
      pdfName: 'Front Facing',
      cutLabel: ar ? '2× قماش + 2× فازلين' : '2× Stoff + 2× Vlieseline',
      pdfCutLabel: '2x fabric + interfacing',
      cutQty: 2,
      onFold: false,
      needsInterfacing: true,
      seams: { neck: frontNeckArc },
      note: ar ? 'بطانة داخلية لتقوية فتحة الأزرار والياقة.' : 'Innerer Besatz für saubere Vorderkante und Revers.',
      sewPts: facingPts,
    }));
  }

  // 3. BACK PIECE (with optional Back Yoke split)
  const bNeckPts = sampleQuad([0, backNeckD], [neckW * 0.55, backNeckD], [neckW, 0], 8);
  const backNeckArc = polylineLength(bNeckPts);
  const bArmPts = sampleCubic(
    [halfSh, shDrop],
    [halfSh - 0.2, armDepth * 0.5],
    [backW - 3.6, armDepth - 0.4],
    [backW, armDepth],
    12,
  );
  const backArmLen = polylineLength(bArmPts);
  const bSideCurve = sampleQuad([backW, armDepth], [backWaistX, waistY], [backHemX, bodyLen], 10);
  const backSideLen = polylineLength(bSideCurve);

  if (plan.hasBackYoke) {
    const yokeY = Math.max(10, armDepth * 0.46);
    const yokeArmIdx = Math.max(2, Math.floor(bArmPts.length * 0.45));
    const yokeArmPt = bArmPts[yokeArmIdx];
    const yokePts: Pt[] = [
      ...bNeckPts,
      [halfSh, shDrop],
      ...bArmPts.slice(1, yokeArmIdx + 1),
      [0, Math.max(yokeY, yokeArmPt[1])],
    ];
    pieces.push(normalizeDraftPiece({
      id: nextId('back_yoke'),
      name: ar ? 'السفرة الخلفية' : 'Rückenpasse (Yoke)',
      pdfName: 'Back Yoke',
      cutLabel: ar ? '2× على طية القماش' : '2× im Stoffbruch',
      pdfCutLabel: '2x on fold',
      cutQty: 2,
      onFold: true,
      foldEdge: [[0, backNeckD], [0, Math.max(yokeY, yokeArmPt[1])]],
      seams: {
        neck: backNeckArc,
        shoulder: shoulderLen,
        armhole: polylineLength(bArmPts.slice(0, yokeArmIdx + 1)),
      },
      note: ar ? 'سفرة الكتف الخلفية المزدوجة.' : 'Gedoppelte Schulterpasse am Rücken.',
      sewPts: yokePts,
    }));

    const lowerBackPts: Pt[] = [
      [0, Math.max(yokeY, yokeArmPt[1])],
      ...bArmPts.slice(yokeArmIdx),
      ...bSideCurve.slice(1),
      [0, bodyLen],
    ];
    pieces.push(normalizeDraftPiece({
      id: nextId('back_lower'),
      name: ar ? 'الخلف السفلي' : 'Rückenteil (unten)',
      pdfName: 'Lower Back',
      cutLabel: ar ? '1× على طية القماش' : '1× im Stoffbruch',
      pdfCutLabel: '1x on fold',
      cutQty: 1,
      onFold: true,
      foldEdge: [[0, Math.max(yokeY, yokeArmPt[1])], [0, bodyLen]],
      notches: [{ p: [backWaistX, waistY], dir: [1, 0], label: ar ? 'خصر' : 'Taille' }],
      seams: {
        armhole: polylineLength(bArmPts.slice(yokeArmIdx)),
        side: backSideLen,
      },
      note: `${plan.garmentTitle} — ${ar ? 'الجزء السفلي للخلف' : 'Unteres Rückenteil'}`,
      sewPts: lowerBackPts,
    }));
  } else {
    const backPts: Pt[] = [
      ...bNeckPts,
      [halfSh, shDrop],
      ...bArmPts.slice(1),
      ...bSideCurve.slice(1),
      [0, bodyLen],
    ];
    const backDarts: Pt[][] = !isHighStretch && plan.fit !== 'oversized' && plan.shapingType !== 'none' && !isPleated && !isGathered && waistY < bodyLen - 8
      ? [[[backW * 0.44 - 1.2, waistY], [backW * 0.44, armDepth + 3], [backW * 0.44 + 1.2, waistY], [backW * 0.44, Math.min(bodyLen - 4, waistY + 12)]]]
      : [];
    const backPleatMarks: Array<{ a: Pt; b: Pt; target?: Pt; dir?: 1 | -1 }> = [];
    if (isPleated && pleatCount > 0) {
      const nHalf = Math.max(1, Math.ceil(pleatCount / 2));
      const spacing = Math.max(2.4, (backWaistX * 0.72) / (nHalf + 1));
      const y1 = Math.max(waistY - 2, armDepth + 4);
      const y2 = Math.min(bodyLen - 2, y1 + Math.max(12, (bodyLen - y1) * 0.65));
      for (let i = 1; i <= nHalf; i++) {
        const px = spacing * i;
        backPleatMarks.push({
          a: [px, y1],
          b: [px, y2],
          target: [Math.min(backWaistX - 1, px + Math.min(pleatDepth, spacing * 0.7)), y1 + 3],
          dir: 1,
        });
      }
    }
    const backGatherMarks: Array<{ a: Pt; b: Pt; label?: string }> = isGathered
      ? [{ a: [1.5, waistY], b: [backWaistX - 1.5, waistY], label: ar ? 'زم / كشكش' : 'Einkräuseln' }]
      : [];
    const cbSeam = plan.fit === 'slim' && (plan.category === 'jacket' || plan.category === 'coat');
    pieces.push(normalizeDraftPiece({
      id: nextId('back'),
      name: ar ? 'خلف القطعة' : 'Rückenteil',
      pdfName: 'Back',
      cutLabel: cbSeam ? (ar ? '2× متقابلان (خياطة وسط)' : '2× gegengleich (Mittelnaht)') : (ar ? '1× على طية القماش' : '1× im Stoffbruch'),
      pdfCutLabel: cbSeam ? '2x center-back seam' : '1x on fold',
      cutQty: cbSeam ? 2 : 1,
      onFold: !cbSeam,
      foldEdge: cbSeam ? null : [[0, backNeckD], [0, bodyLen]],
      darts: backDarts,
      pleatMarks: backPleatMarks,
      gatherMarks: backGatherMarks,
      notches: [{ p: [backWaistX, waistY], dir: [1, 0], label: ar ? 'خصر' : 'Taille' }],
      seams: {
        neck: backNeckArc,
        shoulder: shoulderLen,
        armhole: backArmLen,
        side: backSideLen,
      },
      note: `${plan.garmentTitle} — ${ar ? 'قطعة الخلف المعايرة لمقاساتك' : 'Auf deine Maße skaliertes Rückenteil'}`,
      sewPts: backPts,
    }));
  }

  // 3b. AUTOMATIC INTERIOR CONSTRUCTION: Neckline Facing (collarless), Armhole Facing (sleeveless), Tailored Lining
  if (plan.collarType === 'none') {
    const faceW = 4.5;
    if (!isOpen) {
      const fnPts: Pt[] = [
        ...fNeckPts.slice().reverse(),
        [neckW + faceW, shDrop * (faceW / Math.max(1, halfSh - neckW))],
        [neckW * 0.65 + faceW * 0.7, frontNeckD + faceW * 0.8],
        [0, frontNeckD + faceW],
      ];
      pieces.push(normalizeDraftPiece({
        id: nextId('neck_facing_f'),
        name: ar ? 'سجاف الرقبة الأمامي' : 'Vorderer Halsbeleg',
        pdfName: 'Front Neckline Facing',
        cutLabel: ar ? '1× على طية القماش (+ فازلين)' : '1× im Bruch (+ Vlieseline)',
        pdfCutLabel: '1x on fold (+ interfacing)',
        cutQty: 1,
        onFold: true,
        foldEdge: [[0, frontNeckD], [0, frontNeckD + faceW]],
        needsInterfacing: true,
        note: ar ? 'سجاف داخلي لتنظيف وتقوية فتحة الرقبة الأمامية.' : 'Innerer Besatz für den vorderen Halsausschnitt.',
        sewPts: fnPts,
      }));
    }
    const bnPts: Pt[] = [
      ...bNeckPts,
      [neckW + faceW, shDrop * (faceW / Math.max(1, halfSh - neckW))],
      [neckW * 0.65 + faceW * 0.7, backNeckD + faceW * 0.8],
      [0, backNeckD + faceW],
    ];
    pieces.push(normalizeDraftPiece({
      id: nextId('neck_facing_b'),
      name: ar ? 'سجاف الرقبة الخلفي' : 'Hinterer Halsbeleg',
      pdfName: 'Back Neckline Facing',
      cutLabel: ar ? '1× على طية القماش (+ فازلين)' : '1× im Bruch (+ Vlieseline)',
      pdfCutLabel: '1x on fold (+ interfacing)',
      cutQty: 1,
      onFold: true,
      foldEdge: [[0, backNeckD], [0, backNeckD + faceW]],
      needsInterfacing: true,
      note: ar ? 'سجاف داخلي لتنظيف وتقوية فتحة الرقبة الخلفية.' : 'Innerer Besatz für den hinteren Halsausschnitt.',
      sewPts: bnPts,
    }));
  }

  if (plan.sleeveType === 'sleeveless') {
    const armFaceW = 4.0;
    const fArmFacingPts: Pt[] = [
      ...fArmPts,
      [frontW, armDepth + armFaceW],
      [frontW - armFaceW * 1.1, armDepth + armFaceW * 0.6],
      [halfSh - armFaceW, shDrop + 1.2],
    ];
    pieces.push(normalizeDraftPiece({
      id: nextId('arm_facing_f'),
      name: ar ? 'سجاف حردة الإبط الأمامي' : 'Vorderer Armlochbeleg',
      pdfName: 'Front Armhole Facing',
      cutLabel: ar ? '2× قماش (+ فازلين)' : '2× Stoff (+ Vlieseline)',
      pdfCutLabel: '2x fabric (+ interfacing)',
      cutQty: 2,
      onFold: false,
      needsInterfacing: true,
      note: ar ? 'سجاف داخلي لتنظيف حردة الإبط الأمامية (بدون أكمام).' : 'Armlochbesatz für ärmelloses Vorderteil.',
      sewPts: fArmFacingPts,
    }));
    const bArmFacingPts: Pt[] = [
      ...bArmPts,
      [backW, armDepth + armFaceW],
      [backW - armFaceW * 1.1, armDepth + armFaceW * 0.6],
      [halfSh - armFaceW, shDrop + 1.2],
    ];
    pieces.push(normalizeDraftPiece({
      id: nextId('arm_facing_b'),
      name: ar ? 'سجاف حردة الإبط الخلفي' : 'Hinterer Armlochbeleg',
      pdfName: 'Back Armhole Facing',
      cutLabel: ar ? '2× قماش (+ فازلين)' : '2× Stoff (+ Vlieseline)',
      pdfCutLabel: '2x fabric (+ interfacing)',
      cutQty: 2,
      onFold: false,
      needsInterfacing: true,
      note: ar ? 'سجاف داخلي لتنظيف حردة الإبط الخلفية (بدون أكمام).' : 'Armlochbesatz für ärmelloses Rückenteil.',
      sewPts: bArmFacingPts,
    }));
  }

  if (plan.useTailoredDraft) {
    const liningLen = Math.max(30, bodyLen - 3);
    const fLinStartX = isOpen ? 5.0 : 0;
    const fLinSide = sampleQuad([frontW, armDepth], [frontWaistX, waistY], [frontHemX, liningLen], 8);
    const fLinPts: Pt[] = [
      [fLinStartX, isOpen ? shDrop + 1.5 : frontNeckD],
      [halfSh, shDrop],
      ...fArmPts.slice(1),
      ...fLinSide.slice(1),
      [fLinStartX, liningLen],
    ];
    pieces.push(normalizeDraftPiece({
      id: nextId('lining_front'),
      name: ar ? 'بطانة الأمام الداخلية' : 'Vorderteil-Futter',
      pdfName: 'Front Lining',
      cutLabel: isOpen ? (ar ? '2× قماش بطانة' : '2× Futterstoff') : (ar ? '1× على طية (بطانة)' : '1× im Bruch (Futter)'),
      pdfCutLabel: isOpen ? '2x lining' : '1x on fold (lining)',
      cutQty: isOpen ? 2 : 1,
      onFold: !isOpen,
      foldEdge: !isOpen ? [[0, frontNeckD], [0, liningLen]] : null,
      note: ar ? 'بطانة داخلية أقصر بـ 3 سم من القطعة الخارجية.' : 'Innenfutter, 3 cm kürzer als Oberstoff.',
      sewPts: fLinPts,
    }));

    const bLinSide = sampleQuad([backW, armDepth], [backWaistX, waistY], [backHemX, liningLen], 8);
    const bLinPts: Pt[] = [
      ...bNeckPts,
      [halfSh, shDrop],
      ...bArmPts.slice(1),
      ...bLinSide.slice(1),
      [-1.5, liningLen],
      [-1.5, backNeckD],
    ];
    pieces.push(normalizeDraftPiece({
      id: nextId('lining_back'),
      name: ar ? 'بطانة الخلف الداخلية' : 'Rückenteil-Futter',
      pdfName: 'Back Lining',
      cutLabel: ar ? '1× على طية (بطانة + طية راحة)' : '1× im Bruch (Futter + Bewegungsfalte)',
      pdfCutLabel: '1x on fold (lining + ease pleat)',
      cutQty: 1,
      onFold: true,
      foldEdge: [[-1.5, backNeckD], [-1.5, liningLen]],
      note: ar ? 'بطانة خلفية أقصر بـ 3 سم مع طية راحة في وسط الظهر.' : 'Rückenfutter, 3 cm kürzer inkl. Bewegungsfalte.',
      sewPts: bLinPts,
    }));
  }

  // 4. SLEEVE (2-piece tailored jacket sleeve or 1-piece set-in sleeve)
  const cuffH = plan.hasCuff ? 6.0 : 0;
  const effSlLen = plan.sleeveType === 'short'
    ? Math.max(18, sleeveLenBase * 0.42)
    : plan.sleeveType === 'threequarter'
      ? Math.max(34, sleeveLenBase * 0.72)
      : Math.max(46, sleeveLenBase - cuffH);

  const armCirc = frontArmLen + backArmLen;
  const bicepW = Math.max(30, armCirc * 0.78 + (plan.category === 'coat' ? 4 : 2));
  const wristW = Math.max(22, bicepW * (plan.sleeveType === 'short' ? 0.84 : 0.68));
  const capH = Math.max(12, Math.min(18, armDepth * 0.66));

  if (plan.sleeveType === 'twoPiece') {
    const topW = bicepW * 0.64;
    const underW = bicepW * 0.40;
    const topWrist = wristW * 0.62;
    const underWrist = wristW * 0.42;
    const elbowY = capH + (effSlLen - capH) * 0.52;

    const topCap = [
      ...sampleCubic([0, capH], [topW * 0.16, capH * 0.85], [topW * 0.28, 0], [topW * 0.5, 0], 8),
      ...sampleCubic([topW * 0.5, 0], [topW * 0.74, 0], [topW * 0.86, capH * 0.85], [topW, capH], 8).slice(1),
    ];
    const topCapLen = polylineLength(topCap);
    const topSideLen = polylineLength([[topW, capH], [topW + 1.0, elbowY], [topWrist + 2.0, effSlLen]]);
    const topSleevePts: Pt[] = [
      ...topCap,
      [topW + 1.0, elbowY],
      [topWrist + 2.0, effSlLen],
      [1.2, effSlLen],
      [0.8, elbowY],
    ];
    pieces.push(normalizeDraftPiece({
      id: nextId('top_sleeve'),
      name: ar ? 'الكم العلوي (جاكيت)' : 'Oberärmel (2-teilig)',
      pdfName: 'Top Sleeve',
      cutLabel: ar ? '2× متقابلان' : '2× gegengleich',
      pdfCutLabel: '2x mirrored',
      cutQty: 2,
      onFold: false,
      notches: [
        { p: [topW * 0.5, 0], dir: [0, -1], label: ar ? 'كتف' : 'Schulter' },
        { p: [topW + 1.0, elbowY], dir: [1, 0], label: ar ? 'كوع' : 'Ellbogen' },
      ],
      seams: { cap: topCapLen, side: topSideLen },
      note: ar ? 'الجزء العلوي لكم الجاكيت الاحترافي ذي القطعتين.' : 'Klassischer Oberärmel eines 2-teiligen Jackenärmels.',
      sewPts: topSleevePts,
    }));

    const underCap = sampleQuad([0, capH * 0.45], [underW * 0.5, capH * 0.85], [underW, capH * 0.35], 10);
    const underCapLen = polylineLength(underCap);
    const underSideLen = polylineLength([[underW, capH * 0.35], [underW + 0.6, elbowY], [underWrist + 1.0, effSlLen]]);
    const underSleevePts: Pt[] = [
      ...underCap,
      [underW + 0.6, elbowY],
      [underWrist + 1.0, effSlLen],
      [0.8, effSlLen],
      [0.4, elbowY],
    ];
    pieces.push(normalizeDraftPiece({
      id: nextId('under_sleeve'),
      name: ar ? 'الكم السفلي (جاكيت)' : 'Unterärmel (2-teilig)',
      pdfName: 'Under Sleeve',
      cutLabel: ar ? '2× متقابلان' : '2× gegengleich',
      pdfCutLabel: '2x mirrored',
      cutQty: 2,
      onFold: false,
      notches: [{ p: [underW + 0.6, elbowY], dir: [1, 0], label: ar ? 'كوع' : 'Ellbogen' }],
      seams: { cap: underCapLen, side: underSideLen },
      note: ar ? 'الجزء السفلي لكم الجاكيت ذي القطعتين.' : 'Passender Unterärmel zum Oberärmel.',
      sewPts: underSleevePts,
    }));
  } else if (plan.sleeveType !== 'sleeveless') {
    const halfBicep = bicepW / 2;
    const halfWrist = wristW / 2;
    const slCap = [
      ...sampleCubic([0, capH], [halfBicep * 0.35, capH * 0.92], [halfBicep * 0.6, 0], [halfBicep, 0], 10),
      ...sampleCubic([halfBicep, 0], [halfBicep * 1.4, 0], [halfBicep * 1.65, capH * 0.92], [bicepW, capH], 10).slice(1),
    ];
    const slCapLen = polylineLength(slCap);
    const slSideLen = Math.hypot((halfBicep + halfWrist) - bicepW, effSlLen - capH);
    const slPts: Pt[] = [
      ...slCap,
      [halfBicep + halfWrist, effSlLen],
      [halfBicep - halfWrist, effSlLen],
    ];
    pieces.push(normalizeDraftPiece({
      id: nextId('sleeve'),
      name: ar ? 'الكم' : 'Ärmel',
      pdfName: 'Sleeve',
      cutLabel: ar ? '2× متقابلان' : '2× gegengleich',
      pdfCutLabel: '2x mirrored',
      cutQty: 2,
      onFold: false,
      notches: [
        { p: [halfBicep, 0], dir: [0, -1], label: ar ? 'كتف' : 'Schulter' },
        { p: [halfBicep * 0.35, capH * 0.55], dir: [-1, 0], label: ar ? 'أمام' : 'V' },
      ],
      seams: { cap: slCapLen, side: slSideLen },
      note: ar ? 'كم قطعة واحدة متطابق مع حفرة الإبط.' : 'Eingesetzter Ärmel, passend zur Armlochkurve.',
      sewPts: slPts,
    }));
  }

  // 5. COLLAR / HOOD
  const halfNeckTotal = backNeckArc + Math.min(frontNeckArc, 14);
  if (plan.collarType === 'lapel' || plan.collarType === 'shawl') {
    const colH = Math.max(7.0, lapelW + 0.8);
    const colNeckEdge = sampleQuad([0, colH], [halfNeckTotal * 0.5, colH - 1.2], [halfNeckTotal, colH - 2.6], 8);
    const colPts: Pt[] = [
      ...colNeckEdge,
      [halfNeckTotal + 1.8, 0.8],
      ...sampleQuad([halfNeckTotal + 1.8, 0.8], [halfNeckTotal * 0.5, 0], [0, 0], 8).slice(1),
    ];
    pieces.push(normalizeDraftPiece({
      id: nextId('collar_lapel'),
      name: ar ? 'ياقة الريفير' : 'Reverskragen',
      pdfName: 'Lapel Collar',
      cutLabel: ar ? '2× على طية القماش + فازلين' : '2× im Stoffbruch + Vlieseline',
      pdfCutLabel: '2x on fold + interfacing',
      cutQty: 2,
      onFold: true,
      foldEdge: [[0, 0], [0, colH]],
      seams: { neck: polylineLength(colNeckEdge) },
      note: ar ? 'ياقة الريفير العلوية والسفلية.' : 'Ober- und Unterkragen für das Revers.',
      sewPts: colPts,
    }));
  } else if (plan.collarType === 'shirt' || plan.collarType === 'stand') {
    const standH = plan.collarType === 'stand' ? 4.8 : 3.4;
    const standPts: Pt[] = [
      [0, standH],
      [halfNeckTotal + 1.5, standH - 0.6],
      [halfNeckTotal + 1.5, 0],
      [0, 0],
    ];
    pieces.push(normalizeDraftPiece({
      id: nextId('collar_stand'),
      name: plan.collarType === 'stand' ? (ar ? 'ياقة واقفة' : 'Stehkragen') : (ar ? 'قاعدة الياقة' : 'Kragensteg'),
      pdfName: 'Collar Stand',
      cutLabel: ar ? '2× على طية القماش + فازلين' : '2× im Stoffbruch + Vlieseline',
      pdfCutLabel: '2x on fold + interfacing',
      cutQty: 2,
      onFold: true,
      foldEdge: [[0, 0], [0, standH]],
      seams: { neck: halfNeckTotal + 1.5 },
      note: ar ? 'قاعدة الياقة / الياقة الواقفة.' : 'Kragensteg / Stehkragen exakt auf die Halsweite abgestimmt.',
      sewPts: standPts,
    }));
    if (plan.collarType === 'shirt') {
      const leafH = 6.2;
      const leafPts: Pt[] = [
        [0, leafH],
        [halfNeckTotal + 1.2, leafH + 1.0],
        [halfNeckTotal, 0.5],
        [0, 0],
      ];
      pieces.push(normalizeDraftPiece({
        id: nextId('collar_leaf'),
        name: ar ? 'الياقة العلوية' : 'Oberkragen',
        pdfName: 'Collar Leaf',
        cutLabel: ar ? '2× على طية القماش + فازلين' : '2× im Stoffbruch + Vlieseline',
        pdfCutLabel: '2x on fold + interfacing',
        cutQty: 2,
        onFold: true,
        foldEdge: [[0, 0], [0, leafH]],
        seams: { neck: halfNeckTotal },
        note: ar ? 'جزء الياقة العلوي.' : 'Klassischer Oberkragen.',
        sewPts: leafPts,
      }));
    }
  } else if (plan.collarType === 'hood') {
    const hoodW = 26;
    const hoodH = 36;
    const hoodNeckEdge = sampleQuad([0, hoodH], [hoodW * 0.45, hoodH - 1.5], [hoodW, hoodH - 4], 8);
    const hoodPts: Pt[] = [
      ...hoodNeckEdge,
      ...sampleCubic([hoodW, hoodH - 4], [hoodW + 1.5, hoodH * 0.45], [hoodW * 0.75, 0], [hoodW * 0.2, 0], 10).slice(1),
      [0, 4],
    ];
    pieces.push(normalizeDraftPiece({
      id: nextId('hood'),
      name: ar ? 'القبعة (هودي)' : 'Kapuze',
      pdfName: 'Hood',
      cutLabel: ar ? '2× قماش (+ 2× بطانة)' : '2× Außenstoff (+ 2× Futter)',
      pdfCutLabel: '2x fabric (+ 2x lining)',
      cutQty: 2,
      onFold: false,
      seams: { neck: polylineLength(hoodNeckEdge) },
      note: ar ? 'قبعة متصلة بحفرة الرقبة.' : 'Zweiteilige Kapuze passend zum Halsausschnitt.',
      sewPts: hoodPts,
    }));
  }

  // 6. POCKETS, FLAPS, CUFFS, HEM BAND, BELT
  if (plan.hasChestPocket) {
    pieces.push(normalizeDraftPiece({
      id: nextId('chest_pocket'),
      name: ar ? 'جيب الصدر' : 'Brusttasche',
      pdfName: 'Chest Pocket',
      cutLabel: ar ? '2× من القماش' : '2× aus Stoff',
      pdfCutLabel: '2x cut',
      cutQty: 2,
      onFold: false,
      annotations: [{ p: [2, 2.5], text: ar ? 'ثنية علوية' : 'Umschlag' }],
      note: ar ? 'جيب صدر خارجي كلاسيكي.' : 'Aufgesetzte Brusttasche.',
      sewPts: [[0, 0], [12, 0], [12, 13.5], [6, 15], [0, 13.5]],
    }));
  }
  if (plan.hasHipPocket) {
    pieces.push(normalizeDraftPiece({
      id: nextId('hip_pocket'),
      name: ar ? 'جيب سفلي' : 'Hüfttasche',
      pdfName: 'Hip Pocket',
      cutLabel: ar ? '2× من القماش' : '2× aus Stoff',
      pdfCutLabel: '2x cut',
      cutQty: 2,
      onFold: false,
      note: ar ? 'جيب جانبي / سفلي للجاكيت.' : 'Untere Jacken- / Manteltasche.',
      sewPts: [[0, 0], [16, 0], [16, 18], [0, 18]],
    }));
  }
  if (plan.hasPocketFlap && (plan.hasChestPocket || plan.hasHipPocket)) {
    const fw = plan.hasHipPocket ? 16 : 12.5;
    pieces.push(normalizeDraftPiece({
      id: nextId('pocket_flap'),
      name: ar ? 'غطاء الجيب' : 'Taschenpatte',
      pdfName: 'Pocket Flap',
      cutLabel: ar ? '4× قماش + 2× فازلين' : '4× Stoff + 2× Vlieseline',
      pdfCutLabel: '4x fabric + 2x interfacing',
      cutQty: 4,
      onFold: false,
      note: ar ? 'غطاء علوي للجيب.' : 'Gedoppelte Taschenpatte.',
      sewPts: [[0, 0], [fw, 0], [fw, 4.5], [fw * 0.5, 6.2], [0, 4.5]],
    }));
  }
  if (plan.hasCuff && plan.sleeveType !== 'sleeveless') {
    const cw = Math.max(22, wristW + 2);
    pieces.push(normalizeDraftPiece({
      id: nextId('cuff'),
      name: ar ? 'أسورة الكم' : 'Ärmelmanschette',
      pdfName: 'Sleeve Cuff',
      cutLabel: ar ? '2× قماش + 2× فازلين' : '2× Stoff + 2× Vlieseline',
      pdfCutLabel: '2x fabric + interfacing',
      cutQty: 2,
      onFold: false,
      buttons: [{ p: [cw - 2, cuffH * 0.5], angle: 0 }],
      note: ar ? 'أسورة مبطنة لنهاية الكم.' : 'Gedoppelte Manschette für den Ärmelabschluss.',
      sewPts: [[0, 0], [cw, 0], [cw, cuffH * 2], [0, cuffH * 2]],
    }));
  }
  if (plan.hasHemBand) {
    const bw = Math.max(42, (frontHemX + backHemX) + overlap);
    pieces.push(normalizeDraftPiece({
      id: nextId('hem_band'),
      name: ar ? 'شريط الذيل السفلي' : 'Saumbund',
      pdfName: 'Hem Band',
      cutLabel: ar ? '1× على طية القماش' : '1× im Stoffbruch',
      pdfCutLabel: '1x on fold',
      cutQty: 1,
      onFold: true,
      foldEdge: [[0, 0], [0, hemBandH * 2]],
      note: ar ? 'كمر / شريط الذيل السفلي للجاكيت.' : 'Abschlussbund am Jackensaum.',
      sewPts: [[0, 0], [bw, 0], [bw, hemBandH * 2], [0, hemBandH * 2]],
    }));
  }
  if (plan.hasBelt) {
    const beltLen = Math.round(Math.min(95, (waist + 55) / 2));
    pieces.push(normalizeDraftPiece({
      id: nextId('belt'),
      name: ar ? 'حزام الخصر' : 'Taillengürtel',
      pdfName: 'Waist Belt',
      cutLabel: ar ? '1× على طية القماش' : '1× im Stoffbruch',
      pdfCutLabel: '1x on fold',
      cutQty: 1,
      onFold: true,
      foldEdge: [[0, 0], [0, 10]],
      note: ar ? 'حزام ربط للخصر.' : 'Bindegürtel für die Taille.',
      sewPts: [[0, 0], [beltLen, 0], [beltLen, 10], [0, 10]],
    }));
  }

  const isBlockedFreeformCustomPiece = (cp: CustomPhotoPieceSpec): boolean => {
    const nm = String(cp?.name || '').toLowerCase();
    // Never allow freeform AI polygons to draw main garment blocks — always use clean parametric base shapes
    if (/(sleeve|كم|أكمام|ärmel|aermel|bodice|كورساج|صدر|ظهر|أمام|خلف|front|back|vorder|rück|rueck|skirt|تنورة|rock|pants|trouser|بنطلون|hose|dress|فستان|kleid|jacket|جاكيت|coat|معطف|blazer)/.test(nm)) {
      return true;
    }
    if (!Array.isArray(cp?.points) || cp.points.length < 3) return true;
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (const pt of cp.points) {
      if (!Array.isArray(pt) || pt.length < 2) return true;
      const x = Number(pt[0]), y = Number(pt[1]);
      if (!Number.isFinite(x) || !Number.isFinite(y)) return true;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
    const w = maxX - minX;
    const h = maxY - minY;
    // Reject degenerate tiny or oversized freeform shapes (e.g. dome/blob approximations)
    if (w < 2 || h < 2 || w > 55 || h > 55) return true;
    return false;
  };

  if (Array.isArray(plan.customPieces) && plan.customPieces.length > 0) {
    for (const cp of plan.customPieces) {
      if (isBlockedFreeformCustomPiece(cp)) continue;
      const qty = Math.max(1, Math.min(8, Math.round(cp.cutQty || 2)));
      pieces.push(normalizeDraftPiece({
        id: nextId('trim'),
        name: cp.name || (ar ? 'شريط تزيين إضافي' : 'Zusatz-Zierstreifen'),
        pdfName: cp.name || 'Trim Piece',
        cutLabel: cp.onFold
          ? (ar ? `${qty}× على طية القماش` : `${qty}× im Stoffbruch`)
          : `${qty}×`,
        pdfCutLabel: cp.onFold ? `${qty}x on fold` : `${qty}x`,
        cutQty: qty,
        onFold: Boolean(cp.onFold),
        note: ar ? 'قطعة تزيين / فرو / تفصيل مستخرجة من الصورة.' : 'Aus dem Foto extrahiertes Detail-/Besatzteil.',
        sewPts: cp.points as [number, number][],
      }));
    }
  }

  const existingNames = new Set(pieces.map((p: any) => String(p.name || '').toLowerCase()));
  const existingRoles = new Set<string>();
  for (const p of pieces) {
    const rk = getPieceRoleKey(p);
    if (rk) existingRoles.add(rk);
  }
  const extraFromLib = buildExtraAccessoryPiecesFromPlan(
    { ...plan, customPieces: [] },
    m,
    lang,
    undefined,
    {
      neckHalfCm: halfNeckTotal,
      armholeCm: armCirc,
      waistHalfCm: frontWaistX + backWaistX,
      hipHalfCm: frontHemX + backHemX,
    },
    pieces,
  );
  for (const ep of extraFromLib) {
    const nm = String(ep.name || '').toLowerCase();
    const rk = getPieceRoleKey(ep);
    if (!nm || existingNames.has(nm)) continue;
    if (rk && existingRoles.has(rk)) continue;
    existingNames.add(nm);
    if (rk) existingRoles.add(rk);
    pieces.push(ep);
  }

  return layoutPiecesOnSheet(pieces);
}

export interface BaseSeamMetrics {
  neckHalfCm?: number;
  armholeCm?: number;
  waistHalfCm?: number;
  hipHalfCm?: number;
}

const UPPER_GARMENT_CATEGORIES = new Set([
  'jacket',
  'coat',
  'blazer',
  'vest',
  'hoodie',
  'shirt',
  'tshirt',
  'blouse',
  'top',
]);

function pieceOrTagString(item: any): string {
  if (typeof item === 'string') return item.toLowerCase();
  return `${item?.id || ''} ${item?.name || ''} ${item?.pdfName || ''} ${item?.category || ''}`.toLowerCase();
}

/**
 * Classifies an accessory/detail piece into a canonical single-slot role
 * so duplicate collars, button plackets, cuffs, hoods, etc. are never emitted twice.
 */
export function getPieceRoleKey(item: any): string | null {
  const t = pieceOrTagString(item);
  if (!t.trim()) return null;

  if (/(zipper_facing|invisible_zipper|zip_facing|سجاف.*سحاب|بطانة.*سحاب|reißverschluss-beleg|reissverschluss-beleg)/.test(t) && !/(pocket|جيب)/.test(t)) {
    return 'zipper_facing';
  }
  if (/(corset_modesty|لسان الظهر|تحت رباط الكورسيه|untertritt|schnürblende)/.test(t)) {
    return 'corset_modesty';
  }
  if (/(illusion_tulle_front|illusion_front|upper_yoke|أمام تول|سفرة علوية|vorderer tüll)/.test(t)) {
    return 'illusion_front';
  }
  if (/(cuff|أسورة|manschette)/.test(t) && !/(cufflink_placket|مرد فتحة كم)/.test(t)) {
    return 'cuff';
  }
  if (/(placket|مرد|knopfleiste)/.test(t) && !/(sleeve_placket|sleeve_gauntlet|cufflink_placket|مرد فتحة كم)/.test(t)) {
    return 'placket';
  }
  if (/(collar|lapel|ياقة|ريفير|kragen|revers)/.test(t) && !/(collar_stay|stay_pocket|bridle|ruffle_collar|كشكش الرقبة)/.test(t)) {
    return 'collar';
  }
  if (/(hood|قبعة|هودي|kapuze)/.test(t) && !/(ear|أذن|lining|بطانة)/.test(t)) {
    return 'hood';
  }
  if (/(chest_pocket|جيب الصدر|brusttasche)/.test(t)) {
    return 'chest_pocket';
  }
  if (/(pocket_flap|غطاء الجيب|taschenpatte)/.test(t)) {
    return 'pocket_flap';
  }
  if (/(hip_pocket|side_seam_pocket|جيب سفلي|كيس جيب جانبي|hüfttasche|seitentasche)/.test(t)) {
    return 'hip_pocket';
  }
  if (/(waist_belt|حزام الخصر|حزام الربط|taillengürtel)/.test(t) && !/(loop|عراوي)/.test(t)) {
    return 'belt';
  }
  return null;
}

/**
 * Returns true if a shape/extra belongs exclusively to pants, jeans, or skirts
 * and must therefore be ignored when the garment is an upper-body piece or jacket.
 */
export function isBottomsOnlyForUpperGarment(
  plan: ExtractedPatternPlan,
  tagOrPiece: any,
  shapeCategory?: string,
): boolean {
  const cat = String(plan?.category || plan?.baseGarment || '').toLowerCase();
  if (!UPPER_GARMENT_CATEGORIES.has(cat)) return false;

  const sc = String(shapeCategory || '').toLowerCase();
  if (sc === 'pants' || sc === 'skirt') return true;

  const t = pieceOrTagString(tagOrPiece);
  return /(waistband|hosenbund|حزام خصر مستقيم|حزام خصر|كمر بنطال|كمر تنورة|fly_shield|fly_facing|zipper_fly|french_fly|hosenschlitz|سحاب البنطال|jean|jeans|جينز|trouser|pants|بنطال|بنطلون|hose|cargo_pocket|cargo_flap|jogger|ankle_cuff|crotch|حجر|gusset|knee_patch|stirrup|palazzo|culotte|front_pocket_facing|pocket_facing|watch_pocket|heel_guard|skirt|تنورة|rock|godet|جوديه|overskirt|bustle|bridal_chapel_train|cathedral_train|bloomer|legging)/.test(t);
}

/**
 * Returns true if a library shape duplicates corset panels or full skirt layers
 * already generated by buildBridalCorsetGownPieces.
 */
export function isRedundantForCorsetOrSkirtLayers(
  plan: ExtractedPatternPlan,
  tagOrPiece: any,
  existingPieces?: any[],
): boolean {
  const pAny = plan as any;
  const existing = Array.isArray(existingPieces) ? existingPieces : [];
  const hasCorsetPanels =
    Boolean(pAny?.isCorsetGown) ||
    existing.some((p) => /corset_p\d|كورسيه قطعة \d|corset \d/i.test(pieceOrTagString(p)));
  const hasSkirtLayers =
    (Array.isArray(pAny?.skirtLayers) && pAny.skirtLayers.length > 0) ||
    existing.some((p) => /skirt_layer_|طبقة التنورة|skirt layer \d/i.test(pieceOrTagString(p)));

  const t = pieceOrTagString(tagOrPiece);
  if (hasCorsetPanels) {
    if (/(corset_center_front|corset_side_front|corset_back_panel|bridal_corset_lining|corset side front|corset center front|corset back panel|bridal corset lining|منتصف أمام كورسيه|جانب أمام كورسيه|قطعة خلف كورسيه|بطانة كورسيه زفاف)/.test(t)) {
      return true;
    }
  }
  if (hasSkirtLayers) {
    if (/(full_circle_panel|half_circle_panel|circle_quarter_panel|aline_skirt_panel|pencil_skirt_panel|straight_skirt_panel|pleated_skirt_panel|box_pleat_panel|knife_pleat_panel|wrap_skirt_front|tulip_skirt_front|handkerchief_hem|overskirt_panel|asymmetric_hem_panel|high_low_hem_panel|bubble_hem_lining|full-circle panel|half-circle panel|quarter-circle panel|skirt panel|كلوش دائري|قطعة تنورة)/.test(t)) {
      return true;
    }
  }
  return false;
}

export function buildExtraAccessoryPiecesFromPlan(
  plan: ExtractedPatternPlan,
  m: Record<string, number>,
  lang: 'ar' | 'de' = 'ar',
  startY?: number,
  seamMetrics?: BaseSeamMetrics,
  existingPieces?: any[],
): any[] {
  const ar = lang === 'ar';
  const waist = seamMetrics?.waistHalfCm ? seamMetrics.waistHalfCm * 2 : (m.waist || 76);
  const hipHalf = seamMetrics?.hipHalfCm || (m.hip || 100) / 2;
  const neckHalf = seamMetrics?.neckHalfCm || Math.max(17, (m.bust || 94) * 0.21);
  const armhole = seamMetrics?.armholeCm || Math.max(38, (m.bust || 94) * 0.46);
  const pieces: any[] = [];
  let seq = 1;
  const nextId = (prefix: string) => `photo_extra_${prefix}_${seq++}`;
  const preExistingNames = new Set(
    (Array.isArray(existingPieces) ? existingPieces : [])
      .map((p: any) => String(p?.name || '').toLowerCase())
      .filter(Boolean),
  );
  const preExistingRoles = new Set<string>();
  for (const ep of Array.isArray(existingPieces) ? existingPieces : []) {
    const rk = getPieceRoleKey(ep);
    if (rk) preExistingRoles.add(rk);
  }

  if (Array.isArray(plan.customPieces) && plan.customPieces.length > 0) {
    for (const cp of plan.customPieces) {
      if (!Array.isArray(cp.points) || cp.points.length < 3) continue;
      const nmLower = String(cp?.name || '').toLowerCase();
      if (/(sleeve|كم|أكمام|ärmel|aermel|bodice|كورساج|صدر|ظهر|أمام|خلف|front|back|vorder|rück|rueck|skirt|تنورة|rock|pants|trouser|بنطلون|hose|dress|فستان|kleid|jacket|جاكيت|coat|معطف|blazer)/.test(nmLower)) {
        continue;
      }
      let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
      for (const pt of cp.points) {
        if (!Array.isArray(pt) || pt.length < 2) continue;
        if (pt[0] < minX) minX = pt[0];
        if (pt[0] > maxX) maxX = pt[0];
        if (pt[1] < minY) minY = pt[1];
        if (pt[1] > maxY) maxY = pt[1];
      }
      if (maxX - minX < 2 || maxY - minY < 2 || maxX - minX > 55 || maxY - minY > 55) continue;
      const qty = Math.max(1, Math.min(8, Math.round(cp.cutQty || 2)));
      pieces.push(normalizeDraftPiece({
        id: nextId('custom'),
        name: cp.name || (ar ? 'قطعة إضافية' : 'Zusatzteil'),
        pdfName: cp.name || 'Extra Piece',
        cutLabel: cp.onFold
          ? (ar ? `${qty}× على طية القماش` : `${qty}× im Stoffbruch`)
          : `${qty}×`,
        pdfCutLabel: cp.onFold ? `${qty}x on fold` : `${qty}x`,
        cutQty: qty,
        onFold: Boolean(cp.onFold),
        note: ar ? 'قطعة تفصيلية مستخرجة من الصورة.' : 'Aus dem Foto extrahiertes Detailteil.',
        sewPts: cp.points as [number, number][],
      }));
    }
  }

  const existingNames = new Set(pieces.map((p) => String(p.name || '').toLowerCase()));

  if (plan.hasBelt && !Array.from(existingNames).some((n) => n.includes('حزام') || n.includes('belt'))) {
    const beltLen = Math.round(Math.min(105, (waist + 55) / 2));
    pieces.push(normalizeDraftPiece({
      id: nextId('belt'),
      name: ar ? 'حزام الخصر' : 'Taillengürtel',
      pdfName: 'Waist Belt',
      cutLabel: ar ? '1× على طية القماش' : '1× im Stoffbruch',
      pdfCutLabel: '1x on fold',
      cutQty: 1,
      onFold: true,
      foldEdge: [[0, 0], [0, 10]],
      note: ar ? `حزام ربط للخصر (مُعاير لمحيط ${Math.round(waist)} سم).` : 'Bindegürtel für die Taille.',
      sewPts: [[0, 0], [beltLen, 0], [beltLen, 10], [0, 10]],
    }));
  }

  if (plan.closure === 'zipper' && !Array.from(existingNames).some((n) => n.includes('سحاب') || n.includes('zip'))) {
    const zipLen = Math.min(55, Math.max(22, Math.round((plan.lengthCm || 64) * 0.45)));
    pieces.push(normalizeDraftPiece({
      id: nextId('zipper'),
      name: ar ? 'سجاف السحاب' : 'Reißverschluss-Beleg',
      pdfName: 'Zipper Facing',
      cutLabel: ar ? '2× (مع فازلين)' : '2× (mit Einlage)',
      pdfCutLabel: '2x (interfaced)',
      cutQty: 2,
      onFold: false,
      note: ar ? `بطانة تثبيت السحاب بطول ${zipLen} سم.` : `Beleg für Reißverschluss (${zipLen} cm).`,
      sewPts: [[0, 0], [5, 0], [5, zipLen], [0, zipLen]],
    }));
  }

  if (plan.closure === 'buttons' && !Array.from(existingNames).some((n) => n.includes('مرد') || n.includes('أزرار'))) {
    const placketLen = Math.min(90, Math.max(30, Math.round((plan.lengthCm || 64) * 0.85)));
    pieces.push(normalizeDraftPiece({
      id: nextId('placket'),
      name: ar ? `مرد الأزرار (${plan.buttonCount || 5} أزرار)` : 'Knopfleiste',
      pdfName: 'Button Placket',
      cutLabel: ar ? '2× (مع فازلين)' : '2× (mit Einlage)',
      pdfCutLabel: '2x (interfaced)',
      cutQty: 2,
      onFold: false,
      note: ar ? 'يُقوى بالفازلين ويُطوى لتركيب الأزرار والعراوي.' : 'Mit Einlage verstärken.',
      sewPts: [[0, 0], [6, 0], [6, placketLen], [0, placketLen]],
    }));
  }

  if (plan.hasChestPocket && !Array.from(existingNames).some((n) => n.includes('جيب الصدر'))) {
    pieces.push(normalizeDraftPiece({
      id: nextId('chest_pocket'),
      name: ar ? 'جيب الصدر' : 'Brusttasche',
      pdfName: 'Chest Pocket',
      cutLabel: '1×',
      pdfCutLabel: '1x',
      cutQty: 1,
      onFold: false,
      note: ar ? 'جيب صدر خارجي.' : 'Aufgesetzte Brusttasche.',
      sewPts: [[0, 0], [12, 0], [12, 13.5], [6, 15], [0, 13.5]],
    }));
  }

  if (plan.collarType === 'hood' && !Array.from(existingNames).some((n) => n.includes('قبعة') || n.includes('hood'))) {
    const nkScale = Math.max(0.78, Math.min(1.42, neckHalf / 22));
    const hoodPts: Pt[] = [
      [0, 35],
      [0, 4],
      [6, 0],
      [20, 0],
      [27, 6],
      [28, 22],
      [23, 33],
      [12, 36],
    ].map(([x, y]) => [+(x * nkScale).toFixed(2), +(y * Math.min(1.2, 0.85 + nkScale * 0.15)).toFixed(2)]);
    pieces.push(normalizeDraftPiece({
      id: nextId('hood'),
      name: ar ? 'القبعة (قطعتان)' : 'Kapuze (2-teilig)',
      pdfName: '2-Piece Hood',
      cutLabel: ar ? '2× متقابلان (+ 2× بطانة)' : '2× gegengleich (+ 2× Futter)',
      pdfCutLabel: '2x mirrored (+ 2x lining)',
      cutQty: 2,
      onFold: false,
      note: ar ? `مُعايرة لفتحة الرقبة (${neckHalf.toFixed(1)} سم نصف محيط).` : 'Auf Halsausschnitt kalibriert.',
      sewPts: hoodPts,
    }));
  }

  if (plan.hasHipPocket && !Array.from(existingNames).some((n) => n.includes('جيب'))) {
    pieces.push(normalizeDraftPiece({
      id: nextId('hip_pocket'),
      name: ar ? 'كيس جيب جانبي' : 'Seitentaschenbeutel',
      pdfName: 'Side Seam Pocket Bag',
      cutLabel: ar ? '4× (قطعتان لكل جانب)' : '4× (2 pro Seite)',
      pdfCutLabel: '4x (2 per side)',
      cutQty: 4,
      onFold: false,
      note: ar ? 'كيس جيب جانبي مخفي يُخاط في خط الجنب.' : 'Nahttaschenbeutel für die Seitennaht.',
      sewPts: [
        [0, 0],
        [10, 0],
        [16, 6],
        [16, 20],
        [12, 26],
        [4, 26],
        [0, 19],
      ],
    }));
  }

  if (plan.sleeveStyleDetail && plan.sleeveStyleDetail !== 'standard' && plan.sleeveType !== 'sleeveless') {
    const slLen = plan.sleeveType === 'short' ? 28 : (plan.sleeveType === 'threequarter' ? 44 : (m.sleeveLength || 60));
    if (plan.sleeveStyleDetail === 'puff') {
      const rawPts: Pt[] = [
        [0, 18], [5, 8], [15, 1], [24, 0], [33, 1], [43, 8], [48, 18],
        [44, slLen], [24, slLen + 2], [4, slLen],
      ];
      const cal = calibrateShapeAttachmentEdge(rawPts, 'sleeve', armhole, { isPuff: true });
      pieces.push(normalizeDraftPiece({
        id: nextId('puff_sleeve'),
        name: ar ? 'كم منفوخ (باف)' : 'Puffärmel',
        pdfName: 'Puff Sleeve',
        cutLabel: ar ? '2× متقابلان (تزميم الرأس والأسفل)' : '2× gegengleich (einkräuseln)',
        pdfCutLabel: '2x mirrored (gather cap & hem)',
        cutQty: 2,
        onFold: false,
        seams: cal.measuredArc > 0 ? { cap: cal.measuredArc } : undefined,
        note: ar ? `مُعاير لحردة الإبط (${armhole.toFixed(1)} سم) مع زيادة التزميم.` : 'Auf Armloch kalibriert.',
        sewPts: cal.pts,
      }));
    } else if (plan.sleeveStyleDetail === 'bell') {
      const rawPts: Pt[] = [
        [6, 15], [11, 5], [19, 0], [27, 5], [32, 15],
        [38, slLen], [19, slLen + 2], [0, slLen],
      ];
      const cal = calibrateShapeAttachmentEdge(rawPts, 'sleeve', armhole);
      pieces.push(normalizeDraftPiece({
        id: nextId('bell_sleeve'),
        name: ar ? 'كم جرس (واسع)' : 'Glockenärmel',
        pdfName: 'Bell Sleeve',
        cutLabel: ar ? '2× متقابلان' : '2× gegengleich',
        pdfCutLabel: '2x mirrored',
        cutQty: 2,
        onFold: false,
        seams: cal.measuredArc > 0 ? { cap: cal.measuredArc } : undefined,
        note: ar ? `مُعاير لحردة الإبط (${armhole.toFixed(1)} سم).` : 'Auf Armloch kalibriert.',
        sewPts: cal.pts,
      }));
    } else if (plan.sleeveStyleDetail === 'flutter') {
      const rawPts: Pt[] = [
        [0, 12], [8, 4], [20, 0], [32, 4], [40, 12],
        [34, 22], [20, 25], [6, 22],
      ];
      const cal = calibrateShapeAttachmentEdge(rawPts, 'sleeve', armhole);
      pieces.push(normalizeDraftPiece({
        id: nextId('flutter_sleeve'),
        name: ar ? 'كم فراشة / كشكشة' : 'Flügelärmel',
        pdfName: 'Flutter Sleeve',
        cutLabel: ar ? '2× متقابلان' : '2× gegengleich',
        pdfCutLabel: '2x mirrored',
        cutQty: 2,
        onFold: false,
        seams: cal.measuredArc > 0 ? { cap: cal.measuredArc } : undefined,
        note: ar ? `مُعاير لحردة الإبط (${armhole.toFixed(1)} سم).` : 'Auf Armloch kalibriert.',
        sewPts: cal.pts,
      }));
    }
  }

  if (plan.skirtTiers && plan.skirtTiers >= 2) {
    const tiers = Math.min(4, Math.round(plan.skirtTiers));
    const tierH = Math.max(14, Math.round(((m.skirtLength || 60) / tiers)));
    for (let ti = 2; ti <= tiers; ti++) {
      const tierW = Math.round(Math.min(118, hipHalf * (1 + (ti - 1) * 0.36)));
      pieces.push(normalizeDraftPiece({
        id: nextId(`tier_${ti}`),
        name: ar ? `طبقة كشكشة التنورة ${ti}` : `Stufenrock-Volant ${ti}`,
        pdfName: `Skirt Tier ${ti}`,
        cutLabel: ar ? '2× على طية القماش (تزميم)' : '2× im Bruch (einkräuseln)',
        pdfCutLabel: '2x on fold (gather)',
        cutQty: 2,
        onFold: true,
        foldEdge: [[0, 0], [0, tierH]],
        gatherMarks: [{ a: [1.5, 1.2], b: [tierW - 1.5, 1.2], label: ar ? 'زم / كشكش' : 'Einkräuseln' }],
        note: ar ? `زمّ الحافة العلوية للطبقة ${ti} وطابقها مع الطبقة الأعلى.` : `Obere Kante einkräuseln und an Stufe ${ti - 1} nähen.`,
        sewPts: [[0, 0], [tierW, 0], [tierW, tierH], [0, tierH]],
      }));
    }
  }

  // Automatic lining for pencil skirts/dresses (3 cm shorter than outer)
  if (plan.skirtStyle === 'pencil' && !(plan as any).isCorsetGown && (plan.baseGarment === 'skirt' || plan.baseGarment === 'dress' || plan.category === 'skirt' || plan.category === 'dress')) {
    const linLen = Math.max(35, (m.skirtLength || 60) - 3);
    const wHalf = Math.max(17, ((m.waist || 76) / 2) * 0.52);
    const hHalf = Math.max(wHalf + 2, hipHalf * 0.51);
    const hemHalf = Math.max(wHalf, hHalf - 1.5);
    pieces.push(normalizeDraftPiece({
      id: nextId('pencil_lining'),
      name: ar ? 'بطانة التنورة الضيقة (أقصر 3 سم)' : 'Bleistiftrock-Futter (3 cm kürzer)',
      pdfName: 'Pencil Skirt Lining',
      cutLabel: ar ? '2× على طية القماش (بطانة)' : '2× im Stoffbruch (Futter)',
      pdfCutLabel: '2x on fold (lining)',
      cutQty: 2,
      onFold: true,
      foldEdge: [[0, 0], [0, linLen]],
      note: ar ? 'بطانة داخلية للتنورة/الفستان الضيق، أقصر بـ 3 سم من القطعة الخارجية.' : 'Innenfutter für schmalen Rock/Kleid, 3 cm kürzer als Oberstoff.',
      sewPts: [[0, 0], [wHalf, 0], [hHalf, Math.min(20, linLen * 0.35)], [hemHalf, linLen], [0, linLen]],
    }));
  }

  if (plan.collarType === 'stand' && !Array.from(existingNames).some((n) => n.includes('ياقة') || n.includes('collar'))) {
    const colLen = Math.round(Math.max(17, neckHalf));
    pieces.push(normalizeDraftPiece({
      id: nextId('stand_collar'),
      name: ar ? 'ياقة واقفة (صينية)' : 'Stehkragen',
      pdfName: 'Stand Collar',
      cutLabel: ar ? '2× على طية القماش (+ فازلين)' : '2× im Bruch (+ Einlage)',
      pdfCutLabel: '2x on fold (+ interfacing)',
      cutQty: 2,
      onFold: true,
      foldEdge: [[0, 0], [0, 4.5]],
      note: ar ? `مُعايرة لفتحة الرقبة (${colLen} سم نصف محيط).` : `Auf Halsausschnitt kalibriert (${colLen} cm).`,
      sewPts: [[0, 0.8], [colLen * 0.6, 0.3], [colLen, 0], [colLen, 4.2], [colLen * 0.6, 4.5], [0, 5.0]],
    }));
  }

  if (plan.hasUpperYoke && !Array.from(existingNames).some((n) => n.includes('سفرة') || n.includes('دانتيل') || n.includes('yoke'))) {
    const halfSh = (m.shoulder || 41) / 2;
    const yokeH = 17;
    pieces.push(normalizeDraftPiece({
      id: nextId('upper_yoke'),
      name: ar ? 'سفرة علوية (دانتيل / تول)' : 'Obere Spitzen-Passe',
      pdfName: 'Upper Lace Yoke',
      cutLabel: ar ? '1× أمام على طية + 2× خلف' : '1× vorne im Bruch + 2× hinten',
      pdfCutLabel: '1x front on fold + 2x back',
      cutQty: 2,
      onFold: true,
      foldEdge: [[0, 3], [0, yokeH]],
      note: ar ? 'الجزء العلوي الشفاف/الدانتيل فوق الكورساج.' : 'Transparente Spitzen-Passe über dem Mieder.',
      sewPts: [[0, 3], [7.5, 0], [halfSh, 2.8], [halfSh + 2, yokeH], [halfSh * 0.5, yokeH - 2], [0, yokeH]],
    }));
  }

  if ((plan as any).hasPeplum && !Array.from(existingNames).some((n) => n.includes('بيبلوم') || n.includes('peplum'))) {
    const pepW = Math.round(Math.min(76, (waist / 2) * 1.6));
    pieces.push(normalizeDraftPiece({
      id: nextId('peplum'),
      name: ar ? 'بيبلوم الخصر (كشكش)' : 'Taillen-Peplum',
      pdfName: 'Waist Peplum Flounce',
      cutLabel: ar ? '2× على طية القماش' : '2× im Stoffbruch',
      pdfCutLabel: '2x on fold',
      cutQty: 2,
      onFold: true,
      foldEdge: [[0, 0], [0, 20]],
      note: ar ? 'كشكش خصر بيبلوم يُخاط على خط الخصر.' : 'Ausgestelltes Taillen-Schößchen.',
      sewPts: [[0, 2], [pepW * 0.5, 0], [pepW, 2], [pepW + 6, 20], [pepW * 0.5, 22], [0, 20]],
    }));
  }

  if ((plan.neckline as string) === 'off_shoulder') {
    const carmenW = Math.round(Math.min(76, ((m.bust || 94) + 28) / 2));
    pieces.push(normalizeDraftPiece({
      id: nextId('carmen_ruffle'),
      name: ar ? 'كشكش الأكتاف (كارمن)' : 'Carmen-Volant (Schulterfrei)',
      pdfName: 'Off-Shoulder Carmen Ruffle',
      cutLabel: ar ? '2× على طية القماش (+ مطاط)' : '2× im Bruch (+ Gummi)',
      pdfCutLabel: '2x on fold (+ elastic)',
      cutQty: 2,
      onFold: true,
      foldEdge: [[0, 0], [0, 16]],
      note: ar ? 'كشكش كتف مكشوف مع مجرى مطاط علوي.' : 'Schulterfreier Volant mit Gummizug.',
      sewPts: [[0, 0], [carmenW, 0], [carmenW, 16], [0, 16]],
    }));
  }

  if ((plan.neckline as string) === 'halter') {
    pieces.push(normalizeDraftPiece({
      id: nextId('halter_tie'),
      name: ar ? 'رباط الرقبة (هالتر)' : 'Neckholder-Band',
      pdfName: 'Halter Neck Tie',
      cutLabel: ar ? '2×' : '2×',
      pdfCutLabel: '2x',
      cutQty: 2,
      onFold: false,
      note: ar ? 'رباط خلف الرقبة لقصة الهالتر.' : 'Bindeband für Neckholder-Ausschnitt.',
      sewPts: [[0, 0], [52, 0], [52, 6], [0, 6]],
    }));
  }

  if ((plan.collarType as string) === 'peter_pan') {
    const colW = Math.round(Math.max(16, neckHalf * 0.95));
    pieces.push(normalizeDraftPiece({
      id: nextId('peter_pan'),
      name: ar ? 'ياقة بيتر بان (دائرية)' : 'Peter-Pan-Kragen',
      pdfName: 'Peter Pan Collar',
      cutLabel: ar ? '4× (2× قماش + 2× بطانة)' : '4× (2× Stoff + 2× Futter)',
      pdfCutLabel: '4x (2x main + 2x lining)',
      cutQty: 4,
      onFold: false,
      note: ar ? 'ياقة دائرية مسطحة تُركب حول فتحة الرقبة.' : 'Abgerundeter Flachkragen.',
      sewPts: [[0, 4], [colW * 0.4, 1], [colW, 0], [colW + 2, 7], [colW * 0.6, 10], [2, 10], [0, 7]],
    }));
  }

  if ((plan as any).pantsStyle === 'cargo') {
    pieces.push(normalizeDraftPiece({
      id: nextId('cargo_pocket'),
      name: ar ? 'جيب كارجو جانبي' : 'Cargo-Tasche',
      pdfName: 'Cargo Bellows Pocket',
      cutLabel: '2×',
      pdfCutLabel: '2x',
      cutQty: 2,
      onFold: false,
      note: ar ? 'جيب كارجو جانبي واسع على الفخذ.' : 'Aufgesetzte Cargo-Beintasche.',
      sewPts: [[0, 0], [18, 0], [18, 21], [0, 21]],
    }));
    pieces.push(normalizeDraftPiece({
      id: nextId('cargo_flap'),
      name: ar ? 'غطاء جيب كارجو' : 'Cargo-Taschenklappe',
      pdfName: 'Cargo Pocket Flap',
      cutLabel: '4×',
      pdfCutLabel: '4x',
      cutQty: 4,
      onFold: false,
      note: ar ? 'غطاء علوي لجيب الكارجو.' : 'Klappe für Cargo-Tasche.',
      sewPts: [[0, 0], [18.5, 0], [18.5, 6.5], [9.25, 8], [0, 6.5]],
    }));
  }

  if ((plan as any).pantsStyle === 'jogger') {
    pieces.push(normalizeDraftPiece({
      id: nextId('jogger_cuff'),
      name: ar ? 'أسورة كاحل مطاطية' : 'Jogger-Beinbündchen',
      pdfName: 'Jogger Ankle Cuff',
      cutLabel: ar ? '2× (قماش ريب مطاطي)' : '2× (Bündchenware)',
      pdfCutLabel: '2x (rib knit)',
      cutQty: 2,
      onFold: false,
      note: ar ? 'أسورة سفلية للبنطال الرياضي/الجوجر.' : 'Elastisches Beinbündchen.',
      sewPts: [[0, 0], [24, 0], [24, 12], [0, 12]],
    }));
  }

  if (plan.sleeveStyleDetail === 'raglan' && plan.sleeveType !== 'sleeveless') {
    const slLen = plan.sleeveType === 'short' ? 32 : (m.sleeveLength || 60) + 12;
    pieces.push(normalizeDraftPiece({
      id: nextId('raglan_sleeve'),
      name: ar ? 'كم راجلان' : 'Raglanärmel',
      pdfName: 'Raglan Sleeve',
      cutLabel: ar ? '2× متقابلان' : '2× gegengleich',
      pdfCutLabel: '2x mirrored',
      cutQty: 2,
      onFold: false,
      note: ar ? 'كم راجلان متصل بخط الرقبة المائل.' : 'Raglanärmel bis zum Halsausschnitt.',
      sewPts: [[14, 0], [24, 0], [36, 16], [38, 26], [32, slLen], [6, slLen], [0, 26], [2, 16]],
    }));
  } else if ((plan.sleeveStyleDetail as string) === 'batwing' && plan.sleeveType !== 'sleeveless') {
    const slLen = Math.min(62, (m.sleeveLength || 58));
    pieces.push(normalizeDraftPiece({
      id: nextId('batwing_sleeve'),
      name: ar ? 'كم فراشة واسع (باتوينغ)' : 'Fledermausärmel',
      pdfName: 'Batwing Sleeve',
      cutLabel: ar ? '2× متقابلان' : '2× gegengleich',
      pdfCutLabel: '2x mirrored',
      cutQty: 2,
      onFold: false,
      note: ar ? 'كم واسع جداً ومنسدل تحت الإبط.' : 'Weit geschnittener Fledermausärmel.',
      sewPts: [[0, 4], [22, 0], [44, 4], [48, 28], [34, slLen], [10, slLen], [-4, 28]],
    }));
  }

  if ((plan as any).hasBowTie) {
    pieces.push(normalizeDraftPiece({
      id: nextId('bow_tie'),
      name: ar ? 'رباط فيونكة للرقبة' : 'Schluppenband',
      pdfName: 'Neck Bow-Tie Sash',
      cutLabel: ar ? '1× على طية القماش' : '1× im Stoffbruch',
      pdfCutLabel: '1x on fold',
      cutQty: 1,
      onFold: true,
      foldEdge: [[0, 0], [0, 12]],
      note: ar ? 'شريط فيونكة للبلوزة أو الفستان.' : 'Langes Bindeband für Schluppenbluse.',
      sewPts: [[0, 0], [72, 0], [76, 6], [72, 12], [0, 12]],
    }));
  }

  if ((plan as any).hasRuffleCollar) {
    const rufW = Math.round(Math.min(76, neckHalf * 2.1));
    pieces.push(normalizeDraftPiece({
      id: nextId('ruffle_collar'),
      name: ar ? 'كشكش الرقبة' : 'Rüschenkragen',
      pdfName: 'Gathered Ruffle Collar',
      cutLabel: ar ? '1× على طية القماش (تزميم)' : '1× im Bruch (einkräuseln)',
      pdfCutLabel: '1x on fold (gather)',
      cutQty: 1,
      onFold: true,
      foldEdge: [[0, 0], [0, 8]],
      note: ar ? 'شريط كشكش يُزمّ ويُركب حول الرقبة.' : 'Gekräuselte Halsrüsche.',
      sewPts: [[0, 0], [rufW, 0], [rufW, 8], [0, 8]],
    }));
  }

  if ((plan as any).jacketStyle === 'trench') {
    pieces.push(normalizeDraftPiece({
      id: nextId('trench_epaulette'),
      name: ar ? 'شريط كتف ترنش كوت' : 'Schulterriegel (Trenchcoat)',
      pdfName: 'Trench Epaulette',
      cutLabel: '4×',
      pdfCutLabel: '4x',
      cutQty: 4,
      onFold: false,
      note: ar ? 'أشرطة أكتاف الترنش كوت مع زر.' : 'Schulterriegel für Trenchcoat.',
      sewPts: [[0, 0], [14, 0], [16, 2.5], [14, 5], [0, 5]],
    }));
    pieces.push(normalizeDraftPiece({
      id: nextId('trench_storm_flap'),
      name: ar ? 'غطاء صدر ترنش كوت' : 'Sturmklappe (Trenchcoat)',
      pdfName: 'Trench Storm Flap',
      cutLabel: '2×',
      pdfCutLabel: '2x',
      cutQty: 2,
      onFold: false,
      note: ar ? 'غطاء علوي أمامي للترنش كوت.' : 'Vordere Sturmklappe.',
      sewPts: [[0, 0], [18, 0], [22, 16], [10, 22], [0, 18]],
    }));
  }

  const extra = plan as any;

  if (extra.hasCape) {
    pieces.push(normalizeDraftPiece({
      id: nextId('cape'),
      name: ar ? 'كاب / مشلح أكتاف' : 'Schulter-Cape',
      pdfName: 'Shoulder Cape',
      cutLabel: ar ? '1× على طية القماش' : '1× im Stoffbruch',
      pdfCutLabel: '1x on fold',
      cutQty: 1,
      onFold: true,
      foldEdge: [[0, 0], [0, 58]],
      note: ar ? 'كاب أكتاف منسدل يُركب على خط الرقبة.' : 'Fließendes Schulter-Cape.',
      sewPts: [[0, 0], [10, 1], [19, 5], [56, 36], [42, 56], [20, 60], [0, 58]],
    }));
  }

  if (extra.hasOversizedBow) {
    pieces.push(normalizeDraftPiece({
      id: nextId('big_bow'),
      name: ar ? 'فيونكة كبيرة للظهر / الخصر' : 'Große Zierschleife',
      pdfName: 'Oversized Decorative Bow',
      cutLabel: '2×',
      pdfCutLabel: '2x',
      cutQty: 2,
      onFold: false,
      note: ar ? 'فيونكة كبيرة بارزة مع شريط التثبيت الأوسط.' : 'Große Schleife inkl. Mittelsteg.',
      sewPts: [[0, 0], [42, 0], [42, 18], [0, 18]],
    }));
    pieces.push(normalizeDraftPiece({
      id: nextId('bow_knot'),
      name: ar ? 'عقدة الفيونكة الوسطى' : 'Schleifen-Mittelsteg',
      pdfName: 'Bow Center Knot',
      cutLabel: '1×',
      pdfCutLabel: '1x',
      cutQty: 1,
      onFold: false,
      note: ar ? 'قطعة تجميع منتصف الفيونكة.' : 'Mittelsteg der Schleife.',
      sewPts: [[0, 0], [16, 0], [16, 8], [0, 8]],
    }));
  }

  if (extra.hasFlaredCuff) {
    pieces.push(normalizeDraftPiece({
      id: nextId('flared_cuff'),
      name: ar ? 'أسورة جرس / كشكش للكم' : 'Volant-Manschette',
      pdfName: 'Flared Ruffle Cuff',
      cutLabel: '2×',
      pdfCutLabel: '2x',
      cutQty: 2,
      onFold: false,
      note: ar ? 'أسورة كم متسعة على شكل جرس.' : 'Ausgestellte Ärmelmanschette.',
      sewPts: [[4, 0], [26, 0], [32, 13], [15, 15], [-2, 13]],
    }));
  }

  if (extra.hasCorsetLacing) {
    pieces.push(normalizeDraftPiece({
      id: nextId('corset_modesty'),
      name: ar ? 'بطانة رباط الكورسيه الخلفي' : 'Schnür-Untertritt (Korsage)',
      pdfName: 'Corset Lacing Modesty Panel',
      cutLabel: ar ? '1× (+ فازلين)' : '1× (+ Einlage)',
      pdfCutLabel: '1x (+ interfacing)',
      cutQty: 1,
      onFold: false,
      note: ar ? 'بطانة خلفية تحت أربطة الكورسيه.' : 'Untertritt für Rückenschnürung.',
      sewPts: [[0, 0], [14, 0], [11, 34], [3, 34]],
    }));
  }

  if ((plan.collarType as string) === 'sailor') {
    pieces.push(normalizeDraftPiece({
      id: nextId('sailor_collar'),
      name: ar ? 'ياقة بحارة (مربعة)' : 'Matrosenkragen',
      pdfName: 'Sailor Collar',
      cutLabel: ar ? '2× على طية القماش' : '2× im Stoffbruch',
      pdfCutLabel: '2x on fold',
      cutQty: 2,
      onFold: true,
      foldEdge: [[0, 0], [0, 22]],
      note: ar ? 'ياقة بحارة مربعة من الخلف وV من الأمام.' : 'Klassischer Matrosenkragen.',
      sewPts: [[0, 0], [22, 0], [24, 18], [14, 34], [8, 22], [0, 22]],
    }));
  }

  if ((plan.sleeveStyleDetail as string) === 'bishop' && plan.sleeveType !== 'sleeveless') {
    const slLen = m.sleeveLength || 60;
    pieces.push(normalizeDraftPiece({
      id: nextId('bishop_sleeve'),
      name: ar ? 'كم بيشوب (منفوخ عند المعصم)' : 'Bischofsärmel',
      pdfName: 'Bishop Sleeve',
      cutLabel: ar ? '2× متقابلان (تزميم المعصم)' : '2× gegengleich (Saum einkräuseln)',
      pdfCutLabel: '2x mirrored (gather wrist)',
      cutQty: 2,
      onFold: false,
      note: ar ? 'كم يتسع تدريجياً نحو المعصم ويُجمع بأسورة ضيقة.' : 'Zum Handgelenk weit ausgestellter Bischofsärmel.',
      sewPts: [[8, 15], [14, 4], [22, 0], [30, 4], [36, 15], [46, slLen], [22, slLen + 3], [-2, slLen]],
    }));
  } else if ((plan.sleeveStyleDetail as string) === 'tulip' && plan.sleeveType !== 'sleeveless') {
    pieces.push(normalizeDraftPiece({
      id: nextId('tulip_sleeve'),
      name: ar ? 'كم توليب (متداخل)' : 'Tulpenärmel',
      pdfName: 'Tulip Petal Sleeve',
      cutLabel: '4×',
      pdfCutLabel: '4x',
      cutQty: 4,
      onFold: false,
      note: ar ? 'كم توليب من بتلتين متداخلتين.' : 'Überlappender Tulpenärmel.',
      sewPts: [[0, 14], [7, 4], [18, 0], [28, 5], [32, 16], [24, 24], [10, 22]],
    }));
  }

  if (extra.hasKangarooPocket) {
    pieces.push(normalizeDraftPiece({
      id: nextId('kangaroo_pocket'),
      name: ar ? 'جيب كنغر أمامي (هودي)' : 'Kängurutasche',
      pdfName: 'Kangaroo Pocket',
      cutLabel: ar ? '1× على طية القماش' : '1× im Stoffbruch',
      pdfCutLabel: '1x on fold',
      cutQty: 1,
      onFold: true,
      foldEdge: [[0, 0], [0, 22]],
      note: ar ? 'جيب كنغر أمامي للهودي أو السويت شيرت.' : 'Klassische Hoodie-Kängurutasche.',
      sewPts: [[0, 0], [14, 0], [19, 10], [19, 22], [0, 22]],
    }));
  }

  if (extra.hasWeltPocket) {
    pieces.push(normalizeDraftPiece({
      id: nextId('welt_pocket'),
      name: ar ? 'جيب شق (فلتو)' : 'Leistentasche',
      pdfName: 'Welt Pocket Strip',
      cutLabel: '2× (+ فازلين)',
      pdfCutLabel: '2x (+ interfacing)',
      cutQty: 2,
      onFold: false,
      note: ar ? 'شريط جيب شق رسمي للجاكيت أو البنطال.' : 'Paspel-/Leistenstreifen.',
      sewPts: [[0, 0], [16, 0], [16, 5], [0, 5]],
    }));
  }

  if (extra.hasBeltLoops) {
    pieces.push(normalizeDraftPiece({
      id: nextId('belt_loops'),
      name: ar ? 'عراوي الحزام (6×)' : 'Gürtelschlaufen (6×)',
      pdfName: 'Belt Loops',
      cutLabel: '1× (تُقسم إلى 6 عراوي)',
      pdfCutLabel: '1x (cut into 6 loops)',
      cutQty: 1,
      onFold: false,
      note: ar ? 'شريط طويل يُخاط ويُقسم إلى 6 عراوي حزام.' : 'Streifen für 6 Gürtelschlaufen.',
      sewPts: [[0, 0], [48, 0], [48, 3.5], [0, 3.5]],
    }));
  }

  if (extra.hasBib) {
    pieces.push(normalizeDraftPiece({
      id: nextId('overall_bib'),
      name: ar ? 'صدرية سالوبيت + حمالات' : 'Latzhose-Brustlatz',
      pdfName: 'Overall Front Bib',
      cutLabel: ar ? '2× على طية القماش' : '2× im Stoffbruch',
      pdfCutLabel: '2x on fold',
      cutQty: 2,
      onFold: true,
      foldEdge: [[0, 0], [0, 26]],
      note: ar ? 'صدرية السالوبيت الأمامية مع بطانتها.' : 'Vorderer Latz inkl. Beleg.',
      sewPts: [[0, 0], [11, 0], [15, 26], [0, 26]],
    }));
  }

  if (Array.isArray((plan as any).shapeIds) && (plan as any).shapeIds.length > 0) {
    const shapeMetrics = {
      bust: m.bust || 94,
      waist,
      hip: hipHalf * 2,
      shoulder: m.shoulder || 41,
      sleeveLength: m.sleeveLength || 60,
      neckHalf,
      armhole,
      skirtLength: m.skirtLength || 60,
    };
    const seenIds = new Set<string>();
    for (const rawId of (plan as any).shapeIds.slice(0, 10)) {
      const sid = String(rawId || '').trim();
      if (!sid || seenIds.has(sid)) continue;
      const def = SHAPE_LIBRARY[sid];
      if (!def) continue;
      const shapeTag = `${sid} ${def.category} ${def.nameEn} ${def.nameAr}`.toLowerCase();
      if (isBottomsOnlyForUpperGarment(plan, shapeTag, def.category)) continue;
      if (isRedundantForCorsetOrSkirtLayers(plan, shapeTag, existingPieces)) continue;
      const shapeRole = getPieceRoleKey(shapeTag);
      if (shapeRole && preExistingRoles.has(shapeRole)) continue;
      if (Array.from(existingNames).some((n) => n.includes(def.nameAr.toLowerCase()) || n.includes(def.nameEn.toLowerCase()))) continue;
      seenIds.add(sid);
      existingNames.add(def.nameAr.toLowerCase());
      existingNames.add(def.nameEn.toLowerCase());
      let pts = def.buildPts(shapeMetrics);
      const shapeSeams: Record<string, number> = {};
      const isSpecialSleeve =
        def.category === 'sleeves' ||
        (/(sleeve|كم|ärmel|aermel)/.test(shapeTag) && !/(cuff|أسورة|manschette|placket|مرد|head_roll|pocket|جيب)/.test(shapeTag));
      const isSpecialCollar =
        !isSpecialSleeve &&
        (def.category === 'collars' ||
          (/(collar|lapel|ياقة|kragen)/.test(shapeTag) && !/(stay|pocket|جيب|bridle)/.test(shapeTag)));

      if (isSpecialSleeve) {
        const isPuffShape = /(puff|balloon|leg_of_mutton|منفوخ|باف|بالون)/.test(shapeTag);
        const cal = calibrateShapeAttachmentEdge(pts, 'sleeve', armhole, { isPuff: isPuffShape });
        pts = cal.pts;
        if (cal.measuredArc > 0) shapeSeams.cap = cal.measuredArc;
      } else if (isSpecialCollar) {
        const isGatheredCollar = /(ruffle|frill|كشكش|كشكشة)/.test(shapeTag);
        const cal = calibrateShapeAttachmentEdge(pts, 'collar', neckHalf, { isGathered: isGatheredCollar });
        pts = cal.pts;
        if (cal.measuredArc > 0) shapeSeams.neck = cal.measuredArc;
      }

      pieces.push(normalizeDraftPiece({
        id: nextId(`lib_${sid}`),
        name: ar ? def.nameAr : def.nameEn,
        pdfName: def.nameEn,
        cutLabel: def.onFold
          ? (ar ? `${def.cutQty}× على طية القماش` : `${def.cutQty}× im Stoffbruch`)
          : `${def.cutQty}×`,
        pdfCutLabel: def.onFold ? `${def.cutQty}x on fold` : `${def.cutQty}x`,
        cutQty: def.cutQty,
        onFold: def.onFold,
        seams: Object.keys(shapeSeams).length > 0 ? shapeSeams : undefined,
        note: def.noteAr,
        sewPts: pts,
      }));
    }
  }

  // Generate separate fabric template pieces ONLY for real sewn 3D fabric motifs (never for print or allover_pattern)
  const motifsList: any[] = Array.isArray((plan as any).motifs) ? (plan as any).motifs : [];
  for (const mt of motifsList) {
    if (!mt || mt.enabled === false || mt.layoutType === 'allover_pattern' || !mt.needsTemplate) continue;
    const mw = Math.max(4, Math.min(38, Number(mt.widthCm) || 12));
    const mh = Math.max(4, Math.min(38, Number(mt.heightCm) || 12));
    const qty = mt.layoutType === 'mirrored_pair' ? 2 : 1;
    const isRound = mt.kind === 'flower_3d' || mt.kind === 'applique';
    const pts: [number, number][] = isRound
      ? Array.from({ length: 12 }, (_, k) => {
          const a = (k / 12) * Math.PI * 2;
          return [mw / 2 + Math.cos(a) * (mw / 2), mh / 2 + Math.sin(a) * (mh / 2)] as [number, number];
        })
      : [[0, 0], [mw, 0], [mw, mh], [0, mh]];
    pieces.push(normalizeDraftPiece({
      id: nextId(`motif_tpl_${mt.id || 'x'}`),
      name: ar ? `شابلون: ${mt.nameAr}` : `Schablone: ${mt.nameAr}`,
      pdfName: `Template: ${mt.kind}`,
      cutLabel: `${qty}×`,
      pdfCutLabel: `${qty}x`,
      cutQty: qty,
      onFold: false,
      note: ar ? `شابلون قص قماش منفصل (${mw.toFixed(0)}×${mh.toFixed(0)} سم) — يُثبّت على العلامة المرسومة.` : `Zuschnitt-Schablone (${mw.toFixed(0)}×${mh.toFixed(0)} cm).`,
      sewPts: pts,
    }));
  }

  // Final guard: remove bottoms-only pieces on upper garments, redundant corset/skirt panels & duplicate accessory roles
  const finalSeenNames = new Set(preExistingNames);
  const finalSeenRoles = new Set(preExistingRoles);
  const filteredPieces: any[] = [];
  for (const p of pieces) {
    if (isBottomsOnlyForUpperGarment(plan, p)) continue;
    if (isRedundantForCorsetOrSkirtLayers(plan, p, existingPieces)) continue;
    const nm = String(p?.name || '').toLowerCase();
    const pdfNm = String(p?.pdfName || '').toLowerCase();
    if ((nm && finalSeenNames.has(nm)) || (pdfNm && finalSeenNames.has(pdfNm))) continue;
    const rk = getPieceRoleKey(p);
    if (rk && finalSeenRoles.has(rk)) continue;
    if (nm) finalSeenNames.add(nm);
    if (pdfNm) finalSeenNames.add(pdfNm);
    if (rk) finalSeenRoles.add(rk);
    filteredPieces.push(p);
  }

  if (filteredPieces.length === 0) return [];
  const laid = layoutPiecesOnSheet(filteredPieces);
  const offsetY = typeof startY === 'number' && Number.isFinite(startY) ? Math.max(0, startY - 18) : 125;
  return laid.map((p: any) => ({ ...p, y: (p.y || 0) + offsetY }));
}

export interface MotifMark {
  id: string;
  label: string;
  layoutType: 'single' | 'mirrored_pair' | 'border_edge';
  x: number;
  y: number;
  w: number;
  h: number;
}

export function buildMotifMarksForPiece(piece: any, motifs: any[]): MotifMark[] {
  if (!piece || !Array.isArray(motifs) || motifs.length === 0) return [];
  const pw = Number(piece.w) || 20;
  const ph = Number(piece.h) || 30;
  const pname = `${piece.id || ''} ${piece.name || ''} ${piece.pdfName || ''}`.toLowerCase();
  const matchesTarget = (target: string) => {
    if (target === 'front') return pname.includes('front') || pname.includes('أمام') || pname.includes('كورسيه قطعة 1');
    if (target === 'back') return pname.includes('back') || pname.includes('خلف');
    if (target === 'sleeve') return pname.includes('sleeve') || pname.includes('كم');
    if (target === 'skirt') return pname.includes('skirt') || pname.includes('تنورة');
    if (target === 'collar') return pname.includes('collar') || pname.includes('ياقة');
    return false;
  };
  const margin = 1.5;
  const marks: MotifMark[] = [];
  for (const mt of motifs) {
    if (!mt || mt.enabled === false || mt.layoutType === 'allover_pattern') continue;
    if (!matchesTarget(mt.targetPiece || 'front')) continue;
    const maxW = Math.max(2.5, pw - margin * 2);
    const maxH = Math.max(2.5, ph - margin * 2);
    if (mt.layoutType === 'border_edge') {
      const bh = Math.min(maxH, Math.max(2, Number(mt.heightCm) || 4));
      marks.push({
        id: `${mt.id}_${piece.id}`,
        label: `${mt.nameAr} (${bh.toFixed(0)} سم)`,
        layoutType: 'border_edge',
        x: margin,
        y: Math.max(margin, ph - margin - bh),
        w: maxW,
        h: bh,
      });
    } else {
      const mw = Math.min(maxW, Math.max(3, Number(mt.widthCm) || 10));
      const mh = Math.min(maxH, Math.max(3, Number(mt.heightCm) || 10));
      const y = Math.max(margin, Math.min(ph - margin - mh, Number(mt.offsetTopCm) || ph * 0.25));
      const x = Math.max(margin, Math.min(pw - margin - mw, (pw - mw) * 0.5 + (Number(mt.offsetCenterCm) || 0) * 0.5));
      marks.push({
        id: `${mt.id}_${piece.id}`,
        label: `${mt.nameAr} (${mw.toFixed(0)}×${mh.toFixed(0)} سم)${mt.layoutType === 'mirrored_pair' ? ' ×2' : ''}`,
        layoutType: mt.layoutType === 'mirrored_pair' ? 'mirrored_pair' : 'single',
        x,
        y,
        w: mw,
        h: mh,
      });
    }
  }
  return marks;
}

export function buildBridalCorsetGownPieces(
  plan: ExtractedPatternPlan,
  m: Record<string, number>,
  lang: 'ar' | 'de' = 'ar',
): any[] {
  const ar = lang === 'ar';
  const pieces: any[] = [];
  let idx = 1;
  const nextId = (slug: string) => `bridal_${slug}_${idx++}_${Date.now()}`;

  const pAny = plan as any;
  const totalPanels = [6, 8, 10].includes(Number(pAny.corsetPanels)) ? Number(pAny.corsetPanels) : 8;
  const halfPanels = totalPanels / 2; // 3, 4, or 5 panels per half-body
  const hasBoning = Boolean(pAny.hasBoningChannels ?? true);
  const backClosure: string = pAny.backClosureType || (pAny.hasCorsetLacing ? 'lacing' : 'invisible_zipper');
  const isLacing = backClosure === 'lacing';

  const bustHalf = Math.max(36, (m.bust || 94) / 2);
  const waistHalf = Math.max(28, (m.waist || 76) / 2 - (isLacing ? 2.5 : 0.5));
  const hipHalf = Math.max(40, (m.hip || 100) / 2);
  const bodiceH = Math.max(28, Math.min(46, (m.backLength || 41) * 0.88));
  const bustY = bodiceH * 0.36;
  const waistY = bodiceH * 0.84;

  const panelLabels: Record<number, { ar: string; en: string; fold?: boolean }[]> = {
    3: [
      { ar: 'كورسيه قطعة 1 – أمام منتصف', en: 'Corset 1 - Center Front', fold: true },
      { ar: 'كورسيه قطعة 2 – جانب', en: 'Corset 2 - Side Panel' },
      { ar: 'كورسيه قطعة 3 – خلف منتصف', en: 'Corset 3 - Center Back' },
    ],
    4: [
      { ar: 'كورسيه قطعة 1 – أمام منتصف', en: 'Corset 1 - Center Front', fold: true },
      { ar: 'كورسيه قطعة 2 – أمام جانبي', en: 'Corset 2 - Side Front' },
      { ar: 'كورسيه قطعة 3 – خلف جانبي', en: 'Corset 3 - Side Back' },
      { ar: 'كورسيه قطعة 4 – خلف منتصف', en: 'Corset 4 - Center Back' },
    ],
    5: [
      { ar: 'كورسيه قطعة 1 – أمام منتصف', en: 'Corset 1 - Center Front', fold: true },
      { ar: 'كورسيه قطعة 2 – أمام جانبي', en: 'Corset 2 - Side Front' },
      { ar: 'كورسيه قطعة 3 – جانب', en: 'Corset 3 - Side Panel' },
      { ar: 'كورسيه قطعة 4 – خلف جانبي', en: 'Corset 4 - Side Back' },
      { ar: 'كورسيه قطعة 5 – خلف منتصف', en: 'Corset 5 - Center Back' },
    ],
  };

  const defs = panelLabels[halfPanels] || panelLabels[4];
  const baseTopW = bustHalf / halfPanels;
  const baseWaistW = waistHalf / halfPanels;
  const baseHemW = (waistHalf + (hipHalf - waistHalf) * 0.35) / halfPanels;

  defs.forEach((def, i) => {
    const isCenterFront = Boolean(def.fold);
    const isCenterBack = i === defs.length - 1;
    const topW = isCenterBack && isLacing ? Math.max(4.5, baseTopW - 1.25) : baseTopW;
    const midW = isCenterBack && isLacing ? Math.max(4.0, baseWaistW - 1.25) : baseWaistW;
    const hemW = isCenterBack && isLacing ? Math.max(4.5, baseHemW - 1.25) : baseHemW;
    const topDrop = isCenterFront && pAny.neckline === 'sweetheart' ? 2.4 : isCenterBack ? 2.0 : 0.6;
    const dxW = (topW - midW) * 0.5;
    const dxH = (topW - hemW) * 0.5;

    const leftX = isCenterFront ? 0 : dxW;
    const rightX = isCenterFront ? midW : topW - dxW;
    const leftHemX = isCenterFront ? 0 : dxH;
    const rightHemX = isCenterFront ? hemW : topW - dxH;

    const sewPts: [number, number][] = [
      [0, topDrop],
      [topW * 0.5, isCenterFront && pAny.neckline === 'sweetheart' ? 0 : topDrop * 0.6],
      [topW, topDrop * 0.8],
      [topW, bustY],
      [rightX, waistY],
      [rightHemX, bodiceH],
      [leftHemX, bodiceH],
      [leftX, waistY],
      [0, bustY],
    ];

    const notches: any[] = [
      { p: [topW, bustY], dir: [-1, 0], label: ar ? 'الصدر' : 'Bust' },
      { p: [rightX, waistY], dir: [-1, 0], label: ar ? 'الخصر' : 'Waist' },
    ];
    if (!isCenterFront) {
      notches.push(
        { p: [0, bustY], dir: [1, 0], label: '' },
        { p: [leftX, waistY], dir: [1, 0], label: '' },
      );
    }
    const annotations: any[] = [];
    if (hasBoning) {
      annotations.push({ p: [topW * 0.5, bodiceH * 0.55], text: ar ? 'قناة سلك كورسيه' : 'Stäbchen-Tunnel' });
    }

    const panelTopLen = polylineLength([
      [0, topDrop],
      [topW * 0.5, isCenterFront && pAny.neckline === 'sweetheart' ? 0 : topDrop * 0.6],
      [topW, topDrop * 0.8],
    ]);
    const panelSideLen = polylineLength([
      [topW, topDrop * 0.8],
      [topW, bustY],
      [rightX, waistY],
      [rightHemX, bodiceH],
    ]);
    const panelWaistLen = Math.max(1, Math.abs(rightHemX - leftHemX));

    pieces.push(normalizeDraftPiece({
      id: nextId(`corset_p${i + 1}`),
      name: ar ? def.ar : def.en,
      pdfName: def.en,
      cutLabel: isCenterFront
        ? (ar ? '1× على طية القماش (+ بطانة)' : '1× im Bruch (+ Futter)')
        : (ar ? '2× من القماش (+ بطانة)' : '2× zuschneiden (+ Futter)'),
      pdfCutLabel: isCenterFront ? '1x on fold (+ lining)' : '2x cut (+ lining)',
      cutQty: isCenterFront ? 1 : 2,
      onFold: isCenterFront,
      foldEdge: isCenterFront ? [[0, topDrop], [0, bodiceH]] : null,
      notches,
      annotations,
      seams: {
        neck: panelTopLen,
        side: panelSideLen,
        waist: panelWaistLen,
      },
      note: ar
        ? `قطعة كورسيه مُعايرة بدقة (${totalPanels} قطع دائرية)${hasBoning ? ' مع قناة سلك دعامة' : ''}.`
        : `Maßgenaue Korsettbahn (${totalPanels} Teile)${hasBoning ? ' mit Stäbchentunnel' : ''}.`,
      sewPts,
    }));
  });

  // Modesty panel (Untertritt) when back lacing is active
  if (isLacing) {
    const modW = 14;
    const modH = Math.max(24, bodiceH - 2);
    pieces.push(normalizeDraftPiece({
      id: nextId('corset_modesty'),
      name: ar ? 'بطانة تحت رباط الكورسيه (لسان الظهر)' : 'Korsett-Untertritt (Schnürblende)',
      pdfName: 'Corset Modesty Panel',
      cutLabel: ar ? '2× من القماش (مقوى بالفازلين)' : '2× zuschneiden (Einlage)',
      pdfCutLabel: '2x cut (interfaced)',
      cutQty: 2,
      onFold: false,
      note: ar ? 'قطعة حماية خلف رباط الكورسيه لتغطية الظهر.' : 'Schutzblende unter der Rückenschnürung.',
      sewPts: [[0, 0], [modW, 0], [modW - 1.5, modH], [1.5, modH]],
    }));
  }

  // Sheer / lace upper bodice details: Illusion Tulle Front & calibrated Stand Collar
  const detailText = [
    pAny.fabricSpecific,
    pAny.neckline,
    pAny.collarType,
    ...(Array.isArray(pAny.detectedDetails) ? pAny.detectedDetails : []),
    ...(Array.isArray(pAny.constructionNotes) ? pAny.constructionNotes : []),
  ].filter(Boolean).join(' ').toLowerCase();
  const shapeIdList: string[] = Array.isArray(pAny.shapeIds) ? pAny.shapeIds.map((s: any) => String(s || '').toLowerCase()) : [];

  const halfSh = (m.shoulder || 41) / 2;
  const neckW = Math.max(6.8, (m.bust || 94) * 0.075);
  const neckHalf = Math.max(17, (m.bust || 94) * 0.21);

  const hasSheerUpper =
    Boolean(pAny.isSheerOrLace) ||
    Boolean(pAny.hasUpperYoke) ||
    shapeIdList.some((s) => /illusion|tulle_back|lace_yoke/.test(s)) ||
    /(illusion|sheer|تول شفاف|دانتيل شفاف|شفاف)/.test(detailText);

  if (hasSheerUpper) {
    const yokeH = Math.max(16, Math.min(22, bodiceH * 0.52));
    const frontNeckD = 6.5;
    const shDrop = 2.6;
    const frontNeckCurve = sampleQuad([0, frontNeckD], [neckW * 0.52, frontNeckD * 0.92], [neckW, 0], 8);
    const armCurve = sampleQuad([halfSh, shDrop], [halfSh - 0.5, yokeH * 0.55], [halfSh + 2.2, yokeH], 8);
    const lowerEdge = sampleQuad([halfSh + 2.2, yokeH], [halfSh * 0.52, yokeH - 2.4], [0, yokeH], 8);
    const illusionFrontPts: Pt[] = [
      ...frontNeckCurve,
      [halfSh, shDrop],
      ...armCurve.slice(1),
      ...lowerEdge.slice(1),
    ];
    pieces.push(normalizeDraftPiece({
      id: nextId('illusion_tulle_front'),
      name: ar ? 'أمام تول / دانتيل شفاف' : 'Vorderer Tüll-/Spitzeneinsatz',
      pdfName: 'Illusion Tulle Front',
      cutLabel: ar ? '1× على طية القماش (تول / دانتيل)' : '1× im Bruch (Tüll / Spitze)',
      pdfCutLabel: '1x on fold (tulle / lace)',
      cutQty: 1,
      onFold: true,
      foldEdge: [[0, frontNeckD], [0, yokeH]],
      seams: {
        neck: polylineLength(frontNeckCurve),
        shoulder: Math.hypot(halfSh - neckW, shDrop),
        armhole: polylineLength(armCurve),
      },
      note: ar
        ? 'الجزء الأمامي الشفاف من التول أو الدانتيل فوق الكورسيه، مطابق لظهر التول.'
        : 'Vorderer transparenter Tüll-/Spitzeneinsatz über dem Korsett, passend zum Rückenteil.',
      sewPts: illusionFrontPts,
    }));
  }

  const hasStandOrHighLaceCollar =
    plan.collarType === 'stand' ||
    /(high.?neck|high.?collar|stand.?collar|ياقة عالية|ياقة واقفة|ياقة دانتيل|stehkragen)/.test(detailText);

  if (hasStandOrHighLaceCollar) {
    const colH = 4.5;
    const rawCollarPts: Pt[] = [
      [0, 0.8],
      [neckHalf * 0.55, 0.25],
      [neckHalf, 0],
      [neckHalf, colH],
      [neckHalf * 0.55, colH + 0.25],
      [0, colH + 0.8],
    ];
    const calCollar = calibrateShapeAttachmentEdge(rawCollarPts, 'collar', neckHalf);
    pieces.push(normalizeDraftPiece({
      id: nextId('stand_collar'),
      name: ar ? 'ياقة واقفة (دانتيل / ستاند)' : 'Stehkragen',
      pdfName: 'Stand Collar',
      cutLabel: ar ? '2× على طية القماش (+ فازلين خفيف)' : '2× im Stoffbruch (+ Einlage)',
      pdfCutLabel: '2x on fold (+ interfacing)',
      cutQty: 2,
      onFold: true,
      foldEdge: [[0, 0.8], [0, colH + 0.8]],
      seams: { neck: calCollar.measuredArc || neckHalf },
      note: ar
        ? `ياقة واقفة مُعايرة لفتحة الرقبة (${(calCollar.measuredArc || neckHalf).toFixed(1)} سم نصف محيط).`
        : `Stehkragen exakt auf den Halsausschnitt kalibriert (${(calCollar.measuredArc || neckHalf).toFixed(1)} cm halber Umfang).`,
      sewPts: calCollar.pts,
    }));
  }

  // Multi-layer skirts matched to corset lower edge
  const rawLayers = Array.isArray(pAny.skirtLayers) && pAny.skirtLayers.length > 0
    ? pAny.skirtLayers
    : [
        { role: 'lining', style: 'aline', fabricType: 'بطانة ساتان', hasTrain: false },
        { role: 'main', style: pAny.skirtStyle || 'aline', fabricType: 'قماش رئيسي', hasTrain: (pAny.backTrainCm || 0) > 0 },
      ];

  const baseSkirtLen = Math.max(60, (pAny.lengthCm || m.dressLength || 145) - bodiceH);
  const trainCm = Math.max(0, Math.min(85, Number(pAny.backTrainCm) || 0));
  const roleLabelAr: Record<string, string> = {
    lining: 'بطانة',
    tulle: 'تل',
    main: 'قماش رئيسي',
    lace_overlay: 'طبقة دانتيل علوية',
  };

  rawLayers.forEach((layer: any, li: number) => {
    const role = String(layer.role || 'main');
    const style = String(layer.style || 'aline');
    const isLining = role === 'lining';
    const layerLen = isLining ? Math.max(55, baseSkirtLen - 3) : baseSkirtLen;
    const layerTrain = !isLining && layer.hasTrain ? Math.max(20, trainCm) : 0;

    const waistW = style === 'gathered' ? waistHalf * 0.95 : waistHalf * 0.52;
    const flareMult =
      isLining ? 1.25 :
      style === 'circle' ? 2.4 :
      style === 'gathered' ? 2.1 :
      style === 'mermaid' ? 1.65 :
      1.75;
    const hemW = Math.min(92, waistW * flareMult);
    const labelName = ar
      ? `طبقة التنورة ${li + 1}: ${roleLabelAr[role] || layer.fabricType || 'رئيسي'}`
      : `Rock-Lage ${li + 1}: ${role}`;

    const frontPts: [number, number][] = style === 'mermaid'
      ? [
          [0, 0],
          [waistW, 0],
          [Math.max(waistW + 3, hipHalf * 0.52), 20],
          [Math.max(waistW + 1, hipHalf * 0.44), layerLen * 0.55],
          [hemW, layerLen],
          [0, layerLen],
        ]
      : [
          [0, 0],
          [waistW, 0],
          [hemW, layerLen],
          [0, layerLen + (layerTrain > 0 ? layerTrain * 0.45 : 0)],
        ];

    const skirtSideLen = style === 'mermaid'
      ? polylineLength(frontPts.slice(1, 5))
      : Math.hypot(hemW - waistW, layerLen);

    pieces.push(normalizeDraftPiece({
      id: nextId(`skirt_layer_${li + 1}_${role}`),
      name: labelName,
      pdfName: `Skirt Layer ${li + 1} (${role})`,
      cutLabel: ar
        ? `2× على طية القماش (${layer.fabricType || roleLabelAr[role] || ''})`
        : `2× im Stoffbruch (${role})`,
      pdfCutLabel: `2x on fold (${role})`,
      cutQty: 2,
      onFold: true,
      foldEdge: [[0, 0], [0, layerLen]],
      gatherMarks: style === 'gathered' ? [{ a: [1.5, 1.2], b: [waistW - 1.5, 1.2], label: ar ? 'زم / كشكش' : 'Einkräuseln' }] : [],
      notches: [{ p: [waistW * 0.5, 0], dir: [0, 1], label: ar ? 'الخصر' : 'Waist' }],
      seams: {
        waist: waistW,
        side: skirtSideLen,
      },
      note: ar
        ? `طبقة تنورة مطابقة لخصر الكورسيه (${style})${layerTrain > 0 ? ` + ذيل خلفي ${Math.round(layerTrain)} سم` : ''}.`
        : `Rock-Lage passend zur Korsett-Taille (${style}).`,
      sewPts: frontPts,
    }));
  });

  // Also append any 600-shape library extras & customPieces without duplicates
  const existingNames = new Set(pieces.map((p: any) => String(p.name || '').toLowerCase()));
  const existingRoles = new Set<string>();
  for (const p of pieces) {
    const rk = getPieceRoleKey(p);
    if (rk) existingRoles.add(rk);
  }
  const extraFromLib = buildExtraAccessoryPiecesFromPlan(plan, m, lang, undefined, {
    neckHalfCm: neckHalf,
    waistHalfCm: waistHalf,
    hipHalfCm: hipHalf,
  }, pieces);
  for (const ep of extraFromLib) {
    const nm = String(ep.name || '').toLowerCase();
    const rk = getPieceRoleKey(ep);
    if (!nm || existingNames.has(nm)) continue;
    if (rk && existingRoles.has(rk)) continue;
    existingNames.add(nm);
    if (rk) existingRoles.add(rk);
    pieces.push(ep);
  }

  return layoutPiecesOnSheet(pieces);
}

