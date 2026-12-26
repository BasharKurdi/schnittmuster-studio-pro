import {
  computeFabricBadge,
  computeSeamAllowanceSvgPath,
  formatCutSpecSummaryAr,
  getDefaultCutSpecForSlot,
  getInternalLineStyle,
  splitCorsetIntoPanels,
} from './cadPartGenerator';
import {
  autoLayoutParts,
  getRotatedDims,
  type PlacedAssemblyPart,
} from './patternAssembly';

export type PrintPaperFormat = 'A4' | 'A3' | 'A0';

export interface PaperSpec {
  format: PrintPaperFormat;
  widthMm: number;
  heightMm: number;
  cssSize: string;
}

export const PAPER_SPECS: Record<PrintPaperFormat, PaperSpec> = {
  A4: { format: 'A4', widthMm: 210, heightMm: 297, cssSize: 'A4 portrait' },
  A3: { format: 'A3', widthMm: 297, heightMm: 420, cssSize: 'A3 portrait' },
  A0: { format: 'A0', widthMm: 841, heightMm: 1189, cssSize: '841mm 1189mm' },
};

export interface PrintTilingOptions {
  format: PrintPaperFormat;
  marginMm: 10 | 15;
  seamAllowanceCm: number;
  skipEmptyPages: boolean;
  includeOverviewPage: boolean;
  splitCorsetPanels: boolean;
}

export interface TilePage {
  code: string;
  row: number;
  col: number;
  isEmpty: boolean;
  hasCalibrationSquare: boolean;
  svg: string;
}

export interface PrintJobResult {
  format: PrintPaperFormat;
  paper: PaperSpec;
  marginMm: number;
  usableWmm: number;
  usableHmm: number;
  rows: number;
  cols: number;
  sheetWidthCm: number;
  sheetHeightCm: number;
  printParts: PlacedAssemblyPart[];
  allTiles: TilePage[];
  printedTiles: TilePage[];
  overviewSvg: string | null;
  totalPrintedPages: number;
}

function r1(n: number): number {
  return Math.round(n * 10) / 10;
}

function escXml(s: string): string {
  return String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function rowLetter(rowIdx: number): string {
  // 0 -> A, 1 -> B, ... 25 -> Z, 26 -> AA
  let n = rowIdx;
  let out = '';
  do {
    out = String.fromCharCode(65 + (n % 26)) + out;
    n = Math.floor(n / 26) - 1;
  } while (n >= 0);
  return out;
}

/**
 * Prepares the print parts list without mutating the Tab 1 assembly layout.
 * If splitCorsetPanels is enabled, corset parts are split into individual numbered panels
 * and re-laid out cleanly without overlap.
 */
export function preparePrintParts(
  placedParts: PlacedAssemblyPart[],
  splitCorsetPanels: boolean,
): PlacedAssemblyPart[] {
  if (!splitCorsetPanels) return placedParts;
  let didSplit = false;
  const expanded: PlacedAssemblyPart[] = [];
  for (const item of placedParts) {
    if (item.part.slot === 'corset') {
      didSplit = true;
      const panels = splitCorsetIntoPanels({
        ...item.part,
        geometry: item.geometry,
        anchors: item.anchors,
        cutSpec: item.cutSpec,
        fabricBadge: item.fabricBadge,
      });
      for (const panel of panels) {
        expanded.push({
          instanceId: `${item.instanceId}_${panel.id}`,
          part: panel,
          geometry: panel.geometry,
          anchors: panel.anchors,
          cutSpec: panel.cutSpec || getDefaultCutSpecForSlot('corset'),
          fabricBadge: panel.fabricBadge || computeFabricBadge(panel.params?.fabricSpecific, panel.params?.stretchPercent),
          scaledProportionally: item.scaledProportionally,
          xCm: 5,
          yCm: 5,
          rotationDeg: 0,
          mirrored: false,
        });
      }
    } else {
      expanded.push({ ...item });
    }
  }
  return didSplit ? autoLayoutParts(expanded, 120, 9) : expanded;
}

/**
 * Renders all print parts into SVG `<g>` elements in cm coordinates (1 unit = 1 cm).
 * Used inside both 1:1 mm tiles (via scale(10)) and the overview map.
 */
function renderPartsGroupCm(parts: PlacedAssemblyPart[], seamAllowanceCm: number): string {
  return parts
    .map((item) => {
      const { w, h } = getRotatedDims(item);
      const saPath = computeSeamAllowanceSvgPath(item.geometry.points, seamAllowanceCm);
      const cx = r1(item.geometry.widthCm / 2);
      const cy = r1(item.geometry.heightCm / 2);
      const tx = r1(item.xCm + w / 2);
      const ty = r1(item.yCm + h / 2);
      const sx = item.mirrored ? -1 : 1;
      const gl = item.geometry.grainline;
      const notches = (item.geometry.notches || [])
        .map((nt) => `<circle cx="${r1(nt.x)}" cy="${r1(nt.y)}" r="0.35" fill="#dc2626"/>`)
        .join('');
      const internalSvg = (item.geometry.internalLines || [])
        .map((line) => {
          if (!line.points || line.points.length < 2) return '';
          const st = getInternalLineStyle(line.kind);
          const ptsStr = line.points.map((p) => `${r1(p.x)},${r1(p.y)}`).join(' ');
          const mid = line.points[Math.floor(line.points.length / 2)];
          const foldLbl =
            line.kind === 'fold_line' && line.labelAr
              ? `<text x="${r1(mid.x + 1.1)}" y="${r1(mid.y)}" font-size="1.2" fill="${st.stroke}">${escXml(line.labelAr)}</text>`
              : '';
          return `<polyline points="${ptsStr}" fill="none" stroke="${st.stroke}" stroke-width="${st.strokeWidth}"${st.dash ? ` stroke-dasharray="${st.dash}"` : ''}/>${foldLbl}`;
        })
        .join('');
      const labelBaseY = r1(item.yCm + h + seamAllowanceCm + 2.6);
      const cutSummary = formatCutSpecSummaryAr(item.cutSpec);
      const fabLabel = `${item.fabricBadge.fabricNameAr} — ${item.fabricBadge.stretchPercent}%`;
      return [
        `<g transform="translate(${tx}, ${ty}) rotate(${item.rotationDeg}) scale(${sx}, 1) translate(${-cx}, ${-cy})">`,
        saPath
          ? `<path d="${saPath}" fill="none" stroke="#64748b" stroke-width="0.18" stroke-dasharray="0.7 0.45"/>`
          : '',
        `<path d="${item.geometry.svgPath}" fill="${item.part.color || '#0284c7'}12" stroke="${item.part.color || '#0284c7'}" stroke-width="0.28"/>`,
        internalSvg,
        gl
          ? `<line x1="${r1(gl.x1)}" y1="${r1(gl.y1)}" x2="${r1(gl.x2)}" y2="${r1(gl.y2)}" stroke="#334155" stroke-width="0.16" stroke-dasharray="0.6 0.35"/>`
          : '',
        notches,
        `</g>`,
        `<text x="${tx}" y="${labelBaseY}" text-anchor="middle" font-size="1.4" fill="#0f172a">${escXml(item.part.nameAr)} (${item.geometry.widthCm}×${item.geometry.heightCm} cm)</text>`,
        `<text x="${tx}" y="${r1(labelBaseY + 1.8)}" text-anchor="middle" font-size="1.1" fill="#475569">${escXml(fabLabel)}${cutSummary ? ` · ${escXml(cutSummary)}` : ''}</text>`,
      ].join('');
    })
    .join('\n');
}

/**
 * Checks whether a tile rectangle (in cm) intersects any part's bounding box
 * (including seam allowance + below-piece labels + 1.5 cm safety margin).
 */
function tileIntersectsParts(
  tileXcm: number,
  tileYcm: number,
  tileWcm: number,
  tileHcm: number,
  parts: PlacedAssemblyPart[],
  seamAllowanceCm: number,
): boolean {
  const pad = seamAllowanceCm + 1.5;
  const labelExtraBottom = seamAllowanceCm + 5.5;
  const tRight = tileXcm + tileWcm;
  const tBottom = tileYcm + tileHcm;

  for (const item of parts) {
    const { w, h } = getRotatedDims(item);
    const pLeft = item.xCm - pad;
    const pTop = item.yCm - pad;
    const pRight = item.xCm + w + pad;
    const pBottom = item.yCm + h + labelExtraBottom;
    if (pLeft < tRight && pRight > tileXcm && pTop < tBottom && pBottom > tileYcm) {
      return true;
    }
  }
  return false;
}

function buildSingleTileSvg(params: {
  paper: PaperSpec;
  marginMm: number;
  usableWmm: number;
  usableHmm: number;
  row: number;
  col: number;
  rows: number;
  cols: number;
  code: string;
  originXcm: number;
  originYcm: number;
  partsGroupCm: string;
  includeCalibrationSquare: boolean;
}): string {
  const {
    paper,
    marginMm,
    usableWmm,
    usableHmm,
    row,
    col,
    rows,
    cols,
    code,
    originXcm,
    originYcm,
    partsGroupCm,
    includeCalibrationSquare,
  } = params;

  const x0 = marginMm;
  const y0 = marginMm;
  const x1 = marginMm + usableWmm;
  const y1 = marginMm + usableHmm;
  const clipId = `clip_${code}`;

  // 4 corner registration crosshairs + diamonds exactly at the cut frame corners
  const regMark = (cx: number, cy: number) =>
    `<g stroke="#0f172a" stroke-width="0.3" fill="none">` +
    `<line x1="${cx - 4}" y1="${cy}" x2="${cx + 4}" y2="${cy}"/>` +
    `<line x1="${cx}" y1="${cy - 4}" x2="${cx}" y2="${cy + 4}"/>` +
    `<polygon points="${cx},${cy - 2.2} ${cx + 2.2},${cy} ${cx},${cy + 2.2} ${cx - 2.2},${cy}" fill="#ffffff"/>` +
    `</g>`;

  // Physical edge neighbor references (strictly physical left/right/top/bottom in SVG LTR space!)
  const rightNeighbor = col + 1 < cols ? `${rowLetter(row)}${col + 2}` : '';
  const leftNeighbor = col > 0 ? `${rowLetter(row)}${col}` : '';
  const bottomNeighbor = row + 1 < rows ? `${rowLetter(row + 1)}${col + 1}` : '';
  const topNeighbor = row > 0 ? `${rowLetter(row - 1)}${col + 1}` : '';

  const edgeLabels = [
    rightNeighbor
      ? `<text x="${x1 - 3}" y="${r1((y0 + y1) / 2)}" text-anchor="end" font-size="3.6" font-weight="bold" fill="#334155">${code} → ${rightNeighbor}</text>`
      : '',
    leftNeighbor
      ? `<text x="${x0 + 3}" y="${r1((y0 + y1) / 2)}" text-anchor="start" font-size="3.6" font-weight="bold" fill="#334155">${leftNeighbor} ← ${code}</text>`
      : '',
    bottomNeighbor
      ? `<text x="${r1((x0 + x1) / 2)}" y="${y1 - 2.5}" text-anchor="middle" font-size="3.6" font-weight="bold" fill="#334155">${code} ↓ ${bottomNeighbor}</text>`
      : '',
    topNeighbor
      ? `<text x="${r1((x0 + x1) / 2)}" y="${y0 + 5.5}" text-anchor="middle" font-size="3.6" font-weight="bold" fill="#334155">${topNeighbor} ↑ ${code}</text>`
      : '',
  ].join('');

  // Exact 10x10 cm (100x100 mm) calibration square + 5 cm ruler scale on the first printed page
  const calBlock = includeCalibrationSquare
    ? [
        `<g transform="translate(${x1 - 106}, ${y1 - 110})">`,
        `<rect x="0" y="0" width="100" height="100" fill="#ffffffcc" stroke="#0f172a" stroke-width="0.45"/>`,
        `<line x1="0" y1="50" x2="100" y2="50" stroke="#94a3b8" stroke-width="0.2" stroke-dasharray="2 2"/>`,
        `<line x1="50" y1="0" x2="50" y2="100" stroke="#94a3b8" stroke-width="0.2" stroke-dasharray="2 2"/>`,
        `<text x="50" y="42" text-anchor="middle" font-size="4.2" font-weight="bold" fill="#0f172a">10 × 10 cm (100 × 100 mm)</text>`,
        `<text x="50" y="57" text-anchor="middle" font-size="3.2" fill="#334155">مربع التحقق: اطبع بنسبة 100% / الحجم الفعلي</text>`,
        // 5 cm ruler bar (50 mm)
        `<g transform="translate(25, 72)">`,
        `<line x1="0" y1="0" x2="50" y2="0" stroke="#0f172a" stroke-width="0.4"/>`,
        ...[0, 10, 20, 30, 40, 50].map(
          (mm, i) =>
            `<line x1="${mm}" y1="0" x2="${mm}" y2="${i % 5 === 0 ? 5 : 3}" stroke="#0f172a" stroke-width="0.35"/>` +
            `<text x="${mm}" y="9" text-anchor="middle" font-size="2.6" fill="#0f172a">${i}</text>`,
        ),
        `<text x="25" y="14" text-anchor="middle" font-size="2.6" fill="#475569">مسطرة فحص 5 سم</text>`,
        `</g>`,
        `</g>`,
      ].join('')
    : '';

  // 1 cm = 10 mm exact 1:1 scale transform: translate(x0 - originXcm*10, y0 - originYcm*10) scale(10)
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" dir="ltr" width="${paper.widthMm}mm" height="${paper.heightMm}mm" viewBox="0 0 ${paper.widthMm} ${paper.heightMm}" style="display:block;background:#ffffff;">`,
    `<defs><clipPath id="${clipId}"><rect x="${x0}" y="${y0}" width="${usableWmm}" height="${usableHmm}"/></clipPath></defs>`,
    `<rect x="0" y="0" width="${paper.widthMm}" height="${paper.heightMm}" fill="#ffffff"/>`,
    // Pattern content clipped strictly to usable cut frame at exact 1 cm = 10 mm scale
    `<g clip-path="url(#${clipId})">`,
    `<g transform="translate(${r1(x0 - originXcm * 10)}, ${r1(y0 - originYcm * 10)}) scale(10)">`,
    partsGroupCm,
    `</g>`,
    calBlock,
    `</g>`,
    // Cut frame ("قص على هذا الخط")
    `<rect x="${x0}" y="${y0}" width="${usableWmm}" height="${usableHmm}" fill="none" stroke="#94a3b8" stroke-width="0.3" stroke-dasharray="3 2"/>`,
    `<text x="${x0 + 4}" y="${y0 - 2.2}" font-size="2.8" fill="#64748b">قص على هذا الخط — ${paper.format} (${paper.widthMm}×${paper.heightMm}mm)</text>`,
    // Page code badge top-left inside usable frame
    `<rect x="${x0 + 3}" y="${y0 + 3}" width="16" height="8" rx="1.5" fill="#0f172a"/>`,
    `<text x="${x0 + 11}" y="${y0 + 8.4}" text-anchor="middle" font-size="4.4" font-weight="bold" fill="#ffffff">${code}</text>`,
    edgeLabels,
    regMark(x0, y0),
    regMark(x1, y0),
    regMark(x0, y1),
    regMark(x1, y1),
    `</svg>`,
  ].join('\n');
}

function buildOverviewPageSvg(params: {
  paper: PaperSpec;
  marginMm: number;
  rows: number;
  cols: number;
  usableWcm: number;
  usableHcm: number;
  sheetWidthCm: number;
  sheetHeightCm: number;
  parts: PlacedAssemblyPart[];
  partsGroupCm: string;
  allTiles: TilePage[];
  printedCount: number;
}): string {
  const {
    paper,
    marginMm,
    rows,
    cols,
    usableWcm,
    usableHcm,
    sheetWidthCm,
    sheetHeightCm,
    parts,
    partsGroupCm,
    allTiles,
    printedCount,
  } = params;

  const w = paper.widthMm;
  const h = paper.heightMm;
  const innerW = w - marginMm * 2;
  const mapBoxH = Math.min(115, h * 0.4);
  const totalGridWcm = Math.max(10, cols * usableWcm);
  const totalGridHcm = Math.max(10, rows * usableHcm);
  const mapScale = Math.min((innerW - 8) / totalGridWcm, (mapBoxH - 12) / totalGridHcm);
  const mapRenderW = r1(totalGridWcm * mapScale);
  const mapRenderH = r1(totalGridHcm * mapScale);
  const mapOffsetX = r1(marginMm + (innerW - mapRenderW) / 2);
  const mapOffsetY = r1(marginMm + 22);

  const gridCellsSvg = allTiles
    .map((tile) => {
      const gx = r1(tile.col * usableWcm * mapScale);
      const gy = r1(tile.row * usableHcm * mapScale);
      const gw = r1(usableWcm * mapScale);
      const gh = r1(usableHcm * mapScale);
      return (
        `<rect x="${gx}" y="${gy}" width="${gw}" height="${gh}" fill="${tile.isEmpty ? '#f1f5f9aa' : 'none'}" stroke="#475569" stroke-width="0.3"/>` +
        `<text x="${r1(gx + gw / 2)}" y="${r1(gy + gh / 2 + 1.5)}" text-anchor="middle" font-size="${Math.max(2.6, Math.min(5, gw * 0.28))}" font-weight="bold" fill="${tile.isEmpty ? '#94a3b8' : '#0f172a'}">${tile.code}${tile.isEmpty ? ' (فارغة)' : ''}</text>`
      );
    })
    .join('');

  // Cut counts table
  const tableStartY = r1(mapOffsetY + mapRenderH + 12);
  const rowH = 6.2;
  const maxRows = Math.min(parts.length, Math.max(4, Math.floor((h - marginMm - tableStartY - 28) / rowH)));
  const tableRowsSvg = parts
    .slice(0, maxRows)
    .map((item, idx) => {
      const ry = r1(tableStartY + 8 + idx * rowH);
      const foldMirror = [
        item.cutSpec.onFold ? 'على الطي' : '',
        item.cutSpec.mirrorPair ? 'متناظر' : '',
      ]
        .filter(Boolean)
        .join(' / ') || 'عادي';
      const note = item.cutSpec.noteAr || item.part.notesAr || '';
      return [
        `<rect x="${marginMm}" y="${ry - 4.4}" width="${innerW}" height="${rowH}" fill="${idx % 2 === 0 ? '#f8fafc' : '#ffffff'}" stroke="#e2e8f0" stroke-width="0.2"/>`,
        `<text x="${w - marginMm - 2}" y="${ry}" text-anchor="end" font-size="2.8" fill="#0f172a">${escXml(item.part.nameAr.slice(0, 26))}</text>`,
        `<text x="${w - marginMm - 48}" y="${ry}" text-anchor="end" font-size="2.7" fill="#334155">${escXml(item.fabricBadge.fabricNameAr)} (${item.fabricBadge.stretchPercent}%)</text>`,
        `<text x="${w - marginMm - 78}" y="${ry}" text-anchor="middle" font-size="2.8" fill="#0f172a">${item.cutSpec.cutMain}</text>`,
        `<text x="${w - marginMm - 92}" y="${ry}" text-anchor="middle" font-size="2.8" fill="#0f172a">${item.cutSpec.cutLining}</text>`,
        `<text x="${w - marginMm - 106}" y="${ry}" text-anchor="middle" font-size="2.8" fill="#0f172a">${item.cutSpec.cutInterfacing}</text>`,
        `<text x="${w - marginMm - 126}" y="${ry}" text-anchor="middle" font-size="2.6" fill="#334155">${escXml(foldMirror)}</text>`,
        `<text x="${w - marginMm - 150}" y="${ry}" text-anchor="middle" font-size="2.6" fill="#0f172a">${item.geometry.widthCm}×${item.geometry.heightCm}</text>`,
        `<text x="${marginMm + 2}" y="${ry}" text-anchor="start" font-size="2.4" fill="#64748b">${escXml(note.slice(0, 18))}</text>`,
      ].join('');
    })
    .join('');

  const instrY = r1(h - marginMm - 16);

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" dir="ltr" width="${w}mm" height="${h}mm" viewBox="0 0 ${w} ${h}" style="display:block;background:#ffffff;">`,
    `<rect x="0" y="0" width="${w}" height="${h}" fill="#ffffff"/>`,
    `<text x="${w - marginMm}" y="${marginMm + 7}" text-anchor="end" font-size="5.2" font-weight="bold" fill="#0f172a">خريطة اللصق وجدول القص (الصفحة 0)</text>`,
    `<text x="${w - marginMm}" y="${marginMm + 13}" text-anchor="end" font-size="3.1" fill="#475569">الورق: ${paper.format} | الشبكة: ${rows} صفوف × ${cols} أعمدة | الصفحات المطبوعة: ${printedCount} | حجم اللوح: ${sheetWidthCm} × ${sheetHeightCm} سم</text>`,
    // Map container
    `<g transform="translate(${mapOffsetX}, ${mapOffsetY})">`,
    `<g transform="scale(${mapScale})">${partsGroupCm}</g>`,
    gridCellsSvg,
    `</g>`,
    // Table header
    `<rect x="${marginMm}" y="${tableStartY}" width="${innerW}" height="6.5" fill="#0f172a"/>`,
    `<text x="${w - marginMm - 2}" y="${tableStartY + 4.4}" text-anchor="end" font-size="2.8" font-weight="bold" fill="#ffffff">اسم القطعة</text>`,
    `<text x="${w - marginMm - 48}" y="${tableStartY + 4.4}" text-anchor="end" font-size="2.8" font-weight="bold" fill="#ffffff">القماش</text>`,
    `<text x="${w - marginMm - 78}" y="${tableStartY + 4.4}" text-anchor="middle" font-size="2.8" font-weight="bold" fill="#ffffff">أساسي</text>`,
    `<text x="${w - marginMm - 92}" y="${tableStartY + 4.4}" text-anchor="middle" font-size="2.8" font-weight="bold" fill="#ffffff">بطانة</text>`,
    `<text x="${w - marginMm - 106}" y="${tableStartY + 4.4}" text-anchor="middle" font-size="2.8" font-weight="bold" fill="#ffffff">فازلين</text>`,
    `<text x="${w - marginMm - 126}" y="${tableStartY + 4.4}" text-anchor="middle" font-size="2.8" font-weight="bold" fill="#ffffff">الطي / التناظر</text>`,
    `<text x="${w - marginMm - 150}" y="${tableStartY + 4.4}" text-anchor="middle" font-size="2.8" font-weight="bold" fill="#ffffff">المقاس (سم)</text>`,
    `<text x="${marginMm + 2}" y="${tableStartY + 4.4}" text-anchor="start" font-size="2.8" font-weight="bold" fill="#ffffff">ملاحظة</text>`,
    tableRowsSvg,
    // Arabic printing instructions footer
    `<rect x="${marginMm}" y="${instrY}" width="${innerW}" height="15" rx="2" fill="#f8fafc" stroke="#cbd5e1" stroke-width="0.3"/>`,
    `<text x="${w - marginMm - 3}" y="${instrY + 5}" text-anchor="end" font-size="3.0" font-weight="bold" fill="#0f172a">تعليمات الطباعة واللصق بمقياس 1:1:</text>`,
    `<text x="${w - marginMm - 3}" y="${instrY + 9.5}" text-anchor="end" font-size="2.7" fill="#334155">1) اختر في إعدادات الطابعة: الحجم الفعلي (100% / Actual Size) بدون تصغير. 2) قِس مربع التحقق 10×10 سم بالمسطرة قبل القص.</text>`,
    `<text x="${w - marginMm - 3}" y="${instrY + 13.5}" text-anchor="end" font-size="2.7" fill="#334155">3) قص على الإطار المتقطع وطابق علامات الزوايا (A1→A2 أفقياً، A1↓B1 عمودياً) ثم الصق الأوراق بدقة.</text>`,
    `</svg>`,
  ].join('\n');
}

export function buildPrintJob(
  placedParts: PlacedAssemblyPart[],
  options: PrintTilingOptions,
): PrintJobResult {
  const paper = PAPER_SPECS[options.format];
  const marginMm = options.marginMm;
  const usableWmm = paper.widthMm - marginMm * 2;
  const usableHmm = paper.heightMm - marginMm * 2;
  const usableWcm = usableWmm / 10;
  const usableHcm = usableHmm / 10;

  const printParts = preparePrintParts(placedParts, options.splitCorsetPanels);

  let maxXcm = 20;
  let maxYcm = 20;
  for (const item of printParts) {
    const { w, h } = getRotatedDims(item);
    maxXcm = Math.max(maxXcm, item.xCm + w + options.seamAllowanceCm + 3);
    maxYcm = Math.max(maxYcm, item.yCm + h + options.seamAllowanceCm + 7);
  }
  const sheetWidthCm = r1(maxXcm);
  const sheetHeightCm = r1(maxYcm);

  const cols = Math.max(1, Math.ceil(sheetWidthCm / usableWcm));
  const rows = Math.max(1, Math.ceil(sheetHeightCm / usableHcm));
  const partsGroupCm = renderPartsGroupCm(printParts, options.seamAllowanceCm);

  const rawTiles: Array<{ code: string; row: number; col: number; isEmpty: boolean }> = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const code = `${rowLetter(r)}${c + 1}`;
      const isEmpty = !tileIntersectsParts(
        c * usableWcm,
        r * usableHcm,
        usableWcm,
        usableHcm,
        printParts,
        options.seamAllowanceCm,
      );
      rawTiles.push({ code, row: r, col: c, isEmpty });
    }
  }

  // Place the 10x10 cm calibration square on the first actually printed tile
  const firstPrintedCode =
    rawTiles.find((t) => !(options.skipEmptyPages && t.isEmpty))?.code || rawTiles[0]?.code || 'A1';

  const allTiles: TilePage[] = rawTiles.map((t) => {
    const hasCalibrationSquare = t.code === firstPrintedCode;
    const svg = buildSingleTileSvg({
      paper,
      marginMm,
      usableWmm,
      usableHmm,
      row: t.row,
      col: t.col,
      rows,
      cols,
      code: t.code,
      originXcm: t.col * usableWcm,
      originYcm: t.row * usableHcm,
      partsGroupCm,
      includeCalibrationSquare: hasCalibrationSquare,
    });
    return { ...t, hasCalibrationSquare, svg };
  });

  const printedTiles = options.skipEmptyPages ? allTiles.filter((t) => !t.isEmpty) : allTiles;
  const overviewSvg = options.includeOverviewPage
    ? buildOverviewPageSvg({
        paper,
        marginMm,
        rows,
        cols,
        usableWcm,
        usableHcm,
        sheetWidthCm,
        sheetHeightCm,
        parts: printParts,
        partsGroupCm,
        allTiles,
        printedCount: printedTiles.length,
      })
    : null;

  return {
    format: options.format,
    paper,
    marginMm,
    usableWmm,
    usableHmm,
    rows,
    cols,
    sheetWidthCm,
    sheetHeightCm,
    printParts,
    allTiles,
    printedTiles,
    overviewSvg,
    totalPrintedPages: printedTiles.length + (overviewSvg ? 1 : 0),
  };
}

export type CutMaterialKind = 'main' | 'lining' | 'interfacing';
export type FabricLayMode = 'folded' | 'open';

export interface CutPlanOptions {
  fabricWidthCm: number;
  layMode: FabricLayMode;
  seamAllowanceCm: number;
  splitCorsetPanels: boolean;
  oneWayFabric: boolean;
  allowRotate90: boolean;
  bufferPercent: number;
  cutGapCm: number;
}

export interface PlacedCutCopy {
  id: string;
  sourcePartId: string;
  nameAr: string;
  copyLabelAr: string;
  layerNoteAr: string;
  color: string;
  onFold: boolean;
  unfoldedFullWidth: boolean;
  mirrored: boolean;
  rotated90: boolean;
  exceedsWidth: boolean;
  widthCm: number;
  heightCm: number;
  xCm: number;
  yCm: number;
  svgPath: string;
  saPath: string;
  origWidthCm: number;
  origHeightCm: number;
  areaCm2: number;
}

export interface MaterialCutPlan {
  material: CutMaterialKind;
  materialLabelAr: string;
  fabricWidthCm: number;
  usableWidthCm: number;
  layMode: FabricLayMode;
  placedCopies: PlacedCutCopy[];
  oversizedCount: number;
  netLengthCm: number;
  netLengthM: number;
  recommendedLengthM: number;
  utilizationPercent: number;
  wastePercent: number;
  totalPiecesCount: number;
  svg: string;
}

export const CUT_MATERIAL_LABELS: Record<CutMaterialKind, string> = {
  main: 'قماش أساسي',
  lining: 'بطانة',
  interfacing: 'فازلين',
};

function getCountForMaterial(item: PlacedAssemblyPart, material: CutMaterialKind): number {
  const cs = item.cutSpec || getDefaultCutSpecForSlot(item.part.slot);
  if (material === 'main') return Math.max(0, Number(cs.cutMain ?? 1));
  if (material === 'lining') return Math.max(0, Number(cs.cutLining ?? 0));
  return Math.max(0, Number(cs.cutInterfacing ?? 0));
}

function buildCopySpecsForMaterial(
  parts: PlacedAssemblyPart[],
  material: CutMaterialKind,
  layMode: FabricLayMode,
  seamAllowanceCm: number,
): Array<Omit<PlacedCutCopy, 'xCm' | 'yCm' | 'rotated90' | 'exceedsWidth'>> {
  const copies: Array<Omit<PlacedCutCopy, 'xCm' | 'yCm' | 'rotated90' | 'exceedsWidth'>> = [];
  const sa = Math.max(0, seamAllowanceCm);

  for (const item of parts) {
    const count = getCountForMaterial(item, material);
    if (count <= 0) continue;
    const cs = item.cutSpec || getDefaultCutSpecForSlot(item.part.slot);
    const baseW = Math.max(2, item.geometry.widthCm);
    const baseH = Math.max(2, item.geometry.heightCm);
    const saPath = computeSeamAllowanceSvgPath(item.geometry.points, sa);

    if (layMode === 'folded') {
      if (cs.onFold) {
        // On folded fabric, onFold pieces sit flush against the fold edge (x = 0) as half-width
        for (let i = 0; i < count; i++) {
          const wCm = r1(baseW + sa);
          const hCm = r1(baseH + sa * 2);
          copies.push({
            id: `${item.instanceId}_${material}_f_${i}`,
            sourcePartId: item.part.id,
            nameAr: item.part.nameAr,
            copyLabelAr: count > 1 ? `على الطي (${i + 1}/${count})` : 'على الطي',
            layerNoteAr: 'يُقص على خط الطي مباشرة',
            color: item.part.color || '#0284c7',
            onFold: true,
            unfoldedFullWidth: false,
            mirrored: false,
            widthCm: wCm,
            heightCm: hCm,
            svgPath: item.geometry.svgPath,
            saPath,
            origWidthCm: baseW,
            origHeightCm: baseH,
            areaCm2: r1(wCm * hCm * 0.82),
          });
        }
      } else if (cs.mirrorPair) {
        // Cutting through 2 layers yields 1 pair (left + right) per placement
        const placements = Math.ceil(count / 2);
        for (let i = 0; i < placements; i++) {
          const isOddRemainder = count % 2 === 1 && i === placements - 1;
          const wCm = r1(baseW + sa * 2);
          const hCm = r1(baseH + sa * 2);
          copies.push({
            id: `${item.instanceId}_${material}_mp_${i}`,
            sourcePartId: item.part.id,
            nameAr: item.part.nameAr,
            copyLabelAr: isOddRemainder ? '1× طبقة مفردة' : '1× على طبقتين = زوج (يمين + يسار)',
            layerNoteAr: isOddRemainder ? 'قطعة مفردة (عدد فردي)' : 'طبقتان معاً = يمين ويسار',
            color: item.part.color || '#0284c7',
            onFold: false,
            unfoldedFullWidth: false,
            mirrored: false,
            widthCm: wCm,
            heightCm: hCm,
            svgPath: item.geometry.svgPath,
            saPath,
            origWidthCm: baseW,
            origHeightCm: baseH,
            areaCm2: r1(wCm * hCm * 0.82),
          });
        }
      } else {
        // Normal pieces on folded fabric: 2 layers per placement
        const placements = Math.ceil(count / 2);
        for (let i = 0; i < placements; i++) {
          const isOddRemainder = count % 2 === 1 && i === placements - 1;
          const wCm = r1(baseW + sa * 2);
          const hCm = r1(baseH + sa * 2);
          copies.push({
            id: `${item.instanceId}_${material}_n_${i}`,
            sourcePartId: item.part.id,
            nameAr: item.part.nameAr,
            copyLabelAr: isOddRemainder ? `طبقة مفردة (${i + 1}/${placements})` : `طبقتان معاً (${i + 1}/${placements})`,
            layerNoteAr: isOddRemainder ? 'طبقة واحدة' : 'طبقتان معاً',
            color: item.part.color || '#0284c7',
            onFold: false,
            unfoldedFullWidth: false,
            mirrored: false,
            widthCm: wCm,
            heightCm: hCm,
            svgPath: item.geometry.svgPath,
            saPath,
            origWidthCm: baseW,
            origHeightCm: baseH,
            areaCm2: r1(wCm * hCm * 0.82),
          });
        }
      }
    } else {
      // OPEN (single layer) fabric
      if (cs.onFold) {
        // Unfolded across fold edge to full 2x width
        for (let i = 0; i < count; i++) {
          const wCm = r1(baseW * 2 + sa * 2);
          const hCm = r1(baseH + sa * 2);
          copies.push({
            id: `${item.instanceId}_${material}_of_${i}`,
            sourcePartId: item.part.id,
            nameAr: item.part.nameAr,
            copyLabelAr: count > 1 ? `مفتوح على خط الطي (${i + 1}/${count})` : 'مفتوح على خط الطي',
            layerNoteAr: 'مفتوح بالكامل (ضعف العرض)',
            color: item.part.color || '#0284c7',
            onFold: false,
            unfoldedFullWidth: true,
            mirrored: false,
            widthCm: wCm,
            heightCm: hCm,
            svgPath: item.geometry.svgPath,
            saPath,
            origWidthCm: baseW,
            origHeightCm: baseH,
            areaCm2: r1(wCm * hCm * 0.82),
          });
        }
      } else {
        for (let i = 0; i < count; i++) {
          const isMirrored = cs.mirrorPair && i % 2 === 1;
          const wCm = r1(baseW + sa * 2);
          const hCm = r1(baseH + sa * 2);
          copies.push({
            id: `${item.instanceId}_${material}_o_${i}`,
            sourcePartId: item.part.id,
            nameAr: item.part.nameAr,
            copyLabelAr: cs.mirrorPair
              ? (isMirrored ? `يسار (${i + 1}/${count})` : `يمين (${i + 1}/${count})`)
              : count > 1
                ? `نسخة ${i + 1}/${count}`
                : 'نسخة 1/1',
            layerNoteAr: cs.mirrorPair ? (isMirrored ? 'معكوس (يسار)' : 'أساسي (يمين)') : 'طبقة واحدة',
            color: item.part.color || '#0284c7',
            onFold: false,
            unfoldedFullWidth: false,
            mirrored: isMirrored,
            widthCm: wCm,
            heightCm: hCm,
            svgPath: item.geometry.svgPath,
            saPath,
            origWidthCm: baseW,
            origHeightCm: baseH,
            areaCm2: r1(wCm * hCm * 0.82),
          });
        }
      }
    }
  }
  return copies;
}

export function renderCutPlanSvg(plan: Omit<MaterialCutPlan, 'svg'>): string {
  const usableW = Math.max(20, plan.usableWidthCm);
  const lengthCm = Math.max(40, plan.netLengthCm + 6);
  const padLeft = 10;
  const padRight = 6;
  const padTop = 12;
  const padBottom = 8;
  const vbW = r1(usableW + padLeft + padRight);
  const vbH = r1(lengthCm + padTop + padBottom);

  // Ruler ticks every 10 cm along the left side
  const rulerTicks: string[] = [];
  for (let y = 0; y <= lengthCm; y += 10) {
    const isMeter = y % 100 === 0;
    rulerTicks.push(
      `<line x1="${padLeft - (isMeter ? 4 : 2.2)}" y1="${r1(padTop + y)}" x2="${padLeft}" y2="${r1(padTop + y)}" stroke="#475569" stroke-width="${isMeter ? 0.35 : 0.2}"/>` +
      (y % 20 === 0
        ? `<text x="${padLeft - 4.6}" y="${r1(padTop + y + 1)}" text-anchor="end" font-size="2.2" fill="#334155">${y >= 100 && y % 100 === 0 ? `${y / 100}m` : `${y}`}</text>`
        : ''),
    );
  }

  const piecesSvg = plan.placedCopies
    .map((cp) => {
      const stroke = cp.exceedsWidth ? '#dc2626' : cp.color;
      const fill = cp.exceedsWidth ? '#fee2e2' : `${cp.color}1a`;
      const x = r1(padLeft + cp.xCm);
      const y = r1(padTop + cp.yCm);
      const cx = r1(x + cp.widthCm / 2);
      const cy = r1(y + cp.heightCm / 2);
      return [
        `<g>`,
        `<rect x="${x}" y="${y}" width="${cp.widthCm}" height="${cp.heightCm}" fill="${fill}" stroke="${stroke}" stroke-width="${cp.exceedsWidth ? 0.45 : 0.28}" stroke-dasharray="${cp.exceedsWidth ? '1.2 0.6' : ''}"/>`,
        // Grainline arrow inside box
        `<line x1="${cx}" y1="${r1(y + Math.min(3, cp.heightCm * 0.2))}" x2="${cx}" y2="${r1(y + Math.max(cp.heightCm - 3, cp.heightCm * 0.8))}" stroke="#475569" stroke-width="0.18" stroke-dasharray="0.8 0.4"/>`,
        `<text x="${cx}" y="${r1(cy - 0.8)}" text-anchor="middle" font-size="${Math.max(1.8, Math.min(3.0, cp.widthCm * 0.14))}" font-weight="bold" fill="${cp.exceedsWidth ? '#991b1b' : '#0f172a'}">${escXml(cp.nameAr.slice(0, 22))}</text>`,
        `<text x="${cx}" y="${r1(cy + 1.8)}" text-anchor="middle" font-size="${Math.max(1.5, Math.min(2.3, cp.widthCm * 0.12))}" fill="#334155">${escXml(cp.copyLabelAr)}</text>`,
        `<text x="${cx}" y="${r1(cy + 4.0)}" text-anchor="middle" font-size="1.6" fill="#64748b">${cp.widthCm}×${cp.heightCm} cm${cp.rotated90 ? ' (90°)' : ''}</text>`,
        cp.exceedsWidth
          ? `<text x="${cx}" y="${r1(y + 2.6)}" text-anchor="middle" font-size="2.0" font-weight="bold" fill="#dc2626">تجاوز عرض القماش!</text>`
          : '',
        `</g>`,
      ].join('');
    })
    .join('\n');

  const foldEdgeSvg =
    plan.layMode === 'folded'
      ? `<line x1="${padLeft}" y1="${padTop}" x2="${padLeft}" y2="${r1(padTop + lengthCm)}" stroke="#0f172a" stroke-width="0.65" stroke-dasharray="2.4 1.0 0.5 1.0"/>` +
        `<text x="${padLeft + 1.5}" y="${padTop - 2.2}" font-size="2.6" font-weight="bold" fill="#0f172a">خط الطي (Fold)</text>` +
        `<text x="${r1(padLeft + usableW - 1.5)}" y="${padTop - 2.2}" text-anchor="end" font-size="2.4" fill="#64748b">حافة القماش / البورسل</text>`
      : `<text x="${padLeft + 1.5}" y="${padTop - 2.2}" font-size="2.4" fill="#64748b">البورسل (يسار)</text>` +
        `<text x="${r1(padLeft + usableW - 1.5)}" y="${padTop - 2.2}" text-anchor="end" font-size="2.4" fill="#64748b">البورسل (يمين)</text>`;

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" dir="ltr" viewBox="0 0 ${vbW} ${vbH}" style="display:block;width:100%;height:auto;background:#ffffff;">`,
    `<rect x="0" y="0" width="${vbW}" height="${vbH}" fill="#ffffff"/>`,
    `<text x="${r1(vbW / 2)}" y="4.8" text-anchor="middle" font-size="3.1" font-weight="bold" fill="#0f172a">${escXml(plan.materialLabelAr)} — عرض ${plan.fabricWidthCm} سم (المتاح ${usableW} سم · ${plan.layMode === 'folded' ? 'مطوي' : 'مفتوح'})</text>`,
    // Fabric rectangle
    `<rect x="${padLeft}" y="${padTop}" width="${usableW}" height="${lengthCm}" fill="#f8fafc" stroke="#94a3b8" stroke-width="0.4"/>`,
    foldEdgeSvg,
    rulerTicks.join(''),
    piecesSvg,
    `</svg>`,
  ].join('\n');
}

export function buildCutPlanForMaterial(
  placedParts: PlacedAssemblyPart[],
  material: CutMaterialKind,
  options: CutPlanOptions,
): MaterialCutPlan {
  const workParts = preparePrintParts(placedParts, options.splitCorsetPanels);
  const fabricWidthCm = Math.max(40, Number(options.fabricWidthCm) || 140);
  const selvedge = 1.5;
  const usableWidthCm = r1(
    options.layMode === 'folded'
      ? Math.max(20, fabricWidthCm / 2 - selvedge)
      : Math.max(30, fabricWidthCm - selvedge * 2),
  );
  const gap = Math.max(0.2, Math.min(3, Number(options.cutGapCm ?? 0.5)));
  const rawCopies = buildCopySpecsForMaterial(workParts, material, options.layMode, options.seamAllowanceCm);

  if (rawCopies.length === 0) {
    const emptyBase: Omit<MaterialCutPlan, 'svg'> = {
      material,
      materialLabelAr: CUT_MATERIAL_LABELS[material],
      fabricWidthCm,
      usableWidthCm,
      layMode: options.layMode,
      placedCopies: [],
      oversizedCount: 0,
      netLengthCm: 0,
      netLengthM: 0,
      recommendedLengthM: 0,
      utilizationPercent: 0,
      wastePercent: 0,
      totalPiecesCount: 0,
    };
    return { ...emptyBase, svg: renderCutPlanSvg(emptyBase) };
  }

  const placedCopies: PlacedCutCopy[] = [];
  let maxBottomY = 0;

  // Separate onFold pieces (placed flush at x = 0 on folded fabric) from normal pieces
  const foldPieces = options.layMode === 'folded'
    ? rawCopies.filter((c) => c.onFold).sort((a, b) => b.heightCm - a.heightCm || b.widthCm - a.widthCm)
    : [];
  const otherPieces = (options.layMode === 'folded' ? rawCopies.filter((c) => !c.onFold) : rawCopies)
    .slice()
    .sort((a, b) => b.heightCm - a.heightCm || b.widthCm - a.widthCm);

  let foldCursorY = gap;
  let maxFoldWidth = 0;
  for (const fp of foldPieces) {
    const exceedsWidth = fp.widthCm > usableWidthCm;
    placedCopies.push({
      ...fp,
      xCm: 0,
      yCm: r1(foldCursorY),
      rotated90: false,
      exceedsWidth,
    });
    foldCursorY = r1(foldCursorY + fp.heightCm + gap);
    maxFoldWidth = Math.max(maxFoldWidth, fp.widthCm);
    maxBottomY = Math.max(maxBottomY, foldCursorY);
  }

  // Deterministic shelf packing for remaining pieces
  // On folded fabric, start to the right of fold pieces if space allows, otherwise below them
  let cursorX = options.layMode === 'folded' && maxFoldWidth > 0 ? r1(maxFoldWidth + gap) : gap;
  let cursorY = gap;
  let rowH = 0;
  const startXForNewRow = (yVal: number) =>
    options.layMode === 'folded' && yVal < foldCursorY ? r1(maxFoldWidth + gap) : gap;

  for (const op of otherPieces) {
    let w = op.widthCm;
    let h = op.heightCm;
    let rotated90 = false;
    const availAtCurY = usableWidthCm - startXForNewRow(cursorY);

    // Optional 90° rotation ONLY when explicitly enabled AND not one-way fabric
    if (options.allowRotate90 && !options.oneWayFabric && w > availAtCurY && h <= availAtCurY) {
      w = op.heightCm;
      h = op.widthCm;
      rotated90 = true;
    }

    if (cursorX > startXForNewRow(cursorY) && cursorX + w + gap > usableWidthCm) {
      cursorY = r1(cursorY + rowH + gap);
      cursorX = startXForNewRow(cursorY);
      rowH = 0;
    }

    // If still doesn't fit next to fold column, jump below fold pieces
    if (options.layMode === 'folded' && cursorY < foldCursorY && cursorX + w > usableWidthCm) {
      cursorY = r1(Math.max(cursorY + rowH + gap, foldCursorY));
      cursorX = gap;
      rowH = 0;
    }

    const exceedsWidth = w > usableWidthCm;
    placedCopies.push({
      ...op,
      widthCm: w,
      heightCm: h,
      xCm: r1(cursorX),
      yCm: r1(cursorY),
      rotated90,
      exceedsWidth,
    });

    cursorX = r1(cursorX + w + gap);
    rowH = Math.max(rowH, h);
    maxBottomY = Math.max(maxBottomY, r1(cursorY + h + gap));
  }

  const netLengthCm = r1(maxBottomY);
  const netLengthM = Math.round((netLengthCm / 100) * 100) / 100;
  const bufferFactor = 1 + Math.max(0, Math.min(50, Number(options.bufferPercent ?? 10))) / 100;
  const recommendedLengthM = Math.ceil((netLengthM * bufferFactor) * 10) / 10;

  const totalPieceArea = placedCopies.reduce((acc, p) => acc + p.areaCm2, 0);
  const fabricArea = Math.max(1, usableWidthCm * netLengthCm);
  const utilizationPercent = Math.min(99, Math.max(1, Math.round((totalPieceArea / fabricArea) * 100)));
  const wastePercent = Math.max(0, 100 - utilizationPercent);
  const oversizedCount = placedCopies.filter((p) => p.exceedsWidth).length;

  const baseResult: Omit<MaterialCutPlan, 'svg'> = {
    material,
    materialLabelAr: CUT_MATERIAL_LABELS[material],
    fabricWidthCm,
    usableWidthCm,
    layMode: options.layMode,
    placedCopies,
    oversizedCount,
    netLengthCm,
    netLengthM,
    recommendedLengthM,
    utilizationPercent,
    wastePercent,
    totalPiecesCount: placedCopies.length,
  };

  return { ...baseResult, svg: renderCutPlanSvg(baseResult) };
}

export function buildAllCutPlans(
  placedParts: PlacedAssemblyPart[],
  options: CutPlanOptions,
): Record<CutMaterialKind, MaterialCutPlan> {
  return {
    main: buildCutPlanForMaterial(placedParts, 'main', options),
    lining: buildCutPlanForMaterial(placedParts, 'lining', options),
    interfacing: buildCutPlanForMaterial(placedParts, 'interfacing', options),
  };
}

export function buildCutPlanPrintPageSvg(
  plans: Record<CutMaterialKind, MaterialCutPlan>,
  paper: PaperSpec,
): string {
  const active = (['main', 'lining', 'interfacing'] as CutMaterialKind[])
    .map((k) => plans[k])
    .filter((p) => p.totalPiecesCount > 0);
  const w = paper.widthMm;
  const h = paper.heightMm;
  const margin = 12;
  const rowsSvg = active
    .map((pl, idx) => {
      const y = margin + 24 + idx * 14;
      return (
        `<rect x="${margin}" y="${y - 5}" width="${w - margin * 2}" height="12" rx="1.5" fill="#f8fafc" stroke="#cbd5e1" stroke-width="0.3"/>` +
        `<text x="${w - margin - 3}" y="${y + 1}" text-anchor="end" font-size="3.6" font-weight="bold" fill="#0f172a">${escXml(pl.materialLabelAr)} (${pl.fabricWidthCm} سم · ${pl.layMode === 'folded' ? 'مطوي' : 'مفتوح'})</text>` +
        `<text x="${w - margin - 3}" y="${y + 5.2}" text-anchor="end" font-size="2.9" fill="#334155">الصافي: ${pl.netLengthM.toFixed(2)} م | الموصى به (مع هامش الأمان): ${pl.recommendedLengthM.toFixed(2)} م | الاستغلال: ${pl.utilizationPercent}% | القطع: ${pl.totalPiecesCount}</text>`
      );
    })
    .join('');

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" dir="ltr" width="${w}mm" height="${h}mm" viewBox="0 0 ${w} ${h}" style="display:block;background:#ffffff;">`,
    `<rect x="0" y="0" width="${w}" height="${h}" fill="#ffffff"/>`,
    `<text x="${w - margin}" y="${margin + 7}" text-anchor="end" font-size="5.0" font-weight="bold" fill="#0f172a">خطة القص والقماش — للتخطيط فقط (ليست بمقياس 1:1)</text>`,
    `<text x="${w - margin}" y="${margin + 13}" text-anchor="end" font-size="3.0" fill="#64748b">تقدير كمية القماش المطلوبة بناءً على القطع المختارة وهوامش الخياطة</text>`,
    rowsSvg,
    `</svg>`,
  ].join('\n');
}

export function buildPrintableHtmlDocument(
  job: PrintJobResult,
  extraCutPlanPageSvg?: string | null,
): string {
  const pages: string[] = [];
  if (job.overviewSvg) pages.push(job.overviewSvg);
  for (const tile of job.printedTiles) {
    pages.push(tile.svg);
  }
  if (extraCutPlanPageSvg) pages.push(extraCutPlanPageSvg);
  const pagesHtml = pages
    .map(
      (svg, idx) =>
        `<div class="print-page"${idx < pages.length - 1 ? ' style="break-after:page;page-break-after:always;"' : ''}>${svg}</div>`,
    )
    .join('\n');

  return [
    `<!DOCTYPE html>`,
    `<html lang="ar">`,
    `<head>`,
    `<meta charset="utf-8"/>`,
    `<title>طباعة الباترون 1:1 (${job.format})</title>`,
    `<style>`,
    `@page { size: ${job.paper.cssSize}; margin: 0; }`,
    `html, body { margin: 0; padding: 0; background: #ffffff; -webkit-print-color-adjust: exact; print-color-adjust: exact; }`,
    `.print-page { width: ${job.paper.widthMm}mm; height: ${job.paper.heightMm}mm; overflow: hidden; margin: 0; padding: 0; }`,
    `svg { display: block; width: ${job.paper.widthMm}mm; height: ${job.paper.heightMm}mm; }`,
    `</style>`,
    `</head>`,
    `<body>`,
    pagesHtml,
    `</body>`,
    `</html>`,
  ].join('\n');
}
