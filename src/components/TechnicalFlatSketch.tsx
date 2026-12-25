import React from 'react';
import { ExtractedPatternPlan } from '../studio/photoPattern';

interface TechnicalFlatSketchProps {
  plan: ExtractedPatternPlan;
  lang?: 'ar' | 'de';
}

/**
 * Crisp black-and-white CAD technical flat sketch (Front & Back)
 * dynamically driven by ExtractedPatternPlan and live tailor-check toggles.
 */
export function TechnicalFlatSketch({ plan, lang = 'ar' }: TechnicalFlatSketchProps) {
  const p = plan as any;

  const category = String(plan.category || plan.baseGarment || 'dress');
  const isPants = category === 'pants' || plan.baseGarment === 'pants';
  const isSkirt = category === 'skirt' || plan.baseGarment === 'skirt';
  const isDressLike =
    category === 'dress' ||
    category === 'abaya' ||
    plan.baseGarment === 'dress' ||
    plan.baseGarment === 'abaya' ||
    Boolean(p.isCorsetGown);
  const isOuterwear = category === 'jacket' || category === 'coat' || category === 'vest' || category === 'hoodie';

  const skirtStyle = String(p.skirtStyle || 'aline');
  const neckline = String(p.neckline || 'crew');
  const collarType = String(p.collarType || 'none');
  const sleeveType = String(plan.sleeveType || 'setIn');
  const sleeveDetail = String(p.sleeveStyleDetail || 'standard');
  const closure = String(plan.closure || 'pullover');
  const backClosure = String(p.backClosureType || (isDressLike ? 'invisible_zipper' : 'none'));
  const shapingType = String(p.shapingType || '');
  const pleatCount = Math.max(0, Math.min(10, Number(p.pleatCount || 0)));
  const gatherRatio = Number(p.gatherRatio || 1);
  const slitLengthCm = Number(p.slitLengthCm || 0);
  const slitPosition = String(p.slitPosition || 'back');
  const isCorsetGown = Boolean(p.isCorsetGown || p.bodiceStyle === 'corset');
  const corsetPanels = Number(p.corsetPanels || 8);
  const skirtLayers: any[] = Array.isArray(p.skirtLayers) ? p.skirtLayers : [];
  const skirtTiers = Number(p.skirtTiers || 0);
  const stretchPercent = Number(p.stretchPercent || 0);
  const isHighStretch = plan.fabric === 'jersey' || plan.fabric === 'rib_stretch' || stretchPercent >= 25;

  const lengthCm = Math.max(35, Math.min(155, Number(plan.lengthCm || (isDressLike ? 115 : isSkirt ? 65 : isPants ? 100 : 64))));

  // Ink palette (pure B&W technical drawing)
  const INK = '#111827';
  const SEAM = '#334155';
  const STITCH = '#64748b';
  const FILL = '#ffffff';
  const SHADOW = '#f1f5f9';

  // Helper to render pants (Front & Back)
  const renderPants = (cx: number, isBack: boolean) => {
    const topY = 44;
    const wbH = Math.max(7, Math.min(14, Number(p.waistbandWidthCm || 4) * 1.6));
    const waistW = plan.fit === 'oversized' ? 32 : 28;
    const hipW = plan.fit === 'oversized' ? 40 : 35;
    const crotchY = p.waistPosition === 'high' ? 106 : p.waistPosition === 'low' ? 92 : 99;
    const hemY = Math.min(228, Math.max(150, topY + (lengthCm / 108) * 176));
    const legW = plan.pantsFit === 'wide' ? 22 : plan.pantsFit === 'slim' ? 12 : 16;
    const gap = 3;

    const outerPath = `
      M ${cx - waistW} ${topY}
      L ${cx + waistW} ${topY}
      Q ${cx + hipW} ${topY + 26} ${cx + hipW - 2} ${crotchY}
      L ${cx + gap + legW * 2} ${hemY}
      L ${cx + gap} ${hemY}
      L ${cx} ${crotchY + 4}
      L ${cx - gap} ${hemY}
      L ${cx - gap - legW * 2} ${hemY}
      L ${cx - hipW + 2} ${crotchY}
      Q ${cx - hipW} ${topY + 26} ${cx - waistW} ${topY} Z
    `;

    return (
      <g>
        <path d={outerPath} fill={FILL} stroke={INK} strokeWidth="1.5" strokeLinejoin="round" />
        {/* Waistband */}
        <line x1={cx - waistW - 0.5} y1={topY + wbH} x2={cx + waistW + 0.5} y2={topY + wbH} stroke={INK} strokeWidth="1.1" />
        {/* Belt loops / Belt */}
        {plan.hasBelt && (
          <g>
            <rect x={cx - waistW - 1} y={topY + 1} width={waistW * 2 + 2} height={wbH - 2} fill={SHADOW} stroke={INK} strokeWidth="1" />
            {!isBack && <rect x={cx - 4} y={topY} width={8} height={wbH} fill={FILL} stroke={INK} strokeWidth="1.2" />}
          </g>
        )}
        {/* Center seam / fly */}
        <line x1={cx} y1={topY + wbH} x2={cx} y2={crotchY + 4} stroke={INK} strokeWidth="1.1" />
        {!isBack && (
          <>
            <path d={`M ${cx} ${topY + wbH} L ${cx + 6} ${topY + wbH} L ${cx + 6} ${crotchY - 12} Q ${cx + 6} ${crotchY - 6} ${cx} ${crotchY - 6}`} fill="none" stroke={STITCH} strokeWidth="0.85" strokeDasharray="2.5 1.8" />
            <circle cx={cx} cy={topY + wbH / 2} r="2" fill={FILL} stroke={INK} strokeWidth="1" />
          </>
        )}
        {/* Back yoke */}
        {isBack && plan.hasBackYoke && (
          <path d={`M ${cx - waistW - 2} ${topY + wbH + 9} L ${cx} ${topY + wbH + 15} L ${cx + waistW + 2} ${topY + wbH + 9}`} fill="none" stroke={SEAM} strokeWidth="1" />
        )}
        {/* Pleats or Darts */}
        {!isBack && (shapingType === 'pleats' || p.pantsStyle === 'pleated_pants') ? (
          <>
            {[-1, 1].map((side) => (
              <g key={side}>
                <line x1={cx + side * 12} y1={topY + wbH} x2={cx + side * 13} y2={topY + wbH + 26} stroke={SEAM} strokeWidth="1" />
                <line x1={cx + side * 17} y1={topY + wbH} x2={cx + side * 18} y2={topY + wbH + 20} stroke={STITCH} strokeWidth="0.8" strokeDasharray="2 2" />
              </g>
            ))}
          </>
        ) : (
          !isHighStretch &&
          [-1, 1].map((side) => (
            <path
              key={side}
              d={`M ${cx + side * 13} ${topY + wbH} L ${cx + side * 14.5} ${topY + wbH + (isBack ? 24 : 18)} L ${cx + side * 16} ${topY + wbH}`}
              fill="none"
              stroke={SEAM}
              strokeWidth="0.9"
            />
          ))
        )}
        {/* Pockets */}
        {plan.hasHipPocket && !isBack && (
          <>
            <path d={`M ${cx - waistW + 3} ${topY + wbH} Q ${cx - waistW + 2} ${topY + wbH + 18} ${cx - hipW + 3} ${topY + wbH + 25}`} fill="none" stroke={INK} strokeWidth="1" />
            <path d={`M ${cx + waistW - 3} ${topY + wbH} Q ${cx + waistW - 2} ${topY + wbH + 18} ${cx + hipW - 3} ${topY + wbH + 25}`} fill="none" stroke={INK} strokeWidth="1" />
          </>
        )}
        {plan.hasHipPocket && isBack && (
          <>
            <rect x={cx - 24} y={topY + wbH + 16} width={15} height={14} rx="1" fill="none" stroke={INK} strokeWidth="1" />
            <rect x={cx + 9} y={topY + wbH + 16} width={15} height={14} rx="1" fill="none" stroke={INK} strokeWidth="1" />
          </>
        )}
        {/* Hem topstitch */}
        <line x1={cx - gap - legW * 2} y1={hemY - 5} x2={cx - gap} y2={hemY - 5} stroke={STITCH} strokeWidth="0.8" strokeDasharray="2.5 2" />
        <line x1={cx + gap} y1={hemY - 5} x2={cx + gap + legW * 2} y2={hemY - 5} stroke={STITCH} strokeWidth="0.8" strokeDasharray="2.5 2" />
      </g>
    );
  };

  // Helper to render standalone skirt (Front & Back)
  const renderSkirt = (cx: number, isBack: boolean) => {
    const topY = 52;
    const wbH = Math.max(7, Math.min(14, Number(p.waistbandWidthCm || 4) * 1.6));
    const waistW = 28;
    const hipW = 37;
    const hemY = Math.min(226, Math.max(132, topY + (lengthCm / 100) * 168));
    const hemW =
      skirtStyle === 'pencil'
        ? 31
        : skirtStyle === 'mermaid'
        ? 54
        : skirtStyle === 'circle' || skirtStyle === 'flared'
        ? 60
        : skirtStyle === 'aline' || skirtStyle === 'pleated' || skirtStyle === 'gathered'
        ? 52
        : 38;

    const hipY = topY + 34;
    const kneeY = topY + (hemY - topY) * 0.68;

    const outline =
      skirtStyle === 'mermaid'
        ? `M ${cx - waistW} ${topY} L ${cx + waistW} ${topY} Q ${cx + hipW} ${hipY} ${cx + 30} ${kneeY} L ${cx + hemW} ${hemY} Q ${cx} ${hemY + 6} ${cx - hemW} ${hemY} L ${cx - 30} ${kneeY} Q ${cx - hipW} ${hipY} ${cx - waistW} ${topY} Z`
        : `M ${cx - waistW} ${topY} L ${cx + waistW} ${topY} Q ${cx + hipW} ${hipY} ${cx + hemW} ${hemY} Q ${cx} ${hemY + 5} ${cx - hemW} ${hemY} Q ${cx - hipW} ${hipY} ${cx - waistW} ${topY} Z`;

    const hasSlitHere =
      (slitLengthCm > 0 && ((isBack && slitPosition === 'back') || (!isBack && slitPosition !== 'back'))) ||
      (isBack && skirtStyle === 'pencil');

    return (
      <g>
        <path d={outline} fill={FILL} stroke={INK} strokeWidth="1.5" strokeLinejoin="round" />
        {/* Waistband */}
        <line x1={cx - waistW - 0.5} y1={topY + wbH} x2={cx + waistW + 0.5} y2={topY + wbH} stroke={INK} strokeWidth="1.1" />
        {plan.hasBelt && (
          <rect x={cx - waistW - 1} y={topY + 1} width={waistW * 2 + 2} height={wbH - 2} fill={SHADOW} stroke={INK} strokeWidth="1" />
        )}
        {/* Shaping: Pleats / Gathers / Darts */}
        {skirtStyle === 'pleated' || shapingType === 'pleats' ? (
          Array.from({ length: Math.max(4, Math.min(8, pleatCount || 6)) }).map((_, i, arr) => {
            const t = (i + 1) / (arr.length + 1);
            const xTop = cx - waistW + t * waistW * 2;
            const xBot = cx - hemW + t * hemW * 2;
            return <line key={i} x1={xTop} y1={topY + wbH} x2={xBot} y2={hemY + 2} stroke={SEAM} strokeWidth="0.9" />;
          })
        ) : skirtStyle === 'gathered' || shapingType === 'gathers' || gatherRatio > 1.2 ? (
          Array.from({ length: 9 }).map((_, i) => {
            const x = cx - waistW + 5 + i * ((waistW * 2 - 10) / 8);
            return (
              <path
                key={i}
                d={`M ${x} ${topY + wbH} Q ${x + (i % 2 === 0 ? 2 : -2)} ${topY + wbH + 14} ${x + (i - 4) * 1.8} ${topY + wbH + 34}`}
                fill="none"
                stroke={STITCH}
                strokeWidth="0.85"
              />
            );
          })
        ) : (
          !isHighStretch &&
          [-1, 1].map((side) => (
            <path
              key={side}
              d={`M ${cx + side * 12} ${topY + wbH} L ${cx + side * 13.5} ${topY + wbH + 26} L ${cx + side * 15} ${topY + wbH}`}
              fill="none"
              stroke={SEAM}
              strokeWidth="0.95"
            />
          ))
        )}
        {/* Back center seam & invisible zipper */}
        {isBack && (
          <>
            <line x1={cx} y1={topY + wbH} x2={cx} y2={hemY + 3} stroke={SEAM} strokeWidth="0.95" />
            <line x1={cx} y1={topY + wbH} x2={cx} y2={topY + wbH + 34} stroke={INK} strokeWidth="1.2" strokeDasharray="2 1.5" />
          </>
        )}
        {/* Hip pockets */}
        {plan.hasHipPocket && !isBack && (
          <>
            <path d={`M ${cx - waistW + 4} ${topY + wbH + 2} Q ${cx - waistW + 2} ${topY + wbH + 20} ${cx - hipW + 5} ${topY + wbH + 28}`} fill="none" stroke={INK} strokeWidth="1" />
            <path d={`M ${cx + waistW - 4} ${topY + wbH + 2} Q ${cx + waistW - 2} ${topY + wbH + 20} ${cx + hipW - 5} ${topY + wbH + 28}`} fill="none" stroke={INK} strokeWidth="1" />
          </>
        )}
        {/* Slit / Vent */}
        {hasSlitHere && (
          <path
            d={
              !isBack && slitPosition === 'side'
                ? `M ${cx + hemW - 4} ${hemY} L ${cx + hemW - 7} ${hemY - 30}`
                : `M ${cx} ${hemY + 4} L ${cx - 3} ${hemY - 28} L ${cx + 3} ${hemY + 4}`
            }
            fill={FILL}
            stroke={INK}
            strokeWidth="1.1"
          />
        )}
        {/* Hem stitch */}
        <path d={`M ${cx - hemW + 2} ${hemY - 5} Q ${cx} ${hemY} ${cx + hemW - 2} ${hemY - 5}`} fill="none" stroke={STITCH} strokeWidth="0.8" strokeDasharray="2.5 2" />
      </g>
    );
  };

  // Helper to render upper / full-body garments (Dress, Jacket, Coat, Shirt, T-Shirt, Abaya, Hoodie, Vest)
  const renderUpperOrDress = (cx: number, isBack: boolean) => {
    const neckY = 42;
    const shoulderY = 50;
    const shoulderW = plan.fit === 'oversized' ? 38 : 33;
    const neckW = neckline === 'boat' || neckline === 'off_shoulder' ? 22 : neckline === 'square' ? 17 : 14;
    const armholeY = 86;
    const waistY =
      p.waistPosition === 'empire'
        ? 98
        : p.waistPosition === 'high'
        ? 108
        : p.waistPosition === 'low'
        ? 124
        : 115;

    const waistW =
      plan.fit === 'oversized' || category === 'abaya' || category === 'hoodie'
        ? 34
        : plan.fit === 'slim' || isCorsetGown
        ? 23
        : 27;

    const hemY = isDressLike
      ? Math.min(232, Math.max(152, neckY + (lengthCm / 140) * 184))
      : Math.min(210, Math.max(126, neckY + (lengthCm / 95) * 124));

    const hemW = isDressLike
      ? skirtStyle === 'pencil'
        ? 30
        : skirtStyle === 'mermaid'
        ? 54
        : skirtStyle === 'circle' || skirtStyle === 'flared'
        ? 60
        : skirtStyle === 'aline' || skirtStyle === 'pleated' || skirtStyle === 'gathered' || category === 'abaya'
        ? 50
        : 36
      : plan.fit === 'oversized'
      ? 36
      : isOuterwear
      ? 33
      : 30;

    // Neckline curve
    const frontNeckD = Math.max(10, Math.min(34, Number(p.necklineDepthCm || (neckline === 'vneck' ? 22 : neckline === 'sweetheart' ? 20 : 12)) * 1.1));
    const backNeckD = Math.max(5, Math.min(26, Number(p.backNeckDepthCm || 7) * 1.0));

    const neckPath = isBack
      ? `M ${cx - neckW} ${neckY} Q ${cx} ${neckY + backNeckD} ${cx + neckW} ${neckY}`
      : neckline === 'vneck'
      ? `M ${cx - neckW} ${neckY} L ${cx} ${neckY + frontNeckD} L ${cx + neckW} ${neckY}`
      : neckline === 'square'
      ? `M ${cx - neckW} ${neckY} L ${cx - neckW} ${neckY + frontNeckD * 0.78} L ${cx + neckW} ${neckY + frontNeckD * 0.78} L ${cx + neckW} ${neckY}`
      : neckline === 'sweetheart'
      ? `M ${cx - neckW} ${neckY + 8} Q ${cx - neckW * 0.45} ${neckY + 1} ${cx} ${neckY + frontNeckD * 0.75} Q ${cx + neckW * 0.45} ${neckY + 1} ${cx + neckW} ${neckY + 8}`
      : neckline === 'halter'
      ? `M ${cx - 10} ${neckY - 2} L ${cx + 10} ${neckY - 2}`
      : `M ${cx - neckW} ${neckY} Q ${cx} ${neckY + frontNeckD} ${cx + neckW} ${neckY}`;

    // Torso + Skirt silhouette
    const kneeY = waistY + (hemY - waistY) * 0.62;
    const bodyPath =
      isDressLike && skirtStyle === 'mermaid'
        ? `
          M ${cx - neckW} ${neckY}
          L ${cx - shoulderW} ${shoulderY}
          Q ${cx - shoulderW + 4} ${armholeY - 8} ${cx - 31} ${armholeY}
          L ${cx - waistW} ${waistY}
          Q ${cx - 35} ${waistY + 22} ${cx - 28} ${kneeY}
          L ${cx - hemW} ${hemY}
          Q ${cx} ${hemY + (isBack && Number(p.backTrainCm || 0) > 0 ? 12 : 5)} ${cx + hemW} ${hemY}
          L ${cx + 28} ${kneeY}
          Q ${cx + 35} ${waistY + 22} ${cx + waistW} ${waistY}
          L ${cx + 31} ${armholeY}
          Q ${cx + shoulderW - 4} ${armholeY - 8} ${cx + shoulderW} ${shoulderY}
          L ${cx + neckW} ${neckY}
        `
        : `
          M ${cx - neckW} ${neckY}
          L ${cx - shoulderW} ${shoulderY}
          Q ${cx - shoulderW + 4} ${armholeY - 8} ${cx - 31} ${armholeY}
          L ${cx - waistW} ${waistY}
          Q ${cx - Math.max(waistW, (waistW + hemW) / 2)} ${(waistY + hemY) / 2} ${cx - hemW} ${hemY}
          Q ${cx} ${hemY + (isBack && Number(p.backTrainCm || 0) > 0 ? 12 : 4)} ${cx + hemW} ${hemY}
          Q ${cx + Math.max(waistW, (waistW + hemW) / 2)} ${(waistY + hemY) / 2} ${cx + waistW} ${waistY}
          L ${cx + 31} ${armholeY}
          Q ${cx + shoulderW - 4} ${armholeY - 8} ${cx + shoulderW} ${shoulderY}
          L ${cx + neckW} ${neckY}
        `;
    const finalBodyPath = bodyPath;

    // Sleeves
    const renderSleeves = () => {
      if (sleeveType === 'sleeveless') return null;
      const slLen = sleeveType === 'short' ? 32 : sleeveType === 'threequarter' ? 68 : 96;
      const slAngleX = sleeveType === 'short' ? 18 : 26;
      const cuffW = sleeveDetail === 'bell' ? 17 : sleeveDetail === 'puff' ? 11 : 10;
      const capBulge = sleeveDetail === 'puff' ? 9 : 2;

      return (
        <g>
          {[-1, 1].map((side) => {
            const sx = cx + side * shoulderW;
            const ax = cx + side * 31;
            const ex = sx + side * slAngleX;
            const ey = shoulderY + slLen;
            const ix = ex - side * cuffW;
            const iy = ey + 4;
            return (
              <g key={side}>
                <path
                  d={`M ${sx} ${shoulderY} Q ${sx + side * (slAngleX * 0.45 + capBulge)} ${shoulderY + slLen * 0.35} ${ex} ${ey} L ${ix} ${iy} L ${ax} ${armholeY} Z`}
                  fill={FILL}
                  stroke={INK}
                  strokeWidth="1.45"
                  strokeLinejoin="round"
                />
                {/* Raglan seam */}
                {sleeveDetail === 'raglan' && (
                  <line x1={cx + side * neckW} y1={neckY + 2} x2={ax} y2={armholeY} stroke={SEAM} strokeWidth="1" />
                )}
                {/* Two-piece tailored sleeve seam */}
                {sleeveType === 'twoPiece' && (
                  <line
                    x1={sx + side * 6}
                    y1={shoulderY + 12}
                    x2={(ex + ix) / 2}
                    y2={(ey + iy) / 2}
                    stroke={STITCH}
                    strokeWidth="0.8"
                    strokeDasharray="2.5 2"
                  />
                )}
                {/* Cuff */}
                {plan.hasCuff && sleeveType !== 'short' && (
                  <line
                    x1={ex - side * 2}
                    y1={ey - 9}
                    x2={ix - side * 1}
                    y2={iy - 9}
                    stroke={INK}
                    strokeWidth="1.1"
                  />
                )}
              </g>
            );
          })}
        </g>
      );
    };

    // Collar / Hood
    const renderCollar = () => {
      if (collarType === 'none') return null;
      if (collarType === 'hood') {
        return isBack ? (
          <path
            d={`M ${cx - neckW - 2} ${neckY + 2} Q ${cx - 26} ${neckY + 28} ${cx} ${neckY + 34} Q ${cx + 26} ${neckY + 28} ${cx + neckW + 2} ${neckY + 2} Q ${cx} ${neckY - 12} ${cx - neckW - 2} ${neckY + 2} Z`}
            fill={SHADOW}
            stroke={INK}
            strokeWidth="1.2"
          />
        ) : (
          <path
            d={`M ${cx - neckW - 3} ${neckY + 2} Q ${cx - 20} ${neckY - 14} ${cx} ${neckY - 16} Q ${cx + 20} ${neckY - 14} ${cx + neckW + 3} ${neckY + 2}`}
            fill={SHADOW}
            stroke={INK}
            strokeWidth="1.2"
          />
        );
      }
      if (collarType === 'lapel' || collarType === 'shawl') {
        if (isBack) {
          return (
            <path
              d={`M ${cx - neckW - 2} ${neckY + 1} Q ${cx} ${neckY - 7} ${cx + neckW + 2} ${neckY + 1} L ${cx + neckW} ${neckY + 9} Q ${cx} ${neckY + 5} ${cx - neckW} ${neckY + 9} Z`}
              fill={FILL}
              stroke={INK}
              strokeWidth="1.2"
            />
          );
        }
        const lapelBottomY = waistY - 14;
        return (
          <g>
            <path
              d={`M ${cx - neckW} ${neckY} L ${cx - neckW - 8} ${neckY + 16} L ${cx - neckW - 2} ${neckY + 20} L ${cx - neckW - 7} ${neckY + 26} L ${cx} ${lapelBottomY} L ${cx - neckW} ${neckY} Z`}
              fill={FILL}
              stroke={INK}
              strokeWidth="1.2"
              strokeLinejoin="round"
            />
            <path
              d={`M ${cx + neckW} ${neckY} L ${cx + neckW + 8} ${neckY + 16} L ${cx + neckW + 2} ${neckY + 20} L ${cx + neckW + 7} ${neckY + 26} L ${cx} ${lapelBottomY} L ${cx + neckW} ${neckY} Z`}
              fill={FILL}
              stroke={INK}
              strokeWidth="1.2"
              strokeLinejoin="round"
            />
          </g>
        );
      }
      if (collarType === 'shirt' || collarType === 'peter_pan' || collarType === 'sailor') {
        return isBack ? (
          <path
            d={`M ${cx - neckW - 2} ${neckY} L ${cx + neckW + 2} ${neckY} L ${cx + neckW + 4} ${neckY + 11} Q ${cx} ${neckY + 14} ${cx - neckW - 4} ${neckY + 11} Z`}
            fill={FILL}
            stroke={INK}
            strokeWidth="1.2"
          />
        ) : (
          <g>
            <path d={`M ${cx - neckW} ${neckY} L ${cx - neckW - 6} ${neckY + 14} L ${cx - 2} ${neckY + 9} Z`} fill={FILL} stroke={INK} strokeWidth="1.2" />
            <path d={`M ${cx + neckW} ${neckY} L ${cx + neckW + 6} ${neckY + 14} L ${cx + 2} ${neckY + 9} Z`} fill={FILL} stroke={INK} strokeWidth="1.2" />
          </g>
        );
      }
      // Stand collar
      return (
        <path
          d={`M ${cx - neckW} ${neckY} L ${cx - neckW + 1} ${neckY - 7} Q ${cx} ${neckY - 10} ${cx + neckW - 1} ${neckY - 7} L ${cx + neckW} ${neckY}`}
          fill={FILL}
          stroke={INK}
          strokeWidth="1.2"
        />
      );
    };

    const hasSlitHere =
      (slitLengthCm > 0 && ((isBack && slitPosition === 'back') || (!isBack && slitPosition !== 'back'))) ||
      (isBack && isDressLike && skirtStyle === 'pencil');

    return (
      <g>
        {renderSleeves()}
        {/* Main body */}
        <path d={finalBodyPath} fill={FILL} stroke={INK} strokeWidth="1.5" strokeLinejoin="round" />
        {/* Neckline opening */}
        <path d={neckPath} fill={FILL} stroke={INK} strokeWidth="1.4" />
        {renderCollar()}

        {/* Waist seam on dresses/corset gowns */}
        {(isDressLike || isCorsetGown) && (
          <line x1={cx - waistW} y1={waistY} x2={cx + waistW} y2={waistY} stroke={SEAM} strokeWidth="1" />
        )}

        {/* Corset panels (6/8/10) OR Princess seams */}
        {isCorsetGown ? (
          Array.from({ length: Math.max(2, Math.floor(corsetPanels / 2) - 1) }).map((_, i, arr) => {
            const offset = ((i + 1) / (arr.length + 1)) * (waistW - 3);
            return (
              <g key={i}>
                <line x1={cx - offset} y1={neckY + 14} x2={cx - offset * 0.85} y2={waistY} stroke={SEAM} strokeWidth="0.9" strokeDasharray={p.hasBoningChannels ? '3 1.5' : undefined} />
                <line x1={cx + offset} y1={neckY + 14} x2={cx + offset * 0.85} y2={waistY} stroke={SEAM} strokeWidth="0.9" strokeDasharray={p.hasBoningChannels ? '3 1.5' : undefined} />
              </g>
            );
          })
        ) : plan.hasPrincessSeam ? (
          [-1, 1].map((side) => (
            <path
              key={side}
              d={`M ${cx + side * 24} ${shoulderY + 18} Q ${cx + side * 14} ${armholeY + 10} ${cx + side * 14} ${waistY} L ${cx + side * (isDressLike ? 20 : 15)} ${hemY}`}
              fill="none"
              stroke={SEAM}
              strokeWidth="0.95"
            />
          ))
        ) : (
          !isHighStretch &&
          plan.fit !== 'oversized' &&
          category !== 'hoodie' &&
          category !== 'abaya' &&
          [-1, 1].map((side) => (
            <path
              key={side}
              d={`M ${cx + side * 13} ${waistY - 18} L ${cx + side * 11.5} ${waistY} L ${cx + side * 13} ${waistY + 16} L ${cx + side * 14.5} ${waistY} Z`}
              fill="none"
              stroke={SEAM}
              strokeWidth="0.85"
            />
          ))
        )}

        {/* Front Closure: Zipper / Buttons / Open */}
        {!isBack && closure === 'zipper' && (
          <g>
            <line x1={cx} y1={neckY + (collarType === 'lapel' ? 28 : 10)} x2={cx} y2={hemY + 2} stroke={INK} strokeWidth="1.1" />
            <line x1={cx} y1={neckY + (collarType === 'lapel' ? 28 : 10)} x2={cx} y2={hemY + 2} stroke={STITCH} strokeWidth="2.4" strokeDasharray="1.2 2.2" />
          </g>
        )}
        {!isBack && closure === 'buttons' && (
          <g>
            <line x1={cx} y1={neckY + (collarType === 'lapel' ? 32 : 10)} x2={cx} y2={hemY + 2} stroke={INK} strokeWidth="1.05" />
            {Array.from({ length: Math.max(3, Math.min(8, plan.buttonCount || 5)) }).map((_, i, arr) => {
              const startY = neckY + (collarType === 'lapel' ? 40 : 18);
              const endY = Math.min(hemY - 12, waistY + (isDressLike ? 35 : 28));
              const by = startY + (i / Math.max(1, arr.length - 1)) * Math.max(24, endY - startY);
              return plan.isDoubleBreasted ? (
                <g key={i}>
                  <circle cx={cx - 7} cy={by} r="1.9" fill={FILL} stroke={INK} strokeWidth="1" />
                  <circle cx={cx + 7} cy={by} r="1.9" fill={FILL} stroke={INK} strokeWidth="1" />
                </g>
              ) : (
                <circle key={i} cx={cx} cy={by} r="1.9" fill={FILL} stroke={INK} strokeWidth="1" />
              );
            })}
          </g>
        )}
        {!isBack && closure === 'open' && (
          <line x1={cx} y1={neckY + 12} x2={cx} y2={hemY + 2} stroke={INK} strokeWidth="1.15" />
        )}

        {/* Back Yoke */}
        {isBack && plan.hasBackYoke && (
          <line x1={cx - 32} y1={shoulderY + 18} x2={cx + 32} y2={shoulderY + 18} stroke={SEAM} strokeWidth="1" />
        )}

        {/* Back Closure (Lacing / Invisible Zip / Bridal Buttons) */}
        {isBack && (isCorsetGown || backClosure === 'lacing') && backClosure === 'lacing' ? (
          <g>
            <rect x={cx - 6} y={neckY + 14} width={12} height={waistY - neckY - 14} fill={SHADOW} stroke={INK} strokeWidth="0.9" />
            {Array.from({ length: 5 }).map((_, i) => {
              const y1 = neckY + 18 + i * 10;
              return (
                <g key={i}>
                  <line x1={cx - 5} y1={y1} x2={cx + 5} y2={y1 + 8} stroke={INK} strokeWidth="0.9" />
                  <line x1={cx + 5} y1={y1} x2={cx - 5} y2={y1 + 8} stroke={INK} strokeWidth="0.9" />
                </g>
              );
            })}
          </g>
        ) : isBack && (backClosure === 'invisible_zipper' || isDressLike) ? (
          <g>
            <line x1={cx} y1={neckY + backNeckD} x2={cx} y2={hemY + 2} stroke={SEAM} strokeWidth="0.9" />
            <line x1={cx} y1={neckY + backNeckD} x2={cx} y2={waistY + 18} stroke={INK} strokeWidth="1.2" strokeDasharray="2 1.5" />
          </g>
        ) : null}

        {/* Skirt Pleats / Gathers / Tiers / Layers on dresses */}
        {isDressLike && (skirtStyle === 'pleated' || shapingType === 'pleats') && (
          Array.from({ length: Math.max(4, Math.min(8, pleatCount || 6)) }).map((_, i, arr) => {
            const t = (i + 1) / (arr.length + 1);
            const xTop = cx - waistW + t * waistW * 2;
            const xBot = cx - hemW + t * hemW * 2;
            return <line key={i} x1={xTop} y1={waistY} x2={xBot} y2={hemY + 2} stroke={SEAM} strokeWidth="0.85" />;
          })
        )}
        {isDressLike && (skirtStyle === 'gathered' || shapingType === 'gathers' || gatherRatio > 1.2) && (
          Array.from({ length: 7 }).map((_, i) => {
            const x = cx - waistW + 5 + i * ((waistW * 2 - 10) / 6);
            return (
              <path
                key={i}
                d={`M ${x} ${waistY} Q ${x + (i % 2 === 0 ? 2 : -2)} ${waistY + 16} ${x + (i - 3) * 2.2} ${waistY + 34}`}
                fill="none"
                stroke={STITCH}
                strokeWidth="0.85"
              />
            );
          })
        )}
        {isDressLike && skirtTiers > 1 && (
          Array.from({ length: Math.min(3, skirtTiers - 1) }).map((_, i) => {
            const ty = waistY + ((i + 1) / skirtTiers) * (hemY - waistY);
            const tw = waistW + ((i + 1) / skirtTiers) * (hemW - waistW);
            return <line key={i} x1={cx - tw} y1={ty} x2={cx + tw} y2={ty} stroke={SEAM} strokeWidth="0.9" strokeDasharray="3 2" />;
          })
        )}
        {isDressLike && skirtLayers.length > 1 && (
          <path
            d={`M ${cx - hemW + 4} ${hemY - 7} Q ${cx} ${hemY - 2} ${cx + hemW - 4} ${hemY - 7}`}
            fill="none"
            stroke={STITCH}
            strokeWidth="0.9"
            strokeDasharray="3 2"
          />
        )}

        {/* Pockets (Front only) */}
        {!isBack && plan.hasChestPocket && (
          <g>
            <rect x={cx + 9} y={armholeY - 12} width={11} height={12} rx="1" fill={FILL} stroke={INK} strokeWidth="1" />
            {plan.hasPocketFlap && (
              <path d={`M ${cx + 9} ${armholeY - 12} L ${cx + 20} ${armholeY - 12} L ${cx + 14.5} ${armholeY - 8} Z`} fill={SHADOW} stroke={INK} strokeWidth="0.9" />
            )}
          </g>
        )}
        {!isBack && plan.hasHipPocket && (
          category === 'hoodie' ? (
            <path
              d={`M ${cx - 16} ${hemY - 26} L ${cx + 16} ${hemY - 26} L ${cx + 22} ${hemY - 8} L ${cx - 22} ${hemY - 8} Z`}
              fill={FILL}
              stroke={INK}
              strokeWidth="1.05"
            />
          ) : (
            [-1, 1].map((side) => (
              <g key={side}>
                <rect
                  x={side < 0 ? cx - 23 : cx + 10}
                  y={waistY + 12}
                  width={13}
                  height={14}
                  rx="1"
                  fill={FILL}
                  stroke={INK}
                  strokeWidth="1"
                />
                {plan.hasPocketFlap && (
                  <line
                    x1={side < 0 ? cx - 23 : cx + 10}
                    y1={waistY + 16}
                    x2={side < 0 ? cx - 10 : cx + 23}
                    y2={waistY + 16}
                    stroke={INK}
                    strokeWidth="1"
                  />
                )}
              </g>
            ))
          )
        )}

        {/* Belt */}
        {plan.hasBelt && (
          <g>
            <rect x={cx - waistW - 1} y={waistY - 3.5} width={waistW * 2 + 2} height={7} fill={SHADOW} stroke={INK} strokeWidth="1.1" />
            {!isBack && <rect x={cx - 4} y={waistY - 4.5} width={8} height={9} fill={FILL} stroke={INK} strokeWidth="1.2" />}
          </g>
        )}

        {/* Hem Band */}
        {plan.hasHemBand && (
          <line x1={cx - hemW + 1} y1={hemY - 9} x2={cx + hemW - 1} y2={hemY - 9} stroke={INK} strokeWidth="1.1" />
        )}

        {/* Slit */}
        {hasSlitHere && isDressLike && (
          <path
            d={
              !isBack && slitPosition === 'side'
                ? `M ${cx + hemW - 4} ${hemY} L ${cx + hemW - 8} ${hemY - 34}`
                : `M ${cx} ${hemY + 4} L ${cx - 3.5} ${hemY - 30} L ${cx + 3.5} ${hemY + 4}`
            }
            fill={FILL}
            stroke={INK}
            strokeWidth="1.1"
          />
        )}
      </g>
    );
  };

  const title = lang === 'ar' ? 'الرسم التقني المسطح (معاينة حية)' : 'Technische Flachzeichnung (Live-Vorschau)';
  const frontLabel = lang === 'ar' ? 'الأمام (Front)' : 'Vorderseite';
  const backLabel = lang === 'ar' ? 'الخلف (Back)' : 'Rückseite';

  return (
    <div className="rounded-xl border border-[var(--border)] bg-white text-zinc-900 overflow-hidden shadow-xs">
      <div className="px-3 py-1.5 border-b border-zinc-200 bg-zinc-50 flex items-center justify-between gap-2 text-[11px]">
        <span className="font-semibold text-zinc-800">{title}</span>
        <span className="font-mono text-[10px] text-zinc-500" dir="ltr">
          {category.toUpperCase()} · {Math.round(lengthCm)} cm
        </span>
      </div>
      <div className="p-2 bg-white">
        <svg
          viewBox="0 0 420 258"
          className="w-full h-auto max-h-[210px] block mx-auto"
          role="img"
          aria-label={title}
        >
          {/* Subtle CAD center divider */}
          <line x1="210" y1="16" x2="210" y2="246" stroke="#e2e8f0" strokeWidth="1" strokeDasharray="4 3" />

          {/* View labels */}
          <text x="105" y="20" textAnchor="middle" fontSize="11" fontWeight="600" fill="#475569">
            {frontLabel}
          </text>
          <text x="315" y="20" textAnchor="middle" fontSize="11" fontWeight="600" fill="#475569">
            {backLabel}
          </text>

          {/* Front & Back technical drawings */}
          {isPants ? (
            <>
              {renderPants(105, false)}
              {renderPants(315, true)}
            </>
          ) : isSkirt ? (
            <>
              {renderSkirt(105, false)}
              {renderSkirt(315, true)}
            </>
          ) : (
            <>
              {renderUpperOrDress(105, false)}
              {renderUpperOrDress(315, true)}
            </>
          )}
        </svg>
      </div>
    </div>
  );
}
