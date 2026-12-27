import { offsetPolygon, polylineLength, type Pt } from './geometry.ts';

export interface MissingPieceInfo {
  key: string;
  labelAr: string;
  labelDe: string;
}

export interface ExportValidationResult {
  ok: boolean;
  garmentKind: string;
  missing: MissingPieceInfo[];
  messageAr: string;
  messageDe: string;
}

export interface FitAutoFixResult {
  fixedCount: number;
  notesAr: string[];
  notesDe: string[];
  warningsAr: string[];
  warningsDe: string[];
}

export interface PieceCenterLabels {
  name: string;
  size: string;
  cut: string;
  pdfName: string;
  pdfSize: string;
  pdfCut: string;
}

function pieceText(p: any): string {
  return `${p?.id || ''} ${p?.name || ''} ${p?.pdfName || ''} ${p?.cutLabel || ''} ${p?.pdfCutLabel || ''}`.toLowerCase();
}

function isFrontPiece(p: any): boolean {
  const t = pieceText(p);
  if (/(sleeve|كم|ärmel|collar|ياقة|kragen|pocket|جيب|tasche|cuff|أسورة|manschette|lining|بطانة|futter|facing|سجاف|beleg|placket|مرد|knopfleiste|belt|حزام|gürtel|skirt|تنورة|rock)/.test(t)) {
    return false;
  }
  return /(front|أمام|صدر|vorder|bodice_f|front_left|front_right|front_center|front_side)/.test(t);
}

function isBackPiece(p: any): boolean {
  const t = pieceText(p);
  if (/(sleeve|كم|ärmel|collar|ياقة|kragen|pocket|جيب|tasche|cuff|أسورة|manschette|lining|بطانة|futter|facing|سجاف|beleg|placket|مرد|knopfleiste|belt|حزام|gürtel|skirt|تنورة|rock)/.test(t)) {
    return false;
  }
  return /(back|خلف|ظهر|rück|rueck|bodice_b|back_center|back_side)/.test(t);
}

function isSkirtFrontPiece(p: any): boolean {
  const t = pieceText(p);
  if (/(lining|بطانة|futter)/.test(t)) return false;
  if (/(skirt|تنورة|rock)/.test(t) && /(front|أمام|vorder)/.test(t)) return true;
  // Full-length one-piece dress front (no waist seam) covers both bodice + skirt
  if (/(dress_front|فستان أمام|kleid vorne|corset_skirt_f|full_front)/.test(t)) return true;
  return false;
}

function isSkirtBackPiece(p: any): boolean {
  const t = pieceText(p);
  if (/(lining|بطانة|futter)/.test(t)) return false;
  if (/(skirt|تنورة|rock)/.test(t) && /(back|خلف|rück|rueck)/.test(t)) return true;
  if (/(dress_back|فستان خلف|kleid hinten|corset_skirt_b|full_back)/.test(t)) return true;
  return false;
}

function countSleeves(pieces: any[]): number {
  let count = 0;
  let hasUpper = false;
  let hasUnder = false;
  for (const p of pieces) {
    const t = pieceText(p);
    if (/(cuff|أسورة|manschette|lining|بطانة|futter|facing|سجاف)/.test(t)) continue;
    if (!/(sleeve|كم|ärmel|aermel)/.test(t)) continue;
    if (/(upper|علوي|oberärmel)/.test(t)) {
      hasUpper = true;
      continue;
    }
    if (/(under|سفلي|unterärmel)/.test(t)) {
      hasUnder = true;
      continue;
    }
    const qty = Math.max(1, Number(p?.cutQty) || 1);
    if (qty >= 2 || /2×|2x|mirrored|يمين ويسار|متناظر/.test(t)) {
      count += 2;
    } else {
      count += 1;
    }
  }
  if (hasUpper && hasUnder) count += 2;
  return count;
}

function hasLeftAndRightFront(pieces: any[]): boolean {
  const fronts = pieces.filter(isFrontPiece);
  if (fronts.length === 0) return false;
  let hasLeft = false;
  let hasRight = false;
  for (const f of fronts) {
    const t = pieceText(f);
    if (/(left|أيسر|يسار|links)/.test(t)) hasLeft = true;
    if (/(right|أيمن|يمين|rechts)/.test(t)) hasRight = true;
    const qty = Math.max(1, Number(f?.cutQty) || 1);
    if (!f?.onFold && (qty >= 2 || /2×|2x|mirrored/.test(t))) {
      return true;
    }
  }
  if (hasLeft && hasRight) return true;
  // Princess-seam tailored jackets have front center + front side (2× each)
  const frontCenter = fronts.some((f) => /(center|وسط|mitte)/.test(pieceText(f)));
  const frontSide = fronts.some((f) => /(side|جانب|seite)/.test(pieceText(f)));
  return frontCenter && frontSide;
}

function hasCollarPiece(pieces: any[]): boolean {
  return pieces.some((p) => {
    const t = pieceText(p);
    return /(collar|lapel|revers|shawl|hood|ياقة|ريفير|قبعة|kragen|kapuze)/.test(t);
  });
}

function hasPlacketOrClosurePiece(pieces: any[]): boolean {
  return pieces.some((p) => {
    const t = pieceText(p);
    if (/(placket|button|zipper|closure|facing|مرد|أزرار|سحاب|سجاف أمام|knopfleiste|beleg|verschluss)/.test(t)) {
      return true;
    }
    // Tailored jacket front with integrated button/lapel overlap also counts if facing/lapel exists
    return false;
  });
}

/**
 * Rule 2: Mandatory piece gate before SVG, PDF, and DXF export.
 * Checks required pieces for jackets, dresses, and general garments.
 */
export function validateRequiredPiecesForExport(state: any, pieces: any[]): ExportValidationResult {
  const activePieces = Array.isArray(pieces) ? pieces.filter(Boolean) : [];
  const plan = state?.photoPlan || null;
  const planCategory = String(plan?.category || '').toLowerCase();
  const garment = String(state?.garment || '').toLowerCase();

  const isJacket =
    planCategory === 'jacket' ||
    planCategory === 'coat' ||
    planCategory === 'blazer' ||
    planCategory === 'outerwear' ||
    garment === 'jacket' ||
    garment === 'coat';

  const isDress = !isJacket && (planCategory === 'dress' || garment === 'dress');

  const missing: MissingPieceInfo[] = [];

  if (activePieces.length === 0) {
    missing.push({
      key: 'empty_sheet',
      labelAr: 'لا توجد أي قطع باترون على اللوحة',
      labelDe: 'Keine Schnittteile auf dem Schnittbogen vorhanden',
    });
  } else if (isJacket) {
    if (!hasLeftAndRightFront(activePieces)) {
      missing.push({
        key: 'jacket_front_lr',
        labelAr: 'الأمام (يمين ويسار)',
        labelDe: 'Vorderteil (links und rechts)',
      });
    }
    if (!activePieces.some(isBackPiece)) {
      missing.push({
        key: 'jacket_back',
        labelAr: 'الظهر (القطعة الخلفية)',
        labelDe: 'Rückenteil',
      });
    }
    if (countSleeves(activePieces) < 2) {
      missing.push({
        key: 'jacket_sleeves',
        labelAr: '2 كم (أيمن وأيسر)',
        labelDe: '2 Ärmel (links und rechts)',
      });
    }
    if (!hasCollarPiece(activePieces)) {
      missing.push({
        key: 'jacket_collar',
        labelAr: 'الياقة',
        labelDe: 'Kragen',
      });
    }
    if (!hasPlacketOrClosurePiece(activePieces)) {
      missing.push({
        key: 'jacket_placket',
        labelAr: 'مرد الأزرار / سجاف الإغلاق',
        labelDe: 'Knopfleiste / Verschlussleiste',
      });
    }
  } else if (isDress) {
    const hasFrontBodice = activePieces.some(isFrontPiece);
    const hasBackBodice = activePieces.some(isBackPiece);
    const hasSkirtF = activePieces.some(isSkirtFrontPiece) || activePieces.some((p) => /skirt|تنورة|rock/.test(pieceText(p)));
    const hasSkirtB = activePieces.some(isSkirtBackPiece) || activePieces.some((p) => /skirt|تنورة|rock/.test(pieceText(p)) && (Number(p?.cutQty) >= 2 || /back|خلف|rück/.test(pieceText(p))));

    if (!hasFrontBodice) {
      missing.push({
        key: 'dress_bodice_front',
        labelAr: 'الجزء العلوي الأمامي (الصدر)',
        labelDe: 'Oberteil vorne',
      });
    }
    if (!hasBackBodice) {
      missing.push({
        key: 'dress_bodice_back',
        labelAr: 'الجزء العلوي الخلفي (الظهر)',
        labelDe: 'Oberteil hinten',
      });
    }
    if (!hasSkirtF) {
      missing.push({
        key: 'dress_skirt_front',
        labelAr: 'التنورة الأمامية',
        labelDe: 'Rockteil vorne',
      });
    }
    if (!hasSkirtB) {
      missing.push({
        key: 'dress_skirt_back',
        labelAr: 'التنورة الخلفية',
        labelDe: 'Rockteil hinten',
      });
    }

    const expectsSleeves = plan
      ? !['none', 'sleeveless', 'strapless', 'straps'].includes(String(plan.sleeveType || '').toLowerCase())
      : String(state?.opts?.dressSleeve || 'long') !== 'sleeveless';

    if (expectsSleeves && countSleeves(activePieces) < 2) {
      missing.push({
        key: 'dress_sleeves',
        labelAr: 'الأكمام (ظاهرة في التصميم)',
        labelDe: 'Ärmel (laut Foto/Auswahl)',
      });
    }

    const expectsCollar = plan
      ? String(plan.collarType || 'none').toLowerCase() !== 'none'
      : ['shirtCollar', 'mandarin', 'hood'].includes(String(state?.opts?.collar || 'standard'));

    if (expectsCollar && !hasCollarPiece(activePieces)) {
      missing.push({
        key: 'dress_collar',
        labelAr: 'الياقة (ظاهرة في التصميم)',
        labelDe: 'Kragen (laut Foto/Auswahl)',
      });
    }
  }

  const ok = missing.length === 0;
  const listAr = missing.map((m) => m.labelAr).join('، ');
  const listDe = missing.map((m) => m.labelDe).join(', ');

  return {
    ok,
    garmentKind: isJacket ? 'jacket' : isDress ? 'dress' : garment || 'garment',
    missing,
    messageAr: ok
      ? ''
      : `تم إيقاف التصدير — القطع الأساسية التالية مفقودة: ${listAr}. يرجى إضافتها أولاً ثم إعادة التصدير.`,
    messageDe: ok
      ? ''
      : `Export blockiert — folgende Pflicht-Teile fehlen: ${listDe}. Bitte zuerst erstellen und danach exportieren.`,
  };
}

function recomputePieceDerivedGeometry(p: any, state: any) {
  if (!Array.isArray(p?.sewPts) || p.sewPts.length < 3) return;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const pt of p.sewPts as Pt[]) {
    if (pt[0] < minX) minX = pt[0];
    if (pt[1] < minY) minY = pt[1];
    if (pt[0] > maxX) maxX = pt[0];
    if (pt[1] > maxY) maxY = pt[1];
  }
  p.w = Math.max(1, maxX - minX);
  p.h = Math.max(1, maxY - minY);

  const sa = Number(state?.seamAllowance ?? 1.0);
  const ha = Number(state?.hemAllowance ?? 2.5);
  if (sa > 0 || ha > 0) {
    const allowances = (p.sewPts as Pt[]).map((pt, idx) => {
      if (p.onFold && Math.abs(pt[0] - minX) < 0.15) return 0;
      if (Math.abs(pt[1] - maxY) < 0.25 && idx > 0) return ha;
      return sa;
    });
    const cut = offsetPolygon(p.sewPts as Pt[], allowances);
    if (cut && cut.length >= 3) p.cutPts = cut;
  } else {
    p.cutPts = (p.sewPts as Pt[]).map((pt) => [pt[0], pt[1]] as Pt);
  }
}

function measureShoulderSeam(p: any): number {
  if (!p) return 0;
  if (p.seams && typeof p.seams.shoulder === 'number' && p.seams.shoulder > 2) {
    return p.seams.shoulder;
  }
  if (Array.isArray(p.segLengths) && p.segLengths.length >= 2 && p.segLengths[1] > 4 && p.segLengths[1] < 28) {
    return p.segLengths[1];
  }
  return 0;
}

function measureArmholeSeam(p: any): number {
  if (!p) return 0;
  if (p.seams && typeof p.seams.armhole === 'number' && p.seams.armhole > 5) {
    return p.seams.armhole;
  }
  if (Array.isArray(p.segLengths) && p.segLengths.length >= 3 && p.segLengths[2] > 10 && p.segLengths[2] < 45) {
    return p.segLengths[2];
  }
  return 0;
}

function measureSleeveCapSeam(p: any): number {
  if (!p) return 0;
  if (p.seams && typeof p.seams.cap === 'number' && p.seams.cap > 10) {
    return p.seams.cap;
  }
  if (Array.isArray(p.segLengths) && p.segLengths.length >= 2) {
    const sum = (Number(p.segLengths[0]) || 0) + (Number(p.segLengths[1]) || 0);
    if (sum > 15 && sum < 90) return sum;
  }
  // Fallback: measure top-half perimeter of sleeve polygon (cap zone)
  if (Array.isArray(p.sewPts) && p.sewPts.length >= 6) {
    const pts = p.sewPts as Pt[];
    let minY = Infinity;
    let maxY = -Infinity;
    for (const pt of pts) {
      if (pt[1] < minY) minY = pt[1];
      if (pt[1] > maxY) maxY = pt[1];
    }
    const capCutY = minY + (maxY - minY) * 0.36;
    const capPts = pts.filter((pt) => pt[1] <= capCutY);
    if (capPts.length >= 3) return polylineLength(capPts);
  }
  return 0;
}

/**
 * Rule 4: Mathematically checks key seams (front/back shoulder, armhole vs sleeve cap)
 * before export and automatically corrects small deviations.
 */
export function checkAndAutoFixPatternFit(state: any, pieces: any[]): FitAutoFixResult {
  const result: FitAutoFixResult = {
    fixedCount: 0,
    notesAr: [],
    notesDe: [],
    warningsAr: [],
    warningsDe: [],
  };
  if (!Array.isArray(pieces) || pieces.length === 0) return result;

  const front = pieces.find(isFrontPiece);
  const back = pieces.find(isBackPiece);
  const yoke = pieces.find((p) => /yoke|سفرة|passe/.test(pieceText(p)));
  const sleeves = pieces.filter((p) => {
    const t = pieceText(p);
    return /(sleeve|كم|ärmel|aermel)/.test(t) && !/(cuff|أسورة|manschette|lining|بطانة|futter)/.test(t);
  });

  // 1) Front vs Back shoulder seam check & auto-correction
  const backShoulderOwner = yoke || back;
  const fSh = measureShoulderSeam(front);
  const bSh = measureShoulderSeam(backShoulderOwner);
  if (fSh > 4 && bSh > 4) {
    const diff = fSh - bSh; // positive => back shoulder is shorter than front
    if (Math.abs(diff) > 0.25 && Math.abs(diff) <= 3.5 && Array.isArray(backShoulderOwner?.sewPts)) {
      const ratio = fSh / bSh;
      // Scale upper-shoulder points horizontally around neck point so shoulder matches front
      const pts = backShoulderOwner.sewPts as Pt[];
      let minY = Infinity;
      let maxY = -Infinity;
      for (const pt of pts) {
        if (pt[1] < minY) minY = pt[1];
        if (pt[1] > maxY) maxY = pt[1];
      }
      const shoulderBandY = minY + Math.max(4, (maxY - minY) * 0.22);
      for (let i = 0; i < pts.length; i++) {
        if (pts[i][1] <= shoulderBandY && pts[i][0] > 4) {
          pts[i] = [pts[i][0] * ratio, pts[i][1]];
        }
      }
      if (Array.isArray(backShoulderOwner.notches)) {
        for (const n of backShoulderOwner.notches) {
          if (Array.isArray(n?.p) && n.p.length >= 2 && n.p[1] <= shoulderBandY && n.p[0] > 4) {
            n.p = [n.p[0] * ratio, n.p[1]];
          }
        }
      }
      if (!backShoulderOwner.seams) backShoulderOwner.seams = {};
      backShoulderOwner.seams.shoulder = fSh;
      recomputePieceDerivedGeometry(backShoulderOwner, state);
      result.fixedCount++;
      const sign = diff > 0 ? '+' : '';
      result.notesAr.push(`تمت مطابقة خط الكتف الخلفي مع الأمام تلقائياً (${sign}${diff.toFixed(1)} سم).`);
      result.notesDe.push(`Schulternaht hinten automatisch an vorne angepasst (${sign}${diff.toFixed(1)} cm).`);
    } else if (Math.abs(diff) > 3.5) {
      result.warningsAr.push(`فرق كبير في طول الكتف بين الأمام والخلف (${Math.abs(diff).toFixed(1)} سم).`);
      result.warningsDe.push(`Große Abweichung bei der Schulternaht (${Math.abs(diff).toFixed(1)} cm).`);
    }
  }

  // 2) Armhole (front + back [+ yoke]) vs Sleeve Cap check & auto-correction
  const armTotal = measureArmholeSeam(front) + measureArmholeSeam(back) + (yoke ? measureArmholeSeam(yoke) : 0);
  if (armTotal > 20 && sleeves.length > 0) {
    const isPuff =
      state?.opts?.sleeveFinish === 'puff' ||
      /puff|منفوخ|باف/.test(String(state?.photoPlan?.sleeveStyleDetail || '').toLowerCase());
    const minEase = isPuff ? 4.0 : -0.8;
    const maxEase = isPuff ? 24.0 : 6.5;
    const targetEase = isPuff ? 10.0 : 2.2;

    for (const sl of sleeves) {
      const cap = measureSleeveCapSeam(sl);
      if (cap <= 12) continue;
      const ease = cap - armTotal;
      if ((ease < minEase || ease > maxEase) && Math.abs(ease - targetEase) <= 9.0 && Array.isArray(sl.sewPts)) {
        const targetCap = armTotal + targetEase;
        const scaleX = Math.max(0.84, Math.min(1.18, targetCap / cap));
        const pts = sl.sewPts as Pt[];
        let minX = Infinity;
        let maxX = -Infinity;
        let minY = Infinity;
        let maxY = -Infinity;
        for (const pt of pts) {
          if (pt[0] < minX) minX = pt[0];
          if (pt[0] > maxX) maxX = pt[0];
          if (pt[1] < minY) minY = pt[1];
          if (pt[1] > maxY) maxY = pt[1];
        }
        const midX = (minX + maxX) / 2;
        const capBandY = minY + (maxY - minY) * 0.42;
        for (let i = 0; i < pts.length; i++) {
          const factor = pts[i][1] <= capBandY ? scaleX : 1 + (scaleX - 1) * 0.35;
          pts[i] = [midX + (pts[i][0] - midX) * factor, pts[i][1]];
        }
        if (Array.isArray(sl.notches)) {
          for (const n of sl.notches) {
            if (Array.isArray(n?.p) && n.p.length >= 2) {
              const factor = n.p[1] <= capBandY ? scaleX : 1 + (scaleX - 1) * 0.35;
              n.p = [midX + (n.p[0] - midX) * factor, n.p[1]];
            }
          }
        }
        if (!sl.seams) sl.seams = {};
        sl.seams.cap = targetCap;
        recomputePieceDerivedGeometry(sl, state);
        result.fixedCount++;
        result.notesAr.push(
          `تمت معايرة رأس الكم تلقائياً ليطابق حردة الإبط (${armTotal.toFixed(1)} سم → ${targetCap.toFixed(1)} سم).`,
        );
        result.notesDe.push(
          `Armkugel automatisch an das Armloch angepasst (${armTotal.toFixed(1)} cm → ${targetCap.toFixed(1)} cm).`,
        );
      } else if (ease < minEase || ease > maxEase) {
        result.warningsAr.push(
          `فرق ملحوظ بين حردة الإبط (${armTotal.toFixed(1)} سم) ورأس الكم (${cap.toFixed(1)} سم).`,
        );
        result.warningsDe.push(
          `Abweichung zwischen Armloch (${armTotal.toFixed(1)} cm) und Armkugel (${cap.toFixed(1)} cm).`,
        );
      }
    }
  }

  return result;
}

/**
 * Rule 5: Builds the 3 centered lines for every pattern piece:
 * 1) Piece name, 2) Size, 3) Cut quantity / fold instruction.
 */
export function formatPieceCenterLabels(piece: any, activeSize: string, lang: 'ar' | 'de'): PieceCenterLabels {
  const sz = String(activeSize || 'M').trim();
  const name = String(piece?.name || piece?.pdfName || (lang === 'ar' ? 'قطعة باترون' : 'Schnittteil')).trim();
  const qty = Math.max(1, Number(piece?.cutQty) || 1);
  const defaultCutAr = piece?.onFold ? `${qty}× على طية القماش` : `${qty}× من القماش`;
  const defaultCutDe = piece?.onFold ? `${qty}× im Bruch` : `${qty}× Stoff`;
  const cut = String(piece?.cutLabel || (lang === 'ar' ? defaultCutAr : defaultCutDe)).trim();
  const size = lang === 'ar' ? `المقاس ${sz}` : `Größe ${sz}`;

  const pdfName = String(piece?.pdfName || piece?.name || 'Pattern Piece').trim();
  const pdfSize = `Size ${sz}`;
  const pdfCut = String(
    piece?.pdfCutLabel || (piece?.onFold ? `${qty}x on fold` : `${qty}x fabric`),
  ).trim();

  return { name, size, cut, pdfName, pdfSize, pdfCut };
}

/**
 * Resolves the real garment type slug for export filenames & PDF headers
 * (e.g. "jacket" instead of fallback "shirt" when a jacket was detected from a photo).
 */
export function resolveExportGarmentSlug(state: any): string {
  const planCat = String(state?.photoPlan?.category || '').trim().toLowerCase();
  const validPlanCats = new Set([
    'jacket',
    'coat',
    'blazer',
    'vest',
    'hoodie',
    'dress',
    'skirt',
    'pants',
    'abaya',
    'kaftan',
    'shirt',
    'tshirt',
    'blouse',
    'jumpsuit',
    'top',
  ]);
  if (planCat && validPlanCats.has(planCat)) {
    return planCat;
  }
  const base = String(state?.garment || 'pattern')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '_');
  return base || 'pattern';
}

/**
 * Rotates a pattern piece by 180 degrees around its bounding box center (grainline-neutral).
 * All geometry (sewPts, cutPts, grainline, foldEdge, notches, darts, buttons, annotations,
 * pleatMarks, gatherMarks, dims) rotates cleanly while center labels remain upright at render time.
 */
export function rotatePiece180(piece: any): any {
  const w = Math.max(1, Number(piece?.w) || 10);
  const h = Math.max(1, Number(piece?.h) || 10);
  const rotPt = (pt: Pt): Pt => [
    Math.round((w - pt[0]) * 1000) / 1000,
    Math.round((h - pt[1]) * 1000) / 1000,
  ];
  const rotArr = (arr: any) => (Array.isArray(arr) ? arr.map((pt: Pt) => rotPt(pt)) : arr);

  return {
    ...piece,
    rotated180: !piece?.rotated180,
    sewPts: rotArr(piece?.sewPts),
    cutPts: rotArr(piece?.cutPts),
    grainline: Array.isArray(piece?.grainline) && piece.grainline.length >= 2
      ? [rotPt(piece.grainline[0]), rotPt(piece.grainline[1])]
      : piece?.grainline,
    foldEdge: Array.isArray(piece?.foldEdge) && piece.foldEdge.length >= 2
      ? [rotPt(piece.foldEdge[0]), rotPt(piece.foldEdge[1])]
      : piece?.foldEdge,
    notches: Array.isArray(piece?.notches)
      ? piece.notches.map((n: any) => ({
          ...n,
          p: Array.isArray(n?.p) ? rotPt(n.p) : n?.p,
          dir: Array.isArray(n?.dir) ? [-n.dir[0] || 0, -n.dir[1] || 0] : n?.dir,
        }))
      : piece?.notches,
    darts: Array.isArray(piece?.darts)
      ? piece.darts.map((d: Pt[]) => (Array.isArray(d) ? d.map(rotPt) : d))
      : piece?.darts,
    buttons: Array.isArray(piece?.buttons)
      ? piece.buttons.map((b: any) => ({
          ...b,
          p: Array.isArray(b?.p) ? rotPt(b.p) : b?.p,
        }))
      : piece?.buttons,
    annotations: Array.isArray(piece?.annotations)
      ? piece.annotations.map((a: any) => ({
          ...a,
          p: Array.isArray(a?.p) ? rotPt(a.p) : a?.p,
        }))
      : piece?.annotations,
    pleatMarks: Array.isArray(piece?.pleatMarks)
      ? piece.pleatMarks.map((pm: any) => ({
          ...pm,
          a: Array.isArray(pm?.a) ? rotPt(pm.a) : pm?.a,
          b: Array.isArray(pm?.b) ? rotPt(pm.b) : pm?.b,
          ...(Array.isArray(pm?.target) ? { target: rotPt(pm.target) } : {}),
          ...(typeof pm?.dir === 'number' ? { dir: -pm.dir } : {}),
        }))
      : piece?.pleatMarks,
    gatherMarks: Array.isArray(piece?.gatherMarks)
      ? piece.gatherMarks.map((gm: any) => ({
          ...gm,
          a: Array.isArray(gm?.a) ? rotPt(gm.a) : gm?.a,
          b: Array.isArray(gm?.b) ? rotPt(gm.b) : gm?.b,
        }))
      : piece?.gatherMarks,
    dims: Array.isArray(piece?.dims)
      ? piece.dims.map((d: any) => ({
          ...d,
          a: Array.isArray(d?.a) ? rotPt(d.a) : d?.a,
          b: Array.isArray(d?.b) ? rotPt(d.b) : d?.b,
        }))
      : piece?.dims,
  };
}

interface HorizontalProfile {
  slices: number;
  left: number[];
  right: number[];
}

function computeHorizontalProfile(piece: any, slices = 20): HorizontalProfile {
  const w = Math.max(1, Number(piece?.w) || 10);
  const h = Math.max(1, Number(piece?.h) || 10);
  const pts: Pt[] =
    Array.isArray(piece?.cutPts) && piece.cutPts.length >= 3
      ? piece.cutPts
      : Array.isArray(piece?.sewPts) && piece.sewPts.length >= 3
        ? piece.sewPts
        : [[0, 0], [w, 0], [w, h], [0, h]];

  const left = new Array<number>(slices).fill(Infinity);
  const right = new Array<number>(slices).fill(-Infinity);
  const n = pts.length;

  for (let s = 0; s < slices; s++) {
    const y0 = (s / slices) * h;
    const y1 = ((s + 1) / slices) * h;
    const yMid = (y0 + y1) * 0.5;
    for (let i = 0; i < n; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % n];
      const minEy = Math.min(a[1], b[1]);
      const maxEy = Math.max(a[1], b[1]);
      if (maxEy < y0 || minEy > y1) continue;

      const sampleXs: number[] = [];
      if (a[1] >= y0 && a[1] <= y1) sampleXs.push(a[0]);
      if (b[1] >= y0 && b[1] <= y1) sampleXs.push(b[0]);
      const dy = b[1] - a[1];
      if (Math.abs(dy) > 1e-6) {
        for (const ys of [y0, yMid, y1]) {
          if (ys >= minEy && ys <= maxEy) {
            const t = (ys - a[1]) / dy;
            sampleXs.push(a[0] + (b[0] - a[0]) * t);
          }
        }
      }
      for (const x of sampleXs) {
        if (x < left[s]) left[s] = x;
        if (x > right[s]) right[s] = x;
      }
    }
    if (!Number.isFinite(left[s]) || !Number.isFinite(right[s])) {
      left[s] = 0;
      right[s] = w;
    }
  }
  return { slices, left, right };
}

function minClearanceX(
  placedOnShelf: Array<{ x: number; h: number; profile: HorizontalProfile }>,
  candH: number,
  candProfile: HorizontalProfile,
  gap: number,
  marginX: number,
): number {
  let reqX = marginX;
  const kCand = candProfile.slices;
  for (const prev of placedOnShelf) {
    const kPrev = prev.profile.slices;
    const overlapH = Math.min(prev.h, candH);
    if (overlapH <= 0.1) continue;
    const steps = Math.max(kPrev, kCand);
    for (let i = 0; i < steps; i++) {
      const y = ((i + 0.5) / steps) * overlapH;
      const siPrev = Math.min(kPrev - 1, Math.floor((y / Math.max(1, prev.h)) * kPrev));
      const siCand = Math.min(kCand - 1, Math.floor((y / Math.max(1, candH)) * kCand));
      const needed = prev.x + prev.profile.right[siPrev] + gap - candProfile.left[siCand];
      if (needed > reqX) reqX = needed;
    }
  }
  return reqX;
}

/**
 * Packs pattern pieces side-by-side across the full target sheet width (shelf packing)
 * with grain-neutral 180° interlocking for tapered pieces (skirts, sleeves, pants legs)
 * so pieces use less paper and fewer pieces cross page borders.
 * Returns a new layout object without mutating the interactive canvas layout.
 */
export function packLayoutForExport(
  layout: { pieces: any[]; width: number; height: number },
  targetWidthCm: number,
  options?: { pageHeightCm?: number; headerReserveCm?: number; gapCm?: number; marginXCm?: number },
): { pieces: any[]; width: number; height: number } {
  const rawPieces = Array.isArray(layout?.pieces) ? layout.pieces : [];
  if (rawPieces.length === 0) return layout;

  const marginX = options?.marginXCm ?? 1.2;
  const headerReserve = options?.headerReserveCm ?? 13.5; // Space for 10x10cm calibration box & title
  const gap = options?.gapCm ?? 1.8;
  const pageH = options?.pageHeightCm || 0;
  const maxContentW = Math.max(40, targetWidthCm - marginX * 2);

  // Clone pieces so we never mutate interactive canvas positions; sort tallest first for compact rows
  const items = rawPieces
    .map((p, origIdx) => {
      const cloned = { ...p };
      const w = Math.max(1, Number(p?.w) || 10);
      const h = Math.max(1, Number(p?.h) || 10);
      return {
        origIdx,
        piece: cloned,
        w,
        h,
        profile0: computeHorizontalProfile(cloned),
      };
    })
    .sort((a, b) => (b.h - a.h) || (b.w - a.w) || (a.origIdx - b.origIdx));

  interface PlacedEntry {
    x: number;
    h: number;
    profile: HorizontalProfile;
  }

  interface Shelf {
    y: number;
    height: number;
    cursorX: number;
    placed: PlacedEntry[];
  }

  const shelves: Shelf[] = [];

  for (const item of items) {
    let placed = false;
    for (const shelf of shelves) {
      if (item.h > shelf.height + 1.5) continue;

      const x0 = minClearanceX(shelf.placed, item.h, item.profile0, gap, marginX);
      const fits0 = x0 + item.w <= marginX + maxContentW;

      // Test grain-neutral 180° rotation for tighter nesting on tapered pieces
      const rotPiece = rotatePiece180(item.piece);
      const profile180 = computeHorizontalProfile(rotPiece);
      const x180 = minClearanceX(shelf.placed, item.h, profile180, gap, marginX);
      const fits180 = x180 + item.w <= marginX + maxContentW;

      // Prefer 180° when it saves meaningful width (>= 1.2 cm) or makes a piece fit that otherwise wouldn't
      const use180 = fits180 && (!fits0 || x180 < x0 - 1.2);

      if (use180 || fits0) {
        if (use180) {
          item.piece = rotPiece;
          item.piece.x = x180;
          item.piece.y = shelf.y;
          shelf.placed.push({ x: x180, h: item.h, profile: profile180 });
          shelf.cursorX = Math.max(shelf.cursorX, x180 + item.w + gap);
        } else {
          item.piece.x = x0;
          item.piece.y = shelf.y;
          shelf.placed.push({ x: x0, h: item.h, profile: item.profile0 });
          shelf.cursorX = Math.max(shelf.cursorX, x0 + item.w + gap);
        }
        if (item.h > shelf.height) shelf.height = item.h;
        placed = true;
        break;
      }
    }

    if (!placed) {
      let nextY = shelves.length === 0
        ? headerReserve
        : shelves[shelves.length - 1].y + shelves[shelves.length - 1].height + gap;

      // Page-edge awareness: if a piece fits on a single page height, avoid slicing it across a horizontal page break
      if (pageH > 0 && item.h <= pageH - 2.0) {
        const pageIdx = Math.floor(nextY / pageH);
        const pageBottom = (pageIdx + 1) * pageH;
        if (nextY + item.h > pageBottom && nextY > pageIdx * pageH + 1.0) {
          nextY = pageBottom + 1.5;
        }
      }

      const newShelf: Shelf = {
        y: nextY,
        height: item.h,
        cursorX: marginX + item.w + gap,
        placed: [{ x: marginX, h: item.h, profile: item.profile0 }],
      };
      item.piece.x = marginX;
      item.piece.y = nextY;
      shelves.push(newShelf);
    }
  }

  let maxRight = 25;
  let maxBottom = headerReserve + 5;
  for (const item of items) {
    const r = (Number(item.piece.x) || 0) + item.w;
    const b = (Number(item.piece.y) || 0) + item.h;
    if (r > maxRight) maxRight = r;
    if (b > maxBottom) maxBottom = b;
  }

  return {
    pieces: items.map((i) => i.piece),
    width: Math.max(maxRight + marginX, 30),
    height: Math.max(maxBottom + 3.0, 25),
  };
}

