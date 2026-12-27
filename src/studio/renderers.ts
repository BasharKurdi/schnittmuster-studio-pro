import { I18N } from './i18n';
import { escHtml, Pt } from './geometry';
import { formatPieceCenterLabels } from './patternValidation';

export function ptsToSvgPath(pts: Pt[]): string {
  if (!pts || !pts.length) return '';
  return pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${p[0].toFixed(2)},${p[1].toFixed(2)}`).join(' ') + ' Z';
}

export function getThemeColors() {
  const cs = getComputedStyle(document.documentElement);
  const get = (v: string, fb: string) => (cs.getPropertyValue(v) || '').trim() || fb;
  return {
    fg: get('--foreground', '#18181b'),
    muted: get('--muted-foreground', '#71717a'),
    primary: get('--primary', '#2563eb'),
    border: get('--border', '#d4d4d8'),
    card: get('--card', '#ffffff'),
    accent: get('--chart-2', '#0d9488'),
  };
}

export function hexToRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.replace('#', ''), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function buildSvgContent(
  state: any,
  layout: any,
  currentMultiLayouts: any[],
  forExport = false,
  idPrefix = '',
): string {
  const t = I18N[state.lang];
  const c = forExport
    ? { fg: '#111827', muted: '#4b5563', primary: '#1d4ed8', border: '#9ca3af', card: '#ffffff', accent: '#0f766e' }
    : getThemeColors();
  const isMulti = state.multiSizeEnabled && currentMultiLayouts.length >= 2;
  const sheetW = isMulti ? currentMultiLayouts[currentMultiLayouts.length - 1].width : layout.width;
  const sheetH = isMulti ? currentMultiLayouts[currentMultiLayouts.length - 1].height : layout.height;
  const arrowId = `${idPrefix}arrowEnd`;
  const g1Id = `${idPrefix}draftGrid1`;
  const g5Id = `${idPrefix}draftGrid5`;
  const parts: string[] = [];

  parts.push(`<defs>
    <marker id="${arrowId}" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M 0 1.5 L 9 5 L 0 8.5 z" fill="${c.muted}"/></marker>
    <pattern id="${g1Id}" width="1" height="1" patternUnits="userSpaceOnUse"><path d="M 1 0 L 0 0 0 1" fill="none" stroke="${c.border}" stroke-width="0.06" opacity="0.55"/></pattern>
    <pattern id="${g5Id}" width="5" height="5" patternUnits="userSpaceOnUse"><rect width="5" height="5" fill="url(#${g1Id})"/><path d="M 5 0 L 0 0 0 5" fill="none" stroke="${c.muted}" stroke-width="0.11" opacity="0.38"/></pattern>
  </defs>`);
  parts.push(`<rect x="0" y="0" width="${sheetW.toFixed(2)}" height="${sheetH.toFixed(2)}" fill="${forExport ? '#ffffff' : c.card}" stroke="${c.border}" stroke-width="0.2" rx="${forExport ? 0 : 1}"/>`);
  if (!forExport && state.cad.showGrid) {
    parts.push(`<rect x="0" y="0" width="${sheetW.toFixed(2)}" height="${sheetH.toFixed(2)}" fill="url(#${g5Id})" pointer-events="none"/>`);
  }

  if (state.showA4 && !forExport) {
    const cols = Math.max(1, Math.ceil(sheetW / 19.0));
    const rows = Math.max(1, Math.ceil(sheetH / 27.7));
    parts.push('<g class="layer-a4-grid" pointer-events="none">');
    for (let r = 0; r < rows; r++) {
      for (let col = 0; col < cols; col++) {
        const x = col * 19.0, y = r * 27.7;
        const w = Math.min(19.0, sheetW - x), h = Math.min(27.7, sheetH - y);
        parts.push(`<rect x="${x.toFixed(2)}" y="${y.toFixed(2)}" width="${w.toFixed(2)}" height="${h.toFixed(2)}" fill="none" stroke="${c.muted}" stroke-width="0.11" stroke-dasharray="0.9 0.8" opacity="0.28"/>`);
        parts.push(`<text x="${(x + 0.6).toFixed(2)}" y="${(y + 1.4).toFixed(2)}" fill="${c.muted}" font-size="0.95" font-family="monospace" opacity="0.42">A4 R${r + 1}-C${col + 1}</text>`);
      }
    }
    parts.push('</g>');
  }

  const calX = 2.0, calY = 1.2;
  const sizeText = isMulti
    ? currentMultiLayouts.map((ml) => ml.size).join(', ')
    : (state.activeSize === 'custom' ? t.customSize : state.activeSize);
  parts.push('<g class="layer-calibration">');
  parts.push(`<rect x="${calX}" y="${calY}" width="10" height="10" fill="none" stroke="${c.fg}" stroke-width="0.22"/>`);
  parts.push(`<line x1="${calX}" y1="${calY + 5}" x2="${calX + 10}" y2="${calY + 5}" stroke="${c.muted}" stroke-width="0.1" stroke-dasharray="0.5 0.5"/>`);
  parts.push(`<line x1="${calX + 5}" y1="${calY}" x2="${calX + 5}" y2="${calY + 10}" stroke="${c.muted}" stroke-width="0.1" stroke-dasharray="0.5 0.5"/>`);
  parts.push(`<text x="${calX + 5}" y="${calY + 4.3}" text-anchor="middle" fill="${c.fg}" font-size="1.25" font-weight="600">${escHtml(t.calSquare)}</text>`);
  parts.push(`<text x="${calX + 5}" y="${calY + 6.4}" text-anchor="middle" fill="${c.fg}" font-size="1.35" font-family="monospace">10 × 10 cm</text>`);
  parts.push(`<text x="${calX + 12.5}" y="${calY + 3.0}" fill="${c.fg}" font-size="2.0" font-weight="700">${escHtml(t.garments[state.garment])} — ${escHtml(t.fabrics[state.fabric].name)}</text>`);
  parts.push(`<text x="${calX + 12.5}" y="${calY + 5.5}" fill="${c.muted}" font-size="1.25">${escHtml(t.sizePrefix)}: ${escHtml(sizeText)}  ·  ${escHtml(t.seamAllow)}: ${state.seamAllowance.toFixed(1)} cm  ·  ${escHtml(t.hemAllow)}: ${state.hemAllowance.toFixed(1)} cm</text>`);
  const brandLine = state.brand.name ? `${state.brand.name}${state.brand.tag ? ' · ' + state.brand.tag : ''}` : t.calNote;
  parts.push(`<text x="${calX + 12}" y="${calY + 7.9}" fill="${state.brand.name ? c.primary : c.muted}" font-size="1.25" font-weight="${state.brand.name ? '600' : '400'}">${escHtml(brandLine)}</text>`);

  if (isMulti) {
    let lx = calX + 12;
    for (const ml of currentMultiLayouts) {
      parts.push(`<line x1="${lx}" y1="${calY + 10.2}" x2="${lx + 3.5}" y2="${calY + 10.2}" stroke="${ml.style.color}" stroke-width="0.45" ${ml.style.dash !== 'none' ? `stroke-dasharray="${ml.style.dash}"` : ''}/>`);
      parts.push(`<text x="${lx + 4.1}" y="${calY + 10.7}" fill="${ml.style.color}" font-size="1.25" font-weight="700" font-family="monospace">${ml.size}</text>`);
      lx += 8.8;
    }
  }

  if (state.brand.logoDataUrl) {
    parts.push(`<image href="${state.brand.logoDataUrl}" x="${(sheetW - 16).toFixed(2)}" y="${calY}" width="13" height="10" preserveAspectRatio="xMaxYMid meet"/>`);
  }
  parts.push('</g>');

  if (isMulti) {
    const master = currentMultiLayouts[currentMultiLayouts.length - 1];
    for (let si = currentMultiLayouts.length - 1; si >= 0; si--) {
      const ml = currentMultiLayouts[si];
      const dashAttr = ml.style.dash !== 'none' ? `stroke-dasharray="${ml.style.dash}"` : '';
      parts.push(`<g class="layer-size-${escHtml(ml.size)}">`);
      for (const p of ml.pieces) {
        parts.push(`<g transform="translate(${p.x.toFixed(2)},${p.y.toFixed(2)})">`);
        if (state.showSeam && (state.seamAllowance > 0 || state.hemAllowance > 0)) {
          parts.push(`<path d="${ptsToSvgPath(p.cutPts)}" fill="none" stroke="${ml.style.color}" stroke-width="0.22" stroke-dasharray="1.1 0.7" opacity="0.6"/>`);
        }
        parts.push(`<path d="${ptsToSvgPath(p.sewPts)}" fill="${ml.style.color}" fill-opacity="0.03" stroke="${ml.style.color}" stroke-width="0.34" ${dashAttr}/>`);
        parts.push('</g>');
      }
      parts.push('</g>');
    }
    for (const p of master.pieces) {
      parts.push(`<g class="pattern-piece" data-piece-id="${escHtml(p.id)}" transform="translate(${p.x.toFixed(2)},${p.y.toFixed(2)})">`);
      if (state.showMarks && p.grainline) {
        const [g1, g2] = p.grainline;
        parts.push(`<line x1="${g1[0].toFixed(2)}" y1="${g1[1].toFixed(2)}" x2="${g2[0].toFixed(2)}" y2="${g2[1].toFixed(2)}" stroke="${c.muted}" stroke-width="0.18" marker-start="url(#${arrowId})" marker-end="url(#${arrowId})"/>`);
      }
      const lx = p.w * 0.5, cy = p.h * 0.5;
      const lbl = formatPieceCenterLabels(p, state.activeSize || 'M', state.lang === 'de' ? 'de' : 'ar');
      const fitScale = Math.max(0.55, Math.min(1.0, Math.min((p.w || 10) / 16, (p.h || 10) / 12)));
      const nameFs = (forExport ? 2.5 : 2.1) * fitScale;
      const sizeFs = (forExport ? 1.95 : 1.65) * fitScale;
      const cutFs = (forExport ? 1.7 : 1.45) * fitScale;
      const step = Math.max(1.5, nameFs * 1.15);
      parts.push(`<text x="${lx.toFixed(2)}" y="${(cy - step).toFixed(2)}" text-anchor="middle" fill="${c.fg}" font-size="${nameFs.toFixed(2)}" font-weight="700">${escHtml(lbl.name)}</text>`);
      parts.push(`<text x="${lx.toFixed(2)}" y="${cy.toFixed(2)}" text-anchor="middle" fill="${c.fg}" font-size="${sizeFs.toFixed(2)}" font-weight="600">${escHtml(lbl.size)}</text>`);
      parts.push(`<text x="${lx.toFixed(2)}" y="${(cy + step).toFixed(2)}" text-anchor="middle" fill="${c.muted}" font-size="${cutFs.toFixed(2)}">${escHtml(lbl.cut)}</text>`);
      parts.push('</g>');
    }
  } else {
    for (const p of layout.pieces) {
      const isSel = !forExport && state.selectedPieceId === p.id;
      parts.push(`<g class="pattern-piece ${isSel ? 'selected' : ''}" data-piece-id="${escHtml(p.id)}" transform="translate(${p.x.toFixed(2)},${p.y.toFixed(2)})">`);
      if (state.showSeam && (state.seamAllowance > 0 || state.hemAllowance > 0)) {
        parts.push(`<path class="layer-cut" d="${ptsToSvgPath(p.cutPts)}" fill="${c.primary}" fill-opacity="0.06" stroke="${c.primary}" stroke-width="0.24" stroke-dasharray="1.2 0.7"/>`);
      }
      parts.push(`<path class="piece-fill layer-sew" d="${ptsToSvgPath(p.sewPts)}" fill="${c.primary}" fill-opacity="${isSel ? 0.24 : 0.1}" stroke="${c.fg}" stroke-width="0.3"/>`);
      for (const d of (p.darts || [])) {
        parts.push(`<polyline points="${d.map((pt: Pt) => pt.map((v) => v.toFixed(2)).join(',')).join(' ')}" fill="none" stroke="${c.fg}" stroke-width="0.22" stroke-dasharray="0.8 0.4"/>`);
      }
      if (state.showMarks) {
        if (p.grainline) {
          const [g1, g2] = p.grainline;
          parts.push(`<line x1="${g1[0].toFixed(2)}" y1="${g1[1].toFixed(2)}" x2="${g2[0].toFixed(2)}" y2="${g2[1].toFixed(2)}" stroke="${c.muted}" stroke-width="0.2" marker-start="url(#${arrowId})" marker-end="url(#${arrowId})"/>`);
          const mx = (g1[0] + g2[0]) / 2, my = (g1[1] + g2[1]) / 2;
          const isHoriz = Math.abs(g2[0] - g1[0]) > Math.abs(g2[1] - g1[1]);
          parts.push(`<text x="${(mx + (isHoriz ? 0 : 1.4)).toFixed(2)}" y="${(my + (isHoriz ? -0.9 : 0)).toFixed(2)}" text-anchor="middle" fill="${c.muted}" font-size="1.15" ${isHoriz ? '' : `transform="rotate(-90 ${(mx + 1.4).toFixed(2)} ${my.toFixed(2)})"`}>${escHtml(t.grainline)}</text>`);
        }
        if (p.foldEdge) {
          const [f1, f2] = p.foldEdge;
          const dx = f2[0] - f1[0], dy = f2[1] - f1[1];
          const len = Math.hypot(dx, dy) || 1;
          const mx = (f1[0] + f2[0]) / 2, my = (f1[1] + f2[1]) / 2;
          let nx = -dy / len, ny = dx / len;
          const cx = p.w * 0.5, cy = p.h * 0.5;
          if ((mx + nx - cx) ** 2 + (my + ny - cy) ** 2 < (mx - nx - cx) ** 2 + (my - ny - cy) ** 2) {
            nx = -nx; ny = -ny;
          }
          const off = 1.2;
          const b1x = f1[0] + nx * off, b1y = f1[1] + ny * off;
          const b2x = f2[0] + nx * off, b2y = f2[1] + ny * off;
          parts.push(`<path d="M${f1[0].toFixed(2)},${f1[1].toFixed(2)} L${b1x.toFixed(2)},${b1y.toFixed(2)} L${b2x.toFixed(2)},${b2y.toFixed(2)} L${f2[0].toFixed(2)},${f2[1].toFixed(2)}" fill="none" stroke="${c.accent}" stroke-width="0.24"/>`);
          const tx = mx + nx * (off + 0.8), ty = my + ny * (off + 0.8);
          let deg = (Math.atan2(dy, dx) * 180) / Math.PI;
          if (deg > 90) deg -= 180;
          if (deg < -90) deg += 180;
          parts.push(`<text x="${tx.toFixed(2)}" y="${ty.toFixed(2)}" text-anchor="middle" dominant-baseline="middle" fill="${c.accent}" font-size="1.15" font-weight="600" transform="rotate(${deg.toFixed(1)} ${tx.toFixed(2)} ${ty.toFixed(2)})">${escHtml(t.fold)}</text>`);
        }
        for (const n of (p.notches || [])) {
          const nx = n.p[0], ny = n.p[1], tx = nx + n.dir[0] * 1.1, ty = ny + n.dir[1] * 1.1;
          parts.push(`<line x1="${nx.toFixed(2)}" y1="${ny.toFixed(2)}" x2="${tx.toFixed(2)}" y2="${ty.toFixed(2)}" stroke="${c.fg}" stroke-width="0.26"/>`);
          if (n.label) parts.push(`<text x="${(tx + n.dir[0] * 1.1).toFixed(2)}" y="${(ty + 0.4).toFixed(2)}" text-anchor="middle" fill="${c.muted}" font-size="1.05">${escHtml(n.label)}</text>`);
        }
        for (const b of (p.buttons || [])) {
          const [bx, by] = b.p;
          const ang = typeof b.angle === 'number' ? b.angle : 0;
          const ux = Math.cos(ang), uy = Math.sin(ang);
          const px = -uy, py = ux;
          const half = 0.8, bar = 0.28;
          const x1 = bx - ux * half, y1 = by - uy * half;
          const x2 = bx + ux * half, y2 = by + uy * half;
          parts.push(`<line x1="${x1.toFixed(2)}" y1="${y1.toFixed(2)}" x2="${x2.toFixed(2)}" y2="${y2.toFixed(2)}" stroke="${c.fg}" stroke-width="0.22"/>`);
          parts.push(`<line x1="${(x1 - px * bar).toFixed(2)}" y1="${(y1 - py * bar).toFixed(2)}" x2="${(x1 + px * bar).toFixed(2)}" y2="${(y1 + py * bar).toFixed(2)}" stroke="${c.fg}" stroke-width="0.24"/>`);
          parts.push(`<line x1="${(x2 - px * bar).toFixed(2)}" y1="${(y2 - py * bar).toFixed(2)}" x2="${(x2 + px * bar).toFixed(2)}" y2="${(y2 + py * bar).toFixed(2)}" stroke="${c.fg}" stroke-width="0.24"/>`);
          parts.push(`<circle cx="${bx.toFixed(2)}" cy="${by.toFixed(2)}" r="0.16" fill="${c.fg}"/>`);
        }
        // Pleat marks: dashed fold lines + directional fold arrow (non-cut guide)
        for (const pm of (p.pleatMarks || [])) {
          const [ax, ay] = pm.a;
          const [bx, by] = pm.b;
          parts.push(`<line x1="${ax.toFixed(2)}" y1="${ay.toFixed(2)}" x2="${bx.toFixed(2)}" y2="${by.toFixed(2)}" stroke="#0ea5e9" stroke-width="0.24" stroke-dasharray="1.0 0.5" pointer-events="none"/>`);
          if (pm.target) {
            const [tx, ty] = pm.target;
            const ayMid = ay + Math.min(3.5, Math.abs(by - ay) * 0.25);
            parts.push(`<line x1="${ax.toFixed(2)}" y1="${ayMid.toFixed(2)}" x2="${tx.toFixed(2)}" y2="${ty.toFixed(2)}" stroke="#0ea5e9" stroke-width="0.22" marker-end="url(#${arrowId})" pointer-events="none"/>`);
            parts.push(`<line x1="${tx.toFixed(2)}" y1="${ay.toFixed(2)}" x2="${tx.toFixed(2)}" y2="${by.toFixed(2)}" stroke="#0ea5e9" stroke-width="0.18" stroke-dasharray="0.5 0.5" opacity="0.7" pointer-events="none"/>`);
          }
        }
        // Gather marks: wavy dashed gather line + label (non-cut guide)
        for (const gm of (p.gatherMarks || [])) {
          const [x1, y1] = gm.a;
          const [x2, y2] = gm.b;
          const dx = x2 - x1;
          const dy = y2 - y1;
          const len = Math.hypot(dx, dy) || 1;
          const steps = Math.max(4, Math.min(28, Math.round(len / 1.4)));
          const nx = -dy / len;
          const ny = dx / len;
          const amp = 0.45;
          let dPath = `M${x1.toFixed(2)},${y1.toFixed(2)}`;
          for (let i = 0; i < steps; i++) {
            const uMid = (i + 0.5) / steps;
            const uEnd = (i + 1) / steps;
            const sign = i % 2 === 0 ? 1 : -1;
            const cxW = x1 + dx * uMid + nx * amp * sign;
            const cyW = y1 + dy * uMid + ny * amp * sign;
            const exW = x1 + dx * uEnd;
            const eyW = y1 + dy * uEnd;
            dPath += ` Q${cxW.toFixed(2)},${cyW.toFixed(2)} ${exW.toFixed(2)},${eyW.toFixed(2)}`;
          }
          parts.push(`<path d="${dPath}" fill="none" stroke="#a855f7" stroke-width="0.24" stroke-dasharray="0.9 0.4" pointer-events="none"/>`);
          const gLabel = gm.label || (state.lang === 'ar' ? 'زم / كشكش' : 'Einkräuseln');
          const mx = (x1 + x2) * 0.5;
          const my = (y1 + y2) * 0.5 - 0.9;
          parts.push(`<text x="${mx.toFixed(2)}" y="${my.toFixed(2)}" text-anchor="middle" fill="#a855f7" font-size="1.05" font-weight="600" pointer-events="none">${escHtml(gLabel)}</text>`);
        }
        // Interfacing indicator: subtle diagonal hatching badge inside the piece (non-cut guide)
        if (p.needsInterfacing) {
          const bw = Math.min(Math.max(6.5, p.w * 0.45), 11.5);
          const bh = 2.4;
          const bx = Math.max(0.8, (p.w - bw) * 0.5);
          const by = Math.max(0.8, Math.min(p.h - bh - 0.8, p.h * 0.68));
          const hatchLines: string[] = [];
          for (let hx = bx + 0.8; hx < bx + bw; hx += 1.2) {
            const xEnd = Math.min(bx + bw, hx + bh * 0.7);
            hatchLines.push(`<line x1="${hx.toFixed(2)}" y1="${(by + bh).toFixed(2)}" x2="${xEnd.toFixed(2)}" y2="${by.toFixed(2)}" stroke="#d97706" stroke-width="0.14" opacity="0.45"/>`);
          }
          const badgeTxt = state.lang === 'ar' ? 'فازلين / حشوة' : 'Vlieseline / Einlage';
          parts.push(`<g class="layer-interfacing" pointer-events="none">`);
          parts.push(`<rect x="${bx.toFixed(2)}" y="${by.toFixed(2)}" width="${bw.toFixed(2)}" height="${bh.toFixed(2)}" rx="0.5" fill="#fef3c7" fill-opacity="0.55" stroke="#d97706" stroke-width="0.18" stroke-dasharray="0.6 0.4"/>`);
          parts.push(hatchLines.join(''));
          parts.push(`<text x="${(bx + bw * 0.5).toFixed(2)}" y="${(by + bh * 0.68).toFixed(2)}" text-anchor="middle" fill="#92400e" font-size="0.95" font-weight="700">${escHtml(badgeTxt)}</text>`);
          parts.push('</g>');
        }
      }
      for (const ann of (p.annotations || [])) {
        const [ax, ay] = ann.p;
        parts.push(`<circle cx="${ax.toFixed(2)}" cy="${ay.toFixed(2)}" r="0.25" fill="${c.accent}"/>`);
        parts.push(`<text x="${(ax + 0.6).toFixed(2)}" y="${(ay + 0.4).toFixed(2)}" fill="${forExport ? c.fg : c.accent}" font-size="1.25" font-weight="600">${escHtml(ann.text)}</text>`);
      }
      for (const mm of (p.motifMarks || [])) {
        const mx = Number(mm.x) || 2, my = Number(mm.y) || 2, mw = Math.max(2, Number(mm.w) || 8), mh = Math.max(2, Number(mm.h) || 8);
        const cx = mx + mw / 2, cy = my + mh / 2;
        parts.push(
          `<g class="motif-mark" data-piece-id="${escHtml(p.id)}" data-motif-id="${escHtml(mm.id)}" style="cursor:move">` +
          `<rect x="${mx.toFixed(2)}" y="${my.toFixed(2)}" width="${mw.toFixed(2)}" height="${mh.toFixed(2)}" rx="0.6" fill="#a855f7" fill-opacity="0.08" stroke="#9333ea" stroke-width="0.24" stroke-dasharray="0.9 0.6"/>` +
          `<line x1="${(cx - 0.9).toFixed(2)}" y1="${cy.toFixed(2)}" x2="${(cx + 0.9).toFixed(2)}" y2="${cy.toFixed(2)}" stroke="#9333ea" stroke-width="0.2"/>` +
          `<line x1="${cx.toFixed(2)}" y1="${(cy - 0.9).toFixed(2)}" x2="${cx.toFixed(2)}" y2="${(cy + 0.9).toFixed(2)}" stroke="#9333ea" stroke-width="0.2"/>` +
          `<text x="${cx.toFixed(2)}" y="${(my - 0.5).toFixed(2)}" text-anchor="middle" fill="#7e22ce" font-size="1.15" font-weight="600">${escHtml(mm.label || '')}</text>` +
          `</g>`,
        );
      }
      if (state.showDims) {
        for (const dm of (p.dims || [])) {
          const mx = (dm.a[0] + dm.b[0]) / 2, my = (dm.a[1] + dm.b[1]) / 2;
          const horiz = Math.abs(dm.b[0] - dm.a[0]) > Math.abs(dm.b[1] - dm.a[1]);
          parts.push(`<line x1="${dm.a[0].toFixed(2)}" y1="${dm.a[1].toFixed(2)}" x2="${dm.b[0].toFixed(2)}" y2="${dm.b[1].toFixed(2)}" stroke="${c.muted}" stroke-width="0.14" stroke-dasharray="0.5 0.4"/>`);
          parts.push(`<text x="${(mx + (horiz ? 0 : 1.2)).toFixed(2)}" y="${(my + (horiz ? -0.6 : 0)).toFixed(2)}" text-anchor="middle" fill="${c.muted}" font-size="1.15" font-family="monospace">${escHtml(dm.label)}</text>`);
        }
      }
      const lx = p.w * 0.5, cy = p.h * 0.5;
      const lbl = formatPieceCenterLabels(p, state.activeSize || 'M', state.lang === 'de' ? 'de' : 'ar');
      const fitScale = Math.max(0.55, Math.min(1.0, Math.min((p.w || 10) / 16, (p.h || 10) / 12)));
      const nameFs = (forExport ? 2.5 : 2.1) * fitScale;
      const sizeFs = (forExport ? 1.95 : 1.65) * fitScale;
      const cutFs = (forExport ? 1.7 : 1.45) * fitScale;
      const step = Math.max(1.5, nameFs * 1.15);
      parts.push(`<text x="${lx.toFixed(2)}" y="${(cy - step).toFixed(2)}" text-anchor="middle" fill="${c.fg}" font-size="${nameFs.toFixed(2)}" font-weight="700">${escHtml(lbl.name)}</text>`);
      parts.push(`<text x="${lx.toFixed(2)}" y="${cy.toFixed(2)}" text-anchor="middle" fill="${c.fg}" font-size="${sizeFs.toFixed(2)}" font-weight="600">${escHtml(lbl.size)}</text>`);
      parts.push(`<text x="${lx.toFixed(2)}" y="${(cy + step).toFixed(2)}" text-anchor="middle" fill="${c.muted}" font-size="${cutFs.toFixed(2)}">${escHtml(lbl.cut)}</text>`);
      parts.push('</g>');
    }
  }

  if (!forExport && state.rulerPts.length > 0) {
    parts.push('<g id="layer-ruler">');
    for (const pt of state.rulerPts) {
      parts.push(`<circle cx="${pt[0].toFixed(2)}" cy="${pt[1].toFixed(2)}" r="0.65" fill="#ef4444" stroke="#ffffff" stroke-width="0.2"/>`);
    }
    if (state.rulerPts.length === 2) {
      const [a, b] = state.rulerPts;
      const dist = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2;
      parts.push(`<line x1="${a[0].toFixed(2)}" y1="${a[1].toFixed(2)}" x2="${b[0].toFixed(2)}" y2="${b[1].toFixed(2)}" stroke="#ef4444" stroke-width="0.35" stroke-dasharray="1 0.5"/>`);
      parts.push(`<rect x="${(mx - 4.2).toFixed(2)}" y="${(my - 2.2).toFixed(2)}" width="8.4" height="2.4" rx="0.5" fill="#ef4444"/>`);
      parts.push(`<text x="${mx.toFixed(2)}" y="${(my - 0.5).toFixed(2)}" text-anchor="middle" fill="#ffffff" font-size="1.4" font-family="monospace" font-weight="700">${dist.toFixed(1)} cm</text>`);
    }
    parts.push('</g>');
  }

  if (!forExport && (state.cad.tool === 'node' || state.cad.tool === 'addnode') && state.selectedPieceId) {
    const sp = layout.pieces.find((p: any) => p.id === state.selectedPieceId);
    if (sp) {
      parts.push(`<g id="layer-cad-nodes" transform="translate(${sp.x.toFixed(2)},${sp.y.toFixed(2)})">`);
      sp.sewPts.forEach((pt: Pt, idx: number) => {
        parts.push(`<rect class="cad-node-handle" data-piece-id="${sp.id}" data-node-idx="${idx}" x="${(pt[0] - 0.65).toFixed(2)}" y="${(pt[1] - 0.65).toFixed(2)}" width="1.3" height="1.3" rx="0.25" fill="#2563eb" stroke="#ffffff" stroke-width="0.22" style="cursor:pointer"/>`);
      });
      parts.push('</g>');
    }
  }

  if (!forExport && state.cad.tool === 'poly' && state.cad.draftPts.length > 0) {
    const dpts: Pt[] = state.cad.draftPts;
    parts.push('<g id="layer-cad-draft" pointer-events="none">');
    parts.push(`<polyline points="${dpts.map((pt) => `${pt[0].toFixed(2)},${pt[1].toFixed(2)}`).join(' ')}" fill="none" stroke="#10b981" stroke-width="0.35"/>`);
    if (state.cad.hoverPt) {
      const last = dpts[dpts.length - 1], cur = state.cad.hoverPt;
      const dist = Math.hypot(cur[0] - last[0], cur[1] - last[1]);
      const ang = Math.round((Math.atan2(cur[1] - last[1], cur[0] - last[0]) * 180) / Math.PI);
      const mx = (last[0] + cur[0]) / 2, my = (last[1] + cur[1]) / 2;
      parts.push(`<line x1="${last[0].toFixed(2)}" y1="${last[1].toFixed(2)}" x2="${cur[0].toFixed(2)}" y2="${cur[1].toFixed(2)}" stroke="#10b981" stroke-width="0.3" stroke-dasharray="1 0.6"/>`);
      parts.push(`<rect x="${(mx - 5.5).toFixed(2)}" y="${(my - 2.3).toFixed(2)}" width="11" height="2.4" rx="0.5" fill="#10b981"/>`);
      parts.push(`<text x="${mx.toFixed(2)}" y="${(my - 0.6).toFixed(2)}" text-anchor="middle" fill="#ffffff" font-size="1.25" font-family="monospace" font-weight="700">${dist.toFixed(1)}cm ${ang}°</text>`);
    }
    dpts.forEach((pt, idx) => {
      parts.push(`<circle cx="${pt[0].toFixed(2)}" cy="${pt[1].toFixed(2)}" r="${idx === 0 ? 0.9 : 0.6}" fill="${idx === 0 ? '#f59e0b' : '#10b981'}" stroke="#ffffff" stroke-width="0.22"/>`);
    });
    parts.push('</g>');
  }

  if (!forExport && state.cad.dartPts.length > 0) {
    parts.push('<g id="layer-cad-dart" pointer-events="none">');
    parts.push(`<polyline points="${state.cad.dartPts.map((pt: Pt) => pt.map((v) => v.toFixed(2)).join(',')).join(' ')}" fill="none" stroke="#f59e0b" stroke-width="0.35" stroke-dasharray="0.9 0.5"/>`);
    state.cad.dartPts.forEach((pt: Pt) => parts.push(`<circle cx="${pt[0].toFixed(2)}" cy="${pt[1].toFixed(2)}" r="0.65" fill="#f59e0b" stroke="#ffffff" stroke-width="0.2"/>`));
    parts.push('</g>');
  }
  if (!forExport && state.cad.grainPts.length > 0) {
    parts.push('<g id="layer-cad-grain" pointer-events="none">');
    state.cad.grainPts.forEach((pt: Pt) => parts.push(`<circle cx="${pt[0].toFixed(2)}" cy="${pt[1].toFixed(2)}" r="0.65" fill="#0ea5e9" stroke="#ffffff" stroke-width="0.2"/>`));
    parts.push('</g>');
  }
  if (!forExport && state.cad.curvePreview && state.cad.curvePreview.pts?.length >= 2) {
    const cp = state.cad.curvePreview;
    parts.push('<g id="layer-cad-curve" pointer-events="none">');
    parts.push(`<polyline points="${cp.pts.map((pt: Pt) => `${pt[0].toFixed(2)},${pt[1].toFixed(2)}`).join(' ')}" fill="none" stroke="#2563eb" stroke-width="0.45"/>`);
    parts.push(`<circle cx="${cp.mid[0].toFixed(2)}" cy="${cp.mid[1].toFixed(2)}" r="0.7" fill="#2563eb" stroke="#ffffff" stroke-width="0.22"/>`);
    parts.push('</g>');
  }
  if (!forExport && state.cad.splitPts?.length > 0) {
    const spts: Pt[] = state.cad.splitPts;
    parts.push('<g id="layer-cad-split" pointer-events="none">');
    if (spts.length === 1 && state.cad.hoverPt) {
      const a = spts[0], b = state.cad.hoverPt;
      parts.push(`<line x1="${a[0].toFixed(2)}" y1="${a[1].toFixed(2)}" x2="${b[0].toFixed(2)}" y2="${b[1].toFixed(2)}" stroke="#e11d48" stroke-width="0.38" stroke-dasharray="1.1 0.6"/>`);
    }
    spts.forEach((pt: Pt) => parts.push(`<circle cx="${pt[0].toFixed(2)}" cy="${pt[1].toFixed(2)}" r="0.7" fill="#e11d48" stroke="#ffffff" stroke-width="0.22"/>`));
    parts.push('</g>');
  }
  if (!forExport && state.cad.buttonPts?.length > 0) {
    const bpts: Pt[] = state.cad.buttonPts;
    parts.push('<g id="layer-cad-buttons" pointer-events="none">');
    if (bpts.length === 1 && state.cad.hoverPt) {
      const a = bpts[0], b = state.cad.hoverPt;
      parts.push(`<line x1="${a[0].toFixed(2)}" y1="${a[1].toFixed(2)}" x2="${b[0].toFixed(2)}" y2="${b[1].toFixed(2)}" stroke="#7c3aed" stroke-width="0.25" stroke-dasharray="0.9 0.6"/>`);
      const cnt = Math.max(1, Math.min(20, parseInt((document.getElementById('cadBtnCount') as HTMLInputElement)?.value || '5', 10) || 5));
      const ang = Math.atan2(b[1] - a[1], b[0] - a[0]) + Math.PI / 2;
      const ux = Math.cos(ang), uy = Math.sin(ang);
      for (let i = 0; i < cnt; i++) {
        const u = cnt === 1 ? 0.5 : i / (cnt - 1);
        const px = a[0] + (b[0] - a[0]) * u;
        const py = a[1] + (b[1] - a[1]) * u;
        parts.push(`<line x1="${(px - ux * 0.8).toFixed(2)}" y1="${(py - uy * 0.8).toFixed(2)}" x2="${(px + ux * 0.8).toFixed(2)}" y2="${(py + uy * 0.8).toFixed(2)}" stroke="#7c3aed" stroke-width="0.3"/>`);
      }
    }
    bpts.forEach((pt: Pt) => parts.push(`<circle cx="${pt[0].toFixed(2)}" cy="${pt[1].toFixed(2)}" r="0.65" fill="#7c3aed" stroke="#ffffff" stroke-width="0.2"/>`));
    parts.push('</g>');
  }

  return parts.join('\n');
}

export function computeNesting(state: any, layout: any) {
  const fullW = state.fabricRollWidth;
  const isFolded = state.fabricFoldMode === 'folded';
  const usableW = isFolded ? fullW / 2 - 1.5 : fullW - 3.0;
  const gap = 1.5;

  if (!layout || !layout.pieces || !layout.pieces.length) {
    return { fullW, usableW, isFolded, lengthCm: 0, lengthMeters: '0.00', efficiency: 0, waste: 0, placed: [] };
  }

  const items: any[] = [];
  for (const p of layout.pieces) {
    if (isFolded) {
      if (p.onFold) {
        const qty = Math.max(1, p.cutQty || 1);
        for (let k = 0; k < qty; k++) {
          items.push({ piece: p, dx: p.h, dy: p.w, snapFold: true, copy: k + 1, rotated180: false, mirror: false });
        }
      } else {
        const count = Math.max(1, Math.ceil(p.cutQty / 2));
        for (let k = 0; k < count; k++) {
          items.push({ piece: p, dx: p.h, dy: p.w, snapFold: false, copy: k + 1, rotated180: !state.fabricNap && k % 2 === 1, mirror: false });
        }
      }
    } else {
      if (p.onFold) {
        const qty = Math.max(1, p.cutQty || 1);
        for (let k = 0; k < qty; k++) {
          items.push({ piece: p, dx: p.h, dy: p.w * 2, snapFold: false, unfolded: true, copy: k + 1, rotated180: false, mirror: false });
        }
      } else {
        for (let k = 0; k < p.cutQty; k++) {
          items.push({ piece: p, dx: p.h, dy: p.w, snapFold: false, copy: k + 1, rotated180: !state.fabricNap && k % 2 === 1, mirror: k % 2 === 1 });
        }
      }
    }
  }

  const foldItems = items.filter((i) => i.snapFold).sort((a, b) => b.dx - a.dx);
  const freeItems = items.filter((i) => !i.snapFold).sort((a, b) => b.dy - a.dy || b.dx - a.dx);

  const placed: any[] = [];
  const rectsOverlap = (a: any, b: any) =>
    !(a.x + a.dx + gap <= b.x || b.x + b.dx + gap <= a.x || a.y + a.dy + gap <= b.y || b.y + b.dy + gap <= a.y);

  let foldX = 1.5;
  for (const it of foldItems) {
    placed.push({ ...it, x: foldX, y: 0 });
    foldX += it.dx + gap;
  }

  for (const it of freeItems) {
    const effDy = Math.min(it.dy, usableW);
    const candidates: Array<{ x: number; y: number }> = [{ x: 1.5, y: 0 }];
    for (const q of placed) {
      candidates.push({ x: q.x, y: q.y + q.dy + gap });
      candidates.push({ x: q.x + q.dx + gap, y: 0 });
      candidates.push({ x: q.x + q.dx + gap, y: q.y });
    }
    let best: any = null;
    for (const c of candidates) {
      if (c.y + effDy > usableW + 0.2) continue;
      const test = { x: c.x, y: c.y, dx: it.dx, dy: effDy };
      if (placed.some((q) => rectsOverlap(test, q))) continue;
      const score = (c.x + it.dx) * 1000 + c.y;
      if (!best || score < best.score) best = { x: c.x, y: c.y, score };
    }
    if (!best) {
      const maxX = placed.reduce((m, q) => Math.max(m, q.x + q.dx), 1.5);
      best = { x: maxX + gap, y: 0 };
    }
    placed.push({ ...it, x: best.x, y: best.y, dy: effDy });
  }

  const rollLenCm = Math.ceil(placed.reduce((m, q) => Math.max(m, q.x + q.dx), 40) + 3);
  const rollArea = rollLenCm * usableW;
  let usedArea = 0;
  for (const q of placed) {
    const factor = q.piece.h < 12 || q.piece.w < 12 ? 0.95 : 0.78;
    usedArea += q.dx * q.dy * factor;
  }
  const efficiency = Math.min(96, Math.max(15, Math.round((usedArea / Math.max(1, rollArea)) * 100)));

  return {
    fullW, usableW, isFolded,
    lengthCm: rollLenCm,
    lengthMeters: ((Math.ceil(rollLenCm / 5) * 5) / 100).toFixed(2),
    efficiency,
    waste: 100 - efficiency,
    placed,
  };
}

export function renderNesting(state: any, n: any) {
  const t = I18N[state.lang];
  if (!n) return;

  const lenBadge = document.getElementById('nestLengthBadge');
  const effBadge = document.getElementById('nestEffBadge');
  if (lenBadge) lenBadge.textContent = t.nestLen(n.lengthMeters, n.lengthCm);
  if (effBadge) effBadge.textContent = t.nestEff(n.efficiency, n.waste);

  document.querySelectorAll<HTMLElement>('.fw-btn').forEach((b) => {
    const active = parseInt(b.dataset.fw || '140', 10) === state.fabricRollWidth;
    b.className = `fw-btn px-2.5 py-1 rounded-md text-xs font-mono transition-colors cursor-pointer ${
      active
        ? 'bg-[var(--primary)] text-[var(--primary-foreground)] shadow-sm font-semibold'
        : 'text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
    }`;
  });
  document.querySelectorAll<HTMLElement>('.ff-btn').forEach((b) => {
    const active = b.dataset.fold === state.fabricFoldMode;
    b.textContent = b.dataset.fold === 'folded' ? t.foldFolded : t.foldOpen;
    b.className = `ff-btn px-2.5 py-1 rounded-md text-xs transition-colors cursor-pointer ${
      active
        ? 'bg-[var(--primary)] text-[var(--primary-foreground)] shadow-sm font-semibold'
        : 'text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
    }`;
  });

  const c = getThemeColors();
  const padL = 14, padT = 10, padR = 6, padB = 15;
  const vw = n.lengthCm + padL + padR;
  const vh = n.usableW + padT + padB;
  const svg = document.getElementById('nestingSvg');
  if (!svg) return;
  svg.setAttribute('viewBox', `0 0 ${vw.toFixed(1)} ${vh.toFixed(1)}`);

  const palette = ['#2563eb', '#0d9488', '#d97706', '#7c3aed', '#db2777', '#059669', '#ea580c'];
  const parts: string[] = [];

  parts.push(`<rect x="${padL}" y="${padT}" width="${n.lengthCm}" height="${n.usableW}" fill="${c.primary}" fill-opacity="0.05" stroke="${c.fg}" stroke-width="0.35"/>`);
  if (n.isFolded) {
    parts.push(`<line x1="${padL}" y1="${padT}" x2="${padL + n.lengthCm}" y2="${padT}" stroke="${c.accent}" stroke-width="0.6" stroke-dasharray="2.5 1.2"/>`);
    parts.push(`<text x="${padL + 2}" y="${padT - 2.2}" fill="${c.accent}" font-size="2.8" font-weight="700">${t.foldLine} (${n.fullW / 2} cm × 2)</text>`);
  } else {
    parts.push(`<line x1="${padL}" y1="${padT}" x2="${padL + n.lengthCm}" y2="${padT}" stroke="${c.muted}" stroke-width="0.4" stroke-dasharray="1.2 1"/>`);
    parts.push(`<text x="${padL + 2}" y="${padT - 2.2}" fill="${c.muted}" font-size="2.6">${t.selvedge} (${n.fullW} cm)</text>`);
  }
  parts.push(`<line x1="${padL}" y1="${padT + n.usableW}" x2="${padL + n.lengthCm}" y2="${padT + n.usableW}" stroke="${c.muted}" stroke-width="0.5" stroke-dasharray="1.5 1"/>`);
  parts.push(`<text x="${padL + 2}" y="${padT + n.usableW + 4}" fill="${c.muted}" font-size="2.5">${t.selvedge}</text>`);

  for (let x = 0; x <= n.lengthCm; x += 20) {
    parts.push(`<line x1="${padL + x}" y1="${padT + n.usableW}" x2="${padL + x}" y2="${padT + n.usableW + 1.8}" stroke="${c.muted}" stroke-width="0.25"/>`);
    parts.push(`<text x="${padL + x}" y="${padT + n.usableW + 7.2}" text-anchor="middle" fill="${c.muted}" font-size="2.3" font-family="monospace">${x}cm</text>`);
  }
  const lenAxisLabel = state.lang === 'ar' ? `طول القماش: ${n.lengthCm} سم (${n.lengthMeters} م)` : `Stofflänge: ${n.lengthCm} cm (${n.lengthMeters} m)`;
  const widAxisLabel = state.lang === 'ar' ? `عرض القماش المتاح: ${n.usableW.toFixed(0)} cm` : `Nutzbreite: ${n.usableW.toFixed(0)} cm`;
  parts.push(`<text x="${(padL + n.lengthCm / 2).toFixed(1)}" y="${(padT + n.usableW + 12.2).toFixed(1)}" text-anchor="middle" fill="${c.fg}" font-size="2.5" font-weight="600">${escHtml(lenAxisLabel)}</text>`);
  parts.push(`<text x="${padL - 5.5}" y="${padT + n.usableW / 2}" text-anchor="middle" fill="${c.fg}" font-size="2.5" font-weight="600" transform="rotate(-90 ${padL - 5.5} ${padT + n.usableW / 2})">${escHtml(widAxisLabel)}</text>`);

  n.placed.forEach((item: any, idx: number) => {
    const col = palette[idx % palette.length];
    const px = padL + item.x;
    const py = padT + item.y;
    const p = item.piece;
    const mapPts = (pts: Pt[], mirrorY = false): Pt[] =>
      pts.map(([x, y]) => {
        const rx = item.rotated180 ? p.h - y : y;
        const ry = mirrorY ? p.w * 2 - x : item.rotated180 ? p.w - x : x;
        return [px + rx, py + ry];
      });
    const polyStr = (pts: Pt[]) => pts.map((pt, i) => `${i === 0 ? 'M' : 'L'}${pt[0].toFixed(1)},${pt[1].toFixed(1)}`).join(' ') + ' Z';

    parts.push('<g>');
    parts.push(`<path d="${polyStr(mapPts(p.cutPts, false))}" fill="${col}" fill-opacity="0.18" stroke="${col}" stroke-width="0.35"/>`);
    parts.push(`<path d="${polyStr(mapPts(p.sewPts, false))}" fill="none" stroke="${col}" stroke-width="0.22" stroke-dasharray="1 0.8" opacity="0.8"/>`);
    if (item.unfolded) {
      parts.push(`<path d="${polyStr(mapPts(p.cutPts, true))}" fill="${col}" fill-opacity="0.12" stroke="${col}" stroke-width="0.35"/>`);
    }
    const cx = px + item.dx / 2, cy = py + item.dy / 2;
    const minDim = Math.min(item.dx, item.dy);
    const isNarrowVertical = item.dy > item.dx * 2.2 && item.dx < 9;
    const fs = isNarrowVertical
      ? Math.max(1.5, Math.min(2.4, item.dx * 0.42))
      : Math.max(1.1, Math.min(2.8, minDim * 0.22));
    const rotateAttr = isNarrowVertical ? ` transform="rotate(-90 ${cx.toFixed(1)} ${cy.toFixed(1)})"` : '';
    parts.push(`<text x="${cx.toFixed(1)}" y="${cy.toFixed(1)}" text-anchor="middle" dominant-baseline="middle" fill="${c.fg}" font-size="${fs.toFixed(1)}" font-weight="600"${rotateAttr}>${escHtml(p.name)}${item.copy > 1 ? ` #${item.copy}` : ''}</text>`);
    if (!isNarrowVertical && minDim >= 7.5) {
      parts.push(`<text x="${cx.toFixed(1)}" y="${(cy + fs * 1.15).toFixed(1)}" text-anchor="middle" fill="${c.muted}" font-size="${Math.max(1.0, fs * 0.72).toFixed(1)}" font-family="monospace">${item.dx.toFixed(0)}×${item.dy.toFixed(0)}cm</text>`);
    }
    parts.push('</g>');
  });

  svg.innerHTML = parts.join('\n');

  const legend = document.getElementById('nestingLegend');
  if (legend) {
    legend.innerHTML = [
      [t.nestTip1Title, t.nestTip1Body],
      [t.nestTip2Title, t.nestTip2Body],
      [t.nestTip3Title, t.nestTip3Body],
    ]
      .map(([title, body]) => `
        <div class="p-3 rounded-lg bg-[var(--card)] border border-[var(--border)] space-y-1">
          <div class="font-semibold text-[var(--foreground)]">${escHtml(title)}</div>
          <p class="text-[var(--muted-foreground)] leading-relaxed">${escHtml(body)}</p>
        </div>
      `)
      .join('');
  }
}

export function renderGuideAndBom(state: any, currentNesting: any, currentLayout: any) {
  const t = I18N[state.lang], ar = state.lang === 'ar';
  const nest = currentNesting || computeNesting(state, currentLayout);
  const isStretch = state.fabric === 'jersey' || state.fabric === 'rib_stretch';
  const bom: Array<{ label: string; val: string }> = [];

  bom.push({
    label: ar ? 'القماش الرئيسي' : 'Hauptstoff',
    val: ar
      ? `${nest.lengthMeters} م (عرض القماش: ${state.fabricRollWidth} سم — ${t.fabrics[state.fabric].name})`
      : `${nest.lengthMeters} m (Stoffbreite: ${state.fabricRollWidth} cm — ${t.fabrics[state.fabric].name})`,
  });
  bom.push({
    label: ar ? 'إبرة الخياطة المناسبة' : 'Passende Nähnadel',
    val: isStretch
      ? (ar ? 'إبرة جيرسي / ستريتش مقاس 75/11' : 'Jersey- / Stretchnadel Stärke 75/11')
      : (ar ? 'إبرة قياسية (Universal) مقاس 80/12' : 'Universalnadel Stärke 80/12'),
  });
  bom.push({
    label: ar ? 'خيط الخياطة' : 'Nähgarn',
    val: ar ? 'بكرة بوليستر مطابقة (200 متر)' : '1 Rolle Allesnäher (200 m, farblich passend)',
  });

  const needsInterfacing =
    state.garment === 'shirt' ||
    state.opts.collar === 'shirtCollar' || state.opts.collar === 'standCollar' ||
    state.opts.placket === 'buttonPlacket' || state.opts.sleeveFinish === 'cuffs' ||
    (state.garment === 'skirt' && state.opts.waistband === 'classic') || state.garment === 'pants';
  if (needsInterfacing) {
    bom.push({
      label: ar ? 'فازلين لاصق (حشوة)' : 'Bügeleinlage (Vlieseline H180/G700)',
      val: ar ? 'حوالي 40 × 90 سم (للياغة / الحزام / المرد)' : 'ca. 40 × 90 cm (Bund / Kragen / Leiste)',
    });
  }
  if ((state.garment === 'skirt' && state.opts.waistband !== 'elastic') || state.garment === 'dress') {
    bom.push({
      label: ar ? 'سحاب مخفي' : 'Nahtverdeckter Reißverschluss',
      val: ar ? `${state.garment === 'dress' ? 50 : 20} سم` : `${state.garment === 'dress' ? 50 : 20} cm`,
    });
  }
  if (state.garment === 'dress' || state.garment === 'skirt') {
    bom.push({
      label: ar ? 'قماش بطانة (اختياري)' : 'Futterstoff (optional)',
      val: ar
        ? `${(Math.max(0.8, parseFloat(nest.lengthMeters) * 0.85)).toFixed(2)} م (عرض 140 سم)`
        : `${(Math.max(0.8, parseFloat(nest.lengthMeters) * 0.85)).toFixed(2)} m (140 cm breit)`,
    });
  }
  if (state.garment === 'pants') {
    bom.push({ label: ar ? 'سحاب بنطال + زر' : 'Hosenreißverschluss + Knopf', val: ar ? 'سحاب 18 سم + زر 15 مم' : '18 cm Reißverschluss + 1 Knopf (15 mm)' });
  }
  if (state.garment === 'skirt' && state.opts.waistband === 'elastic') {
    bom.push({ label: ar ? 'شريط مطاطي للخصر' : 'Gummiband (3–4 cm breit)', val: ar ? `${Math.round(state.m.waist - 4)} سم` : `${Math.round(state.m.waist - 4)} cm` });
  }
  if (state.opts.placket === 'buttonPlacket' || state.garment === 'shirt') {
    const count = state.garment === 'dress' ? 9 : 7;
    bom.push({ label: ar ? 'أزرار للمرد الأمامي' : 'Knöpfe für Knopfleiste', val: ar ? `${count} أزرار (12–14 مم)` : `${count} Stück (12–14 mm)` });
  }
  if (state.opts.sleeveFinish === 'cuffs' && (state.garment === 'tshirt' || state.garment === 'shirt' || (state.garment === 'dress' && state.opts.dressSleeve !== 'sleeveless'))) {
    bom.push({ label: ar ? 'أزرار الأساور' : 'Manschettenknöpfe', val: ar ? '2 زر (11 مم)' : '2 Stück (11 mm)' });
  }

  const pp = (state as any).photoPlan;
  if (pp) {
    const hasBom = (kw: string) => bom.some((b) => b.label.includes(kw));
    if (pp.closure === 'zipper' && !hasBom('سحاب')) {
      const zLen = Math.round(Math.min(70, Math.max(20, (pp.lengthCm || 60) * 0.75)));
      bom.push({ label: ar ? 'سحاب رئيسي (من الصورة)' : 'Hauptreißverschluss (Foto)', val: `${zLen} cm` });
    }
    if ((pp.closure === 'buttons' || (pp.buttonCount || 0) > 0) && !hasBom('أزرار')) {
      const cnt = Math.max(1, Math.round(pp.buttonCount || 5));
      bom.push({ label: ar ? 'أزرار (من الصورة)' : 'Knöpfe (Foto)', val: ar ? `${cnt} أزرار` : `${cnt} Stück` });
    }
    const bomPieces: any[] = (state as any).lastLayout?.pieces || [];
    const hasInterfacedPiece = bomPieces.some((p: any) => Boolean(p.needsInterfacing));
    if (((pp.collarType && pp.collarType !== 'none') || hasInterfacedPiece) && !hasBom('فازلين') && !hasBom('Bügeleinlage')) {
      bom.push({ label: ar ? 'فازلين لاصق (الياقة / السجاف / الحزام / المرد)' : 'Bügeleinlage (Kragen / Beleg / Bund / Leiste)', val: ar ? '50 × 90 سم' : '50 × 90 cm' });
    }
    const hasLiningPiece = bomPieces.some((p: any) => /lining|بطانة|futter/i.test(`${p.pdfName || ''} ${p.name || ''}`));
    if ((pp.useTailoredDraft || pp.skirtStyle === 'pencil' || hasLiningPiece) && !pp.isCorsetGown && !hasBom('قماش بطانة') && !hasBom('Futterstoff')) {
      bom.push({
        label: ar ? 'قماش بطانة داخلية' : 'Futterstoff (Innenfutter)',
        val: ar ? (pp.useTailoredDraft ? '1.5 – 2.0 م (عرض 140 سم)' : '1.0 – 1.4 م (عرض 140 سم)') : (pp.useTailoredDraft ? '1,5 – 2,0 m (140 cm breit)' : '1,0 – 1,4 m (140 cm breit)'),
      });
    }
    if (pp.hasCorsetLacing) {
      bom.push({ label: ar ? 'رباط وحلقات كورسيه + دعامات' : 'Korsett-Schnürung & Stäbchen', val: ar ? 'شريط 2.5 م + 8–10 دعامات' : '2,5 m Band + 8–10 Stäbchen' });
    }
    if ((pp.skirtTiers || 1) > 1) {
      bom.push({ label: ar ? 'قماش إضافي لطبقات التنورة' : 'Zusatzstoff für Rockstufen', val: ar ? `${pp.skirtTiers} طبقات (+0.5–1.0 م)` : `${pp.skirtTiers} Stufen (+0,5–1,0 m)` });
    }
    if (pp.hasChestPocket || pp.hasHipPocket || pp.hasWeltPocket || pp.hasKangarooPocket) {
      bom.push({ label: ar ? 'بطانة جيوب' : 'Taschenfutter', val: ar ? '30 × 50 سم قماش بطانة' : '30 × 50 cm Taschenstoff' });
    }
    if (pp.isCorsetGown) {
      const panels = pp.corsetPanels || 8;
      if (pp.hasBoningChannels) {
        bom.push({ label: ar ? 'أسلاك / دعامات كورسيه (Rigilene)' : 'Korsett-Stäbchen', val: ar ? `${panels + 2} قطعة (حوالي 3.5 م)` : `${panels + 2} Stück (ca. 3,5 m)` });
      }
      bom.push({ label: ar ? 'فازلين ثقيل لتقوية الكورسيه' : 'Starke Korsett-Einlage', val: ar ? '60 × 100 سم' : '60 × 100 cm' });
      if (pp.backClosureType === 'lacing') {
        bom.push({ label: ar ? 'حلقات معدنية ورباط ساتان للظهر' : 'Ösen & Schnürband', val: ar ? '16–20 حلقة + شريط 3.5 م' : '16–20 Ösen + 3,5 m Band' });
      } else if (pp.backClosureType === 'button_loops') {
        bom.push({ label: ar ? 'أزرار زفاف مغلفة + عراوي' : 'Brautknöpfe & Schlaufen', val: ar ? '14–18 زر مغلف' : '14–18 bezogene Knöpfe' });
      }
      const layers: any[] = Array.isArray(pp.skirtLayers) ? pp.skirtLayers : [];
      layers.forEach((l, i) => {
        const estM = l.role === 'tulle' ? '4.0 – 6.0 م' : l.role === 'lining' ? '2.5 م' : '3.0 – 4.5 م';
        bom.push({
          label: ar ? `قماش طبقة التنورة ${i + 1} (${l.fabricType || l.role})` : `Stoff Rock-Lage ${i + 1} (${l.role})`,
          val: ar ? `${estM} (عرض 140–150 سم)` : `${estM} (140–150 cm breit)`,
        });
      });
    }
    const enabledMotifs: any[] = Array.isArray(pp.motifs) ? pp.motifs.filter((mt: any) => mt && mt.enabled !== false) : [];
    for (const mt of enabledMotifs) {
      const dimTxt = mt.layoutType === 'allover_pattern'
        ? (ar ? 'نقشة قماش كاملة (انتبه لمطابقة النقشة عند القص)' : 'Durchgehendes Muster (Musterlauf beachten)')
        : `${Math.round(mt.widthCm || 10)}×${Math.round(mt.heightCm || 10)} cm${mt.layoutType === 'mirrored_pair' ? ' (×2)' : ''}`;
      bom.push({
        label: ar ? `زخرفة / موضع: ${mt.nameAr}` : `Motiv: ${mt.nameAr}`,
        val: dimTxt,
      });
    }
  }

  const bomList = document.getElementById('bomList');
  if (bomList) {
    bomList.innerHTML = bom
      .map((item) => `
        <li class="py-2.5 first:pt-0 flex flex-col gap-0.5">
          <span class="font-medium text-[var(--foreground)]">${escHtml(item.label)}</span>
          <span class="text-[var(--muted-foreground)] leading-relaxed">${escHtml(item.val)}</span>
        </li>
      `)
      .join('');
  }

  const steps: Array<{ id: string; title: string; desc: string }> = [];
  const addStep = (id: string, titleAr: string, descAr: string, titleDe: string, descDe: string) => {
    steps.push({ id, title: ar ? titleAr : titleDe, desc: ar ? descAr : descDe });
  };

  addStep('prep', 'تحضير القماش والقص',
    `اغسل القماش واكوه قبل القص. اتبع مخطط القص (${nest.lengthMeters} م) وانقل جميع علامات المطابقة والبنسات.`,
    'Stoff vorbereiten & zuschneiden',
    `Stoff vorwaschen und bügeln. Alle Teile gemäß Auflegeplan (${nest.lengthMeters} m) zuschneiden und Passzeichen übertragen.`);
  if (needsInterfacing) {
    addStep('interfacing', 'لصق الفازلين المقوّي', 'اكوِ الفازلين على الوجه الخلفي لقطع الحزام أو الياقة أو مرد الأزرار أو الأساور.',
      'Vlieseline aufbügeln', 'Einlage auf die linke Stoffseite von Bund, Kragen, Knopfleiste oder Manschetten aufbügeln.');
  }
  if (state.posture.fba >= 1.5 || state.garment === 'dress' || (state.garment === 'skirt' && state.opts.waistband === 'classic') || state.garment === 'pants') {
    addStep('darts', 'خياطة البنسات وتشكيل القوام', 'أغلق جميع بنسات الخصر أو الصدر (بما فيها بنسة تعديل FBA) واكوِها باتجاه المنتصف أو الأسفل.',
      'Abnäher nähen & bügeln', 'Alle Taillen- und Brustabnäher (inkl. FBA) schließen und sauber zur Mitte bzw. nach unten bügeln.');
  }
  if (state.opts.hemDetail === 'pleats') {
    addStep('pleats', 'تثبيت الكسرات', 'اطوِ الكسرات عند العلامات العليا وثبتها بغرزة سراجة عريضة قبل تجميع القطع.',
      'Falten legen & heften', 'Falten an den Markierungen einschlagen und innerhalb der Nahtzugabe knappkantig heften.');
  }
  if (state.opts.pockets === 'patch') {
    addStep('patch_pocket', 'تجهيز وتركيب الجيوب الخارجية', 'اثنِ الحافة العلوية للجيب وخِطها، ثم اكوِ الحواف للداخل وثبت الجيب على الأمام.',
      'Aufgesetzte Taschen annähen', 'Obere Taschenkante säumen, Seiten umbügeln und Taschen schmalkantig auf das Vorderteil steppen.');
  } else if (state.opts.pockets === 'seam') {
    addStep('seam_pocket', 'تركيب الجيوب الجانبية المخفية', 'ثبّت أكياس الجيوب على حواف الجنب للأمام والخلف عند علامات الجيب قبل إغلاق خط الجنب.',
      'Nahttaschen einsetzen', 'Taschenbeutel rechts auf rechts an den Seitenkanten von Vorder- und Rückteil zwischen den Markierungen annähen.');
  }
  if (state.opts.placket === 'buttonPlacket') {
    addStep('placket', 'تركيب مرد الأزرار الأمامي', 'خِط شريطي المرد على الحافتين الأماميتين واطوِهما للداخل وثبتهما بغرزة نظيفة.',
      'Knopfleiste arbeiten', 'Knopfleistenstreifen an die vorderen Kanten nähen, umschlagen, bügeln und absteppen.');
  }

  if (state.photoPlan && Array.isArray(state.photoPlan.constructionNotes) && state.photoPlan.constructionNotes.length > 0) {
    state.photoPlan.constructionNotes.forEach((note: string, idx: number) => {
      addStep(
        `ai_step_${idx}`,
        `خطوة تفصيل من الصورة (${idx + 1})`,
        note,
        `KI-Schritt ${idx + 1}`,
        note,
      );
    });
  }

  if (pp?.isCorsetGown) {
    addStep('bridal_corset_seams',
      '1) تجميع قطع الكورسيه وقنوات الأسلاك',
      'خِط قطع الكورسيه بالترتيب (أمام منتصف ← جانبي ← ظهر) مع مطابقة علامات الصدر والخصر، ثم افتح الخياطات بالمكواة وثبّت قنوات الأسلاك الداعمة.',
      '1) Korsettbahnen & Stäbchen nähen',
      'Korsettbahnen der Reihe nach schließen (Brust-/Taillenknipse decken), Nahtzugaben auseinanderbügeln und Stäbchentunnel aufnähen.');
    addStep('bridal_skirt_layers',
      '2) تجهيز طبقات التنورة كل طبقة على حدة',
      'أغلق جوانب كل طبقة (البطانة، التل، القماش الرئيسي، الدانتيل) وقم بزمّ خصر الطبقات المزمومة ليطابق خصر الكورسيه بدقة.',
      '2) Rock-Lagen einzeln vorbereiten',
      'Seitennähte jeder Lage (Futter, Tüll, Hauptrock, Spitze) schließen und geraffte Lagen exakt auf die Korsett-Taillenweite einhalten.');
    addStep('bridal_join_closure',
      '3) ربط الكورسيه بالتنورة وتركيب إغلاق الظهر',
      'ثبّت طبقات التنورة معاً عند الخصر وخِطها بالطرف السفلي للكورسيه، ثم ركّب بطانة الكورسيه واللسان الخلفي مع الرباط أو السحاب المخفي.',
      '3) Korsett & Rock verbinden + Rückenverschluss',
      'Rock-Lagen an der Taille heften, an die Korsett-Unterkante nähen und Futter sowie Schnürung/Untertritt oder nahtverdeckten Reißverschluss einarbeiten.');
  }

  const activeMotifs: any[] = Array.isArray(pp?.motifs) ? pp.motifs.filter((mt: any) => mt && mt.enabled !== false) : [];
  if (activeMotifs.some((mt) => mt.layoutType === 'allover_pattern')) {
    addStep('motif_allover_cut',
      'مطابقة نقشة القماش أثناء القص',
      'القماش يحتوي على نقشة كاملة (ورود/مربعات) — رتّب قطع الباترون في اتجاه واحد وطابق النقشة عند خطوط الجنب قبل القص.',
      'Musterlauf beim Zuschnitt beachten',
      'Der Stoff hat ein durchgehendes Muster — alle Schnittteile in gleicher Richtung auflegen und an den Seitennähten mustergenau ausrichten.');
  }
  if (activeMotifs.some((mt) => mt.layoutType !== 'allover_pattern')) {
    addStep('motif_placement_sew',
      'تثبيت التطريز / الطباعة / الزخارف قبل إغلاق الجوانب',
      'انقل علامات الموضع البنفسجية المتقطعة إلى القماش وثبّت الوردة أو التطريز أو الطباعة والقطعة مسطحة قبل إغلاق درزات الجنب.',
      'Motive vor dem Schließen der Seitennähte anbringen',
      'Die gestrichelten Positions-Markierungen auf den Stoff übertragen und Druck, Stickerei oder Applikation am flachen Teil anbringen, bevor die Seitennähte geschlossen werden.');
  }

  if (state.garment === 'abaya') {
    addStep('abaya_shoulders',
      state.opts.abayaSleeve === 'classicSleeve' ? 'خياطة الكتفين وتركيب أكمام العباية' : 'خياطة الكتفين وأعلى الأكمام المتصلة',
      state.opts.abayaSleeve === 'classicSleeve' ? 'أغلق خطوط الكتفين ثم ركّب أكمام العباية عند علامات المطابقة.' : 'خِط خط الكتف والكم العلوي قطعة واحدة من الرقبة حتى المعصم ثم أغلق خط الجنب وتحت الذراع.',
      state.opts.abayaSleeve === 'classicSleeve' ? 'Schultern schließen & Ärmel einsetzen' : 'Schulter- & angeschnittene Ärmelnaht schließen',
      state.opts.abayaSleeve === 'classicSleeve' ? 'Schulternähte schließen und Abaya-Ärmel an den Passzeichen einsetzen.' : 'Obere Schulter-/Ärmelnaht in einem Zug schließen, dann Unterarm- und Seitennaht nähen.');
    if (state.opts.abayaFront === 'open') {
      addStep('abaya_facing', 'تركيب بطانة الفتحة الأمامية', 'ثبّت البطانة المقوّاة بالفازلين على الحافتين الأماميتين واقلبها للداخل واكوِها جيداً.',
        'Vorderen Beleg verstürzen', 'Verstärkten Beleg an den vorderen Kanten annähen, nach innen wenden und bügeln.');
    }
    if (state.opts.abayaBelt === 'beltYes') {
      addStep('abaya_belt', 'تجهيز حزام الربط', 'اطوِ الحزام طولياً، خِطه واترك فتحة صغيرة للقلب، ثم اقلبه واكوِه.',
        'Bindegürtel nähen', 'Bindegürtel längs falten, mit kleiner Wendeöffnung schließen, wenden und glatt bügeln.');
    }
  } else if (state.garment === 'shirt') {
    addStep('shirt_yoke', 'خياطة السفرة الخلفية (طريقة البوريتو)',
      state.opts.shirtBack === 'boxPleat' ? 'شكّل كسرة الظهر في المنتصف ثم ثبّت الظهر بين طبقتي السفرة وخِط الكتفين بنظافة داخل السفرة.' : 'ثبّت الظهر والأمام بين طبقتي السفرة الخلفية لتغليف جميع الخياطات الداخلية.',
      'Rückenpasse verarbeiten (Burrito-Methode)',
      state.opts.shirtBack === 'boxPleat' ? 'Mittige Kellerfalte am Rückenteil legen, dann Rücken und Vorderteile sauber zwischen beiden Passen fassen.' : 'Rücken- und Vorderteile sauber zwischen beiden Rückenpassen einschließen.');
    addStep('shirt_collar', 'تركيب ياقة القميص', 'جهّز الياقة وقاعدتها المقوّاة بالفازلين وثبتها حول فتحة الرقبة بدقة.', 'Hemdkragen ansetzen', 'Kragen verstürzen, zwischen den Kragenstegen fassen und am Halsausschnitt feststeppen.');
    addStep('shirt_sleeves', 'تركيب أكمام القميص والأساور', 'شطّب فتحة المعصم، ركّب الكم في حردة الإبط، ثم أغلق الجوانب وركّب الأساور والأزرار.', 'Hemdsärmel & Manschetten nähen', 'Ärmelschlitz einfassen, Ärmel einsetzen, Seiten schließen, Manschetten annähen und Knopflöcher arbeiten.');
  } else if (state.garment === 'tshirt' || state.garment === 'dress') {
    addStep('shoulders', 'خياطة خطوط الكتف', 'ضع الأمام والخلف الوجه على الوجه وخِط الكتفين (مع غرزة مرنة إذا كان القماش جيرسي).',
      'Schulternähte schließen', 'Vorder- und Rückteil rechts auf rechts an den Schultern schließen (bei Jersey elastischen Stich verwenden).');
    if (state.opts.collar === 'hood') {
      addStep('hood', 'تجميع وتركيب القبعة (الهودي)', 'أغلق قوس القبعة الخلفي، اثنِ الحافة الأمامية، ثم ركّبها في فتحة الرقبة.', 'Kapuze nähen & einsetzen', 'Hintere Kapuzennaht schließen, vordere Kante säumen und in den Halsausschnitt einnähen.');
    } else if (state.opts.collar === 'shirtCollar' || state.opts.collar === 'standCollar') {
      addStep('collar', 'تركيب الياقة', 'جهّز الياقة وقاعدتها، اقلبها واكوِها جيداً ثم ثبتها حول فتحة الرقبة.', 'Kragen verarbeiten', 'Kragen verstürzen, sauber ausbügeln und zwischen die Kragenstege am Halsausschnitt fassen.');
    } else if (state.garment === 'tshirt') {
      addStep('neckband', 'تركيب شريط الرقبة', 'أغلق شريط الرقبة كحلقة واطوِه طولياً ثم خِطه مع شد خفيف متوازن.', 'Halsbündchen annähen', 'Bündchen zum Ring schließen, längs falten und leicht gedehnt an den Ausschnitt nähen.');
    }
    if (state.garment === 'tshirt' || state.opts.dressSleeve !== 'sleeveless') {
      addStep('sleeves',
        state.opts.sleeveFinish === 'puff' ? 'زمّ وتركيب الأكمام المنفوخة' : 'تركيب الأكمام',
        state.opts.sleeveFinish === 'puff' ? 'اعمل غرزة زمّ واسعة أعلى رأس الكم واضبط الكشكشة ثم ركّب الكم في حردة الإبط.' : 'طابق علامة الكتف في الكم مع خط الكتف وخِط الكم في حردة الإبط ثم أغلق خطوط الجنب.',
        state.opts.sleeveFinish === 'puff' ? 'Puffärmel kräuseln & einsetzen' : 'Ärmel einsetzen',
        state.opts.sleeveFinish === 'puff' ? 'Armkugel mit langem Stich einreihen, gleichmäßig einkräuseln und ins Armloch einsetzen.' : 'Ärmel an den Passzeichen ins Armloch setzen, dann Ärmel- und Seitennaht in einem Zug schließen.');
      if (state.opts.sleeveFinish === 'cuffs') {
        addStep('cuffs', 'تركيب أساور الأكمام', 'أغلق الأسورة واطوِها ثم خِطها حول حافة الكم السفلية.', 'Manschetten annähen', 'Manschetten falten, an die Ärmelsäume nähen und Knopflöcher arbeiten.');
      }
    }
    if (state.garment === 'dress') {
      addStep('waist_join', 'وصل الصدر بالتنورة وتركيب السحاب', 'خِط خط الخصر بين الجزء العلوي والتنورة، ثم ركّب السحاب المخفي في منتصف الخلف.', 'Oberteil & Rock verbinden + Reißverschluss', 'Taillennaht schließen, Seitennähte nähen und nahtverdeckten Reißverschluss hinten einsetzen.');
    }
  } else if (state.garment === 'skirt') {
    addStep('skirt_seams', 'إغلاق الجوانب والسحاب / الفتحة', 'خِط الجوانب وركّب السحاب الخلفي (إن وجد) واترك فتحة الذيل عند العلامة.', 'Seitennähte & Reißverschluss', 'Seitennähte schließen, ggf. Reißverschluss einsetzen und Schlitzmarkierung beachten.');
    addStep('skirt_band', 'تركيب حزام الخصر', state.opts.waistband === 'elastic' ? 'أغلق الحزام وركّبه كقناة ثم أدخل الشريط المطاطي.' : 'ثبّت الحزام المقوّى بالفازلين على خط الخصر وأغلقه بزر أو خطاف.', 'Taillenbund ansetzen', state.opts.waistband === 'elastic' ? 'Bund als Tunnel annähen und Gummiband einziehen.' : 'Verstärkten Bund annähen, wenden und mit Knopf oder Haken schließen.');
  } else {
    addStep('pants_legs', 'خياطة أرجل البنطال وقوس الحجر', 'أغلق الخياطة الداخلية والخارجية لكل رجل مع مطابقة علامات الركبة، ثم خِط قوس الحجر.', 'Hosenbeine & Schrittnaht schließen', 'Innen- und Außennähte (Kniezeichen beachten) schließen, Beine ineinanderstecken und Schrittnaht nähen.');
    addStep('pants_band', 'السحاب وحزام البنطال', 'ركّب سحاب البنطال الأمامي ثم خِط حزام الخصر المقوّى وثبت الزر.', 'Reißverschluss & Bund', 'Reißverschluss einnähen, Hosenbund ansetzen und Knopfloch arbeiten.');
  }

  addStep('hem',
    state.opts.hemDetail === 'slit' ? 'تشطيب فتحة الذيل والثنية السفلية' : 'كوي وخياطة ثنية الذيل النهائية',
    `اثنِ الحافة السفلية بمقدار ${state.hemAllowance.toFixed(1)} سم واكوِ القطعة بالكامل كيّاً نهائياً.`,
    state.opts.hemDetail === 'slit' ? 'Schlitz & Saum fertigstellen' : 'Saum nähen & Abschlussbügeln',
    `Saum um ${state.hemAllowance.toFixed(1)} cm umschlagen, absteppen und das fertige Kleidungsstück ausbügeln.`);

  let doneCount = 0;
  const listEl = document.getElementById('sewingStepsList');
  if (listEl) {
    listEl.innerHTML = steps
      .map((s, idx) => {
        const key = `${state.garment}_${s.id}`;
        const checked = !!state.checkedSteps[key];
        if (checked) doneCount++;
        return `
          <li class="p-2.5 rounded-md border border-[var(--border)] bg-[var(--background)] flex items-start gap-2.5 cursor-pointer hover:border-[var(--primary)] transition-colors" data-step-key="${key}">
            <input type="checkbox" ${checked ? 'checked' : ''} class="mt-0.5 accent-[var(--primary)] shrink-0 pointer-events-none" />
            <div class="flex-1 min-w-0">
              <div class="font-semibold ${checked ? 'line-through text-[var(--muted-foreground)]' : 'text-[var(--foreground)]'}">${idx + 1}. ${escHtml(s.title)}</div>
              <p class="text-[var(--muted-foreground)] leading-relaxed mt-0.5">${escHtml(s.desc)}</p>
            </div>
          </li>
        `;
      })
      .join('');

    listEl.querySelectorAll('li').forEach((li) => {
      li.addEventListener('click', () => {
        const k = li.getAttribute('data-step-key');
        if (!k) return;
        state.checkedSteps[k] = !state.checkedSteps[k];
        renderGuideAndBom(state, currentNesting, currentLayout);
      });
    });
  }

  const progLbl = document.getElementById('stepsProgressLabel');
  const progBar = document.getElementById('stepsProgressBar');
  if (progLbl) progLbl.textContent = t.stepsDone(doneCount, steps.length);
  if (progBar) progBar.style.width = `${Math.round((doneCount / Math.max(1, steps.length)) * 100)}%`;
}

export function renderLiveBeamer(state: any, currentLayout: any) {
  if (!state.liveBeamer.open || !currentLayout) return;
  const lb = state.liveBeamer;
  const ov = document.getElementById('liveBeamerOverlay');
  const stage = document.getElementById('beamerStage');
  const svg = document.getElementById('beamerSvg');
  if (!ov || !stage || !svg) return;

  const rect = stage.getBoundingClientRect();
  const W = rect.width || 1200, H = rect.height || 800;
  const bg = lb.invert ? '#ffffff' : '#000000';
  const gridCol = lb.invert ? 'rgba(0,0,0,0.18)' : 'rgba(255,255,255,0.16)';
  let strokeCol = lb.color;
  if (lb.invert && strokeCol.toLowerCase() === '#ffffff') strokeCol = '#000000';
  if (!lb.invert && strokeCol.toLowerCase() === '#000000') strokeCol = '#ffffff';

  ov.style.background = bg;
  const calLbl = document.getElementById('beamerPxPerCm');
  if (calLbl) calLbl.textContent = `${lb.pxPerCm.toFixed(1)} px/cm`;

  const stepPx = lb.pxPerCm * 10;
  const parts: string[] = [];
  parts.push(`<rect x="0" y="0" width="${W}" height="${H}" fill="${bg}"/>`);
  parts.push('<g>');
  for (let x = 0; x < W; x += stepPx) parts.push(`<line x1="${x.toFixed(1)}" y1="0" x2="${x.toFixed(1)}" y2="${H}" stroke="${gridCol}" stroke-width="1"/>`);
  for (let y = 0; y < H; y += stepPx) parts.push(`<line x1="0" y1="${y.toFixed(1)}" x2="${W}" y2="${y.toFixed(1)}" stroke="${gridCol}" stroke-width="1"/>`);
  parts.push(`<rect x="20" y="20" width="${stepPx.toFixed(1)}" height="${stepPx.toFixed(1)}" fill="none" stroke="#facc15" stroke-width="2.5"/>`);
  parts.push(`<text x="${(20 + stepPx / 2).toFixed(1)}" y="${(20 + stepPx / 2 + 5).toFixed(1)}" text-anchor="middle" fill="#facc15" font-size="16" font-family="monospace" font-weight="700">10 × 10 cm</text>`);
  parts.push('</g>');

  const pieces = lb.pieceId === 'ALL'
    ? currentLayout.pieces
    : currentLayout.pieces.filter((p: any) => p.id === lb.pieceId);

  if (pieces.length) {
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const p of pieces) {
      const ox = lb.pieceId === 'ALL' ? p.x : 0;
      const oy = lb.pieceId === 'ALL' ? p.y : 0;
      if (ox < minX) minX = ox;
      if (oy < minY) minY = oy;
      if (ox + p.w > maxX) maxX = ox + p.w;
      if (oy + p.h > maxY) maxY = oy + p.h;
    }
    const cx = (minX + maxX) / 2, cy = (minY + maxY) / 2;
    const screenCx = W / 2 + lb.tx, screenCy = H / 2 + lb.ty;
    const scaleX = lb.mirror ? -lb.pxPerCm : lb.pxPerCm;

    parts.push(`<g transform="translate(${screenCx.toFixed(1)},${screenCy.toFixed(1)}) rotate(${lb.rot}) scale(${scaleX.toFixed(3)},${lb.pxPerCm.toFixed(3)}) translate(${(-cx).toFixed(2)},${(-cy).toFixed(2)})">`);
    for (const p of pieces) {
      const px = lb.pieceId === 'ALL' ? p.x : 0;
      const py = lb.pieceId === 'ALL' ? p.y : 0;
      parts.push(`<g transform="translate(${px.toFixed(2)},${py.toFixed(2)})">`);
      if (state.showSeam && (state.seamAllowance > 0 || state.hemAllowance > 0)) {
        parts.push(`<path d="${ptsToSvgPath(p.cutPts)}" fill="none" stroke="${strokeCol}" stroke-width="${(2.6 / lb.pxPerCm).toFixed(3)}" stroke-dasharray="1.4 0.8" opacity="0.85"/>`);
      }
      parts.push(`<path d="${ptsToSvgPath(p.sewPts)}" fill="none" stroke="${strokeCol}" stroke-width="${(3.2 / lb.pxPerCm).toFixed(3)}"/>`);
      for (const d of (p.darts || [])) {
        parts.push(`<polyline points="${d.map((pt: Pt) => pt.map((v) => v.toFixed(2)).join(',')).join(' ')}" fill="none" stroke="${strokeCol}" stroke-width="${(2.0 / lb.pxPerCm).toFixed(3)}" stroke-dasharray="1 0.6" opacity="0.85"/>`);
      }
      for (const n of (p.notches || [])) {
        parts.push(`<line x1="${n.p[0].toFixed(2)}" y1="${n.p[1].toFixed(2)}" x2="${(n.p[0] + n.dir[0] * 1.2).toFixed(2)}" y2="${(n.p[1] + n.dir[1] * 1.2).toFixed(2)}" stroke="${strokeCol}" stroke-width="${(2.4 / lb.pxPerCm).toFixed(3)}"/>`);
      }
      if (p.foldEdge) {
        const [f1, f2] = p.foldEdge;
        parts.push(`<line x1="${f1[0].toFixed(2)}" y1="${f1[1].toFixed(2)}" x2="${f2[0].toFixed(2)}" y2="${f2[1].toFixed(2)}" stroke="#facc15" stroke-width="${(3.0 / lb.pxPerCm).toFixed(3)}" stroke-dasharray="1.6 0.8"/>`);
      }
      if (p.grainline) {
        const [g1, g2] = p.grainline;
        parts.push(`<line x1="${g1[0].toFixed(2)}" y1="${g1[1].toFixed(2)}" x2="${g2[0].toFixed(2)}" y2="${g2[1].toFixed(2)}" stroke="${strokeCol}" stroke-width="${(1.8 / lb.pxPerCm).toFixed(3)}" opacity="0.7"/>`);
      }
      const txtScale = lb.mirror
        ? `transform="translate(${(p.w * 0.5).toFixed(2)},${(p.h * 0.42).toFixed(2)}) scale(-1,1)"`
        : `x="${(p.w * 0.5).toFixed(2)}" y="${(p.h * 0.42).toFixed(2)}"`;
      parts.push(`<text ${txtScale} text-anchor="middle" fill="${strokeCol}" font-size="2.2" font-weight="700">${escHtml(p.name)}</text>`);
      parts.push('</g>');
    }
    parts.push('</g>');
  }
  svg.innerHTML = parts.join('\n');
}

export function renderBusinessView(state: any, currentNesting: any, currentLayout: any) {
  const t = I18N[state.lang];
  const nest = currentNesting || computeNesting(state, currentLayout);
  const meters = parseFloat(nest.lengthMeters) || 1.5;
  const curSym = ({ EUR: '€', USD: '$', SAR: 'ر.س', AED: 'د.إ' } as any)[state.calc.currency] || '€';

  const fabricPrice = Math.max(0, Number(state.calc.fabricPrice) || 0);
  const notions = Math.max(0, Number(state.calc.notions) || 0);
  const hours = Math.max(0, Number(state.calc.hours) || 0);
  const hourly = Math.max(0, Number(state.calc.hourly) || 0);
  const overhead = Math.max(0, Number(state.calc.overhead) || 0);
  const margin = Math.max(0, Number(state.calc.margin) || 0);

  const matCost = meters * fabricPrice + notions;
  const labCost = hours * hourly;
  const subtotal = matCost + labCost;
  const overheadCost = subtotal * (overhead / 100);
  const selfCost = subtotal + overheadCost;
  const sellPrice = selfCost * (1 + margin / 100);
  const profit = sellPrice - selfCost;

  const fmt = (v: number) => `${v.toFixed(2)} ${curSym}`;
  const box = document.getElementById('calcBreakdown');
  if (box) {
    box.innerHTML = [
      { k: t.calcMatCost, v: fmt(matCost), sub: `${meters} m + ${notions} ${curSym}`, accent: false },
      { k: t.calcLabCost, v: fmt(labCost), sub: `${hours} h × ${hourly}`, accent: false },
      { k: t.calcSelfCost, v: fmt(selfCost), sub: `+${overhead}%`, accent: false },
      { k: t.calcSellPrice, v: fmt(sellPrice), sub: `${t.calcProfit}: ${fmt(profit)}`, accent: true },
    ]
      .map((card) => `
        <div class="p-3 rounded-lg border ${card.accent ? 'border-[var(--primary)] bg-[var(--primary)]/10' : 'border-[var(--border)] bg-[var(--background)]'} space-y-1">
          <div class="text-[var(--muted-foreground)]">${escHtml(card.k)}</div>
          <div class="text-sm font-bold font-mono ${card.accent ? 'text-[var(--primary)]' : 'text-[var(--foreground)]'}" dir="ltr">${card.v}</div>
          <div class="text-[11px] text-[var(--muted-foreground)] font-mono" dir="ltr">${card.sub}</div>
        </div>
      `)
      .join('');
  }

  const nameInp = document.getElementById('brandNameInput') as HTMLInputElement | null;
  const tagInp = document.getElementById('brandTagInput') as HTMLInputElement | null;
  if (nameInp && document.activeElement !== nameInp) nameInp.value = state.brand.name || '';
  if (tagInp && document.activeElement !== tagInp) tagInp.value = state.brand.tag || '';
  const logoBox = document.getElementById('brandLogoPreviewBox');
  const logoImg = document.getElementById('brandLogoPreview') as HTMLImageElement | null;
  if (logoBox && logoImg) {
    if (state.brand.logoDataUrl) {
      logoImg.src = state.brand.logoDataUrl;
      logoBox.classList.remove('hidden');
    } else {
      logoBox.classList.add('hidden');
    }
  }
}
