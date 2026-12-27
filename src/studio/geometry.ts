import { FABRIC_EASE, I18N } from './i18n.ts';

export type Pt = [number, number];

export function escHtml(str: unknown): string {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function getEffectiveEase(state: any, baseEase: number): number {
  const f = FABRIC_EASE[state.fabric] || FABRIC_EASE.woven;
  return Math.round((baseEase * f.mult + f.delta) * 10) / 10;
}

export function isHighStretch(state: any): boolean {
  return (
    state.fabric === 'jersey' ||
    state.fabric === 'rib_stretch' ||
    (Number(state.photoGeo?.stretchPercent) || 0) >= 25
  );
}

export function polylineLength(pts: Pt[]): number {
  let sum = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    sum += Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]);
  }
  return sum;
}

export function sampleCubic(p0: Pt, p1: Pt, p2: Pt, p3: Pt, steps = 16): Pt[] {
  const pts: Pt[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const u = 1 - t;
    pts.push([
      u * u * u * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t * t * t * p3[0],
      u * u * u * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t * t * t * p3[1],
    ]);
  }
  return pts;
}

export function sampleQuad(p0: Pt, p1: Pt, p2: Pt, steps = 14): Pt[] {
  const pts: Pt[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const u = 1 - t;
    pts.push([
      u * u * p0[0] + 2 * u * t * p1[0] + t * t * p2[0],
      u * u * p0[1] + 2 * u * t * p1[1] + t * t * p2[1],
    ]);
  }
  return pts;
}

export function signedArea(pts: Pt[]): number {
  let a = 0;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    const q = pts[(i + 1) % pts.length];
    a += p[0] * q[1] - q[0] * p[1];
  }
  return a / 2;
}

export function offsetPolygon(pts: Pt[], edgeAllowances: number[]): Pt[] {
  const n = pts.length;
  if (n < 3) return pts;
  const sign = signedArea(pts) >= 0 ? 1 : -1;
  const edges: any[] = [];
  for (let i = 0; i < n; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % n];
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const len = Math.hypot(dx, dy) || 1;
    const nx = sign * (dy / len);
    const ny = sign * (-dx / len);
    const d = edgeAllowances[i] ?? 0;
    edges.push({ ax: a[0] + nx * d, ay: a[1] + ny * d, bx: b[0] + nx * d, by: b[1] + ny * d, dx, dy, d });
  }
  const out: Pt[] = [];
  for (let i = 0; i < n; i++) {
    const e1 = edges[(i - 1 + n) % n];
    const e2 = edges[i];
    const det = e1.dx * e2.dy - e1.dy * e2.dx;
    if (Math.abs(det) < 1e-4) {
      out.push([(e1.bx + e2.ax) / 2, (e1.by + e2.ay) / 2]);
    } else {
      const rx = e2.ax - e1.ax;
      const ry = e2.ay - e1.ay;
      const t = (rx * e2.dy - ry * e2.dx) / det;
      const ix = e1.ax + t * e1.dx;
      const iy = e1.ay + t * e1.dy;
      const orig = pts[i];
      const maxD = Math.max(e1.d, e2.d, 0.1) * 2.4;
      if (Math.hypot(ix - orig[0], iy - orig[1]) > maxD) {
        out.push([e1.bx, e1.by], [e2.ax, e2.ay]);
      } else {
        out.push([ix, iy]);
      }
    }
  }
  return out;
}

export function buildPiece(state: any, cfg: any) {
  const {
    id, name, pdfName, cutLabel, pdfCutLabel,
    cutQty = 1, onFold = false, note, segments, grainline, foldEdge,
    notches = [], darts = [], dims = [],
  } = cfg;
  const pts: Pt[] = [];
  const edgeAllowances: number[] = [];
  const segLengths: number[] = [];
  const seams: Record<string, number> = {};
  const sa = state.seamAllowance;
  const ha = state.hemAllowance;

  for (const seg of segments) {
    const len = polylineLength(seg.pts);
    segLengths.push(len);
    if (seg.role) seams[seg.role] = (seams[seg.role] || 0) + len;
    const allow = seg.type === 'fold' ? 0 : seg.type === 'hem' ? ha : sa;
    for (let i = 0; i < seg.pts.length - 1; i++) {
      const a = seg.pts[i];
      const b = seg.pts[i + 1];
      if (Math.hypot(b[0] - a[0], b[1] - a[1]) < 0.02) continue;
      pts.push(a);
      edgeAllowances.push(allow);
    }
  }

  const cutPts = sa > 0 || ha > 0 ? offsetPolygon(pts, edgeAllowances) : pts;
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const p of [...pts, ...cutPts]) {
    if (p[0] < minX) minX = p[0];
    if (p[1] < minY) minY = p[1];
    if (p[0] > maxX) maxX = p[0];
    if (p[1] > maxY) maxY = p[1];
  }
  const shift = (p: Pt): Pt => [p[0] - minX, p[1] - minY];

  return {
    id, name, pdfName, cutLabel, pdfCutLabel, cutQty, onFold, note,
    w: maxX - minX,
    h: maxY - minY,
    segLengths,
    seams,
    sewPts: pts.map(shift),
    cutPts: cutPts.map(shift),
    grainline: grainline ? [shift(grainline[0]), shift(grainline[1])] : null,
    foldEdge: foldEdge ? [shift(foldEdge[0]), shift(foldEdge[1])] : null,
    notches: notches.map((n: any) => ({ p: shift(n.p), dir: n.dir, label: n.label || '' })),
    darts: darts.map((d: Pt[]) => d.map(shift)),
    dims: dims.map((dm: any) => ({ a: shift(dm.a), b: shift(dm.b), label: dm.label })),
  };
}

function buildAddonPieces(state: any, ctx: any) {
  const t = I18N[state.lang];
  const addons: any[] = [];
  const hasSleeves = ctx.hasSleeves;

  if (state.opts.pockets === 'patch') {
    const pw = 13.5, ph = 15.5, corner = 2.0;
    addons.push(buildPiece(state, {
      id: 'addon_patch_pocket',
      name: t.pieceNames.patchPocket,
      pdfName: 'Patch Pocket',
      cutLabel: t.cutLabels.cut2,
      pdfCutLabel: '2x fabric',
      cutQty: 2,
      onFold: false,
      note: state.lang === 'ar'
        ? 'اطوِ الحافة العلوية للداخل ثم ثبت الجيب بغرزة ظاهرة.'
        : 'Obere Kante umschlagen, bügeln und schmalkantig aufsteppen.',
      segments: [
        { type: 'hem', pts: [[0, 0], [pw, 0]] },
        { type: 'seam', pts: [[pw, 0], [pw, ph - corner]] },
        { type: 'seam', pts: sampleQuad([pw, ph - corner], [pw, ph], [pw - corner, ph], 6) },
        { type: 'seam', pts: [[pw - corner, ph], [corner, ph]] },
        { type: 'seam', pts: sampleQuad([corner, ph], [0, ph], [0, ph - corner], 6) },
        { type: 'seam', pts: [[0, ph - corner], [0, 0]] },
      ],
      grainline: [[pw / 2, 3], [pw / 2, ph - 3]],
      dims: [{ a: [0, ph - 2], b: [pw, ph - 2], label: `${pw.toFixed(1)} cm` }],
    }));
  } else if (state.opts.pockets === 'seam') {
    const p0: Pt = [0, 0], p1: Pt = [4, 0], p2: Pt = [16, 12], p4: Pt = [5, 28], p5: Pt = [0, 17];
    addons.push(buildPiece(state, {
      id: 'addon_seam_pocket',
      name: t.pieceNames.seamPocket,
      pdfName: 'In-Seam Pocket Bag',
      cutLabel: t.cutLabels.pair4,
      pdfCutLabel: '4x mirrored',
      cutQty: 4,
      onFold: false,
      note: state.lang === 'ar' ? 'يُخاط في خط الجنب عند علامة الخصر/الورك.' : 'In die Seitennaht an den Passzeichen einsetzen.',
      segments: [
        { type: 'seam', pts: [p0, p1] },
        { type: 'seam', pts: sampleCubic(p1, [12, 1], [17, 6], p2, 10) },
        { type: 'seam', pts: sampleCubic(p2, [17, 19], [14, 28], p4, 12) },
        { type: 'seam', pts: sampleQuad(p4, [0, 26], p5, 8) },
        { type: 'seam', pts: [p5, p0] },
      ],
      grainline: [[6, 5], [6, 22]],
      notches: [{ p: [0, 2], dir: [1, 0] }, { p: [0, 16], dir: [1, 0] }],
    }));
  }

  if (ctx.supportsCollar && state.opts.collar !== 'standard') {
    const neckHalf = ctx.neckHalf || 20;
    if (state.opts.collar === 'standCollar' || state.opts.collar === 'shirtCollar') {
      const standH = 3.5;
      addons.push(buildPiece(state, {
        id: 'addon_collar_stand',
        name: t.pieceNames.collarStand,
        pdfName: 'Collar Stand',
        cutLabel: t.cutLabels.cut2Int,
        pdfCutLabel: '2x on fold + interfacing',
        cutQty: 2,
        onFold: true,
        note: state.lang === 'ar' ? 'يُقوى بالفازلين ويُركب على خط الرقبة.' : 'Mit Vlieseline verstärken und an den Halsausschnitt nähen.',
        segments: [
          { type: 'seam', pts: [[0, 0.5], [neckHalf, 0]] },
          { type: 'seam', pts: sampleQuad([neckHalf, 0], [neckHalf + 1.5, standH / 2], [neckHalf, standH], 8) },
          { type: 'seam', pts: [[neckHalf, standH], [0, standH + 0.5]] },
          { type: 'fold', pts: [[0, standH + 0.5], [0, 0.5]] },
        ],
        grainline: [[neckHalf * 0.25, standH / 2 + 0.3], [neckHalf * 0.75, standH / 2 + 0.3]],
        foldEdge: [[0, 0.7], [0, standH + 0.2]],
        dims: [{ a: [0, standH], b: [neckHalf, standH], label: `${(neckHalf * 2).toFixed(1)} cm` }],
      }));
    }
    if (state.opts.collar === 'shirtCollar') {
      const leafH = 6.5;
      addons.push(buildPiece(state, {
        id: 'addon_collar_leaf',
        name: t.pieceNames.collarLeaf,
        pdfName: 'Shirt Collar Leaf',
        cutLabel: t.cutLabels.cut2Int,
        pdfCutLabel: '2x on fold + interfacing',
        cutQty: 2,
        onFold: true,
        note: state.lang === 'ar' ? 'يُجمع الوجه على الوجه ويُقلب ثم يُثبت بين طبقتي قاعدة الياقة.' : 'Verstürzen, Spitzen ausformen und zwischen die Kragenstege fassen.',
        segments: [
          { type: 'seam', pts: [[0, 0], [neckHalf + 2.2, -1.0]] },
          { type: 'seam', pts: [[neckHalf + 2.2, -1.0], [neckHalf - 0.5, leafH]] },
          { type: 'seam', pts: [[neckHalf - 0.5, leafH], [0, leafH + 0.6]] },
          { type: 'fold', pts: [[0, leafH + 0.6], [0, 0]] },
        ],
        grainline: [[neckHalf * 0.25, leafH / 2], [neckHalf * 0.75, leafH / 2]],
        foldEdge: [[0, 0.5], [0, leafH]],
      }));
    }
    if (state.opts.collar === 'hood') {
      const hw = 25, hh = 36;
      const p0: Pt = [0, 0], p2: Pt = [hw, hh * 0.45], p3: Pt = [hw - 2, hh], p4: Pt = [2, hh - 2];
      addons.push(buildPiece(state, {
        id: 'addon_hood',
        name: t.pieceNames.hoodPanel,
        pdfName: 'Hood Panel',
        cutLabel: t.cutLabels.pair2,
        pdfCutLabel: '2x mirrored (or 4x lined)',
        cutQty: 2,
        onFold: false,
        note: state.lang === 'ar' ? 'خِط القوس الخلفي للقطعتين معاً ثم ركّب القبعة على فتحة الرقبة.' : 'Hintere Rundung schließen, vordere Kante säumen und in den Halsausschnitt einsetzen.',
        segments: [
          { type: 'seam', pts: sampleCubic(p0, [hw * 0.6, -2], [hw, 4], p2, 14) },
          { type: 'seam', pts: sampleQuad(p2, [hw + 1, hh * 0.78], p3, 10) },
          { type: 'seam', pts: sampleQuad(p3, [hw * 0.45, hh + 2], p4, 10) },
          { type: 'hem', pts: [p4, p0] },
        ],
        grainline: [[hw * 0.42, 8], [hw * 0.42, hh - 8]],
        dims: [{ a: [3, 2], b: [3, hh - 2], label: `${hh} cm` }],
      }));
    }
  }

  if (state.opts.placket === 'buttonPlacket') {
    const plLen = ctx.placketLength || 50;
    const plW = 6.0;
    addons.push(buildPiece(state, {
      id: 'addon_placket',
      name: t.pieceNames.placketStrip,
      pdfName: 'Button Placket',
      cutLabel: t.cutLabels.cut2Int,
      pdfCutLabel: '2x fabric + interfacing',
      cutQty: 2,
      onFold: false,
      note: state.lang === 'ar' ? 'يُقوى بالفازلين ويُطوى لنصف عرضه (3 سم جاهز) لتركيب الأزرار والعراوي.' : 'Mit Vlieseline bebügeln, längs falten (3 cm fertig) und Knopflöcher einarbeiten.',
      segments: [
        { type: 'seam', pts: [[0, 0], [plW, 0]] },
        { type: 'seam', pts: [[plW, 0], [plW, plLen]] },
        { type: 'seam', pts: [[plW, plLen], [0, plLen]] },
        { type: 'seam', pts: [[0, plLen], [0, 0]] },
      ],
      grainline: [[plW / 2, 4], [plW / 2, plLen - 4]],
      dims: [{ a: [1, 0], b: [1, plLen], label: `${plLen.toFixed(0)} cm` }],
    }));
  }

  if (hasSleeves && state.opts.sleeveFinish === 'cuffs') {
    const cuffW = (ctx.wristHalf || 12) * 2;
    const cuffH = 10.0;
    addons.push(buildPiece(state, {
      id: 'addon_cuff',
      name: t.pieceNames.cuffStrip,
      pdfName: 'Sleeve Cuff',
      cutLabel: t.cutLabels.cut2Int,
      pdfCutLabel: '2x fabric + interfacing',
      cutQty: 2,
      onFold: false,
      note: state.lang === 'ar' ? 'تُطوى الأسورة على النصف (5 سم جاهزة) وتُركب أسفل الكم.' : 'Auf halbe Höhe falten (5 cm fertig) und an den Ärmelsaum nähen.',
      segments: [
        { type: 'seam', pts: [[0, 0], [cuffW, 0]] },
        { type: 'seam', pts: [[cuffW, 0], [cuffW, cuffH]] },
        { type: 'seam', pts: [[cuffW, cuffH], [0, cuffH]] },
        { type: 'seam', pts: [[0, cuffH], [0, 0]] },
      ],
      grainline: [[cuffW * 0.25, cuffH / 2], [cuffW * 0.75, cuffH / 2]],
      dims: [{ a: [0, cuffH - 1.5], b: [cuffW, cuffH - 1.5], label: `${cuffW.toFixed(1)} cm` }],
    }));
  }

  return addons;
}

export function generateTShirt(state: any) {
  const t = I18N[state.lang], m = state.m, p = state.posture;
  const baseEase = ({ slim: 4, regular: 10, oversized: 20 } as any)[state.opts.fit];
  const ease = getEffectiveEase(state, baseEase);
  const chestQBase = (m.bust + ease) / 4;
  const waistQ = (m.waist + ease + (state.opts.fit === 'slim' ? 2 : 7)) / 4;
  const hipQ = (m.hip + ease) / 4;
  const halfShoulder = m.shoulder / 2 + (state.opts.fit === 'oversized' ? 2.5 : 0.4);
  const len = m.topLength;
  const hasPlacket = state.opts.placket === 'buttonPlacket';
  const hasSlit = state.opts.hemDetail === 'slit';

  const neckW = m.bust * 0.08 + (state.opts.neckline === 'boat' ? 3.5 : 0.8);
  const frontNeckD = state.opts.neckline === 'vneck' ? 16 : (state.opts.neckline === 'boat' ? 5.5 : 8.5);
  const backNeckD = 2.5;
  const shoulderDrop = 3.2 + p.shoulderSlope;
  const armholeD = m.bust * 0.19 + (state.opts.fit === 'oversized' ? 4 : 2.2) + p.bicepAdj * 0.25;
  const waistY = len * 0.62;

  function makeBodice(isFront: boolean) {
    const neckD = isFront ? frontNeckD : backNeckD;
    const fbaExtra = isFront ? p.fba / 2 : 0;
    const swayCut = (!isFront && p.swayback > 0) ? p.swayback * 0.6 : 0;
    const chestQ = chestQBase + fbaExtra;
    const cfOnFold = isFront ? !hasPlacket : (p.swayback === 0);

    const pNeckCenter: Pt = [0, neckD];
    const pNeckSide: Pt = [neckW, 0];
    const pShoulder: Pt = [halfShoulder, shoulderDrop];
    const pArmBottom: Pt = [chestQ, armholeD];
    const pWaist: Pt = [Math.min(chestQ, waistQ + (state.opts.fit === 'oversized' ? 3 : 0)), waistY];
    const pHemSide: Pt = [Math.max(chestQ, hipQ), len + (isFront ? fbaExtra * 0.35 : 0)];
    const pHemCenter: Pt = [0, len + (isFront ? fbaExtra * 0.35 : 0)];

    const neckPts = (isFront && state.opts.neckline === 'vneck')
      ? [pNeckCenter, pNeckSide]
      : sampleCubic(pNeckCenter, [neckW * 0.55, neckD], [neckW, neckD * 0.45], pNeckSide, 14);
    const armPts = sampleCubic(pShoulder, [halfShoulder - (isFront ? 1.5 : 0.5), armholeD * 0.58], [chestQ - 3.5, armholeD], pArmBottom, 16);
    const sidePts = sampleQuad(pArmBottom, pWaist, pHemSide, 12);
    const centerBackPts = swayCut > 0 ? sampleQuad(pHemCenter, [swayCut, waistY], pNeckCenter, 12) : [pHemCenter, pNeckCenter];

    const darts: Pt[][] = [];
    if (isFront && p.fba >= 1.5) {
      const dy = armholeD + 6.5;
      const dw = p.fba * 0.45;
      darts.push([[chestQ - 0.5, dy - dw / 2], [chestQ * 0.55, dy + 1], [chestQ - 0.5, dy + dw / 2]]);
    }

    const notches: any[] = [
      { p: armPts[Math.floor(armPts.length * 0.6)], dir: [-1, 0], label: isFront ? t.notches.front : t.notches.back },
      { p: [pWaist[0], waistY], dir: [-1, 0] },
    ];
    if (hasSlit) notches.push({ p: [pHemSide[0], len - 10], dir: [-1, 0], label: t.notches.slit });

    return buildPiece(state, {
      id: isFront ? 'tshirt_front' : 'tshirt_back',
      name: isFront ? t.pieceNames.front : t.pieceNames.back,
      pdfName: isFront ? 'Front Bodice' : 'Back Bodice',
      cutLabel: cfOnFold ? t.cutLabels.fold1 : t.cutLabels.pair2,
      pdfCutLabel: cfOnFold ? '1x on fold' : '2x mirrored',
      cutQty: cfOnFold ? 1 : 2,
      onFold: cfOnFold,
      note: `${t.fabrics[state.fabric].name} · ${ease >= 0 ? '+' : ''}${ease} cm`,
      segments: [
        { type: 'seam', pts: neckPts },
        { type: 'seam', pts: [pNeckSide, pShoulder] },
        { type: 'seam', pts: armPts },
        { type: 'seam', pts: sidePts },
        { type: 'hem', pts: [pHemSide, pHemCenter] },
        { type: cfOnFold ? 'fold' : 'seam', pts: centerBackPts },
      ],
      grainline: [[chestQ * 0.42, armholeD + 2], [chestQ * 0.42, len - 6]],
      foldEdge: cfOnFold ? [[0, neckD + 2], [0, len - 2]] : null,
      darts,
      notches,
      dims: [
        { a: [0, len - 3], b: [pHemSide[0], len - 3], label: `${pHemSide[0].toFixed(1)} cm` },
        { a: [3, 0], b: [3, len], label: `${len.toFixed(0)} cm` },
      ],
    });
  }

  const isPuff = state.opts.sleeveFinish === 'puff';
  const hasCuffs = state.opts.sleeveFinish === 'cuffs';
  const rawSleeveLen = state.opts.sleeveStyle === 'short' ? Math.min(24, m.sleeveLength * 0.38)
    : (state.opts.sleeveStyle === 'threequarter' ? m.sleeveLength * 0.72 : m.sleeveLength);
  const sleeveLen = Math.max(14, rawSleeveLen - (hasCuffs ? 4.5 : 0));
  const capH = armholeD * 0.52 + (isPuff ? 4.5 : 0);
  const bicepHalf = (m.bust * 0.165) + (state.opts.fit === 'oversized' ? 4.5 : 2.0) + p.bicepAdj / 2 + (isPuff ? 4.0 : 0);
  const wristHalf = state.opts.sleeveStyle === 'short' ? bicepHalf * (isPuff ? 0.82 : 0.88)
    : (state.opts.sleeveStyle === 'threequarter' ? bicepHalf * 0.72 : Math.max(10.5, bicepHalf * 0.58));

  const sLeft: Pt = [-bicepHalf, capH], sTop: Pt = [0, 0], sRight: Pt = [bicepHalf, capH];
  const sHemRight: Pt = [wristHalf, sleeveLen], sHemLeft: Pt = [-wristHalf, sleeveLen];
  const capLeft = sampleCubic(sLeft, [-bicepHalf * 0.55, capH * (isPuff ? 0.55 : 0.95)], [-bicepHalf * (isPuff ? 0.62 : 0.38), 0.2], sTop, 16);
  const capRight = sampleCubic(sTop, [bicepHalf * (isPuff ? 0.62 : 0.42), 0.2], [bicepHalf * 0.52, capH * (isPuff ? 0.55 : 0.9)], sRight, 16);

  const sleevePiece = buildPiece(state, {
    id: 'tshirt_sleeve',
    name: t.pieceNames.sleeve,
    pdfName: isPuff ? 'Puff Sleeve' : 'Sleeve',
    cutLabel: t.cutLabels.pair2,
    pdfCutLabel: '2x mirrored',
    cutQty: 2,
    onFold: false,
    note: isPuff
      ? (state.lang === 'ar' ? 'زمّ رأس الكم بين العلامات للحصول على نفخة متناسقة.' : 'Armkugel zwischen den Markierungen für Puff-Effekt einkräuseln.')
      : (state.lang === 'ar' ? 'طابق علامة الكتف العليا مع خط خياطة الكتف.' : 'Schulter-Passzeichen an der Schulternaht ausrichten.'),
    segments: [
      { type: 'seam', pts: capLeft },
      { type: 'seam', pts: capRight },
      { type: 'seam', pts: [sRight, sHemRight] },
      { type: hasCuffs ? 'seam' : 'hem', pts: [sHemRight, sHemLeft] },
      { type: 'seam', pts: [sHemLeft, sLeft] },
    ],
    grainline: [[0, capH * 0.45], [0, sleeveLen - 3]],
    notches: [
      { p: sTop, dir: [0, 1], label: t.notches.shoulder },
      { p: capRight[Math.floor(capRight.length * 0.65)], dir: [-1, 0.3], label: t.notches.front },
    ],
    dims: [{ a: [-wristHalf, sleeveLen - 2], b: [wristHalf, sleeveLen - 2], label: `${(wristHalf * 2).toFixed(1)} cm` }],
  });

  const approxNeckHalf = Math.hypot(neckW, frontNeckD) * 1.12 + Math.hypot(neckW, backNeckD) * 1.08;
  const pieces = [makeBodice(true), makeBodice(false), sleevePiece];

  if (state.opts.collar === 'standard') {
    const bandHalf = approxNeckHalf * 0.85, bandH = 4.2;
    pieces.push(buildPiece(state, {
      id: 'tshirt_neckband',
      name: t.pieceNames.neckband,
      pdfName: 'Neckband',
      cutLabel: t.cutLabels.ribFold,
      pdfCutLabel: '1x on fold',
      cutQty: 1,
      onFold: true,
      note: state.lang === 'ar' ? 'يُخاط حول فتحة الرقبة مع شد خفيف 15%.' : 'Mit ca. 15 % Dehnung an den Ausschnitt nähen.',
      segments: [
        { type: 'seam', pts: [[0, 0], [bandHalf, 0]] },
        { type: 'seam', pts: [[bandHalf, 0], [bandHalf, bandH]] },
        { type: 'seam', pts: [[bandHalf, bandH], [0, bandH]] },
        { type: 'fold', pts: [[0, bandH], [0, 0]] },
      ],
      grainline: [[bandHalf * 0.25, bandH / 2], [bandHalf * 0.75, bandH / 2]],
      foldEdge: [[0, 0.4], [0, bandH - 0.4]],
    }));
  }

  return [...pieces, ...buildAddonPieces(state, {
    hasSleeves: true, supportsCollar: true, neckHalf: approxNeckHalf, placketLength: len - frontNeckD, wristHalf,
  })];
}

export function generateSkirt(state: any) {
  const t = I18N[state.lang], m = state.m, p = state.posture;
  const pg = state.photoGeo || null;
  const highStretch = isHighStretch(state);
  const len = m.skirtLength;
  const hipDepth =
    pg?.waistPosition === 'high' || pg?.waistPosition === 'empire' ? 23
      : pg?.waistPosition === 'low' ? 16
        : 20;
  const isElastic = state.opts.waistband === 'elastic';
  const hasPleats = state.opts.hemDetail === 'pleats';
  const isPencil = state.opts.skirtStyle === 'pencil' || pg?.skirtStyle === 'pencil';
  const rawSlitLen = Number(pg?.slitLengthCm) > 0
    ? Number(pg.slitLengthCm)
    : (state.opts.hemDetail === 'slit' ? 18 : (isPencil ? 17 : 0));
  const slitLen = rawSlitLen > 0 ? Math.min(Math.max(8, len - 10), rawSlitLen) : 0;
  const hasSlit = slitLen > 0;
  const slitPos: 'back' | 'side' | 'front' = pg?.slitPosition === 'side' || pg?.slitPosition === 'front' ? pg.slitPosition : 'back';
  const hasPlacket = state.opts.placket === 'buttonPlacket';
  const easeHip = getEffectiveEase(state, 4);
  const pleatExtra = hasPleats ? 6.0 : 0;
  const dartIntake = isElastic || hasPleats || highStretch ? 0 : 2.5;

  const waistQ = (isElastic ? (m.hip + easeHip + 2) / 4 : (m.waist + Math.max(0, easeHip - 1)) / 4 + dartIntake) + pleatExtra;
  const hipQ = (m.hip + easeHip) / 4 + pleatExtra * 0.65;
  const flare = state.opts.skirtStyle === 'pencil' ? -2.5 : (state.opts.skirtStyle === 'flared' ? 14 : 6.5);
  const hemQ = Math.max(hipQ * 0.78, hipQ + flare);

  function makePanel(isFront: boolean) {
    const dartW = isElastic || hasPleats || highStretch ? 0 : (isFront ? 2.2 : 2.8);
    const dartL = isFront ? 10 : 13;
    const onFold = isFront
      ? (!hasPlacket && !(hasSlit && slitPos === 'front'))
      : (isElastic && p.swayback === 0 && !(hasSlit && slitPos === 'back'));
    const swayDrop = (!isFront && p.swayback > 0) ? p.swayback * 0.65 : 0;

    const pWaistC: Pt = [0, (isFront ? 1.2 : 1.5) + swayDrop];
    const pWaistS: Pt = [waistQ, 0], pHipS: Pt = [hipQ, hipDepth];
    const pHemS: Pt = [hemQ, len - (flare > 0 ? 1.0 : 0)], pHemC: Pt = [0, len];

    const waistPts = sampleQuad(pWaistC, [waistQ * 0.55, pWaistC[1]], pWaistS, 12);
    const sideUpper = sampleQuad(pWaistS, [hipQ, hipDepth * 0.45], pHipS, 10);
    const hemPts = sampleQuad(pHemS, [hemQ * 0.5, len], pHemC, 12);
    const darts: Pt[][] = [];
    if (dartW > 0) {
      const dx = waistQ * 0.42;
      darts.push([[dx - dartW / 2, 0.8], [dx, dartL], [dx + dartW / 2, 0.6]]);
    }
    const notches: any[] = [{ p: pHipS, dir: [-1, 0], label: t.notches.hip }];
    if (hasPleats && isFront) {
      notches.push({ p: [waistQ * 0.35, 1.0], dir: [0, 1], label: t.notches.pleat });
      notches.push({ p: [waistQ * 0.58, 0.7], dir: [0, 1], label: t.notches.pleat });
    }
    if (hasSlit) {
      if (slitPos === 'back' && !isFront) notches.push({ p: [0, len - slitLen], dir: [1, 0], label: t.notches.slit });
      else if (slitPos === 'front' && isFront) notches.push({ p: [0, len - slitLen], dir: [1, 0], label: t.notches.slit });
      else if (slitPos === 'side') notches.push({ p: [hemQ, len - slitLen], dir: [-1, 0], label: t.notches.slit });
    }

    return buildPiece(state, {
      id: isFront ? 'skirt_front' : 'skirt_back',
      name: isFront ? t.pieceNames.skirtFront : t.pieceNames.skirtBack,
      pdfName: isFront ? 'Skirt Front' : 'Skirt Back',
      cutLabel: onFold ? t.cutLabels.fold1 : (isElastic ? t.cutLabels.pair2 : t.cutLabels.pairZip),
      pdfCutLabel: onFold ? '1x on fold' : '2x mirrored',
      cutQty: onFold ? 1 : 2,
      onFold,
      note: hasPleats
        ? (state.lang === 'ar' ? 'اطوِ الكسرات عند العلامات العليا قبل تركيب الحزام.' : 'Falten an den Markierungen legen und heften.')
        : (state.lang === 'ar' ? 'طابق علامات الورك عند خياطة الجوانب.' : 'Hüft-Passzeichen an der Seitennaht ausrichten.'),
      segments: [
        { type: 'seam', pts: waistPts },
        { type: 'seam', pts: sideUpper },
        { type: 'seam', pts: [pHipS, pHemS] },
        { type: 'hem', pts: hemPts },
        { type: onFold ? 'fold' : 'seam', pts: [pHemC, pWaistC] },
      ],
      grainline: [[hipQ * 0.45, hipDepth - 2], [hipQ * 0.45, len - 7]],
      foldEdge: onFold ? [[0, 3], [0, len - 3]] : null,
      notches,
      darts,
      dims: [
        { a: [0, len - 3], b: [hemQ, len - 3], label: `${hemQ.toFixed(1)} cm` },
        { a: [3, 1.5], b: [3, len], label: `${len.toFixed(0)} cm` },
      ],
    });
  }

  const bandLen = (isElastic ? m.hip + 8 : m.waist + 5) / 2;
  const finishedBandW = Number(pg?.waistbandWidthCm) > 0 ? Math.max(2, Math.min(12, Number(pg.waistbandWidthCm))) : 4.0;
  const bandH = finishedBandW * 2;
  const waistband = buildPiece(state, {
    id: 'skirt_band',
    name: isElastic ? t.pieceNames.elasticBand : t.pieceNames.waistband,
    pdfName: isElastic ? 'Elastic Waistband' : 'Waistband',
    cutLabel: t.cutLabels.fold1,
    pdfCutLabel: '1x on fold',
    cutQty: 1,
    onFold: true,
    note: isElastic
      ? (state.lang === 'ar' ? 'مرّر الشريط المطاطي داخل الحزام.' : 'Gummiband in den Tunnel einziehen.')
      : (state.lang === 'ar' ? `يُقوى بالفازلين ويُطوى طولياً (${finishedBandW.toFixed(1)} سم جاهز).` : `Mit Vlieseline verstärken (${finishedBandW.toFixed(1)} cm fertig).`),
    segments: [
      { type: 'seam', pts: [[0, 0], [bandLen, 0]] },
      { type: 'seam', pts: [[bandLen, 0], [bandLen, bandH]] },
      { type: 'seam', pts: [[bandLen, bandH], [0, bandH]] },
      { type: 'fold', pts: [[0, bandH], [0, 0]] },
    ],
    grainline: [[bandLen * 0.25, bandH / 2], [bandLen * 0.75, bandH / 2]],
    foldEdge: [[0, 0.8], [0, bandH - 0.8]],
  });

  return [makePanel(true), makePanel(false), waistband, ...buildAddonPieces(state, { hasSleeves: false, supportsCollar: false, placketLength: len })];
}

export function generatePants(state: any) {
  const t = I18N[state.lang], m = state.m, p = state.posture;
  const pg = state.photoGeo || null;
  const highStretch = isHighStretch(state);
  const riseAdj =
    pg?.waistPosition === 'high' || pg?.waistPosition === 'empire' ? 3.5
      : pg?.waistPosition === 'low' ? -3.0
        : (state.opts.riseStyle === 'high' ? 3.5 : 0);
  const rise = Math.max(16, m.rise + riseAdj);
  const totalLen = rise + m.inseam;
  const kneeY = rise + m.inseam * 0.44, hipY = rise * 0.72;
  const baseEase = state.opts.pantsFit === 'slim' ? 2 : (state.opts.pantsFit === 'wide' ? 9 : 4.5);
  const legEase = getEffectiveEase(state, baseEase);
  const hemHalfBase = state.opts.pantsFit === 'slim' ? 9.5 : (state.opts.pantsFit === 'wide' ? 15.5 : 12);
  const hasPleats = state.opts.hemDetail === 'pleats';
  const hasSlit = state.opts.hemDetail === 'slit';
  const pleatExtra = hasPleats ? 4.5 : 0;

  const fHipHalf = (m.hip + legEase) / 8 + pleatExtra * 0.35;
  const fCrotchExt = m.hip * 0.048;
  const fWaistW = (m.waist + 2) / 4 + (highStretch ? 0 : 2.0) + pleatExtra;
  const fKneeHalf = hemHalfBase + (state.opts.pantsFit === 'wide' ? 0.5 : 2.2);

  const fWaistIn: Pt = [-fHipHalf + 1.2, 1.0], fWaistOut: Pt = [fWaistIn[0] + fWaistW, 0];
  const fKneeOut: Pt = [fKneeHalf, kneeY], fHemOut: Pt = [hemHalfBase, totalLen];
  const fHemIn: Pt = [-hemHalfBase, totalLen], fKneeIn: Pt = [-fKneeHalf, kneeY];
  const fCrotchTip: Pt = [-fHipHalf - fCrotchExt, rise], fCrotchMid: Pt = [-fHipHalf, hipY];

  const fCrotchCurve = sampleCubic(fCrotchTip, [-fHipHalf - fCrotchExt * 0.25, rise], [-fHipHalf, rise - 3.5], fCrotchMid, 14);
  const fInseam = sampleQuad(fHemIn, fKneeIn, fCrotchTip, 14);
  const fOutseam = sampleCubic(fWaistOut, [fHipHalf + 2.2, hipY * 0.7], [fKneeHalf + 1.2, kneeY * 0.85], fKneeOut, 14);

  const fNotches: any[] = [
    { p: fKneeOut, dir: [-1, 0], label: t.notches.knee },
    { p: fKneeIn, dir: [1, 0], label: t.notches.knee },
  ];
  if (hasSlit) fNotches.push({ p: [hemHalfBase, totalLen - 12], dir: [-1, 0], label: t.notches.slit });

  const frontLeg = buildPiece(state, {
    id: 'pants_front',
    name: t.pieceNames.pantsFront,
    pdfName: 'Pants Front',
    cutLabel: t.cutLabels.pair2,
    pdfCutLabel: '2x mirrored',
    cutQty: 2,
    onFold: false,
    note: state.lang === 'ar' ? 'طابق علامات الركبة مع القطعة الخلفية.' : 'Knie-Passzeichen mit Hinterhose aufeinanderlegen.',
    segments: [
      { type: 'seam', pts: [fWaistIn, fWaistOut] },
      { type: 'seam', pts: fOutseam },
      { type: 'seam', pts: [fKneeOut, fHemOut] },
      { type: 'hem', pts: [fHemOut, fHemIn] },
      { type: 'seam', pts: fInseam },
      { type: 'seam', pts: fCrotchCurve },
      { type: 'seam', pts: [fCrotchMid, fWaistIn] },
    ],
    grainline: [[0, rise + 3], [0, totalLen - 8]],
    notches: fNotches,
    darts: hasPleats || highStretch ? [] : [[[-0.8, 0.7], [0, 10], [0.8, 0.6]]],
    dims: [
      { a: [-hemHalfBase, totalLen - 3], b: [hemHalfBase, totalLen - 3], label: `${(hemHalfBase * 2).toFixed(1)} cm` },
      { a: [fWaistOut[0] - 2, 0], b: [fWaistOut[0] - 2, totalLen], label: `${totalLen.toFixed(0)} cm` },
    ],
  });

  const bHipHalf = (m.hip + legEase + 4) / 8, bCrotchExt = m.hip * 0.088;
  const bWaistW = (m.waist + 2) / 4 + (highStretch ? 0 : 3.0), bKneeHalf = fKneeHalf + 1.5, bHemHalf = hemHalfBase + 1.2;
  const bWaistIn: Pt = [-bHipHalf + 3.2, -2.5 + p.swayback * 0.5], bWaistOut: Pt = [bWaistIn[0] + bWaistW, 0.5];
  const bKneeOut: Pt = [bKneeHalf, kneeY], bHemOut: Pt = [bHemHalf, totalLen];
  const bHemIn: Pt = [-bHemHalf, totalLen], bKneeIn: Pt = [-bKneeHalf, kneeY];
  const bCrotchTip: Pt = [-bHipHalf - bCrotchExt, rise + 1.0], bCrotchMid: Pt = [-bHipHalf + 0.5, hipY];

  const bCrotchCurve = sampleCubic(bCrotchTip, [-bHipHalf - bCrotchExt * 0.25, rise + 0.8], [-bHipHalf - 0.5, rise - 4.5], bCrotchMid, 16);
  const bInseam = sampleQuad(bHemIn, bKneeIn, bCrotchTip, 14);
  const bOutseam = sampleCubic(bWaistOut, [bHipHalf + 3.0, hipY * 0.75], [bKneeHalf + 1.5, kneeY * 0.85], bKneeOut, 14);

  const backLeg = buildPiece(state, {
    id: 'pants_back',
    name: t.pieceNames.pantsBack,
    pdfName: 'Pants Back',
    cutLabel: t.cutLabels.pair2,
    pdfCutLabel: '2x mirrored',
    cutQty: 2,
    onFold: false,
    note: state.lang === 'ar' ? 'منتصف الخلف مرتفع لراحة الجلوس.' : 'Erhöhte hintere Mitte für optimalen Sitz.',
    segments: [
      { type: 'seam', pts: [bWaistIn, bWaistOut] },
      { type: 'seam', pts: bOutseam },
      { type: 'seam', pts: [bKneeOut, bHemOut] },
      { type: 'hem', pts: [bHemOut, bHemIn] },
      { type: 'seam', pts: bInseam },
      { type: 'seam', pts: bCrotchCurve },
      { type: 'seam', pts: [bCrotchMid, bWaistIn] },
    ],
    grainline: [[0, rise + 3], [0, totalLen - 8]],
    notches: [
      { p: bKneeOut, dir: [-1, 0], label: t.notches.knee },
      { p: bKneeIn, dir: [1, 0], label: t.notches.knee },
    ],
    darts: highStretch ? [] : [[[0.5, -1.2 + p.swayback * 0.3], [1.2, 12], [3.2, -0.6]]],
    dims: [{ a: [-bHemHalf, totalLen - 3], b: [bHemHalf, totalLen - 3], label: `${(bHemHalf * 2).toFixed(1)} cm` }],
  });

  const bandHalf = (m.waist + 6) / 2;
  const finishedBandW = Number(pg?.waistbandWidthCm) > 0 ? Math.max(2, Math.min(12, Number(pg.waistbandWidthCm))) : 4.0;
  const bandH = finishedBandW * 2;
  const waistband = buildPiece(state, {
    id: 'pants_band',
    name: t.pieceNames.pantsBand,
    pdfName: 'Pants Waistband',
    cutLabel: t.cutLabels.fold1,
    pdfCutLabel: '1x on fold',
    cutQty: 1,
    onFold: true,
    note: state.lang === 'ar' ? `يُقوى بالفازلين ويُطوى طولياً (${finishedBandW.toFixed(1)} سم جاهز).` : `Mit Einlage verstärken (${finishedBandW.toFixed(1)} cm fertig).`,
    segments: [
      { type: 'seam', pts: [[0, 0], [bandHalf, 0]] },
      { type: 'seam', pts: [[bandHalf, 0], [bandHalf, bandH]] },
      { type: 'seam', pts: [[bandHalf, bandH], [0, bandH]] },
      { type: 'fold', pts: [[0, bandH], [0, 0]] },
    ],
    grainline: [[bandHalf * 0.25, bandH / 2], [bandHalf * 0.75, bandH / 2]],
    foldEdge: [[0, 0.8], [0, bandH - 0.8]],
  });

  return [frontLeg, backLeg, waistband, ...buildAddonPieces(state, { hasSleeves: false, supportsCollar: false })];
}

export function generateDress(state: any) {
  const t = I18N[state.lang], m = state.m, p = state.posture;
  const pg = state.photoGeo || null;
  const highStretch = isHighStretch(state);
  const easeBust = getEffectiveEase(state, 6);
  const easeWaist = getEffectiveEase(state, 3);
  const easeHip = getEffectiveEase(state, 5);
  const waistMult =
    pg?.waistPosition === 'empire' ? 0.72
      : pg?.waistPosition === 'high' ? 0.88
        : pg?.waistPosition === 'low' ? 1.12
          : 1.0;
  const bodiceLen = m.backLength * waistMult;
  const skirtLen = Math.max(35, m.dressLength - bodiceLen);
  const chestQBase = (m.bust + easeBust) / 4;
  const skipBodiceDart = highStretch && pg?.bodiceStyle !== 'corset';
  const waistQ = (m.waist + easeWaist) / 4 + (skipBodiceDart ? 0 : 2.5);
  const hipQ = (m.hip + easeHip) / 4;
  const halfShoulder = m.shoulder / 2;
  const neckW = Number(pg?.necklineWidthCm) > 0
    ? Math.max(5.5, Math.min(halfShoulder - 2, Number(pg.necklineWidthCm) / 2))
    : m.bust * 0.08 + 1.0;
  const armholeD = m.bust * 0.185 + 2.2 + p.bicepAdj * 0.25;
  const shoulderDrop = 3.0 + p.shoulderSlope;
  const hasPlacket = state.opts.placket === 'buttonPlacket';
  const hasPleats = state.opts.hemDetail === 'pleats';
  const isPencilDress = state.opts.dressSkirt === 'pencil' || pg?.skirtStyle === 'pencil';
  const rawSlitLen = Number(pg?.slitLengthCm) > 0
    ? Number(pg.slitLengthCm)
    : (state.opts.hemDetail === 'slit' ? 22 : (isPencilDress ? 17 : 0));
  const slitLen = rawSlitLen > 0 ? Math.min(Math.max(8, skirtLen - 12), rawSlitLen) : 0;
  const hasSlit = slitLen > 0;
  const slitPos: 'back' | 'side' | 'front' = pg?.slitPosition === 'side' || pg?.slitPosition === 'front' ? pg.slitPosition : 'back';
  const gatherMult = pg?.gatherRatio && pg.gatherRatio > 1.05 ? Math.min(2.4, pg.gatherRatio) : 1.0;

  function makeBodice(isFront: boolean) {
    const defaultFrontNeckD = state.opts.dressNeck === 'vneck' ? 16 : (state.opts.dressNeck === 'square' ? 12 : 9);
    const neckD = isFront
      ? (pg?.necklineDepthCm ? Math.min(bodiceLen - 5, Math.max(5, pg.necklineDepthCm)) : defaultFrontNeckD)
      : (pg?.backNeckDepthCm ? Math.min(bodiceLen - 5, Math.max(2, pg.backNeckDepthCm)) : 2.8);
    const isWrap = isFront && pg?.bodiceStyle === 'wrap';
    const isCorset = pg?.bodiceStyle === 'corset';
    const wrapOverlap = isWrap ? Math.round(chestQBase * 0.36) : 0;
    const fbaExtra = isFront ? p.fba / 2 : 0;
    const chestQ = chestQBase + fbaExtra;
    const onFold = isFront ? (!hasPlacket && !isWrap) : false;
    const bLen = bodiceLen + (isFront ? fbaExtra * 0.35 : -p.swayback * 0.5);

    const pNeckC: Pt = [-wrapOverlap, isWrap ? bLen * 0.92 : neckD];
    const pNeckS: Pt = [neckW, 0], pShoulder: Pt = [halfShoulder, shoulderDrop];
    const pArmB: Pt = [chestQ, armholeD], pWaistS: Pt = [waistQ, bLen], pWaistC: Pt = [-wrapOverlap, bLen];

    let neckPts: Pt[];
    if (isWrap) neckPts = sampleQuad(pNeckC, [neckW * 0.25, bLen * 0.45], pNeckS, 14);
    else if (isFront && (pg?.neckline === 'sweetheart')) {
      neckPts = sampleCubic(
        pNeckC,
        [neckW * 0.45, neckD - 5.5],
        [neckW * 0.88, neckD - 4.5],
        pNeckS,
        16,
      );
    } else if (isFront && state.opts.dressNeck === 'vneck') neckPts = [pNeckC, pNeckS];
    else if (isFront && state.opts.dressNeck === 'square') neckPts = [pNeckC, [neckW, neckD], pNeckS];
    else neckPts = sampleCubic(pNeckC, [neckW * 0.55, neckD], [neckW, neckD * 0.4], pNeckS, 14);
    const armPts = sampleCubic(pShoulder, [halfShoulder - (isFront ? 1.5 : 0.6), armholeD * 0.58], [chestQ - 3.2, armholeD], pArmB, 16);

    const dartX = waistQ * 0.44;
    const darts: Pt[][] = skipBodiceDart ? [] : [[[dartX - 1.25, bLen], [dartX, armholeD + 4], [dartX + 1.25, bLen]]];
    if (isCorset) {
      const dartX2 = waistQ * 0.72;
      darts.push([[dartX2 - 1.0, bLen], [dartX2, armholeD + 5], [dartX2 + 1.0, bLen]]);
    }
    if (isFront && p.fba >= 1.5) {
      const dy = armholeD + 5.5, dw = p.fba * 0.45;
      darts.push([[chestQ - 0.5, dy - dw / 2], [chestQ * 0.55, dy + 1], [chestQ - 0.5, dy + dw / 2]]);
    }

    return buildPiece(state, {
      id: isFront ? 'dress_bodice_front' : 'dress_bodice_back',
      name: isFront ? t.pieceNames.bodiceFront : t.pieceNames.bodiceBack,
      pdfName: isFront ? 'Dress Bodice Front' : 'Dress Bodice Back',
      cutLabel: onFold ? t.cutLabels.fold1 : (isFront ? t.cutLabels.pair2 : t.cutLabels.pairZip),
      pdfCutLabel: onFold ? '1x on fold' : '2x mirrored',
      cutQty: onFold ? 1 : 2,
      onFold,
      note: isFront
        ? (state.lang === 'ar' ? 'أغلق البنسات واكوِها باتجاه المنتصف.' : 'Abnäher schließen und zur Mitte bügeln.')
        : (state.lang === 'ar' ? 'سحاب مخفي في منتصف الخلف.' : 'Nahtverdeckter Reißverschluss in der hinteren Mitte.'),
      segments: [
        { type: 'seam', pts: neckPts },
        { type: 'seam', pts: [pNeckS, pShoulder] },
        { type: 'seam', pts: armPts },
        { type: 'seam', pts: [pArmB, pWaistS] },
        { type: 'seam', pts: [pWaistS, pWaistC] },
        { type: onFold ? 'fold' : 'seam', pts: [pWaistC, pNeckC] },
      ],
      grainline: [[chestQ * 0.35, armholeD + 1], [chestQ * 0.35, bLen - 4]],
      foldEdge: onFold ? [[0, neckD + 1.5], [0, bLen - 1.5]] : null,
      darts,
      notches: [{ p: armPts[Math.floor(armPts.length * 0.6)], dir: [-1, 0], label: isFront ? t.notches.front : t.notches.back }],
      dims: [{ a: [3, 0], b: [3, bLen], label: `${bLen.toFixed(0)} cm` }],
    });
  }

  const flare = state.opts.dressSkirt === 'straight' ? 1.5 : (state.opts.dressSkirt === 'flared' ? 18 : 9);
  const pleatExtra = hasPleats ? 6.0 : 0;
  const gatherExtraW = ((m.waist + easeWaist) / 4) * (gatherMult - 1.0);
  const hemQ = hipQ + flare + pleatExtra * 0.7 + gatherExtraW * 1.15;
  const hipDepth = 20;

  function makeSkirt(isFront: boolean) {
    const trainExtra = !isFront && pg?.backTrainCm && pg.backTrainCm > 2 ? Math.min(85, pg.backTrainCm) : 0;
    const isMermaid = pg?.skirtStyle === 'mermaid';
    const isCircle = pg?.skirtStyle === 'circle';
    const wNoDart = (m.waist + easeWaist) / 4 + pleatExtra + gatherExtraW;
    const onFold = isFront ? (!hasPlacket && !(hasSlit && slitPos === 'front')) : false;

    if (isCircle) {
      const rInner = Math.max(10, ((m.waist + easeWaist) / 4) / (Math.PI / 2));
      const rOuter = rInner + skirtLen + trainExtra * 0.5;
      const arcInner: Pt[] = [];
      const arcOuter: Pt[] = [];
      for (let i = 0; i <= 14; i++) {
        const a = (i / 14) * (Math.PI / 2);
        arcInner.push([Math.sin(a) * rInner, Math.cos(a) * rInner]);
      }
      for (let i = 14; i >= 0; i--) {
        const a = (i / 14) * (Math.PI / 2);
        arcOuter.push([Math.sin(a) * rOuter, Math.cos(a) * rOuter]);
      }
      return buildPiece(state, {
        id: isFront ? 'dress_skirt_front' : 'dress_skirt_back',
        name: isFront ? 'أمام التنورة (كلوش دائري)' : 'خلف التنورة (كلوش دائري)',
        pdfName: isFront ? 'Circle Skirt Front' : 'Circle Skirt Back',
        cutLabel: onFold ? t.cutLabels.fold1 : t.cutLabels.pair2,
        pdfCutLabel: onFold ? '1x on fold' : '2x mirrored',
        cutQty: onFold ? 1 : 2,
        onFold,
        note: 'تنورة كلوش دائرية كاملة بخصر دائري.',
        segments: [
          { type: 'seam', pts: arcInner },
          { type: 'seam', pts: [arcInner[arcInner.length - 1], arcOuter[0]] },
          { type: 'hem', pts: arcOuter },
          { type: onFold ? 'fold' : 'seam', pts: [arcOuter[arcOuter.length - 1], arcInner[0]] },
        ],
        grainline: [[rInner * 0.5 + 8, rInner + 4], [rInner * 0.5 + 8, rOuter - 8]],
        foldEdge: onFold ? [[0, rInner + 2], [0, rOuter - 2]] : null,
        darts: [],
        notches: [],
        dims: [{ a: [2, rInner], b: [2, rOuter], label: `${skirtLen.toFixed(0)} cm` }],
      });
    }

    const pWC: Pt = [0, 1.0], pWS: Pt = [wNoDart, 0], pHS: Pt = [hipQ + pleatExtra * 0.5 + gatherExtraW, hipDepth];
    const hemFinal = isMermaid ? hipQ + 26 : hemQ;
    const pHemS: Pt = [hemFinal, skirtLen - (flare > 4 || isMermaid ? 1.4 : 0)], pHemC: Pt = [0, skirtLen + trainExtra];
    const waistPts = sampleQuad(pWC, [wNoDart * 0.55, 1.0], pWS, 12);
    const sideUpper = sampleQuad(pWS, [hipQ + pleatExtra * 0.5 + gatherExtraW, hipDepth * 0.45], pHS, 10);
    const sideLower: Pt[] = isMermaid
      ? sampleCubic(
          pHS,
          [hipQ * 0.86, skirtLen * 0.54],
          [hipQ * 0.92, skirtLen * 0.68],
          pHemS,
          16,
        )
      : [pHS, pHemS];
    const hemPts = sampleQuad(pHemS, [hemFinal * 0.45, skirtLen + trainExtra * 0.65], pHemC, 14);
    const notches: any[] = [{ p: pHS, dir: [-1, 0], label: t.notches.hip }];
    if (hasSlit) {
      if (slitPos === 'back' && !isFront) notches.push({ p: [0, skirtLen - slitLen], dir: [1, 0], label: t.notches.slit });
      else if (slitPos === 'front' && isFront) notches.push({ p: [0, skirtLen - slitLen], dir: [1, 0], label: t.notches.slit });
      else if (slitPos === 'side') notches.push({ p: [hemFinal, skirtLen - slitLen], dir: [-1, 0], label: t.notches.slit });
    }

    return buildPiece(state, {
      id: isFront ? 'dress_skirt_front' : 'dress_skirt_back',
      name: isMermaid ? (isFront ? 'أمام التنورة (سمكة)' : 'خلف التنورة (سمكة)') : (isFront ? t.pieceNames.skirtFront : t.pieceNames.skirtBack),
      pdfName: isFront ? 'Dress Skirt Front' : 'Dress Skirt Back',
      cutLabel: onFold ? t.cutLabels.fold1 : t.cutLabels.pair2,
      pdfCutLabel: onFold ? '1x on fold' : '2x mirrored',
      cutQty: onFold ? 1 : 2,
      onFold,
      note: isMermaid
        ? 'قصة سمكة (ميرميد) ضيقة عند الركبة وواسعة في الأسفل.'
        : (gatherMult > 1.05 ? `زمّ خط الخصر بنسبة ×${gatherMult.toFixed(1)} قبل التجميع مع الصدر.` : 'تُجمع مع خط خصر الصدر وتُطابق علامات الورك.'),
      segments: [
        { type: 'seam', pts: waistPts },
        { type: 'seam', pts: sideUpper },
        { type: 'seam', pts: sideLower },
        { type: 'hem', pts: hemPts },
        { type: onFold ? 'fold' : 'seam', pts: [pHemC, pWC] },
      ],
      grainline: [[hipQ * 0.42, hipDepth], [hipQ * 0.42, skirtLen - 8]],
      foldEdge: onFold ? [[0, 3], [0, skirtLen - 3]] : null,
      notches,
      dims: [
        { a: [0, skirtLen - 3], b: [hemQ, skirtLen - 3], label: `${hemQ.toFixed(1)} cm` },
        { a: [3, 1.5], b: [3, skirtLen], label: `${skirtLen.toFixed(0)} cm` },
      ],
    });
  }

  const pieces = [makeBodice(true), makeBodice(false), makeSkirt(true), makeSkirt(false)];
  const hasSleeves = state.opts.dressSleeve !== 'sleeveless';
  let wristH = 12;
  if (hasSleeves) {
    const isPuff = state.opts.sleeveFinish === 'puff';
    const hasCuffs = state.opts.sleeveFinish === 'cuffs';
    const rawLen = state.opts.dressSleeve === 'short' ? Math.min(24, m.sleeveLength * 0.38) : m.sleeveLength;
    const sLen = Math.max(14, rawLen - (hasCuffs ? 4.5 : 0));
    const capH = armholeD * 0.52 + (isPuff ? 4.5 : 0);
    const bicepH = m.bust * 0.16 + 2.0 + p.bicepAdj / 2 + (isPuff ? 4.0 : 0);
    wristH = state.opts.dressSleeve === 'short' ? bicepH * 0.88 : Math.max(10.5, bicepH * 0.58);
    const sL: Pt = [-bicepH, capH], sT: Pt = [0, 0], sR: Pt = [bicepH, capH], sHR: Pt = [wristH, sLen], sHL: Pt = [-wristH, sLen];
    const capL = sampleCubic(sL, [-bicepH * 0.55, capH * (isPuff ? 0.55 : 0.95)], [-bicepH * (isPuff ? 0.62 : 0.38), 0.2], sT, 16);
    const capR = sampleCubic(sT, [bicepH * (isPuff ? 0.62 : 0.42), 0.2], [bicepH * 0.52, capH * (isPuff ? 0.55 : 0.9)], sR, 16);
    pieces.push(buildPiece(state, {
      id: 'dress_sleeve',
      name: t.pieceNames.dressSleeve,
      pdfName: isPuff ? 'Dress Puff Sleeve' : 'Dress Sleeve',
      cutLabel: t.cutLabels.pair2,
      pdfCutLabel: '2x mirrored',
      cutQty: 2,
      onFold: false,
      note: state.lang === 'ar' ? 'يُركب في حردة الإبط مع مطابقة علامة الكتف.' : 'Ärmelkugel leicht einhalten und einsetzen.',
      segments: [
        { type: 'seam', pts: capL },
        { type: 'seam', pts: capR },
        { type: 'seam', pts: [sR, sHR] },
        { type: hasCuffs ? 'seam' : 'hem', pts: [sHR, sHL] },
        { type: 'seam', pts: [sHL, sL] },
      ],
      grainline: [[0, capH * 0.45], [0, sLen - 3]],
      notches: [{ p: sT, dir: [0, 1], label: t.notches.shoulder }],
      dims: [{ a: [-wristH, sLen - 2], b: [wristH, sLen - 2], label: `${(wristH * 2).toFixed(1)} cm` }],
    }));
  }

  const approxNeckHalf = Math.hypot(neckW, 9) * 1.12 + Math.hypot(neckW, 2.8) * 1.08;
  return [...pieces, ...buildAddonPieces(state, {
    hasSleeves, supportsCollar: true, neckHalf: approxNeckHalf, placketLength: m.dressLength - 10, wristHalf: wristH,
  })];
}

export function generateAbaya(state: any) {
  const t = I18N[state.lang], m = state.m, p = state.posture;
  const isOpen = state.opts.abayaFront === 'open';
  const sleeveType = state.opts.abayaSleeve;
  const hasBelt = state.opts.abayaBelt === 'beltYes';
  const hasSlit = state.opts.hemDetail === 'slit';
  const hasCuffs = state.opts.sleeveFinish === 'cuffs';

  const len = Math.max(m.dressLength, state.sizeGroup === 'kids' ? m.dressLength : Math.max(132, m.dressLength + 28));
  const easeBust = Math.max(12, getEffectiveEase(state, 18));
  const bodyQ = (m.bust + easeBust) / 4;
  const hemQ = Math.max((m.hip + easeBust) / 4 + 14, bodyQ + 14);
  const neckW = m.bust * 0.08 + 1.2;
  const halfShoulder = m.shoulder / 2 + 1.5;
  const shoulderDrop = 3.2 + p.shoulderSlope;
  const armholeD = m.bust * 0.21 + 4.5 + p.bicepAdj * 0.3;

  const pieces: any[] = [];

  if (sleeveType === 'kimono' || sleeveType === 'batwing') {
    const slExt = Math.min(48, m.sleeveLength * 0.72) - (hasCuffs ? 4.5 : 0);
    const cuffHalf = sleeveType === 'batwing' ? 18 : 14;
    const underarmY = sleeveType === 'batwing' ? armholeD + 22 : armholeD + 6;
    const totalTopX = halfShoulder + slExt;
    const sleeveDropY = shoulderDrop + slExt * 0.24;

    function makeKimonoPanel(isFront: boolean) {
      const neckD = isFront ? (isOpen ? 18 : 9.5) : 2.8;
      const onFold = !isFront || !isOpen;
      const pNC: Pt = [0, neckD], pNS: Pt = [neckW, 0];
      const pSleeveEndTop: Pt = [totalTopX, sleeveDropY];
      const pSleeveEndBot: Pt = [totalTopX - 2, sleeveDropY + cuffHalf];
      const pUnderarm: Pt = [bodyQ + 3, underarmY];
      const pHemS: Pt = [hemQ, len - 1.5], pHemC: Pt = [0, len];

      const neckPts = (isFront && isOpen)
        ? [pNC, pNS]
        : sampleCubic(pNC, [neckW * 0.55, neckD], [neckW, neckD * 0.4], pNS, 14);
      const underarmCurve = sampleCubic(
        pSleeveEndBot,
        [bodyQ + slExt * 0.45, sleeveDropY + cuffHalf + (sleeveType === 'batwing' ? 14 : 2)],
        [bodyQ + 5, underarmY - 6],
        pUnderarm,
        16,
      );
      const hemPts = sampleQuad(pHemS, [hemQ * 0.5, len], pHemC, 12);
      const notches: any[] = [];
      if (hasSlit) notches.push({ p: [hemQ - 1, len - 24], dir: [-1, 0], label: t.notches.slit });

      return buildPiece(state, {
        id: isFront ? 'abaya_front' : 'abaya_back',
        name: isFront ? t.pieceNames.abayaFront : t.pieceNames.abayaBack,
        pdfName: isFront ? 'Abaya Front' : 'Abaya Back',
        cutLabel: onFold ? t.cutLabels.fold1 : t.cutLabels.pair2,
        pdfCutLabel: onFold ? '1x on fold' : '2x mirrored',
        cutQty: onFold ? 1 : 2,
        onFold,
        note: sleeveType === 'batwing'
          ? (state.lang === 'ar' ? 'كم فراشة متصل بقصة فضفاضة ومريحة بدون حردة إبط.' : 'Weite Fledermausärmel direkt angeschnitten — kein Ärmeleinsetzen nötig.')
          : (state.lang === 'ar' ? 'كم كيمونو متصل؛ خِط خط الكتف والكم قطعة واحدة.' : 'Angeschnittener Kimonoärmel; Schulter- und obere Ärmelnaht in einem Zug schließen.'),
        segments: [
          { type: 'seam', role: 'neck', pts: neckPts },
          { type: 'seam', role: 'shoulder', pts: [pNS, pSleeveEndTop] },
          { type: hasCuffs ? 'seam' : 'hem', pts: [pSleeveEndTop, pSleeveEndBot] },
          { type: 'seam', role: 'side', pts: underarmCurve },
          { type: 'seam', role: 'side', pts: [pUnderarm, pHemS] },
          { type: 'hem', pts: hemPts },
          { type: onFold ? 'fold' : 'seam', pts: [pHemC, pNC] },
        ],
        grainline: [[bodyQ * 0.45, armholeD], [bodyQ * 0.45, len - 12]],
        foldEdge: onFold ? [[0, neckD + 2], [0, len - 3]] : null,
        notches,
        dims: [
          { a: [0, len - 4], b: [hemQ, len - 4], label: `${hemQ.toFixed(1)} cm` },
          { a: [4, 0], b: [4, len], label: `${len.toFixed(0)} cm` },
        ],
      });
    }
    pieces.push(makeKimonoPanel(true), makeKimonoPanel(false));
  } else {
    function makeClassicAbaya(isFront: boolean) {
      const neckD = isFront ? (isOpen ? 18 : 9) : 2.8;
      const onFold = !isFront || !isOpen;
      const pNC: Pt = [0, neckD], pNS: Pt = [neckW, 0], pSh: Pt = [halfShoulder, shoulderDrop];
      const pArmB: Pt = [bodyQ, armholeD], pHemS: Pt = [hemQ, len - 1.2], pHemC: Pt = [0, len];
      const neckPts = (isFront && isOpen) ? [pNC, pNS] : sampleCubic(pNC, [neckW * 0.55, neckD], [neckW, neckD * 0.4], pNS, 14);
      const armPts = sampleCubic(pSh, [halfShoulder - (isFront ? 1.4 : 0.6), armholeD * 0.58], [bodyQ - 3.5, armholeD], pArmB, 16);
      const hemPts = sampleQuad(pHemS, [hemQ * 0.5, len], pHemC, 12);
      return buildPiece(state, {
        id: isFront ? 'abaya_front' : 'abaya_back',
        name: isFront ? t.pieceNames.abayaFront : t.pieceNames.abayaBack,
        pdfName: isFront ? 'Abaya Front' : 'Abaya Back',
        cutLabel: onFold ? t.cutLabels.fold1 : t.cutLabels.pair2,
        pdfCutLabel: onFold ? '1x on fold' : '2x mirrored',
        cutQty: onFold ? 1 : 2,
        onFold,
        note: state.lang === 'ar' ? 'قصة عباية كلاسيكية مريحة بقصة A منساب.' : 'Klassische A-Linien-Abaya mit eingesetzten Ärmeln.',
        segments: [
          { type: 'seam', role: 'neck', pts: neckPts },
          { type: 'seam', role: 'shoulder', pts: [pNS, pSh] },
          { type: 'seam', role: 'armhole', pts: armPts },
          { type: 'seam', role: 'side', pts: [pArmB, pHemS] },
          { type: 'hem', pts: hemPts },
          { type: onFold ? 'fold' : 'seam', pts: [pHemC, pNC] },
        ],
        grainline: [[bodyQ * 0.45, armholeD], [bodyQ * 0.45, len - 10]],
        foldEdge: onFold ? [[0, neckD + 2], [0, len - 3]] : null,
        notches: [{ p: armPts[Math.floor(armPts.length * 0.6)], dir: [-1, 0], label: isFront ? t.notches.front : t.notches.back }],
        dims: [{ a: [4, 0], b: [4, len], label: `${len.toFixed(0)} cm` }],
      });
    }
    pieces.push(makeClassicAbaya(true), makeClassicAbaya(false));

    const sLen = Math.max(24, m.sleeveLength - (hasCuffs ? 4.5 : 0));
    const capH = armholeD * 0.50;
    const bicepH = m.bust * 0.175 + 3.2 + p.bicepAdj / 2;
    const wristH = Math.max(12, bicepH * 0.72);
    const sL: Pt = [-bicepH, capH], sT: Pt = [0, 0], sR: Pt = [bicepH, capH], sHR: Pt = [wristH, sLen], sHL: Pt = [-wristH, sLen];
    const capL = sampleCubic(sL, [-bicepH * 0.55, capH * 0.92], [-bicepH * 0.4, 0.2], sT, 16);
    const capR = sampleCubic(sT, [bicepH * 0.42, 0.2], [bicepH * 0.55, capH * 0.9], sR, 16);
    pieces.push(buildPiece(state, {
      id: 'abaya_sleeve',
      name: t.pieceNames.sleeve,
      pdfName: 'Abaya Sleeve',
      cutLabel: t.cutLabels.pair2,
      pdfCutLabel: '2x mirrored',
      cutQty: 2,
      onFold: false,
      note: state.lang === 'ar' ? 'كم واسع ومريح للعباية.' : 'Bequemer, fließender Abaya-Ärmel.',
      segments: [
        { type: 'seam', role: 'cap', pts: capL },
        { type: 'seam', role: 'cap', pts: capR },
        { type: 'seam', pts: [sR, sHR] },
        { type: hasCuffs ? 'seam' : 'hem', pts: [sHR, sHL] },
        { type: 'seam', pts: [sHL, sL] },
      ],
      grainline: [[0, capH * 0.45], [0, sLen - 4]],
      notches: [{ p: sT, dir: [0, 1], label: t.notches.shoulder }],
    }));
  }

  if (isOpen) {
    const fW = 7.0, fLen = len - 8;
    pieces.push(buildPiece(state, {
      id: 'abaya_facing',
      name: t.pieceNames.abayaFacing,
      pdfName: 'Front Facing',
      cutLabel: t.cutLabels.cut2Int,
      pdfCutLabel: '2x fabric + interfacing',
      cutQty: 2,
      onFold: false,
      note: state.lang === 'ar' ? 'تُقوى بالفازلين وتُثبت على الحافة الأمامية المفتوحة.' : 'Mit leichter Einlage verstärken und vordere Kante verstürzen.',
      segments: [
        { type: 'seam', pts: [[0, 0], [fW, 0]] },
        { type: 'seam', pts: [[fW, 0], [fW, fLen]] },
        { type: 'hem', pts: [[fW, fLen], [0, fLen]] },
        { type: 'seam', pts: [[0, fLen], [0, 0]] },
      ],
      grainline: [[fW / 2, 6], [fW / 2, fLen - 6]],
    }));
  }

  if (hasBelt) {
    const bHalf = Math.max(60, m.waist * 0.95), bH = 9.0;
    pieces.push(buildPiece(state, {
      id: 'abaya_belt',
      name: t.pieceNames.abayaBelt,
      pdfName: 'Tie Belt',
      cutLabel: t.cutLabels.fold1,
      pdfCutLabel: '1x on fold',
      cutQty: 1,
      onFold: true,
      note: state.lang === 'ar' ? 'يُطوى طولياً ويُخاط ويُقلب (عرض جاهز 4.5 سم).' : 'Längs falten, schließen und wenden (4,5 cm fertig).',
      segments: [
        { type: 'seam', pts: [[0, 0], [bHalf, 0]] },
        { type: 'seam', pts: [[bHalf, 0], [bHalf, bH]] },
        { type: 'seam', pts: [[bHalf, bH], [0, bH]] },
        { type: 'fold', pts: [[0, bH], [0, 0]] },
      ],
      grainline: [[bHalf * 0.25, bH / 2], [bHalf * 0.75, bH / 2]],
      foldEdge: [[0, 0.8], [0, bH - 0.8]],
      dims: [{ a: [0, bH - 1.5], b: [bHalf, bH - 1.5], label: `${(bHalf * 2).toFixed(0)} cm` }],
    }));
  }

  return [...pieces, ...buildAddonPieces(state, { hasSleeves: true, supportsCollar: false, wristHalf: sleeveType === 'batwing' ? 16 : 13 })];
}

export function generateShirt(state: any) {
  const t = I18N[state.lang], m = state.m, p = state.posture;
  const baseEase = ({ slim: 6, regular: 12, oversized: 20 } as any)[state.opts.fit];
  const ease = getEffectiveEase(state, baseEase);
  const chestQBase = (m.bust + ease) / 4;
  const waistQ = (m.waist + ease + 4) / 4;
  const hipQ = (m.hip + ease) / 4;
  const halfShoulder = m.shoulder / 2 + 0.8;
  const len = m.topLength + 4;
  const neckW = m.bust * 0.08 + 0.6;
  const frontNeckD = 8.2, backNeckD = 2.6;
  const shoulderDrop = 3.2 + p.shoulderSlope;
  const armholeD = m.bust * 0.195 + 2.6 + p.bicepAdj * 0.25;
  const yokeY = Math.min(12.0, armholeD * 0.52);
  const waistY = len * 0.60;
  const hasPleat = state.opts.shirtBack === 'boxPleat';
  const hasCuffs = state.opts.sleeveFinish === 'cuffs';
  const hasSlit = state.opts.hemDetail === 'slit';

  const ext = 2.5;
  const fChestQ = chestQBase + p.fba / 2;
  const fNC: Pt = [-ext, frontNeckD], fNS: Pt = [neckW, 0], fSh: Pt = [halfShoulder, shoulderDrop];
  const fArmB: Pt = [fChestQ, armholeD], fWaist: Pt = [Math.min(fChestQ, waistQ), waistY];
  const fHemS: Pt = [Math.max(fChestQ, hipQ), len - 3.5], fHemC: Pt = [-ext, len];
  const fNeckPts = sampleCubic([0, frontNeckD], [neckW * 0.55, frontNeckD], [neckW, frontNeckD * 0.45], fNS, 14);
  const fArmPts = sampleCubic(fSh, [halfShoulder - 1.5, armholeD * 0.58], [fChestQ - 3.2, armholeD], fArmB, 16);
  const fSidePts = sampleQuad(fArmB, fWaist, fHemS, 12);
  const fHemPts = sampleQuad(fHemS, [fHemS[0] * 0.45, len], fHemC, 12);

  const shirtFront = buildPiece(state, {
    id: 'shirt_front',
    name: t.pieceNames.shirtFront,
    pdfName: 'Shirt Front',
    cutLabel: t.cutLabels.pair2,
    pdfCutLabel: '2x mirrored',
    cutQty: 2,
    onFold: false,
    note: state.lang === 'ar' ? 'يشمل زيادة 2.5 سم لتركيب الأزرار والعراوي مع ذيل مقوس أنيق.' : 'Inkl. 2,5 cm Knopfleisten-Übertritt und abgerundetem Hemdsaum.',
    segments: [
      { type: 'seam', pts: [fNC, [0, frontNeckD]] },
      { type: 'seam', role: 'neck', pts: fNeckPts },
      { type: 'seam', role: 'shoulder', pts: [fNS, fSh] },
      { type: 'seam', role: 'armhole', pts: fArmPts },
      { type: 'seam', role: 'side', pts: fSidePts },
      { type: 'hem', pts: fHemPts },
      { type: 'seam', pts: [fHemC, fNC] },
    ],
    grainline: [[fChestQ * 0.42, armholeD + 2], [fChestQ * 0.42, len - 8]],
    notches: [
      { p: fArmPts[Math.floor(fArmPts.length * 0.6)], dir: [-1, 0], label: t.notches.front },
      ...(hasSlit ? [{ p: [fHemS[0], len - 11], dir: [-1, 0], label: t.notches.slit }] : []),
    ],
    darts: p.fba >= 1.5 ? [[[fChestQ - 0.5, armholeD + 5], [fChestQ * 0.55, armholeD + 6.5], [fChestQ - 0.5, armholeD + 5 + p.fba * 0.45]]] : [],
    dims: [{ a: [3, 0], b: [3, len], label: `${len.toFixed(0)} cm` }],
  });

  const yArmPt: Pt = [halfShoulder - 0.3, yokeY];
  const yNeckPts = sampleCubic([0, backNeckD], [neckW * 0.55, backNeckD], [neckW, backNeckD * 0.45], [neckW, 0], 14);
  const yUpperArm = sampleQuad([halfShoulder, shoulderDrop], [halfShoulder - 0.2, (shoulderDrop + yokeY) / 2], yArmPt, 8);
  const shirtYoke = buildPiece(state, {
    id: 'shirt_yoke',
    name: t.pieceNames.shirtYoke,
    pdfName: 'Back Yoke',
    cutLabel: t.cutLabels.fold2,
    pdfCutLabel: '2x on fold',
    cutQty: 2,
    onFold: true,
    note: state.lang === 'ar' ? 'تُقص قطعتان لتغليف خياطة الكتف والظهر بنظافة (طريقة البوريتو).' : '2× im Bruch zuschneiden für sauber verstürzte Schulternähte (Burrito-Methode).',
    segments: [
      { type: 'seam', role: 'neck', pts: yNeckPts },
      { type: 'seam', role: 'shoulder', pts: [[neckW, 0], [halfShoulder, shoulderDrop]] },
      { type: 'seam', role: 'armhole', pts: yUpperArm },
      { type: 'seam', role: 'yoke', pts: [yArmPt, [0, yokeY]] },
      { type: 'fold', pts: [[0, yokeY], [0, backNeckD]] },
    ],
    grainline: [[halfShoulder * 0.3, yokeY - 3], [halfShoulder * 0.75, yokeY - 3]],
    foldEdge: [[0, backNeckD + 0.8], [0, yokeY - 0.8]],
  });

  const pleatAdd = hasPleat ? 3.0 : 0;
  const bTopR: Pt = [halfShoulder - 0.3 + pleatAdd, yokeY];
  const bArmB: Pt = [chestQBase + pleatAdd, armholeD];
  const bWaist: Pt = [Math.min(chestQBase, waistQ) + pleatAdd, waistY];
  const bHemS: Pt = [Math.max(chestQBase, hipQ) + pleatAdd, len - 3.5];
  const bHemC: Pt = [0, len];
  const bLowerArm = sampleCubic(bTopR, [halfShoulder - 0.8 + pleatAdd, (yokeY + armholeD) * 0.55], [chestQBase - 3.0 + pleatAdd, armholeD], bArmB, 14);
  const bSidePts = sampleQuad(bArmB, bWaist, bHemS, 12);
  const bHemPts = sampleQuad(bHemS, [bHemS[0] * 0.45, len], bHemC, 12);

  const shirtBack = buildPiece(state, {
    id: 'shirt_back',
    name: t.pieceNames.shirtBack,
    pdfName: 'Shirt Back',
    cutLabel: t.cutLabels.fold1,
    pdfCutLabel: '1x on fold',
    cutQty: 1,
    onFold: true,
    note: hasPleat
      ? (state.lang === 'ar' ? 'يشمل زيادة 3 سم لعمل كسرة الظهر (Box Pleat) أسفل السفرة.' : 'Inkl. 3 cm Zugabe für die mittige Kellerfalte unter der Rückenpasse.')
      : (state.lang === 'ar' ? 'يُجمع مباشرة مع خط السفرة الخلفية.' : 'Direkt an die untere Kante der Rückenpasse nähen.'),
    segments: [
      { type: 'seam', role: 'yoke', pts: [[0, yokeY], bTopR] },
      { type: 'seam', role: 'armhole', pts: bLowerArm },
      { type: 'seam', role: 'side', pts: bSidePts },
      { type: 'hem', pts: bHemPts },
      { type: 'fold', pts: [bHemC, [0, yokeY]] },
    ],
    grainline: [[chestQBase * 0.45, armholeD + 2], [chestQBase * 0.45, len - 8]],
    foldEdge: [[0, yokeY + 2], [0, len - 3]],
    notches: [
      ...(hasPleat ? [{ p: [pleatAdd, yokeY], dir: [0, 1], label: t.notches.pleat }] : []),
      { p: bLowerArm[Math.floor(bLowerArm.length * 0.5)], dir: [-1, 0], label: t.notches.back },
    ],
  });

  const rawSlLen = state.opts.sleeveStyle === 'short' ? Math.min(25, m.sleeveLength * 0.4) : m.sleeveLength;
  const slLen = Math.max(16, rawSlLen - (hasCuffs ? 5.0 : 0));
  const capH = armholeD * 0.52;
  const bicepH = m.bust * 0.168 + 2.4 + p.bicepAdj / 2;
  const wristH = state.opts.sleeveStyle === 'short' ? bicepH * 0.88 : Math.max(11.5, bicepH * 0.62);
  const sL: Pt = [-bicepH, capH], sT: Pt = [0, 0], sR: Pt = [bicepH, capH], sHR: Pt = [wristH, slLen], sHL: Pt = [-wristH, slLen];
  const capL = sampleCubic(sL, [-bicepH * 0.55, capH * 0.94], [-bicepH * 0.40, 0.2], sT, 16);
  const capR = sampleCubic(sT, [bicepH * 0.42, 0.2], [bicepH * 0.54, capH * 0.92], sR, 16);

  const shirtSleeve = buildPiece(state, {
    id: 'shirt_sleeve',
    name: t.pieceNames.shirtSleeve,
    pdfName: 'Shirt Sleeve',
    cutLabel: t.cutLabels.pair2,
    pdfCutLabel: '2x mirrored',
    cutQty: 2,
    onFold: false,
    note: state.lang === 'ar' ? 'يشمل علامة فتحة المعصم الخلفية قبل تركيب الأسورة.' : 'Inkl. Schlitzmarkierung am hinteren Unterarm für Manschetten.',
    segments: [
      { type: 'seam', role: 'cap', pts: capL },
      { type: 'seam', role: 'cap', pts: capR },
      { type: 'seam', pts: [sR, sHR] },
      { type: hasCuffs ? 'seam' : 'hem', pts: [sHR, sHL] },
      { type: 'seam', pts: [sHL, sL] },
    ],
    grainline: [[0, capH * 0.45], [0, slLen - 4]],
    notches: [
      { p: sT, dir: [0, 1], label: t.notches.shoulder },
      { p: [-wristH * 0.45, slLen], dir: [0, -1], label: t.notches.slit },
    ],
    dims: [{ a: [-wristH, slLen - 2], b: [wristH, slLen - 2], label: `${(wristH * 2).toFixed(1)} cm` }],
  });

  const neckHalf = polylineLength(fNeckPts) + polylineLength(yNeckPts);
  return [shirtFront, shirtYoke, shirtBack, shirtSleeve, ...buildAddonPieces(state, {
    hasSleeves: true, supportsCollar: true, neckHalf, wristHalf: wristH,
  })];
}

export function generatePiecesForCurrentState(state: any) {
  if (state.garment === 'tshirt') return generateTShirt(state);
  if (state.garment === 'skirt') return generateSkirt(state);
  if (state.garment === 'pants') return generatePants(state);
  if (state.garment === 'abaya') return generateAbaya(state);
  if (state.garment === 'shirt') return generateShirt(state);
  return generateDress(state);
}

export function computeSeamChecks(state: any, pieces: any[]) {
  const ar = state.lang === 'ar';
  const byId = (id: string) => pieces.find((p) => p.id === id);
  const checks: any[] = [];

  const addCheck = (title: string, lenA: number, lenB: number, idealMin: number, idealMax: number, isEase = false) => {
    if (!lenA || !lenB) return;
    const diff = lenB - lenA;
    checks.push({ title, lenA: lenA.toFixed(1), lenB: lenB.toFixed(1), diff, ok: diff >= idealMin && diff <= idealMax, isEase });
  };

  const getArmhole = (p: any, fallbackIdx: number) => (p ? (p.seams.armhole || p.segLengths[fallbackIdx] || 0) : 0);
  const getSide = (p: any, fallbackIdx: number) => (p ? (p.seams.side || p.segLengths[fallbackIdx] || 0) : 0);
  const getShoulder = (p: any, fallbackIdx: number) => (p ? (p.seams.shoulder || p.segLengths[fallbackIdx] || 0) : 0);
  const getCap = (p: any) => (p ? (p.seams.cap || ((p.segLengths[0] || 0) + (p.segLengths[1] || 0))) : 0);

  if (state.garment === 'tshirt') {
    const f = byId('tshirt_front'), b = byId('tshirt_back'), sl = byId('tshirt_sleeve');
    const armTotal = getArmhole(f, 2) + getArmhole(b, 2);
    const isPuff = state.opts.sleeveFinish === 'puff';
    addCheck(ar ? 'حردة الإبط ↔ رأس الكم' : 'Armloch ↔ Armkugel', armTotal, getCap(sl), isPuff ? 4 : -1.5, isPuff ? 24 : 7.5, true);
    addCheck(ar ? 'خط الجنب (أمام ↔ خلف)' : 'Seitennaht (Vorne ↔ Hinten)', getSide(f, 3), getSide(b, 3), -1.8, 1.8);
    addCheck(ar ? 'الكتف (أمام ↔ خلف)' : 'Schulter (Vorne ↔ Hinten)', getShoulder(f, 1), getShoulder(b, 1), -0.5, 0.5);
  } else if (state.garment === 'dress') {
    const f = byId('dress_bodice_front'), b = byId('dress_bodice_back'), sl = byId('dress_sleeve');
    const sf = byId('dress_skirt_front'), sb = byId('dress_skirt_back');
    if (sl) {
      const armTotal = getArmhole(f, 2) + getArmhole(b, 2);
      const isPuff = state.opts.sleeveFinish === 'puff';
      addCheck(ar ? 'حردة الإبط ↔ رأس الكم' : 'Armloch ↔ Armkugel', armTotal, getCap(sl), isPuff ? 4 : -1.5, isPuff ? 24 : 7.5, true);
    }
    addCheck(ar ? 'كتف الصدر (أمام ↔ خلف)' : 'Schulter (Vorne ↔ Hinten)', getShoulder(f, 1), getShoulder(b, 1), -0.5, 0.5);
    addCheck(ar ? 'جنب التنورة (أمام ↔ خلف)' : 'Rock-Seitennaht (V ↔ H)', (sf?.segLengths[1] || 0) + (sf?.segLengths[2] || 0), (sb?.segLengths[1] || 0) + (sb?.segLengths[2] || 0), -0.5, 0.5);
  } else if (state.garment === 'shirt') {
    const f = byId('shirt_front'), y = byId('shirt_yoke'), b = byId('shirt_back'), sl = byId('shirt_sleeve');
    const armTotal = getArmhole(f, 3) + getArmhole(y, 2) + getArmhole(b, 1);
    addCheck(ar ? 'حردة الإبط ↔ كم القميص' : 'Armloch ↔ Hemdsärmel', armTotal, getCap(sl), -1.5, 7.5, true);
    addCheck(ar ? 'الكتف (الأمام ↔ السفرة)' : 'Schulter (Vorne ↔ Passe)', getShoulder(f, 2), getShoulder(y, 1), -0.5, 0.5);
    addCheck(ar ? 'خط الجنب (أمام ↔ خلف)' : 'Seitennaht (Vorne ↔ Hinten)', getSide(f, 4), getSide(b, 2), -1.8, 1.8);
  } else if (state.garment === 'abaya') {
    const f = byId('abaya_front'), b = byId('abaya_back'), sl = byId('abaya_sleeve');
    if (sl) addCheck(ar ? 'حردة الإبط ↔ كم العباية' : 'Armloch ↔ Abaya-Ärmel', getArmhole(f, 2) + getArmhole(b, 2), getCap(sl), -1.5, 8.0, true);
    addCheck(ar ? 'خط الكتف (أمام ↔ خلف)' : 'Schulter (Vorne ↔ Hinten)', getShoulder(f, 1), getShoulder(b, 1), -0.5, 0.5);
    addCheck(ar ? 'خط الجنب (أمام ↔ خلف)' : 'Seitennaht (Vorne ↔ Hinten)', getSide(f, 3), getSide(b, 3), -1.0, 1.0);
  } else if (state.garment === 'skirt') {
    const f = byId('skirt_front'), b = byId('skirt_back');
    addCheck(ar ? 'خط الجنب (أمام ↔ خلف)' : 'Seitennaht (Vorne ↔ Hinten)', (f?.segLengths[1] || 0) + (f?.segLengths[2] || 0), (b?.segLengths[1] || 0) + (b?.segLengths[2] || 0), -0.5, 0.5);
    addCheck(ar ? 'الذيل (أمام ↔ خلف)' : 'Saumkurve (Vorne ↔ Hinten)', f?.segLengths[3] || 0, b?.segLengths[3] || 0, -0.5, 0.5);
  } else if (state.garment === 'pants') {
    const f = byId('pants_front'), b = byId('pants_back');
    addCheck(ar ? 'الداخل (أمام ↔ خلف)' : 'Innenbein (Vorne ↔ Hinten)', f?.segLengths[4] || 0, b?.segLengths[4] || 0, -2.5, 2.5);
    addCheck(ar ? 'الخارج (أمام ↔ خلف)' : 'Außennaht (Vorne ↔ Hinten)', (f?.segLengths[1] || 0) + (f?.segLengths[2] || 0), (b?.segLengths[1] || 0) + (b?.segLengths[2] || 0), -2.0, 2.0);
  }

  const collarStand = byId('addon_collar_stand');
  const neckband = byId('tshirt_neckband');
  if (collarStand) {
    const f = pieces[0], b = pieces[1];
    const neck = (f?.seams?.neck || f?.segLengths?.[0] || 0) + (b?.seams?.neck || b?.segLengths?.[0] || 0);
    addCheck(ar ? 'الرقبة ↔ الياقة (نصف)' : 'Ausschnitt ↔ Kragen (½)', neck, collarStand.seams?.neck || collarStand.segLengths?.[0] || 0, -2.5, 2.5);
  } else if (neckband) {
    const f = pieces[0], b = pieces[1];
    const neck = (f?.seams?.neck || f?.segLengths?.[0] || 0) + (b?.seams?.neck || b?.segLengths?.[0] || 0);
    addCheck(ar ? 'الرقبة ↔ الشريط (شد 85%)' : 'Ausschnitt ↔ Bündchen (85%)', neck * 0.85, neckband.segLengths?.[0] || 0, -2.5, 2.5);
  }

  // Fallback for photo-extracted tailored jackets, coats, and bridal corsets with explicit p.seams
  if (checks.length === 0 && Array.isArray(pieces) && pieces.length > 0) {
    const textOf = (p: any) => `${p?.id || ''} ${p?.name || ''} ${p?.pdfName || ''}`.toLowerCase();
    const isAccessory = (t: string) => /(lining|بطانة|futter|facing|سجاف|beleg|pocket|جيب|tasche|cuff|أسورة|manschette|placket|مرد|belt|حزام|flap|غطاء)/.test(t);
    const front = pieces.find((p) => {
      const t = textOf(p);
      return !isAccessory(t) && !/(sleeve|كم|ärmel|collar|ياقة|kragen|skirt|تنورة|rock)/.test(t) && /(front|أمام|vorder|center_front|corset_p1)/.test(t);
    });
    const backYoke = pieces.find((p) => /(back_yoke|yoke|سفرة|passe)/.test(textOf(p)));
    const back = pieces.find((p) => {
      const t = textOf(p);
      return !isAccessory(t) && !/(sleeve|كم|ärmel|collar|ياقة|kragen|skirt|تنورة|rock|yoke|سفرة|passe)/.test(t) && /(back|خلف|rück|rueck)/.test(t);
    });
    const sideFront = pieces.find((p) => /side_front|أمام جانبي|seitenteil/.test(textOf(p)));
    const sleeve = pieces.find((p) => {
      const t = textOf(p);
      return !isAccessory(t) && /(top_sleeve|sleeve|كم|ärmel|aermel)/.test(t) && !/(under_sleeve|سفلي|unterärmel)/.test(t);
    });
    const underSleeve = pieces.find((p) => /(under_sleeve|سفلي|unterärmel)/.test(textOf(p)));
    const collar = pieces.find((p) => {
      const t = textOf(p);
      return !isAccessory(t) && /(collar|lapel|ياقة|kragen)/.test(t) && !/(leaf|علوية|oberkragen)/.test(t);
    });

    const fSh = Number(front?.seams?.shoulder) || 0;
    const bSh = Number((backYoke || back)?.seams?.shoulder) || 0;
    if (fSh > 0 && bSh > 0) {
      addCheck(ar ? 'الكتف (أمام ↔ خلف)' : 'Schulter (Vorne ↔ Hinten)', fSh, bSh, -0.5, 0.5);
    }

    const armTotal =
      (Number(front?.seams?.armhole) || 0) +
      (Number(sideFront?.seams?.armhole) || 0) +
      (Number(backYoke?.seams?.armhole) || 0) +
      (Number(back?.seams?.armhole) || 0);
    const capTotal = (Number(sleeve?.seams?.cap) || 0) + (Number(underSleeve?.seams?.cap) || 0);
    if (armTotal > 0 && capTotal > 0) {
      const isPuff = /puff|منفوخ|باف/.test(String(state?.photoPlan?.sleeveStyleDetail || '').toLowerCase());
      addCheck(ar ? 'حردة الإبط ↔ رأس الكم' : 'Armloch ↔ Armkugel', armTotal, capTotal, isPuff ? 4 : -1.5, isPuff ? 24 : 7.5, true);
    }

    const fSide = Number((sideFront || front)?.seams?.side) || 0;
    const bSide = Number(back?.seams?.side) || 0;
    if (fSide > 0 && bSide > 0) {
      addCheck(ar ? 'خط الجنب (أمام ↔ خلف)' : 'Seitennaht (Vorne ↔ Hinten)', fSide, bSide, -1.8, 1.8);
    }

    const neckTotal = (Number(front?.seams?.neck) || 0) + (Number((backYoke || back)?.seams?.neck) || 0);
    const collarNeck = Number(collar?.seams?.neck) || 0;
    if (neckTotal > 0 && collarNeck > 0) {
      addCheck(ar ? 'الرقبة ↔ الياقة (نصف)' : 'Ausschnitt ↔ Kragen (½)', neckTotal, collarNeck, -2.5, 2.5);
    }
  }

  return checks;
}
