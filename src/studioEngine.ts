import {
  CUSTOMERS_CHANGED_EVENT,
  baseToStudioMeasurements,
  deleteCustomer,
  loadCustomers,
  saveCustomers,
  studioMeasurementsToBase,
  type CustomerProfile,
} from './utils/customerStorage';
import {
  BODY_GUIDES,
  FABRIC_EASE,
  GARMENT_CONFIG,
  I18N,
  KIDS_PRESETS,
  MEASUREMENT_META,
  MULTI_SIZE_STYLES,
  POSTURE_META,
  SIZE_PRESETS,
} from './studio/i18n';
import {
  computeSeamChecks,
  escHtml,
  generatePiecesForCurrentState,
  getEffectiveEase,
  offsetPolygon,
  Pt,
  signedArea,
} from './studio/geometry';
import {
  buildSvgContent,
  computeNesting,
  getThemeColors,
  renderBusinessView,
  renderGuideAndBom,
  renderLiveBeamer,
  renderNesting,
} from './studio/renderers';
import { createExportManager, isFramedEnv, pdfEscape } from './studio/exports';
import { buildBridalCorsetGownPieces, buildExtraAccessoryPiecesFromPlan, buildMotifMarksForPiece, buildTailoredPiecesFromPlan, ExtractedPatternPlan } from './studio/photoPattern';
import { checkAndAutoFixPatternFit, validateRequiredPiecesForExport } from './studio/patternValidation';

const STORAGE_PROFILES_KEY = 'pattern_studio_profiles_v2';
const STORAGE_PROJECTS_KEY = 'pattern_studio_projects_v2';
const STORAGE_BRAND_KEY = 'pattern_studio_brand_v1';

export function initStudio(): () => void {
  const ac = new AbortController();
  const { signal } = ac;

  const memoryStorage: Record<string, string> = {};
  function safeStorageGet(key: string, fallback: string | null = null): string | null {
    try {
      const val = localStorage.getItem(key);
      if (val !== null) return val;
    } catch {}
    return Object.prototype.hasOwnProperty.call(memoryStorage, key) ? memoryStorage[key] : fallback;
  }
  function safeStorageSet(key: string, val: string) {
    memoryStorage[key] = val;
    try {
      localStorage.setItem(key, val);
    } catch {}
  }

  const state: any = {
    lang: 'ar',
    stageView: 'pattern',
    garment: 'tshirt',
    sizeGroup: 'adult',
    activeSize: 'M',
    multiSizeEnabled: false,
    multiSizes: ['S', 'M', 'L'],
    fabric: 'jersey',
    fabricRollWidth: 140,
    fabricFoldMode: 'folded',
    fabricNap: false,
    beamerDark: true,
    tableMode: false,
    seamCheckOpen: false,
    photoPatternTitle: '',
    rulerActive: false,
    rulerPts: [] as Pt[],
    m: { ...SIZE_PRESETS.M },
    posture: { shoulderSlope: 0, swayback: 0, fba: 0, bicepAdj: 0 },
    opts: {
      fit: 'regular', sleeveStyle: 'short', neckline: 'crew',
      skirtStyle: 'aline', waistband: 'classic',
      pantsFit: 'straight', riseStyle: 'mid',
      dressSkirt: 'aline', dressSleeve: 'short', dressNeck: 'crew',
      abayaFront: 'open', abayaSleeve: 'kimono', abayaBelt: 'beltYes',
      shirtBack: 'boxPleat',
      pockets: 'none', collar: 'standard', placket: 'none',
      sleeveFinish: 'standard', hemDetail: 'standard',
    },
    seamAllowance: 1.0,
    hemAllowance: 2.5,
    showSeam: true,
    showMarks: true,
    showDims: true,
    showA4: true,
    selectedPieceId: null as string | null,
    activeGuideKey: 'bust',
    checkedSteps: {} as Record<string, boolean>,
    view: { scale: 1, tx: 0, ty: 0, initialized: false },
    calc: { currency: 'EUR', fabricPrice: 14, notions: 6, hours: 3.5, hourly: 25, overhead: 15, margin: 35 },
    brand: { name: 'الكردي للخياطة', tag: 'تفصيل وباترون 1:1', logoDataUrl: '/icons/logo.jpg' },
    liveBeamer: { open: false, pxPerCm: 37.8, tx: 40, ty: 40, rot: 0, mirror: false, invert: false, color: '#22d3ee', pieceId: 'ALL' },
    cad: {
      tool: 'pan', showGrid: true, snapGrid: true, blankMode: false,
      overrides: {} as Record<string, any>,
      customPieces: [] as any[],
      draftPts: [] as Pt[],
      dartPts: [] as Pt[],
      grainPts: [] as Pt[],
      splitPts: [] as Pt[],
      buttonPts: [] as Pt[],
      curvePreview: null as { pts: Pt[]; mid: Pt } | null,
      hoverPt: null as Pt | null,
      customCounter: 1,
      undoStack: [] as any[],
      redoStack: [] as any[],
    },
  };

  try {
    const savedBrand = JSON.parse(safeStorageGet(STORAGE_BRAND_KEY, 'null') || 'null');
    if (savedBrand) state.brand = { ...state.brand, ...savedBrand };
  } catch {}

  let currentLayout: any = null;
  let currentMultiLayouts: any[] = [];
  let currentNesting: any = null;
  let currentSeamChecks: any[] = [];
  let toastTimer: any = null;

  const T = () => I18N[state.lang];
  const getPresetTable = () => (state.sizeGroup === 'kids' ? KIDS_PRESETS : SIZE_PRESETS);

  function showToast(msg: string) {
    const toast = document.getElementById('toast');
    if (!toast) return;
    toast.setAttribute('dir', T().dir);
    toast.textContent = msg;
    toast.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.add('hidden'), 4200);
  }

  const exporter = createExportManager(
    state,
    () => currentLayout || computeLayout(true),
    () => currentMultiLayouts,
    showToast,
  );

  // =========================================================================
  // CAD ENGINE
  // =========================================================================
  function cloneCadData() {
    return JSON.parse(JSON.stringify({
      overrides: state.cad.overrides,
      customPieces: state.cad.customPieces,
      blankMode: state.cad.blankMode,
    }));
  }

  function pushUndoSnapshot() {
    state.cad.undoStack.push(cloneCadData());
    if (state.cad.undoStack.length > 40) state.cad.undoStack.shift();
    state.cad.redoStack = [];
    updateUndoRedoUI();
  }

  function undoCad() {
    if (!state.cad.undoStack.length) return;
    state.cad.redoStack.push(cloneCadData());
    const prev = state.cad.undoStack.pop();
    state.cad.overrides = prev.overrides;
    state.cad.customPieces = prev.customPieces;
    state.cad.blankMode = prev.blankMode;
    recomputeAndRenderViews();
    updateUndoRedoUI();
  }

  function redoCad() {
    if (!state.cad.redoStack.length) return;
    state.cad.undoStack.push(cloneCadData());
    const next = state.cad.redoStack.pop();
    state.cad.overrides = next.overrides;
    state.cad.customPieces = next.customPieces;
    state.cad.blankMode = next.blankMode;
    recomputeAndRenderViews();
    updateUndoRedoUI();
  }

  function updateUndoRedoUI() {
    const u = document.getElementById('btnUndo') as HTMLButtonElement | null;
    const r = document.getElementById('btnRedo') as HTMLButtonElement | null;
    if (u) u.disabled = state.cad.undoStack.length === 0;
    if (r) r.disabled = state.cad.redoStack.length === 0;
    const hasEdits = Object.keys(state.cad.overrides).length > 0 || state.cad.customPieces.length > 0 || state.cad.blankMode;
    document.getElementById('btnResetManual')?.classList.toggle('hidden', !hasEdits);
  }

  function snapCoord(v: number) {
    return state.cad.snapGrid ? Math.round(v * 2) / 2 : Math.round(v * 10) / 10;
  }

  function rebuildPieceGeometry(piece: any) {
    const sa = state.seamAllowance;
    const ha = state.hemAllowance;
    const pts: Pt[] = piece.sewPts || [];
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const pt of pts) {
      if (pt[0] < minX) minX = pt[0];
      if (pt[1] < minY) minY = pt[1];
      if (pt[0] > maxX) maxX = pt[0];
      if (pt[1] > maxY) maxY = pt[1];
    }
    const isOnFoldEdge = (a: Pt, b: Pt, fe: [Pt, Pt]) => {
      const dx = fe[1][0] - fe[0][0], dy = fe[1][1] - fe[0][1];
      const len2 = dx * dx + dy * dy;
      if (len2 < 1e-6) return false;
      const len = Math.sqrt(len2);
      const checkPt = (p: Pt) => {
        const t = ((p[0] - fe[0][0]) * dx + (p[1] - fe[0][1]) * dy) / len2;
        const d = Math.abs((p[0] - fe[0][0]) * dy - (p[1] - fe[0][1]) * dx) / len;
        return d < 0.35 && t >= -0.05 && t <= 1.05;
      };
      return checkPt(a) && checkPt(b);
    };
    const allowances = pts.map((a, i) => {
      const b = pts[(i + 1) % pts.length];
      if (piece.onFold && piece.foldEdge && isOnFoldEdge(a, b, piece.foldEdge)) return 0;
      if (!piece.isCustom && ha > sa && maxY - minY > 18 && Math.abs(a[1] - maxY) < 0.3 && Math.abs(b[1] - maxY) < 0.3 && Math.abs(b[0] - a[0]) > 5) {
        return ha;
      }
      return sa;
    });
    const cutPts = (sa > 0 || ha > 0) && pts.length >= 3 ? offsetPolygon(pts, allowances) : pts.map((p) => [...p] as Pt);
    for (const pt of cutPts) {
      if (pt[0] < minX) minX = pt[0];
      if (pt[1] < minY) minY = pt[1];
      if (pt[0] > maxX) maxX = pt[0];
      if (pt[1] > maxY) maxY = pt[1];
    }
    return {
      ...piece,
      notches: Array.isArray(piece.notches) ? piece.notches : [],
      darts: Array.isArray(piece.darts) ? piece.darts : [],
      dims: Array.isArray(piece.dims) ? piece.dims : [],
      buttons: Array.isArray(piece.buttons) ? piece.buttons : [],
      annotations: Array.isArray(piece.annotations) ? piece.annotations : [],
      pdfName: piece.pdfName || piece.name || 'Pattern Piece',
      pdfCutLabel: piece.pdfCutLabel || piece.cutLabel || '1x',
      cutQty: Number.isFinite(piece.cutQty) ? piece.cutQty : 1,
      cutPts,
      w: Math.max(1, maxX - minX),
      h: Math.max(1, maxY - minY),
    };
  }

  function ensurePieceOverride(pieceId: string) {
    const cp = state.cad.customPieces.find((p: any) => p.id === pieceId);
    if (cp) {
      if (!Array.isArray(cp.buttons)) cp.buttons = [];
      if (!Array.isArray(cp.annotations)) cp.annotations = [];
      return cp;
    }
    if (!state.cad.overrides[pieceId]) {
      const live = currentLayout?.pieces.find((p: any) => p.id === pieceId);
      if (!live) return null;
      state.cad.overrides[pieceId] = {
        id: live.id,
        name: live.name,
        pdfName: live.pdfName || live.name,
        cutLabel: live.cutLabel,
        pdfCutLabel: live.pdfCutLabel || live.cutLabel,
        cutQty: Number.isFinite(live.cutQty) ? live.cutQty : 1,
        onFold: !!live.onFold,
        x: live.x,
        y: live.y,
        sewPts: (live.sewPts || []).map((p: Pt) => [...p]),
        notches: (live.notches || []).map((n: any) => ({ p: [...n.p], dir: [...n.dir], label: n.label || '' })),
        darts: (live.darts || []).map((d: Pt[]) => d.map((pt) => [...pt])),
        dims: (live.dims || []).map((dm: any) => ({ a: [...dm.a], b: [...dm.b], label: dm.label })),
        buttons: (live.buttons || []).map((b: any) => ({ p: [...b.p], angle: b.angle || 0 })),
        annotations: (live.annotations || []).map((a: any) => ({ p: [...a.p], text: a.text || '' })),
        grainline: live.grainline ? [[...live.grainline[0]], [...live.grainline[1]]] : null,
        foldEdge: live.foldEdge ? [[...live.foldEdge[0]], [...live.foldEdge[1]]] : null,
      };
    }
    const ov = state.cad.overrides[pieceId];
    if (!Array.isArray(ov.buttons)) ov.buttons = [];
    if (!Array.isArray(ov.annotations)) ov.annotations = [];
    return ov;
  }

  function findClosestEdgeOnPiece(piece: any, localX: number, localY: number) {
    const pts: Pt[] = piece.sewPts;
    let best = { idx: -1, dist: Infinity, proj: [localX, localY] as Pt, normal: [0, -1] as Pt };
    const sign = signedArea(pts) >= 0 ? 1 : -1;
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length];
      const dx = b[0] - a[0], dy = b[1] - a[1];
      const len2 = dx * dx + dy * dy || 1e-6;
      const t = Math.max(0, Math.min(1, ((localX - a[0]) * dx + (localY - a[1]) * dy) / len2));
      const px = a[0] + t * dx, py = a[1] + t * dy;
      const dist = Math.hypot(localX - px, localY - py);
      if (dist < best.dist) {
        const len = Math.sqrt(len2);
        best = { idx: i, dist, proj: [px, py], normal: [-sign * (dy / len), -sign * (-dx / len)] };
      }
    }
    return best;
  }

  function pointInPoly(pt: Pt, poly: Pt[]) {
    let inside = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const xi = poly[i][0], yi = poly[i][1], xj = poly[j][0], yj = poly[j][1];
      if ((yi > pt[1]) !== (yj > pt[1]) && pt[0] < ((xj - xi) * (pt[1] - yi)) / (yj - yi || 1e-9) + xi) {
        inside = !inside;
      }
    }
    return inside;
  }

  function findPieceAtSheetPos(sx: number, sy: number) {
    if (!currentLayout) return null;
    for (let i = currentLayout.pieces.length - 1; i >= 0; i--) {
      const p = currentLayout.pieces[i];
      if (pointInPoly([sx - p.x, sy - p.y], p.cutPts.length >= 3 ? p.cutPts : p.sewPts)) return p;
    }
    let bestP = null, bestD = 2.5;
    for (const p of currentLayout.pieces) {
      const e = findClosestEdgeOnPiece(p, sx - p.x, sy - p.y);
      if (e.dist < bestD) { bestD = e.dist; bestP = p; }
    }
    return bestP;
  }

  function createCustomPieceFromSheetPts(sheetPts: Pt[], customName?: string) {
    const cleanPts: Pt[] = [];
    for (const pt of sheetPts) {
      if (!cleanPts.length || Math.hypot(pt[0] - cleanPts[cleanPts.length - 1][0], pt[1] - cleanPts[cleanPts.length - 1][1]) > 0.2) {
        cleanPts.push(pt);
      }
    }
    if (cleanPts.length >= 2 && Math.hypot(cleanPts[0][0] - cleanPts[cleanPts.length - 1][0], cleanPts[0][1] - cleanPts[cleanPts.length - 1][1]) <= 0.2) {
      cleanPts.pop();
    }
    if (cleanPts.length < 3) return;
    pushUndoSnapshot();
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const pt of cleanPts) {
      if (pt[0] < minX) minX = pt[0];
      if (pt[1] < minY) minY = pt[1];
      if (pt[0] > maxX) maxX = pt[0];
      if (pt[1] > maxY) maxY = pt[1];
    }
    const localPts = cleanPts.map((pt): Pt => [pt[0] - minX, pt[1] - minY]);
    const w = maxX - minX, h = maxY - minY;
    const num = state.cad.customCounter++;
    const name = customName || `${T().cadCustomPieceName} ${num}`;
    const id = `custom_${Date.now()}_${num}`;
    state.cad.customPieces.push({
      id, name,
      pdfName: `Custom Piece ${num}`,
      cutLabel: T().cutLabels.cut2,
      pdfCutLabel: '1x / 2x custom',
      cutQty: 1, onFold: false, isCustom: true,
      note: state.lang === 'ar' ? 'قطعة باترون مرسومة يدوياً بأدوات الرسم.' : 'Manuell mit dem CAD-Werkzeugkasten gezeichnetes Schnittteil.',
      x: Math.max(2, minX),
      y: Math.max(15, minY),
      sewPts: localPts,
      notches: [],
      darts: [],
      buttons: [],
      annotations: [],
      dims: [{ a: [0, h - 1.5], b: [w, h - 1.5], label: `${w.toFixed(1)} cm` }],
      grainline: [[w * 0.5, Math.min(3, h * 0.2)], [w * 0.5, Math.max(h - 3, h * 0.8)]],
      foldEdge: null,
      segLengths: [],
      seams: {},
    });
    state.selectedPieceId = id;
    state.cad.draftPts = [];
    recomputeAndRenderViews();
    showToast(`${T().toastSaved}: ${name}`);
  }

  function createRectPiece(cx?: number, cy?: number) {
    const rw = Math.max(2, Math.min(150, parseFloat((document.getElementById('rectW') as HTMLInputElement)?.value || '20') || 20));
    const rh = Math.max(2, Math.min(150, parseFloat((document.getElementById('rectH') as HTMLInputElement)?.value || '30') || 30));
    const x = typeof cx === 'number' ? cx : 10;
    const y = typeof cy === 'number' ? cy : 18;
    createCustomPieceFromSheetPts([[x, y], [x + rw, y], [x + rw, y + rh], [x, y + rh]], `${T().cadCustomRectName} (${rw}×${rh})`);
  }

  function createCirclePiece(cx?: number, cy?: number) {
    const outerR = Math.max(4, Math.min(120, parseFloat((document.getElementById('circleR') as HTMLInputElement)?.value || '28') || 28));
    const rawInner = Math.max(0, Math.min(80, parseFloat((document.getElementById('circleInnerR') as HTMLInputElement)?.value || '0') || 0));
    const innerR = rawInner > 0 ? Math.min(outerR - 2, rawInner) : 0;
    const angleDeg = parseInt((document.getElementById('circleAngle') as HTMLSelectElement)?.value || '180', 10) || 180;
    const centerX = typeof cx === 'number' ? cx : 10 + outerR;
    const centerY = typeof cy === 'number' ? cy : 18 + outerR;
    const pts: Pt[] = [];
    if (angleDeg >= 360 && innerR <= 0) {
      const steps = 36;
      for (let i = 0; i < steps; i++) {
        const a = (i / steps) * Math.PI * 2;
        pts.push([centerX + Math.cos(a) * outerR, centerY + Math.sin(a) * outerR]);
      }
    } else {
      const spanDeg = angleDeg >= 360 ? 356 : angleDeg;
      const startRad = -Math.PI / 2;
      const spanRad = (spanDeg * Math.PI) / 180;
      const steps = Math.max(12, Math.round(spanDeg / 8));
      for (let i = 0; i <= steps; i++) {
        const a = startRad + (i / steps) * spanRad;
        pts.push([centerX + Math.cos(a) * outerR, centerY + Math.sin(a) * outerR]);
      }
      if (innerR > 0) {
        for (let i = steps; i >= 0; i--) {
          const a = startRad + (i / steps) * spanRad;
          pts.push([centerX + Math.cos(a) * innerR, centerY + Math.sin(a) * innerR]);
        }
      } else {
        pts.push([centerX, centerY]);
      }
    }
    const label = innerR > 0
      ? `${T().cadCustomCircleName} (R${outerR}/r${innerR} · ${angleDeg}°)`
      : `${T().cadCustomCircleName} (R${outerR} · ${angleDeg}°)`;
    createCustomPieceFromSheetPts(pts, label);
  }

  function clipPolygonHalfPlane(poly: Pt[], p1: Pt, p2: Pt, keepLeft: boolean): Pt[] {
    if (poly.length < 3) return [];
    const dx = p2[0] - p1[0], dy = p2[1] - p1[1];
    const side = (pt: Pt) => {
      const cross = (pt[0] - p1[0]) * dy - (pt[1] - p1[1]) * dx;
      return keepLeft ? cross >= -1e-6 : cross <= 1e-6;
    };
    const intersect = (a: Pt, b: Pt): Pt => {
      const ax = b[0] - a[0], ay = b[1] - a[1];
      const denom = ax * dy - ay * dx;
      if (Math.abs(denom) < 1e-9) return a;
      const t = ((p1[0] - a[0]) * dy - (p1[1] - a[1]) * dx) / denom;
      return [a[0] + t * ax, a[1] + t * ay];
    };
    const out: Pt[] = [];
    for (let i = 0; i < poly.length; i++) {
      const curr = poly[i];
      const prev = poly[(i + poly.length - 1) % poly.length];
      const currIn = side(curr);
      const prevIn = side(prev);
      if (currIn) {
        if (!prevIn) out.push(intersect(prev, curr));
        out.push(curr);
      } else if (prevIn) {
        out.push(intersect(prev, curr));
      }
    }
    const clean: Pt[] = [];
    for (const pt of out) {
      if (!clean.length || Math.hypot(pt[0] - clean[clean.length - 1][0], pt[1] - clean[clean.length - 1][1]) > 0.1) {
        clean.push(pt);
      }
    }
    if (clean.length >= 2 && Math.hypot(clean[0][0] - clean[clean.length - 1][0], clean[0][1] - clean[clean.length - 1][1]) <= 0.1) {
      clean.pop();
    }
    return clean;
  }

  function splitPieceAlongLine(p1: Pt, p2: Pt) {
    if (!currentLayout) return;
    const dx = p2[0] - p1[0], dy = p2[1] - p1[1];
    const lineLen = Math.hypot(dx, dy);
    if (lineLen < 1) { showToast(T().cadSplitMiss); return; }
    const nx = -dy / lineLen, ny = dx / lineLen;

    let target: any = null;
    let leftPoly: Pt[] = [];
    let rightPoly: Pt[] = [];
    for (let i = currentLayout.pieces.length - 1; i >= 0; i--) {
      const p = currentLayout.pieces[i];
      const lp1: Pt = [p1[0] - p.x, p1[1] - p.y];
      const lp2: Pt = [p2[0] - p.x, p2[1] - p.y];
      const l = clipPolygonHalfPlane(p.sewPts, lp1, lp2, true);
      const r = clipPolygonHalfPlane(p.sewPts, lp1, lp2, false);
      if (l.length >= 3 && r.length >= 3 && Math.abs(signedArea(l)) >= 2.0 && Math.abs(signedArea(r)) >= 2.0) {
        target = p;
        leftPoly = l;
        rightPoly = r;
        break;
      }
    }
    if (!target) {
      showToast(T().cadSplitMiss);
      return;
    }

    pushUndoSnapshot();
    const ov = ensurePieceOverride(target.id);
    if (!ov) return;
    const origX = ov.x, origY = ov.y;
    const lp1: Pt = [p1[0] - origX, p1[1] - origY];
    const lp2: Pt = [p2[0] - origX, p2[1] - origY];
    const isLeft = (pt: Pt) => (pt[0] - lp1[0]) * (lp2[1] - lp1[1]) - (pt[1] - lp1[1]) * (lp2[0] - lp1[0]) >= 0;

    const minOf = (poly: Pt[]) => poly.reduce((acc, pt) => [Math.min(acc[0], pt[0]), Math.min(acc[1], pt[1])] as Pt, [Infinity, Infinity] as Pt);
    const [lMinX, lMinY] = minOf(leftPoly);
    const [rMinX, rMinY] = minOf(rightPoly);

    const origNotches = ov.notches || [];
    const origButtons = ov.buttons || [];
    const origAnns = ov.annotations || [];
    const origDarts = ov.darts || [];

    const rightPiece: any = {
      id: `custom_split_${Date.now()}_${state.cad.customCounter++}`,
      name: `${ov.name} (B)`,
      pdfName: `${ov.pdfName || ov.name} (B)`,
      cutLabel: ov.cutLabel,
      pdfCutLabel: ov.pdfCutLabel || ov.cutLabel,
      cutQty: Number.isFinite(ov.cutQty) ? ov.cutQty : 1,
      onFold: false,
      isCustom: true,
      note: target.note || '',
      x: Math.max(1, origX + rMinX - nx * 1.1),
      y: Math.max(13, origY + rMinY - ny * 1.1),
      sewPts: rightPoly,
      notches: origNotches.filter((n: any) => !isLeft(n.p)).map((n: any) => ({ ...n, p: [...n.p], dir: [...n.dir] })),
      buttons: origButtons.filter((b: any) => !isLeft(b.p)).map((b: any) => ({ ...b, p: [...b.p] })),
      annotations: origAnns.filter((a: any) => !isLeft(a.p)).map((a: any) => ({ ...a, p: [...a.p] })),
      darts: origDarts.filter((d: Pt[]) => d.length >= 2 && !isLeft(d[1])).map((d: Pt[]) => d.map((pt) => [...pt])),
      dims: [],
      grainline: null,
      foldEdge: null,
      segLengths: [],
      seams: {},
    };
    normalizePieceLocal(rightPiece);
    const rw = Math.max(1, Math.max(...rightPiece.sewPts.map((pt: Pt) => pt[0])));
    const rh = Math.max(1, Math.max(...rightPiece.sewPts.map((pt: Pt) => pt[1])));
    rightPiece.grainline = [[rw * 0.5, Math.min(3, rh * 0.2)], [rw * 0.5, Math.max(rh - 3, rh * 0.8)]];

    ov.name = `${ov.name} (A)`;
    ov.pdfName = `${ov.pdfName || ov.name} (A)`;
    ov.x = Math.max(1, origX + lMinX + nx * 1.1);
    ov.y = Math.max(13, origY + lMinY + ny * 1.1);
    ov.sewPts = leftPoly;
    ov.notches = origNotches.filter((n: any) => isLeft(n.p));
    ov.buttons = origButtons.filter((b: any) => isLeft(b.p));
    ov.annotations = origAnns.filter((a: any) => isLeft(a.p));
    ov.darts = origDarts.filter((d: Pt[]) => d.length >= 2 && isLeft(d[1]));
    ov.onFold = false;
    ov.foldEdge = null;
    normalizePieceLocal(ov);
    const lw = Math.max(1, Math.max(...ov.sewPts.map((pt: Pt) => pt[0])));
    const lh = Math.max(1, Math.max(...ov.sewPts.map((pt: Pt) => pt[1])));
    ov.grainline = [[lw * 0.5, Math.min(3, lh * 0.2)], [lw * 0.5, Math.max(lh - 3, lh * 0.8)]];

    state.cad.customPieces.push(rightPiece);
    state.selectedPieceId = rightPiece.id;
    recomputeAndRenderViews();
    showToast(T().cadSplitDone);
  }

  function sampleQuadBezier(a: Pt, mid: Pt, b: Pt, steps = 6): Pt[] {
    const ctrl: Pt = [2 * mid[0] - 0.5 * (a[0] + b[0]), 2 * mid[1] - 0.5 * (a[1] + b[1])];
    const pts: Pt[] = [];
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const mt = 1 - t;
      pts.push([
        mt * mt * a[0] + 2 * mt * t * ctrl[0] + t * t * b[0],
        mt * mt * a[1] + 2 * mt * t * ctrl[1] + t * t * b[1],
      ]);
    }
    return pts;
  }

  function normalizePieceLocal(obj: any) {
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const pt of obj.sewPts) {
      if (pt[0] < minX) minX = pt[0];
      if (pt[1] < minY) minY = pt[1];
      if (pt[0] > maxX) maxX = pt[0];
      if (pt[1] > maxY) maxY = pt[1];
    }
    const shift = (p: Pt): Pt => [p[0] - minX, p[1] - minY];
    if (Number.isFinite(obj.x)) obj.x = Math.max(0.5, obj.x + minX);
    if (Number.isFinite(obj.y)) obj.y = Math.max(0.5, obj.y + minY);
    obj.sewPts = obj.sewPts.map(shift);
    if (obj.notches) obj.notches = obj.notches.map((n: any) => ({ ...n, p: shift(n.p) }));
    if (obj.darts) obj.darts = obj.darts.map((d: Pt[]) => d.map(shift));
    if (obj.buttons) obj.buttons = obj.buttons.map((b: any) => ({ ...b, p: shift(b.p) }));
    if (obj.annotations) obj.annotations = obj.annotations.map((a: any) => ({ ...a, p: shift(a.p) }));
    if (obj.grainline) obj.grainline = [shift(obj.grainline[0]), shift(obj.grainline[1])];
    if (obj.foldEdge) obj.foldEdge = [shift(obj.foldEdge[0]), shift(obj.foldEdge[1])];
    const w = Math.max(1, maxX - minX), h = Math.max(1, maxY - minY);
    obj.dims = [
      { a: [0, h - 1.5], b: [w, h - 1.5], label: `${w.toFixed(1)} cm` },
      { a: [1.5, 0], b: [1.5, h], label: `${h.toFixed(1)} cm` },
    ];
  }

  function unfoldSelectedPiece() {
    const id = state.selectedPieceId;
    if (!id) return;
    pushUndoSnapshot();
    const obj = ensurePieceOverride(id);
    if (!obj || obj.sewPts.length < 3) return;
    let minX = Infinity;
    for (const pt of obj.sewPts) if (pt[0] < minX) minX = pt[0];
    const mirrorPt = ([x, y]: Pt): Pt => [2 * minX - x, y];
    const mirrored = [...obj.sewPts].reverse().map(mirrorPt);
    const combined: Pt[] = [];
    for (const pt of [...obj.sewPts, ...mirrored]) {
      if (!combined.length || Math.hypot(pt[0] - combined[combined.length - 1][0], pt[1] - combined[combined.length - 1][1]) > 0.25) {
        combined.push(pt);
      }
    }
    obj.sewPts = combined;
    if (obj.darts?.length) obj.darts = [...obj.darts, ...obj.darts.map((d: Pt[]) => d.map(mirrorPt))];
    if (obj.notches?.length) {
      obj.notches = [...obj.notches, ...obj.notches.map((n: any) => ({ p: mirrorPt(n.p), dir: [-n.dir[0], n.dir[1]], label: n.label || '' }))];
    }
    if (obj.buttons?.length) {
      obj.buttons = [...obj.buttons, ...obj.buttons.map((b: any) => ({ p: mirrorPt(b.p), angle: Math.PI - (b.angle || 0) }))];
    }
    obj.onFold = false;
    obj.foldEdge = null;
    obj.cutLabel = state.lang === 'ar' ? '1× كامل (مفتوح)' : '1× komplett (aufgeklappt)';
    obj.pdfCutLabel = '1x full (unfolded)';
    normalizePieceLocal(obj);
    recomputeAndRenderViews();
  }

  function rotateSelectedPiece90() {
    const id = state.selectedPieceId;
    if (!id) return;
    pushUndoSnapshot();
    const obj = ensurePieceOverride(id);
    if (!obj) return;
    const rot = ([x, y]: Pt): Pt => [-y, x];
    obj.sewPts = obj.sewPts.map(rot);
    if (obj.notches) obj.notches = obj.notches.map((n: any) => ({ ...n, p: rot(n.p), dir: rot(n.dir) }));
    if (obj.darts) obj.darts = obj.darts.map((d: Pt[]) => d.map(rot));
    if (obj.buttons) obj.buttons = obj.buttons.map((b: any) => ({ ...b, p: rot(b.p), angle: (b.angle || 0) + Math.PI / 2 }));
    if (obj.annotations) obj.annotations = obj.annotations.map((a: any) => ({ ...a, p: rot(a.p) }));
    if (obj.grainline) obj.grainline = [rot(obj.grainline[0]), rot(obj.grainline[1])];
    if (obj.onFold) {
      obj.onFold = false;
      obj.cutLabel = state.lang === 'ar' ? '1× (مُدار 90°)' : '1× (90° gedreht)';
      obj.pdfCutLabel = '1x (rotated 90 deg)';
    }
    obj.foldEdge = null;
    normalizePieceLocal(obj);
    recomputeAndRenderViews();
  }

  function mirrorSelectedPiece() {
    const id = state.selectedPieceId;
    if (!id) return;
    pushUndoSnapshot();
    const obj = ensurePieceOverride(id);
    if (!obj) return;
    const flip = ([x, y]: Pt): Pt => [-x, y];
    obj.sewPts = obj.sewPts.map(flip).reverse();
    if (obj.notches) obj.notches = obj.notches.map((n: any) => ({ ...n, p: flip(n.p), dir: flip(n.dir) }));
    if (obj.darts) obj.darts = obj.darts.map((d: Pt[]) => d.map(flip));
    if (obj.buttons) obj.buttons = obj.buttons.map((b: any) => ({ ...b, p: flip(b.p), angle: Math.PI - (b.angle || 0) }));
    if (obj.annotations) obj.annotations = obj.annotations.map((a: any) => ({ ...a, p: flip(a.p) }));
    if (obj.grainline) obj.grainline = [flip(obj.grainline[0]), flip(obj.grainline[1])];
    if (obj.onFold) {
      obj.onFold = false;
      obj.cutLabel = state.lang === 'ar' ? '1× (معكوس)' : '1× (gespiegelt)';
      obj.pdfCutLabel = '1x (mirrored)';
    }
    obj.foldEdge = null;
    normalizePieceLocal(obj);
    recomputeAndRenderViews();
  }

  function duplicateSelectedPiece() {
    const live = currentLayout?.pieces.find((p: any) => p.id === state.selectedPieceId);
    if (!live) return;
    pushUndoSnapshot();
    const num = state.cad.customCounter++;
    const id = `custom_dup_${Date.now()}_${num}`;
    state.cad.customPieces.push({
      ...JSON.parse(JSON.stringify(live)),
      id,
      name: `${live.name} (${num})`,
      pdfName: `${live.pdfName || live.name} (${num})`,
      isCustom: true,
      x: live.x + 6,
      y: live.y + 6,
    });
    state.selectedPieceId = id;
    recomputeAndRenderViews();
  }

  function deleteSelectedPiece() {
    const id = state.selectedPieceId;
    if (!id) return;
    pushUndoSnapshot();
    const cIdx = state.cad.customPieces.findIndex((p: any) => p.id === id);
    if (cIdx >= 0) state.cad.customPieces.splice(cIdx, 1);
    else state.cad.overrides[id] = { ...(state.cad.overrides[id] || {}), deleted: true };
    state.selectedPieceId = null;
    recomputeAndRenderViews();
  }

  function scaleSelectedPiece(factor: number) {
    const id = state.selectedPieceId;
    if (!id) return;
    pushUndoSnapshot();
    const obj = ensurePieceOverride(id);
    if (!obj || !Array.isArray(obj.sewPts) || obj.sewPts.length < 3) return;
    const sc = (pt: Pt): Pt => [pt[0] * factor, pt[1] * factor];
    obj.sewPts = obj.sewPts.map(sc);
    if (Array.isArray(obj.notches)) obj.notches = obj.notches.map((n: any) => ({ ...n, p: sc(n.p) }));
    if (Array.isArray(obj.darts)) obj.darts = obj.darts.map((d: Pt[]) => d.map(sc));
    if (Array.isArray(obj.buttons)) obj.buttons = obj.buttons.map((b: any) => ({ ...b, p: sc(b.p) }));
    if (Array.isArray(obj.annotations)) obj.annotations = obj.annotations.map((a: any) => ({ ...a, p: sc(a.p) }));
    if (Array.isArray(obj.grainline)) obj.grainline = [sc(obj.grainline[0]), sc(obj.grainline[1])];
    if (Array.isArray(obj.foldEdge)) obj.foldEdge = [sc(obj.foldEdge[0]), sc(obj.foldEdge[1])];
    normalizePieceLocal(obj);
    recomputeAndRenderViews();
  }

  function setCadTool(tool: string) {
    state.cad.tool = tool;
    state.cad.draftPts = [];
    state.cad.dartPts = [];
    state.cad.grainPts = [];
    state.cad.splitPts = [];
    state.cad.buttonPts = [];
    state.cad.curvePreview = null;
    state.rulerActive = tool === 'ruler';
    if (tool !== 'ruler') state.rulerPts = [];
    const ro = document.getElementById('rulerReadout');
    if (ro) {
      if (state.rulerActive) { ro.textContent = T().rulerHint; ro.classList.remove('hidden'); }
      else ro.classList.add('hidden');
    }
    renderCadToolbar();
    renderPattern2D();
  }

  function renderCadToolbar() {
    const t = T();
    const tool = state.cad.tool;
    document.querySelectorAll<HTMLElement>('.cad-tool-btn').forEach((b) => {
      const active = b.dataset.tool === tool;
      b.title = t.cadTools[b.dataset.tool || 'pan']?.name || b.dataset.tool || '';
      b.className = `cad-tool-btn w-8 h-8 rounded-lg flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
        active
          ? 'bg-[var(--primary)] text-[var(--primary-foreground)] shadow-sm'
          : 'bg-transparent text-[var(--muted-foreground)] hover:bg-[var(--secondary)] hover:text-[var(--foreground)]'
      }`;
    });
    const info = t.cadTools[tool] || t.cadTools.pan;
    const badge = document.getElementById('cadToolBadge');
    const hint = document.getElementById('cadToolHint');
    if (badge) badge.textContent = info.name;
    if (hint) hint.textContent = info.hint;
    const toggleEl = (id: string, hide: boolean) => {
      const el = document.getElementById(id);
      if (!el) return;
      el.classList.toggle('hidden', hide);
      el.style.display = hide ? 'none' : '';
    };
    toggleEl('cadActionBar', tool === 'pan');
    toggleEl('cadPolyControls', tool !== 'poly');
    toggleEl('cadRectControls', tool !== 'rect');
    toggleEl('cadCircleControls', tool !== 'circle');
    toggleEl('cadButtonControls', tool !== 'buttons');
    toggleEl('cadNoteControls', tool !== 'note');
    toggleEl('cadSpreadControls', tool !== 'spread');
    toggleEl('cadOffsetControls', tool !== 'offset');
    toggleEl('cadPleatControls', tool !== 'pleat');
    (state.cad as any).spreadPts = [];
    (state.cad as any).joinFirstId = null;
    if (tool !== 'pan') toggleEl('pieceInspector', true);
    const vpEl = document.getElementById('viewport');
    if (vpEl) vpEl.style.cursor = tool === 'pan' ? 'grab' : tool === 'move' ? 'move' : 'crosshair';
    const blankBtn = document.getElementById('btnBlankCanvas');
    if (blankBtn) {
      blankBtn.textContent = state.cad.blankMode ? t.cadBlankOn : t.cadBlankOff;
      blankBtn.classList.toggle('bg-[var(--primary)]', state.cad.blankMode);
      blankBtn.classList.toggle('text-[var(--primary-foreground)]', state.cad.blankMode);
    }
    updateUndoRedoUI();
  }

  // =========================================================================
  // LAYOUT & MULTI-SIZE GRADING
  // =========================================================================
  function computeLayout(applyManual = true) {
    const margin = 3, gap = 4, maxRowWidth = 116;
    let cx = margin, cy = margin + 14, rowH = 0, maxW = 80, maxH = 85;
    const placed: any[] = [];

    if (!applyManual || !state.cad.blankMode) {
      const pieces = generatePiecesForCurrentState(state);
      for (const p of pieces) {
        if (cx > margin && cx + p.w + margin > maxRowWidth) {
          cx = margin;
          cy += rowH + gap;
          rowH = 0;
        }
        let finalPiece = { ...p, x: cx, y: cy };
        if (applyManual && state.cad.overrides[p.id]) {
          const ov = state.cad.overrides[p.id];
          if (ov.deleted) {
            cx += p.w + gap;
            if (p.h > rowH) rowH = p.h;
            continue;
          }
          finalPiece = rebuildPieceGeometry({
            ...finalPiece,
            name: ov.name || finalPiece.name,
            cutLabel: ov.cutLabel || finalPiece.cutLabel,
            onFold: ov.onFold ?? finalPiece.onFold,
            x: typeof ov.x === 'number' ? ov.x : finalPiece.x,
            y: typeof ov.y === 'number' ? ov.y : finalPiece.y,
            sewPts: ov.sewPts ? ov.sewPts.map((pt: Pt) => [...pt]) : finalPiece.sewPts,
            notches: ov.notches ? ov.notches.map((n: any) => ({ ...n, p: [...n.p], dir: [...n.dir] })) : finalPiece.notches,
            darts: ov.darts ? ov.darts.map((d: Pt[]) => d.map((pt) => [...pt])) : finalPiece.darts,
            buttons: ov.buttons ? ov.buttons.map((b: any) => ({ ...b, p: [...b.p] })) : finalPiece.buttons,
            annotations: ov.annotations ? ov.annotations.map((a: any) => ({ ...a, p: [...a.p] })) : finalPiece.annotations,
            grainline: ov.grainline !== undefined ? ov.grainline : finalPiece.grainline,
            foldEdge: ov.foldEdge !== undefined ? ov.foldEdge : finalPiece.foldEdge,
          });
        }
        placed.push(finalPiece);
        cx += p.w + gap;
        if (p.h > rowH) rowH = p.h;
        if (finalPiece.x + finalPiece.w + margin > maxW) maxW = finalPiece.x + finalPiece.w + margin;
        if (finalPiece.y + finalPiece.h + margin > maxH) maxH = finalPiece.y + finalPiece.h + margin;
      }
    }

    if (applyManual) {
      for (const cp of state.cad.customPieces) {
        const rebuilt = rebuildPieceGeometry({ ...cp, sewPts: cp.sewPts.map((pt: Pt) => [...pt]) });
        placed.push(rebuilt);
        if (rebuilt.x + rebuilt.w + margin > maxW) maxW = rebuilt.x + rebuilt.w + margin;
        if (rebuilt.y + rebuilt.h + margin > maxH) maxH = rebuilt.y + rebuilt.h + margin;
      }
    }

    const planMotifs = (state as any).photoPlan?.motifs || [];
    for (const p of placed) {
      const ovMarks = state.cad.overrides[p.id]?.motifMarks;
      p.motifMarks = Array.isArray(ovMarks) ? ovMarks : buildMotifMarksForPiece(p, planMotifs);
    }

    const totalH = Math.max(maxH, cy + rowH + margin), totalW = Math.max(maxW, 85);
    const tileW = 19.0, tileH = 27.7;
    const cols = Math.max(1, Math.ceil(totalW / tileW));
    const rows = Math.max(1, Math.ceil(totalH / tileH));

    return { pieces: placed, width: totalW, height: totalH, tileW, tileH, cols, rows, a4Pages: cols * rows };
  }

  function computeMultiSizeLayouts() {
    if (!state.multiSizeEnabled || state.multiSizes.length < 2 || state.cad.blankMode) return [];
    const table = getPresetTable();
    const allKeys = Object.keys(table);
    const selected = allKeys.filter((k) => state.multiSizes.includes(k));
    if (selected.length < 2) return [];

    const savedM = { ...state.m };
    const results: any[] = [];
    try {
      const largestKey = selected[selected.length - 1];
      state.m = { ...table[largestKey] };
      const masterLayout = computeLayout(false);

      for (const sk of selected) {
        state.m = { ...table[sk] };
        const pieces = generatePiecesForCurrentState(state);
        const anchored = pieces.map((p: any, i: number) => {
          const slot = masterLayout.pieces[i] || { x: 3, y: 17 };
          return { ...p, x: slot.x, y: slot.y };
        });
        const colorIdx = Math.max(0, allKeys.indexOf(sk));
        results.push({
          size: sk,
          style: MULTI_SIZE_STYLES[colorIdx % MULTI_SIZE_STYLES.length],
          pieces: anchored,
          width: masterLayout.width,
          height: masterLayout.height,
          tileW: masterLayout.tileW,
          tileH: masterLayout.tileH,
          cols: masterLayout.cols,
          rows: masterLayout.rows,
          a4Pages: masterLayout.a4Pages,
        });
      }
    } finally {
      state.m = savedM;
    }
    return results;
  }

  // =========================================================================
  // MEASUREMENT ASSISTANT, PROFILES & PROJECTS
  // =========================================================================
  function getSavedProfiles(): CustomerProfile[] {
    return loadCustomers().customers;
  }

  function renderProfilesList() {
    const t = T();
    const profiles = getSavedProfiles();
    const sel = document.getElementById('quickProfileSelect');
    if (sel) {
      sel.innerHTML = `<option value="">${escHtml(t.noProfileOption)}</option>` +
        profiles.map((pr, i) => `<option value="${i}">${escHtml(pr.name)}</option>`).join('');
    }
    const listEl = document.getElementById('profilesList');
    if (!listEl) return;
    if (!profiles.length) {
      listEl.innerHTML = `<div class="text-[var(--muted-foreground)] py-2">${escHtml(t.noProfiles)}</div>`;
      return;
    }
    listEl.innerHTML = profiles
      .map((pr, idx) => `
        <div class="p-2 rounded border border-[var(--border)] bg-[var(--background)] flex items-center justify-between gap-2">
          <div class="min-w-0">
            <div class="font-medium truncate">${escHtml(pr.name)}</div>
            <div class="text-[var(--muted-foreground)] font-mono" dir="ltr">B:${pr.measurements.bustCm} W:${pr.measurements.waistCm} H:${pr.measurements.hipCm}</div>
          </div>
          <div class="flex items-center gap-1 shrink-0">
            <button data-load-prof="${idx}" class="px-2 py-1 rounded bg-[var(--secondary)] text-[var(--secondary-foreground)]">${escHtml(t.loadBtn)}</button>
            <button data-del-prof="${pr.id}" class="px-2 py-1 rounded border border-[var(--border)] text-[var(--muted-foreground)] hover:text-[var(--error)]">${escHtml(t.delBtn)}</button>
          </div>
        </div>
      `)
      .join('');
    listEl.querySelectorAll<HTMLElement>('[data-load-prof]').forEach((b) => {
      b.addEventListener('click', () => loadProfile(parseInt(b.dataset.loadProf || '0', 10)));
    });
    listEl.querySelectorAll<HTMLElement>('[data-del-prof]').forEach((b) => {
      b.addEventListener('click', () => {
        const id = b.dataset.delProf || '';
        if (!id) return;
        deleteCustomer(getSavedProfiles(), id);
        renderProfilesList();
      });
    });
  }

  function loadProfile(idx: number) {
    const pr = getSavedProfiles()[idx];
    if (!pr) return;
    const baseMapped = baseToStudioMeasurements(pr.measurements);
    state.m = { ...state.m, ...(pr.studioMeasurements || {}), ...baseMapped };
    if (pr.studioPosture) state.posture = { ...state.posture, ...pr.studioPosture };
    state.activeSize = 'custom';
    renderAll();
    showToast(`${T().toastLoaded}: ${pr.name}`);
  }

  window.addEventListener(CUSTOMERS_CHANGED_EVENT, renderProfilesList);
  window.addEventListener('storage', (e) => {
    if (e.key === 'alkurdi_customers_v1') renderProfilesList();
  });

  function renderMeasureAssistant() {
    const t = T(), c = getThemeColors();
    const keys = Object.keys(MEASUREMENT_META);
    const pillsBox = document.getElementById('measurePills');
    if (pillsBox) {
      pillsBox.innerHTML = keys
        .map((k) => `
          <button data-guide="${k}" class="px-2 py-1 rounded text-xs border transition-colors ${
            state.activeGuideKey === k
              ? 'bg-[var(--primary)] text-[var(--primary-foreground)] border-[var(--primary)]'
              : 'bg-[var(--background)] text-[var(--muted-foreground)] border-[var(--border)] hover:text-[var(--foreground)]'
          }">${escHtml(t.meas[k])}</button>
        `)
        .join('');
      pillsBox.querySelectorAll<HTMLElement>('button').forEach((b) => {
        b.addEventListener('click', () => {
          state.activeGuideKey = b.dataset.guide || 'bust';
          renderMeasureAssistant();
        });
      });
    }

    const k = state.activeGuideKey;
    const gName = document.getElementById('activeGuideName');
    const gText = document.getElementById('activeGuideText');
    const gVal = document.getElementById('activeGuideVal');
    if (gName) gName.textContent = t.meas[k];
    if (gText) gText.textContent = t.measHelp[k];
    if (gVal) gVal.textContent = `${state.m[k]} ${t.cmUnit}`;

    const g = BODY_GUIDES[k];
    let guideSvg = '';
    if (g.type === 'horiz') {
      guideSvg = `<line x1="${g.x1}" y1="${g.y}" x2="${g.x2}" y2="${g.y}" stroke="${c.primary}" stroke-width="3.5" stroke-dasharray="6 3"/><circle cx="${g.x1}" cy="${g.y}" r="4" fill="${c.primary}"/><circle cx="${g.x2}" cy="${g.y}" r="4" fill="${c.primary}"/>`;
    } else if (g.type === 'vert') {
      guideSvg = `<line x1="${g.x}" y1="${g.y1}" x2="${g.x}" y2="${g.y2}" stroke="${c.primary}" stroke-width="3.5" stroke-dasharray="6 3"/><circle cx="${g.x}" cy="${g.y1}" r="4" fill="${c.primary}"/><circle cx="${g.x}" cy="${g.y2}" r="4" fill="${c.primary}"/>`;
    } else {
      guideSvg = `<line x1="${g.x1}" y1="${g.y1}" x2="${g.x2}" y2="${g.y2}" stroke="${c.primary}" stroke-width="3.5" stroke-dasharray="6 3"/><circle cx="${g.x1}" cy="${g.y1}" r="4" fill="${c.primary}"/><circle cx="${g.x2}" cy="${g.y2}" r="4" fill="${c.primary}"/>`;
    }
    const diag = document.getElementById('bodyDiagramSvg');
    if (diag) {
      diag.innerHTML = `<g fill="${c.muted}" fill-opacity="0.16" stroke="${c.muted}" stroke-width="1.6"><ellipse cx="110" cy="36" rx="17" ry="22"/><path d="M98,56 L98,70 L64,80 L44,182 L56,185 L72,106 L74,146 L68,180 L76,320 L98,320 L107,194 L113,194 L122,320 L144,320 L152,180 L146,146 L148,106 L164,185 L176,182 L156,80 L122,70 L122,56 Z"/></g>${guideSvg}`;
    }

    const buildSel = document.getElementById('estBuild') as HTMLSelectElement | null;
    if (buildSel) {
      const prevBuild = buildSel.value || 'average';
      buildSel.innerHTML = Object.entries(t.builds).map(([bk, bl]) => `<option value="${bk}">${escHtml(bl)}</option>`).join('');
      buildSel.value = prevBuild;
    }
    renderProfilesList();
  }

  function runSmartEstimate() {
    const h = Math.max(140, Math.min(210, parseFloat((document.getElementById('estHeight') as HTMLInputElement)?.value || '168') || 168));
    const w = Math.max(40, Math.min(150, parseFloat((document.getElementById('estWeight') as HTMLInputElement)?.value || '64') || 64));
    const build = (document.getElementById('estBuild') as HTMLSelectElement)?.value || 'average';
    const bmi = w / ((h / 100) * (h / 100));
    const mod = ({
      slim: { b: -3, w: -4, h: -3, sh: -0.5 },
      average: { b: 0, w: 0, h: 0, sh: 0 },
      athletic: { b: 3, w: -1, h: -1, sh: 2.0 },
      curvy: { b: 4, w: -2, h: 6, sh: -0.5 },
    } as any)[build];
    const round05 = (v: number) => Math.round(v * 2) / 2;
    state.m.bust = Math.round(Math.max(76, Math.min(140, 44 + bmi * 2.15 + mod.b)));
    state.m.waist = Math.round(Math.max(58, Math.min(130, 26 + bmi * 2.18 + mod.w)));
    state.m.hip = Math.round(Math.max(80, Math.min(150, 50 + bmi * 2.22 + mod.h)));
    state.m.shoulder = round05(Math.max(35, Math.min(54, h * 0.242 + mod.sh)));
    state.m.backLength = round05(Math.max(36, Math.min(50, h * 0.248)));
    state.m.topLength = Math.round(Math.max(52, Math.min(82, h * 0.38)));
    state.m.sleeveLength = Math.round(Math.max(50, Math.min(70, h * 0.355)));
    state.m.skirtLength = Math.round(Math.max(45, Math.min(95, h * 0.355)));
    state.m.dressLength = Math.round(Math.max(84, Math.min(135, h * 0.605)));
    state.m.inseam = Math.round(Math.max(64, Math.min(92, h * 0.46)));
    state.m.rise = round05(Math.max(21, Math.min(34, h * 0.154 + (bmi - 22) * 0.25)));
    state.activeSize = 'custom';
    renderAll();
    showToast(T().toastEstimated);
  }

  function serializeProject() {
    return {
      garment: state.garment, sizeGroup: state.sizeGroup, activeSize: state.activeSize,
      fabric: state.fabric, fabricRollWidth: state.fabricRollWidth, fabricFoldMode: state.fabricFoldMode,
      m: state.m, posture: state.posture, opts: state.opts,
      seamAllowance: state.seamAllowance, hemAllowance: state.hemAllowance,
      cad: { overrides: state.cad.overrides, customPieces: state.cad.customPieces, blankMode: state.cad.blankMode },
    };
  }

  function applyProjectData(data: any) {
    if (!data || typeof data !== 'object') return;
    // Rule 1: Strictly clear previous project pieces before loading a new project
    state.cad.customPieces = [];
    state.cad.overrides = {};
    state.cad.blankMode = false;
    state.selectedPieceId = null;
    state.photoPatternTitle = '';
    (state as any).photoGeo = null;
    (state as any).photoPlan = null;

    if (data.garment && GARMENT_CONFIG[data.garment]) state.garment = data.garment;
    if (data.sizeGroup) {
      state.sizeGroup = data.sizeGroup;
      state.multiSizes = state.sizeGroup === 'kids' ? ['110', '122', '134'] : ['S', 'M', 'L'];
    }
    if (data.activeSize) state.activeSize = data.activeSize;
    if (data.fabric && FABRIC_EASE[data.fabric]) state.fabric = data.fabric;
    if (data.fabricRollWidth) state.fabricRollWidth = data.fabricRollWidth;
    if (data.fabricFoldMode) state.fabricFoldMode = data.fabricFoldMode;
    if (data.m) state.m = { ...state.m, ...data.m };
    if (data.posture) state.posture = { ...state.posture, ...data.posture };
    if (data.opts) state.opts = { ...state.opts, ...data.opts };
    if (data.cad) {
      state.cad.overrides = data.cad.overrides || {};
      state.cad.customPieces = (Array.isArray(data.cad.customPieces) ? data.cad.customPieces : []).map((cp: any, i: number) => ({
        ...cp,
        id: cp.id || `custom_imp_${Date.now()}_${i}`,
        name: cp.name || `Piece ${i + 1}`,
        pdfName: cp.pdfName || cp.name || `Custom Piece ${i + 1}`,
        cutLabel: cp.cutLabel || T().cutLabels.cut2,
        pdfCutLabel: cp.pdfCutLabel || '1x / 2x custom',
        cutQty: Number.isFinite(cp.cutQty) ? cp.cutQty : 1,
        onFold: !!cp.onFold,
        isCustom: true,
        sewPts: Array.isArray(cp.sewPts) ? cp.sewPts : [],
        notches: Array.isArray(cp.notches) ? cp.notches : [],
        darts: Array.isArray(cp.darts) ? cp.darts : [],
        buttons: Array.isArray(cp.buttons) ? cp.buttons : [],
        annotations: Array.isArray(cp.annotations) ? cp.annotations : [],
        dims: Array.isArray(cp.dims) ? cp.dims : [],
        grainline: cp.grainline || null,
        foldEdge: cp.foldEdge || null,
      }));
      state.cad.blankMode = !!data.cad.blankMode;
    }
    state.cad.undoStack = [];
    state.cad.redoStack = [];
    state.selectedPieceId = null;
    if (typeof data.seamAllowance === 'number') {
      state.seamAllowance = data.seamAllowance;
      const saEl = document.getElementById('seamAllowance') as HTMLInputElement | null;
      const saVal = document.getElementById('seamAllowanceVal');
      if (saEl) saEl.value = String(data.seamAllowance);
      if (saVal) saVal.textContent = `${data.seamAllowance.toFixed(1)} cm`;
    }
    if (typeof data.hemAllowance === 'number') {
      state.hemAllowance = data.hemAllowance;
      const haEl = document.getElementById('hemAllowance') as HTMLInputElement | null;
      const haVal = document.getElementById('hemAllowanceVal');
      if (haEl) haEl.value = String(data.hemAllowance);
      if (haVal) haVal.textContent = `${data.hemAllowance.toFixed(1)} cm`;
    }
    state.view.initialized = false;
    renderAll();
  }

  function getSavedProjects(): any[] {
    try { return JSON.parse(safeStorageGet(STORAGE_PROJECTS_KEY, '[]') || '[]'); } catch { return []; }
  }
  function setSavedProjects(list: any[]) {
    safeStorageSet(STORAGE_PROJECTS_KEY, JSON.stringify(list));
  }

  function renderProjectsModal() {
    const t = T();
    const list = getSavedProjects();
    const box = document.getElementById('projectsList');
    if (!box) return;
    if (!list.length) {
      box.innerHTML = `<div class="text-[var(--muted-foreground)] py-2">${escHtml(t.noProjects)}</div>`;
      return;
    }
    box.innerHTML = list
      .map((pr, idx) => `
        <div class="p-2.5 rounded border border-[var(--border)] bg-[var(--background)] flex items-center justify-between gap-2">
          <div class="min-w-0">
            <div class="font-semibold truncate">${escHtml(pr.name)}</div>
            <div class="text-[var(--muted-foreground)]">${escHtml(t.garmentsTab[pr.data.garment] || pr.data.garment)} · ${escHtml(pr.date)}</div>
          </div>
          <div class="flex items-center gap-1 shrink-0">
            <button data-load-proj="${idx}" class="px-2 py-1 rounded bg-[var(--secondary)] text-[var(--secondary-foreground)] cursor-pointer">${escHtml(t.loadBtn)}</button>
            <button data-del-proj="${idx}" class="px-2 py-1 rounded border border-[var(--border)] text-[var(--muted-foreground)] cursor-pointer">${escHtml(t.delBtn)}</button>
          </div>
        </div>
      `)
      .join('');
    box.querySelectorAll<HTMLElement>('[data-load-proj]').forEach((b) => {
      b.addEventListener('click', () => {
        const item = getSavedProjects()[parseInt(b.dataset.loadProj || '0', 10)];
        if (item) {
          applyProjectData(item.data);
          document.getElementById('projectsModal')?.classList.add('hidden');
          showToast(`${T().toastLoaded}: ${item.name}`);
        }
      });
    });
    box.querySelectorAll<HTMLElement>('[data-del-proj]').forEach((b) => {
      b.addEventListener('click', () => {
        const arr = getSavedProjects();
        arr.splice(parseInt(b.dataset.delProj || '0', 10), 1);
        setSavedProjects(arr);
        renderProjectsModal();
      });
    });
  }

  function copyTextSynchronously(text: string) {
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.left = '-9999px';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      ta.remove();
      if (ok) return true;
    } catch {}
    return false;
  }

  function shareProjectLink() {
    const jsonStr = JSON.stringify(serializeProject(), null, 2);
    const encoded = btoa(unescape(encodeURIComponent(JSON.stringify(serializeProject()))));
    const base = location.href.split('#')[0];
    const isUsableUrl = base && !base.startsWith('about:') && !base.startsWith('data:');
    const shareStr = isUsableUrl ? `${base}#project=${encoded}` : jsonStr;
    try { if (isUsableUrl) location.hash = `project=${encoded}`; } catch {}
    const copied = copyTextSynchronously(shareStr);
    if (copied) {
      showToast(T().toastShared);
    } else if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(shareStr).then(() => showToast(T().toastShared)).catch(() => {
        exporter.deliverExport({
          blob: new Blob([shareStr], { type: 'text/plain;charset=utf-8' }),
          filename: `share_${state.garment}_${state.activeSize}.txt`,
          kind: 'json',
          metaText: 'Shareable Project Link / Backup',
          rawText: shareStr,
        });
      });
    } else {
      exporter.deliverExport({
        blob: new Blob([shareStr], { type: 'text/plain;charset=utf-8' }),
        filename: `share_${state.garment}_${state.activeSize}.txt`,
        kind: 'json',
        metaText: 'Shareable Project Link / Backup',
        rawText: shareStr,
      });
    }
  }

  // =========================================================================
  // UI RENDERING & ORCHESTRATION
  // =========================================================================
  function renderSeamChecks() {
    const panel = document.getElementById('seamCheckPanel');
    const grid = document.getElementById('seamCheckGrid');
    const dot = document.getElementById('seamCheckStatusDot');
    if (!panel || !grid || !dot) return;
    panel.classList.toggle('hidden', !state.seamCheckOpen);
    const allOk = currentSeamChecks.every((c) => c.ok);
    dot.className = `w-2 h-2 rounded-full inline-block ${allOk ? 'bg-emerald-500' : 'bg-amber-500'}`;
    grid.innerHTML = currentSeamChecks
      .map((c) => `
        <div class="p-2 rounded border border-[var(--border)] bg-[var(--background)] flex items-center justify-between gap-2">
          <div class="min-w-0">
            <div class="font-medium truncate text-[var(--foreground)]">${escHtml(c.title)}</div>
            <div class="text-[var(--muted-foreground)] font-mono" dir="ltr">${c.lenA} cm ↔ ${c.lenB} cm</div>
          </div>
          <span class="px-1.5 py-0.5 rounded font-mono text-white shrink-0 ${c.ok ? 'bg-emerald-600' : 'bg-amber-600'}" dir="ltr">
            Δ ${c.diff >= 0 ? '+' : ''}${c.diff.toFixed(1)}
          </span>
        </div>
      `)
      .join('');
  }

  function applyLanguageTexts() {
    const t = T();
    document.documentElement.lang = state.lang;
    document.documentElement.dir = t.dir;
    window.dispatchEvent(new CustomEvent('studio:langchange', { detail: state.lang }));

    const setTxt = (id: string, v: string) => { const el = document.getElementById(id); if (el) el.textContent = v; };
    setTxt('appTitle', t.appTitle);
    setTxt('appSubtitle', t.appSubtitle);
    setTxt('lblBtnProjects', t.btnProjects);
    setTxt('lblBtnShare', t.btnShare);
    setTxt('lblBtnTable', t.btnTable);
    setTxt('mobTabControls', t.mobControls);
    setTxt('mobTabPreview', t.mobPreview);
    setTxt('lblStdSizes', t.stdSizes);
    setTxt('btnResetSizes', t.reset);
    setTxt('btnGroupAdult', t.groupAdult);
    setTxt('btnGroupKids', t.groupKids);
    setTxt('lblMultiSize', t.multiSizeLabel);
    setTxt('btnOpenMeasureTab', t.openMeasure);
    setTxt('lblFabricIntel', t.fabricIntel);
    setTxt('lblMixMatch', t.mixMatch);
    setTxt('lblModularAddons', t.modularAddons);
    setTxt('lblFitCorr', t.fitCorr);
    setTxt('lblBodyMeas', t.bodyMeas);
    setTxt('lblAllowances', t.allowances);
    setTxt('lblSeamAllow', t.seamAllow);
    setTxt('lblHemAllow', t.hemAllow);
    setTxt('lblOptSeam', t.optSeam);
    setTxt('lblOptMarks', t.optMarks);
    setTxt('lblOptDims', t.optDims);
    setTxt('lblOptA4', t.optA4);
    setTxt('lblSummaryTitle', t.summaryTitle);
    setTxt('lblPieces', t.pieces);
    setTxt('lblSheet', t.sheet);
    setTxt('lblPages', t.pages);
    setTxt('lblFabric', t.fabric);
    setTxt('lblLiveBeamerBtn', t.liveBeamerBtn);
    setTxt('lblBeamerLiveTitle', t.beamerLiveTitle);
    setTxt('beamerRotate', t.beamerRotate);
    setTxt('beamerMirror', t.beamerMirror);
    setTxt('beamerInvert', t.beamerInvert);
    setTxt('beamerHelpBar', t.beamerHelp);
    setTxt('lblRulerTool', t.rulerTool);
    setTxt('lblSeamCheckBtn', t.seamCheckBtn);
    setTxt('lblSeamCheckHeader', t.seamCheckHeader);
    setTxt('btnExportBeamer', t.btnBeamer);
    setTxt('lblBeamerDark', t.beamerDark);
    setTxt('btnZoomFit', t.fitView);
    setTxt('legSew', t.legSew);
    setTxt('legCut', t.legCut);
    setTxt('legA4', t.legA4);
    setTxt('legLayersHint', t.legLayersHint);
    setTxt('lblRollWidth', t.rollWidth);
    setTxt('lblOptNap', t.optNap);
    setTxt('lblBomTitle', t.bomTitle);
    setTxt('lblStepsTitle', t.stepsTitle);
    setTxt('lblGuideDiagramTitle', t.guideDiagramTitle);
    setTxt('lblEstimatorTitle', t.estimatorTitle);
    setTxt('lblEstimatorDesc', t.estimatorDesc);
    setTxt('lblEstHeight', t.estHeight);
    setTxt('lblEstWeight', t.estWeight);
    setTxt('lblEstBuild', t.estBuild);
    setTxt('btnRunEstimate', t.btnEstimate);
    setTxt('lblPhotoUpload', t.photoUpload);
    setTxt('photoStatusText', t.photoLoaded);
    setTxt('photoCalibNote', t.photoCalib);
    setTxt('lblProfilesTitle', t.profilesTitle);
    setTxt('btnSaveProfile', t.btnSaveProfile);
    setTxt('lblCalcTitle', t.calcTitle);
    setTxt('lblCalcFabricPrice', t.calcFabricPrice);
    setTxt('lblCalcNotions', t.calcNotions);
    setTxt('lblCalcHours', t.calcHours);
    setTxt('lblCalcHourly', t.calcHourly);
    setTxt('lblCalcOverhead', t.calcOverhead);
    setTxt('lblCalcMargin', t.calcMargin);
    setTxt('lblBrandTitle', t.brandTitle);
    setTxt('lblBrandName', t.brandName);
    setTxt('lblBrandTag', t.brandTag);
    setTxt('lblBrandLogoUpload', t.brandLogoUpload);
    setTxt('btnBrandLogoClear', t.brandLogoClear);
    setTxt('lblBrandLogoActive', t.brandLogoActive);
    setTxt('lblBrandHint', t.brandHint);
    setTxt('lblDraftGrid', t.cadGrid);
    setTxt('lblSnapGrid', t.cadSnap);
    setTxt('btnResetManual', t.cadResetManual);
    setTxt('btnPolyFinish', t.cadPolyFinish);
    setTxt('btnPolyCancel', t.cadPolyCancel);
    setTxt('btnRectCreate', t.cadRectCreate);
    setTxt('btnCircleCreate', t.cadCircleCreate);
    setTxt('lblCircleRadius', t.cadCircleRadius);
    setTxt('lblCircleInner', t.cadCircleInner);
    setTxt('lblBtnCount', t.cadBtnCountLbl);
    setTxt('btnPieceUnfold', t.cadUnfold);
    setTxt('btnPieceRot90', t.cadRot90);
    setTxt('btnPieceMirror', t.cadMirror);
    setTxt('btnPieceDup', t.cadDup);
    setTxt('btnPieceDel', t.cadDel);
    setTxt('lblModalProjects', t.modalProjects);
    setTxt('btnSaveProject', t.btnSaveProject);
    setTxt('btnExportJson', t.btnExportJson);
    setTxt('lblImportJson', t.btnImportJson);
    setTxt('lblExpDownload', t.expDownload);
    setTxt('lblExpPrint', t.expPrint);
    setTxt('lblExpCopy', t.expCopy);
    setTxt('btnExpOpenTab', t.expOpenTab);
    setTxt('exportCodeLabel', t.expCodeLabel);
    setTxt('exportSandboxTip', t.expSandboxTip);
    setTxt('btnExpTabOverview', t.expTabOverview);
    setTxt('btnExpTabPdfViewer', t.expTabPdfViewer);
    setTxt('exportPageStripLabel', t.expPageStripLabel);

    const np = document.getElementById('newProfileName') as HTMLInputElement | null;
    const npr = document.getElementById('newProjectName') as HTMLInputElement | null;
    const noteInp = document.getElementById('cadNoteText') as HTMLInputElement | null;
    if (np) np.placeholder = t.profilePlaceholder;
    if (npr) npr.placeholder = t.projectPlaceholder;
    if (noteInp) noteInp.placeholder = t.cadNotePlaceholder;

    document.querySelectorAll<HTMLElement>('.stage-tab').forEach((b) => {
      const active = b.dataset.view === state.stageView;
      b.setAttribute('aria-selected', String(active));
      if (b.dataset.mobileTab === 'true') {
        b.className = `stage-tab flex flex-col items-center justify-center gap-0.5 text-[10px] rounded-lg my-1 mx-0.5 transition-colors cursor-pointer ${
          active
            ? 'bg-[var(--primary)] text-[var(--primary-foreground)] font-semibold shadow-xs'
            : 'text-[var(--muted-foreground)] font-medium hover:text-[var(--foreground)]'
        }`;
      } else {
        b.textContent = t.stageTabs[b.dataset.view || 'pattern'];
        b.className = `stage-tab h-8 px-3 rounded-lg text-xs whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
          active
            ? 'bg-[var(--primary)] text-[var(--primary-foreground)] font-semibold shadow-sm'
            : 'text-[var(--foreground)]/75 font-medium hover:text-[var(--foreground)] hover:bg-[var(--secondary)]'
        }`;
      }
    });
  }

  function renderControls() {
    const t = T();
    const cfg = GARMENT_CONFIG[state.garment];
    window.dispatchEvent(new CustomEvent('studio:garmentchange', { detail: state.garment }));

    document.querySelectorAll<HTMLElement>('.garment-tab').forEach((btn) => {
      const g = btn.dataset.garment || 'tshirt';
      btn.textContent = t.garmentsTab[g];
      const active = g === state.garment;
      btn.className = `garment-tab py-2 px-1.5 rounded-lg text-xs font-medium transition-colors border truncate cursor-pointer ${
        active
          ? 'bg-[var(--primary)] text-[var(--primary-foreground)] border-[var(--primary)]'
          : 'bg-[var(--background)] text-[var(--muted-foreground)] border-[var(--border)] hover:border-[var(--foreground)]/30 hover:text-[var(--foreground)]'
      }`;
    });

    const bAdult = document.getElementById('btnGroupAdult');
    const bKids = document.getElementById('btnGroupKids');
    if (bAdult) bAdult.className = `py-1.5 rounded-md font-medium transition-colors cursor-pointer ${state.sizeGroup === 'adult' ? 'bg-[var(--card)] text-[var(--foreground)] shadow-xs' : 'text-[var(--muted-foreground)] hover:text-[var(--foreground)]'}`;
    if (bKids) bKids.className = `py-1.5 rounded-md font-medium transition-colors cursor-pointer ${state.sizeGroup === 'kids' ? 'bg-[var(--card)] text-[var(--foreground)] shadow-xs' : 'text-[var(--muted-foreground)] hover:text-[var(--foreground)]'}`;

    const table = getPresetTable();
    const sizeKeys = Object.keys(table);
    const sizeBox = document.getElementById('sizePresets');
    if (sizeBox) {
      sizeBox.className = state.sizeGroup === 'kids' ? 'grid grid-cols-4 gap-1' : 'grid grid-cols-6 gap-1';
      sizeBox.innerHTML = '';
      for (const sk of sizeKeys) {
        const b = document.createElement('button');
        const active = sk === state.activeSize;
        b.type = 'button';
        b.dataset.size = sk;
        b.textContent = sk;
        b.className = `size-btn py-1.5 rounded-md text-xs font-medium border transition-colors ${
          active
            ? 'bg-[var(--primary)] text-[var(--primary-foreground)] border-[var(--primary)]'
            : 'bg-[var(--background)] text-[var(--foreground)] border-[var(--border)] hover:border-[var(--primary)]'
        }`;
        b.addEventListener('click', () => {
          state.activeSize = sk;
          state.m = { ...table[sk] };
          renderAll();
        });
        sizeBox.appendChild(b);
      }
    }
    const activeLbl = document.getElementById('activeSizeLabel');
    if (activeLbl) activeLbl.textContent = state.activeSize === 'custom' ? t.customSize : `${t.sizePrefix} ${state.activeSize}`;

    const optMs = document.getElementById('optMultiSize') as HTMLInputElement | null;
    if (optMs) optMs.checked = state.multiSizeEnabled;
    const msPills = document.getElementById('multiSizePills');
    const msBadge = document.getElementById('multiSizeCountBadge');
    if (msPills && msBadge) {
      if (state.multiSizeEnabled) {
        msPills.classList.remove('hidden');
        msBadge.classList.remove('hidden');
        msBadge.textContent = `${state.multiSizes.length}×`;
        msPills.innerHTML = '';
        sizeKeys.forEach((sk, idx) => {
          const on = state.multiSizes.includes(sk);
          const col = MULTI_SIZE_STYLES[idx % MULTI_SIZE_STYLES.length].color;
          const b = document.createElement('button');
          b.type = 'button';
          b.textContent = sk;
          b.className = `px-2 py-0.5 rounded text-xs font-mono border transition-colors ${on ? 'text-white font-semibold' : 'bg-[var(--background)] text-[var(--muted-foreground)] border-[var(--border)]'}`;
          if (on) { b.style.background = col; b.style.borderColor = col; }
          b.addEventListener('click', () => {
            if (on && state.multiSizes.length > 2) state.multiSizes = state.multiSizes.filter((x: string) => x !== sk);
            else if (!on) state.multiSizes = [...state.multiSizes, sk];
            renderAll();
          });
          msPills.appendChild(b);
        });
      } else {
        msPills.classList.add('hidden');
        msBadge.classList.add('hidden');
      }
    }

    const fGrid = document.getElementById('fabricTypeGrid');
    if (fGrid) {
      fGrid.innerHTML = '';
      for (const fKey of Object.keys(FABRIC_EASE)) {
        const active = state.fabric === fKey;
        const b = document.createElement('button');
        b.type = 'button';
        b.className = `p-2 rounded-md border text-start transition-colors ${
          active
            ? 'bg-[var(--secondary)] border-[var(--primary)] text-[var(--foreground)]'
            : 'bg-[var(--background)] border-[var(--border)] text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
        }`;
        b.innerHTML = `<div class="text-xs font-semibold truncate">${escHtml(t.fabrics[fKey].name)}</div><div class="text-[11px] opacity-80 font-mono">${escHtml(t.fabrics[fKey].stretch)}</div>`;
        b.addEventListener('click', () => { state.fabric = fKey; renderAll(); });
        fGrid.appendChild(b);
      }
    }
    const effSample = getEffectiveEase(state, 8);
    const feb = document.getElementById('fabricEaseBadge');
    const fht = document.getElementById('fabricHintText');
    if (feb) feb.textContent = `${effSample >= 0 ? '+' : ''}${effSample} cm`;
    if (fht) fht.textContent = t.fabrics[state.fabric].hint;

    const renderOptGroup = (container: HTMLElement | null, optList: any[]) => {
      if (!container) return;
      container.innerHTML = '';
      for (const opt of optList) {
        const wrap = document.createElement('div');
        wrap.className = 'space-y-1';
        wrap.innerHTML = `<div class="text-xs text-[var(--muted-foreground)]">${escHtml(t.opts[opt.key])}</div>`;
        const row = document.createElement('div');
        row.className = 'grid gap-1';
        row.style.gridTemplateColumns = `repeat(${Math.min(4, opt.values.length)}, minmax(0, 1fr))`;
        for (const vid of opt.values) {
          const b = document.createElement('button');
          const active = state.opts[opt.key] === vid;
          b.type = 'button';
          b.textContent = t.opts[vid];
          b.className = `py-1.5 px-1.5 rounded-md text-xs font-medium border transition-colors truncate ${
            active
              ? 'bg-[var(--secondary)] text-[var(--foreground)] border-[var(--primary)]'
              : 'bg-[var(--background)] text-[var(--muted-foreground)] border-[var(--border)] hover:text-[var(--foreground)]'
          }`;
          b.addEventListener('click', () => { state.opts[opt.key] = vid; renderAll(); });
          row.appendChild(b);
        }
        wrap.appendChild(row);
        container.appendChild(wrap);
      }
    };

    renderOptGroup(document.getElementById('styleOptionsContainer'), cfg.options);
    renderOptGroup(document.getElementById('modularOptionsContainer'), cfg.modules);

    const pBox = document.getElementById('postureContainer');
    let activePostureCount = 0;
    if (pBox) {
      pBox.innerHTML = '';
      for (const [pk, meta] of Object.entries(POSTURE_META)) {
        const val = state.posture[pk];
        if (val !== 0) activePostureCount++;
        const row = document.createElement('div');
        row.className = 'space-y-1';
        row.innerHTML = `
          <div class="flex items-center justify-between text-xs">
            <label for="p_${pk}">${escHtml(t.posture[pk])}</label>
            <span id="pv_${pk}" class="font-mono tabular-nums font-medium" dir="ltr">${val > 0 ? '+' : ''}${val.toFixed(1)} cm</span>
          </div>
          <input id="p_${pk}" type="range" min="${meta.min}" max="${meta.max}" step="${meta.step}" value="${val}" class="w-full" />
        `;
        row.querySelector<HTMLInputElement>(`#p_${pk}`)?.addEventListener('input', (e) => {
          const v = parseFloat((e.target as HTMLInputElement).value);
          state.posture[pk] = v;
          const pv = row.querySelector(`#pv_${pk}`);
          if (pv) pv.textContent = `${v > 0 ? '+' : ''}${v.toFixed(1)} cm`;
          const cnt = Object.values(state.posture).filter((x: any) => Math.abs(x) > 0.01).length;
          const b = document.getElementById('fitCorrBadge');
          if (b) {
            if (cnt > 0) { b.textContent = `${cnt}`; b.classList.remove('hidden'); }
            else b.classList.add('hidden');
          }
          recomputeAndRenderViews();
        });
        pBox.appendChild(row);
      }
    }
    const corrBadge = document.getElementById('fitCorrBadge');
    if (corrBadge) {
      if (activePostureCount > 0) { corrBadge.textContent = `${activePostureCount}`; corrBadge.classList.remove('hidden'); }
      else corrBadge.classList.add('hidden');
    }

    const mBox = document.getElementById('measurementsContainer');
    if (mBox) {
      mBox.innerHTML = '';
      for (const key of cfg.measurements) {
        const meta = MEASUREMENT_META[key];
        const val = state.m[key];
        const row = document.createElement('div');
        row.className = 'space-y-1';
        row.innerHTML = `
          <div class="flex items-center justify-between text-xs gap-2">
            <label for="m_${key}">${escHtml(t.meas[key])}</label>
            <div class="flex items-center gap-1" dir="ltr">
              <input id="n_${key}" type="number" min="${meta.min}" max="${meta.max}" step="${meta.step}" value="${val}"
                class="w-16 px-1.5 py-0.5 text-right font-mono tabular-nums text-xs rounded border border-[var(--border)] bg-[var(--background)] text-[var(--foreground)]" />
              <span class="text-[var(--muted-foreground)]">${escHtml(t.cmUnit)}</span>
            </div>
          </div>
          <input id="m_${key}" type="range" min="${meta.min}" max="${meta.max}" step="${meta.step}" value="${val}" class="w-full" />
        `;
        const range = row.querySelector<HTMLInputElement>(`#m_${key}`);
        const num = row.querySelector<HTMLInputElement>(`#n_${key}`);
        const onUpdate = (raw: string) => {
          const parsed = parseFloat(raw);
          if (isNaN(parsed)) return;
          const clamped = Math.max(meta.min, Math.min(meta.max, parsed));
          state.m[key] = clamped;
          if (range) range.value = String(clamped);
          if (num) num.value = String(clamped);
          state.activeSize = 'custom';
          const lbl = document.getElementById('activeSizeLabel');
          if (lbl) lbl.textContent = T().customSize;
          document.querySelectorAll('.size-btn').forEach((b) => {
            b.className = 'size-btn py-1.5 rounded-md text-xs font-medium border transition-colors bg-[var(--background)] text-[var(--foreground)] border-[var(--border)]';
          });
          recomputeAndRenderViews();
        };
        range?.addEventListener('input', (e) => onUpdate((e.target as HTMLInputElement).value));
        num?.addEventListener('change', (e) => onUpdate((e.target as HTMLInputElement).value));
        mBox.appendChild(row);
      }
    }
  }

  function renderPattern2D() {
    const t = T();
    const svg = document.getElementById('patternSvg');
    if (!svg || !currentLayout) return;
    svg.innerHTML = `<g id="panZoomGroup">${buildSvgContent(state, currentLayout, currentMultiLayouts, false)}</g>`;

    const isMulti = state.multiSizeEnabled && currentMultiLayouts.length >= 2;
    const activeSheet = isMulti ? currentMultiLayouts[currentMultiLayouts.length - 1] : currentLayout;
    const sizeText = isMulti ? currentMultiLayouts.map((x) => x.size).join(', ') : (state.activeSize === 'custom' ? t.customSize : state.activeSize);
    const setTxt = (id: string, v: string) => { const el = document.getElementById(id); if (el) el.textContent = v; };
    const titlePrefix = state.photoPatternTitle || t.garments[state.garment];
    setTxt('canvasTitle', `${titlePrefix} — ${t.patternSheet} (${sizeText})`);
    setTxt('infoPiecesCount', `${activeSheet.pieces.length} ${t.piecesUnit}`);
    setTxt('infoSheetSize', `${Math.ceil(activeSheet.width)} × ${Math.ceil(activeSheet.height)} cm`);
    setTxt('infoA4Pages', `${activeSheet.a4Pages} ${t.pagesUnit} (${activeSheet.cols}×${activeSheet.rows})`);
    setTxt('infoFabric', `${currentNesting.lengthMeters} ${t.meterUnit} (${state.fabricRollWidth} cm)`);

    svg.querySelectorAll('.pattern-piece').forEach((el) => {
      el.addEventListener('click', (e) => {
        const tool = state.cad.tool;
        if (tool !== 'pan' && tool !== 'move' && tool !== 'node') return;
        e.stopPropagation();
        selectPiece(el.getAttribute('data-piece-id'));
      });
    });

    svg.querySelectorAll<SVGGElement>('.motif-mark').forEach((el) => {
      const pid = el.getAttribute('data-piece-id') || '';
      const mid = el.getAttribute('data-motif-id') || '';
      el.addEventListener('pointerdown', (e) => {
        e.stopPropagation();
        const piece = currentLayout?.pieces.find((p: any) => p.id === pid);
        if (!piece) return;
        const marks: any[] = Array.isArray(piece.motifMarks) ? piece.motifMarks.map((m: any) => ({ ...m })) : [];
        const idx = marks.findIndex((m) => m.id === mid);
        if (idx < 0) return;
        if (e.shiftKey) {
          pushUndoSnapshot();
          marks.splice(idx, 1);
          state.cad.overrides[pid] = { ...(state.cad.overrides[pid] || {}), motifMarks: marks };
          recomputeAndRenderViews();
          showToast('تم حذف علامة الزخرفة');
          return;
        }
        const startX = e.clientX, startY = e.clientY;
        const origX = marks[idx].x, origY = marks[idx].y;
        let moved = false;
        const onMove = (me: PointerEvent) => {
          const dx = (me.clientX - startX) / (state.view.scale * 3.8);
          const dy = (me.clientY - startY) / (state.view.scale * 3.8);
          if (Math.hypot(dx, dy) < 0.2) return;
          if (!moved) { pushUndoSnapshot(); moved = true; }
          const margin = 1.5;
          marks[idx].x = Math.max(margin, Math.min((piece.w || 20) - margin - marks[idx].w, origX + dx));
          marks[idx].y = Math.max(margin, Math.min((piece.h || 30) - margin - marks[idx].h, origY + dy));
          state.cad.overrides[pid] = { ...(state.cad.overrides[pid] || {}), motifMarks: marks };
          recomputeAndRenderViews();
        };
        const onUp = () => {
          window.removeEventListener('pointermove', onMove);
          window.removeEventListener('pointerup', onUp);
        };
        window.addEventListener('pointermove', onMove);
        window.addEventListener('pointerup', onUp);
      });
      el.addEventListener('dblclick', (e) => {
        e.stopPropagation();
        const piece = currentLayout?.pieces.find((p: any) => p.id === pid);
        if (!piece) return;
        const marks: any[] = Array.isArray(piece.motifMarks) ? piece.motifMarks.map((m: any) => ({ ...m })) : [];
        const idx = marks.findIndex((m) => m.id === mid);
        if (idx < 0) return;
        pushUndoSnapshot();
        const maxW = Math.max(3, (piece.w || 20) - 3);
        const maxH = Math.max(3, (piece.h || 30) - 3);
        const nextW = marks[idx].w * 1.15 > maxW ? Math.max(4, marks[idx].w * 0.7) : marks[idx].w * 1.15;
        const nextH = marks[idx].h * 1.15 > maxH ? Math.max(4, marks[idx].h * 0.7) : marks[idx].h * 1.15;
        marks[idx].w = Math.round(nextW * 10) / 10;
        marks[idx].h = Math.round(nextH * 10) / 10;
        marks[idx].x = Math.max(1.5, Math.min((piece.w || 20) - 1.5 - marks[idx].w, marks[idx].x));
        marks[idx].y = Math.max(1.5, Math.min((piece.h || 30) - 1.5 - marks[idx].h, marks[idx].y));
        state.cad.overrides[pid] = { ...(state.cad.overrides[pid] || {}), motifMarks: marks };
        recomputeAndRenderViews();
        showToast(`تم تعديل مقاس الزخرفة (${marks[idx].w.toFixed(0)}×${marks[idx].h.toFixed(0)} سم)`);
      });
    });

    if (!state.view.initialized) {
      fitToView();
      state.view.initialized = true;
    } else {
      applyTransform();
    }
    updateInspector();
    renderSeamChecks();
    updateUndoRedoUI();
  }

  function recomputeAndRenderViews() {
    currentLayout = computeLayout(true);
    currentMultiLayouts = computeMultiSizeLayouts();
    currentNesting = computeNesting(state, currentLayout);
    currentSeamChecks = computeSeamChecks(state, currentLayout.pieces);
    renderPattern2D();
    if (state.stageView === 'nesting') renderNesting(state, currentNesting);
    else if (state.stageView === 'guide') renderGuideAndBom(state, currentNesting, currentLayout);
    else if (state.stageView === 'measure') renderMeasureAssistant();
    else if (state.stageView === 'business') renderBusinessView(state, currentNesting, currentLayout);
    if (state.liveBeamer.open) renderLiveBeamer(state, currentLayout);
    window.dispatchEvent(new CustomEvent('studio:state-snapshot', {
      detail: { m: { ...state.m }, activeSize: state.activeSize },
    }));
  }

  function renderAll() {
    applyLanguageTexts();
    renderControls();
    renderCadToolbar();
    renderProfilesList();
    recomputeAndRenderViews();
  }

  function switchStageView(viewName: string) {
    state.stageView = viewName;
    document.querySelectorAll('.stage-view').forEach((el) => {
      el.classList.toggle('hidden', el.id !== `view-${viewName}`);
    });
    applyLanguageTexts();
    if (viewName === 'pattern') requestAnimationFrame(() => fitToView());
    else if (viewName === 'nesting') renderNesting(state, currentNesting);
    else if (viewName === 'guide') renderGuideAndBom(state, currentNesting, currentLayout);
    else if (viewName === 'measure') renderMeasureAssistant();
    else if (viewName === 'business') renderBusinessView(state, currentNesting, currentLayout);
  }

  function fitToView() {
    const isMulti = state.multiSizeEnabled && currentMultiLayouts.length >= 2;
    const sheet = isMulti ? currentMultiLayouts[currentMultiLayouts.length - 1] : currentLayout;
    if (!sheet) return;
    const vp = document.getElementById('viewport');
    if (!vp) return;
    const rect = vp.getBoundingClientRect();
    if (rect.width < 10 || rect.height < 10) return;
    const pad = 26;
    const scale = Math.max(1.8, Math.min((rect.width - pad * 2) / sheet.width, (rect.height - pad * 2) / sheet.height));
    state.view.scale = scale;
    state.view.tx = (rect.width - sheet.width * scale) / 2;
    state.view.ty = (rect.height - sheet.height * scale) / 2;
    applyTransform();
  }

  function applyTransform() {
    const g = document.getElementById('panZoomGroup');
    if (!g) return;
    g.setAttribute('transform', `translate(${state.view.tx.toFixed(1)}, ${state.view.ty.toFixed(1)}) scale(${state.view.scale.toFixed(3)})`);
    const zLbl = document.getElementById('zoomLabel');
    if (zLbl) zLbl.textContent = `${Math.round((state.view.scale / 7.5) * 100)}%`;
  }

  function selectPiece(id: string | null) {
    state.selectedPieceId = id;
    if (state.cad.tool === 'node' || state.cad.tool === 'addnode') {
      renderPattern2D();
      return;
    }
    document.querySelectorAll('.pattern-piece').forEach((el) => {
      el.classList.toggle('selected', el.getAttribute('data-piece-id') === id);
    });
    updateInspector();
  }

  function updateInspector() {
    const t = T();
    const box = document.getElementById('pieceInspector');
    const badge = document.getElementById('selectedPieceBadge');
    const quickBar = document.getElementById('selectedPieceQuickBar');
    if (!box || !badge) return;
    const p = currentLayout?.pieces.find((x: any) => x.id === state.selectedPieceId);
    if (!p) {
      box.classList.add('hidden');
      box.style.display = 'none';
      badge.classList.add('hidden');
      badge.classList.remove('sm:inline-flex');
      badge.textContent = '';
      if (quickBar) {
        quickBar.classList.add('hidden');
        quickBar.classList.remove('flex');
      }
      return;
    }
    box.setAttribute('dir', t.dir);
    badge.textContent = p.name;
    badge.classList.remove('hidden');
    badge.classList.add('sm:inline-flex');
    if (quickBar) {
      quickBar.classList.remove('hidden');
      quickBar.classList.add('flex');
    }
    box.classList.add('hidden');
    box.style.display = 'none';
    const nameInp = document.getElementById('inspNameInput') as HTMLInputElement | null;
    if (nameInp && document.activeElement !== nameInp) nameInp.value = p.name;
    const cutEl = document.getElementById('inspCut');
    const dimsEl = document.getElementById('inspDims');
    const noteEl = document.getElementById('inspNote');
    if (cutEl) cutEl.textContent = p.cutLabel;
    if (dimsEl) dimsEl.textContent = `${t.cutSizeLabel}: ${p.w.toFixed(1)} × ${p.h.toFixed(1)} cm`;
    if (noteEl) noteEl.textContent = p.note;
    box.classList.remove('hidden');
  }

  function openLiveBeamer() {
    state.liveBeamer.open = true;
    const ov = document.getElementById('liveBeamerOverlay');
    const sel = document.getElementById('beamerPieceSelect') as HTMLSelectElement | null;
    if (!ov || !sel) return;
    ov.classList.remove('hidden');
    const pieces = currentLayout?.pieces || [];
    if (state.liveBeamer.pieceId !== 'ALL' && !pieces.some((p: any) => p.id === state.liveBeamer.pieceId)) {
      state.liveBeamer.pieceId = 'ALL';
    }
    sel.innerHTML = `<option value="ALL">${escHtml(T().beamerAllPieces)}</option>` +
      pieces.map((p: any) => `<option value="${escHtml(p.id)}">${escHtml(p.name)}</option>`).join('');
    sel.value = state.liveBeamer.pieceId;
    state.liveBeamer.tx = 0;
    state.liveBeamer.ty = 0;
    try { if (ov.requestFullscreen) { const r = ov.requestFullscreen(); if (r && r.catch) r.catch(() => {}); } } catch {}
    renderLiveBeamer(state, currentLayout);
  }

  function closeLiveBeamer() {
    state.liveBeamer.open = false;
    document.getElementById('liveBeamerOverlay')?.classList.add('hidden');
    try { if (document.fullscreenElement && document.exitFullscreen) { const r = document.exitFullscreen(); if (r && r.catch) r.catch(() => {}); } } catch {}
  }

  function saveBrand() {
    safeStorageSet(STORAGE_BRAND_KEY, JSON.stringify(state.brand));
  }

  // =========================================================================
  // EVENT LISTENERS (all bound with AbortSignal for clean unmount)
  // =========================================================================
  const on = (id: string, ev: string, fn: EventListener, opts?: AddEventListenerOptions) => {
    document.getElementById(id)?.addEventListener(ev, fn, { ...opts, signal });
  };

  on('btnQuickScaleUp', 'click', () => scaleSelectedPiece(1.05));
  on('btnQuickScaleDown', 'click', () => scaleSelectedPiece(0.95));
  on('btnQuickRotate', 'click', () => rotateSelectedPiece90());
  on('btnQuickMirror', 'click', () => mirrorSelectedPiece());
  on('btnQuickDelete', 'click', () => deleteSelectedPiece());
  on('btnCadActionBarClose', 'click', () => setCadTool('pan'));

  document.querySelectorAll<HTMLElement>('.garment-tab').forEach((btn) => {
    btn.addEventListener('click', () => {
      const prevGarment = state.garment;
      const nextGarment = btn.dataset.garment || 'tshirt';
      state.garment = nextGarment;
      if (nextGarment === 'tshirt' && prevGarment === 'shirt') {
        state.fabric = 'jersey';
        state.opts.collar = 'none';
        state.opts.sleeveFinish = 'hem';
        state.opts.placket = 'none';
      }
      state.photoPatternTitle = '';
      (state as any).photoGeo = null;
      (state as any).photoPlan = null;
      // Rule 1: Completely clear old pieces & overrides when switching to a new garment
      state.cad.customPieces = [];
      state.cad.overrides = {};
      state.cad.blankMode = false;
      state.selectedPieceId = null;
      state.view.initialized = false;
      const cfg = GARMENT_CONFIG[state.garment];
      const allGroups = [...(cfg.options || []), ...(cfg.modules || [])];
      const allowedByKey = new Map<string, string[]>(allGroups.map((g: any) => [g.key, g.values]));
      const modDefaults: Record<string, string> = { pockets: 'none', collar: 'standard', placket: 'none', sleeveFinish: 'standard', hemDetail: 'standard' };
      for (const [k, defVal] of Object.entries(modDefaults)) {
        const vals = allowedByKey.get(k);
        if (!vals) state.opts[k] = defVal;
        else if (!vals.includes(state.opts[k])) state.opts[k] = vals[0];
      }
      for (const g of cfg.options || []) {
        if (!g.values.includes(state.opts[g.key])) state.opts[g.key] = g.values[0];
      }
      if (state.garment === 'shirt') {
        if (state.opts.collar === 'standard') state.opts.collar = 'shirtCollar';
        state.opts.sleeveFinish = 'cuffs';
        state.fabric = 'woven';
      } else if (state.garment === 'abaya') {
        state.fabric = 'woven';
      }
      renderAll();
    }, { signal });
  });

  document.querySelectorAll<HTMLElement>('.stage-tab').forEach((btn) => {
    btn.addEventListener('click', () => switchStageView(btn.dataset.view || 'pattern'), { signal });
  });

  on('btnGroupAdult', 'click', () => {
    state.sizeGroup = 'adult'; state.activeSize = 'M'; state.multiSizes = ['S', 'M', 'L'];
    state.m = { ...SIZE_PRESETS.M }; state.view.initialized = false; renderAll();
  });
  on('btnGroupKids', 'click', () => {
    state.sizeGroup = 'kids'; state.activeSize = '122'; state.multiSizes = ['110', '122', '134'];
    state.m = { ...KIDS_PRESETS['122'] }; state.view.initialized = false; renderAll();
  });
  on('optMultiSize', 'change', (e) => {
    state.multiSizeEnabled = (e.target as HTMLInputElement).checked;
    state.view.initialized = false;
    renderAll();
  });
  on('btnResetSizes', 'click', () => {
    const defKey = state.sizeGroup === 'kids' ? '122' : 'M';
    state.activeSize = defKey;
    state.m = { ...getPresetTable()[defKey] };
    state.posture = { shoulderSlope: 0, swayback: 0, fba: 0, bicepAdj: 0 };
    renderAll();
  });
  on('quickProfileSelect', 'change', (e) => {
    const val = (e.target as HTMLSelectElement).value;
    if (val !== '') loadProfile(parseInt(val, 10));
  });
  on('btnOpenMeasureTab', 'click', () => {
    switchStageView('measure');
    if (window.innerWidth < 1024) window.dispatchEvent(new Event('studio:close-drawer'));
  });

  on('seamAllowance', 'input', (e) => {
    state.seamAllowance = parseFloat((e.target as HTMLInputElement).value);
    const vEl = document.getElementById('seamAllowanceVal');
    if (vEl) vEl.textContent = `${state.seamAllowance.toFixed(1)} cm`;
    recomputeAndRenderViews();
  });
  on('hemAllowance', 'input', (e) => {
    state.hemAllowance = parseFloat((e.target as HTMLInputElement).value);
    const vEl = document.getElementById('hemAllowanceVal');
    if (vEl) vEl.textContent = `${state.hemAllowance.toFixed(1)} cm`;
    recomputeAndRenderViews();
  });
  ['optShowSeam:showSeam', 'optShowMarks:showMarks', 'optShowDims:showDims', 'optShowA4:showA4', 'optBeamerDark:beamerDark'].forEach((pair) => {
    const [id, key] = pair.split(':');
    on(id, 'change', (e) => { state[key] = (e.target as HTMLInputElement).checked; recomputeAndRenderViews(); });
  });

  on('btnSeamCheckToggle', 'click', () => { state.seamCheckOpen = !state.seamCheckOpen; renderSeamChecks(); });

  const safeExport = (fn: () => void) => {
    try {
      const pieces = currentLayout?.pieces || [];
      // Rule 2: Mandatory piece gate before SVG, PDF, and DXF export
      const validation = validateRequiredPiecesForExport(state, pieces);
      if (!validation.ok) {
        const msg = state.lang === 'ar' ? validation.messageAr : validation.messageDe;
        showToast(msg);
        return;
      }

      // Rule 4: Automatic seam & fit verification + small-deviation correction before export
      const fit = checkAndAutoFixPatternFit(state, pieces);
      if (fit.fixedCount > 0) {
        currentSeamChecks = computeSeamChecks(state, pieces);
        renderSeamChecks();
        const note = state.lang === 'ar' ? fit.notesAr[0] : fit.notesDe[0];
        if (note) showToast(note);
      } else if (fit.warningsAr.length > 0) {
        const warn = state.lang === 'ar' ? fit.warningsAr[0] : fit.warningsDe[0];
        if (warn) showToast(warn);
      }

      fn();
    } catch (err: any) {
      console.error('[export]', err);
      showToast(state.lang === 'ar' ? 'حدث خطأ أثناء التصدير. يرجى المحاولة مرة أخرى.' : 'Fehler beim Export. Bitte erneut versuchen.');
    }
  };
  on('btnLiveBeamer', 'click', openLiveBeamer);
  on('btnExportA4', 'click', () => safeExport(() => exporter.exportLayeredPDF('a4')));
  on('btnExportA0', 'click', () => safeExport(() => exporter.exportLayeredPDF('a0')));
  on('btnExportBeamer', 'click', () => safeExport(() => exporter.exportLayeredPDF('beamer')));
  on('btnExportSVG', 'click', () => safeExport(() => exporter.exportSVG()));
  on('btnExportDXF', 'click', () => safeExport(() => exporter.exportDXF()));
  on('btnExportAamaDXF', 'click', () => safeExport(() => exporter.exportAamaDXF()));
  on('photoMeasureFile', 'change', async (ev) => {
    const input = ev.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    const statusEl = document.getElementById('photoMeasureStatus');
    const mode = (document.getElementById('photoMeasureMode') as HTMLSelectElement | null)?.value || 'body';
    const heightCm = parseFloat((document.getElementById('photoMeasureHeight') as HTMLInputElement | null)?.value || '168') || 168;
    if (statusEl) {
      statusEl.classList.remove('hidden');
      statusEl.textContent = 'جاري تحليل الصورة واستخراج المقاسات بالذكاء الاصطناعي...';
    }
    try {
      const dataUrl: string = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('read_failed'));
        reader.readAsDataURL(file);
      });
      const resp = await fetch('/api/estimate-measurements', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ imageBase64: dataUrl, mimeType: file.type || 'image/jpeg', mode, heightCm }),
      });
      const data = await resp.json();
      if (!resp.ok || !data?.measurements) throw new Error(data?.error || 'فشل تحليل الصورة');
      Object.assign(state.m, data.measurements);
      renderControls();
      recomputeAndRenderViews();
      if (statusEl) {
        statusEl.textContent = `✓ ${data.noteAr || 'تم تطبيق المقاسات تلقائياً'} (الدقة: ${data.confidence || 85}%)`;
      }
      showToast('تم استخراج وتطبيق المقاسات من الصورة بنجاح');
    } catch (err: any) {
      if (statusEl) statusEl.textContent = `✕ ${err?.message || 'تعذر قراءة المقاسات من الصورة.'}`;
    } finally {
      input.value = '';
    }
  });
  on('inspClose', 'click', () => selectPiece(null));

  // Live Beamer controls
  on('beamerClose', 'click', closeLiveBeamer);
  on('beamerPieceSelect', 'change', (e) => { state.liveBeamer.pieceId = (e.target as HTMLSelectElement).value; renderLiveBeamer(state, currentLayout); });
  const nudgeCal = (factor: number) => {
    state.liveBeamer.pxPerCm = Math.max(8, Math.min(140, state.liveBeamer.pxPerCm * factor));
    renderLiveBeamer(state, currentLayout);
  };
  on('beamerCalDown', 'click', () => nudgeCal(0.99));
  on('beamerCalDownFine', 'click', () => nudgeCal(0.998));
  on('beamerCalUpFine', 'click', () => nudgeCal(1.002));
  on('beamerCalUp', 'click', () => nudgeCal(1.01));
  on('beamerRotate', 'click', () => { state.liveBeamer.rot = (state.liveBeamer.rot + 90) % 360; renderLiveBeamer(state, currentLayout); });
  on('beamerMirror', 'click', () => { state.liveBeamer.mirror = !state.liveBeamer.mirror; renderLiveBeamer(state, currentLayout); });
  on('beamerInvert', 'click', () => { state.liveBeamer.invert = !state.liveBeamer.invert; renderLiveBeamer(state, currentLayout); });
  document.querySelectorAll<HTMLElement>('#beamerColors button').forEach((b) => {
    b.addEventListener('click', () => { state.liveBeamer.color = b.dataset.bc || '#22d3ee'; renderLiveBeamer(state, currentLayout); }, { signal });
  });

  const bStage = document.getElementById('beamerStage');
  let dragB = false, bx = 0, by = 0, bPinchDist = 0;
  bStage?.addEventListener('mousedown', (e) => { dragB = true; bx = e.clientX; by = e.clientY; bStage.classList.add('canvas-grabbing'); }, { signal });
  window.addEventListener('mousemove', (e) => {
    if (!dragB) return;
    state.liveBeamer.tx += e.clientX - bx;
    state.liveBeamer.ty += e.clientY - by;
    bx = e.clientX; by = e.clientY;
    renderLiveBeamer(state, currentLayout);
  }, { signal });
  window.addEventListener('mouseup', () => { dragB = false; bStage?.classList.remove('canvas-grabbing'); }, { signal });
  bStage?.addEventListener('touchstart', (e) => {
    if (e.touches.length === 1) {
      dragB = true; bx = e.touches[0].clientX; by = e.touches[0].clientY; bPinchDist = 0;
    } else if (e.touches.length === 2) {
      dragB = false;
      bPinchDist = Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY);
    }
  }, { passive: true, signal });
  bStage?.addEventListener('touchmove', (e) => {
    if (e.touches.length === 1 && dragB) {
      e.preventDefault();
      state.liveBeamer.tx += e.touches[0].clientX - bx;
      state.liveBeamer.ty += e.touches[0].clientY - by;
      bx = e.touches[0].clientX; by = e.touches[0].clientY;
      renderLiveBeamer(state, currentLayout);
    } else if (e.touches.length === 2 && bPinchDist > 0) {
      e.preventDefault();
      const d = Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY);
      nudgeCal(d / bPinchDist);
      bPinchDist = d;
    }
  }, { passive: false, signal });
  bStage?.addEventListener('touchend', () => { dragB = false; bPinchDist = 0; }, { signal });
  window.addEventListener('keydown', (e) => {
    if (!state.liveBeamer.open) return;
    if (e.key === 'Escape') closeLiveBeamer();
    else if (e.key === 'ArrowLeft') { state.liveBeamer.tx -= 12; renderLiveBeamer(state, currentLayout); }
    else if (e.key === 'ArrowRight') { state.liveBeamer.tx += 12; renderLiveBeamer(state, currentLayout); }
    else if (e.key === 'ArrowUp') { state.liveBeamer.ty -= 12; renderLiveBeamer(state, currentLayout); }
    else if (e.key === 'ArrowDown') { state.liveBeamer.ty += 12; renderLiveBeamer(state, currentLayout); }
    else if (e.key === '+' || e.key === '=') nudgeCal(1.005);
    else if (e.key === '-') nudgeCal(0.995);
    else if (e.key.toLowerCase() === 'r') { state.liveBeamer.rot = (state.liveBeamer.rot + 90) % 360; renderLiveBeamer(state, currentLayout); }
    else if (e.key.toLowerCase() === 'm') { state.liveBeamer.mirror = !state.liveBeamer.mirror; renderLiveBeamer(state, currentLayout); }
  }, { signal });

  // Business Calculator & Branding
  ['calcFabricPrice:fabricPrice', 'calcNotions:notions', 'calcHours:hours', 'calcHourly:hourly', 'calcOverhead:overhead', 'calcMargin:margin'].forEach((pair) => {
    const [id, key] = pair.split(':');
    on(id, 'input', (e) => {
      const raw = (e.target as HTMLInputElement).value.trim().replace(',', '.');
      if (raw === '') {
        state.calc[key] = 0;
        renderBusinessView(state, currentNesting, currentLayout);
        return;
      }
      const v = parseFloat(raw);
      if (!isNaN(v)) {
        state.calc[key] = Math.max(0, v);
        renderBusinessView(state, currentNesting, currentLayout);
      }
    });
  });
  on('btnPrintGuide', 'click', () => {
    const bomHtml = document.getElementById('bomList')?.innerHTML || '';
    const stepsHtml = document.getElementById('sewingStepsList')?.innerHTML || '';
    const bomTitle = document.getElementById('lblBomTitle')?.textContent || 'قائمة المواد واللوازم';
    const stepsTitle = document.getElementById('lblStepsTitle')?.textContent || 'دليل الخياطة';
    const iframe = document.createElement('iframe');
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    document.body.appendChild(iframe);
    const doc = iframe.contentDocument || iframe.contentWindow?.document;
    if (!doc) { iframe.remove(); return; }
    doc.open();
    doc.write(`<!doctype html><html lang="${state.lang}" dir="${state.lang === 'ar' ? 'rtl' : 'ltr'}"><head><meta charset="utf-8"><title>${stepsTitle}</title><style>body{font-family:system-ui,-apple-system,sans-serif;padding:20px;color:#0f172a;font-size:13px;line-height:1.6}h2{font-size:16px;border-bottom:1px solid #cbd5e1;padding-bottom:6px;margin:16px 0 8px}ul,ol{padding-inline-start:18px;margin:0}li{margin:6px 0;list-style:none}input[type=checkbox]{margin-inline-end:6px}</style></head><body><h2>${bomTitle}</h2><ul>${bomHtml}</ul><h2>${stepsTitle}</h2><ol>${stepsHtml}</ol></body></html>`);
    doc.close();
    setTimeout(() => {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
      setTimeout(() => iframe.remove(), 1500);
    }, 150);
  });
  on('calcCurrency', 'change', (e) => { state.calc.currency = (e.target as HTMLSelectElement).value; renderBusinessView(state, currentNesting, currentLayout); });
  on('brandNameInput', 'input', (e) => { state.brand.name = (e.target as HTMLInputElement).value; saveBrand(); renderPattern2D(); });
  on('brandTagInput', 'input', (e) => { state.brand.tag = (e.target as HTMLInputElement).value; saveBrand(); renderPattern2D(); });
  on('brandLogoInput', 'change', (e) => {
    const input = e.target as HTMLInputElement;
    const f = input.files?.[0];
    if (!f) return;
    const reader = new FileReader();
    reader.onload = () => {
      state.brand.logoDataUrl = String(reader.result || '');
      saveBrand();
      renderBusinessView(state, currentNesting, currentLayout);
      renderPattern2D();
      showToast(T().toastSaved);
    };
    reader.readAsDataURL(f);
    input.value = '';
  });
  on('btnBrandLogoClear', 'click', () => {
    state.brand.logoDataUrl = '';
    saveBrand();
    renderBusinessView(state, currentNesting, currentLayout);
    renderPattern2D();
  });

  // Nesting controls
  document.querySelectorAll<HTMLElement>('.fw-btn').forEach((b) => {
    b.addEventListener('click', () => { state.fabricRollWidth = parseInt(b.dataset.fw || '140', 10); recomputeAndRenderViews(); }, { signal });
  });
  document.querySelectorAll<HTMLElement>('.ff-btn').forEach((b) => {
    b.addEventListener('click', () => { state.fabricFoldMode = b.dataset.fold || 'folded'; recomputeAndRenderViews(); }, { signal });
  });
  on('optNap', 'change', (e) => { state.fabricNap = (e.target as HTMLInputElement).checked; recomputeAndRenderViews(); });

  // CAD Toolbox & Piece Actions
  document.querySelectorAll<HTMLElement>('.cad-tool-btn').forEach((b) => {
    b.addEventListener('click', () => setCadTool(b.dataset.tool || 'pan'), { signal });
  });
  on('optDraftGrid', 'change', (e) => { state.cad.showGrid = (e.target as HTMLInputElement).checked; renderPattern2D(); });
  on('optSnapGrid', 'change', (e) => { state.cad.snapGrid = (e.target as HTMLInputElement).checked; });
  on('btnBlankCanvas', 'click', () => {
    pushUndoSnapshot();
    state.cad.blankMode = !state.cad.blankMode;
    selectPiece(null);
    if (state.cad.blankMode && state.cad.tool === 'pan') setCadTool('poly');
    else if (!state.cad.blankMode && state.cad.tool === 'poly') setCadTool('pan');
    state.view.initialized = false;
    renderAll();
  });
  on('btnUndo', 'click', undoCad);
  on('btnRedo', 'click', redoCad);
  on('btnResetManual', 'click', () => {
    pushUndoSnapshot();
    state.cad.overrides = {};
    state.cad.customPieces = [];
    state.cad.blankMode = false;
    selectPiece(null);
    if (state.cad.tool === 'poly') setCadTool('pan');
    state.view.initialized = false;
    renderAll();
  });
  on('btnPolyFinish', 'click', () => { if (state.cad.draftPts.length >= 3) createCustomPieceFromSheetPts(state.cad.draftPts); });
  on('btnPolyCancel', 'click', () => { state.cad.draftPts = []; renderPattern2D(); });
  on('btnRectCreate', 'click', () => createRectPiece());
  on('btnCircleCreate', 'click', () => createCirclePiece());

  on('inspNameInput', 'change', (e) => {
    const id = state.selectedPieceId;
    if (!id) return;
    const newName = ((e.target as HTMLInputElement).value || '').trim();
    if (!newName) return;
    pushUndoSnapshot();
    const obj = ensurePieceOverride(id);
    if (obj) {
      obj.name = newName;
      const ascii = pdfEscape(newName);
      if (ascii) obj.pdfName = ascii;
      recomputeAndRenderViews();
    }
  });
  on('btnPieceUnfold', 'click', unfoldSelectedPiece);
  on('btnPieceRot90', 'click', rotateSelectedPiece90);
  on('btnPieceMirror', 'click', mirrorSelectedPiece);
  on('btnPieceDup', 'click', duplicateSelectedPiece);
  on('btnPieceDel', 'click', deleteSelectedPiece);

  // 2D Viewport Interaction
  const vp = document.getElementById('viewport');
  let dragging = false, dragMode = 'pan', lastX = 0, lastY = 0;
  let activeMovePieceId: string | null = null, moveStartObj: any = null, moveStartSheet: Pt | null = null;
  let activeNodeInfo: { pid: string; idx: number } | null = null, nodeDragPushed = false;
  let activeCurveInfo: { pid: string; edgeIdx: number; a: Pt; b: Pt; ox: number; oy: number } | null = null;

  function commitActiveCurve() {
    if (!activeCurveInfo || !state.cad.curvePreview) {
      activeCurveInfo = null;
      state.cad.curvePreview = null;
      return;
    }
    const { pid, edgeIdx, a, b, ox, oy } = activeCurveInfo;
    const { pts, mid } = state.cad.curvePreview;
    const edgeMidX = ox + (a[0] + b[0]) / 2;
    const edgeMidY = oy + (a[1] + b[1]) / 2;
    activeCurveInfo = null;
    state.cad.curvePreview = null;
    if (Math.hypot(mid[0] - edgeMidX, mid[1] - edgeMidY) > 0.35 && pts.length >= 3) {
      pushUndoSnapshot();
      const ov = ensurePieceOverride(pid);
      if (ov && edgeIdx < ov.sewPts.length) {
        const innerPts: Pt[] = pts.slice(1, -1).map(([px, py]: Pt) => [px - ov.x, py - ov.y]);
        ov.sewPts.splice(edgeIdx + 1, 0, ...innerPts);
        selectPiece(pid);
        recomputeAndRenderViews();
        return;
      }
    }
    renderPattern2D();
  }

  function clientToSheetCoords(clientX: number, clientY: number): Pt {
    const rect = vp!.getBoundingClientRect();
    return [
      (clientX - rect.left - state.view.tx) / state.view.scale,
      (clientY - rect.top - state.view.ty) / state.view.scale,
    ];
  }
  function clientToSheet(e: MouseEvent): Pt {
    return clientToSheetCoords(e.clientX, e.clientY);
  }
  function isFloatingOverlayTarget(target: EventTarget | null) {
    return !!(target as Element)?.closest('#pieceInspector, #cadToolbox, #cadOptsPopover, #seamCheckPanel, #cadActionBar, button, input, label, select');
  }

  vp?.addEventListener('mousedown', (e) => {
    if (isFloatingOverlayTarget(e.target)) return;
    const tool = state.cad.tool;
    const [sx, sy] = clientToSheet(e);
    if (e.button === 1) {
      dragging = true; dragMode = 'pan'; lastX = e.clientX; lastY = e.clientY;
      vp.classList.add('canvas-grabbing');
      return;
    }
    const nodeEl = (e.target as Element)?.closest('.cad-node-handle');
    if (nodeEl && tool === 'node') {
      const pid = nodeEl.getAttribute('data-piece-id') || '';
      const idx = parseInt(nodeEl.getAttribute('data-node-idx') || '0', 10);
      activeNodeInfo = { pid, idx };
      nodeDragPushed = false;
      dragging = true; dragMode = 'node';
      e.stopPropagation();
      return;
    }
    if (tool === 'curve') {
      const hit = findPieceAtSheetPos(sx, sy);
      if (hit && hit.sewPts.length >= 3) {
        const edge = findClosestEdgeOnPiece(hit, sx - hit.x, sy - hit.y);
        if (edge.idx >= 0 && edge.dist < 4.0) {
          const a = hit.sewPts[edge.idx];
          const b = hit.sewPts[(edge.idx + 1) % hit.sewPts.length];
          activeCurveInfo = { pid: hit.id, edgeIdx: edge.idx, a: [...a] as Pt, b: [...b] as Pt, ox: hit.x, oy: hit.y };
          const mid: Pt = [snapCoord(sx), snapCoord(sy)];
          state.cad.curvePreview = {
            pts: sampleQuadBezier([hit.x + a[0], hit.y + a[1]], mid, [hit.x + b[0], hit.y + b[1]], 6),
            mid,
          };
          dragging = true; dragMode = 'curve';
          renderPattern2D();
          return;
        }
      }
    }
    if (tool === 'move') {
      const hit = findPieceAtSheetPos(sx, sy);
      if (hit) {
        pushUndoSnapshot();
        selectPiece(hit.id);
        activeMovePieceId = hit.id;
        const ov = ensurePieceOverride(hit.id);
        moveStartObj = { x: ov.x, y: ov.y };
        moveStartSheet = [sx, sy];
        dragging = true; dragMode = 'move';
        return;
      }
    }
    if (tool === 'pan' || (tool === 'node' && !nodeEl)) {
      dragging = true; dragMode = 'pan'; lastX = e.clientX; lastY = e.clientY;
      vp.classList.add('canvas-grabbing');
    }
  }, { signal });

  let pinchStartDist = 0, pinchMidX = 0, pinchMidY = 0;
  vp?.addEventListener('touchstart', (e) => {
    if (isFloatingOverlayTarget(e.target)) return;
    if (e.touches.length === 2) {
      dragging = false;
      const t0 = e.touches[0], t1 = e.touches[1];
      pinchStartDist = Math.hypot(t1.clientX - t0.clientX, t1.clientY - t0.clientY);
      pinchMidX = (t0.clientX + t1.clientX) / 2;
      pinchMidY = (t0.clientY + t1.clientY) / 2;
      return;
    }
    if (e.touches.length !== 1) return;
    pinchStartDist = 0;
    const touch = e.touches[0];
    const tool = state.cad.tool;
    const [sx, sy] = clientToSheetCoords(touch.clientX, touch.clientY);
    const nodeEl = (e.target as Element)?.closest('.cad-node-handle');
    if (nodeEl && tool === 'node') {
      activeNodeInfo = {
        pid: nodeEl.getAttribute('data-piece-id') || '',
        idx: parseInt(nodeEl.getAttribute('data-node-idx') || '0', 10),
      };
      nodeDragPushed = false;
      dragging = true; dragMode = 'node';
      return;
    }
    if (tool === 'curve') {
      const hit = findPieceAtSheetPos(sx, sy);
      if (hit && hit.sewPts.length >= 3) {
        const edge = findClosestEdgeOnPiece(hit, sx - hit.x, sy - hit.y);
        if (edge.idx >= 0 && edge.dist < 5.0) {
          const a = hit.sewPts[edge.idx];
          const b = hit.sewPts[(edge.idx + 1) % hit.sewPts.length];
          activeCurveInfo = { pid: hit.id, edgeIdx: edge.idx, a: [...a] as Pt, b: [...b] as Pt, ox: hit.x, oy: hit.y };
          const mid: Pt = [snapCoord(sx), snapCoord(sy)];
          state.cad.curvePreview = {
            pts: sampleQuadBezier([hit.x + a[0], hit.y + a[1]], mid, [hit.x + b[0], hit.y + b[1]], 6),
            mid,
          };
          dragging = true; dragMode = 'curve';
          renderPattern2D();
          return;
        }
      }
    }
    if (tool === 'move') {
      const hit = findPieceAtSheetPos(sx, sy);
      if (hit) {
        pushUndoSnapshot();
        selectPiece(hit.id);
        activeMovePieceId = hit.id;
        const ov = ensurePieceOverride(hit.id);
        moveStartObj = { x: ov.x, y: ov.y };
        moveStartSheet = [sx, sy];
        dragging = true; dragMode = 'move';
        return;
      }
    }
    if (tool === 'pan' || (tool === 'node' && !nodeEl)) {
      dragging = true; dragMode = 'pan'; lastX = touch.clientX; lastY = touch.clientY;
    }
  }, { passive: true, signal });

  vp?.addEventListener('touchmove', (e) => {
    if (e.touches.length === 2 && pinchStartDist > 0) {
      e.preventDefault();
      const t0 = e.touches[0], t1 = e.touches[1];
      const dist = Math.hypot(t1.clientX - t0.clientX, t1.clientY - t0.clientY);
      const midX = (t0.clientX + t1.clientX) / 2;
      const midY = (t0.clientY + t1.clientY) / 2;
      const rect = vp.getBoundingClientRect();
      const mx = midX - rect.left, my = midY - rect.top;
      const nextScale = Math.max(1.8, Math.min(35, state.view.scale * (dist / pinchStartDist)));
      const ratio = nextScale / state.view.scale;
      state.view.tx = mx - (mx - state.view.tx) * ratio + (midX - pinchMidX);
      state.view.ty = my - (my - state.view.ty) * ratio + (midY - pinchMidY);
      state.view.scale = nextScale;
      pinchStartDist = dist; pinchMidX = midX; pinchMidY = midY;
      applyTransform();
      return;
    }
    if (e.touches.length !== 1 || !dragging) return;
    e.preventDefault();
    const touch = e.touches[0];
    if (dragMode === 'pan') {
      state.view.tx += touch.clientX - lastX;
      state.view.ty += touch.clientY - lastY;
      lastX = touch.clientX; lastY = touch.clientY;
      applyTransform();
    } else if (dragMode === 'move' && activeMovePieceId && moveStartSheet) {
      const [sx, sy] = clientToSheetCoords(touch.clientX, touch.clientY);
      const ov = ensurePieceOverride(activeMovePieceId);
      if (ov) {
        ov.x = Math.max(1, snapCoord(moveStartObj.x + (sx - moveStartSheet[0])));
        ov.y = Math.max(13, snapCoord(moveStartObj.y + (sy - moveStartSheet[1])));
        recomputeAndRenderViews();
      }
    } else if (dragMode === 'node' && activeNodeInfo) {
      const [sx, sy] = clientToSheetCoords(touch.clientX, touch.clientY);
      if (!nodeDragPushed) { pushUndoSnapshot(); nodeDragPushed = true; }
      const ov = ensurePieceOverride(activeNodeInfo.pid);
      if (ov && ov.sewPts[activeNodeInfo.idx]) {
        ov.sewPts[activeNodeInfo.idx] = [snapCoord(sx - ov.x), snapCoord(sy - ov.y)];
        recomputeAndRenderViews();
      }
    } else if (dragMode === 'curve' && activeCurveInfo) {
      const [sx, sy] = clientToSheetCoords(touch.clientX, touch.clientY);
      const mid: Pt = [snapCoord(sx), snapCoord(sy)];
      const { a, b, ox, oy } = activeCurveInfo;
      state.cad.curvePreview = {
        pts: sampleQuadBezier([ox + a[0], oy + a[1]], mid, [ox + b[0], oy + b[1]], 6),
        mid,
      };
      renderPattern2D();
    }
  }, { passive: false, signal });

  vp?.addEventListener('touchend', () => {
    if (dragMode === 'curve') commitActiveCurve();
    dragging = false; dragMode = 'pan'; pinchStartDist = 0;
    activeMovePieceId = null; activeNodeInfo = null; nodeDragPushed = false;
  }, { signal });

  window.addEventListener('mousemove', (e) => {
    if (!vp) return;
    const rect = vp.getBoundingClientRect();
    if (e.clientX >= rect.left && e.clientX <= rect.right && e.clientY >= rect.top && e.clientY <= rect.bottom) {
      const [sx, sy] = clientToSheet(e);
      const snx = snapCoord(sx), sny = snapCoord(sy);
      const badge = document.getElementById('cursorCoordBadge');
      if (badge) badge.textContent = `X: ${snx.toFixed(1)} · Y: ${sny.toFixed(1)} cm`;
      if (
        (state.cad.tool === 'poly' && state.cad.draftPts.length > 0) ||
        (state.cad.tool === 'split' && state.cad.splitPts.length === 1) ||
        (state.cad.tool === 'buttons' && state.cad.buttonPts.length === 1)
      ) {
        state.cad.hoverPt = [snx, sny];
        renderPattern2D();
      }
    }
    if (!dragging) return;
    if (dragMode === 'pan') {
      state.view.tx += e.clientX - lastX;
      state.view.ty += e.clientY - lastY;
      lastX = e.clientX; lastY = e.clientY;
      applyTransform();
    } else if (dragMode === 'move' && activeMovePieceId && moveStartSheet) {
      const [sx, sy] = clientToSheet(e);
      const ov = ensurePieceOverride(activeMovePieceId);
      if (ov) {
        ov.x = Math.max(1, snapCoord(moveStartObj.x + (sx - moveStartSheet[0])));
        ov.y = Math.max(13, snapCoord(moveStartObj.y + (sy - moveStartSheet[1])));
        recomputeAndRenderViews();
      }
    } else if (dragMode === 'node' && activeNodeInfo) {
      const [sx, sy] = clientToSheet(e);
      if (!nodeDragPushed) { pushUndoSnapshot(); nodeDragPushed = true; }
      const ov = ensurePieceOverride(activeNodeInfo.pid);
      if (ov && ov.sewPts[activeNodeInfo.idx]) {
        ov.sewPts[activeNodeInfo.idx] = [snapCoord(sx - ov.x), snapCoord(sy - ov.y)];
        recomputeAndRenderViews();
      }
    } else if (dragMode === 'curve' && activeCurveInfo) {
      const [sx, sy] = clientToSheet(e);
      const mid: Pt = [snapCoord(sx), snapCoord(sy)];
      const { a, b, ox, oy } = activeCurveInfo;
      state.cad.curvePreview = {
        pts: sampleQuadBezier([ox + a[0], oy + a[1]], mid, [ox + b[0], oy + b[1]], 6),
        mid,
      };
      renderPattern2D();
    }
  }, { signal });

  window.addEventListener('mouseup', () => {
    if (dragMode === 'curve') commitActiveCurve();
    dragging = false; dragMode = 'pan';
    activeMovePieceId = null; activeNodeInfo = null; nodeDragPushed = false;
    vp?.classList.remove('canvas-grabbing');
  }, { signal });

  vp?.addEventListener('click', (e) => {
    if (isFloatingOverlayTarget(e.target)) return;
    const tool = state.cad.tool;
    const [rawX, rawY] = clientToSheet(e);
    const sx = snapCoord(rawX), sy = snapCoord(rawY);

    if (tool === 'curve') return;
    if (tool === 'ruler') {
      if (state.rulerPts.length >= 2) state.rulerPts = [];
      state.rulerPts.push([sx, sy]);
      if (state.rulerPts.length === 2) {
        const dist = Math.hypot(state.rulerPts[1][0] - state.rulerPts[0][0], state.rulerPts[1][1] - state.rulerPts[0][1]);
        const ro = document.getElementById('rulerReadout');
        if (ro) { ro.textContent = `${T().rulerTool}: ${dist.toFixed(1)} cm`; ro.classList.remove('hidden'); }
      }
      renderPattern2D();
      return;
    }
    if (tool === 'poly') {
      const dpts = state.cad.draftPts;
      if (dpts.length >= 3 && Math.hypot(sx - dpts[0][0], sy - dpts[0][1]) < 2.2) createCustomPieceFromSheetPts(dpts);
      else { dpts.push([sx, sy]); renderPattern2D(); }
      return;
    }
    if (tool === 'rect') { createRectPiece(sx, sy); return; }
    if (tool === 'circle') { createCirclePiece(sx, sy); return; }
    if (tool === 'split') {
      state.cad.splitPts.push([sx, sy]);
      if (state.cad.splitPts.length === 2) {
        const [s1, s2] = state.cad.splitPts;
        state.cad.splitPts = [];
        splitPieceAlongLine(s1, s2);
      } else {
        state.cad.hoverPt = [sx, sy];
        renderPattern2D();
      }
      return;
    }
    if (tool === 'fold') {
      const hit = findPieceAtSheetPos(rawX, rawY);
      if (hit && hit.sewPts.length >= 3) {
        const edge = findClosestEdgeOnPiece(hit, rawX - hit.x, rawY - hit.y);
        if (edge.idx >= 0 && edge.dist < 4.5) {
          pushUndoSnapshot();
          const ov = ensurePieceOverride(hit.id);
          if (ov) {
            const a = ov.sewPts[edge.idx];
            const b = ov.sewPts[(edge.idx + 1) % ov.sewPts.length];
            const alreadySame = ov.onFold && ov.foldEdge &&
              Math.hypot(ov.foldEdge[0][0] - a[0], ov.foldEdge[0][1] - a[1]) < 0.4 &&
              Math.hypot(ov.foldEdge[1][0] - b[0], ov.foldEdge[1][1] - b[1]) < 0.4;
            if (alreadySame) {
              ov.onFold = false;
              ov.foldEdge = null;
              ov.cutLabel = T().cutLabels.cut2;
              ov.pdfCutLabel = '2x cut';
              showToast(T().cadFoldCleared);
            } else {
              ov.onFold = true;
              ov.foldEdge = [[...a] as Pt, [...b] as Pt];
              ov.cutLabel = T().cutLabels.fold1;
              ov.pdfCutLabel = '1x on fold';
              showToast(T().cadFoldSet);
            }
            selectPiece(hit.id);
            recomputeAndRenderViews();
          }
        }
      }
      return;
    }
    if (tool === 'buttons') {
      state.cad.buttonPts.push([sx, sy]);
      if (state.cad.buttonPts.length === 2) {
        const [b1, b2] = state.cad.buttonPts;
        const hit = findPieceAtSheetPos((b1[0] + b2[0]) / 2, (b1[1] + b2[1]) / 2) || currentLayout?.pieces.find((p: any) => p.id === state.selectedPieceId);
        if (hit) {
          const cnt = Math.max(1, Math.min(20, parseInt((document.getElementById('cadBtnCount') as HTMLInputElement)?.value || '5', 10) || 5));
          const ang = Math.atan2(b2[1] - b1[1], b2[0] - b1[0]) + Math.PI / 2;
          pushUndoSnapshot();
          const ov = ensurePieceOverride(hit.id);
          if (ov) {
            for (let i = 0; i < cnt; i++) {
              const u = cnt === 1 ? 0.5 : i / (cnt - 1);
              const px = b1[0] + (b2[0] - b1[0]) * u - ov.x;
              const py = b1[1] + (b2[1] - b1[1]) * u - ov.y;
              ov.buttons.push({ p: [px, py], angle: ang });
            }
            selectPiece(hit.id);
          }
        }
        state.cad.buttonPts = [];
        recomputeAndRenderViews();
      } else {
        state.cad.hoverPt = [sx, sy];
        renderPattern2D();
      }
      return;
    }
    if (tool === 'note') {
      const hit = findPieceAtSheetPos(rawX, rawY) || currentLayout?.pieces.find((p: any) => p.id === state.selectedPieceId);
      if (hit) {
        const lx = sx - hit.x, ly = sy - hit.y;
        if (e.shiftKey) {
          const ov = ensurePieceOverride(hit.id);
          if (ov && ov.annotations.length) {
            let bestIdx = -1, bestD = 5.0;
            ov.annotations.forEach((a: any, idx: number) => {
              const d = Math.hypot(a.p[0] - lx, a.p[1] - ly);
              if (d < bestD) { bestD = d; bestIdx = idx; }
            });
            if (bestIdx >= 0) {
              pushUndoSnapshot();
              ov.annotations.splice(bestIdx, 1);
              recomputeAndRenderViews();
            }
          }
          return;
        }
        const inp = document.getElementById('cadNoteText') as HTMLInputElement | null;
        const txt = (inp?.value || '').trim() || (state.lang === 'ar' ? 'علامة خياطة' : 'Markierung');
        pushUndoSnapshot();
        const ov = ensurePieceOverride(hit.id);
        if (ov) {
          ov.annotations.push({ p: [lx, ly], text: txt });
          selectPiece(hit.id);
          recomputeAndRenderViews();
        }
      }
      return;
    }
    if (tool === 'spread') {
      const sp: Pt[] = (state.cad as any).spreadPts || [];
      sp.push([sx, sy]);
      (state.cad as any).spreadPts = sp;
      if (sp.length === 1) {
        showToast('الآن اضغط على الطرف المراد توسيعه');
        return;
      }
      const [pA, pB] = sp;
      (state.cad as any).spreadPts = [];
      const midX = (pA[0] + pB[0]) / 2, midY = (pA[1] + pB[1]) / 2;
      const hit = findPieceAtSheetPos(midX, midY) || findPieceAtSheetPos(pA[0], pA[1]) || findPieceAtSheetPos(pB[0], pB[1]);
      if (!hit) { showToast('اضغط داخل قطعة باترون للتوسيع'); return; }
      const spreadCm = Math.max(1, Math.min(40, parseFloat((document.getElementById('cadSpreadCm') as HTMLInputElement | null)?.value || '8') || 8));
      const len = Math.max(1, Math.hypot(pB[0] - pA[0], pB[1] - pA[1]));
      const ang = Math.atan2(spreadCm, len);
      const cosA = Math.cos(ang), sinA = Math.sin(ang);
      pushUndoSnapshot();
      const ov = ensurePieceOverride(hit.id);
      if (ov && ov.sewPts.length >= 3) {
        const ax = pA[0] - ov.x, ay = pA[1] - ov.y;
        const bx = pB[0] - ov.x, by = pB[1] - ov.y;
        const dx = bx - ax, dy = by - ay;
        ov.sewPts = ov.sewPts.map((pt: Pt) => {
          const cross = dx * (pt[1] - ay) - dy * (pt[0] - ax);
          if (cross < 0) return pt;
          const rx = pt[0] - ax, ry = pt[1] - ay;
          return [ax + rx * cosA - ry * sinA, ay + rx * sinA + ry * cosA] as Pt;
        });
        normalizePieceLocal(ov);
        selectPiece(hit.id);
        recomputeAndRenderViews();
        showToast(`تم التوسيع والتفريغ (+${spreadCm} سم)`);
      }
      return;
    }
    if (tool === 'offset') {
      const hit = findPieceAtSheetPos(rawX, rawY) || currentLayout?.pieces.find((p: any) => p.id === state.selectedPieceId);
      if (!hit) return;
      const offCm = Math.max(-20, Math.min(20, parseFloat((document.getElementById('cadOffsetCm') as HTMLInputElement | null)?.value || '2') || 2));
      const lx = sx - hit.x, ly = sy - hit.y;
      const pts: Pt[] = hit.sewPts || [];
      if (pts.length < 3) return;
      let bestIdx = 0, bestDist = Infinity;
      for (let i = 0; i < pts.length; i++) {
        const a = pts[i], b = pts[(i + 1) % pts.length];
        const dx = b[0] - a[0], dy = b[1] - a[1];
        const l2 = dx * dx + dy * dy || 1;
        const t = Math.max(0, Math.min(1, ((lx - a[0]) * dx + (ly - a[1]) * dy) / l2));
        const d = Math.hypot(lx - (a[0] + t * dx), ly - (a[1] + t * dy));
        if (d < bestDist) { bestDist = d; bestIdx = i; }
      }
      pushUndoSnapshot();
      const ov = ensurePieceOverride(hit.id);
      if (ov && ov.sewPts.length >= 3) {
        const n = ov.sewPts.length;
        const i1 = bestIdx % n, i2 = (bestIdx + 1) % n;
        const a = ov.sewPts[i1], b = ov.sewPts[i2];
        const dx = b[0] - a[0], dy = b[1] - a[1];
        const elen = Math.hypot(dx, dy) || 1;
        let nx = -dy / elen, ny = dx / elen;
        const cx = ov.sewPts.reduce((s: number, p: Pt) => s + p[0], 0) / n;
        const cy = ov.sewPts.reduce((s: number, p: Pt) => s + p[1], 0) / n;
        const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2;
        if ((mx - cx) * nx + (my - cy) * ny < 0) { nx = -nx; ny = -ny; }
        ov.sewPts[i1] = [a[0] + nx * offCm, a[1] + ny * offCm];
        ov.sewPts[i2] = [b[0] + nx * offCm, b[1] + ny * offCm];
        normalizePieceLocal(ov);
        selectPiece(hit.id);
        recomputeAndRenderViews();
        showToast(`تم تحريك الحافة (${offCm >= 0 ? '+' : ''}${offCm} سم)`);
      }
      return;
    }
    if (tool === 'pleat') {
      const hit = findPieceAtSheetPos(rawX, rawY);
      if (!hit) return;
      const depth = Math.max(1, Math.min(15, parseFloat((document.getElementById('cadPleatCm') as HTMLInputElement | null)?.value || '4') || 4));
      const addW = depth * 2;
      const lx = sx - hit.x;
      const srcPts: Pt[] = hit.sewPts || [];
      if (srcPts.length < 3) return;
      const hits: Array<{ edgeIdx: number; y: number }> = [];
      for (let i = 0; i < srcPts.length; i++) {
        const a = srcPts[i], b = srcPts[(i + 1) % srcPts.length];
        if ((a[0] <= lx && b[0] > lx) || (b[0] <= lx && a[0] > lx)) {
          const t = (lx - a[0]) / (b[0] - a[0]);
          hits.push({ edgeIdx: i, y: a[1] + t * (b[1] - a[1]) });
        }
      }
      if (hits.length < 2) {
        showToast('اضغط داخل القطعة في مكان يقطع الحافتين العلوية والسفلية لإدراج الكسرة.');
        return;
      }
      const ys = hits.map((h) => h.y).sort((a, b) => a - b);
      const yTop = ys[0];
      pushUndoSnapshot();
      const ov = ensurePieceOverride(hit.id);
      if (ov && ov.sewPts.length >= 3) {
        const nextPts: Pt[] = [];
        const pts: Pt[] = ov.sewPts;
        for (let i = 0; i < pts.length; i++) {
          const a = pts[i], b = pts[(i + 1) % pts.length];
          nextPts.push(a[0] > lx ? [a[0] + addW, a[1]] : [a[0], a[1]]);
          if (a[0] <= lx && b[0] > lx) {
            const t = (lx - a[0]) / (b[0] - a[0]);
            const y = a[1] + t * (b[1] - a[1]);
            nextPts.push([lx, y], [lx + addW, y]);
          } else if (a[0] > lx && b[0] <= lx) {
            const t = (lx - a[0]) / (b[0] - a[0]);
            const y = a[1] + t * (b[1] - a[1]);
            nextPts.push([lx + addW, y], [lx, y]);
          }
        }
        ov.sewPts = nextPts;
        ov.notches = ov.notches || [];
        ov.notches.push(
          { p: [lx, yTop], dir: [0, 1], label: 'كسرة' },
          { p: [lx + depth, yTop], dir: [0, 1], label: '' },
          { p: [lx + addW, yTop], dir: [0, 1], label: 'كسرة' },
        );
        ov.annotations = ov.annotations || [];
        ov.annotations.push({ p: [lx + depth, yTop + 3], text: `كسرة ${depth} سم` });
        normalizePieceLocal(ov);
        selectPiece(hit.id);
        recomputeAndRenderViews();
        showToast(`تمت إضافة كسرة بعمق ${depth} سم (+${addW} سم)`);
      }
      return;
    }
    if (tool === 'join') {
      const hit = findPieceAtSheetPos(rawX, rawY);
      if (!hit) return;
      const firstId: string | null = (state.cad as any).joinFirstId || null;
      if (!firstId || firstId === hit.id) {
        (state.cad as any).joinFirstId = hit.id;
        selectPiece(hit.id);
        showToast('تم تحديد القطعة الأولى — الآن اضغط على القطعة الثانية للدمج');
        return;
      }
      const p1 = currentLayout?.pieces.find((p: any) => p.id === firstId);
      const p2 = hit;
      (state.cad as any).joinFirstId = null;
      if (!p1 || !p2 || p1.sewPts.length < 3 || p2.sewPts.length < 3) return;

      const polyArea = (pts: Pt[]) => {
        let a = 0;
        for (let i = 0; i < pts.length; i++) {
          const p = pts[i], q = pts[(i + 1) % pts.length];
          a += p[0] * q[1] - q[0] * p[1];
        }
        return a / 2;
      };
      const ptSegDist = (p: Pt, a: Pt, b: Pt) => {
        const dx = b[0] - a[0], dy = b[1] - a[1];
        const l2 = dx * dx + dy * dy || 1;
        const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2));
        return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy));
      };
      const segSegDist = (a: Pt, b: Pt, c: Pt, d: Pt) =>
        Math.min(ptSegDist(a, c, d), ptSegDist(b, c, d), ptSegDist(c, a, b), ptSegDist(d, a, b));

      let poly1: Pt[] = p1.sewPts.map((pt: Pt) => [p1.x + pt[0], p1.y + pt[1]] as Pt);
      let poly2: Pt[] = p2.sewPts.map((pt: Pt) => [p2.x + pt[0], p2.y + pt[1]] as Pt);
      if (polyArea(poly1) < 0) poly1 = [...poly1].reverse();
      if (polyArea(poly2) < 0) poly2 = [...poly2].reverse();

      let bestI1 = -1, bestI2 = -1, bestScore = Infinity;
      for (let i = 0; i < poly1.length; i++) {
        const a1 = poly1[i], b1 = poly1[(i + 1) % poly1.length];
        for (let j = 0; j < poly2.length; j++) {
          const a2 = poly2[j], b2 = poly2[(j + 1) % poly2.length];
          const d = segSegDist(a1, b1, a2, b2);
          if (d <= 3.0) {
            const bridge = Math.hypot(b1[0] - a2[0], b1[1] - a2[1]) + Math.hypot(b2[0] - a1[0], b2[1] - a1[1]);
            const score = d * 4 + bridge;
            if (score < bestScore) { bestScore = score; bestI1 = i; bestI2 = j; }
          }
        }
      }
      if (bestI1 < 0 || bestI2 < 0) {
        showToast('ضع القطعتين متلامستين أو متداخلتين أولاً حتى يمكن دمجهما بدون تشويه المنحنيات.');
        return;
      }

      // Splice poly1 and poly2 along the shared/closest seam while preserving all concave curves
      const spliced: Pt[] = [];
      for (let k = 1; k <= poly1.length; k++) {
        spliced.push(poly1[(bestI1 + k) % poly1.length]);
      }
      for (let k = 1; k <= poly2.length; k++) {
        spliced.push(poly2[(bestI2 + k) % poly2.length]);
      }
      // Remove near-duplicate consecutive points
      const cleaned: Pt[] = [];
      for (const pt of spliced) {
        const prev = cleaned[cleaned.length - 1];
        if (!prev || Math.hypot(pt[0] - prev[0], pt[1] - prev[1]) > 0.15) cleaned.push(pt);
      }
      if (cleaned.length < 3) {
        showToast('ضع القطعتين متلامستين أو متداخلتين أولاً حتى يمكن دمجهما بدون تشويه المنحنيات.');
        return;
      }

      pushUndoSnapshot();
      const ov1 = ensurePieceOverride(p1.id);
      if (ov1) {
        const minX = Math.min(...cleaned.map((pt) => pt[0]));
        const minY = Math.min(...cleaned.map((pt) => pt[1]));
        ov1.x = minX;
        ov1.y = minY;
        ov1.sewPts = cleaned.map((pt) => [pt[0] - minX, pt[1] - minY] as Pt);
        ov1.name = `${p1.name} + ${p2.name}`;
        ov1.pdfName = ov1.name;
        normalizePieceLocal(ov1);
        const cIdx = state.cad.customPieces.findIndex((cp: any) => cp.id === p2.id);
        if (cIdx >= 0) state.cad.customPieces.splice(cIdx, 1);
        else state.cad.overrides[p2.id] = { ...(state.cad.overrides[p2.id] || {}), deleted: true };
        selectPiece(p1.id);
        recomputeAndRenderViews();
        showToast('تم دمج القطعتين بنجاح مع الحفاظ على المنحنيات');
      }
      return;
    }
    if (tool === 'smooth') {
      const hit = findPieceAtSheetPos(rawX, rawY);
      if (!hit) return;
      const ptCount = hit.sewPts?.length || 0;
      if (ptCount < 4) {
        showToast('القطعة تحتوي على أقل من 4 نقاط — لا يمكن تنعيمها.');
        return;
      }
      if (ptCount > 96) {
        showToast('القطعة تحتوي بالفعل على أكثر من 96 نقطة — لا حاجة لتنعيم إضافي.');
        return;
      }
      pushUndoSnapshot();
      const ov = ensurePieceOverride(hit.id);
      if (ov && ov.sewPts.length >= 4 && ov.sewPts.length <= 96) {
        const pts: Pt[] = ov.sewPts;
        const n = pts.length;
        const out: Pt[] = [];
        for (let i = 0; i < n; i++) {
          const prev = pts[(i - 1 + n) % n];
          const curr = pts[i];
          const next = pts[(i + 1) % n];
          const v1x = prev[0] - curr[0], v1y = prev[1] - curr[1];
          const v2x = next[0] - curr[0], v2y = next[1] - curr[1];
          const d1 = Math.hypot(v1x, v1y) || 1, d2 = Math.hypot(v2x, v2y) || 1;
          const cosAng = Math.max(-1, Math.min(1, (v1x * v2x + v1y * v2y) / (d1 * d2)));
          const deg = (Math.acos(cosAng) * 180) / Math.PI;
          // Preserve sharp corners (< 115 deg), smoothly round curved/obtuse vertices
          if (deg < 115) {
            out.push(curr);
          } else {
            out.push([curr[0] * 0.75 + prev[0] * 0.25, curr[1] * 0.75 + prev[1] * 0.25]);
            out.push([curr[0] * 0.75 + next[0] * 0.25, curr[1] * 0.75 + next[1] * 0.25]);
          }
        }
        ov.sewPts = out;
        normalizePieceLocal(ov);
        selectPiece(hit.id);
        recomputeAndRenderViews();
        showToast('تم تنعيم المنحنيات بنجاح');
      }
      return;
    }
    if (tool === 'addnode') {
      const nodeEl = (e.target as Element)?.closest('.cad-node-handle');
      if (nodeEl && e.shiftKey) {
        const pid = nodeEl.getAttribute('data-piece-id') || '';
        const idx = parseInt(nodeEl.getAttribute('data-node-idx') || '0', 10);
        pushUndoSnapshot();
        const ov = ensurePieceOverride(pid);
        if (ov && ov.sewPts.length > 3) { ov.sewPts.splice(idx, 1); recomputeAndRenderViews(); }
        return;
      }
      const hit = findPieceAtSheetPos(rawX, rawY);
      if (hit) {
        selectPiece(hit.id);
        const edge = findClosestEdgeOnPiece(hit, rawX - hit.x, rawY - hit.y);
        if (edge.idx >= 0 && edge.dist < 3.5) {
          pushUndoSnapshot();
          const ov = ensurePieceOverride(hit.id);
          if (ov) { ov.sewPts.splice(edge.idx + 1, 0, [snapCoord(edge.proj[0]), snapCoord(edge.proj[1])]); recomputeAndRenderViews(); }
        }
      }
      return;
    }
    if (tool === 'notch') {
      const hit = findPieceAtSheetPos(rawX, rawY);
      if (hit) {
        const edge = findClosestEdgeOnPiece(hit, rawX - hit.x, rawY - hit.y);
        if (edge.idx >= 0 && edge.dist < 4.5) {
          pushUndoSnapshot();
          const ov = ensurePieceOverride(hit.id);
          if (ov) { ov.notches.push({ p: [edge.proj[0], edge.proj[1]], dir: edge.normal, label: '' }); selectPiece(hit.id); recomputeAndRenderViews(); }
        }
      }
      return;
    }
    if (tool === 'dart') {
      state.cad.dartPts.push([sx, sy]);
      if (state.cad.dartPts.length === 3) {
        const mid = state.cad.dartPts[1];
        const hit = findPieceAtSheetPos(mid[0], mid[1]) || currentLayout?.pieces.find((p: any) => p.id === state.selectedPieceId);
        if (hit) {
          pushUndoSnapshot();
          const ov = ensurePieceOverride(hit.id);
          if (ov) { ov.darts.push(state.cad.dartPts.map(([px, py]: Pt) => [px - ov.x, py - ov.y])); selectPiece(hit.id); }
        }
        state.cad.dartPts = [];
        recomputeAndRenderViews();
      } else renderPattern2D();
      return;
    }
    if (tool === 'grain') {
      state.cad.grainPts.push([sx, sy]);
      if (state.cad.grainPts.length === 2) {
        const [g1, g2] = state.cad.grainPts;
        const hit = findPieceAtSheetPos((g1[0] + g2[0]) / 2, (g1[1] + g2[1]) / 2) || currentLayout?.pieces.find((p: any) => p.id === state.selectedPieceId);
        if (hit) {
          pushUndoSnapshot();
          const ov = ensurePieceOverride(hit.id);
          if (ov) { ov.grainline = [[g1[0] - ov.x, g1[1] - ov.y], [g2[0] - ov.x, g2[1] - ov.y]]; selectPiece(hit.id); }
        }
        state.cad.grainPts = [];
        recomputeAndRenderViews();
      } else renderPattern2D();
      return;
    }
    if (!(e.target as Element)?.closest('.pattern-piece')) selectPiece(null);
  }, { signal });

  vp?.addEventListener('dblclick', () => {
    if (state.cad.tool === 'poly' && state.cad.draftPts.length >= 3) createCustomPieceFromSheetPts(state.cad.draftPts);
  }, { signal });

  window.addEventListener('keydown', (e) => {
    if (state.liveBeamer.open) return;
    const tag = ((e.target as Element)?.tagName || '').toLowerCase();
    if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
      e.preventDefault();
      if (e.shiftKey) redoCad(); else undoCad();
    } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
      e.preventDefault();
      redoCad();
    } else if (e.key === 'Enter' && state.cad.tool === 'poly' && state.cad.draftPts.length >= 3) {
      createCustomPieceFromSheetPts(state.cad.draftPts);
    } else if (e.key === 'Escape') {
      const fsOv = document.getElementById('exportFullscreenOverlay');
      if (fsOv && !fsOv.classList.contains('hidden')) { fsOv.classList.add('hidden'); return; }
      const expMod = document.getElementById('exportModal');
      if (expMod && !expMod.classList.contains('hidden')) { expMod.classList.add('hidden'); return; }
      const prjMod = document.getElementById('projectsModal');
      if (prjMod && !prjMod.classList.contains('hidden')) { prjMod.classList.add('hidden'); return; }
      state.cad.draftPts = []; state.cad.dartPts = []; state.cad.grainPts = [];
      state.cad.splitPts = []; state.cad.buttonPts = []; state.cad.curvePreview = null;
      activeCurveInfo = null;
      renderPattern2D();
    }
  }, { signal });

  vp?.addEventListener('wheel', (e) => {
    e.preventDefault();
    const rect = vp.getBoundingClientRect();
    const mx = e.clientX - rect.left, my = e.clientY - rect.top;
    const nextScale = Math.max(1.8, Math.min(35, state.view.scale * (e.deltaY < 0 ? 1.12 : 0.89)));
    const ratio = nextScale / state.view.scale;
    state.view.tx = mx - (mx - state.view.tx) * ratio;
    state.view.ty = my - (my - state.view.ty) * ratio;
    state.view.scale = nextScale;
    applyTransform();
  }, { passive: false, signal });

  on('btnZoomIn', 'click', () => { state.view.scale = Math.min(35, state.view.scale * 1.2); applyTransform(); });
  on('btnZoomOut', 'click', () => { state.view.scale = Math.max(1.8, state.view.scale / 1.2); applyTransform(); });
  on('btnZoomFit', 'click', fitToView);
  const syncA4ToggleBtn = () => {
    const btn = document.getElementById('btnToggleA4Grid');
    if (btn) {
      btn.setAttribute('aria-pressed', state.showA4 ? 'true' : 'false');
      btn.classList.toggle('bg-[var(--primary)]', state.showA4);
      btn.classList.toggle('text-[var(--primary-foreground)]', state.showA4);
      btn.classList.toggle('text-[var(--muted-foreground)]', !state.showA4);
    }
    const cb = document.getElementById('optShowA4') as HTMLInputElement | null;
    if (cb) cb.checked = state.showA4;
  };
  syncA4ToggleBtn();
  on('btnToggleA4Grid', 'click', () => {
    state.showA4 = !state.showA4;
    syncA4ToggleBtn();
    recomputeAndRenderViews();
  });

  // Estimator & Profiles
  on('btnRunEstimate', 'click', runSmartEstimate);
  on('photoMeasInput', 'change', (e) => {
    const input = e.target as HTMLInputElement;
    const f = input.files?.[0];
    if (!f) return;
    const reader = new FileReader();
    reader.onload = () => {
      const img = document.getElementById('photoPreviewImg') as HTMLImageElement | null;
      if (img) img.src = String(reader.result || '');
      document.getElementById('photoPreviewWrap')?.classList.remove('hidden');
    };
    reader.readAsDataURL(f);
    input.value = '';
  });
  on('btnSaveProfile', 'click', () => {
    const inp = document.getElementById('newProfileName') as HTMLInputElement | null;
    const name = (inp?.value || '').trim();
    if (!name || !inp) return;
    const list = getSavedProfiles();
    const nowIso = new Date().toISOString();
    const baseM = studioMeasurementsToBase(state.m);
    const newCust: CustomerProfile = {
      id: `cust_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      name,
      measurements: baseM,
      studioMeasurements: { ...state.m },
      studioPosture: { ...state.posture },
      history: [{ date: nowIso, measurements: baseM, note: 'حفظ من الاستوديو' }],
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    saveCustomers([newCust, ...list]);
    inp.value = '';
    renderProfilesList();
    showToast(`${T().toastSaved}: ${name}`);
  });

  // Projects Modal & Export Modal
  on('btnProjectsModal', 'click', () => { renderProjectsModal(); document.getElementById('projectsModal')?.classList.remove('hidden'); });
  on('btnCloseProjects', 'click', () => document.getElementById('projectsModal')?.classList.add('hidden'));
  on('projectsModal', 'click', (e) => { if (e.target === e.currentTarget) document.getElementById('projectsModal')?.classList.add('hidden'); });
  on('btnSaveProject', 'click', () => {
    const inp = document.getElementById('newProjectName') as HTMLInputElement | null;
    const name = (inp?.value || '').trim() || `${T().garmentsTab[state.garment]} (${state.activeSize})`;
    const list = getSavedProjects();
    list.unshift({ name, date: new Date().toLocaleDateString(), data: serializeProject() });
    setSavedProjects(list);
    if (inp) inp.value = '';
    renderProjectsModal();
    showToast(`${T().toastSaved}: ${name}`);
  });
  on('btnExportJson', 'click', () => {
    const fname = `project_${state.garment}_${state.activeSize}.json`;
    const jsonStr = JSON.stringify(serializeProject(), null, 2);
    document.getElementById('projectsModal')?.classList.add('hidden');
    exporter.deliverExport({
      blob: new Blob([jsonStr], { type: 'application/json' }),
      filename: fname,
      kind: 'json',
      metaText: `Project Backup JSON · ${state.garment.toUpperCase()} (${state.activeSize})`,
      rawText: jsonStr,
      previewSvg: null,
      layout: null,
    });
  });

  const closeExportModal = () => {
    document.getElementById('exportModal')?.classList.add('hidden');
    document.getElementById('exportFullscreenOverlay')?.classList.add('hidden');
  };
  on('btnCloseExport', 'click', closeExportModal);
  on('btnCloseExportFs', 'click', () => document.getElementById('exportFullscreenOverlay')?.classList.add('hidden'));
  on('exportModal', 'click', (e) => { if (e.target === e.currentTarget) closeExportModal(); });
  on('btnExpTabOverview', 'click', () => exporter.switchExportPdfTab('overview'));
  on('btnExpTabPdfViewer', 'click', () => exporter.switchExportPdfTab('pdf'));

  on('exportDirectLink', 'click', (e) => {
    const active = exporter.getActiveExport();
    if (!active?.blobUrl) { e.preventDefault(); return; }
    // Allow native download to proceed; also toast helpful fallback tip if in iframe
    if (isFramedEnv) showToast(T().expSandboxDlToast);
  });

  on('btnExpPrint', 'click', () => {
    let didPrint = false;
    const onBeforePrint = () => { didPrint = true; };
    window.addEventListener('beforeprint', onBeforePrint, { once: true });
    try { window.print(); } catch {}
    setTimeout(() => {
      window.removeEventListener('beforeprint', onBeforePrint);
      if (!didPrint) {
        exporter.revealAndCopyExportCode();
        showToast(T().expSandboxPrintToast);
      }
    }, 200);
  });

  on('btnExpCopy', 'click', () => exporter.revealAndCopyExportCode());
  on('btnExpOpenTab', 'click', (e) => {
    const active = exporter.getActiveExport();
    if (!active?.blobUrl) { e.preventDefault(); return; }
    if (isFramedEnv) {
      e.preventDefault();
      exporter.openExportFullscreen();
      return;
    }
    (e.currentTarget as HTMLAnchorElement).href = active.blobUrl;
  });

  on('importJsonInput', 'change', (e) => {
    const input = e.target as HTMLInputElement;
    const f = input.files?.[0];
    if (!f) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        applyProjectData(JSON.parse(String(reader.result || '{}')));
        document.getElementById('projectsModal')?.classList.add('hidden');
        showToast(T().toastLoaded);
      } catch {
        showToast(T().toastInvalidJson);
      }
    };
    reader.readAsText(f);
    input.value = '';
  });

  on('btnShareLink', 'click', shareProjectLink);
  on('btnTableMode', 'click', () => {
    state.tableMode = !state.tableMode;
    document.body.classList.toggle('table-mode', state.tableMode);
    const tb = document.getElementById('btnTableMode');
    tb?.classList.toggle('bg-[var(--primary)]/12', state.tableMode);
    tb?.classList.toggle('text-[var(--primary)]', state.tableMode);
  });

  window.addEventListener('resize', () => {
    if (state.stageView === 'pattern') fitToView();
    if (state.liveBeamer.open) renderLiveBeamer(state, currentLayout);
  }, { signal });

  window.addEventListener('themechange', () => {
    renderPattern2D();
    if (state.stageView === 'nesting') renderNesting(state, currentNesting);
    if (state.stageView === 'measure') renderMeasureAssistant();
  }, { signal });

  try {
    if (location.hash.startsWith('#project=')) {
      const raw = decodeURIComponent(escape(atob(location.hash.slice(9))));
      applyProjectData(JSON.parse(raw));
    }
  } catch {}

  window.addEventListener('studio:apply-extracted-pattern', (e) => {
    const plan = (e as CustomEvent<ExtractedPatternPlan>).detail;
    if (!plan || typeof plan !== 'object') return;

    pushUndoSnapshot();
    // Rule 1: Completely clear all previous project pieces before applying a new photo pattern
    state.cad.customPieces = [];
    state.cad.overrides = {};
    state.cad.blankMode = false;
    state.selectedPieceId = null;

    state.fabric = plan.fabric || 'woven';
    state.garment = plan.baseGarment || 'shirt';
    state.photoPatternTitle = plan.garmentTitle || '';
    (state as any).photoPlan = plan;
    (state as any).photoGeo = {
      neckline: plan.neckline,
      necklineDepthCm: plan.necklineDepthCm,
      backNeckDepthCm: plan.backNeckDepthCm,
      waistPosition: plan.waistPosition,
      gatherRatio: plan.gatherRatio,
      slitLengthCm: plan.slitLengthCm,
      backTrainCm: plan.backTrainCm,
      hasUpperYoke: plan.hasUpperYoke,
      skirtStyle: plan.skirtStyle,
      bodiceStyle: plan.bodiceStyle,
      sleeveStyleDetail: plan.sleeveStyleDetail,
      skirtTiers: plan.skirtTiers,
    };

    // Map extracted garment options cleanly onto studio parameters
    state.opts.fit = plan.fit || 'regular';
    state.opts.sleeveStyle =
      plan.sleeveType === 'twoPiece' || plan.sleeveType === 'setIn'
        ? 'long'
        : plan.sleeveType === 'short' || plan.sleeveType === 'threequarter' || plan.sleeveType === 'sleeveless'
          ? plan.sleeveType
          : 'long';
    if (plan.neckline === 'vneck' || plan.neckline === 'boat' || plan.neckline === 'crew') {
      state.opts.neckline = plan.neckline;
      state.opts.dressNeck = plan.neckline;
    } else if (plan.neckline === 'square') {
      state.opts.dressNeck = 'square';
    }
    if (plan.collarType === 'shirt' || plan.collarType === 'lapel' || plan.collarType === 'shawl') state.opts.collar = 'shirtCollar';
    else if (plan.collarType === 'stand') state.opts.collar = 'mandarin';
    else if (plan.collarType === 'hood') state.opts.collar = 'hood';
    else state.opts.collar = 'standard';

    if (plan.hasChestPocket && !plan.hasHipPocket) state.opts.pockets = 'chestPatch';
    else if (plan.hasHipPocket) state.opts.pockets = 'frontPatch';
    else state.opts.pockets = 'none';

    if (plan.closure === 'buttons') state.opts.placket = 'fullPlacket';
    else if (plan.closure === 'zipper') state.opts.placket = 'zipper';
    else state.opts.placket = 'none';

    state.opts.sleeveFinish = plan.hasCuff ? 'cuffs' : 'standard';
    if (plan.skirtStyle) {
      state.opts.skirtStyle = plan.skirtStyle;
      state.opts.dressSkirt = plan.skirtStyle;
    }
    if (plan.pantsFit) state.opts.pantsFit = plan.pantsFit;
    const ps = (plan as any).pantsStyle;
    if (ps === 'palazzo' || ps === 'culotte') {
      state.opts.pantsFit = 'wide';
      if (ps === 'culotte') state.m.inseam = Math.max(42, Math.round((state.m.inseam || 78) * 0.7));
    } else if (ps === 'jogger') {
      state.opts.pantsFit = 'slim';
    }
    const as = (plan as any).abayaStyle;
    if (as === 'bisht') {
      state.opts.abayaSleeve = 'butterfly';
      state.opts.abayaFront = 'open';
    } else if (as === 'cloche') {
      state.opts.abayaSleeve = 'classicSleeve';
    } else if (as === 'kaftan') {
      state.opts.abayaSleeve = 'kimono';
      state.opts.abayaFront = 'closed';
    }
    state.opts.dressSleeve = plan.sleeveType === 'sleeveless' ? 'sleeveless' : (plan.sleeveType === 'short' ? 'short' : 'long');

    if ((plan as any).isCorsetGown) {
      const pieces = buildBridalCorsetGownPieces(plan, state.m, state.lang);
      state.cad.blankMode = true;
      state.cad.customPieces = pieces;
    } else if (plan.useTailoredDraft) {
      const pieces = buildTailoredPiecesFromPlan(plan, state.m, state.lang);
      state.cad.customPieces = pieces;
      state.cad.overrides = {};
      state.cad.blankMode = true;
      state.multiSizeEnabled = false;
    } else {
      if (plan.baseGarment === 'dress' && plan.lengthCm >= 75) {
        state.m.dressLength = Math.max(75, Math.min(165, Math.round(plan.lengthCm)));
      } else if (plan.baseGarment === 'skirt' && plan.lengthCm >= 35) {
        state.m.skirtLength = Math.max(35, Math.min(115, Math.round(plan.lengthCm)));
      } else if ((plan.baseGarment === 'tshirt' || plan.baseGarment === 'shirt') && plan.lengthCm >= 45) {
        state.m.topLength = Math.max(45, Math.min(95, Math.round(plan.lengthCm)));
      }
      state.cad.blankMode = false;
      state.cad.customPieces = [];
      state.cad.overrides = {};
      if (plan.sleeveStyleDetail && plan.sleeveStyleDetail !== 'standard' && plan.sleeveType !== 'sleeveless') {
        state.cad.overrides.dress_sleeve = { deleted: true };
        state.cad.overrides.sleeve = { deleted: true };
        state.cad.overrides.shirt_sleeve = { deleted: true };
      }
      const baseLayout = computeLayout(false);
      const basePieces = baseLayout?.pieces || [];
      let baseMaxY = 0;
      let neckSum = 0;
      let armholeSum = 0;
      for (const bp of basePieces) {
        const bottom = (bp.y || 0) + (bp.h || 0);
        if (bottom > baseMaxY) baseMaxY = bottom;
        if (Array.isArray(bp.segLengths) && bp.segLengths.length >= 3 && (String(bp.id || '').includes('front') || String(bp.id || '').includes('back'))) {
          neckSum += Number(bp.segLengths[0] || 0);
          armholeSum += Number(bp.segLengths[2] || 0);
        }
      }
      const startY = baseMaxY > 10 ? baseMaxY + 8 : 125;
      const seamMetrics = {
        neckHalfCm: neckSum > 10 ? neckSum : undefined,
        armholeCm: armholeSum > 20 ? armholeSum : undefined,
        waistHalfCm: (state.m.waist || 76) / 2,
        hipHalfCm: (state.m.hip || 100) / 2,
      };
      state.cad.customPieces = buildExtraAccessoryPiecesFromPlan(plan, state.m, state.lang, startY, seamMetrics, baseLayout.pieces);
    }

    state.selectedPieceId = null;
    state.view.initialized = false;
    switchStageView('pattern');
    renderAll();

    const msg = state.lang === 'ar'
      ? `تم استخراج الباترون: ${plan.garmentTitle}`
      : `Schnittmuster erstellt: ${plan.garmentTitle}`;
    showToast(msg);
  }, { signal });

  renderAll();

  return () => {
    clearTimeout(toastTimer);
    ac.abort();
    exporter.cleanup();
  };
}
