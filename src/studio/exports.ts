import { I18N } from './i18n';
import { escHtml, type Pt } from './geometry';
import { buildSvgContent, hexToRgb } from './renderers';
import { formatPieceCenterLabels, packLayoutForExport, resolveExportGarmentSlug } from './patternValidation';

export const isFramedEnv = (() => {
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
})();

export function pdfEscape(str: unknown): string {
  const cleaned = String(str ?? '')
    .replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue')
    .replace(/Ä/g, 'Ae').replace(/Ö/g, 'Oe').replace(/Ü/g, 'Ue')
    .replace(/ß/g, 'ss').replace(/×/g, 'x')
    .replace(/[^\x20-\x7E]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
}

function hexToPdfRgb(hex: string): string {
  const [r, g, b] = hexToRgb(hex);
  return `${(r / 255).toFixed(2)} ${(g / 255).toFixed(2)} ${(b / 255).toFixed(2)}`;
}

export function createExportManager(
  state: any,
  getLayout: () => any,
  getMultiLayouts: () => any[],
  showToast: (msg: string) => void,
) {
  let activeExport: any = null;
  const T = () => I18N[state.lang];

  function buildPrintPages(layout: any, mode = 'a4') {
    const isA0 = mode === 'a0';
    const tileW = isA0 ? 81.1 : 19.0;
    const tileH = isA0 ? 115.9 : 27.7;
    const svgWmm = isA0 ? '811mm' : '190mm';
    const svgHmm = isA0 ? '1159mm' : '277mm';
    const pageClass = isA0 ? 'print-a0-page' : 'print-a4-page';
    const cols = Math.max(1, Math.ceil(layout.width / tileW));
    const rows = Math.max(1, Math.ceil(layout.height / tileH));
    const total = cols * rows;
    const multi = getMultiLayouts();
    const isMulti = state.multiSizeEnabled && multi.length >= 2;
    const sizeLbl = isMulti ? 'MULTISIZE' : state.activeSize;
    const brand = escHtml(state.brand.name || 'Pattern Studio Pro');
    const pages: string[] = [];

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const ox = c * tileW, oy = r * tileH;
        const pNum = r * cols + c + 1;
        const innerSvg = buildSvgContent(state, layout, multi, true, `pr${pNum}_`);
        pages.push(
          `<div class="${pageClass}">` +
          `<svg width="${svgWmm}" height="${svgHmm}" viewBox="${ox.toFixed(2)} ${oy.toFixed(2)} ${tileW.toFixed(2)} ${tileH.toFixed(2)}" xmlns="http://www.w3.org/2000/svg" style="display:block;overflow:hidden;border:0.3mm dashed #94a3b8;">` +
          innerSvg +
          `<rect x="${(ox + 0.2).toFixed(2)}" y="${(oy + 0.2).toFixed(2)}" width="${(tileW - 0.4).toFixed(2)}" height="${isA0 ? '2.2' : '1.15'}" fill="rgba(255,255,255,0.9)"/>` +
          `<text x="${(ox + 0.5).toFixed(2)}" y="${(oy + (isA0 ? 1.8 : 1.0)).toFixed(2)}" fill="#334155" font-size="${isA0 ? '1.3' : '0.65'}" font-family="monospace">${brand} · ${mode.toUpperCase()} · ${state.garment.toUpperCase()} (${escHtml(sizeLbl)}) · Page ${pNum}/${total} [R${r + 1}-C${c + 1}] · 100% Scale</text>` +
          `</svg>` +
          `</div>`,
        );
      }
    }
    return { html: pages.join('\n'), cols, rows, tileW, tileH, isA0 };
  }

  function buildStandalonePrintHtml(printHtml: string, mode: string, title: string) {
    const isA0 = mode === 'a0';
    const pageRule = isA0 ? 'size: 841mm 1189mm; margin: 0;' : 'size: A4 portrait; margin: 0;';
    return `<!DOCTYPE html><html><head><meta charset="UTF-8"><title>${escHtml(title)}</title><style>` +
      `*{box-sizing:border-box}body{margin:0;background:#e2e8f0;font-family:system-ui,sans-serif}` +
      `.bar{position:sticky;top:0;z-index:10;background:#0f172a;color:#fff;padding:10px 16px;display:flex;align-items:center;justify-content:space-between;gap:12px}` +
      `.bar button{background:#2563eb;color:#fff;border:0;border-radius:6px;padding:8px 16px;font-weight:600;cursor:pointer}` +
      `.print-a4-page{width:210mm;height:297mm;padding:10mm;margin:12px auto;background:#fff;box-shadow:0 2px 8px rgba(0,0,0,.15);overflow:hidden}` +
      `.print-a0-page{width:841mm;height:1189mm;padding:15mm;margin:12px auto;background:#fff;box-shadow:0 2px 8px rgba(0,0,0,.15);overflow:hidden}` +
      `@media print{@page{${pageRule}}body{background:#fff}.bar{display:none!important}.print-a4-page,.print-a0-page{margin:0;box-shadow:none;page-break-after:always;break-after:page}.print-a4-page:last-child,.print-a0-page:last-child{page-break-after:auto;break-after:auto}}` +
      `</style></head><body>` +
      `<div class="bar"><span>${escHtml(title)} — 100% Scale (1:1)</span><button onclick="window.print()">Print / Save as PDF (1:1)</button></div>` +
      printHtml + `</body></html>`;
  }

  function buildPdfPreviewSvg(layout: any, mode: string, cols: number, rows: number, tileW: number, tileH: number, darkBg: boolean) {
    const w = Math.max(layout.width, 20), h = Math.max(layout.height, 20);
    const bg = darkBg ? '#0a0a0f' : '#ffffff';
    const gridColor = darkBg ? 'rgba(255,255,255,0.22)' : 'rgba(239,68,68,0.45)';
    const strokeOverride = darkBg ? '<style>.pdf-prev path{stroke:#ffffff !important;} .pdf-prev text{fill:#e2e8f0 !important;}</style>' : '';
    const overlay: string[] = [];
    if (mode === 'beamer') {
      for (let gx = 0; gx <= w; gx += 10) overlay.push(`<line x1="${gx}" y1="0" x2="${gx}" y2="${h}" stroke="${gridColor}" stroke-width="0.16"/>`);
      for (let gy = 0; gy <= h; gy += 10) overlay.push(`<line x1="0" y1="${gy}" x2="${w}" y2="${gy}" stroke="${gridColor}" stroke-width="0.16"/>`);
    } else {
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const x = c * tileW, y = r * tileH;
          overlay.push(`<rect x="${x.toFixed(2)}" y="${y.toFixed(2)}" width="${tileW.toFixed(2)}" height="${tileH.toFixed(2)}" fill="none" stroke="${gridColor}" stroke-width="0.25" stroke-dasharray="1.2 0.8"/>`);
          overlay.push(`<text x="${(x + 1.2).toFixed(2)}" y="${(y + 2.6).toFixed(2)}" fill="${gridColor}" font-size="1.8" font-family="monospace" font-weight="700">${mode.toUpperCase()} #${r * cols + c + 1}</text>`);
        }
      }
    }
    return `<svg class="pdf-prev" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w.toFixed(2)} ${h.toFixed(2)}" style="width:100%;height:auto;max-height:360px;display:block;background:${bg};border-radius:6px;">${strokeOverride}${buildSvgContent(state, layout, getMultiLayouts(), true, 'prev_')}<g pointer-events="none">${overlay.join('')}</g></svg>`;
  }

  function buildSinglePagePreviewSvg(layout: any, mode: string, row: number, col: number, tileW: number, tileH: number, totalPages: number) {
    const ox = col * tileW, oy = row * tileH;
    const pNum = row * Math.max(1, Math.ceil(layout.width / tileW)) + col + 1;
    const isA0 = mode === 'a0';
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${ox.toFixed(2)} ${oy.toFixed(2)} ${tileW.toFixed(2)} ${tileH.toFixed(2)}" style="width:100%;max-width:440px;height:auto;margin:0 auto;display:block;background:#ffffff;border:1px dashed #64748b;border-radius:6px;">` +
      buildSvgContent(state, layout, getMultiLayouts(), true, `pg${pNum}_`) +
      `<rect x="${(ox + 0.2).toFixed(2)}" y="${(oy + 0.2).toFixed(2)}" width="${(tileW - 0.4).toFixed(2)}" height="${isA0 ? '2.4' : '1.2'}" fill="rgba(255,255,255,0.92)"/>` +
      `<text x="${(ox + 0.6).toFixed(2)}" y="${(oy + (isA0 ? 1.9 : 1.0)).toFixed(2)}" fill="#0f172a" font-size="${isA0 ? '1.4' : '0.7'}" font-family="monospace" font-weight="700">${mode.toUpperCase()} Page ${pNum}/${totalPages} [R${row + 1}-C${col + 1}] · ${tileW.toFixed(1)}×${tileH.toFixed(1)} cm · 100%</text>` +
      `</svg>`;
  }

  function renderSvgToPngImg(svgMarkup: string, widthPx: number, heightPx: number, altText: string, onReady: (el: HTMLImageElement | null) => void) {
    try {
      const encoded = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svgMarkup);
      const img = new Image();
      img.onload = () => {
        try {
          const c = document.createElement('canvas');
          c.width = widthPx;
          c.height = heightPx;
          const ctx = c.getContext('2d');
          if (!ctx) { onReady(null); return; }
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, widthPx, heightPx);
          ctx.drawImage(img, 0, 0, widthPx, heightPx);
          const out = document.createElement('img');
          out.src = c.toDataURL('image/png');
          out.alt = altText;
          out.className = 'w-full max-w-[540px] mx-auto block rounded border border-zinc-400 shadow bg-white';
          onReady(out);
        } catch { onReady(null); }
      };
      img.onerror = () => onReady(null);
      img.src = encoded;
    } catch { onReady(null); }
  }

  function renderSandboxPngViewer(exp: any) {
    const host = document.getElementById('exportPdfFrameHost');
    const hint = document.getElementById('exportPngHint');
    if (!host || !hint) return;
    hint.textContent = T().expPngHint;
    hint.classList.remove('hidden');
    host.innerHTML = '';
    host.className = 'w-full min-h-[360px] max-h-[460px] rounded-lg border border-[var(--border)] overflow-auto bg-zinc-100 p-3 space-y-3';

    if (!exp || !exp.layout) return;
    const total = exp.cols * exp.rows;
    const maxInitial = Math.min(total, 6);
    const makePageCard = (r: number, c: number) => {
      const pNum = r * exp.cols + c + 1;
      const card = document.createElement('div');
      card.className = 'bg-white rounded-lg border border-zinc-300 p-2.5 space-y-2 text-zinc-900';
      const hdr = document.createElement('div');
      hdr.className = 'text-[11px] font-mono font-semibold text-zinc-700 flex items-center justify-between';
      hdr.textContent = `${exp.mode.toUpperCase()} Page ${pNum}/${total} [R${r + 1}-C${c + 1}] — PNG`;
      card.appendChild(hdr);
      const svgStr = exp.mode === 'beamer'
        ? exp.previewSvg
        : buildSinglePagePreviewSvg(exp.layout, exp.mode, r, c, exp.tileW, exp.tileH, total);
      const wPx = 840;
      const hPx = exp.mode === 'beamer' ? Math.round(840 * (exp.layout.height / Math.max(20, exp.layout.width))) : 1188;
      renderSvgToPngImg(svgStr, wPx, Math.max(320, Math.min(1400, hPx)), `${exp.filename} page ${pNum}`, (imgEl) => {
        if (imgEl) card.appendChild(imgEl);
        else {
          const fb = document.createElement('div');
          fb.innerHTML = svgStr;
          card.appendChild(fb);
        }
      });
      host.appendChild(card);
    };

    let count = 0;
    for (let r = 0; r < exp.rows && count < maxInitial; r++) {
      for (let c = 0; c < exp.cols && count < maxInitial; c++) {
        makePageCard(r, c);
        count++;
      }
    }
    if (total > maxInitial) {
      const moreBtn = document.createElement('button');
      moreBtn.type = 'button';
      moreBtn.className = 'w-full py-2 rounded-md bg-blue-600 text-white font-semibold text-xs cursor-pointer hover:bg-blue-700';
      moreBtn.textContent = state.lang === 'ar'
        ? `عرض باقي الصفحات (${maxInitial + 1} – ${total})`
        : `Restliche Seiten laden (${maxInitial + 1} – ${total})`;
      moreBtn.addEventListener('click', () => {
        moreBtn.remove();
        let idx = 0;
        for (let r = 0; r < exp.rows; r++) {
          for (let c = 0; c < exp.cols; c++) {
            idx++;
            if (idx > maxInitial) makePageCard(r, c);
          }
        }
      });
      host.appendChild(moreBtn);
    }
  }

  function openExportFullscreen() {
    if (!activeExport) return;
    const ov = document.getElementById('exportFullscreenOverlay');
    const titleEl = document.getElementById('exportFsTitle');
    const metaEl = document.getElementById('exportModalMeta');
    const body = document.getElementById('exportFsBody');
    if (!ov || !titleEl || !body) return;
    titleEl.textContent = `${activeExport.filename} · ${metaEl?.textContent || ''}`;
    if (activeExport.previewSvg) {
      body.innerHTML = `<div class="w-full max-w-5xl bg-white rounded-lg p-4 shadow-2xl">${activeExport.previewSvg}</div>`;
    } else if (activeExport.rawText) {
      body.innerHTML = `<pre class="w-full max-w-5xl bg-zinc-900 text-zinc-100 p-4 rounded-lg text-xs font-mono overflow-auto max-h-[85dvh]">${escHtml(activeExport.rawText)}</pre>`;
    }
    ov.classList.remove('hidden');
  }

  function switchExportPdfTab(tab: 'overview' | 'pdf') {
    const ovPane = document.getElementById('exportOverviewPane');
    const pdfPane = document.getElementById('exportPdfViewerPane');
    const bOv = document.getElementById('btnExpTabOverview');
    const bPdf = document.getElementById('btnExpTabPdfViewer');
    const host = document.getElementById('exportPdfFrameHost');
    if (!ovPane || !pdfPane || !bOv || !bPdf || !host) return;
    const activeCls = 'px-3 py-1.5 rounded-t-md font-semibold border border-b-0 border-[var(--border)] bg-[var(--primary,#2563eb)] text-[var(--primary-foreground,#ffffff)] cursor-pointer';
    const idleCls = 'px-3 py-1.5 rounded-t-md font-medium border border-b-0 border-transparent text-[var(--muted-foreground)] hover:text-[var(--foreground)] cursor-pointer';
    if (tab === 'pdf') {
      ovPane.classList.add('hidden');
      pdfPane.classList.remove('hidden');
      bOv.className = idleCls;
      bPdf.className = activeCls;
      if (isFramedEnv && activeExport && !host.children.length) {
        renderSandboxPngViewer(activeExport);
      }
    } else {
      ovPane.classList.remove('hidden');
      pdfPane.classList.add('hidden');
      bOv.className = activeCls;
      bPdf.className = idleCls;
    }
  }

  function deliverExport({
    blob, filename, kind, mode = 'a4', metaText, rawText = null,
    previewSvg = null, layout = null, darkBg = false, cols = 1, rows = 1, tileW = 19, tileH = 27.7,
  }: any) {
    if (activeExport?.blobUrl) {
      try { URL.revokeObjectURL(activeExport.blobUrl); } catch {}
    }
    const blobUrl = URL.createObjectURL(blob);
    let copyPayload = rawText;

    const sizeKb = (blob.size / 1024).toFixed(1);
    const titleEl = document.getElementById('exportModalTitle');
    const metaEl = document.getElementById('exportModalMeta');
    if (titleEl) titleEl.textContent = `${T().expReadyTitle}: ${filename}`;
    if (metaEl) metaEl.textContent = `${metaText} · ${sizeKb} KB`;

    const noticeEl = document.getElementById('exportSandboxNotice');
    if (noticeEl) {
      if (isFramedEnv) {
        noticeEl.textContent = T().expSandboxNotice;
        noticeEl.classList.remove('hidden');
      } else {
        noticeEl.classList.add('hidden');
      }
    }

    const dlLink = document.getElementById('exportDirectLink') as HTMLAnchorElement | null;
    if (dlLink) {
      dlLink.href = blobUrl;
      dlLink.download = filename;
    }

    const openTabLink = document.getElementById('btnExpOpenTab') as HTMLAnchorElement | null;
    if (openTabLink) {
      openTabLink.href = blobUrl;
      openTabLink.textContent = isFramedEnv ? T().expFsBtn : T().expOpenTab;
    }

    const printBtn = document.getElementById('btnExpPrint');
    const printBox = document.getElementById('printSheetContainer');
    const dynStyle = document.getElementById('dynamicPrintPageStyle');
    if (layout && printBox && printBtn) {
      const printMode = mode === 'a0' ? 'a0' : 'a4';
      const built = buildPrintPages(layout, printMode);
      printBox.innerHTML = built.html;
      if (dynStyle) {
        dynStyle.textContent = printMode === 'a0'
          ? '@page { size: 841mm 1189mm; margin: 0; }'
          : '@page { size: A4 portrait; margin: 0; }';
      }
      printBtn.classList.remove('hidden');
      if (kind === 'pdf') {
        copyPayload = buildStandalonePrintHtml(built.html, printMode, filename);
      }
    } else if (printBox && printBtn) {
      printBox.innerHTML = '';
      printBtn.classList.add('hidden');
    }

    activeExport = { blob, blobUrl, filename, kind, mode, rawText: copyPayload, previewSvg, layout, cols, rows, tileW, tileH };

    const prevBox = document.getElementById('exportVisualPreview');
    if (prevBox) {
      if (previewSvg) {
        prevBox.innerHTML = previewSvg;
        prevBox.style.background = darkBg ? '#0a0a0f' : '#ffffff';
        prevBox.classList.remove('hidden');
      } else {
        prevBox.innerHTML = '';
        prevBox.classList.add('hidden');
      }
    }

    const pdfTabs = document.getElementById('exportPdfTabs');
    const pdfHost = document.getElementById('exportPdfFrameHost');
    const pngHint = document.getElementById('exportPngHint');
    const stripWrap = document.getElementById('exportPageStripWrap');
    const strip = document.getElementById('exportPageStrip');
    const bPdfTab = document.getElementById('btnExpTabPdfViewer');
    if (pdfTabs && pdfHost && pngHint && stripWrap && strip && bPdfTab) {
      if (kind === 'pdf') {
        pdfTabs.classList.remove('hidden');
        bPdfTab.textContent = isFramedEnv ? T().expTabPngPages : T().expTabPdfViewer;
        if (isFramedEnv) {
          pdfHost.innerHTML = '';
          pngHint.classList.add('hidden');
        } else {
          pngHint.classList.add('hidden');
          pdfHost.className = 'w-full h-[430px] rounded-lg border border-[var(--border)] overflow-hidden bg-zinc-900';
          pdfHost.innerHTML = `<object data="${blobUrl}#toolbar=1&navpanes=1" type="application/pdf" style="width:100%;height:100%;display:block;"><iframe src="${blobUrl}" style="width:100%;height:100%;border:0;"></iframe></object>`;
        }
        switchExportPdfTab('overview');

        const totalPages = cols * rows;
        if (mode !== 'beamer' && layout && totalPages >= 1) {
          stripWrap.classList.remove('hidden');
          strip.innerHTML = '';
          const addPageBtn = (label: string, active: boolean, onClick: () => void) => {
            const b = document.createElement('button');
            b.type = 'button';
            b.textContent = label;
            b.className = active
              ? 'px-2 py-1 rounded text-[11px] font-semibold bg-[var(--primary,#2563eb)] text-[var(--primary-foreground,#ffffff)] border border-[var(--primary,#2563eb)] cursor-pointer'
              : 'px-2 py-1 rounded text-[11px] font-medium bg-[var(--background,#f8fafc)] text-[var(--foreground)] border border-[var(--border)] hover:border-[var(--primary,#2563eb)] cursor-pointer';
            b.addEventListener('click', () => {
              strip.querySelectorAll('button').forEach((x) => {
                x.className = 'px-2 py-1 rounded text-[11px] font-medium bg-[var(--background,#f8fafc)] text-[var(--foreground)] border border-[var(--border)] hover:border-[var(--primary,#2563eb)] cursor-pointer';
              });
              b.className = 'px-2 py-1 rounded text-[11px] font-semibold bg-[var(--primary,#2563eb)] text-[var(--primary-foreground,#ffffff)] border border-[var(--primary,#2563eb)] cursor-pointer';
              onClick();
            });
            strip.appendChild(b);
          };
          addPageBtn(T().expAllPages, true, () => {
            if (prevBox) {
              prevBox.innerHTML = previewSvg;
              prevBox.style.background = darkBg ? '#0a0a0f' : '#ffffff';
            }
          });
          for (let r = 0; r < rows; r++) {
            for (let c = 0; c < cols; c++) {
              const pNum = r * cols + c + 1;
              addPageBtn(`${mode.toUpperCase()} #${pNum}`, false, () => {
                if (prevBox) {
                  prevBox.innerHTML = buildSinglePagePreviewSvg(layout, mode, r, c, tileW, tileH, totalPages);
                  prevBox.style.background = '#ffffff';
                }
              });
            }
          }
        } else {
          stripWrap.classList.add('hidden');
          strip.innerHTML = '';
        }
      } else {
        pdfTabs.classList.add('hidden');
        pdfHost.innerHTML = '';
        pngHint.classList.add('hidden');
        stripWrap.classList.add('hidden');
        strip.innerHTML = '';
        document.getElementById('exportOverviewPane')?.classList.remove('hidden');
        document.getElementById('exportPdfViewerPane')?.classList.add('hidden');
      }
    }

    const codeWrap = document.getElementById('exportCodeWrap');
    const codeArea = document.getElementById('exportCodeArea') as HTMLTextAreaElement | null;
    const copyBtn = document.getElementById('btnExpCopy');
    const lblCopy = document.getElementById('lblExpCopy');
    if (codeWrap && codeArea && copyBtn) {
      if (copyPayload !== null && kind !== 'pdf') {
        codeArea.value = copyPayload;
        codeWrap.classList.remove('hidden');
        copyBtn.classList.remove('hidden');
        if (lblCopy) lblCopy.textContent = T().expCopy;
      } else if (kind === 'pdf' && copyPayload) {
        codeArea.value = copyPayload;
        codeWrap.classList.add('hidden');
        copyBtn.classList.remove('hidden');
        if (lblCopy) lblCopy.textContent = T().expCopyPrintHtml;
      } else {
        codeArea.value = '';
        codeWrap.classList.add('hidden');
        copyBtn.classList.add('hidden');
      }
    }

    document.getElementById('exportModal')?.classList.remove('hidden');
    showToast(`${T().toastExport} ${filename}`);
  }

  function exportLayeredPDF(mode: 'a4' | 'a0' | 'beamer') {
    const multi = getMultiLayouts();
    const isMulti = state.multiSizeEnabled && multi.length >= 2;
    const rawLayout = isMulti ? multi[multi.length - 1] : getLayout();
    const CM = 72 / 2.54;
    const isBeamer = mode === 'beamer';
    const isA0 = mode === 'a0';
    const darkBg = isBeamer && state.beamerDark;
    const garmentSlug = resolveExportGarmentSlug(state);
    const garmentUpper = garmentSlug.toUpperCase();

    // Pack single-size pieces side-by-side across full printable page width to save paper & reduce page-edge cuts
    const layout = isMulti
      ? rawLayout
      : isA0
        ? packLayoutForExport(rawLayout, 84.1 - 3.0, { pageHeightCm: 118.9 - 3.0, headerReserveCm: 13.5, gapCm: 1.8, marginXCm: 1.0 })
        : isBeamer
          ? packLayoutForExport(rawLayout, 82.0, { headerReserveCm: 13.5, gapCm: 2.0, marginXCm: 1.5 })
          : packLayoutForExport(rawLayout, 72.0, { pageHeightCm: 26.7, headerReserveCm: 13.5, gapCm: 1.8, marginXCm: 1.2 });

    let pageWcm: number, pageHcm: number, marginCm: number, tileW: number, tileH: number, cols: number, rows: number;
    if (isBeamer) {
      marginCm = 15.0;
      tileW = layout.width; tileH = layout.height;
      pageWcm = layout.width + marginCm * 2;
      pageHcm = layout.height + marginCm * 2;
      cols = 1; rows = 1;
    } else if (isA0) {
      pageWcm = 84.1; pageHcm = 118.9; marginCm = 1.5;
      tileW = pageWcm - marginCm * 2; tileH = pageHcm - marginCm * 2;
      cols = Math.max(1, Math.ceil(layout.width / tileW));
      rows = Math.max(1, Math.ceil(layout.height / tileH));
    } else {
      pageWcm = 21.0; pageHcm = 29.7; marginCm = 1.0;
      tileW = 19.0; tileH = 27.7;
      const overlap = 1.0;
      const stepW = tileW - overlap, stepH = tileH - overlap;
      cols = Math.max(1, Math.ceil(Math.max(0, layout.width - overlap) / stepW));
      rows = Math.max(1, Math.ceil(Math.max(0, layout.height - overlap) / stepH));
    }

    const stepW = !isBeamer && !isA0 ? tileW - 1.0 : tileW;
    const stepH = !isBeamer && !isA0 ? tileH - 1.0 : tileH;
    const PAGE_W = pageWcm * CM, PAGE_H = pageHcm * CM, MARGIN = marginCm * CM;
    const sewStroke = darkBg ? '1 1 1 RG' : '0.06 0.06 0.08 RG';
    const cutStroke = darkBg ? '0.15 0.90 1.0 RG' : '0.12 0.30 0.78 RG';
    const markStroke = darkBg ? '0.95 0.78 0.25 RG' : '0.35 0.35 0.35 RG';
    const gridStroke = darkBg ? '0.28 0.28 0.32 RG' : '0.75 0.75 0.78 RG';
    const textFill = darkBg ? '1 1 1 rg' : '0.08 0.08 0.10 rg';
    const subFill = darkBg ? '0.78 0.85 0.92 rg' : '0.35 0.35 0.35 rg';
    const lineW = isBeamer ? 2.4 : 1.1;
    const cutW = isBeamer ? 2.0 : 0.85;
    const brandTxt = state.brand.name ? ` | ${state.brand.name}` : '';

    // Filter out completely blank tiles so no empty pages are wasted in PDF
    const allPiecesForBounds = isMulti ? multi.flatMap((ml) => ml.pieces || []) : (layout.pieces || []);
    const activeTiles: Array<{ row: number; col: number }> = [];
    for (let row = 0; row < rows; row++) {
      for (let col = 0; col < cols; col++) {
        if (isBeamer || (row === 0 && col === 0)) {
          activeTiles.push({ row, col });
          continue;
        }
        const ox = col * stepW, oy = row * stepH;
        const pad = Math.max(state.seamAllowance || 0, state.hemAllowance || 0, 1.5);
        const hasPieceOnTile = allPiecesForBounds.some((p: any) => {
          const px1 = (p.x || 0) - pad;
          const py1 = (p.y || 0) - pad;
          const px2 = (p.x || 0) + (p.w || 0) + pad;
          const py2 = (p.y || 0) + (p.h || 0) + pad;
          return px2 >= ox && px1 <= ox + tileW && py2 >= oy && py1 <= oy + tileH;
        });
        if (hasPieceOnTile) {
          activeTiles.push({ row, col });
        }
      }
    }

    const pushCenteredPieceLabels = (ops: string[], p: any, tx: (x: number) => string, ty: (y: number) => string) => {
      const lbl = formatPieceCenterLabels(p, state.activeSize || 'M', state.lang === 'de' ? 'de' : 'ar');
      const baseNamePt = isBeamer || isA0 ? 22 : 16;
      const baseSizePt = isBeamer || isA0 ? 17 : 13;
      const baseCutPt = isBeamer || isA0 ? 15 : 11.5;
      // Scale down smoothly only on small/narrow pieces (e.g. waistband or pocket)
      const pw = Math.max(4, Number(p.w) || 10);
      const ph = Math.max(4, Number(p.h) || 10);
      const fitScale = Math.max(0.55, Math.min(1.0, Math.min(pw / 16, ph / 12)));
      const nameFontPt = Math.round(baseNamePt * fitScale * 10) / 10;
      const sizeFontPt = Math.round(baseSizePt * fitScale * 10) / 10;
      const cutFontPt = Math.round(baseCutPt * fitScale * 10) / 10;
      const centerX = p.x + pw * 0.5;
      const centerY = p.y + ph * 0.5;
      const lineStep = Math.max(1.2, (nameFontPt * 1.35) / CM);
      const estStartX = (text: string, fontPt: number) =>
        Math.max(p.x + 0.5, centerX - ((text.length * fontPt * 0.27) / CM));
      ops.push(`BT /F1 ${nameFontPt} Tf ${textFill} ${tx(estStartX(lbl.pdfName, nameFontPt))} ${ty(centerY - lineStep)} Td (${pdfEscape(lbl.pdfName)}) Tj ET`);
      ops.push(`BT /F1 ${sizeFontPt} Tf ${textFill} ${tx(estStartX(lbl.pdfSize, sizeFontPt))} ${ty(centerY)} Td (${pdfEscape(lbl.pdfSize)}) Tj ET`);
      ops.push(`BT /F1 ${cutFontPt} Tf ${subFill} ${tx(estStartX(lbl.pdfCut, cutFontPt))} ${ty(centerY + lineStep)} Td (${pdfEscape(lbl.pdfCut)}) Tj ET`);
    };

    const pageStreams: string[] = [];
    const totalPages = Math.max(1, activeTiles.length);
    activeTiles.forEach(({ row, col }, tileIdx) => {
        const ox = col * stepW, oy = row * stepH;
        const pageNum = tileIdx + 1;
        const ops: string[] = [];
        const tx = (x: number) => (MARGIN + (x - ox) * CM).toFixed(2);
        const ty = (y: number) => (PAGE_H - MARGIN - (y - oy) * CM).toFixed(2);

        if (darkBg) ops.push(`0.04 0.04 0.06 rg 0 0 ${PAGE_W.toFixed(2)} ${PAGE_H.toFixed(2)} re f`);

        ops.push('/OC /OC4 BDC q');
        if (isBeamer) {
          ops.push(`${gridStroke} 0.7 w`);
          for (let gx = 0; gx <= pageWcm; gx += 10) ops.push(`${(gx * CM).toFixed(2)} 0 m ${(gx * CM).toFixed(2)} ${PAGE_H.toFixed(2)} l S`);
          for (let gy = 0; gy <= pageHcm; gy += 10) ops.push(`0 ${(gy * CM).toFixed(2)} m ${PAGE_W.toFixed(2)} ${(gy * CM).toFixed(2)} l S`);
        } else {
          ops.push(`${gridStroke} 0.5 w [3 3] 0 d`);
          ops.push(`${MARGIN.toFixed(2)} ${MARGIN.toFixed(2)} ${(tileW * CM).toFixed(2)} ${(tileH * CM).toFixed(2)} re S`);
          ops.push('[] 0 d 0.35 0.35 0.35 RG 0.6 w');
          for (const [cx, cy] of [[MARGIN, MARGIN], [PAGE_W - MARGIN, MARGIN], [MARGIN, PAGE_H - MARGIN], [PAGE_W - MARGIN, PAGE_H - MARGIN]]) {
            ops.push(`${(cx - 6).toFixed(2)} ${cy.toFixed(2)} m ${(cx + 6).toFixed(2)} ${cy.toFixed(2)} l S`);
            ops.push(`${cx.toFixed(2)} ${(cy - 6).toFixed(2)} m ${cx.toFixed(2)} ${(cy + 6).toFixed(2)} l S`);
          }
          const hdr = `${state.brand.name || 'Pattern Studio Pro'} | ${mode.toUpperCase()} | ${garmentUpper} | Page ${pageNum}/${totalPages} [R${row + 1}-C${col + 1}]`;
          ops.push(`BT /F1 ${isA0 ? 11 : 8.5} Tf ${subFill} ${(MARGIN + 4).toFixed(2)} ${(PAGE_H - MARGIN + 8).toFixed(2)} Td (${pdfEscape(hdr)}) Tj ET`);
        }
        ops.push('Q EMC');

        ops.push('q');
        ops.push(`${MARGIN.toFixed(2)} ${MARGIN.toFixed(2)} ${(tileW * CM).toFixed(2)} ${(tileH * CM).toFixed(2)} re W n`);

        ops.push('/OC /OC4 BDC');
        const calX = 3, calY = 2;
        ops.push(`${sewStroke} ${isBeamer ? 2.0 : 0.9} w`);
        ops.push(`${tx(calX)} ${ty(calY + 10)} ${(10 * CM).toFixed(2)} ${(10 * CM).toFixed(2)} re S`);
        ops.push(`BT /F1 ${isBeamer || isA0 ? 14 : 10} Tf ${textFill} ${tx(calX + 0.8)} ${ty(calY + 5)} Td (10 x 10 cm) Tj ET`);
        const sizeLbl = isMulti ? multi.map((x) => x.size).join(',') : state.activeSize;
        ops.push(`BT /F1 ${isBeamer || isA0 ? 18 : 12} Tf ${textFill} ${tx(calX + 12)} ${ty(calY + 3.5)} Td (${pdfEscape(`${garmentUpper} | Sizes: ${sizeLbl}${brandTxt}`)}) Tj ET`);
        ops.push(`BT /F1 ${isBeamer || isA0 ? 12 : 9} Tf ${subFill} ${tx(calX + 12)} ${ty(calY + 6.0)} Td (${pdfEscape(`Seam: ${state.seamAllowance.toFixed(1)} cm | Hem: ${state.hemAllowance.toFixed(1)} cm | 100% Scale | ${state.brand.tag || 'Layered PDF'}`)}) Tj ET`);
        ops.push('EMC');

        if (isMulti) {
          multi.forEach((ml, si) => {
            const rgb = hexToPdfRgb(ml.style.color);
            ops.push(`/OC /SZ${si} BDC ${rgb} RG`);
            for (const p of ml.pieces) {
              if (!isBeamer && (p.x + p.w < ox - 2 || p.x > ox + tileW + 2 || p.y + p.h < oy - 2 || p.y > oy + tileH + 2)) continue;
              if ((state.seamAllowance > 0 || state.hemAllowance > 0) && p.cutPts.length > 2) {
                ops.push(`${cutW} w [5 3] 0 d`);
                p.cutPts.forEach((pt: [number, number], idx: number) => ops.push(`${tx(p.x + pt[0])} ${ty(p.y + pt[1])} ${idx === 0 ? 'm' : 'l'}`));
                ops.push('h S [] 0 d');
              }
              if (p.sewPts.length > 2) {
                ops.push(`${lineW} w`);
                p.sewPts.forEach((pt: [number, number], idx: number) => ops.push(`${tx(p.x + pt[0])} ${ty(p.y + pt[1])} ${idx === 0 ? 'm' : 'l'}`));
                ops.push('h S');
              }
            }
            ops.push('EMC');
          });
          ops.push('/OC /OC3 BDC');
          for (const p of layout.pieces) {
            if (!isBeamer && (p.x + p.w < ox - 2 || p.x > ox + tileW + 2 || p.y + p.h < oy - 2 || p.y > oy + tileH + 2)) continue;
            if (p.grainline) {
              const [g1, g2] = p.grainline;
              ops.push(`${markStroke} ${isBeamer ? 1.4 : 0.7} w ${tx(p.x + g1[0])} ${ty(p.y + g1[1])} m ${tx(p.x + g2[0])} ${ty(p.y + g2[1])} l S`);
            }
            pushCenteredPieceLabels(ops, p, tx, ty);
          }
          ops.push('EMC');
        } else {
          for (const p of layout.pieces) {
            if (!isBeamer && (p.x + p.w < ox - 2 || p.x > ox + tileW + 2 || p.y + p.h < oy - 2 || p.y > oy + tileH + 2)) continue;
            if ((state.seamAllowance > 0 || state.hemAllowance > 0) && p.cutPts.length > 2) {
              ops.push(`/OC /OC2 BDC ${cutStroke} ${cutW} w [6 3] 0 d`);
              p.cutPts.forEach((pt: [number, number], idx: number) => ops.push(`${tx(p.x + pt[0])} ${ty(p.y + pt[1])} ${idx === 0 ? 'm' : 'l'}`));
              ops.push('h S [] 0 d EMC');
            }
            if (p.sewPts.length > 2) {
              ops.push(`/OC /OC1 BDC ${sewStroke} ${lineW} w`);
              p.sewPts.forEach((pt: [number, number], idx: number) => ops.push(`${tx(p.x + pt[0])} ${ty(p.y + pt[1])} ${idx === 0 ? 'm' : 'l'}`));
              ops.push('h S EMC');
            }
            ops.push('/OC /OC3 BDC');
            for (const d of p.darts) {
              ops.push(`${markStroke} ${isBeamer ? 1.5 : 0.75} w [3 2] 0 d`);
              d.forEach((pt: [number, number], idx: number) => ops.push(`${tx(p.x + pt[0])} ${ty(p.y + pt[1])} ${idx === 0 ? 'm' : 'l'}`));
              ops.push('S [] 0 d');
            }
            if (p.grainline) {
              const [g1, g2] = p.grainline;
              ops.push(`${markStroke} ${isBeamer ? 1.4 : 0.7} w ${tx(p.x + g1[0])} ${ty(p.y + g1[1])} m ${tx(p.x + g2[0])} ${ty(p.y + g2[1])} l S`);
            }
            for (const n of p.notches) {
              ops.push(`${sewStroke} ${isBeamer ? 1.8 : 0.9} w ${tx(p.x + n.p[0])} ${ty(p.y + n.p[1])} m ${tx(p.x + n.p[0] + n.dir[0] * 1.1)} ${ty(p.y + n.p[1] + n.dir[1] * 1.1)} l S`);
            }
            for (const b of (p.buttons || [])) {
              const ang = typeof b.angle === 'number' ? b.angle : 0;
              const ux = Math.cos(ang), uy = Math.sin(ang), px = -uy, py = ux;
              const x1 = p.x + b.p[0] - ux * 0.8, y1 = p.y + b.p[1] - uy * 0.8;
              const x2 = p.x + b.p[0] + ux * 0.8, y2 = p.y + b.p[1] + uy * 0.8;
              ops.push(`${sewStroke} ${isBeamer ? 1.5 : 0.8} w ${tx(x1)} ${ty(y1)} m ${tx(x2)} ${ty(y2)} l S`);
              ops.push(`${tx(x1 - px * 0.28)} ${ty(y1 - py * 0.28)} m ${tx(x1 + px * 0.28)} ${ty(y1 + py * 0.28)} l S`);
              ops.push(`${tx(x2 - px * 0.28)} ${ty(y2 - py * 0.28)} m ${tx(x2 + px * 0.28)} ${ty(y2 + py * 0.28)} l S`);
            }
            for (const ann of (p.annotations || [])) {
              ops.push(`BT /F1 ${isBeamer ? 13 : 9} Tf ${textFill} ${tx(p.x + ann.p[0])} ${ty(p.y + ann.p[1])} Td (${pdfEscape(ann.text)}) Tj ET`);
            }
            for (const mm of (p.motifMarks || [])) {
              const mx = p.x + (Number(mm.x) || 2), my = p.y + (Number(mm.y) || 2);
              const mw = Math.max(2, Number(mm.w) || 8), mh = Math.max(2, Number(mm.h) || 8);
              ops.push(`q 0.58 0.20 0.92 RG ${isBeamer ? 1.4 : 0.75} w [4 3] 0 d ${tx(mx)} ${ty(my + mh)} ${(mw * CM).toFixed(2)} ${(mh * CM).toFixed(2)} re S Q`);
              ops.push(`BT /F1 ${isBeamer ? 11 : 8} Tf 0.58 0.20 0.92 rg ${tx(mx + 0.4)} ${ty(my + mh * 0.5)} Td (${pdfEscape('MOTIF: ' + (mm.label || ''))}) Tj ET`);
            }
            pushCenteredPieceLabels(ops, p, tx, ty);
            ops.push('EMC');
          }
        }

        ops.push('Q');
        pageStreams.push(ops.join('\n'));
    });

    const objects: string[] = [];
    const addObj = (body: string) => { objects.push(body); return objects.length; };
    const catalogId = addObj('');
    const pagesId = addObj('');
    const fontId = addObj('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');

    const ocgEntries: number[] = [];
    const propParts: string[] = [];
    if (isMulti) {
      multi.forEach((ml, si) => {
        const id = addObj(`<< /Type /OCG /Name (Size ${pdfEscape(ml.size)}) >>`);
        ocgEntries.push(id);
        propParts.push(`/SZ${si} ${id} 0 R`);
      });
    } else {
      const ocg1 = addObj('<< /Type /OCG /Name (1. Sew Line / Nahtlinie) >>');
      const ocg2 = addObj('<< /Type /OCG /Name (2. Cut Line / Nahtzugabe) >>');
      ocgEntries.push(ocg1, ocg2);
      propParts.push(`/OC1 ${ocg1} 0 R`, `/OC2 ${ocg2} 0 R`);
    }
    const ocg3 = addObj('<< /Type /OCG /Name (Grainline & Marks / Zeichen) >>');
    const ocg4 = addObj('<< /Type /OCG /Name (Calibration Grid / Raster) >>');
    ocgEntries.push(ocg3, ocg4);
    propParts.push(`/OC3 ${ocg3} 0 R`, `/OC4 ${ocg4} 0 R`);

    const pageIds: number[] = [];
    for (const stream of pageStreams) {
      const contentId = addObj(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);
      pageIds.push(addObj(
        `<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 ${PAGE_W.toFixed(2)} ${PAGE_H.toFixed(2)}] ` +
        `/Resources << /Font << /F1 ${fontId} 0 R >> /Properties << ${propParts.join(' ')} >> >> ` +
        `/Contents ${contentId} 0 R >>`,
      ));
    }

    const ocgRefs = ocgEntries.map((id) => `${id} 0 R`).join(' ');
    objects[catalogId - 1] = `<< /Type /Catalog /Pages ${pagesId} 0 R /OCProperties << /OCGs [${ocgRefs}] /D << /BaseState /ON /Order [${ocgRefs}] >> >> >>`;
    objects[pagesId - 1] = `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pageIds.length} >>`;

    let pdf = '%PDF-1.5\n';
    const offsets = [0];
    for (let i = 0; i < objects.length; i++) {
      offsets.push(pdf.length);
      pdf += `${i + 1} 0 obj\n${objects[i]}\nendobj\n`;
    }
    const xrefPos = pdf.length;
    pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
    for (let i = 1; i <= objects.length; i++) pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
    pdf += `trailer\n<< /Size ${objects.length + 1} /Root ${catalogId} 0 R >>\nstartxref\n${xrefPos}\n%%EOF`;

    const sizeTag = isMulti ? 'MULTISIZE' : state.activeSize;
    const fname = `pattern_${garmentSlug}_${sizeTag}_${mode.toUpperCase()}_layers.pdf`;
    const metaText = `${mode.toUpperCase()} PDF 1.5 · ${pageIds.length} ${pageIds.length === 1 ? 'page' : 'pages'} (${pageWcm.toFixed(1)}×${pageHcm.toFixed(1)} cm) · ${ocgEntries.length} Layers`;
    deliverExport({
      blob: new Blob([pdf], { type: 'application/pdf' }),
      filename: fname,
      kind: 'pdf',
      mode,
      metaText,
      rawText: pdf,
      previewSvg: buildPdfPreviewSvg(layout, mode, cols, rows, tileW, tileH, darkBg),
      layout,
      darkBg,
      cols,
      rows,
      tileW,
      tileH,
    });
  }

  function exportSVG() {
    const multi = getMultiLayouts();
    const isMulti = state.multiSizeEnabled && multi.length >= 2;
    const rawLayout = isMulti ? multi[multi.length - 1] : getLayout();
    const layout = isMulti ? rawLayout : packLayoutForExport(rawLayout, 82.0, { headerReserveCm: 14.0, gapCm: 2.5, marginXCm: 2.5 });
    const garmentSlug = resolveExportGarmentSlug(state);
    const svgInner = buildSvgContent(state, layout, multi, true);
    const svgStr = `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" width="${(layout.width * 10).toFixed(1)}mm" height="${(layout.height * 10).toFixed(1)}mm" viewBox="0 0 ${layout.width.toFixed(2)} ${layout.height.toFixed(2)}">\n${svgInner}\n</svg>`;
    const previewSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${Math.max(layout.width, 20).toFixed(2)} ${Math.max(layout.height, 20).toFixed(2)}" style="width:100%;height:auto;max-height:330px;display:block;background:#ffffff;border-radius:6px;">${svgInner}</svg>`;
    const fname = `pattern_${garmentSlug}_${isMulti ? 'MULTISIZE' : state.activeSize}_1to1.svg`;
    deliverExport({
      blob: new Blob([svgStr], { type: 'image/svg+xml;charset=utf-8' }),
      filename: fname,
      kind: 'svg',
      metaText: `SVG 1:1 · ${(layout.width * 10).toFixed(0)}×${(layout.height * 10).toFixed(0)} mm · ${layout.pieces.length} pieces`,
      rawText: svgStr,
      previewSvg,
      layout,
    });
  }

  function exportDXF() {
    const layout = packLayoutForExport(getLayout(), 82.0, { headerReserveCm: 14.0, gapCm: 2.5, marginXCm: 2.5 });
    const garmentSlug = resolveExportGarmentSlug(state);
    const H = layout.height * 10;
    const mmX = (cm: number) => (cm * 10).toFixed(3);
    const mmY = (cm: number) => (H - cm * 10).toFixed(3);

    const dxf: string[] = [
      '0', 'SECTION', '2', 'HEADER', '9', '$ACADVER', '1', 'AC1009', '9', '$INSUNITS', '70', '4', '0', 'ENDSEC',
      '0', 'SECTION', '2', 'TABLES', '0', 'TABLE', '2', 'LAYER', '70', '6',
      '0', 'LAYER', '2', 'SEAM', '70', '0', '62', '7', '6', 'CONTINUOUS',
      '0', 'LAYER', '2', 'CUT', '70', '0', '62', '5', '6', 'CONTINUOUS',
      '0', 'LAYER', '2', 'GRAIN', '70', '0', '62', '3', '6', 'CONTINUOUS',
      '0', 'LAYER', '2', 'NOTCH', '70', '0', '62', '1', '6', 'CONTINUOUS',
      '0', 'LAYER', '2', 'DART', '70', '0', '62', '2', '6', 'CONTINUOUS',
      '0', 'LAYER', '2', 'TEXT', '70', '0', '62', '7', '6', 'CONTINUOUS',
      '0', 'ENDTAB', '0', 'ENDSEC', '0', 'SECTION', '2', 'ENTITIES',
    ];

    const addPoly = (layer: string, pts: [number, number][], ox: number, oy: number, closed = true) => {
      if (pts.length < 2) return;
      dxf.push('0', 'POLYLINE', '8', layer, '66', '1', '70', closed ? '1' : '0');
      for (const pt of pts) dxf.push('0', 'VERTEX', '8', layer, '10', mmX(ox + pt[0]), '20', mmY(oy + pt[1]), '30', '0.0');
      dxf.push('0', 'SEQEND', '8', layer);
    };
    const addLine = (layer: string, a: [number, number], b: [number, number], ox: number, oy: number) => {
      dxf.push('0', 'LINE', '8', layer, '10', mmX(ox + a[0]), '20', mmY(oy + a[1]), '30', '0.0', '11', mmX(ox + b[0]), '21', mmY(oy + b[1]), '31', '0.0');
    };
    const addText = (layer: string, x: number, y: number, text: string, hMm = 14) => {
      dxf.push('0', 'TEXT', '8', layer, '10', mmX(x), '20', mmY(y), '30', '0.0', '40', String(hMm), '1', pdfEscape(text));
    };

    addPoly('SEAM', [[0, 0], [10, 0], [10, 10], [0, 10]], 3, 2, true);
    addText('TEXT', 4, 7, '100x100mm', 12);

    for (const p of layout.pieces) {
      addPoly('SEAM', p.sewPts, p.x, p.y, true);
      if (state.seamAllowance > 0 || state.hemAllowance > 0) addPoly('CUT', p.cutPts, p.x, p.y, true);
      if (p.grainline) addLine('GRAIN', p.grainline[0], p.grainline[1], p.x, p.y);
      for (const d of p.darts) addPoly('DART', d, p.x, p.y, false);
      for (const n of p.notches) addLine('NOTCH', n.p, [n.p[0] + n.dir[0], n.p[1] + n.dir[1]], p.x, p.y);
      for (const b of (p.buttons || [])) {
        const ang = typeof b.angle === 'number' ? b.angle : 0;
        const ux = Math.cos(ang), uy = Math.sin(ang), px = -uy, py = ux;
        const a: [number, number] = [b.p[0] - ux * 0.8, b.p[1] - uy * 0.8];
        const c: [number, number] = [b.p[0] + ux * 0.8, b.p[1] + uy * 0.8];
        addLine('NOTCH', a, c, p.x, p.y);
        addLine('NOTCH', [a[0] - px * 0.28, a[1] - py * 0.28], [a[0] + px * 0.28, a[1] + py * 0.28], p.x, p.y);
        addLine('NOTCH', [c[0] - px * 0.28, c[1] - py * 0.28], [c[0] + px * 0.28, c[1] + py * 0.28], p.x, p.y);
      }
      for (const ann of (p.annotations || [])) addText('TEXT', p.x + ann.p[0], p.y + ann.p[1], ann.text, 10);
      const lbl = formatPieceCenterLabels(p, state.activeSize || 'M', state.lang === 'de' ? 'de' : 'ar');
      const pw = Math.max(4, Number(p.w) || 10);
      const ph = Math.max(4, Number(p.h) || 10);
      const fitScale = Math.max(0.6, Math.min(1.0, Math.min(pw / 16, ph / 12)));
      const cx = p.x + pw * 0.5;
      const cy = p.y + ph * 0.5;
      const stepCm = Math.max(1.5, 2.5 * fitScale);
      addText('TEXT', cx, cy - stepCm, lbl.pdfName, Math.round(18 * fitScale));
      addText('TEXT', cx, cy, lbl.pdfSize, Math.round(14 * fitScale));
      addText('TEXT', cx, cy + stepCm, lbl.pdfCut, Math.round(13 * fitScale));
    }

    dxf.push('0', 'ENDSEC', '0', 'EOF', '');
    const dxfText = dxf.join('\r\n');
    const fname = `pattern_${garmentSlug}_${state.activeSize}_CAD.dxf`;
    const previewSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${Math.max(layout.width, 20).toFixed(2)} ${Math.max(layout.height, 20).toFixed(2)}" style="width:100%;height:auto;max-height:280px;display:block;background:#ffffff;border-radius:6px;">${buildSvgContent(state, layout, getMultiLayouts(), true)}</svg>`;
    deliverExport({
      blob: new Blob([dxfText], { type: 'application/dxf' }),
      filename: fname,
      kind: 'dxf',
      metaText: `AutoCAD R12 DXF (mm) · 6 CAD Layers · ${layout.pieces.length} pieces`,
      rawText: dxfText,
      previewSvg,
      layout: null,
    });
  }

  function exportAamaDXF() {
    const garmentSlug = resolveExportGarmentSlug(state);
    const multiLayouts = getMultiLayouts();
    const isMulti = state.multiSizeEnabled && multiLayouts.length > 0;
    const layout = isMulti ? getLayout() : packLayoutForExport(getLayout(), 82.0, { headerReserveCm: 14.0, gapCm: 2.5, marginXCm: 2.5 });
    const allLayouts = isMulti ? multiLayouts : [{ size: state.activeSize, layout }];
    const dxf: string[] = [];
    const w = (c: number, v: string | number) => { dxf.push(String(c)); dxf.push(String(v)); };
    w(0, 'SECTION'); w(2, 'HEADER');
    w(9, '$ACADVER'); w(1, 'AC1015');
    w(9, '$INSUNITS'); w(70, 4);
    w(0, 'ENDSEC');
    w(0, 'SECTION'); w(2, 'ENTITIES');

    const mmX = (x: number) => (x * 10).toFixed(3);
    const mmY = (y: number, h: number) => ((h - y) * 10).toFixed(3);
    const addPoly = (pts: Pt[], ox: number, oy: number, sheetH: number, layer: string, closed = true) => {
      if (!pts || pts.length < 2) return;
      w(0, 'POLYLINE'); w(8, layer); w(66, 1); w(70, closed ? 1 : 0);
      for (const pt of pts) {
        w(0, 'VERTEX'); w(8, layer); w(10, mmX(ox + pt[0])); w(20, mmY(oy + pt[1], sheetH)); w(30, '0.0');
      }
      w(0, 'SEQEND');
    };
    const addLine = (x1: number, y1: number, x2: number, y2: number, sheetH: number, layer: string) => {
      w(0, 'LINE'); w(8, layer);
      w(10, mmX(x1)); w(20, mmY(y1, sheetH)); w(30, '0.0');
      w(11, mmX(x2)); w(21, mmY(y2, sheetH)); w(31, '0.0');
    };
    const addText = (x: number, y: number, sheetH: number, text: string, layer: string, heightMm = 8) => {
      w(0, 'TEXT'); w(8, layer);
      w(10, mmX(x)); w(20, mmY(y, sheetH)); w(30, '0.0');
      w(40, heightMm); w(1, text.replace(/[\r\n]+/g, ' '));
    };

    let totalPieces = 0;
    for (const entry of allLayouts) {
      const L = entry.layout || layout;
      const sh = L.height || layout.height;
      for (const p of (L.pieces || [])) {
        totalPieces++;
        // AAMA Layer 1: Boundary / Cut line
        addPoly(p.cutPts && p.cutPts.length >= 3 ? p.cutPts : p.sewPts, p.x, p.y, sh, '1', true);
        // AAMA Layer 14: Sew line
        addPoly(p.sewPts, p.x, p.y, sh, '14', true);
        // AAMA Layer 4: Notches
        for (const n of (p.notches || [])) {
          addLine(p.x + n.p[0], p.y + n.p[1], p.x + n.p[0] + n.dir[0] * 1.0, p.y + n.p[1] + n.dir[1] * 1.0, sh, '4');
        }
        // AAMA Layer 7: Grainline
        if (p.grainline && p.grainline.length === 2) {
          addLine(p.x + p.grainline[0][0], p.y + p.grainline[0][1], p.x + p.grainline[1][0], p.y + p.grainline[1][1], sh, '7');
        }
        // AAMA Layer 8: Internal lines (Darts, Fold & Motif Placement Guides)
        for (const d of (p.darts || [])) addPoly(d, p.x, p.y, sh, '8', false);
        if (p.foldEdge && p.foldEdge.length === 2) {
          addLine(p.x + p.foldEdge[0][0], p.y + p.foldEdge[0][1], p.x + p.foldEdge[1][0], p.y + p.foldEdge[1][1], sh, '8');
        }
        for (const mm of (p.motifMarks || [])) {
          const mx = Number(mm.x) || 2, my = Number(mm.y) || 2, mw = Math.max(2, Number(mm.w) || 8), mh = Math.max(2, Number(mm.h) || 8);
          addPoly([[mx, my], [mx + mw, my], [mx + mw, my + mh], [mx, my + mh]], p.x, p.y, sh, '8', true);
          addText(p.x + mx + mw * 0.5, p.y + my + mh * 0.5, sh, `MOTIF: ${mm.label || ''}`, '15', 5);
        }
        // AAMA Layer 15: Piece Name, Size & Cut Quantity (centered, enlarged)
        const lbl = formatPieceCenterLabels(p, entry.size || state.activeSize || 'M', state.lang === 'de' ? 'de' : 'ar');
        const pw = Math.max(4, Number(p.w) || 10);
        const ph = Math.max(4, Number(p.h) || 10);
        const fitScale = Math.max(0.6, Math.min(1.0, Math.min(pw / 16, ph / 12)));
        const cx = p.x + pw * 0.5;
        const cy = p.y + ph * 0.5;
        const stepCm = Math.max(1.4, 2.3 * fitScale);
        addText(cx, cy - stepCm, sh, lbl.pdfName, '15', Math.round(16 * fitScale));
        addText(cx, cy, sh, lbl.pdfSize, '15', Math.round(13 * fitScale));
        addText(cx, cy + stepCm, sh, lbl.pdfCut, '15', Math.round(12 * fitScale));
      }
    }
    w(0, 'ENDSEC'); w(0, 'EOF');
    const dxfText = dxf.join('\r\n') + '\r\n';
    const fname = `pattern_${garmentSlug}_${state.activeSize}_AAMA_ASTM.dxf`;
    const previewSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${Math.max(layout.width, 20).toFixed(2)} ${Math.max(layout.height, 20).toFixed(2)}" style="width:100%;height:auto;max-height:280px;display:block;background:#ffffff;border-radius:6px;">${buildSvgContent(state, layout, getMultiLayouts(), true)}</svg>`;
    deliverExport({
      blob: new Blob([dxfText], { type: 'application/dxf' }),
      filename: fname,
      kind: 'dxf',
      metaText: `AAMA / ASTM DXF (mm · Layers 1/4/7/8/14/15) · ${totalPieces} pieces · CLO3D / Optitex / Gerber`,
      rawText: dxfText,
      previewSvg,
      layout: null,
    });
  }

  function revealAndCopyExportCode() {
    if (!activeExport || activeExport.rawText === null) return false;
    const text = activeExport.rawText;
    const wrap = document.getElementById('exportCodeWrap');
    const area = document.getElementById('exportCodeArea') as HTMLTextAreaElement | null;
    if (!wrap || !area) return false;
    area.value = text;
    wrap.classList.remove('hidden');
    area.focus();
    area.select();
    let copied = false;
    try { copied = document.execCommand('copy'); } catch {}
    if (!copied && navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(() => showToast(T().expCopied)).catch(() => showToast(T().expManualCopyToast));
      return true;
    }
    showToast(copied ? T().expCopied : T().expManualCopyToast);
    return copied;
  }

  return {
    getActiveExport: () => activeExport,
    deliverExport,
    exportLayeredPDF,
    exportSVG,
    exportDXF,
    exportAamaDXF,
    switchExportPdfTab,
    openExportFullscreen,
    revealAndCopyExportCode,
    cleanup: () => {
      if (activeExport?.blobUrl) {
        try { URL.revokeObjectURL(activeExport.blobUrl); } catch {}
      }
    },
  };
}
