import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { PhotoMarking } from '../studio/trainingStore';
import {
  DEFAULT_BASE_MEASUREMENTS,
  PATTERN_SLOT_META,
  getSlotLabelAr,
  mapLabelToPatternSlot,
  type BaseMeasurements,
  type CutSpec,
  type FabricBadge,
  type PatternAnchors,
  type PatternPartGeometry,
  type PatternPartParams,
  type PatternPoint,
  type PatternSlot,
  type SavedPatternPart,
} from '../types/patternPart';
import {
  buildStandalonePartSvg,
  computeFabricBadge,
  computeSeamAllowanceSvgPath,
  generateCadPart,
  getDefaultCutSpecForSlot,
  getInternalLineStyle,
  recomputeGeometryFromPoints,
  type EntryFormContext,
} from '../utils/cadPartGenerator';
import { CustomerManager } from './CustomerManager';

const LOCAL_PARTS_KEY = 'alkurdi_pattern_parts_v1';

function loadLocalParts(): SavedPatternPart[] {
  try {
    const raw = localStorage.getItem(LOCAL_PARTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch (err) {
    console.warn('[CadPartPanel] Failed to read local parts:', err);
    return [];
  }
}

function saveLocalParts(parts: SavedPatternPart[]): void {
  try {
    localStorage.setItem(LOCAL_PARTS_KEY, JSON.stringify(parts));
  } catch (err) {
    console.warn('[CadPartPanel] Failed to save local parts:', err);
  }
}

const ANCHOR_LABELS: Record<keyof PatternAnchors, string> = {
  necklineArcCm: 'قوس الرقبة',
  shoulderSeamCm: 'خط الكتف',
  armholeArcCm: 'حفرة الإبط',
  sleeveCapArcCm: 'رأس الكم',
  waistArcCm: 'محيط الخصر',
  hipArcCm: 'محيط الورك',
  sideSeamCm: 'الخياطة الجانبية',
  hemArcCm: 'عرض الذيل / الحافة',
};

export interface CadPartPanelProps {
  selectedMarking: PhotoMarking | null;
  allMarkings?: PhotoMarking[];
  sourceEntryId?: string;
  sourceTitle?: string;
  entryContext: EntryFormContext;
  driveConnected: boolean;
  onSavedPartsChange?: (parts: SavedPatternPart[]) => void;
  analysisHints?: {
    includeDarts?: boolean;
    includeBoning?: boolean;
    corsetPanels?: 2 | 3 | 4;
    includeLining?: boolean;
    isSheerOrLace?: boolean;
    fabricNameAr?: string;
  };
}

export const CadPartPanel: React.FC<CadPartPanelProps> = ({
  selectedMarking,
  allMarkings,
  sourceEntryId,
  sourceTitle,
  entryContext,
  driveConnected,
  onSavedPartsChange,
  analysisHints,
}) => {
  const initialSlot: PatternSlot = selectedMarking ? mapLabelToPatternSlot(selectedMarking.label) : 'bodice';
  const [partId, setPartId] = useState<string>(() => `part_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`);
  const [slot, setSlot] = useState<PatternSlot>(initialSlot);
  const [nameAr, setNameAr] = useState<string>(
    selectedMarking ? `${selectedMarking.label}${sourceTitle ? ` — ${sourceTitle}` : ''}` : 'قطعة باترون',
  );
  const [color, setColor] = useState<string>(selectedMarking?.color || '#0284c7');
  const [verified, setVerified] = useState<boolean>(false);
  const [notesAr, setNotesAr] = useState<string>('');
  const [sendAsAiCorrection, setSendAsAiCorrection] = useState<boolean>(false);

  const [baseMeasurements, setBaseMeasurements] = useState<BaseMeasurements>({ ...DEFAULT_BASE_MEASUREMENTS });
  const [params, setParams] = useState<PatternPartParams>(() => generateCadPart(initialSlot, entryContext).params);
  const [initialParams, setInitialParams] = useState<PatternPartParams>(() => generateCadPart(initialSlot, entryContext).params);
  const [geometry, setGeometry] = useState<PatternPartGeometry>(() => generateCadPart(initialSlot, entryContext).geometry);
  const [anchors, setAnchors] = useState<PatternAnchors>(() => generateCadPart(initialSlot, entryContext).anchors);
  const [cutSpec, setCutSpec] = useState<CutSpec>(() => getDefaultCutSpecForSlot(initialSlot));
  const [fabricBadge, setFabricBadge] = useState<FabricBadge>(() =>
    computeFabricBadge(entryContext.fabricSpecific, entryContext.stretchPercent),
  );

  const [history, setHistory] = useState<PatternPoint[][]>([]);
  const [hasManualEdits, setHasManualEdits] = useState<boolean>(false);
  const [showParams, setShowParams] = useState<boolean>(true);
  const [showSewingCut, setShowSewingCut] = useState<boolean>(false);
  const [showMeasurements, setShowMeasurements] = useState<boolean>(false);
  const [customersModalOpen, setCustomersModalOpen] = useState<boolean>(false);

  const [savedParts, setSavedParts] = useState<SavedPatternPart[]>([]);
  const [saving, setSaving] = useState<boolean>(false);
  const [savingAll, setSavingAll] = useState<boolean>(false);
  const [saveAllProgress, setSaveAllProgress] = useState<string>('');
  const [statusMsg, setStatusMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    onSavedPartsChange?.(savedParts);
  }, [savedParts, onSavedPartsChange]);

  const unsavedMarkings = useMemo(() => {
    const list = Array.isArray(allMarkings) ? allMarkings : [];
    const seen = new Set<string>();
    const savedSlots = new Set(savedParts.map((sp) => sp.slot));
    const savedLabels = new Set(savedParts.map((sp) => String(sp.sourceLabelAr || '').trim()));
    const missing: Array<{ marking: PhotoMarking; slot: PatternSlot; label: string }> = [];
    for (const mk of list) {
      const label = String(mk.label || '').trim();
      if (!label) continue;
      const mkSlot = mapLabelToPatternSlot(label);
      const dedupeKey = `${mkSlot}::${label}`;
      if (seen.has(dedupeKey)) continue;
      seen.add(dedupeKey);
      if (savedSlots.has(mkSlot) || savedLabels.has(label)) continue;
      missing.push({ marking: mk, slot: mkSlot, label });
    }
    return missing;
  }, [allMarkings, savedParts]);

  const svgRef = useRef<SVGSVGElement | null>(null);
  const draggingIdxRef = useRef<number | null>(null);

  // Re-initialize when selected marking changes
  useEffect(() => {
    if (!selectedMarking) return;
    const nextSlot = mapLabelToPatternSlot(selectedMarking.label);
    const gen = generateCadPart(nextSlot, entryContext, baseMeasurements);
    setPartId(`part_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`);
    setSlot(nextSlot);
    setNameAr(`${selectedMarking.label}${sourceTitle ? ` — ${sourceTitle}` : ''}`);
    setColor(selectedMarking.color || PATTERN_SLOT_META.find((m) => m.slot === nextSlot)?.defaultColor || '#0284c7');
    setVerified(false);
    setNotesAr('');
    setParams(gen.params);
    setInitialParams(gen.params);
    setGeometry(gen.geometry);
    setAnchors(gen.anchors);
    setCutSpec(gen.cutSpec);
    setFabricBadge(gen.fabricBadge);
    setHistory([]);
    setHasManualEdits(false);
    setSendAsAiCorrection(false);
    setStatusMsg(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedMarking?.id, selectedMarking?.label]);

  // Load saved parts for current entry
  const loadSavedPartsForEntry = useCallback(async () => {
    const local = loadLocalParts().filter((p) => !sourceEntryId || p.sourceEntryId === sourceEntryId);
    if (!driveConnected) {
      setSavedParts(local);
      return;
    }
    try {
      const qs = sourceEntryId ? `?sourceEntryId=${encodeURIComponent(sourceEntryId)}` : '';
      const res = await fetch(`/api/pattern-parts/list${qs}`);
      const data = await res.json();
      if (res.ok && data?.ok && Array.isArray(data.items)) {
        const merged = [...data.items];
        for (const lp of local) {
          if (!merged.some((d: any) => d.id === lp.id)) merged.push(lp);
        }
        setSavedParts(merged);
      } else {
        setSavedParts(local);
      }
    } catch (err) {
      console.warn('[CadPartPanel] Drive list_parts unavailable, using local fallback:', err);
      setSavedParts(local);
    }
  }, [driveConnected, sourceEntryId]);

  useEffect(() => {
    loadSavedPartsForEntry();
  }, [loadSavedPartsForEntry]);

  const rebuildFromFormula = useCallback(
    (nextSlot: PatternSlot, nextMeas: BaseMeasurements, nextParams: PatternPartParams, forceResetManual = true) => {
      const gen = generateCadPart(nextSlot, entryContext, nextMeas, nextParams);
      setGeometry(gen.geometry);
      setAnchors(gen.anchors);
      if (forceResetManual) {
        setHistory([]);
        setHasManualEdits(false);
      }
    },
    [entryContext],
  );

  const handleSlotChange = (nextSlot: PatternSlot) => {
    const meta = PATTERN_SLOT_META.find((m) => m.slot === nextSlot);
    const gen = generateCadPart(nextSlot, entryContext, baseMeasurements);
    setSlot(nextSlot);
    if (meta) setColor(meta.defaultColor);
    setParams(gen.params);
    setInitialParams(gen.params);
    setGeometry(gen.geometry);
    setAnchors(gen.anchors);
    setCutSpec(gen.cutSpec);
    setFabricBadge(gen.fabricBadge);
    setHistory([]);
    setHasManualEdits(false);
  };

  const handleCutSpecChange = (patch: Partial<CutSpec>) => {
    const nextCut: CutSpec = { ...cutSpec, ...patch };
    setCutSpec(nextCut);
    const nextParams: PatternPartParams = { ...params, cutSpec: nextCut };
    setParams(nextParams);
    rebuildFromFormula(slot, baseMeasurements, nextParams, true);
  };

  const handleParamChange = <K extends keyof PatternPartParams>(key: K, val: PatternPartParams[K]) => {
    const nextParams = { ...params, [key]: val };
    setParams(nextParams);
    rebuildFromFormula(slot, baseMeasurements, nextParams, true);
  };

  const handleMeasurementChange = <K extends keyof BaseMeasurements>(key: K, val: number) => {
    const nextMeas = { ...baseMeasurements, [key]: val };
    setBaseMeasurements(nextMeas);
    rebuildFromFormula(slot, nextMeas, params, true);
  };

  const handleUndo = () => {
    if (history.length === 0) return;
    const prevPts = history[history.length - 1];
    setHistory((h) => h.slice(0, -1));
    const res = recomputeGeometryFromPoints(slot, prevPts, geometry);
    setGeometry(res.geometry);
    setAnchors(res.anchors);
  };

  // Detect changed numeric params for optional AI correction note
  const paramDiffText = useMemo(() => {
    const diffs: string[] = [];
    const checks: Array<[keyof PatternPartParams, string, string]> = [
      ['collarHeightCm', 'ارتفاع الياقة', 'سم'],
      ['necklineDepthCm', 'عمق فتحة الرقبة', 'سم'],
      ['sleeveLengthCm', 'طول الكم', 'سم'],
      ['lengthCm', 'الطول', 'سم'],
      ['easeCm', 'الوسع', 'سم'],
      ['stretchPercent', 'نسبة التمدد', '%'],
    ];
    for (const [k, label, unit] of checks) {
      const a = Number(initialParams[k] ?? 0);
      const b = Number(params[k] ?? 0);
      if (Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) >= 0.2) {
        diffs.push(`${label} من ${a} إلى ${b} ${unit}`);
      }
    }
    if (diffs.length === 0) return '';
    return `الجزء: ${getSlotLabelAr(slot)} — تم تعديل ${diffs.join('، ')}`;
  }, [initialParams, params, slot]);

  // SVG coordinate helpers
  const pad = Math.max(3, (params.seamAllowanceCm || 0) + 2);
  const vbW = Math.max(10, Math.round((geometry.widthCm + pad * 2) * 10) / 10);
  const vbH = Math.max(10, Math.round((geometry.heightCm + pad * 2) * 10) / 10);
  const seamAllowancePath = useMemo(
    () => computeSeamAllowanceSvgPath(geometry.points, params.seamAllowanceCm || 0),
    [geometry.points, params.seamAllowanceCm],
  );

  const clientToCm = (clientX: number, clientY: number): { x: number; y: number } | null => {
    const svg = svgRef.current;
    if (!svg) return null;
    const rect = svg.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    const scale = Math.min(rect.width / vbW, rect.height / vbH);
    const renderedW = vbW * scale;
    const renderedH = vbH * scale;
    const offsetX = rect.left + (rect.width - renderedW) / 2;
    const offsetY = rect.top + (rect.height - renderedH) / 2;
    const cmX = (clientX - offsetX) / scale - pad;
    const cmY = (clientY - offsetY) / scale - pad;
    return { x: Math.round(cmX * 10) / 10, y: Math.round(cmY * 10) / 10 };
  };

  const handlePointPointerDown = (idx: number, e: React.PointerEvent<SVGCircleElement>) => {
    e.stopPropagation();
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
    setHistory((h) => [...h.slice(-19), geometry.points.map((p) => ({ ...p }))]);
    draggingIdxRef.current = idx;
    setHasManualEdits(true);
  };

  const handleSvgPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (draggingIdxRef.current === null) return;
    const pos = clientToCm(e.clientX, e.clientY);
    if (!pos) return;
    const idx = draggingIdxRef.current;
    const nextPts = geometry.points.map((p, i) => (i === idx ? { ...p, x: pos.x, y: pos.y } : p));
    const res = recomputeGeometryFromPoints(slot, nextPts, geometry);
    setGeometry(res.geometry);
    setAnchors(res.anchors);
  };

  const handleSvgPointerUp = () => {
    draggingIdxRef.current = null;
  };

  const handleDownloadSvg = () => {
    const svgText = buildStandalonePartSvg(nameAr, geometry, params.seamAllowanceCm || 0, color);
    const blob = new Blob([svgText], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${slot}_${partId}.svg`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleSavePart = async () => {
    setSaving(true);
    setStatusMsg(null);
    const nowIso = new Date().toISOString();
    const partToSave: SavedPatternPart = {
      id: partId,
      nameAr: nameAr.trim() || getSlotLabelAr(slot),
      slot,
      sourceLabelAr: selectedMarking?.label || getSlotLabelAr(slot),
      color,
      sourceEntryId,
      sourceTitle,
      verified,
      baseMeasurements,
      anchors,
      params: { ...params, cutSpec },
      geometry,
      notesAr: notesAr.trim(),
      cutSpec,
      fabricBadge: { ...fabricBadge, stretchPercent: params.stretchPercent },
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    const svgContent = buildStandalonePartSvg(partToSave.nameAr, geometry, params.seamAllowanceCm || 0, color);

    try {
      let savedInDrive = false;
      if (driveConnected) {
        const res = await fetch('/api/pattern-parts/save', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ part: partToSave, svgContent }),
        });
        const data = await res.json();
        if (res.ok && data?.ok) {
          partToSave.partFileId = data.partFileId || partToSave.partFileId;
          partToSave.svgFileId = data.svgFileId || partToSave.svgFileId;
          savedInDrive = true;
        } else {
          throw new Error(data?.error || 'تعذر الحفظ في Google Drive (bausteine/)');
        }
      }

      // Always keep local copy in sync for instant reload
      const existingLocal = loadLocalParts().filter((p) => p.id !== partToSave.id);
      saveLocalParts([partToSave, ...existingLocal]);
      setSavedParts((prev) => [partToSave, ...prev.filter((p) => p.id !== partToSave.id)]);

      // Optional short AI correction note (NEVER raw coordinates!)
      if (sendAsAiCorrection && paramDiffText && driveConnected) {
        try {
          const curRes = await fetch('/api/training/corrections');
          const curData = await curRes.json();
          const list = Array.isArray(curData?.corrections) ? curData.corrections : [];
          if (!list.some((c: any) => (typeof c === 'string' ? c : c?.rule) === paramDiffText)) {
            await fetch('/api/training/corrections', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                corrections: [...list, { rule: paramDiffText, createdAt: nowIso }].slice(-50),
              }),
            });
          }
        } catch (corrErr) {
          console.warn('[CadPartPanel] Failed to append AI correction note:', corrErr);
        }
      }

      setStatusMsg({
        kind: 'ok',
        text: savedInDrive
          ? '✓ تم حفظ القطعة في مكتبة الأجزاء (Google Drive / bausteine)'
          : '✓ تم حفظ القطعة محلياً (Google Drive غير متصل)',
      });
    } catch (err: any) {
      // Fallback to localStorage so user never loses work, but show clear notice
      const existingLocal = loadLocalParts().filter((p) => p.id !== partToSave.id);
      saveLocalParts([partToSave, ...existingLocal]);
      setSavedParts((prev) => [partToSave, ...prev.filter((p) => p.id !== partToSave.id)]);
      setStatusMsg({
        kind: 'err',
        text: `تم الحفظ محلياً فقط — تعذر الحفظ في Drive: ${String(err?.message || 'خطأ غير معروف')}`,
      });
    } finally {
      setSaving(false);
    }
  };

  const handleSaveAllMarkedParts = async () => {
    if (saving || savingAll || unsavedMarkings.length === 0) return;
    setSavingAll(true);
    setStatusMsg(null);
    const total = unsavedMarkings.length;
    let savedDriveCount = 0;
    let savedLocalOnlyCount = 0;
    const failedItems: string[] = [];

    try {
      for (let i = 0; i < unsavedMarkings.length; i++) {
        const entry = unsavedMarkings[i];
        setSaveAllProgress(`جاري حفظ ${i + 1} من ${total}: ${entry.label}...`);
        const nowIso = new Date().toISOString();
        const isCurrent = Boolean(selectedMarking && entry.marking.id === selectedMarking.id);
        const gen = isCurrent ? null : generateCadPart(entry.slot, entryContext, baseMeasurements);
        const meta = PATTERN_SLOT_META.find((m) => m.slot === entry.slot);

        const partGeo = isCurrent ? geometry : gen!.geometry;
        const partAnchors = isCurrent ? anchors : gen!.anchors;
        const partCut = isCurrent ? cutSpec : gen!.cutSpec;
        const partParams = isCurrent ? { ...params, cutSpec: partCut } : { ...gen!.params, cutSpec: partCut };
        const partFabric = isCurrent
          ? { ...fabricBadge, stretchPercent: params.stretchPercent }
          : { ...gen!.fabricBadge, stretchPercent: gen!.params.stretchPercent };
        const partColor = isCurrent
          ? color
          : entry.marking.color || meta?.defaultColor || '#0284c7';
        const partTitle = isCurrent
          ? nameAr.trim() || getSlotLabelAr(slot)
          : `${entry.label}${sourceTitle ? ` — ${sourceTitle}` : ''}`;

        const partToSave: SavedPatternPart = {
          id: isCurrent ? partId : `part_${Date.now()}_${i}_${Math.random().toString(36).slice(2, 6)}`,
          nameAr: partTitle,
          slot: isCurrent ? slot : entry.slot,
          sourceLabelAr: entry.label,
          color: partColor,
          sourceEntryId,
          sourceTitle,
          verified: isCurrent ? verified : false,
          baseMeasurements,
          anchors: partAnchors,
          params: partParams,
          geometry: partGeo,
          notesAr: isCurrent ? notesAr.trim() : '',
          cutSpec: partCut,
          fabricBadge: partFabric,
          createdAt: nowIso,
          updatedAt: nowIso,
        };
        const svgContent = buildStandalonePartSvg(
          partToSave.nameAr,
          partGeo,
          partParams.seamAllowanceCm || 0,
          partColor,
        );

        try {
          if (driveConnected) {
            const res = await fetch('/api/pattern-parts/save', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ part: partToSave, svgContent }),
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok || !data?.ok) {
              throw new Error(data?.error || 'تعذر الحفظ في Drive');
            }
            partToSave.partFileId = data.partFileId || partToSave.partFileId;
            partToSave.svgFileId = data.svgFileId || partToSave.svgFileId;
            savedDriveCount += 1;
          } else {
            savedLocalOnlyCount += 1;
          }
          const existingLocal = loadLocalParts().filter((p) => p.id !== partToSave.id);
          saveLocalParts([partToSave, ...existingLocal]);
          setSavedParts((prev) => [partToSave, ...prev.filter((p) => p.id !== partToSave.id)]);
        } catch (err: any) {
          failedItems.push(`${entry.label} (${String(err?.message || 'خطأ')})`);
        }
      }

      if (failedItems.length > 0) {
        setStatusMsg({
          kind: 'err',
          text: `تم حفظ ${savedDriveCount} في Drive، وفشل حفظ ${failedItems.length}: ${failedItems.join(' · ')}`,
        });
      } else if (driveConnected) {
        setStatusMsg({
          kind: 'ok',
          text: `✓ تم حفظ جميع الأجزاء المحددة (${savedDriveCount}) في Google Drive (bausteine/)`,
        });
      } else {
        setStatusMsg({
          kind: 'ok',
          text: `✓ تم حفظ جميع الأجزاء المحددة (${savedLocalOnlyCount}) محلياً (Google Drive غير متصل)`,
        });
      }
    } finally {
      setSavingAll(false);
      setSaveAllProgress('');
    }
  };

  const handleLoadSavedPart = async (p: SavedPatternPart) => {
    let fullPart: SavedPatternPart = p;
    if (driveConnected && p.id) {
      try {
        const res = await fetch(`/api/pattern-parts/${encodeURIComponent(p.id)}`);
        const data = await res.json();
        if (res.status === 501 && data?.code === 'DRIVE_BRIDGE_UPDATE_REQUIRED') {
          setStatusMsg({ kind: 'err', text: data.error || 'يجب تحديث سكربت Google Drive لدعم تحميل القطع الكاملة.' });
        } else if (res.ok && data?.ok && data?.part?.geometry) {
          fullPart = data.part;
        }
      } catch (err) {
        console.warn('[CadPartPanel] Failed to fetch full part from Drive, using cached item:', err);
      }
    }
    setPartId(fullPart.id);
    setSlot(fullPart.slot);
    setNameAr(fullPart.nameAr);
    setColor(fullPart.color || '#0284c7');
    setVerified(Boolean(fullPart.verified));
    setNotesAr(fullPart.notesAr || '');
    setBaseMeasurements(fullPart.baseMeasurements || { ...DEFAULT_BASE_MEASUREMENTS });
    if (fullPart.params) {
      setParams(fullPart.params);
      setInitialParams(fullPart.params);
    }
    setCutSpec(fullPart.cutSpec || fullPart.params?.cutSpec || getDefaultCutSpecForSlot(fullPart.slot));
    setFabricBadge(
      fullPart.fabricBadge || computeFabricBadge(fullPart.params?.fabricSpecific, fullPart.params?.stretchPercent),
    );
    if (fullPart.geometry && Array.isArray(fullPart.geometry.points) && fullPart.geometry.points.length >= 3) {
      setGeometry(fullPart.geometry);
      setAnchors(fullPart.anchors || {});
    } else {
      const gen = generateCadPart(fullPart.slot, entryContext, fullPart.baseMeasurements, fullPart.params);
      setGeometry(gen.geometry);
      setAnchors(gen.anchors);
    }
    setHistory([]);
    setHasManualEdits(false);
  };

  const handleDeleteSavedPart = async (id: string) => {
    const nextLocal = loadLocalParts().filter((p) => p.id !== id);
    saveLocalParts(nextLocal);
    setSavedParts((prev) => prev.filter((p) => p.id !== id));
    if (driveConnected) {
      try {
        await fetch(`/api/pattern-parts/${encodeURIComponent(id)}`, { method: 'DELETE' });
      } catch (err) {
        console.warn('[CadPartPanel] Drive delete_part failed:', err);
      }
    }
  };

  return (
    <div className="flex flex-col gap-2.5 text-xs overflow-x-hidden" dir="rtl">
      {/* 1. Header */}
      <div className="space-y-1.5 pb-2 border-b border-slate-100">
        <div className="flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: color }} />
          <input
            type="text"
            value={nameAr}
            onChange={(e) => setNameAr(e.target.value)}
            placeholder="اسم القطعة"
            className="flex-1 min-w-0 rounded border border-slate-200 px-2 py-1 text-xs font-semibold text-slate-800"
          />
        </div>
        <div className="flex items-center justify-between gap-2">
          <select
            value={slot}
            onChange={(e) => handleSlotChange(e.target.value as PatternSlot)}
            className="flex-1 min-w-0 rounded border border-slate-200 px-1.5 py-1 text-[11px] bg-white"
          >
            {PATTERN_SLOT_META.map((m) => (
              <option key={m.slot} value={m.slot}>
                {m.labelAr}
              </option>
            ))}
          </select>
          <label className="flex items-center gap-1 text-[11px] font-semibold text-emerald-700 cursor-pointer shrink-0">
            <input
              type="checkbox"
              checked={verified}
              onChange={(e) => setVerified(e.target.checked)}
              className="rounded border-slate-300"
            />
            <span>مُراجَع وجاهز</span>
          </label>
        </div>
      </div>

      {/* 2. Interactive SVG Canvas */}
      <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-2 space-y-1.5">
        <div className="flex items-center justify-between text-[10px] text-slate-600">
          <span className="font-mono font-semibold" dir="ltr">
            {geometry.widthCm} × {geometry.heightCm} cm
          </span>
          <span>اسحب النقاط للتعديل المباشر</span>
        </div>
        <svg
          ref={svgRef}
          viewBox={`0 0 ${vbW} ${vbH}`}
          onPointerMove={handleSvgPointerMove}
          onPointerUp={handleSvgPointerUp}
          onPointerCancel={handleSvgPointerUp}
          className="w-full h-48 bg-white rounded border border-slate-200 touch-none select-none"
        >
          <defs>
            <pattern id="cadCmGrid" width="5" height="5" patternUnits="userSpaceOnUse">
              <path d="M 5 0 L 0 0 0 5" fill="none" stroke="#e2e8f0" strokeWidth="0.18" />
            </pattern>
          </defs>
          <rect x="0" y="0" width={vbW} height={vbH} fill="url(#cadCmGrid)" />
          <g transform={`translate(${pad}, ${pad})`}>
            {seamAllowancePath && (
              <path
                d={seamAllowancePath}
                fill="none"
                stroke="#94a3b8"
                strokeWidth="0.22"
                strokeDasharray="0.7 0.45"
              />
            )}
            <path d={geometry.svgPath} fill={`${color}20`} stroke={color} strokeWidth="0.32" />
            {(geometry.internalLines || []).map((line) => {
              if (!line.points || line.points.length < 2) return null;
              const st = getInternalLineStyle(line.kind);
              const ptsStr = line.points.map((p) => `${p.x},${p.y}`).join(' ');
              const mid = line.points[Math.floor(line.points.length / 2)];
              return (
                <g key={line.id}>
                  <polyline
                    points={ptsStr}
                    fill="none"
                    stroke={st.stroke}
                    strokeWidth={st.strokeWidth}
                    strokeDasharray={st.dash}
                  />
                  {line.kind === 'fold_line' && line.labelAr && (
                    <text x={mid.x + 1.1} y={mid.y} fontSize="1.3" fill={st.stroke}>
                      {line.labelAr}
                    </text>
                  )}
                </g>
              );
            })}
            {geometry.grainline && (
              <line
                x1={geometry.grainline.x1}
                y1={geometry.grainline.y1}
                x2={geometry.grainline.x2}
                y2={geometry.grainline.y2}
                stroke="#334155"
                strokeWidth="0.18"
                strokeDasharray="0.6 0.35"
              />
            )}
            {(geometry.notches || []).map((nt, i) => (
              <circle key={i} cx={nt.x} cy={nt.y} r="0.45" fill="#dc2626" />
            ))}
            {geometry.points.map((pt, idx) => (
              <circle
                key={idx}
                cx={pt.x}
                cy={pt.y}
                r={Math.max(0.65, Math.min(1.4, vbW / 45))}
                fill="#ffffff"
                stroke={color}
                strokeWidth="0.32"
                className="cursor-grab active:cursor-grabbing"
                onPointerDown={(e) => handlePointPointerDown(idx, e)}
              >
                <title>{pt.label ? `${pt.label} (${pt.x}, ${pt.y} cm)` : `(${pt.x}, ${pt.y} cm)`}</title>
              </circle>
            ))}
          </g>
        </svg>

        {/* Compact Legend for internal lines */}
        {(geometry.internalLines || []).length > 0 && (
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[9px] text-slate-600 px-0.5">
            <span className="inline-flex items-center gap-1"><span className="w-2.5 h-0.5 bg-red-600 inline-block" />بنس/برنسيس</span>
            <span className="inline-flex items-center gap-1"><span className="w-2.5 h-0.5 bg-blue-600 inline-block" />عظام</span>
            <span className="inline-flex items-center gap-1"><span className="w-2.5 h-0.5 bg-purple-600 inline-block" />قوس الصدر</span>
            <span className="inline-flex items-center gap-1"><span className="w-2.5 h-0.5 bg-green-600 inline-block" />بطانة</span>
            <span className="inline-flex items-center gap-1"><span className="w-2.5 h-0.5 bg-slate-900 inline-block" />خط الطي</span>
          </div>
        )}

        {/* Action bar */}
        <div className="flex flex-wrap items-center gap-1 pt-0.5">
          <button
            type="button"
            onClick={handleUndo}
            disabled={history.length === 0}
            className="px-2 py-1 rounded border border-slate-200 bg-white hover:bg-slate-100 disabled:opacity-40 text-[10px] font-semibold"
          >
            ↶ تراجع
          </button>
          <button
            type="button"
            onClick={() => rebuildFromFormula(slot, baseMeasurements, params, true)}
            className="px-2 py-1 rounded border border-slate-200 bg-white hover:bg-slate-100 text-[10px] font-semibold"
          >
            إعادة ضبط
          </button>
          <select
            value={params.seamAllowanceCm}
            onChange={(e) => handleParamChange('seamAllowanceCm', Number(e.target.value))}
            title="هامش الخياطة"
            className="px-1.5 py-1 rounded border border-slate-200 bg-white text-[10px]"
          >
            <option value={0}>هامش 0 سم</option>
            <option value={1}>هامش 1 سم</option>
            <option value={1.5}>هامش 1.5 سم</option>
            <option value={2}>هامش 2 سم</option>
          </select>
          <button
            type="button"
            onClick={handleDownloadSvg}
            className="mr-auto px-2 py-1 rounded border border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-100 text-[10px] font-semibold"
          >
            SVG ⬇
          </button>
        </div>
        {hasManualEdits && (
          <div className="text-[10px] text-amber-700 bg-amber-50 border border-amber-200 rounded px-2 py-1">
            تنبيه: تعديل الأرقام أدناه سيعيد بناء القطعة من المعادلة.
          </div>
        )}
      </div>

      {/* 2.5 Collapsible Sewing, Cut Counts & Fabric Badge */}
      <div className="rounded-lg border border-slate-200 p-2 space-y-2">
        <div className="flex items-center justify-between gap-1.5">
          <button
            type="button"
            onClick={() => setShowSewingCut((v) => !v)}
            className="flex-1 flex items-center justify-between text-[11px] font-bold text-slate-700 cursor-pointer"
          >
            <span>تفاصيل الخياطة والقص</span>
            <span>{showSewingCut ? '▲' : '▼'}</span>
          </button>
          {analysisHints && (
            <button
              type="button"
              onClick={() => {
                const nextParams: PatternPartParams = {
                  ...params,
                  ...(analysisHints.includeDarts !== undefined ? { includeDarts: analysisHints.includeDarts } : {}),
                  ...(analysisHints.includeBoning !== undefined ? { includeBoning: analysisHints.includeBoning } : {}),
                  ...(analysisHints.corsetPanels && slot === 'corset' ? { corsetPanels: analysisHints.corsetPanels } : {}),
                  ...(analysisHints.includeLining !== undefined ? { includeLining: analysisHints.includeLining } : {}),
                };
                const nextCut: CutSpec = {
                  ...cutSpec,
                  ...(analysisHints.includeLining ? { cutLining: Math.max(1, cutSpec.cutLining) } : {}),
                };
                setParams(nextParams);
                setCutSpec(nextCut);
                setFabricBadge((fb) => ({
                  ...fb,
                  ...(analysisHints.fabricNameAr ? { fabricNameAr: analysisHints.fabricNameAr } : {}),
                  ...(analysisHints.isSheerOrLace !== undefined ? { isSheerOrLace: analysisHints.isSheerOrLace } : {}),
                }));
                rebuildFromFormula(slot, baseMeasurements, { ...nextParams, cutSpec: nextCut }, true);
              }}
              className="px-1.5 py-0.5 rounded bg-indigo-50 border border-indigo-200 text-indigo-700 hover:bg-indigo-100 text-[9px] font-semibold shrink-0 cursor-pointer"
            >
              تطبيق نتائج التحليل
            </button>
          )}
        </div>
        {showSewingCut && (
          <div className="space-y-2 text-[10px]">
            <div className="flex flex-wrap gap-x-3 gap-y-1.5">
              <label className="inline-flex items-center gap-1 cursor-pointer">
                <input
                  type="checkbox"
                  checked={params.includeDarts !== false}
                  onChange={(e) => handleParamChange('includeDarts', e.target.checked)}
                />
                <span>بنس</span>
              </label>
              <label className="inline-flex items-center gap-1 cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(params.includeBoning)}
                  onChange={(e) => handleParamChange('includeBoning', e.target.checked)}
                />
                <span>عظام كورسيه</span>
              </label>
              {slot === 'corset' && (
                <select
                  value={params.corsetPanels || 3}
                  onChange={(e) => handleParamChange('corsetPanels', Number(e.target.value) as 2 | 3 | 4)}
                  className="rounded border border-slate-200 px-1 py-0.5 text-[10px] bg-white"
                >
                  <option value={2}>2 ألواح / نصف</option>
                  <option value={3}>3 ألواح / نصف</option>
                  <option value={4}>4 ألواح / نصف</option>
                </select>
              )}
              <label className="inline-flex items-center gap-1 cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(params.includeLining)}
                  onChange={(e) => handleParamChange('includeLining', e.target.checked)}
                />
                <span>بطانة</span>
              </label>
              <label className="inline-flex items-center gap-1 cursor-pointer">
                <input
                  type="checkbox"
                  checked={cutSpec.onFold}
                  onChange={(e) => handleCutSpecChange({ onFold: e.target.checked })}
                />
                <span>على طيّة القماش</span>
              </label>
              <label className="inline-flex items-center gap-1 cursor-pointer">
                <input
                  type="checkbox"
                  checked={cutSpec.mirrorPair}
                  onChange={(e) => handleCutSpecChange({ mirrorPair: e.target.checked })}
                />
                <span>زوج متناظر</span>
              </label>
            </div>

            <div className="grid grid-cols-3 gap-1.5">
              <label className="flex flex-col gap-0.5">
                <span className="text-slate-500">أساسي</span>
                <input
                  type="number"
                  min={0}
                  max={20}
                  value={cutSpec.cutMain}
                  onChange={(e) => handleCutSpecChange({ cutMain: Math.max(0, Number(e.target.value)) })}
                  className="rounded border border-slate-200 px-1.5 py-0.5 text-xs"
                />
              </label>
              <label className="flex flex-col gap-0.5">
                <span className="text-slate-500">بطانة</span>
                <input
                  type="number"
                  min={0}
                  max={20}
                  value={cutSpec.cutLining}
                  onChange={(e) => handleCutSpecChange({ cutLining: Math.max(0, Number(e.target.value)) })}
                  className="rounded border border-slate-200 px-1.5 py-0.5 text-xs"
                />
              </label>
              <label className="flex flex-col gap-0.5">
                <span className="text-slate-500">فازلين</span>
                <input
                  type="number"
                  min={0}
                  max={20}
                  value={cutSpec.cutInterfacing}
                  onChange={(e) => handleCutSpecChange({ cutInterfacing: Math.max(0, Number(e.target.value)) })}
                  className="rounded border border-slate-200 px-1.5 py-0.5 text-xs"
                />
              </label>
            </div>

            <div className="flex items-center gap-2 pt-1 border-t border-slate-100">
              <input
                type="text"
                value={fabricBadge.fabricNameAr}
                onChange={(e) => setFabricBadge((fb) => ({ ...fb, fabricNameAr: e.target.value }))}
                placeholder="اسم القماش (مثلاً: دانتيل)"
                className="flex-1 min-w-0 rounded border border-slate-200 px-1.5 py-1 text-[11px]"
              />
              <label className="inline-flex items-center gap-1 shrink-0 cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(fabricBadge.isSheerOrLace)}
                  onChange={(e) => setFabricBadge((fb) => ({ ...fb, isSheerOrLace: e.target.checked }))}
                />
                <span>شفاف / دانتيل</span>
              </label>
            </div>
          </div>
        )}
      </div>

      {/* 3. Collapsible Parameters */}
      <div className="rounded-lg border border-slate-200 p-2 space-y-2">
        <button
          type="button"
          onClick={() => setShowParams((v) => !v)}
          className="w-full flex items-center justify-between text-[11px] font-bold text-slate-700"
        >
          <span>أبعاد ومعاملات القطعة</span>
          <span>{showParams ? '▲' : '▼'}</span>
        </button>
        {showParams && (
          <div className="grid grid-cols-2 gap-1.5 text-[11px]">
            {(slot === 'collar' || slot === 'waistband') && (
              <label className="flex flex-col gap-0.5">
                <span className="text-[10px] text-slate-500">الارتفاع (سم)</span>
                <input
                  type="number"
                  step="0.5"
                  value={params.collarHeightCm ?? 4.5}
                  onChange={(e) => handleParamChange('collarHeightCm', Number(e.target.value))}
                  className="rounded border border-slate-200 px-1.5 py-1 text-xs"
                />
              </label>
            )}
            {(slot === 'neckline' || slot === 'bodice') && (
              <label className="flex flex-col gap-0.5">
                <span className="text-[10px] text-slate-500">عمق الرقبة (سم)</span>
                <input
                  type="number"
                  step="0.5"
                  value={params.necklineDepthCm ?? 9}
                  onChange={(e) => handleParamChange('necklineDepthCm', Number(e.target.value))}
                  className="rounded border border-slate-200 px-1.5 py-1 text-xs"
                />
              </label>
            )}
            {(slot === 'sleeve_right' || slot === 'sleeve_left') && (
              <label className="flex flex-col gap-0.5">
                <span className="text-[10px] text-slate-500">طول الكم (سم)</span>
                <input
                  type="number"
                  step="1"
                  value={params.sleeveLengthCm ?? 60}
                  onChange={(e) => handleParamChange('sleeveLengthCm', Number(e.target.value))}
                  className="rounded border border-slate-200 px-1.5 py-1 text-xs"
                />
              </label>
            )}
            {(slot === 'skirt' || slot === 'train' || slot === 'corset' || slot === 'closure_strip' || slot === 'pleat_zone' || slot === 'slit') && (
              <label className="flex flex-col gap-0.5">
                <span className="text-[10px] text-slate-500">الطول (سم)</span>
                <input
                  type="number"
                  step="1"
                  value={params.lengthCm ?? 75}
                  onChange={(e) => handleParamChange('lengthCm', Number(e.target.value))}
                  className="rounded border border-slate-200 px-1.5 py-1 text-xs"
                />
              </label>
            )}
            <label className="flex flex-col gap-0.5">
              <span className="text-[10px] text-slate-500">الوسع (سم)</span>
              <input
                type="number"
                step="0.5"
                value={params.easeCm}
                onChange={(e) => handleParamChange('easeCm', Number(e.target.value))}
                className="rounded border border-slate-200 px-1.5 py-1 text-xs"
              />
            </label>
            <label className="flex flex-col gap-0.5">
              <span className="text-[10px] text-slate-500">التمدد (%)</span>
              <input
                type="number"
                min={0}
                max={50}
                value={params.stretchPercent}
                onChange={(e) => handleParamChange('stretchPercent', Number(e.target.value))}
                className="rounded border border-slate-200 px-1.5 py-1 text-xs"
              />
            </label>
          </div>
        )}

        {/* Base Measurements */}
        <button
          type="button"
          onClick={() => setShowMeasurements((v) => !v)}
          className="w-full flex items-center justify-between text-[10px] font-semibold text-slate-500 pt-1 border-t border-slate-100"
        >
          <span>المقاسات الأساسية (سم)</span>
          <span>{showMeasurements ? '▲' : '▼'}</span>
        </button>
        {showMeasurements && (
          <div className="space-y-1.5">
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setCustomersModalOpen(true)}
                className="px-2 py-0.5 rounded bg-indigo-600 hover:bg-indigo-700 text-white text-[10px] font-semibold cursor-pointer"
              >
                اختيار زبونة
              </button>
            </div>
            <div className="grid grid-cols-2 gap-1.5 text-[10px]">
              {(
                [
                  ['bustCm', 'الصدر'],
                  ['waistCm', 'الخصر'],
                  ['hipCm', 'الورك'],
                  ['shoulderCm', 'الكتف'],
                  ['neckCm', 'الرقبة'],
                  ['armLengthCm', 'طول الذراع'],
                  ['backLengthCm', 'طول الظهر'],
                ] as Array<[keyof BaseMeasurements, string]>
              ).map(([k, lbl]) => (
                <label key={k} className="flex flex-col gap-0.5">
                  <span className="text-slate-500">{lbl}</span>
                  <input
                    type="number"
                    value={baseMeasurements[k]}
                    onChange={(e) => handleMeasurementChange(k, Number(e.target.value))}
                    className="rounded border border-slate-200 px-1.5 py-0.5 text-xs"
                  />
                </label>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* 4. Anchors */}
      {Object.keys(anchors).length > 0 && (
        <div className="rounded-lg border border-sky-200 bg-sky-50/70 p-2 space-y-1">
          <div className="text-[10px] font-bold text-sky-900">نقاط التوصيل (سم):</div>
          <div className="flex flex-wrap gap-1">
            {(Object.entries(anchors) as Array<[keyof PatternAnchors, number]>).map(([k, v]) => (
              <span key={k} className="px-1.5 py-0.5 rounded bg-white border border-sky-200 text-[10px] text-slate-700">
                {ANCHOR_LABELS[k] || k}: <strong dir="ltr">{v} cm</strong>
              </span>
            ))}
          </div>
        </div>
      )}

      {/* 5. Notes & Optional AI Correction */}
      <div className="space-y-1.5">
        <textarea
          rows={2}
          value={notesAr}
          onChange={(e) => setNotesAr(e.target.value)}
          placeholder="ملاحظة تفصيل قصيرة (مثلاً: ياقة واقفة بارتفاع 5 سم مع تقوس خفيف)..."
          className="w-full rounded-lg border border-slate-200 px-2 py-1.5 text-[11px] resize-none"
        />
        {paramDiffText && (
          <label className="flex items-start gap-1.5 text-[10px] text-indigo-800 bg-indigo-50 border border-indigo-200 rounded-lg p-1.5 cursor-pointer">
            <input
              type="checkbox"
              checked={sendAsAiCorrection}
              onChange={(e) => setSendAsAiCorrection(e.target.checked)}
              className="mt-0.5 rounded"
            />
            <span>
              إرسال الفرق كتصحيح مختصر لتحسين تحليل الذكاء الاصطناعي
              <span className="block text-[9px] text-indigo-600 mt-0.5">{paramDiffText}</span>
            </span>
          </label>
        )}
      </div>

      {/* 6. Save Bar */}
      {unsavedMarkings.length > 0 && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-[10px] text-amber-900 space-y-1.5">
          <div className="font-semibold">
            متبقي {unsavedMarkings.length} {unsavedMarkings.length === 1 ? 'جزء غير محفوظ' : 'أجزاء غير محفوظة'}:{' '}
            <span className="font-normal">{unsavedMarkings.map((u) => u.label).join('، ')}</span>
          </div>
          <button
            type="button"
            onClick={handleSaveAllMarkedParts}
            disabled={saving || savingAll}
            className="w-full py-1.5 px-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-[11px] font-bold cursor-pointer"
          >
            {savingAll
              ? saveAllProgress || 'جاري حفظ الأجزاء...'
              : `📦 حفظ كل الأجزاء المحددة (${unsavedMarkings.length})`}
          </button>
        </div>
      )}

      <button
        type="button"
        onClick={handleSavePart}
        disabled={saving || savingAll}
        className="w-full py-2 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
      >
        {saving ? 'جاري الحفظ...' : '💾 حفظ القطعة في مكتبة الأجزاء'}
      </button>

      {statusMsg && (
        <div
          className={`text-[10px] rounded-lg px-2 py-1.5 border ${
            statusMsg.kind === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-amber-50 border-amber-200 text-amber-900'
          }`}
        >
          {statusMsg.text}
        </div>
      )}

      {/* Mini list of saved parts for this entry */}
      {savedParts.length > 0 && (
        <div className="pt-1 border-t border-slate-100 space-y-1">
          <div className="text-[10px] font-bold text-slate-600">الأجزاء المحفوظة ({savedParts.length})</div>
          <div className="space-y-1 max-h-32 overflow-y-auto">
            {savedParts.map((sp) => (
              <div
                key={sp.id}
                className="flex items-center justify-between gap-1 px-2 py-1 rounded border border-slate-200 bg-slate-50 hover:bg-slate-100"
              >
                <button
                  type="button"
                  onClick={() => handleLoadSavedPart(sp)}
                  className="flex items-center gap-1.5 min-w-0 flex-1 text-right cursor-pointer"
                >
                  <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: sp.color || '#0284c7' }} />
                  <span className="text-[11px] font-medium text-slate-800 truncate">{sp.nameAr}</span>
                  {sp.verified && <span className="text-[9px] text-emerald-700 shrink-0">✓</span>}
                </button>
                <button
                  type="button"
                  onClick={() => handleDeleteSavedPart(sp.id)}
                  title="حذف القطعة"
                  className="text-[10px] text-rose-600 hover:text-rose-800 px-1 cursor-pointer"
                >
                  ✕
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      <CustomerManager
        open={customersModalOpen}
        onClose={() => setCustomersModalOpen(false)}
        initialMeasurements={baseMeasurements}
        onApplyCustomer={(customer) => {
          setBaseMeasurements({ ...customer.measurements });
          rebuildFromFormula(slot, { ...customer.measurements }, params, true);
        }}
      />
    </div>
  );
};

export default CadPartPanel;
